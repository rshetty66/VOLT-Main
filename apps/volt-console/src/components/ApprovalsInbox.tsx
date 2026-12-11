import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { Skeleton } from "./PageState";

/**
 * Orchestration: the approvals inbox. Every adjustment an agent or a person proposed that is waiting on a human,
 * sorted by risk, so the reviewer sees the dangerous ones first.
 *
 * The chain itself (four eyes, balanced lines, immutable once submitted, one release) is enforced by the volt-ledger
 * service behind /api/adjustments, not here. This screen only reads the queue, ranks it, and sends the action; a
 * refusal from the service is shown word for word, because a control that fires is information.
 *
 * The risk tiers below are a DEMO rule for the prototype, written on the screen so nobody mistakes it for a client
 * policy. A real engagement replaces the thresholds with the client's delegation of authority.
 */
export type Adjustment = {
  adj_id: string; level: string; period: string; product: string; reason_code: string; rationale: string;
  prepared_by: string; approved_by?: string | null; status: string; reverses: string | null; journal_ref: string | null;
  updated_at?: string;
};
type Line = { account: string; debit_minor: number; credit_minor: number };
export type Risk = "high" | "medium" | "low";
export type Item = Adjustment & { amount_minor: number | null; risk: Risk; why: string };

/** CAD in minor units (cents). */
export const HIGH_MINOR = 100_000_000; // CAD 1,000,000
export const MEDIUM_MINOR = 10_000_000; // CAD 100,000

export const RISK_RULE: Record<Risk, string> = {
  high: "GL-level entry, or CAD 1,000,000 and over",
  medium: "CAD 100,000 and over, a reversal, or an error correction",
  low: "instrument-level, under CAD 100,000",
};

/** The size of an entry is the sum of its debits (a balanced entry's credits are the same). */
export function amountOf(lines: Line[] | undefined): number | null {
  if (!lines?.length) return null;
  return lines.reduce((s, l) => s + (l.debit_minor || 0), 0);
}

/** The demo risk rule. An unknown amount is treated as high: the reviewer should look rather than assume small. */
export function riskOf(a: Pick<Adjustment, "level" | "reason_code" | "reverses">, amount: number | null): { risk: Risk; why: string } {
  if (a.level === "gl") return { risk: "high", why: "GL-level: posts past instrument lineage" };
  if (amount === null) return { risk: "high", why: "amount not readable" };
  if (amount >= HIGH_MINOR) return { risk: "high", why: "CAD 1m and over" };
  if (amount >= MEDIUM_MINOR) return { risk: "medium", why: "CAD 100k and over" };
  if (a.reverses) return { risk: "medium", why: `reverses ${a.reverses}` };
  if (a.reason_code === "ERROR_CORRECTION") return { risk: "medium", why: "error correction" };
  return { risk: "low", why: "instrument-level, under CAD 100k" };
}

/** What a person can do next, by status. Only the two waiting states belong in the inbox. */
export const NEXT: Record<string, ("approve" | "reject" | "release")[]> = {
  SUBMITTED: ["approve", "reject"],
  APPROVED: ["release"],
};

const ORDER: Risk[] = ["high", "medium", "low"];

/** Waiting items by risk, the largest first within each tier. */
export function byRisk(items: Item[]): Record<Risk, Item[]> {
  const out: Record<Risk, Item[]> = { high: [], medium: [], low: [] };
  for (const i of items) out[i.risk].push(i);
  for (const r of ORDER) out[r].sort((x, y) => (y.amount_minor ?? Infinity) - (x.amount_minor ?? Infinity));
  return out;
}

export const cad = (minor: number | null) =>
  minor === null ? "amount n/a" : `CAD ${(minor / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;

const MIN_REJECT = 10;
const RISK_ICON: Record<string, string> = { high: "▲", medium: "◆", low: "●" };

/** Why the inbox could not be read, in words: signed out means "sign in as an approver", never a status code. */
export function approverError(e: unknown): FriendlyError {
  const f = friendlyError(e, "Sign in as an approver to see adjustments waiting on you.");
  return f.kind === "down" ? { kind: "down", title: "Couldn't reach the ledger service." } : f.kind === "other" ? { kind: "other", title: "Couldn't read the adjustments." } : f;
}

/** Why the ledger service refused an action, without request paths or status codes. */
export function refusal(status: number, payload: { error?: string; data?: { message?: string } }): string {
  if (status === 401 || status === 403) return "sign in as an approver to act on this adjustment.";
  const said = payload.data?.message ?? (payload.error && !/\/api\/|\b\d{3}\b/.test(payload.error) ? payload.error : undefined);
  return said ?? (status >= 500 ? "couldn't reach the ledger service. Try again." : "the ledger service refused this action.");
}

export function ApprovalsInbox() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState<FriendlyError | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = async () => {
    setFailed(null);
    try {
      const c = await getJSON<{ configured: boolean }>("/api/adjustments/status/configured");
      setConfigured(c.configured);
      if (!c.configured) return;
      const all = await getJSON<{ data: Adjustment[] }>("/api/adjustments");
      const waiting = (Array.isArray(all.data) ? all.data : []).filter((a) => NEXT[a.status]).slice(0, 40);
      const read = await Promise.all(waiting.map(async (a) => {
        const one = await getJSON<{ data: { request: { lines: Line[] } } }>(`/api/adjustments/${a.adj_id}`).catch(() => null);
        const amount_minor = amountOf(one?.data?.request?.lines);
        return { ...a, amount_minor, ...riskOf(a, amount_minor) };
      }));
      setItems(read);
    } catch (failure) {
      setFailed(approverError(failure));
    }
  };
  useEffect(() => { void load(); }, []);

  const act = async (id: string, action: "approve" | "reject" | "release") => {
    setBusy(`${id}:${action}`);
    setMessage("");
    setConfirm("");
    try {
      const response = await fetch(`/api/adjustments/${id}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "release" ? {} : { note: notes[id] ?? "" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.status === "refused") {
        setMessage(`${id}: ${refusal(response.status, payload)}`);
      } else {
        setMessage(`${id}: ${action === "approve" ? "approved" : action === "reject" ? "rejected" : "released"}`);
      }
      await load();
    } finally {
      setBusy("");
    }
  };

  const groups = byRisk(items);
  const high = groups.high.length;
  const headline =
    failed?.kind === "auth"
      ? failed.title
      : failed
        ? failed.title
        : configured === false
          ? "No adjustments can be approved until the ledger service is connected."
          : configured === null
            ? "Reading the adjustments waiting on you…"
            : `${items.length} adjustment${items.length === 1 ? "" : "s"} wait${items.length === 1 ? "s" : ""} on an approver; ${high} ${high === 1 ? "is" : "are"} high risk.`;
  return (
    <div className="ai bd">
      <header className="ai-head bd-head">
        <p className="bd-eyebrow">Banking · Close · Approvals inbox</p>
        <h1 className="bd-headline">{headline}</h1>
        <p className="bd-caption">Highest risk first. The ledger service enforces four eyes; this screen cannot approve what it would refuse.</p>
      </header>
      <div className="ai-rule" aria-label="Demo risk rule">
        <b>Demo risk rule (not a client policy)</b>
        {ORDER.map((r) => <span key={r} className={`ai-tag ${r}`}><i aria-hidden="true">{RISK_ICON[r]}</i> {r[0].toUpperCase() + r.slice(1)} risk: {RISK_RULE[r]}</span>)}
      </div>
      {message && <div className="ai-msg" role="status">{message}</div>}
      {failed && (
        <div className="bd-empty" role="alert">
          <b>{failed.kind === "auth" ? "You are not signed in as an approver." : failed.title}</b>
          <p>{failed.kind === "auth" ? "Adjustments waiting on an approver show here once you sign in with an approver role." : "Nothing has been approved or rejected. Try again in a moment."}</p>
          {failed.kind !== "auth" && <button className="bd-btn" onClick={() => void load()}>Retry</button>}
        </div>
      )}
      {configured === null && !failed && <Skeleton blocks={[3]} label="Reading the adjustments" />}
      {configured === false && (
        <div className="ai-empty">
          <b>The adjustment service is not connected.</b>
          <span className="muted">Connect the ledger service in the console settings. Until then nothing can be proposed or approved, so the inbox is empty rather than showing sample entries.</span>
        </div>
      )}
      {configured && !items.length && <div className="ai-empty"><b>Nothing is waiting.</b><span className="muted">Submitted and approved adjustments appear here.</span></div>}
      {configured && items.length > 0 && (
        <div className="ai-cols">
          {ORDER.map((r) => (
            <section key={r} className={`ai-col ${r}`} aria-label={`${r} risk`}>
              <h3>{r} <span className="muted">{groups[r].length}</span></h3>
              {groups[r].map((i) => (
                <article key={i.adj_id} className="ai-card">
                  <div className="ai-top"><b>{i.adj_id}</b><span className="ai-amt">{cad(i.amount_minor)}</span></div>
                  <div className="muted">{i.level} · {i.reason_code} · {i.product} · {i.period}</div>
                  <div className="ai-why">{i.why}</div>
                  <div className="ai-rat">{i.rationale}</div>
                  <div className="muted">Prepared by {i.prepared_by} · {i.status.toLowerCase()}</div>
                  {i.status === "SUBMITTED" && (
                    <input
                      className="ai-note"
                      placeholder="Note (a rejection needs 10+ characters)"
                      value={notes[i.adj_id] ?? ""}
                      maxLength={600}
                      onChange={(e) => setNotes((n) => ({ ...n, [i.adj_id]: e.target.value }))}
                    />
                  )}
                  <div className="ai-acts">
                    {NEXT[i.status].map((action) => {
                      const key = `${i.adj_id}:${action}`;
                      const asks = action === "reject" && confirm !== key;
                      return (
                        <button
                          key={action}
                          className={`bd-btn${action === "reject" ? " danger" : action === "release" ? " ghost" : ""}`}
                          disabled={!!busy || (action === "reject" && (notes[i.adj_id] ?? "").trim().length < MIN_REJECT)}
                          onClick={() => (asks ? setConfirm(key) : void act(i.adj_id, action))}
                        >
                          {action === "reject" ? (confirm === key ? "Confirm reject" : "Reject") : action === "approve" ? "Approve" : "Release"}
                        </button>
                      );
                    })}
                    {confirm.startsWith(`${i.adj_id}:`) && <button className="bd-btn ghost" onClick={() => setConfirm("")}>Cancel</button>}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
