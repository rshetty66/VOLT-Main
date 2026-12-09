import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";

/** One flow of the FIM lineage, as GET /api/finance/lineage returns it (a Databricks query result). */
export type Flow = {
  src: string; arc: string; event: string; rule_dr: string; rule_cr: string; fpr: string; domain: string;
  line: string; line4: string; account: string; account_name: string; fs_line: string; segment: string;
  product: string; journals: number; dr: number;
};
type Lineage = { generated: string; totals: { flows: number; of_flows: number; journals: number; journals_all: number }; flows: Flow[]; truncated: boolean };
type Gate = { gate: string; status: string; detail: string };
type Overview = {
  generated: string; source?: string; catalog: string;
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number };
  gates: { passed: number; total: number };
  gaap: { rules: number; material_rules: number };
};
type Gaap = { gates: Gate[] };

/** The chain, left to right: where a number comes from, to where it is reported. */
export const HOPS = [
  { id: "src", label: "Source", key: (f: Flow) => f.src, show: (f: Flow) => f.src },
  { id: "event", label: "Event", key: (f: Flow) => f.arc, show: (f: Flow) => `${f.arc} · ${f.event}` },
  { id: "rule", label: "Posting rule", key: (f: Flow) => `${f.rule_dr}/${f.rule_cr}`, show: (f: Flow) => `Dr ${f.rule_dr} / Cr ${f.rule_cr} · ${f.fpr}` },
  { id: "account", label: "Account", key: (f: Flow) => f.account, show: (f: Flow) => `${f.account} ${f.account_name}` },
  { id: "fs", label: "FS line", key: (f: Flow) => f.fs_line, show: (f: Flow) => f.fs_line },
  { id: "segment", label: "Segment", key: (f: Flow) => f.segment, show: (f: Flow) => f.segment },
] as const;
export type HopId = (typeof HOPS)[number]["id"];
export type Picks = Partial<Record<HopId, string>>;

/** The flows that pass every pick. */
export function traced(flows: Flow[], picks: Picks): Flow[] {
  return flows.filter((f) => HOPS.every((h) => !picks[h.id] || h.key(f) === picks[h.id]));
}

/** The distinct nodes of one hop among the given flows, largest first by journals. */
export function nodesOf(flows: Flow[], hop: (typeof HOPS)[number]): { key: string; label: string; journals: number; dr: number }[] {
  const m = new Map<string, { key: string; label: string; journals: number; dr: number }>();
  for (const f of flows) {
    const k = hop.key(f);
    const n = m.get(k) ?? { key: k, label: hop.show(f), journals: 0, dr: 0 };
    n.journals += f.journals;
    n.dr += f.dr;
    m.set(k, n);
  }
  return [...m.values()].sort((a, b) => b.journals - a.journals);
}

const money = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : v.toFixed(0));

export function FimTraceView({ flows, overview, gaap, initialPicks = {} }: { flows: Flow[]; overview: Overview | null; gaap: Gaap | null; initialPicks?: Picks }) {
  const [picks, setPicks] = useState<Picks>(initialPicks);
  const kept = useMemo(() => traced(flows, picks), [flows, picks]);
  const journals = kept.reduce((t, f) => t + f.journals, 0);
  const dr = kept.reduce((t, f) => t + f.dr, 0);
  const gaapPass = gaap ? gaap.gates.filter((g) => g.status === "PASS").length : 0;

  return (
    <div className="fim">
      <header className="pf-head">
        <div>
          <h1 className="page-title">FIM · trace a number to its source</h1>
          <span className="muted pf-src">
            {overview?.source === "warehouse" ? "Databricks, live" : "Databricks snapshot"} · {overview?.catalog ?? "workspace"} · {overview?.generated ?? ""}
          </span>
        </div>
        {Object.keys(picks).length > 0 && (
          <button className="btn ghost sm" onClick={() => setPicks({})}>Clear trace</button>
        )}
      </header>

      {overview && (
        <div className="pf-kpis" aria-label="FIM KPIs">
          <span><b>{overview.journals.count.toLocaleString()}</b> journals</span>
          <span><b>{overview.taxonomy.rules}</b> posting rules</span>
          <span><b>{overview.taxonomy.fim_lines_in_use}/{overview.taxonomy.fim_lines}</b> FIM lines in use</span>
          <span><b>{overview.gates.passed}/{overview.gates.total}</b> gates pass</span>
          <span className={overview.journals.outside_lineage ? "fim-flag" : ""}><b>{overview.journals.outside_lineage}</b> journal{overview.journals.outside_lineage === 1 ? "" : "s"} outside lineage</span>
          <span><b>{overview.gaap.material_rules}</b> IFRS→US GAAP rules{gaap ? `, ${gaapPass}/${gaap.gates.length} delta gates pass` : ""}</span>
        </div>
      )}

      <div className="fim-chain" style={{ gridTemplateColumns: `repeat(${HOPS.length}, minmax(0, 1fr))` }}>
        {HOPS.map((hop, i) => {
          const nodes = nodesOf(kept, hop);
          const picked = picks[hop.id];
          return (
            <section key={hop.id} className={`fim-hop ${picked ? "picked" : ""}`} aria-label={hop.label}>
              <h3>
                {i + 1}. {hop.label} <span className="muted">{nodes.length}</span>
              </h3>
              <div className="fim-nodes">
                {nodes.slice(0, 12).map((n) => (
                  <button
                    key={n.key}
                    className={`fim-node ${picked === n.key ? "on" : ""}`}
                    aria-pressed={picked === n.key}
                    onClick={() => setPicks((p) => ({ ...p, [hop.id]: p[hop.id] === n.key ? undefined : n.key }))}
                    title={n.label}
                  >
                    <span className="fim-label">{n.label}</span>
                    <span className="fim-n">{n.journals.toLocaleString()} jnl · {money(n.dr)}</span>
                  </button>
                ))}
                {nodes.length > 12 && <span className="muted fim-more">+{nodes.length - 12} more, pick a node to narrow</span>}
              </div>
            </section>
          );
        })}
      </div>

      <section className="fim-rows" aria-label="Rows behind the trace">
        <h3>
          Rows behind the trace <span className="muted">{kept.length} flows · {journals.toLocaleString()} journals · Dr {money(dr)}</span>
        </h3>
        <table className="fim-table">
          <thead>
            <tr><th>Source</th><th>Event</th><th>Dr / Cr</th><th>Account</th><th>FS line</th><th>Segment</th><th>Product</th><th className="num">Journals</th><th className="num">Dr</th></tr>
          </thead>
          <tbody>
            {kept.slice(0, 8).map((f, i) => (
              <tr key={i}>
                <td>{f.src}</td><td>{f.arc}</td><td>{f.rule_dr}/{f.rule_cr}</td><td>{f.account}</td><td>{f.fs_line}</td><td>{f.segment}</td><td>{f.product}</td>
                <td className="num">{f.journals.toLocaleString()}</td><td className="num">{money(f.dr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {kept.length > 8 && <span className="muted fim-more">Showing 8 of {kept.length}. Pick more hops to narrow.</span>}
      </section>
      <p className="pf-missing muted">Instrument-level and GL-level adjustments are not in this payload yet; Databricks holds them in registry_close.fact_instrument_adjustment, and they are not on this screen yet.</p>
    </div>
  );
}

export function FimTrace() {
  const [flows, setFlows] = useState<Flow[] | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [gaap, setGaap] = useState<Gaap | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<Lineage>("/api/finance/lineage?limit=1000").then((l) => setFlows(l.flows), (e) => setError(errText(e)));
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
    getJSON<Gaap>("/api/finance/gaap").then(setGaap, () => undefined);
  }, []);
  if (error) return <p className="pf-missing">The finance information model could not be read: {error}</p>;
  if (!flows) return <p className="muted">Reading the FIM lineage from Databricks…</p>;
  return <FimTraceView flows={flows} overview={overview} gaap={gaap} />;
}
