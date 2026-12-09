import { useCallback, useEffect, useState } from "react";
import { errText } from "../netGuard";
import { getActor, setActor } from "../actor";
import { ModelRisk } from "./ModelRisk";

/**
 * Governance: who I am, what is routed to me, what was refused, and what it costs.
 *
 * Four things the six-layer review said were missing, made visible rather than claimed: the
 * scope the server is enforcing on my reads, the work queue with its state machine, the audit
 * chain every action appends to, and the metered cost of each route.
 *
 * Refusals are shown, not hidden. Clicking Approve on something you proposed returns the
 * segregation-of-duties refusal and the trail records the attempt, which is the point of having
 * the rule in the server rather than in this component.
 */

interface Scope {
  actor: string;
  role: string;
  label: string;
  kind: string;
  lobs: string[];
  can: string[];
  unrecognised: boolean;
  identity: "session" | "claimed" | "none";
  note: string;
  actors: { id: string; label: string; kind: string }[];
}

interface WorkItem {
  id: string;
  object: string;
  rec_id: string;
  tower: string;
  amount: number;
  age_days: number;
  classification: string;
  state: string;
  routed_to: string;
  routing_reason: string;
  proposed_by: string | null;
  approved_by: string | null;
  history: { at: string; actor: string; action: string; from: string; to: string; note: string }[];
}

interface Queue {
  rule: string;
  seeded_from: string;
  total: number;
  counts: Record<string, number>;
  exposure: Record<string, number>;
  rows: WorkItem[];
}

interface AuditEntry {
  seq: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  object: string;
  detail: string;
  outcome: string;
  hash: string;
}

interface Audit {
  storage: string;
  count: number;
  chain: { ok: boolean; entries: number; brokenAt: number | null };
  durability: {
    path: string | null;
    durable: boolean;
    loaded_at_boot: number;
    chain_on_load: { ok: boolean; brokenAt: number | null } | null;
    survives_redeploy: boolean;
    note: string;
  };
  entries: AuditEntry[];
}

interface Warehouse {
  mode: "live" | "snapshot";
  configured: boolean;
  host: string | null;
  reason: string;
}

interface Cost {
  estimate: boolean;
  basis: string;
  storage: string;
  totals: { calls: number; rows: number; bytes: number; cost: number };
  routes: { route: string; calls: number; rows: number; bytes: number; cost: number; lastAt: string }[];
}

const money = (value: number) =>
  value >= 1_000_000 ? `$${(value / 1_000_000).toFixed(2)}m` : `$${Math.round(value).toLocaleString()}`;

const ACTION_LABEL: Record<string, string> = {
  propose: "Propose",
  approve: "Approve",
  resolve: "Resolve",
  escalate: "Escalate",
};

export function Governance() {
  const [scope, setScope] = useState<Scope | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [cost, setCost] = useState<Cost | null>(null);
  const [warehouse, setWarehouse] = useState<Warehouse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ kind: "ok" | "no"; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  // Shared-token mode has no session identity, so the screen states who it is acting as and
  // sends that with every call. In password mode the session wins and this select is moot.
  const [actingAs, setActingAs] = useState<string>(() => getActor());

  const load = useCallback(async () => {
    const headers = actingAs ? { "x-volt-actor": actingAs } : undefined;
    const [s, q, a, c, w] = await Promise.allSettled([
      fetch("/api/access/me", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`access: HTTP ${r.status}`)))),
      fetch("/api/workflow/queue", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`queue: HTTP ${r.status}`)))),
      fetch("/api/audit?limit=12", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`audit: HTTP ${r.status}`)))),
      fetch("/api/usage/cost", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`cost: HTTP ${r.status}`)))),
      fetch("/api/warehouse/status", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`warehouse: HTTP ${r.status}`)))),
    ]);
    if (s.status === "fulfilled") setScope(s.value as Scope);
    else setError(errText(s.reason));
    if (q.status === "fulfilled") setQueue(q.value as Queue);
    if (a.status === "fulfilled") setAudit(a.value as Audit);
    if (c.status === "fulfilled" && (c.value as Cost).routes.length > 0) setCost(c.value as Cost);
    if (w.status === "fulfilled") setWarehouse(w.value as Warehouse);
  }, [actingAs]);

  useEffect(() => {
    void load();
  }, [load]);

  // The first time the panel opens with no choice made, act as the first person listed.
  useEffect(() => {
    if (!scope || actingAs) return;
    const first = scope.actors.find((row) => row.kind === "person") ?? scope.actors[0];
    if (first) {
      setActingAs(first.id);
      setActor(first.id);
    }
  }, [scope, actingAs]);

  const act = async (item: WorkItem, action: string) => {
    setBusy(`${item.id}:${action}`);
    setNotice(null);
    try {
      const response = await fetch(`/api/workflow/${item.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, actor: actingAs || scope?.actor || "", note: "" }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string; item_state?: string };
      if (response.ok && body.ok) {
        setNotice({ kind: "ok", text: `${action} accepted on ${item.id}: now ${body.item_state}.` });
      } else {
        setNotice({ kind: "no", text: `${action} refused on ${item.id}: ${body.error ?? `HTTP ${response.status}`}` });
      }
      await load();
    } catch (e) {
      setNotice({ kind: "no", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  if (error) return <p className="pv-error">{error}</p>;
  if (!scope || !queue) return <p className="pv-skeleton">Reading the governance state…</p>;

  const mine = scope.kind === "person" ? queue.rows.filter((row) => row.routed_to === scope.role) : [];

  return (
    <div className="gv">
      <div className="gv-who">
        <div>
          <span className="gv-label">Acting as</span>
          <select
            value={actingAs}
            onChange={(e) => {
              setActingAs(e.target.value);
              setActor(e.target.value);
            }}
            aria-label="Acting as"
          >
            {scope.actors.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
          {scope.identity !== "session" && (
            <span className="gv-flag">shared-token mode: you are stating who you are, not proving it</span>
          )}
        </div>
        <div>
          <span className="gv-label">Identity check</span>
          <b>{scope.actor || "nobody"}</b> <span className="gv-role">{scope.label}</span>
          {scope.unrecognised && <span className="gv-flag">no role row: narrowed to the default role</span>}
        </div>
        <div>
          <span className="gv-label">May read</span>
          {scope.lobs.length > 0 ? scope.lobs.join(" · ") : "nothing yet (an agent works through the queue)"}
        </div>
        <div>
          <span className="gv-label">May do</span>
          {scope.can.length > 0 ? scope.can.join(" · ") : "nothing"}
        </div>
        <div>
          <span className="gv-label">Routed to me</span>
          {mine.length} of {queue.total} items
        </div>
      </div>

      {notice && (
        <p className={notice.kind === "ok" ? "gv-notice ok" : "gv-notice no"} role="status">
          {notice.text}
        </p>
      )}

      <h3 className="gv-head">
        Work queue <span className="gv-small">{queue.rule}</span>
      </h3>
      <div className="gv-states">
        {Object.entries(queue.counts).map(([state, count]) => (
          <span className={`gv-state ${state}`} key={state}>
            {state}
            <b>{count}</b>
            <i>{money(queue.exposure[state] ?? 0)}</i>
          </span>
        ))}
        <span className="gv-seeded">{queue.seeded_from}</span>
      </div>

      <div className="gv-table-wrap">
        <table className="gv-table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Object</th>
              <th scope="col">Tower</th>
              <th scope="col" className="r">
                Exposure
              </th>
              <th scope="col" className="r">
                Age
              </th>
              <th scope="col">Routed to</th>
              <th scope="col">State</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {queue.rows.slice(0, 14).map((item) => (
              <tr key={item.id}>
                <td className="mono">{item.id}</td>
                <td className="mono" title={item.object}>
                  {item.object}
                </td>
                <td>{item.tower}</td>
                <td className="r">{money(item.amount)}</td>
                <td className="r">{item.age_days}d</td>
                <td title={item.routing_reason}>{item.routed_to}</td>
                <td className={`st ${item.state}`} title={item.proposed_by ? `proposed by ${item.proposed_by}` : ""}>
                  {item.state}
                </td>
                <td className="gv-actions">
                  {Object.entries(ACTION_LABEL).map(([action, label]) => (
                    <button
                      type="button"
                      key={action}
                      className={action}
                      onClick={() => void act(item, action)}
                      disabled={busy === `${item.id}:${action}`}
                      title={`${label} ${item.id} as ${scope.actor}`}
                    >
                      {label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModelRisk actingAs={actingAs} onAfterRun={() => void load()} />

      <div className="gv-bottom">
        <div className="gv-panel">
          <h3 className="gv-head">
            Audit trail{" "}
            <span className={audit?.chain.ok ? "gv-chain ok" : "gv-chain no"}>
              {audit ? (audit.chain.ok ? `chain intact · ${audit.chain.entries} entries` : `chain broken at ${audit.chain.brokenAt}`) : "reading"}
            </span>
          </h3>
          {audit && audit.entries.length === 0 && <p className="gv-empty">Nothing yet: act on a work item and it appears here.</p>}
          {audit && audit.entries.length > 0 && (
            <ul className="gv-audit">
              {audit.entries.map((entry) => (
                <li key={entry.seq} className={entry.outcome}>
                  <span className="gv-seq">{String(entry.seq).padStart(3, "0")}</span>
                  <span className="gv-actor">{entry.actor}</span>
                  <span className="gv-action">{entry.action}</span>
                  <span className="gv-object">{entry.object}</span>
                  <span className="gv-hash" title={`hash ${entry.hash}`}>
                    {entry.hash.slice(0, 8)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="gv-note">
            Storage: {audit?.storage ?? "unknown"}. Hash-chained: an edited entry breaks the chain.
            {audit && ` ${audit.durability.note} Loaded ${audit.durability.loaded_at_boot} entries at boot`}
            {audit?.durability.chain_on_load && !audit.durability.chain_on_load.ok
              ? `; the file did not hold on load, breaking at entry ${audit.durability.chain_on_load.brokenAt}.`
              : "."}
          </p>
        </div>

        <div className="gv-panel">
          <h3 className="gv-head">
            Query cost <span className="gv-small">{cost ? `estimate · ${cost.basis}` : "reading"}</span>
          </h3>
          {cost && cost.routes.length === 0 && <p className="gv-empty">No metered calls yet.</p>}
          {cost && cost.routes.length > 0 && (
            <ul className="gv-cost">
              {cost.routes.slice(0, 8).map((row) => (
                <li key={row.route}>
                  <span className="gv-route">{row.route}</span>
                  <span className="gv-rows">{row.rows.toLocaleString()} rows</span>
                  <span className="gv-usd">${row.cost.toFixed(5)}</span>
                </li>
              ))}
              <li className="total">
                <span className="gv-route">All routes</span>
                <span className="gv-rows">{cost.totals.rows.toLocaleString()} rows</span>
                <span className="gv-usd">${cost.totals.cost.toFixed(5)}</span>
              </li>
            </ul>
          )}
          <p className="gv-note">
            {warehouse?.mode === "live"
              ? `Billed: reading ${warehouse.host ?? "the warehouse"} for its own usage. `
              : "Estimated, not billed: no warehouse is configured, so this is the route meter. "}
            <span title={warehouse?.reason ?? ""}>{cost?.storage ?? "in memory"}.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
