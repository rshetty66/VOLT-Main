import { useEffect, useMemo, useRef, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { LineageView, type LineageFlow } from "./FinanceLineageFlow";

/**
 * Finance Studio: the Databricks finance model, read-only.
 *
 * Four surfaces over one snapshot (GET /api/finance/*): product coverage, the
 * FIM lineage with a product filter, the FX rate-version reconciliation, and
 * the close with its consolidation bridge. Every figure arrives from the
 * server; this file arranges and labels them, and shows the snapshot's own
 * timestamp so a stale file is visible.
 */

type Gate = { gate: string; status: string; detail: string };
type Overview = {
  generated: string;
  source?: "warehouse" | "stale" | "snapshot";
  live_error?: string | null;
  build_seconds?: number;
  products: { total: number; posted: number; uninstantiated: number; instruments: number };
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number; domains: string[] };
  fx: { lines: number; currencies: number; difference: number; explained: number; residual: number };
  gates: { passed: number; total: number; byArea: Record<string, number>; failures: Gate[] };
  exceptions: { arc: string; type: string; journals: number; products: number; reason: string }[];
  close: { latest: null | { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string }; tasks: { stage: string; tasks: number; complete: number }[] };
  gaap: { rules: number; material_rules: number; error?: string };
};
type CoverageRow = {
  product: string; group: string; lob: string; events: number; sources: string;
  instruments: number; journals: number; accounts: number; fim_lines: number;
  status: string; note: string;
};
type Coverage = { generated: string; rows: CoverageRow[]; products_total: number; posted: number; uninstantiated: number };
type Flow = LineageFlow;
type Lineage = {
  generated: string;
  totals: { flows: number; of_flows: number; journals: number; journals_all: number; debit: number; fim_lines: number; accounts: number; events: number };
  facets: { products: { key: string; journals: number }[]; segments: { key: string; journals: number }[]; domains: { key: string; journals: number }[] };
  flows: Flow[];
  truncated: boolean;
};
type Fx = {
  generated: string;
  lines: number; currencies: number; difference: number; explained: number; residual: number;
  by_currency: { currency: string; functional: number; expected: number; actual: number; difference: number; explained: number; residual: number; volt_rate: number; consol_rate: number }[];
  gates: Gate[];
};
type Close = {
  generated: string;
  runs: { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string }[];
  tasks: { stage: string; tasks: number; complete: number }[];
  gates: Gate[];
};

type Tab = "overview" | "lineage" | "coverage" | "fx" | "close" | "adjustments";

const money = (v: number) => (v < 0 ? "-" : "") + "$" + Math.abs(Math.round(v)).toLocaleString();
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function FinanceStudio() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = (refresh = false) => {
    setLoading(true);
    return getJSON<Overview>(`/api/finance/overview${refresh ? "?refresh=1" : ""}`)
      .then((data) => {
        setOverview(data);
        setError("");
      })
      .catch((failure) => setError(errText(failure)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="stack fin-canvas">
      <header className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>Finance Studio</h1>
          <p className="muted" style={{ margin: 0 }}>
            The Databricks finance model: product coverage, FIM lineage, rate-version reconciliation and the close.
            Read-only,{" "}
            {overview?.source === "warehouse"
              ? "read live from Unity Catalog"
              : overview?.source === "stale"
                ? "last read live from Unity Catalog"
                : "from the snapshot on disk"}{" "}
            {overview ? `at ${overview.generated}` : "…"}
            {overview?.source === "stale"
              ? `. The warehouse is not answering now: ${overview.live_error ?? "no reason returned"}. These figures are from that read.`
              : overview?.build_seconds
                ? ` (${overview.build_seconds}s, every query in that read).`
                : "."}
          </p>
        </div>
        <div className="row">
          <span className="muted" style={{ fontSize: "var(--fs-3)" }}>
            {overview?.source === "warehouse" ? "live" : overview?.source === "stale" ? "stale" : "snapshot"}
          </span>
          <button className="btn" disabled={loading} onClick={() => void load(true)}>
            {loading ? "Reading…" : "Read again"}
          </button>
        </div>
      </header>

      <div className="pills">
        {(["overview", "lineage", "coverage", "fx", "close", "adjustments"] as Tab[]).map((id) => (
          <button
            key={id}
            className={`pill${tab === id ? " active" : ""}`}
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
          >
            {id === "fx" ? "FX reconciliation" : id === "lineage" ? "Lineage & FIM" : id.charAt(0).toUpperCase() + id.slice(1)}
          </button>
        ))}
      </div>

      {error && (
        <div className="card">
          <strong>Finance snapshot not available.</strong>
          <p className="muted" style={{ margin: "6px 0 0" }}>{error}</p>
        </div>
      )}

      {loading && !overview && <p className="muted">Reading the snapshot…</p>}

      {overview && tab === "overview" && <OverviewPanel data={overview} />}
      {overview && tab === "coverage" && <CoveragePanel />}
      {overview && tab === "lineage" && <LineagePanel />}
      {overview && tab === "fx" && <FxPanel />}
      {overview && tab === "close" && <ClosePanel />}
      {overview && tab === "adjustments" && <AdjustmentsPanel />}
    </div>
  );
}

function Kpis({ items }: { items: [string, string, string][] }) {
  return (
    <div className="grid">
      {items.map(([label, value, note]) => (
        <div className="card" key={label}>
          <div className="muted" style={{ fontSize: "var(--fs-2)", letterSpacing: "0.06em", textTransform: "uppercase" }}>{label}</div>
          <div style={{ fontSize: "var(--fs-7)", fontWeight: 600 }}>{value}</div>
          <div className="muted" style={{ fontSize: "var(--fs-3)" }}>{note}</div>
        </div>
      ))}
    </div>
  );
}

function Gates({ gates }: { gates: Gate[] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Gate</th><th>Status</th><th>Evidence</th></tr></thead>
        <tbody>
          {gates.map((g) => (
            <tr key={g.gate}>
              <td>{g.gate}</td>
              <td style={{ color: g.status === "PASS" ? "var(--accent)" : "#E0705A" }}>{g.status}</td>
              <td className="muted">{g.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OverviewPanel({ data }: { data: Overview }) {
  const close = data.close.latest;
  const taskTotal = data.close.tasks.reduce((t, s) => t + s.tasks, 0);
  const taskDone = data.close.tasks.reduce((t, s) => t + s.complete, 0);
  return (
    <div className="stack">
      <Kpis items={[
        ["Products posting", `${data.products.posted} / ${data.products.total}`, `${data.products.uninstantiated} carry no instruments`],
        ["Journals", data.journals.count.toLocaleString(), `${(data.journals.count - data.journals.outside_lineage).toLocaleString()} resolve to a FIM line`],
        ["FIM lines in use", `${data.taxonomy.fim_lines_in_use} / ${data.taxonomy.fim_lines}`, `${data.taxonomy.rules} posting rules`],
        ["Gates", `${data.gates.passed} / ${data.gates.total}`, data.gates.failures.length ? `${data.gates.failures.length} failing` : "all passing"],
        ["FX difference", money(data.fx.difference), `residual ${money(data.fx.residual)} after rate version`],
        ["Close tasks", `${taskDone} / ${taskTotal}`, close ? `${close.period} · ${close.entities} entities` : ""],
      ]} />

      <div className="grid">
        <div className="card">
          <h3>Gate evidence by area</h3>
          <table className="table">
            <tbody>
              {Object.entries(data.gates.byArea).map(([area, count]) => (
                <tr key={area}><td>{area.toUpperCase()}</td><td>{count} checks</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Consolidation bridge</h3>
          {close ? (
            <table className="table">
              <tbody>
                <tr><td>Pre-consolidation</td><td>{money(close.pre)}</td></tr>
                <tr><td>Eliminations</td><td>{money(-Math.abs(close.elim))}</td></tr>
                <tr><td>Consolidated</td><td>{money(close.post)}</td></tr>
                <tr><td>Translation reserve</td><td>{money(close.cta)}</td></tr>
              </tbody>
            </table>
          ) : <p className="muted">No consolidation run in the snapshot.</p>}
        </div>
        <div className="card">
          <h3>Outside the taxonomy</h3>
          {data.exceptions.length ? (
            <table className="table">
              <thead><tr><th>Category</th><th>Journals</th><th>Why</th></tr></thead>
              <tbody>
                {data.exceptions.map((e) => (
                  <tr key={`${e.arc}-${e.type}`}>
                    <td>{e.arc}</td><td>{e.journals}</td><td className="muted">{e.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted">Every category is mapped to a posting rule.</p>}
        </div>
      </div>
    </div>
  );
}

function CoveragePanel() {
  const [data, setData] = useState<Coverage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<Coverage>("/api/finance/coverage").then(setData).catch((f) => setError(errText(f)));
  }, []);
  if (error) return <p className="muted">{error}</p>;
  if (!data) return <p className="muted">Reading coverage…</p>;
  return (
    <div className="stack">
      <Kpis items={[
        ["In the master", String(data.products_total), "declared products"],
        ["Posting", String(data.posted), "instrumented and posting"],
        ["Not in this book", String(data.uninstantiated), "no instruments, so no journals"],
      ]} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr>
            <th>Product</th><th>Line of business</th><th>Events</th><th>Sources</th>
            <th>Instruments</th><th>Journals</th><th>FIM lines</th><th>Status</th><th>Why</th>
          </tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.product}>
                <td>{r.product} · {r.group}</td>
                <td>{r.lob}</td>
                <td>{r.events}</td>
                <td className="muted">{r.sources}</td>
                <td>{r.instruments.toLocaleString()}</td>
                <td>{r.journals.toLocaleString()}</td>
                <td>{r.fim_lines}</td>
                <td style={{ color: r.status === "POSTED" ? "var(--accent)" : "#E8C068" }}>
                  {r.status === "POSTED" ? "posted" : "not instantiated"}
                </td>
                <td className="muted">{r.status === "POSTED" ? "" : r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LineagePanel() {
  const [product, setProduct] = useState("all");
  const [segment, setSegment] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"table" | "picture">("table");
  const [limit, setLimit] = useState(150);
  const [data, setData] = useState<Lineage | null>(null);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => {
    // The graph reads every flow in the filter, not the first page of them.
    const params = new URLSearchParams({ product, limit: "1000" });
    if (segment) params.set("segment", segment);
    if (query.trim()) params.set("q", query.trim());
    setError("");
    // Typing sends several reads; only the newest may land, or a slow early keystroke answers for a query the reader
    // has already replaced.
    const ticket = request.current + 1;
    request.current = ticket;
    getJSON<Lineage>(`/api/finance/lineage?${params.toString()}`)
      .then((next) => { if (request.current === ticket) setData(next); })
      .catch((f) => { if (request.current === ticket) setError(errText(f)); });
  }, [product, segment, query]);

  const rows = useMemo(() => data?.flows.slice(0, limit) ?? [], [data, limit]);

  return (
    <div className="stack">
      <div className="row">
        <label className="muted" htmlFor="fin-product">Product</label>
        <select id="fin-product" className="btn" value={product} onChange={(e) => setProduct(e.target.value)}>
          <option value="all">All products</option>
          {(data?.facets.products ?? []).map((p) => (
            <option key={p.key} value={p.key}>{p.key} · {p.journals.toLocaleString()} journals</option>
          ))}
        </select>
        <label className="muted" htmlFor="fin-segment">Segment</label>
        <select id="fin-segment" className="btn" value={segment} onChange={(e) => setSegment(e.target.value)}>
          <option value="">All segments</option>
          {(data?.facets.segments ?? []).map((s) => (
            <option key={s.key} value={s.key}>{s.key}</option>
          ))}
        </select>
        <input
          className="btn"
          placeholder="find an account, event or FIM line"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="pills" role="tablist" aria-label="Lineage layout">
          <button
            className={`pill${mode === "table" ? " active" : ""}`}
            role="tab"
            aria-selected={mode === "table"}
            onClick={() => setMode("table")}
          >
            Table
          </button>
          <button
            className={`pill${mode === "picture" ? " active" : ""}`}
            role="tab"
            aria-selected={mode === "picture"}
            onClick={() => setMode("picture")}
          >
            Picture
          </button>
        </div>
      </div>

      {error && <p className="muted">{error}</p>}
      {data && (
        <Kpis items={[
          ["Flows in view", `${data.totals.flows} / ${data.totals.of_flows}`,
            `${data.totals.events} business ${data.totals.events === 1 ? "event" : "events"}`],
          ["Journal legs", data.totals.journals.toLocaleString(),
            data.totals.flows === data.totals.of_flows
              ? `across ${data.totals.journals_all.toLocaleString()} journals in the ledger`
              : `on ${data.totals.flows.toLocaleString()} of ${data.totals.of_flows.toLocaleString()} flows`],
          ["FIM lines touched", String(data.totals.fim_lines), `${data.totals.accounts} accounts`],
          ["Debit", money(data.totals.debit), "posted to the accounts in view"],
        ]} />
      )}

      {data && mode === "picture" && <LineageView flows={data.flows} viewTotals={data.totals} />}

      {data && mode === "table" && (
        <>
          <div className="fin-table-wrap">
            <table className="table fin-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Business event</th>
                  <th>FIM line</th>
                  <th>Domain</th>
                  <th>Ledger account</th>
                  <th>Statement line</th>
                  <th>Posting rule</th>
                  <th style={{ textAlign: "right" }}>Journals</th>
                  <th style={{ textAlign: "right" }}>Debit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f, index) => (
                  <tr key={`${f.src}-${f.arc}-${f.fpr}-${f.account}-${index}`}>
                    <td>{f.src}</td>
                    <td>
                      <span className="mono">{f.arc}</span>
                      <br />
                      <span className="muted">{f.event}</span>
                    </td>
                    <td>
                      <span className="mono">{f.fpr}</span>
                      <br />
                      <span className="muted">{f.line4 || f.line}</span>
                    </td>
                    <td className="muted">{f.domain}</td>
                    <td>
                      <span className="mono">{f.account}</span> {f.account_name}
                    </td>
                    <td>{f.fs_line}</td>
                    <td className="fin-rule">
                      <span className="fin-dr">Dr {f.rule_dr}</span>
                      <br />
                      <span className="fin-cr">Cr {f.rule_cr}</span>
                    </td>
                    <td className="fin-num">{f.journals.toLocaleString()}</td>
                    <td className="fin-num">{f.dr ? money(f.dr) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted">
              Showing {rows.length.toLocaleString()} of {data.totals.flows.toLocaleString()} flows in view, sorted by
              journal legs
              {data.totals.of_flows !== data.totals.flows
                ? ` (${data.totals.of_flows.toLocaleString()} before the filter).`
                : "."}
            </span>
            <span className="row">
              {[150, 400, 1000].map((n) => (
                <button
                  key={n}
                  className={`pill${limit === n ? " active" : ""}`}
                  onClick={() => setLimit(n)}
                  aria-pressed={limit === n}
                >
                  {n.toLocaleString()}
                </button>
              ))}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function FxPanel() {
  const [data, setData] = useState<Fx | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<Fx>("/api/finance/fx").then(setData).catch((f) => setError(errText(f)));
  }, []);
  if (error) return <p className="muted">{error}</p>;
  if (!data) return <p className="muted">Reading the reconciliation…</p>;
  const attributed = data.difference === 0 ? 0 : data.explained / data.difference;
  return (
    <div className="stack">
      <Kpis items={[
        ["Translation lines", data.lines.toLocaleString(), `${data.currencies} currencies`],
        ["Difference", money(data.difference), "VOLT expected against consolidation"],
        ["Explained by rate version", money(data.explained), `covers ${pct(attributed)} of it`],
        ["Unexplained residual", money(data.residual), data.residual === 0 ? "nil" : "needs a story"],
      ]} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr>
            <th>Currency</th><th>Functional</th><th>VOLT expected</th><th>Consolidation</th>
            <th>Difference</th><th>Explained</th><th>Residual</th><th>VOLT rate</th><th>Consolidation rate</th>
          </tr></thead>
          <tbody>
            {data.by_currency.map((c) => (
              <tr key={c.currency}>
                <td>{c.currency}</td>
                <td>{money(c.functional)}</td>
                <td>{money(c.expected)}</td>
                <td>{money(c.actual)}</td>
                <td style={{ color: c.difference < 0 ? "#E0705A" : "var(--accent)" }}>{money(c.difference)}</td>
                <td>{money(c.explained)}</td>
                <td style={{ color: Math.abs(c.residual) > 1 ? "#E8C068" : undefined }}>{money(c.residual)}</td>
                <td>{c.volt_rate.toFixed(4)}</td>
                <td>{c.consol_rate.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Gates gates={data.gates} />
    </div>
  );
}

function ClosePanel() {
  const [data, setData] = useState<Close | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<Close>("/api/finance/close").then(setData).catch((f) => setError(errText(f)));
  }, []);
  if (error) return <p className="muted">{error}</p>;
  if (!data) return <p className="muted">Reading the close…</p>;
  const latest = data.runs[data.runs.length - 1];
  return (
    <div className="stack">
      <div className="grid">
        <div className="card">
          <h3>Consolidation</h3>
          {latest ? (
            <table className="table">
              <tbody>
                <tr><td>Period</td><td>{latest.period}</td></tr>
                <tr><td>Entities</td><td>{latest.entities}</td></tr>
                <tr><td>Pre-consolidation</td><td>{money(latest.pre)}</td></tr>
                <tr><td>Eliminations</td><td>{money(-Math.abs(latest.elim))}</td></tr>
                <tr><td>Consolidated</td><td>{money(latest.post)}</td></tr>
                <tr><td>Translation reserve</td><td>{money(latest.cta)}</td></tr>
                <tr><td>Status</td><td>{latest.status}</td></tr>
              </tbody>
            </table>
          ) : <p className="muted">No run.</p>}
        </div>
        <div className="card">
          <h3>Tasks by banking day</h3>
          <table className="table">
            <thead><tr><th>Stage</th><th>Complete</th><th>Tasks</th></tr></thead>
            <tbody>
              {data.tasks.map((t) => (
                <tr key={t.stage}><td>{t.stage}</td><td>{t.complete}</td><td>{t.tasks}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Gates gates={data.gates} />
    </div>
  );
}

type Adjustment = {
  adj_id: string; level: string; period: string; product: string; reason_code: string;
  rationale: string; prepared_by: string; approved_by: string | null; status: string;
  reverses: string | null; journal_ref: string | null; updated_at: string;
};

const STATUS_ACTIONS: Record<string, ("submit" | "approve" | "reject" | "release" | "reverse")[]> = {
  DRAFT: ["submit"],
  SUBMITTED: ["approve", "reject"],
  APPROVED: ["release"],
  RELEASED: ["reverse"],
};

/**
 * The approval chain, driven from here but decided by the service. This screen
 * cannot approve anything the service would refuse: it sends the action and
 * shows the refusal verbatim, because a control that fires is information.
 */
function AdjustmentsPanel() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [rows, setRows] = useState<Adjustment[]>([]);
  const [owed, setOwed] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState({
    period: "2026-03", product: "PRD-05", reason_code: "ECL_MOVEMENT",
    rationale: "Stage 2 migration on the March book", instrument_id: "PRD-05-00001",
    account_dr: "150210", account_cr: "510100", amount: "125000",
  });

  const load = () => {
    getJSON<{ configured: boolean }>("/api/adjustments/status/configured")
      .then((c) => {
        setConfigured(c.configured);
        if (!c.configured) return;
        return Promise.all([
          getJSON<{ status: string; data: Adjustment[] }>("/api/adjustments")
            .then((r) => setRows(Array.isArray(r.data) ? r.data : [])),
          getJSON<{ status: string; data: { releases: string[] } }>("/api/adjustments/ledger/pending-rebuild")
            .then((r) => setOwed(r.data?.releases ?? [])),
        ]);
      })
      .catch((failure) => setMessage(errText(failure)));
  };

  /** One rebuild for however many releases are owed one. */
  const reconcile = async () => {
    setMessage("");
    const response = await fetch("/api/adjustments/ledger/reconcile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "refused") {
      setMessage(payload.error ?? `${payload.data?.code ?? "failed"}: ${payload.data?.message ?? response.status}`);
      return;
    }
    const rebuilt = payload.data?.releases ?? [];
    setMessage(rebuilt.length ? `reconciled ${rebuilt.join(", ")}` : "nothing was owed a rebuild");
    load();
  };

  useEffect(load, []);

  const post = async (path: string, body?: unknown) => {
    setMessage("");
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setMessage(payload.error ?? `Request failed (${response.status})`);
      return;
    }
    if (payload.status === "refused") {
      setMessage(`${payload.data?.code}: ${payload.data?.message}`);
      return;
    }
    setMessage(`${payload.data?.adj_id ?? ""} ${payload.data?.status ?? "saved"}`.trim());
    load();
  };

  const create = () => {
    const minor = Math.round(Number(draft.amount) * 100);
    post("/api/adjustments", {
      level: "instrument",
      period: draft.period,
      product: draft.product,
      reason_code: draft.reason_code,
      rationale: draft.rationale,
      instrument_id: draft.instrument_id,
      arc_id: "ECL_BUILD",
      currency: "CAD",
      lines: [
        { account: draft.account_dr, entity: "E001", segment: "retail", product: draft.product, debit_minor: minor, credit_minor: 0 },
        { account: draft.account_cr, entity: "E001", segment: "retail", product: draft.product, debit_minor: 0, credit_minor: minor },
      ],
    });
  };

  const field = (key: keyof typeof draft) => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value }),
    className: "btn",
  });

  if (configured === false) {
    return (
      <div className="card">
        <strong>The adjustment service is not configured.</strong>
        <p className="muted" style={{ marginBottom: 0 }}>
          Set VOLT_LEDGER_URL and VOLT_LEDGER_TOKEN to reach the approval chain. Until then nothing
          can be drafted, approved or released, because the service is the only writer.
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card">
        <h3>Draft an adjustment</h3>
        <div className="row">
          <input {...field("period")} aria-label="period" style={{ width: 90 }} />
          <input {...field("product")} aria-label="product" style={{ width: 90 }} />
          <input {...field("reason_code")} aria-label="reason code" style={{ width: 150 }} />
          <input {...field("account_dr")} aria-label="debit account" style={{ width: 90 }} />
          <input {...field("account_cr")} aria-label="credit account" style={{ width: 90 }} />
          <input {...field("amount")} aria-label="amount" style={{ width: 100 }} />
          <button className="btn primary" onClick={create}>Prepare draft</button>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <input {...field("instrument_id")} aria-label="instrument" style={{ width: 160 }} />
          <input {...field("rationale")} aria-label="rationale" style={{ flex: 1, minWidth: 240 }} />
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Preparing is not approving. The service refuses your own approval, and it refuses to release
          anything without a Databricks writer configured.
        </p>
      </div>

      {message && <p className="muted">{message}</p>}

      <div className="card">
        <div className="row" style={{ alignItems: "baseline", justifyContent: "space-between" }}>
          <strong>
            Trial-balance rebuild
            <span style={{ color: owed.length ? "#E8C068" : "var(--accent)", marginLeft: 8 }}>
              {owed.length ? `${owed.length} owed` : "in step"}
            </span>
          </strong>
          {owed.length > 0 && <button className="btn" onClick={reconcile}>Reconcile now</button>}
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          {owed.length
            ? `Released, not yet in the trial balance: ${owed.join(", ")}. A release writes its journal and stops; the rebuild is owed until someone runs it, so a reviewer can see the gap rather than assume it closed.`
            : "Every released adjustment is in the trial balance and the source-system cut."}
        </p>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead><tr>
            <th>Adjustment</th><th>Status</th><th>Period</th><th>Product</th><th>Reason</th>
            <th>Prepared by</th><th>Approved by</th><th>Journal</th><th>Move it</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.adj_id}>
                <td>{r.adj_id}</td>
                <td style={{ color: r.status === "RELEASED" ? "var(--accent)" : undefined }}>{r.status}</td>
                <td>{r.period}</td>
                <td>{r.product}</td>
                <td className="muted">{r.reason_code}</td>
                <td>{r.prepared_by}</td>
                <td>{r.approved_by ?? "—"}</td>
                <td>{r.journal_ref ?? "—"}</td>
                <td>
                  <div className="row">
                    {(STATUS_ACTIONS[r.status] ?? []).map((action) => (
                      <button
                        key={action}
                        className="btn sm"
                        onClick={() => post(`/api/adjustments/${r.adj_id}/${action}`,
                          action === "reject" || action === "reverse" ? { note: "see the linked evidence" } : {})}
                      >
                        {action}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={9} className="muted">No adjustments yet. A draft is the first step, not a posting.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
