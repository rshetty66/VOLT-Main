/** The Pipeline tab as an executive dashboard, in the swimlane grammar: a lifecycle chevron stepper
 * on top, a KPI strip of the loaded model's own figures, the target architecture as a swimlane board
 * whose active nodes light with the selected stage, and a docked Business Context & FIM panel with a
 * business/lineage toggle. Every figure, rule line and dataset name is the loaded model's - nothing
 * here is invented or estimated. */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Architecture, type ArchNode, type Lifecycle, type RuleGroup, type StageCard } from "../solutionView";
import { C, RuleLines, TraceBar } from "./SolutionVisuals";

/** Which architecture nodes carry the selected stage: deterministic from the stage's own event
 * types, so the same stage always lights the same lanes for the same book. */
export function activeNodesFor(stage: StageCard, stageIdx: number, stageCount: number, productCode: string): Set<string> {
  const t = new Set(stage.types);
  const nodes = new Set<string>();
  if (t.has("ORIGINATION") || t.has("DISBURSEMENT") || t.has("FEE_CHARGE")) {
    nodes.add(/MRTG|MORTG|LOAN/i.test(productCode) ? "mortgage_src" : "other_src");
    nodes.add("land");
  }
  if (t.has("ECL_UPDATE") || t.has("RESERVE_CHANGE") || t.has("MTM")) nodes.add("ecl");
  if (t.has("REPAYMENT") || t.has("INTEREST_PAID") || t.has("INTEREST_ACCRUAL") || t.has("RATE_RESET") || t.has("MODIFICATION")) {
    nodes.add("map_rules");
    nodes.add("fsdm_ledger");
  }
  if (t.has("WRITE_OFF") || t.has("RECOVERY") || stageIdx === stageCount - 1) {
    nodes.add("fsdm_ledger");
    nodes.add("group_close");
    nodes.add("kpi");
  }
  if (!nodes.size) { nodes.add("land"); nodes.add("map_rules"); }
  return nodes;
}

/** The numbered chevron stepper: one arrow per lifecycle stage, the active one filled, the path
 * overlay's stages rimmed gold. Empty stages stay visible, dimmed - the lifecycle is the catalog. */
function ChevronStepper({ stages, active, onPick, lit }: {
  stages: StageCard[]; active: number; onPick: (i: number) => void; lit: number[] | null;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "center" }}>
      {stages.map((s, i) => {
        const on = i === active;
        const rimmed = lit?.includes(i) ?? false;
        return (
          <button key={s.title} onClick={() => onPick(i)} aria-pressed={on}
                  title={`${s.sub} - ${s.empty ? "no events fired in the loaded model" : `${s.count.toLocaleString("en-US")} events`}${s.empty && !s.inLibrary ? " - not part of this book's lifecycle" : ""}`}
                  style={{ clipPath: "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)",
                           padding: i === 0 ? "5px 14px 5px 10px" : "5px 18px 5px 20px", marginLeft: i === 0 ? 0 : -6,
                           border: "none", cursor: "pointer", font: "inherit", textAlign: "left",
                           background: on ? C.cyan : rimmed ? `${C.gold}22` : "rgba(255,255,255,0.04)",
                           color: on ? "#0A0F14" : s.empty && !s.inLibrary ? "var(--text-dim)" : s.empty ? "var(--muted, #999)" : "inherit",
                           boxShadow: rimmed && !on ? `inset 0 0 0 1px ${C.gold}` : undefined,
                           opacity: s.empty && !on ? 0.75 : 1 }}>
            <span style={{ fontSize: 10.5, whiteSpace: "nowrap" }}>
              <b style={{ fontSize: 10 }}>{i + 1}.</b> {s.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** One KPI card: a spare executive figure - small icon+label, big number, one coloured status line.
 * The dataset it reads from lives in the hover tooltip, not on the card. */
function KpiFigure({ icon, label, value, sub, dataset, onAsk, color }: {
  icon: string; label: string; value: string; sub?: string; dataset: string; onAsk: () => void; color?: string;
}) {
  return (
    <button onClick={onAsk} title={`${label} - reads ${dataset}. Click to ask the assistant.`}
            style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 14px", textAlign: "left", cursor: "pointer",
                     font: "inherit", background: "rgba(255,255,255,0.03)", color: "inherit", minWidth: 0 }}>
      <div className="micro muted" style={{ fontSize: 10.5 }}>{icon} {label}</div>
      <div style={{ fontSize: 21, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: color ?? "inherit", lineHeight: 1.35 }}>{value}</div>
      {sub && <div className="micro" style={{ fontSize: 10, color: sub.startsWith("journals do not") ? C.red : C.green }}>{sub}</div>}
    </button>
  );
}

/** The KPI strip: every headline figure the screen can compute from the loaded model, in one row. */
function KpiStrip({ life, stages, ccy, shortMoney, onAsk }: {
  life: Lifecycle; stages: StageCard[]; ccy: string; shortMoney: (minor: number | undefined, ccy: string) => string; onAsk: (q: string) => void;
}) {
  const trace = life.gl_trace;
  const events = stages.reduce((a, s) => a + s.count, 0);
  const fired = stages.filter((s) => !s.empty).length;
  const tiePct = trace && trace.from_instruments_minor ? Math.round(((trace.gl_minor ?? 0) / trace.from_instruments_minor) * 1000) / 10 : null;
  const tied = trace?.status === "tied";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
      <KpiFigure icon="$" label={`Book - ${life.product.name ?? product_(life)}`} value={life.contract_count.toLocaleString("en-US")}
                 sub={`${fired} of ${stages.length} lifecycle stages fired`} dataset="fsi_d_contract - fct_position"
                 onAsk={() => onAsk(`What is in the ${life.product.code} book: contract count, treatments, channels and the largest contracts?`)} />
      <KpiFigure icon="&#8721;" label="Gross postings" value={shortMoney(life.product_totals?.debits_minor ?? 0, ccy)}
                 sub={life.product_totals?.balanced ? "journals balance" : "journals do not balance"}
                 dataset="fct_journal"
                 color={life.product_totals?.balanced === false ? C.red : undefined}
                 onAsk={() => onAsk(`Walk the ${life.product.code} book's postings: gross debits ${shortMoney(life.product_totals?.debits_minor ?? 0, ccy)}, and do the journals balance by account and stage?`)} />
      <KpiFigure icon="=" label="GL tie" value={trace?.status ?? "n/a"}
                 sub={tiePct !== null ? `${tiePct}% GL / instruments` : undefined}
                 dataset={`ledger_trace_gl_balance - account ${trace?.account ?? "?"}`}
                 color={tied ? C.green : C.amber}
                 onAsk={() => onAsk(trace ? `Explain the ${trace.status} tie on account ${trace.account}: GL ${trace.gl_minor}, instruments ${trace.from_instruments_minor}, untraced ${trace.untraced_minor}.` : "What would a GL tie-out need?")} />
      <KpiFigure icon="&#9889;" label="Business events" value={events.toLocaleString("en-US")}
                 sub={`${stages.length}-stage lifecycle`} dataset="fct_event"
                 onAsk={() => onAsk(`Which event types fire for ${life.product.code}, how many of each, and which stages do they land in?`)} />
      <KpiFigure icon="&#9878;" label="Map rules" value={String(life.map_rules.length)}
                 sub={`${(life.journal_accounts ?? []).length} GL accounts carried`} dataset="dim_gl_map_rule"
                 onAsk={() => onAsk(`Walk the ${life.product.code} map rules: every balance type to account, and what an unmatched event would do.`)} />
    </div>
  );
}

function product_(life: Lifecycle): string { return life.product.code; }

/** The swimlane board: one lane per architecture zone, node cards stacked inside, the wiring drawn
 * as animated bezier arrows between the actual cards (hover to read what each carries). Nodes the
 * selected stage travels through glow; every card click opens its business context. */
function SwimBoard({ arch, activeNodes, selected, onSelect }: {
  arch: Architecture; activeNodes: Set<string>; selected: string; onSelect: (id: string) => void;
}) {
  const innerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const [edges, setEdges] = useState<{ d: string; label: string; hot: boolean; lx: number; ly: number; from: string; to: string }[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const byId = useMemo(() => new Map(arch.zones.flatMap((z) => z.nodes.map((n) => [n.id, { n, zone: z }]))), [arch]);

  useLayoutEffect(() => {
    const draw = () => {
      const inner = innerRef.current;
      if (!inner) return;
      const ir = inner.getBoundingClientRect();
      const pt = (id: string, side: "l" | "r") => {
        const el = cardRefs.current.get(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left - ir.left + (side === "r" ? r.width : 0), y: r.top - ir.top + r.height / 2 };
      };
      const out: typeof edges = [];
      for (const [a, b, label] of arch.wiring) {
        const p1 = pt(a, "r"), p2 = pt(b, "l");
        if (!p1 || !p2) continue;
        const dx = Math.max(16, (p2.x - p1.x) / 2);
        out.push({
          d: `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`,
          label, hot: activeNodes.has(a) && activeNodes.has(b),
          lx: (p1.x + p2.x) / 2, ly: (p1.y + p2.y) / 2 - 3, from: byId.get(a)?.n.title ?? a, to: byId.get(b)?.n.title ?? b,
        });
      }
      setEdges(out);
    };
    draw();
    window.addEventListener("resize", draw);
    const t = setTimeout(draw, 80);
    return () => { window.removeEventListener("resize", draw); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arch, activeNodes, byId]);

  return (
    <div>
      <style>{`@keyframes swimflow { to { stroke-dashoffset: -20; } }`}</style>
      <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "12px 12px 8px", background: "rgba(255,255,255,0.015)" }}>
      <div ref={innerRef} style={{ position: "relative", display: "flex", alignItems: "stretch", gap: 10 }}>
        <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 }}>
          {edges.map((e, i) => (
            <g key={i} opacity={hover === i ? 1 : hover !== null ? 0.2 : e.hot ? 1 : 0.55}>
              <path d={e.d} fill="none" stroke={e.hot || hover === i ? C.cyan : "var(--line-strong, #444)"}
                    strokeWidth={e.hot || hover === i ? 2.2 : 1.4}
                    style={{ pointerEvents: "stroke", cursor: "default",
                             ...(e.hot ? { strokeDasharray: "6 5", animation: "swimflow 1.3s linear infinite" } : {}) }}
                    onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
              <g>
                <rect x={e.lx - (e.label.length * 2.7 + 6)} y={e.ly - 8} width={e.label.length * 5.4 + 12} height={13} rx={6.5}
                      fill="#201A14" stroke={e.hot || hover === i ? `${C.cyan}66` : "var(--line)"} strokeWidth={1} />
                <text x={e.lx} y={e.ly + 1} textAnchor="middle" fontSize={7.5} fill={e.hot || hover === i ? C.cyan : "#B9AFA2"}
                      style={{ fontFamily: "var(--mono, monospace)" }}>{e.label}</text>
              </g>
            </g>
          ))}
        </svg>
        {hover !== null && edges[hover] && (
          <div style={{ position: "absolute", left: `${edges[hover].lx}px`, top: Math.max(edges[hover].ly - 6, 0),
                        transform: "translate(-50%, -100%)", zIndex: 5, pointerEvents: "none",
                        background: "#1E1712", border: `1px solid ${C.cyan}55`, borderRadius: 6, padding: "4px 7px", maxWidth: 260, fontSize: 9 }}>
            <b style={{ fontSize: 9 }}>{edges[hover].label}</b>
            <div className="muted" style={{ fontSize: 8.5 }}>{edges[hover].from} &#8594; {edges[hover].to}</div>
          </div>
        )}
        {arch.zones.map((z, zi) => (
          <div key={z.id} style={{ flex: "1 1 0", minWidth: 0, border: "1px solid var(--line)", borderRadius: 10,
                                   background: "rgba(255,255,255,0.02)", padding: "8px 9px" }}>
            <div style={{ borderBottom: `2px solid ${zi === 2 ? C.cyan : "var(--line-strong, #444)"}`, padding: "0 2px 5px", marginBottom: 8 }}>
              <b style={{ fontSize: 10.5, letterSpacing: 0.3, display: "block", color: zi === 2 ? C.cyan : "inherit" }}>
                {zi + 1}. {z.title}
              </b>
              <div className="micro muted" style={{ fontSize: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{z.control}</div>
            </div>
            {z.nodes.map((n) => {
              const on = activeNodes.has(n.id);
              const sel = selected === n.id;
              const mono = n.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
              return (
                <div key={n.id} ref={(el) => { if (el) cardRefs.current.set(n.id, el); else cardRefs.current.delete(n.id); }}
                     role="button" tabIndex={0} onClick={() => onSelect(n.id)}
                     onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(n.id); } }}
                     title={`${n.note}\nDatasets: ${n.datasets.join(", ")}\nClick to open its business context`}
                     style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", textAlign: "left", cursor: "pointer", position: "relative", zIndex: 2,
                              border: `1px solid ${on ? C.cyan : sel ? `${C.cyan}88` : "var(--line)"}`,
                              boxShadow: on ? `0 0 10px ${C.cyan}44` : undefined,
                              background: on ? `linear-gradient(180deg, ${C.cyan}18, transparent 80%)` : "rgba(255,255,255,0.03)",
                              borderRadius: 8, padding: "7px 9px", marginBottom: 6,
                              color: on ? "#F5EFE6" : "inherit" }}>
                  <span aria-hidden style={{ flex: "0 0 auto", width: 18, height: 18, borderRadius: "50%", display: "inline-flex",
                                             alignItems: "center", justifyContent: "center", fontSize: 7.5, fontWeight: 700,
                                             border: `1px solid ${on ? C.cyan : "var(--line-strong, #444)"}`,
                                             color: on ? C.cyan : "var(--muted, #999)" }}>{mono}</span>
                  <b style={{ fontSize: 10.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.title}</b>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      </div>
      <div className="micro muted" style={{ fontSize: 8.5, marginTop: 6 }}>
        hover a wire to read what it carries - glowing nodes post in the selected stage - click a card for its business context and detail datasets.
      </div>
    </div>
  );
}

/** What each architecture dataset is, at drill-down depth: business label, grain and the key fields
 * the console itself reads. Only descriptions the product already surfaces elsewhere - no invented
 * columns. Tables absent from this map still render, with the label as the note. */
const DATASET_META: Record<string, { label: string; grain: string; keys: string }> = {
  src_mortgage: { label: "Mortgage source extract", grain: "one row per source contract event", keys: "contract id, event type, event date" },
  src_other: { label: "Cards, deposits, treasury, insurance extracts", grain: "one row per source contract event", keys: "contract id, product, event type" },
  stg_events: { label: "Landed + standardized events", grain: "one row per source event, standardized", keys: "event id, contract id, event type" },
  fsi_d_contract: { label: "Contract dimension", grain: "one row per contract", keys: "instrument_id, channel, treatment" },
  fct_position: { label: "Carrying positions", grain: "one row per contract position", keys: "instrument_id, carrying amount" },
  fct_event: { label: "Business events", grain: "one row per business event", keys: "event_type, first/last seen, contract" },
  dim_product: { label: "Product dimension", grain: "one row per product", keys: "product code, treatment" },
  dim_gl_account: { label: "GL account dimension", grain: "one row per GL account", keys: "account, name" },
  dim_gl_map_rule: { label: "Map rules", grain: "one row per balance type to account", keys: "balance_type, account, DR/CR sign" },
  dim_org_unit: { label: "Organization dimension", grain: "one row per org unit", keys: "org unit, hierarchy" },
  fct_expected_loss: { label: "ECL + measurement", grain: "one row per contract measurement", keys: "instrument_id, stage, allowance" },
  fct_journal: { label: "Journal lines", grain: "one row per journal leg", keys: "event_type, account, net amount, date" },
  fct_gl_balance: { label: "GL balances", grain: "one row per account balance", keys: "account, debit/credit, balance" },
  fsdm_f_mgmt_allocation: { label: "Allocation + FTP memo book", grain: "one row per allocated amount", keys: "account (71xx-73xx), entity, allocation" },
  fsdm_d_report: { label: "Report definitions", grain: "one row per report line", keys: "report, line, source KPI" },
  kpi_catalog: { label: "KPI catalog", grain: "one row per KPI", keys: "kpi_id, category, dataset" },
  fsdm_d_capability_agent: { label: "Agent capability registry", grain: "one row per agent capability", keys: "agent, capability, datasets" },
};

/** The live figure a dataset can show from the loaded model - or null when the console holds none,
 * so the drill-down never invents a count. */
function liveLine(d: string, life: Lifecycle, stages: StageCard[]): string | null {
  const events = stages.reduce((a, s) => a + s.count, 0);
  if (d === "stg_events" || d === "fct_event") return `${events.toLocaleString("en-US")} events in the loaded model`;
  if (d === "fsi_d_contract") return `${life.contract_count.toLocaleString("en-US")} contracts loaded`;
  if (d === "fct_journal") return life.product_totals?.balanced === false
    ? "journals do not balance - open the exception"
    : `journals balance - ${(life.journal_accounts ?? []).length} GL accounts carried`;
  if (d === "fct_gl_balance") return life.gl_trace ? `trace: ${life.gl_trace.status} on account ${life.gl_trace.account}` : null;
  if (d === "dim_gl_map_rule") return `${life.map_rules.length} map rules loaded`;
  if (d === "dim_gl_account") return `${(life.journal_accounts ?? []).length} accounts carried`;
  if (d === "dim_product") return `focused product: ${life.product.code}`;
  if (d === "fct_position") {
    const top = life.top_contracts?.[0];
    return top ? `largest contract: ${top.contract_id}` : null;
  }
  return null;
}

/** The drill-down: every dataset of the drilled node, expanded to grain, keys, the live figure the
 * model holds, and real journal rows where the console has them - each row asks the assistant. */
function DatasetDrilldown({ datasets, life, stages, ccy, shortMoney, onAsk }: {
  datasets: string[]; life: Lifecycle; stages: StageCard[]; ccy: string;
  shortMoney: (minor: number | undefined, ccy: string) => string; onAsk: (q: string) => void;
}) {
  if (!datasets.length) return <div className="micro muted" style={{ fontSize: 9 }}>select a node on the board to drill into its datasets</div>;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {datasets.map((d) => {
        const meta = DATASET_META[d];
        const live = liveLine(d, life, stages);
        const rows = d === "fct_journal" ? (life.contract?.journals ?? []).slice(0, 4) : [];
        return (
          <details key={d} style={{ border: "1px solid var(--line)", borderRadius: 7, padding: "3px 7px" }}>
            <summary style={{ cursor: "pointer", fontSize: 10, display: "flex", gap: 6, alignItems: "baseline", flexWrap: "wrap" }}>
              <span className="mono" style={{ color: C.cyan, fontSize: 9.5 }}>{d}</span>
              <span className="micro muted" style={{ fontSize: 9 }}>{meta?.label ?? ""}</span>
              {live && <span className="micro" style={{ fontSize: 8.5, color: C.green }}>{live}</span>}
            </summary>
            <div className="micro" style={{ fontSize: 9, marginTop: 4, display: "grid", gap: 2 }}>
              <div><span className="muted">grain:</span> {meta?.grain ?? "described on the node card"}</div>
              {meta?.keys && <div><span className="muted">keys:</span> <span className="mono">{meta.keys}</span></div>}
              {rows.length > 0 && (
                <div style={{ marginTop: 3 }}>
                  <div className="muted">sample rows - contract {life.contract?.instrument_id}:</div>
                  {rows.map((j, i) => (
                    <div key={i} className="mono" style={{ fontSize: 8.5, display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <span>{j.date} {j.event_type}</span><span>{j.account}</span>
                      <span style={{ color: C.cyan }}>{shortMoney(j.net_minor, ccy)}</span>
                    </div>
                  ))}
                </div>
              )}
              <button className="link-btn" style={{ fontSize: 9, marginTop: 2 }}
                      onClick={() => onAsk(`Show me the detail of ${d} for ${life.product.code}: its grain, a few rows in business terms${live ? ` (${live})` : ""}, and where it feeds the next step of the architecture.`)}>
                drill into {d} with the assistant
              </button>
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** The docked right panel: business context (owner, lifecycle event, the stage's own DR/CR rules,
 * detail datasets) or the technical lineage (GL tie, map rules, evidence). Everything read
 * from the loaded model; every line clickable into the assistant. */
function ContextPanel({ node, zoneTitle, active, stageIdx, stages, stageRules, life, ccy, shortMoney, onAsk, onClose }: {
  node: ArchNode | null; zoneTitle: string; active: StageCard | null; stageIdx: number; stages: StageCard[];
  stageRules: RuleGroup[]; life: Lifecycle; ccy: string;
  shortMoney: (minor: number | undefined, ccy: string) => string; onAsk: (q: string) => void; onClose: () => void;
}) {
  const [mode, setMode] = useState<"business" | "lineage">("business");
  const owner = life.policies?.[0]?.owner ?? "";
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", background: "rgba(255,255,255,0.02)", position: "sticky", top: 8, maxHeight: "calc(100vh - 140px)", overflow: "auto" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 6, position: "sticky", top: -10, background: "inherit", paddingBottom: 4 }}>
        <b style={{ fontSize: 12 }}>Business context &amp; FIM</b>
        <span className="row" style={{ gap: 4, alignItems: "center" }}>
          <span className="row" style={{ gap: 0, border: "1px solid var(--line)", borderRadius: 999, overflow: "hidden" }}>
            {(["business", "lineage"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
                      style={{ border: "none", cursor: "pointer", font: "inherit", fontSize: 9, padding: "2px 8px",
                               background: mode === m ? C.cyan : "transparent", color: mode === m ? "#0A0F14" : "var(--muted, #999)" }}>
                {m}
              </button>
            ))}
          </span>
          <button aria-label="Close the context panel" title="Close" onClick={onClose}
                  style={{ border: "none", background: "transparent", cursor: "pointer", font: "inherit",
                           color: "var(--muted, #999)", fontSize: 13, lineHeight: 1, padding: "0 3px" }}>&#215;</button>
        </span>
      </div>
      {mode === "business" ? (
        <div className="stack" style={{ gap: 9, marginTop: 8 }}>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>{zoneTitle || "architecture node"}</div>
            <b style={{ fontSize: 11.5 }}>{node?.title ?? "click a node on the board"}</b>
            {node && <div className="micro muted" style={{ fontSize: 9.5, marginTop: 2 }}>{node.note}</div>}
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Business owner</div>
            <div style={{ fontSize: 10.5 }}>
              {owner
                ? <button className="link-btn" onClick={() => onAsk(`Who owns the controls behind ${life.product.code} - the policy owner is ${owner}. What do they own and what do they approve?`)}>{owner}</button>
                : <span className="muted" style={{ fontSize: 10 }}>named in policies &amp; treatment{node ? ` - ${zoneTitle.toLowerCase()} control: accountability on every hand-off` : ""}</span>}
            </div>
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Lifecycle event</div>
            <div style={{ fontSize: 10.5 }}>
              Stage {stageIdx + 1}: <b>{active?.title ?? "-"}</b>
              <span className="micro muted" style={{ display: "block", fontSize: 9 }}>
                {active ? `${active.count.toLocaleString("en-US")} events - ${active.types.join(", ")}` : ""}
              </span>
            </div>
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Debit / credit accounting rules</div>
            {stageRules.length ? <RuleLines groups={stageRules} />
              : <div className="micro muted" style={{ fontSize: 9.5 }}>No stage rules in fsdm_d_acct_rule for this stage - the map rules in the lineage tab carry the default path.</div>}
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Detail datasets (FIM canonical)</div>
            <div style={{ marginTop: 3 }}>
              <DatasetDrilldown datasets={node?.datasets ?? []} life={life} stages={stages} ccy={ccy} shortMoney={shortMoney} onAsk={onAsk} />
            </div>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 9, marginTop: 8 }}>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>GL tie</div>
            <TraceBar trace={life.gl_trace} ccy={ccy} />
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Map rules ({life.map_rules.length})</div>
            {life.map_rules.map((r) => (
              <button key={r.balance_type} className="micro mono" onClick={() => onAsk(`Explain map rule ${r.balance_type} -> ${r.account} ${r.sign > 0 ? "DR" : "CR"} for ${life.product.code}: which events land here and how it ties to instruments.`)}
                      style={{ display: "block", background: "transparent", border: "none", cursor: "pointer", font: "inherit", padding: "1.5px 0", fontSize: 10, color: "inherit", textAlign: "left" }}>
                {r.balance_type} &#8594; <span style={{ color: C.cyan }}>{r.account}</span> {r.sign > 0 ? "DR" : "CR"}
              </button>
            ))}
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Evidence</div>
            <div className="micro" style={{ fontSize: 9.5 }}>
              {life.contract_count.toLocaleString("en-US")} contracts - journals {life.product_totals?.balanced ? "balance" : "do not balance"} -{" "}
              {(life.journal_accounts ?? []).length} GL accounts carried - {life.ledger} ledger
            </div>
          </div>
          <div>
            <div className="micro muted" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>Detail datasets</div>
            <DatasetDrilldown datasets={node?.datasets ?? []} life={life} stages={stages} ccy={ccy} shortMoney={shortMoney} onAsk={onAsk} />
          </div>
          <button className="btn ghost sm" onClick={() => onAsk(life.gl_trace ? `Prove to me the ${life.product.code} book ties: ${life.gl_trace.status} on account ${life.gl_trace.account}, GL ${life.gl_trace.gl_minor}, instruments ${life.gl_trace.from_instruments_minor}, untraced ${life.gl_trace.untraced_minor}.` : "What would a GL tie-out need?")}>
            prove the tie
          </button>
        </div>
      )}
    </div>
  );
}

/** The dashboard: stepper, KPI strip, swimlane board + docked context panel; the caller renders the
 * KPI catalog, the mix metrics and the stage detail beneath via children. */
export function PipelineDashboard({ arch, stages, stageIdx, onStage, lit, life, ccy, shortMoney, stageRules,
                                    onAsk, children }: {
  arch: Architecture;
  stages: StageCard[];
  stageIdx: number;
  onStage: (i: number) => void;
  lit: number[] | null;
  life: Lifecycle;
  ccy: string;
  shortMoney: (minor: number | undefined, ccy: string) => string;
  stageRules: RuleGroup[];
  onAsk: (q: string) => void;
  children?: React.ReactNode;
}) {
  const [selectedNode, setSelectedNode] = useState("");
  const active = stages[stageIdx] ?? null;
  const product = life.product.code;
  const activeNodes = useMemo(
    () => activeNodesFor(active ?? { title: "", sub: "", types: [], count: 0, events: [], empty: true, inLibrary: true },
                         stageIdx, stages.length, product),
    [active, stageIdx, stages.length, product]);
  const nodeMap = useMemo(() => new Map(arch.zones.flatMap((z) => z.nodes.map((n) => [n.id, { n, zoneTitle: z.title }]))), [arch]);
  const sel = selectedNode ? nodeMap.get(selectedNode) ?? null : null;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div style={{ textAlign: "center" }}>
        <div className="micro muted" style={{ fontSize: 9.5, letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 6 }}>
          {product} product lifecycle
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <ChevronStepper stages={stages} active={stageIdx} onPick={onStage} lit={lit} />
        </div>
      </div>
      <KpiStrip life={life} stages={stages} ccy={ccy} shortMoney={shortMoney} onAsk={onAsk} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 10, alignItems: "start" }}>
        <SwimBoard arch={arch} activeNodes={activeNodes}
                   selected={selectedNode} onSelect={(id) => setSelectedNode(id === selectedNode ? "" : id)} />
        <ContextPanel node={sel?.n ?? null} zoneTitle={sel?.zoneTitle ?? ""} active={active} stageIdx={stageIdx}
                      stages={stages} stageRules={stageRules} life={life} ccy={ccy} shortMoney={shortMoney} onAsk={onAsk}
                      onClose={() => setSelectedNode("")} />
      </div>
      {children}
    </div>
  );
}
