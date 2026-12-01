/** Visual components for the Solution Architect screen: pure SVG/CSS, no chart dependency, every figure
 * passed in from the ledger payload. Colors follow the console vars; grey means no source. */
import { Fragment } from "react";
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
export function StageCards({ stages, active, onPick, lit }: { stages: { title: string; sub: string; count: number; events: SolutionEvent[]; empty?: boolean }[]; active: number; onPick: (i: number) => void; lit?: number[] | null }) {
  const fired = stages.reduce((a, s) => a + s.count, 0);
  return (
    <div style={{ display: "flex", alignItems: "stretch", gap: 0, overflowX: "auto", paddingBottom: 4 }}>
      {stages.map((s, i) => {
        const dimmed = lit != null && !lit.includes(i);
        const share = fired > 0 ? Math.round((s.count / fired) * 100) : 0;
        const onPath = lit != null && lit.includes(i);
        return (
          <Fragment key={s.title}>
            {i > 0 && (
              <span aria-hidden="true" style={{ display: "grid", placeItems: "center", padding: "0 2px", fontSize: 13, color: onPath && lit.includes(i - 1) ? C.cyan : C.dim }}>
                {"\u2192"}
              </span>
            )}
            <button onClick={() => onPick(i)} aria-current={i === active ? "step" : undefined}
                    style={{ flex: "1 1 0", border: `1px solid ${i === active ? (s.empty ? C.gold : C.cyan) : "var(--line)"}`, borderRadius: 10, padding: "8px 10px", background: i === active ? (s.empty ? "rgba(245,158,11,0.05)" : "rgba(0,229,255,0.06)") : "rgba(255,255,255,0.02)", textAlign: "left", cursor: "pointer", minWidth: 150, opacity: dimmed ? 0.3 : s.empty && i !== active ? 0.55 : 1 }}>
              <span className="mono micro" style={{ fontSize: 10, color: i === active ? (s.empty ? C.amber : C.cyan) : C.dim }}>{String(i + 1).padStart(2, "0")}</span>
              <b style={{ fontSize: 12, display: "block", marginTop: 2 }}>{s.title}</b>
              <div className="micro muted" style={{ fontSize: 10, marginTop: 2 }}>{s.sub}</div>
              <div className="mono" style={{ fontSize: 11, marginTop: 5, color: s.empty ? C.amber : i === active ? C.cyan : "var(--text)" }}>
                {s.empty ? "0 - scenario not fired" : `${s.count.toLocaleString("en-US")} events`}
              </div>
              {!s.empty && (
                <div role="img" aria-label={`${share}% of fired event volume`} title={`${share}% of fired event volume`}
                     style={{ marginTop: 4, height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                  <div style={{ width: `${Math.max(3, share)}%`, height: "100%", background: C.cyan }} />
                </div>
              )}
            </button>
          </Fragment>
        );
      })}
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

/** Slice palette for the donuts: the console colors first, then lighter kin of the same family. */
const SLICE = [C.cyan, C.violet, C.gold, C.green, C.amber, C.red, "#67e8f9", "#a5b4fc", "#fcd34d", "#6ee7b7", "#fda4af", "#c4b5fd"];

/** A donut chart with a clickable legend: each slice and each legend row selects whatever the screen
 * decides a slice means (an event type, a GL account). Zero-value slices are skipped; a single slice
 * renders as a full ring. Pure SVG, no chart dependency. */
export function Donut({ rows, size = 132, thickness = 24, center, picked, onPick }: {
  rows: { label: string; value: number }[]; size?: number; thickness?: number;
  center?: { top: string; sub?: string }; picked?: string; onPick?: (label: string) => void;
}) {
  const data = rows.filter((r) => r.value > 0);
  const total = data.reduce((a, r) => a + r.value, 0);
  const cx = size / 2, r1 = size / 2 - 1, r0 = r1 - thickness;
  const color = (label: string) => SLICE[data.findIndex((d) => d.label === label) % SLICE.length];
  const arc = (a0: number, a1: number) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cx + r * Math.sin(a)).toFixed(2)}`;
    return `M${p(r1, a0)} A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
  };
  let a = -Math.PI / 2;
  const slices = data.map((d) => {
    const a0 = a, a1 = a + (d.value / total) * Math.PI * 2;
    a = a1;
    return { ...d, a0, a1: a1 - 0.02 }; // a hair of gap so slices read as slices
  });
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <svg width={size} height={size} role="img" aria-label={center?.top ?? "donut"}>
        {slices.length === 0
          ? <circle cx={cx} cy={size / 2} r={(r0 + r1) / 2} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={thickness} />
          : slices.length === 1
            ? <circle cx={cx} cy={size / 2} r={(r0 + r1) / 2} fill="none" stroke={color(slices[0].label)} strokeWidth={thickness} opacity={0.85} />
            : slices.map((s) => (
              <path key={s.label} d={arc(s.a0, s.a1)} fill={color(s.label)}
                    opacity={picked && picked !== s.label ? 0.28 : 0.88}
                    style={{ cursor: onPick ? "pointer" : "default" }}
                    onClick={() => onPick?.(s.label)}>
                <title>{`${s.label}: ${s.value.toLocaleString("en-US")}`}</title>
              </path>
            ))}
        <text x={cx} y={size / 2 - 2} textAnchor="middle" fill="var(--text)" fontSize="13" fontWeight="700" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          {center?.top ?? ""}
        </text>
        {center?.sub ? <text x={cx} y={size / 2 + 13} textAnchor="middle" fill="var(--text-dim)" fontSize="9">{center.sub}</text> : null}
      </svg>
      <div style={{ display: "grid", gap: 3, flex: 1, minWidth: 150 }}>
        {data.map((d) => (
          <button key={d.label} className="link-btn" onClick={() => onPick?.(d.label)}
                  style={{ display: "grid", gridTemplateColumns: "10px 1fr auto", gap: 7, alignItems: "center", fontSize: 10.5, textAlign: "left", padding: "1px 0", opacity: picked && picked !== d.label ? 0.45 : 1 }}>
            <i style={{ width: 9, height: 9, borderRadius: 3, background: color(d.label), display: "inline-block" }} />
            <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.label}>{d.label}</span>
            <span className="mono muted">{d.value.toLocaleString("en-US")} &middot; {total ? Math.round((d.value / total) * 100) : 0}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The rules column for one stage: the fsdm_d_acct_rule groups that fire there, as rule cards with
 * their posting lines - "the rule, not the clerk" at the grain the engine actually runs. */
export function RuleLines({ groups }: { groups: { event_type: string; rules: { rule_id: string; product: string; entity: string; policy: string; note: string; lines: { seq: number; dr_cr: string; account: string; basis: string; sign: number; delta?: string | null }[] }[] }[] }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {groups.map((g) => g.rules.map((r) => (
        <div key={r.rule_id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "5px 8px", background: "rgba(255,255,255,0.02)", display: "grid", gap: 3 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "baseline", justifyContent: "space-between" }}>
            <span className="mono micro" style={{ fontSize: 9.5, color: C.dim }}>{r.rule_id}</span>
            <span className="chip mono" style={{ fontSize: 8.5, padding: "0 5px" }}>{r.policy}</span>
          </div>
          <span className="micro muted" style={{ fontSize: 9.5 }}>{r.note}</span>
          {r.lines.map((l) => (
            <div key={l.seq} style={{ display: "flex", gap: 6, fontSize: 10.5, alignItems: "baseline" }}>
              <span className="mono" style={{ color: C.dim, fontSize: 9 }}>{l.seq}</span>
              <span className="mono" style={{ color: l.sign > 0 ? C.cyan : C.gold, width: 18 }}>{l.sign > 0 ? "DR" : "CR"}</span>
              <span className="mono">{l.account}</span>
              <span className="micro muted" style={{ marginLeft: "auto", fontSize: 9 }}>{l.basis}{l.delta ? ` - ${l.delta}` : ""}</span>
            </div>
          ))}
        </div>
      )))}
    </div>
  );
}

/** What a not-yet-fired scenario would post: the rule shape with account and side, amounts as an en
 * dash because no event exists to amount - and an amber badge saying exactly that. */
export function RulePreview({ rows, names }: { rows: { account: string; sign: number; rule_ids: string[] }[]; names: Map<string, string> }) {
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "70px 1fr 84px 84px", gap: 6, fontSize: 10, color: C.dim, borderBottom: "1px solid var(--line)", paddingBottom: 3 }}>
        <span>ACCOUNT</span><span>NAME</span><span style={{ textAlign: "right" }}>DR</span><span style={{ textAlign: "right" }}>CR</span>
      </div>
      {rows.map((r) => (
        <div key={r.account} style={{ display: "grid", gridTemplateColumns: "70px 1fr 84px 84px", gap: 6, fontSize: 11, padding: "4px 0", borderBottom: "1px solid var(--line)", alignItems: "baseline" }}>
          <span className="mono" title={r.rule_ids.join(", ")}>{r.account}</span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={names.get(r.account) ?? r.account}>{names.get(r.account) ?? r.account}</span>
          <span className="mono" style={{ textAlign: "right", color: r.sign > 0 ? C.cyan : C.dim }}>{r.sign > 0 ? "\u2014" : ""}</span>
          <span className="mono" style={{ textAlign: "right", color: r.sign < 0 ? C.gold : C.dim }}>{r.sign < 0 ? "\u2014" : ""}</span>
        </div>
      ))}
      <span className="chip" style={{ marginTop: 8, display: "inline-block", fontSize: 10.5, color: C.amber, borderColor: C.amber }}>
        {"\u25cf Rule preview - not posted (no events in the loaded model)"}
      </span>
    </div>
  );
}
