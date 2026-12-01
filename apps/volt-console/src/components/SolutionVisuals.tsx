/** Visual components for the Solution Architect screen: pure SVG/CSS, no chart dependency, every figure
 * passed in from the ledger payload. Colors follow the console vars; grey means no source. */
import { money, shortMoney, type Architecture, type ContractRow, type MapRule, type SolutionEvent } from "../solutionView";

export const C = { cyan: "#00e5ff", gold: "#d4af37", green: "#22c55e", amber: "#f59e0b", red: "#f43f5e", violet: "#818cf8", line: "var(--line)", dim: "var(--text-dim)" };

/** Horizontal bars with mono labels - the workhorse chart. */
export function HBars({ rows, color = C.cyan, fmt }: { rows: { label: string; value: number; sub?: string }[]; color?: string; fmt: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div style={{ display: "grid", gap: 5 }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "grid", gridTemplateColumns: "150px 1fr auto", gap: 8, alignItems: "center", fontSize: 11 }}>
          <span className="mono" style={{ color: "var(--text-dim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.label}>{r.label}</span>
          <span style={{ height: 14, background: "rgba(255,255,255,0.05)", borderRadius: 5, overflow: "hidden", display: "block" }}>
            <span style={{ display: "block", height: "100%", width: `${Math.max(2, (r.value / max) * 100)}%`, background: color, opacity: 0.85, borderRadius: 5 }} />
          </span>
          <span className="mono" style={{ textAlign: "right" }}>{fmt(r.value)}{r.sub ? <span className="muted"> {r.sub}</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

/** Journals by GL account as paired DR/CR bars - the double-entry shape at a glance. */
export function DrCrBars({ rows, ccy }: { rows: { account: string; name?: string; debit_minor: number; credit_minor: number }[]; ccy?: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.debit_minor, r.credit_minor)));
  return (
    <div style={{ display: "grid", gap: 7 }}>
      <div className="micro muted" style={{ display: "flex", gap: 14 }}>
        <span><i style={{ color: C.cyan }}>■</i> DR</span><span><i style={{ color: C.gold }}>■</i> CR</span><span className="mono">{ccy ?? "USD"}</span>
      </div>
      {rows.map((r) => (
        <div key={r.account} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 8, alignItems: "center" }}>
          <span className="mono" style={{ fontSize: 11 }} title={r.name ?? r.account}>{r.account}</span>
          <div style={{ display: "grid", gap: 2 }}>
            <span title={`DR ${money(r.debit_minor)}`} style={{ display: "block", height: 8, width: `${Math.max(2, (r.debit_minor / max) * 100)}%`, background: C.cyan, opacity: 0.85, borderRadius: 3 }} />
            <span title={`CR ${money(r.credit_minor)}`} style={{ display: "block", height: 8, width: `${Math.max(2, (r.credit_minor / max) * 100)}%`, background: C.gold, opacity: 0.8, borderRadius: 3 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The GL tie as one segment bar: instruments, GL-level adjustments, untraced. A red segment is a break. */
export function TraceBar({ trace, ccy }: { trace: { status: string; gl_minor?: number; from_instruments_minor?: number; untraced_minor?: number } | null; ccy?: string }) {
  if (!trace) return <div className="micro muted">No trace available.</div>;
  const gl = Math.max(0, trace.gl_minor ?? 0);
  const ins = Math.max(0, trace.from_instruments_minor ?? 0);
  const un = Math.abs(trace.untraced_minor ?? 0);
  const tot = Math.max(1, ins + un);
  const seg = (w: number, color: string) => <span style={{ display: "block", height: "100%", width: `${(w / tot) * 100}%`, background: color, opacity: 0.9 }} />;
  const ok = trace.status === "ties";
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="chip" style={ok ? { color: C.green, borderColor: C.green } : { color: C.amber, borderColor: C.amber }}>{trace.status}</span>
        <div style={{ flex: 1, height: 12, display: "flex", borderRadius: 6, overflow: "hidden", background: "rgba(255,255,255,0.05)" }}>
          {ins > 0 ? seg(ins, C.cyan) : null}{un > 0 ? seg(un, C.amber) : null}
        </div>
        <span className="mono" style={{ fontSize: 12 }}>{money(trace.gl_minor, ccy)}</span>
      </div>
      <div className="micro muted" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <span><i style={{ color: C.cyan }}>■</i> from instruments {shortMoney(ins, ccy)}</span>
        <span><i style={{ color: C.amber }}>■</i> untraced {money(trace.untraced_minor ?? 0, ccy)}</span>
      </div>
    </div>
  );
}

/** Top contracts as bars; clicking one selects it for the contract drilldown. */
export function ContractBars({ rows, onSelect, selected, ccy }: { rows: ContractRow[]; onSelect?: (id: string) => void; selected?: string; ccy?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.carrying_minor));
  return (
    <div style={{ display: "grid", gap: 5 }}>
      {rows.map((c) => (
        <button key={c.contract_id} className="link-btn" onClick={() => onSelect?.(c.contract_id)}
                style={{ display: "grid", gridTemplateColumns: "92px 1fr auto", gap: 8, alignItems: "center", fontSize: 11, textAlign: "left", padding: "2px 0" }}>
          <span className="mono" style={{ color: selected === c.contract_id ? C.cyan : "var(--text-dim)" }}>{c.contract_id}</span>
          <span style={{ height: 12, background: "rgba(255,255,255,0.05)", borderRadius: 5, display: "block", overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${Math.max(2, (c.carrying_minor / max) * 100)}%`, background: selected === c.contract_id ? C.cyan : C.violet, opacity: 0.85, borderRadius: 5 }} />
          </span>
          <span className="mono">{money(c.carrying_minor, ccy)}</span>
        </button>
      ))}
    </div>
  );
}

/** An arrow connector between pipeline columns. */
export function PipeArrow({ label }: { label?: string }) {
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 2, alignSelf: "center", minWidth: 34 }}>
      <svg width="30" height="14" viewBox="0 0 30 14" aria-hidden>
        <line x1="1" y1="7" x2="22" y2="7" stroke={C.cyan} strokeWidth="1.5" strokeDasharray="4 3" />
        <path d="M21 2.5 28 7l-7 4.5z" fill={C.cyan} opacity="0.9" />
      </svg>
      {label ? <span className="micro muted" style={{ fontSize: 9, textAlign: "center" }}>{label}</span> : null}
    </div>
  );
}

/** The target architecture as a zone grid: one column per zone, node cards inside, arrows between. */
export function ZoneGrid({ arch, onNode }: { arch: Architecture; onNode: (title: string, ask: string) => void }) {
  return (
    <div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {arch.flow.map((f, i) => (
          <span key={f} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {i > 0 && <span style={{ color: C.cyan }}>&#8594;</span>}
            <span className="chip">{f}</span>
          </span>
        ))}
      </div>
      <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(190px, 1fr)", gap: 0, overflowX: "auto", alignItems: "stretch", paddingBottom: 6 }}>
        {arch.zones.map((z, i) => (
          <div key={z.id} style={{ display: "grid", gridAutoColumns: "minmax(190px, 1fr)", gridTemplateColumns: i > 0 ? "26px 1fr" : "1fr", flex: 1, minWidth: 0 }}>
            {i > 0 && <div style={{ display: "grid", placeItems: "center" }}><span style={{ color: C.cyan, fontSize: 18 }}>&#8594;</span></div>}
            <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 8px", background: "rgba(255,255,255,0.02)", minWidth: 0, display: "grid", gap: 6, alignContent: "start" }}>
              <div>
                <b style={{ fontSize: 12 }}>{z.title}</b>
                <div className="micro muted" style={{ marginTop: 2, fontSize: 10 }}>{z.control}</div>
              </div>
              {z.nodes.map((n) => (
                <button key={n.id} className="section-card" style={{ textAlign: "left", padding: "7px 8px", cursor: "pointer", width: "100%" }}
                        title={`Ask VOLT about ${n.title}`} onClick={() => onNode(n.title, n.ask)}>
                  <b style={{ fontSize: 11, display: "block" }}>{n.title}</b>
                  <div className="micro mono muted" style={{ fontSize: 9.5, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis" }}>{n.datasets.join(" · ")}</div>
                  <div className="micro muted" style={{ fontSize: 9.5, marginTop: 2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{n.note}</div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The rules column content: this product's map rules as numbered "the rule, not the clerk" cards. */
export function RuleCards({ rules }: { rules: MapRule[] }) {
  return (
    <div style={{ display: "grid", gap: 5 }}>
      {rules.map((r, i) => (
        <div key={r.balance_type + r.account} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "5px 8px", background: "rgba(255,255,255,0.02)", display: "grid", gap: 1 }}>
          <span className="micro mono" style={{ fontSize: 9.5, color: C.dim }}>rule {i + 1}</span>
          <span style={{ fontSize: 11 }}>{r.balance_type} routes to <span className="mono" style={{ color: r.sign > 0 ? C.cyan : C.gold }}>{r.account} {r.sign > 0 ? "DR" : "CR"}</span></span>
        </div>
      ))}
    </div>
  );
}

/** Stage cards row: the clickable lifecycle, numbered like the wireframe. */
export function StageCards({ stages, active, onPick }: { stages: { title: string; sub: string; count: number; events: SolutionEvent[]; empty?: boolean }[]; active: number; onPick: (i: number) => void }) {
  return (
    <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "1fr", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
      {stages.map((s, i) => (
        <button key={s.title} onClick={() => onPick(i)}
                style={{ border: `1px solid ${i === active ? (s.empty ? C.gold : C.cyan) : "var(--line)"}`, borderRadius: 10, padding: "8px 10px", background: i === active ? (s.empty ? "rgba(245,158,11,0.05)" : "rgba(0,229,255,0.06)") : "rgba(255,255,255,0.02)", textAlign: "left", cursor: "pointer", minWidth: 150, opacity: s.empty && i !== active ? 0.55 : 1 }}>
          <span className="mono micro" style={{ fontSize: 10, color: i === active ? (s.empty ? C.amber : C.cyan) : C.dim }}>{String(i + 1).padStart(2, "0")}</span>
          <b style={{ fontSize: 12, display: "block", marginTop: 2 }}>{s.title}</b>
          <div className="micro muted" style={{ fontSize: 10, marginTop: 2 }}>{s.sub}</div>
          <div className="mono" style={{ fontSize: 11, marginTop: 5, color: s.empty ? C.amber : i === active ? C.cyan : "var(--text)" }}>
            {s.empty ? "0 - scenario not fired" : `${s.count.toLocaleString("en-US")} events`}
          </div>
        </button>
      ))}
    </div>
  );
}

/** The GL posting table: full account, name, DR and CR columns, the balanced badge under it. */
export function PostingTable({ legs, names, balanced, ccy }: { legs: { account: string; net_minor: number }[]; names: Map<string, string>; balanced: boolean; ccy?: string }) {
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "70px 1fr 84px 84px", gap: 6, fontSize: 10, color: C.dim, borderBottom: "1px solid var(--line)", paddingBottom: 3 }}>
        <span>ACCOUNT</span><span>NAME</span><span style={{ textAlign: "right" }}>DR</span><span style={{ textAlign: "right" }}>CR</span>
      </div>
      {legs.map((r) => (
        <div key={r.account} style={{ display: "grid", gridTemplateColumns: "70px 1fr 84px 84px", gap: 6, fontSize: 11, padding: "4px 0", borderBottom: "1px solid var(--line)", alignItems: "baseline" }}>
          <span className="mono" title={r.account}>{r.account}</span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={names.get(r.account) ?? r.account}>{names.get(r.account) ?? r.account}</span>
          <span className="mono" style={{ textAlign: "right", color: r.net_minor >= 0 ? C.cyan : C.dim }}>{r.net_minor >= 0 ? money(r.net_minor, ccy) : ""}</span>
          <span className="mono" style={{ textAlign: "right", color: r.net_minor < 0 ? C.gold : C.dim }}>{r.net_minor < 0 ? money(-r.net_minor, ccy) : ""}</span>
        </div>
      ))}
      <span className="chip" style={{ marginTop: 8, display: "inline-block", fontSize: 10.5, color: balanced ? C.green : C.amber, borderColor: balanced ? C.green : C.amber }}>
        {balanced ? "\u25cf Balanced: 0.00 variance" : "\u25cf does not balance"}
      </span>
    </div>
  );
}
