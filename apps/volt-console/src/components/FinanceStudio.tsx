import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";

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
  products: { total: number; posted: number; uninstantiated: number; instruments: number };
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number; domains: string[] };
  fx: { lines: number; currencies: number; difference: number; explained: number; residual: number };
  gates: { passed: number; total: number; byArea: Record<string, number>; failures: Gate[] };
  exceptions: { arc: string; type: string; journals: number; products: number; reason: string }[];
  close: { latest: null | { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string }; tasks: { stage: string; tasks: number; complete: number }[] };
  gaap: { rules: number; material_rules: number };
};
type CoverageRow = {
  product: string; group: string; lob: string; events: number; sources: string;
  instruments: number; journals: number; accounts: number; fim_lines: number;
  status: string; note: string;
};
type Coverage = { generated: string; rows: CoverageRow[]; products_total: number; posted: number; uninstantiated: number };
type Flow = {
  src: string; arc: string; event: string; fpr: string; domain: string; line4: string;
  account: string; account_name: string; fs_line: string; segment: string; product: string; journals: number; dr: number;
};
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

type Tab = "overview" | "lineage" | "coverage" | "fx" | "close";

const money = (v: number) => (v < 0 ? "-" : "") + "$" + Math.abs(Math.round(v)).toLocaleString();
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function FinanceStudio() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    getJSON<Overview>("/api/finance/overview")
      .then((data) => {
        if (!live) return;
        setOverview(data);
        setError("");
      })
      .catch((failure) => {
        if (live) setError(errText(failure));
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="stack">
      <header className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>Finance Studio</h1>
          <p className="muted" style={{ margin: 0 }}>
            The Databricks finance model: product coverage, FIM lineage, rate-version reconciliation and the close.
            Read-only, generated {overview?.generated ?? "…"} from Unity Catalog.
          </p>
        </div>
      </header>

      <div className="pills">
        {(["overview", "coverage", "lineage", "fx", "close"] as Tab[]).map((id) => (
          <button
            key={id}
            className={`pill${tab === id ? " active" : ""}`}
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
          >
            {id === "fx" ? "FX reconciliation" : id.charAt(0).toUpperCase() + id.slice(1)}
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
                <td className="muted">{r.note}</td>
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
  const [data, setData] = useState<Lineage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ product });
    if (segment) params.set("segment", segment);
    if (query.trim()) params.set("q", query.trim());
    setError("");
    getJSON<Lineage>(`/api/finance/lineage?${params.toString()}`)
      .then(setData)
      .catch((f) => setError(errText(f)));
  }, [product, segment, query]);

  const topFlows = useMemo(() => data?.flows.slice(0, 60) ?? [], [data]);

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
      </div>

      {error && <p className="muted">{error}</p>}
      {data && (
        <Kpis items={[
          ["Flows in view", `${data.totals.flows} / ${data.totals.of_flows}`, `${data.totals.events} business events`],
          ["Journals", data.totals.journals.toLocaleString(), `of ${data.totals.journals_all.toLocaleString()} in the ledger`],
          ["FIM lines touched", String(data.totals.fim_lines), `${data.totals.accounts} accounts`],
          ["Debit", money(data.totals.debit), "posted to the accounts in view"],
        ]} />
      )}
      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr>
              <th>Source</th><th>Event</th><th>FIM line</th><th>Domain</th>
              <th>Account</th><th>Statement line</th><th>Product</th><th>Segment</th><th>Journals</th>
            </tr></thead>
            <tbody>
              {topFlows.map((f, index) => (
                <tr key={`${f.src}-${f.arc}-${f.fpr}-${f.account}-${index}`}>
                  <td>{f.src}</td>
                  <td>{f.event}</td>
                  <td>{f.fpr} · {f.line4 || f.domain}</td>
                  <td className="muted">{f.domain}</td>
                  <td>{f.account} · {f.account_name}</td>
                  <td className="muted">{f.fs_line}</td>
                  <td>{f.product}</td>
                  <td>{f.segment}</td>
                  <td>{f.journals.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.truncated && <p className="muted">Showing the first 60 of {data.totals.flows} flows. Narrow the filter to see more.</p>}
        </div>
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
