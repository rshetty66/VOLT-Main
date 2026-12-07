/** The Solution Designer: pick products from the pipeline's own picker, name the core finance
 * systems (ERP, subledgers, EPM, core, data platform... - as many per kind as needed), and the
 * designer derives the target-state data model in three views - business, tech and data - in the
 * Future-of-Finance page grammar: action title, KPI strip, interactive core visual, "So what" with
 * the trade-off, source line. The data view reads the loaded model's real schema; nothing here
 * invents tables or figures. Every node, step and dataset row is clickable and hands a grounded
 * question to the assistant. */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { errText } from "../netGuard";
import { businessView, capabilityName, capabilityView, dataView, DEFAULT_SLOTS, designerKpis, EXAMPLE_CONFIG, KIND_GROUPS,
         lineageFor, namedSystems, nodeTiers, promptIdeas, techView, SYSTEM_KIND_SPECS, type CoaTier,
         type SchemaTableLite, type SystemSlot, type TechLayer, type TechNode, type TechView } from "../designerView";
import { refCatalogsFor, type RefSystem } from "../erpSchema";
import { C } from "./SolutionVisuals";

const FLOW_LABEL = { all: "Full architecture", a: "Accounting flow", r: "Risk flow" } as const;
const FLOW_COLOR = { a: "#B07A00", r: "#9C2F45" } as const;
/** One accent per layer: the architecture reads in colour, not grey. */
const LAYER_ACCENT: Record<string, string> = {
  L_src: "#2AB3A6", L_cld: "#4E8D6E", L_pv: "#EB8C00", L_eng: "#D98E2B", L_an: "#C4526B", L_rp: "#5B8DD9", L_cn: "#9B7FD4",
};
const EDGE_COLOR = { a: "#D98E2B", r: "#C4526B", ar: "#2AB3A6" } as const;
/** The CoA tiers, in legend order: their square colors follow the reference map's grammar. */
const TIER: Record<CoaTier, { color: string; label: string }> = {
  thin: { color: "#22c55e", label: "thin GL segment" },
  thick: { color: "#E8B45A", label: "thick sub-ledger dimension" },
  analytical: { color: "#F5EFE6", label: "analytical dimension" },
};

/** What /api/ledger/dataset returns for one table of the loaded model. */
interface DrillData {
  enabled: boolean;
  error?: string;
  table?: string;
  layer?: string;
  grain?: string;
  rows?: number;
  columns?: { name: string; type: string; pk: boolean }[];
  dataset?: { name: string; as_of: string } | null;
  sample?: Record<string, unknown>[];
}

/** The flat tech view, sized to the page: colour-layered columns that flex to the available width,
 * each node showing the events and datasets that flow through it, the wiring drawn as animated
 * arrows between the actual cards (hover an arrow to read what it carries), clickable dataset chips
 * that drill into the loaded model's real rows, and prompt ideas on every block and layer. */
function TechFlow({ tech, flow, onAsk }: { tech: TechView; flow: "all" | "a" | "r"; onAsk: (q: string) => void }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const [edges, setEdges] = useState<{ d: string; color: string; dim: boolean; hot: boolean; lx: number; ly: number; label: string; from: string; to: string; kind: "a" | "r" | "ar" }[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [ideas, setIdeas] = useState<{ node: TechNode; layer: TechLayer } | null>(null);
  /** The dataset or event type being traced: set by clicking a chip on any card. */
  const [lineage, setLineage] = useState<string | null>(null);
  /** The dataset being drilled into: clicking a dataset chip opens the live rows underneath. */
  const [drill, setDrill] = useState<string | null>(null);
  const [drillData, setDrillData] = useState<DrillData | null>(null);
  const [drillErr, setDrillErr] = useState("");
  const byId = useMemo(() => new Map(tech.layers.flatMap((l) => l.nodes.map((n) => [n.id, { n, l }]))), [tech]);
  const visible = (flows: string) => flow === "all" || flows.includes(flow);
  const lin = useMemo(() => (lineage ? lineageFor(tech, lineage) : null), [tech, lineage]);

  useEffect(() => {
    if (!drill) { setDrillData(null); setDrillErr(""); return; }
    let live = true;
    setDrillData(null); setDrillErr("");
    void fetch(`/api/ledger/dataset?table=${encodeURIComponent(drill)}`).then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as DrillData;
      if (!live) return;
      if (!r.ok || body.error) setDrillErr(body.error ?? "the dataset failed to load");
      else setDrillData(body);
    }).catch(() => { if (live) setDrillErr("the dataset failed to load"); });
    return () => { live = false; };
  }, [drill]);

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
      for (const [a, b, label] of tech.wiring) {
        const A = byId.get(a), B = byId.get(b);
        if (!A || !B) continue;
        const p1 = pt(a, "r"), p2 = pt(b, "l");
        if (!p1 || !p2) continue;
        const dx = Math.max(20, (p2.x - p1.x) / 2);
        const kind = A.n.flows === B.n.flows ? A.n.flows : "ar";
        const hot = lin?.edges.some(([x, y]) => x === a && y === b) ?? false;
        out.push({
          d: `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`,
          color: EDGE_COLOR[kind],
          dim: lin ? !hot : !(visible(A.n.flows) && visible(B.n.flows)),
          hot, lx: (p1.x + p2.x) / 2, ly: (p1.y + p2.y) / 2 - 3, label,
          from: A.n.title, to: B.n.title, kind,
        });
      }
      setEdges(out);
    };
    draw();
    window.addEventListener("resize", draw);
    const t = setTimeout(draw, 80); // after web fonts settle
    return () => { window.removeEventListener("resize", draw); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tech, flow, lin]);

  const ideaAccent = ideas ? LAYER_ACCENT[ideas.layer.id] ?? "#EB8C00" : "#EB8C00";
  const KIND_TEXT = { a: "accounting flow", r: "risk flow", ar: "accounting + risk flow" };
  const drillCols = (drillData?.columns ?? []).slice(0, 6);
  // The reference map's grammar: framed zones left to right, consumers as a narrow vertical column
  // at the right edge, foundation services as full-width bars under the board.
  const mainLayers = tech.layers.filter((l) => l.id !== "L_cn" && l.id !== "L_fnd");
  const consumers = tech.layers.find((l) => l.id === "L_cn") ?? null;
  const foundation = tech.layers.find((l) => l.id === "L_fnd") ?? null;
  return (
    <div>
      <style>{`@keyframes techflow { to { stroke-dashoffset: -22; } }`}</style>
      <div style={{ paddingBottom: 2 }}>
        <div className="micro muted" style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, marginBottom: 6, fontSize: 9 }}>
          <span>CoA layers:</span>
          {(["thin", "thick", "analytical"] as const).map((t) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: TIER[t].color, display: "inline-block" }} />
              {TIER[t].label}
            </span>
          ))}
        </div>
        <div ref={innerRef} style={{ position: "relative", display: "flex", alignItems: "stretch", gap: 8 }}>
          <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 }}>
            {edges.map((e, i) => {
              const lifted = hover === i;
              return (
                <g key={i} opacity={lifted ? 1 : hover !== null ? 0.15 : e.dim ? 0.06 : 0.5}>
                  <path d={e.d} fill="none" stroke={e.hot || lifted ? "#6FCFC4" : e.color}
                        strokeWidth={lifted ? 3 : e.hot ? 2.6 : 1.4}
                        className={e.dim ? undefined : "tech-flow"}
                        style={{ pointerEvents: "stroke", cursor: "default", strokeWidth: undefined,
                                 ...(e.dim ? {} : { strokeDasharray: "6 5", animation: "techflow 1.4s linear infinite" }) }}
                        onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
                </g>
              );
            })}
          </svg>
          {hover !== null && edges[hover] && (
            <div style={{ position: "absolute", left: `${Math.min(Math.max(edges[hover].lx, 90), 9999)}px`, top: Math.max(edges[hover].ly - 6, 0),
                          transform: "translate(-50%, -100%)", zIndex: 5, pointerEvents: "none",
                          background: "#1E1712", border: "1px solid #6FCFC455", borderRadius: 6, padding: "4px 7px",
                          maxWidth: 250, fontSize: 9, lineHeight: 1.35 }}>
              <b style={{ fontSize: 9 }}>{edges[hover].label}</b>
              <div className="muted" style={{ fontSize: 8.5 }}>{edges[hover].from} &#8594; {edges[hover].to}</div>
              <div style={{ fontSize: 8, color: "#6FCFC4" }}>{KIND_TEXT[edges[hover].kind]}</div>
            </div>
          )}
          {mainLayers.map((layer) => {
            const accent = LAYER_ACCENT[layer.id] ?? "#EB8C00";
            const anyVisible = layer.nodes.some((n) => visible(n.flows));
            const tiers = [...new Set(layer.nodes.flatMap((n) => nodeTiers(n)))];
            const groupIds = new Set(layer.groups?.flatMap((g) => g.ids) ?? []);
            const nodeChip = (n: TechNode) => {
              const vis = visible(n.flows);
              const onPath = lin ? lin.nodes.includes(n.id) : null;
              const tip = `${n.role}${n.system ? ` - system: ${n.system}` : ""}${n.events?.length ? ` - events: ${n.events.join(", ")}` : ""}${n.tables?.length ? ` - datasets: ${n.tables.join(", ")}` : ""} - click for prompt ideas and drilldowns`;
              return (
                <button key={n.id} title={tip}
                        ref={(el) => { if (el) cardRefs.current.set(n.id, el); else cardRefs.current.delete(n.id); }}
                        onClick={() => setIdeas({ node: n, layer })}
                        style={{ display: "block", width: "100%", textAlign: "left", cursor: "pointer", position: "relative", zIndex: 2,
                                 border: `1px solid ${onPath ? "#6FCFC4" : vis ? `${accent}66` : "var(--line)"}`,
                                 boxShadow: onPath ? "0 0 8px #2AB3A633" : undefined,
                                 background: vis ? `${accent}1F` : "transparent",
                                 borderRadius: 5, padding: "5px 8px", fontSize: 10, fontWeight: 600, color: "#F5EFE6",
                                 whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                                 opacity: onPath === null ? (vis ? 1 : 0.35) : onPath ? 1 : 0.15 }}>
                  {n.title}
                </button>
              );
            };
            return (
              <div key={layer.id} style={{ flex: "1 1 0", minWidth: 148, display: "flex", flexDirection: "column", opacity: anyVisible ? 1 : 0.3 }}>
                <div role="button" tabIndex={0} title={`Prompt ideas for the whole ${layer.title} layer`}
                     onClick={() => setIdeas({ node: { id: `${layer.id}_layer`, title: layer.title, role: layer.control, flows: "ar" }, layer })}
                     style={{ cursor: "pointer", padding: "0 1px 4px", marginBottom: 4, display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 6 }}>
                  <span style={{ color: "#EB8C00", fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8 }}>{layer.title}</span>
                  <span aria-hidden="true" style={{ display: "inline-flex", gap: 2 }}>
                    {tiers.map((t) => <i key={t} title={TIER[t].label} style={{ width: 8, height: 8, borderRadius: 2, background: TIER[t].color, display: "inline-block" }} />)}
                  </span>
                </div>
                <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 7px", background: "rgba(255,255,255,0.02)", display: "grid", gap: 5, alignContent: "start", flex: 1 }}>
                  {(layer.groups ?? []).map((g) => (
                    <div key={g.caption} style={{ border: "1px dashed var(--line)", borderRadius: 6, padding: "4px 6px 6px", display: "grid", gap: 4 }}>
                      <span className="micro muted" style={{ fontSize: 8, textTransform: "uppercase", letterSpacing: 0.6 }}>{g.caption}</span>
                      {layer.nodes.filter((n) => g.ids.includes(n.id)).map(nodeChip)}
                    </div>
                  ))}
                  {layer.nodes.filter((n) => !groupIds.has(n.id)).map(nodeChip)}
                  <div className="micro muted" title={layer.control} style={{ fontSize: 8, marginTop: 1, opacity: 0.85, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{layer.control}</div>
                </div>
              </div>
            );
          })}
          {consumers && (() => {
            const accent = LAYER_ACCENT[consumers.id] ?? "#EB8C00";
            const anyVisible = consumers.nodes.some((n) => visible(n.flows));
            return (
              <div style={{ width: 100, minWidth: 100, display: "flex", flexDirection: "column", opacity: anyVisible ? 1 : 0.3 }}>
                <div role="button" tabIndex={0} title={`Prompt ideas for the whole ${consumers.title} layer`}
                     onClick={() => setIdeas({ node: { id: `${consumers.id}_layer`, title: consumers.title, role: consumers.control, flows: "ar" }, layer: consumers })}
                     style={{ cursor: "pointer", padding: "0 1px 4px", marginBottom: 4 }}>
                  <span style={{ color: "#EB8C00", fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8 }}>{consumers.title}</span>
                </div>
                <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 6px", background: "rgba(255,255,255,0.02)", display: "grid", gap: 5, alignContent: "start", flex: 1 }}>
                  {consumers.nodes.map((n) => {
                    const vis = visible(n.flows);
                    const onPath = lin ? lin.nodes.includes(n.id) : null;
                    return (
                      <button key={n.id} title={`${n.role} - click for prompt ideas`}
                              ref={(el) => { if (el) cardRefs.current.set(n.id, el); else cardRefs.current.delete(n.id); }}
                              onClick={() => setIdeas({ node: n, layer: consumers })}
                              style={{ display: "block", width: "100%", textAlign: "left", cursor: "pointer", position: "relative", zIndex: 2,
                                       border: `1px solid ${onPath ? "#6FCFC4" : vis ? `${accent}66` : "var(--line)"}`,
                                       boxShadow: onPath ? "0 0 8px #2AB3A633" : undefined,
                                       background: vis ? `${accent}1F` : "transparent",
                                       borderRadius: 5, padding: "6px 6px", fontSize: 9.5, fontWeight: 600, color: "#F5EFE6",
                                       whiteSpace: "normal", lineHeight: 1.25,
                                       opacity: onPath === null ? (vis ? 1 : 0.35) : onPath ? 1 : 0.15 }}>
                        {n.title}
                      </button>
                    );
                  })}
                  <div className="micro muted" title={consumers.control} style={{ fontSize: 8, marginTop: 1, opacity: 0.85 }}>{consumers.control}</div>
                </div>
              </div>
            );
          })()}
        </div>
        {foundation && (
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {foundation.nodes.map((n) => {
              const vis = visible(n.flows);
              const onPath = lin ? lin.nodes.includes(n.id) : null;
              return (
                <button key={n.id} title={`${n.role} - click for prompt ideas`}
                        ref={(el) => { if (el) cardRefs.current.set(n.id, el); else cardRefs.current.delete(n.id); }}
                        onClick={() => setIdeas({ node: n, layer: foundation })}
                        style={{ border: `1px solid ${onPath ? "#6FCFC4" : "#2AB3A666"}`, borderRadius: 6, padding: "8px 10px",
                                 background: onPath ? "#12302C" : "linear-gradient(180deg, #14312D, #0E2420)", color: "#7FD8CE",
                                 fontWeight: 700, fontSize: 11, textAlign: "center", cursor: "pointer", position: "relative", zIndex: 2,
                                 opacity: onPath === null ? (vis ? 1 : 0.35) : onPath ? 1 : 0.15 }}>
                  {n.title}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="micro muted" style={{ fontSize: 8.5, marginTop: 2 }}>
        arrows: <span style={{ color: EDGE_COLOR.a }}>accounting</span> &middot; <span style={{ color: EDGE_COLOR.r }}>risk</span> &middot; <span style={{ color: EDGE_COLOR.ar }}>both</span>
        &nbsp;- hover a component for what it does and the datasets it touches; click it for prompt ideas and dataset drilldowns;
        hover an arrow to read what it carries. A zone header&apos;s squares are the CoA layers its components feed.
      </div>
      {lin && lineage && (
        <div className="mono" style={{ border: "1px solid #2AB3A655", borderRadius: 8, padding: "4px 7px", marginTop: 5, background: "#101C1A", fontSize: 9 }}>
          <span style={{ color: "#6FCFC4", letterSpacing: 0.8 }}>LINEAGE</span>{" "}
          <span style={{ color: "#6FCFC4" }}>{lineage}</span>
          <span className="muted">{" : "}</span>
          {lin.nodes.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && <span className="muted">{" -> "}</span>}
              <span style={{ color: "#F5EFE6" }}>{byId.get(id)?.n.title ?? id}</span>
            </Fragment>
          ))}
          {lin.edges.length === 0 && <span className="muted"> (single touchpoint - no wiring edge carries it yet)</span>}
          <button className="chip click" style={{ marginLeft: 8, fontSize: 8.5 }} onClick={() => setLineage(null)}>clear</button>
        </div>
      )}
      {drill && (
        <div style={{ border: "1px solid #2AB3A655", borderRadius: 8, padding: "6px 9px", marginTop: 5, background: "#0F1817" }}>
          <div className="row" style={{ gap: 8, alignItems: "baseline", marginBottom: 4 }}>
            <span className="mono" style={{ color: "#6FCFC4", fontSize: 10, fontWeight: 700 }}>{drill}</span>
            {drillData && (
              <span className="micro muted" style={{ fontSize: 8.5 }}>
                {drillData.layer || ""}{drillData.grain ? ` - ${drillData.grain}` : ""} - {typeof drillData.rows === "number" ? drillData.rows.toLocaleString("en-US") : "?"} rows
                {drillData.dataset ? ` - ${drillData.dataset.name} as of ${drillData.dataset.as_of}` : ""}
              </span>
            )}
            <button className="btn ghost sm" aria-label="Close drilldown" style={{ marginLeft: "auto" }} onClick={() => setDrill(null)}>x</button>
          </div>
          {drillErr ? (
            <div className="micro" style={{ fontSize: 9, color: C.amber }}>
              {drillErr}{" "}
              <button className="chip click" style={{ fontSize: 8.5 }} onClick={() =>
                onAsk(`Show me what the ${drill} dataset holds in the loaded model: its grain, key columns, row count, and three example rows with what each column means.`)}>
                ask the assistant instead
              </button>
            </div>
          ) : !drillData ? (
            <div className="micro muted" style={{ fontSize: 9 }}>loading the live rows...</div>
          ) : (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginBottom: 5 }}>
                {(drillData.columns ?? []).map((c) => (
                  <span key={c.name} className="mono" title={`${c.type}${c.pk ? " - primary key" : ""}`}
                        style={{ fontSize: 8, color: c.pk ? "#E8B45A" : "#B9AFA2", background: "#FFFFFF08", borderRadius: 3, padding: "0 3px" }}>
                    {c.pk ? "* " : ""}{c.name}
                  </span>
                ))}
              </div>
              <div style={{ overflowX: "auto", maxHeight: 180 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.5 }}>
                  <thead><tr>
                    {drillCols.map((c) => (
                      <th key={c.name} className="micro muted mono" style={{ textAlign: "left", padding: "1px 5px", borderBottom: "1px solid var(--line-strong, #333)", position: "sticky", top: 0, background: "#0F1817" }}>
                        {c.name}
                      </th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {(drillData.sample ?? []).map((row, ri) => (
                      <tr key={ri}>
                        {drillCols.map((c) => {
                          const v = row[c.name];
                          return (
                            <td key={c.name} className="mono" style={{ padding: "1px 5px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap",
                                                                           color: typeof v === "number" ? "#E8B45A" : "#D8D2C8" }}>
                              {typeof v === "number" ? v.toLocaleString("en-US") : v === null || v === undefined ? "-" : String(v)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="micro muted" style={{ fontSize: 8, marginTop: 3 }}>
                first {(drillData.sample ?? []).length} of {typeof drillData.rows === "number" ? drillData.rows.toLocaleString("en-US") : "?"} rows from the loaded model
                {(drillData.columns?.length ?? 0) > drillCols.length ? ` - showing ${drillCols.length} of ${drillData.columns?.length} columns` : ""} -{" "}
                <button className="chip click" style={{ fontSize: 8 }} onClick={() =>
                  onAsk(`From the loaded model's ${drill} dataset, profile the figures: what the balances or amounts sum to, how they split by the table's key dimensions, and anything that looks off.`)}>
                  profile it in chat
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {ideas && (
        <div style={{ border: `1px solid ${ideaAccent}66`, borderRadius: 10, padding: "8px 10px", marginTop: 8, background: "#171310" }}>
          <div className="row" style={{ gap: 8, alignItems: "center", marginBottom: 6 }}>
            <span className="micro" style={{ color: ideaAccent, fontSize: 9, letterSpacing: 1, textTransform: "uppercase" }}>
              prompt ideas &middot; {ideas.node.title} &middot; {ideas.layer.title}
            </span>
            <button className="btn ghost sm" aria-label="Close prompt ideas" onClick={() => setIdeas(null)}>x</button>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", alignItems: "stretch" }}>
            {promptIdeas(ideas.node, ideas.layer).map((q, i) => (
              <button key={i} className="chip click" onClick={() => onAsk(q)}
                      style={{ textAlign: "left", whiteSpace: "normal", maxWidth: 340, fontSize: 10, lineHeight: 1.35 }}>
                {q}
              </button>
            ))}
          </div>
          {(ideas.node.tables?.length || ideas.node.events?.length) ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 7, alignItems: "center" }}>
              <span className="micro muted" style={{ fontSize: 8.5, letterSpacing: 0.6 }}>drill from here:</span>
              {ideas.node.tables?.map((t) => (
                <span key={t} role="button" tabIndex={-1} className="mono"
                      title={`${t} - click for a live drilldown (rows, columns, sample) and its lineage`}
                      onClick={() => { setDrill(drill === t ? null : t); setLineage(lineage === t ? null : t); }}
                      style={{ fontSize: 8.5, cursor: "pointer", color: drill === t ? "#14100C" : "#6FCFC4",
                               background: drill === t ? "#6FCFC4" : "#6FCFC414", borderRadius: 3, padding: "1px 4px",
                               boxShadow: drill === t ? "0 0 0 1px #6FCFC4" : undefined }}>
                  {t}
                </span>
              ))}
              {ideas.node.events?.map((e) => (
                <span key={e} role="button" tabIndex={-1} className="mono"
                      title={`${e} - click to trace its lineage`}
                      onClick={() => setLineage(lineage === e ? null : e)}
                      style={{ fontSize: 8.5, cursor: "pointer", color: lineage === e ? "#14100C" : "#E8B45A",
                               background: lineage === e ? "#E8B45A" : "#E8B45A14", borderRadius: 3, padding: "1px 4px",
                               boxShadow: lineage === e ? "0 0 0 1px #E8B45A" : undefined }}>
                  {e}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export interface DesignerProduct { segment: string; label: string; family: string }

export function SolutionDesigner({ products, onAsk }: { products: DesignerProduct[]; onAsk: (q: string) => void }) {
  const [picked, setPicked] = useState<string[]>(products.map((p) => p.segment));
  const [systems, setSystems] = useState<SystemSlot[]>(DEFAULT_SLOTS);
  const [view, setView] = useState<"business" | "tech" | "data">("business");
  const [flow, setFlow] = useState<"all" | "a" | "r">("all");
  const [schema, setSchema] = useState<SchemaTableLite[]>([]);
  const [error, setError] = useState("");
  const [built, setBuilt] = useState(false);
  const [refSel, setRefSel] = useState(0);

  useEffect(() => {
    void fetch("/api/ledger/schema").then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as { tables?: SchemaTableLite[] };
      setSchema(body.tables ?? []);
    }).catch((e) => setError(errText(e)));
  }, []);

  // Keep the picked set inside what the pipeline's picker offers; default to everything picked there.
  const segments = products.map((p) => p.segment);
  const active = picked.filter((s) => segments.includes(s));
  const fams = useMemo(() => products.filter((p) => active.includes(p.segment)).map((p) => p.family),
    [products, active]);

  const business = useMemo(() => businessView(systems), [systems]);
  const caps = useMemo(() => capabilityView(systems, business), [systems, business]);
  const tech = useMemo(() => techView(systems, fams), [systems, fams]);
  const dataByProduct = useMemo(() => products.filter((p) => active.includes(p.segment))
    .map((p) => ({ product: p, ...dataView(p.family, schema) })), [products, active, schema]);
  const data = useMemo(() => ({
    chosen: dataByProduct.flatMap((d) => d.chosen),
    gaps: [...new Set(dataByProduct.flatMap((d) => d.gaps))],
  }), [dataByProduct]);
  const kpis = useMemo(() => designerKpis(business, tech, data, caps), [business, tech, data, caps]);
  const refCats = useMemo(() => refCatalogsFor(systems), [systems]);
  const refPick = refCats[Math.min(refSel, Math.max(refCats.length - 1, 0))] ?? null;

  const setSlot = (id: string, name: string) =>
    setSystems((ss) => ss.map((s) => (s.id ?? s.kind) === id ? { ...s, name } : s));
  const addSlot = (kind: SystemSlot["kind"]) =>
    setSystems((ss) => [...ss, { kind, name: "", id: `${kind}_${(ss.filter((s) => s.kind === kind).length + 1)}_${Date.now()}` }]);
  const removeSlot = (id: string) => setSystems((ss) => ss.filter((s) => (s.id ?? s.kind) !== id));
  const toggleProduct = (seg: string) =>
    setPicked((ps) => (ps.includes(seg) ? ps.filter((s) => s !== seg) : [...ps, seg]));

  // The application picker, organized by architecture domain: each group lists its own systems
  // and adds more through one dropdown, instead of one flat row of every kind.
  const groupSlots = (kinds: SystemSlot["kind"][]) => systems.filter((s) => kinds.includes(s.kind));

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div>
        <div className="micro" style={{ fontSize: 9, letterSpacing: 1.2, color: "#EB8C00", textTransform: "uppercase" }}>
          SOLUTION DESIGNER &middot; TARGET STATE &middot; BUSINESS &middot; TECH &middot; DATA
        </div>
        <h3 style={{ margin: "2px 0 2px", fontSize: 14.5 }}>
          Name the systems, and the designer derives the target data model that carries the picked products end to end
        </h3>
        <p className="muted" style={{ margin: 0, fontSize: 11 }}>
          The products you picked in the pipeline drive this design. Name the systems - grouped by domain, add as many
          as you need per kind, hyperscalers included - and read it three ways: the value stream with the capabilities
          each step needs, the layered architecture with its accounting and risk flows, and the datasets the target
          model holds. Everything is clickable: hand any node, step or dataset to the assistant.
        </p>
      </div>

      <div className="section"><div className="section-body">
        <div className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <span className="micro muted">products (from the pipeline):</span>
          {products.map((p) => (
            <button key={p.segment} className={`chip click${active.includes(p.segment) ? " on" : ""}`}
                    aria-pressed={active.includes(p.segment)} onClick={() => toggleProduct(p.segment)}
                    title={p.family ? `family ${p.family}` : undefined}>
              {p.label}
            </button>
          ))}
          {products.length === 0 && <span className="micro muted">pick products in the pipeline first</span>}
        </div>
        <div className="row" style={{ gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
          {KIND_GROUPS.map((group) => {
            const specs = group.kinds.flatMap((k) => { const s = SYSTEM_KIND_SPECS.find((sp) => sp.kind === k); return s ? [s] : []; });
            const mine = groupSlots(group.kinds);
            return (
              <div key={group.id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px", flex: "1 1 260px", minWidth: 260 }}>
                <div className="row" style={{ justifyContent: "space-between", marginBottom: 6, gap: 6 }}>
                  <span className="micro" style={{ fontSize: 9, letterSpacing: 1, textTransform: "uppercase", color: C.gold }}>{group.label}</span>
                  <span className="micro muted" style={{ fontSize: 8.5 }}>{mine.filter((s) => s.name.trim()).length} named</span>
                </div>
                <div style={{ display: "grid", gap: 5 }}>
                  {mine.map((slot) => {
                    const spec = specs.find((sp) => sp.kind === slot.kind);
                    const id = slot.id ?? slot.kind;
                    return (
                      <div key={id}>
                        <div className="micro muted" style={{ marginBottom: 1, fontSize: 8.5 }}>{spec?.label ?? slot.kind}</div>
                        <span className="row" style={{ gap: 3 }}>
                          <input className="input" list={`sug-${slot.kind}`} placeholder={spec?.placeholder ?? "name the system"}
                                 style={{ minWidth: 140, fontSize: 11, flex: 1 }} value={slot.name}
                                 onChange={(e) => setSlot(id, e.target.value)} />
                          <button className="btn ghost sm" aria-label={`Remove this ${spec?.label ?? slot.kind} slot`}
                                  title="Remove this system" onClick={() => removeSlot(id)}>x</button>
                        </span>
                        {spec && (
                          <datalist id={`sug-${slot.kind}`}>
                            {spec.suggestions.map((s) => <option key={s} value={s} />)}
                          </datalist>
                        )}
                      </div>
                    );
                  })}
                  {mine.length === 0 && <span className="micro muted" style={{ fontSize: 9 }}>nothing named yet</span>}
                </div>
                <select className="input" value="" aria-label={`Add an application to ${group.label}`}
                        style={{ marginTop: 7, fontSize: 10.5 }}
                        onChange={(e) => { if (e.target.value) { addSlot(e.target.value as SystemSlot["kind"]); e.target.value = ""; } }}>
                  <option value="">+ add application&hellip;</option>
                  {specs.map((sp) => <option key={sp.kind} value={sp.kind}>{sp.label}</option>)}
                </select>
              </div>
            );
          })}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn sm primary" onClick={() => setBuilt(true)}
                  disabled={!namedSystems(systems).length || active.length === 0}>Build the target architecture</button>
          <button className="btn sm" onClick={() => {
            setPicked(products.map((p) => p.segment));
            setSystems(EXAMPLE_CONFIG.systems.map((s) => ({ ...s })));
            setBuilt(true);
          }}>Load the example: residential mortgages</button>
          {namedSystems(systems).length > 0 &&
            <span className="micro muted">{namedSystems(systems).length} systems named across {active.length} product{active.length === 1 ? "" : "s"}</span>}
        </div>
      </div></div>

      {!built ? (
        <div className="empty-state">
          Name at least one system - or load the worked example - and the three views build here.
        </div>
      ) : (
        <>
          <div className="section-cards" style={{ gridTemplateColumns: "repeat(7, 1fr)" }}>
            {kpis.map((k) => (
              <div key={k.label} className="section-card" style={{ borderTop: `3px solid ${C.cyan}` }}>
                <div style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{k.value}</div>
                <div className="micro muted" style={{ fontSize: 9 }}>{k.label}</div>
              </div>
            ))}
          </div>

          <div className="run-tabs" role="tablist">
            {(["business", "tech", "data"] as const).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                {v === "business" ? "Business view" : v === "tech" ? "Tech view" : "Data view"}
              </button>
            ))}
          </div>

          {view === "business" && (
            <div className="section"><div className="section-body">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                {business.map((s, i) => (
                  <button key={s.title} className="section-card" style={{ textAlign: "left", borderTop: `3px solid #EB8C00`, cursor: "pointer" }}
                          onClick={() => onAsk(`Step "${s.title}" of the target value stream${s.owns.length ? `, owned by ${s.owns.join(" and ")}` : ""}${s.needs.length ? `, needing ${s.needs.map((id) => capabilityName(id)).join(", ")}` : ""}: what capabilities, controls and data contracts does it need for ${active.length > 1 ? "each picked product" : "this product"}?`)}>
                    <div className="micro muted" style={{ fontSize: 9 }}>STEP {i + 1} - {s.process}</div>
                    <b style={{ fontSize: 11.5 }}>{s.title}</b>
                    <div className="muted" style={{ fontSize: 10.5, marginTop: 3 }}>{s.detail}</div>
                    <div className="micro" style={{ marginTop: 5, fontSize: 9.5 }}>
                      owns: <span style={{ color: C.cyan }}>{s.owns.length ? s.owns.join(", ") : "(name the system)"}</span>
                    </div>
                    {s.needs.length > 0 && (
                      <div className="micro" style={{ marginTop: 2, fontSize: 9.5 }}>
                        needs: {s.needs.map((id) => capabilityName(id)).join(", ")}
                      </div>
                    )}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 10 }}>
                <div className="micro muted" style={{ fontSize: 9, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 4 }}>
                  Capabilities &middot; what the named systems must deliver &middot; {caps.covered} of {caps.required} required covered
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                  <thead><tr>
                    {["CAPABILITY", "PROVIDED BY", "NEEDED BY"].map((h) => (
                      <th key={h} className="micro muted" style={{ textAlign: "left", padding: "2px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {caps.rows.map((r) => {
                      const uncovered = r.steps.length > 0 && r.systems.length === 0;
                      return (
                        <tr key={r.capability.id} onClick={() =>
                              onAsk(`The target architecture needs the capability "${r.capability.name}"${r.steps.length ? ` for ${r.steps.join(" and ")}` : ""}${r.systems.length ? `, provided today by ${r.systems.join(" and ")}` : ", but no named system provides it"}. Which systems, controls and data contracts should deliver it, and what breaks if it is missing?`)}
                              style={{ cursor: "pointer" }}>
                          <td style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)" }}>{r.capability.name}</td>
                          <td style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>
                            {r.systems.length
                              ? <span style={{ color: C.cyan }}>{r.systems.join(", ")}</span>
                              : uncovered
                                ? <span style={{ color: C.amber }}>not covered - add a system that provides it</span>
                                : <span className="muted">-</span>}
                          </td>
                          <td className="muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>
                            {r.steps.length ? r.steps.join(", ") : "available - not on the value stream's critical path"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 10, fontSize: 11 }}>
                <b>So what.</b> Name the owner of every step: a step without a named system is where hand-offs and
                reconciliations breed. <b>Trade-off:</b> one named owner per step demands master-data discipline up front.
              </div>
            </div></div>
          )}

          {view === "tech" && (
            <div className="section"><div className="section-body">
              <div className="chips" style={{ marginBottom: 8 }}>
                {(Object.keys(FLOW_LABEL) as ("all" | "a" | "r")[]).map((f) => (
                  <button key={f} className={`chip click${flow === f ? " on" : ""}`} onClick={() => setFlow(f)}
                          style={flow === f && f !== "all" ? { background: FLOW_COLOR[f], borderColor: FLOW_COLOR[f] } : undefined}>
                    {FLOW_LABEL[f]}
                  </button>
                ))}
              </div>
              <TechFlow tech={tech} flow={flow} onAsk={onAsk} />
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 8, fontSize: 11 }}>
                <b>So what.</b> Apply the accounting rules once, at source-event level, and keep a thin GL: detail lives in
                the hub, not the ledger, so risk and finance read the same reconciled balances. <b>Trade-off:</b> it needs an
                up-front investment in the rules hub, provisioning and master data before the GL can be thinned.
              </div>
            </div></div>
          )}

          {view === "data" && (
            <div className="section"><div className="section-body">
              {dataByProduct.map(({ product, chosen, gaps }) => (
                <div key={product.segment} style={{ marginBottom: 12 }}>
                  <div className="micro muted" style={{ marginBottom: 4, fontSize: 9.5, letterSpacing: 0.8, textTransform: "uppercase" }}>
                    {product.label} - {product.family || "model"} slice, {chosen.length} datasets
                    {schema.length ? ` (of ${schema.length} tables in the loaded model)` : ""}
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                    <thead><tr>
                      {["DATASET", "LAYER", "GRAIN", "KEY COLUMNS", "ROWS"].map((h) => (
                        <th key={h} className="micro muted" style={{ textAlign: "left", padding: "2px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {chosen.map((t) => {
                        const keys = (t.columns ?? []).filter((c) => c.pk).map((c) => c.name);
                        const shown = (keys.length ? keys : (t.columns ?? []).map((c) => c.name)).slice(0, 4);
                        return (
                          <tr key={`${product.segment}-${t.name}`} onClick={() =>
                                onAsk(`Explain the ${t.name} dataset in the target model for ${product.label}: its grain (${t.grain}), its key columns, and how events reach the GL from it.`)}
                                style={{ cursor: "pointer" }}>
                            <td className="mono" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", color: C.cyan }}>{t.name}</td>
                            <td className="muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>{t.layer}</td>
                            <td className="muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>{t.grain}</td>
                            <td className="mono muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9 }}>{shown.join(" | ")}{shown.length ? "" : "-"}</td>
                            <td className="mono" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{t.rows.toLocaleString("en-US")}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {gaps.length > 0 && (
                    <div className="micro" style={{ marginTop: 4, fontSize: 9.5, color: C.amber }}>
                      Not in the loaded model (a scope gap to design for, not an error): {gaps.join(", ")}.
                    </div>
                  )}
                </div>
              ))}

              {refPick && (
                <div style={{ marginTop: 10 }}>
                  <div className="micro muted" style={{ fontSize: 9, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 4 }}>
                    Source systems &middot; full reference schema
                  </div>
                  <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                    <select className="input" value={Math.min(refSel, refCats.length - 1)} style={{ minWidth: 240, fontSize: 11 }}
                            onChange={(e) => setRefSel(Number(e.target.value))}>
                      {refCats.map((r, i) => (
                        <option key={`${r.system}-${r.catalog.id}`} value={i}>
                          {r.system} &rarr; {r.catalog.name}{r.exact ? "" : " (closest match)"}
                        </option>
                      ))}
                    </select>
                    <span className="micro muted">{refPick.catalog.tables.length} tables across {new Set(refPick.catalog.tables.map((t2) => t2.area)).size} functional areas</span>
                  </div>
                  <SourceSchemaTable pick={refPick} onAsk={onAsk} />
                </div>
              )}
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 8, fontSize: 11 }}>
                <b>So what.</b> The dataset slice is the contract: whatever lands in these tables is all the accounting
                rules ever see. <b>Trade-off:</b> a wider slice brings richer postings and more source obligations to govern.
              </div>
              <div style={{ marginTop: 8 }}>
                <button className="btn ghost sm"
                        onClick={() => onAsk(`The target data model for ${active.length > 1 ? `${active.length} picked products` : "the picked product"} holds ${data.chosen.length} dataset rows${data.gaps.length ? ` and is missing ${data.gaps.length}` : ""}. Walk me through the grain of the core ones and how the events reach the GL.`)}>
                  ask the assistant about this data model
                </button>
              </div>
            </div></div>
          )}

          <div className="micro muted" style={{ fontSize: 9.5 }}>
            Source: the loaded VOLT information model (schema, products), this screen&apos;s reference architecture
            catalog, and published reference schemas for the named ERP/EPM/subledger systems (vendor standard models -
            verify against your actual configuration before design sign-off). System names are yours. The example
            configuration is illustrative, not a vendor recommendation.
          </div>
        </>
      )}
      {error && <div className="micro" style={{ color: C.amber, fontSize: 9.5 }}>{error}</div>}
    </div>
  );
}

/** The reference schema browser: one named system's tables grouped by functional area, each mapped
 * to its landing spot in the FSDM model - or flagged amber as a gap the design must cover. Rows
 * are clickable and hand a grounded question to the assistant. */
function SourceSchemaTable({ pick, onAsk }: { pick: { system: string; catalog: RefSystem; exact: boolean }; onAsk: (q: string) => void }) {
  const areas: { area: string; tables: RefSystem["tables"] }[] = [];
  for (const t of pick.catalog.tables) {
    const a = areas.find((x) => x.area === t.area);
    if (a) a.tables.push(t); else areas.push({ area: t.area, tables: [t] });
  }
  return (
    <div>
      {areas.map(({ area, tables }) => (
        <div key={area} style={{ marginBottom: 8 }}>
          <div className="micro" style={{ fontSize: 9, color: C.gold, textTransform: "uppercase", letterSpacing: 0.8 }}>{area}</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
            <tbody>
              {tables.map((t) => (
                <tr key={t.name} onClick={() => onAsk(`In ${pick.catalog.name} (${pick.system}), what does ${t.name} hold, what are its key fields (${t.key.join(", ")}), and how should it land in the target model${t.landsIn.some((l) => l.startsWith("gap:")) ? ", given there is no target table yet" : ""}?`)}
                    style={{ cursor: "pointer" }}>
                  <td className="mono" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap", color: C.cyan, verticalAlign: "top" }}>{t.name}</td>
                  <td className="muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", verticalAlign: "top" }}>{t.note}</td>
                  <td className="mono muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9, whiteSpace: "nowrap", verticalAlign: "top" }}>{t.key.join(" | ")}</td>
                  <td style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", verticalAlign: "top" }}>
                    {t.landsIn.map((l) => l.startsWith("gap:")
                      ? <span key={l} className="mono" style={{ fontSize: 9, color: C.amber, marginRight: 6 }}>{l.slice(4)} (gap)</span>
                      : <span key={l} className="mono" style={{ fontSize: 9, color: C.cyan, marginRight: 6 }}>{l}</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="micro muted" style={{ fontSize: 9 }}>
        {pick.exact
          ? `${pick.catalog.name} matched by name`
          : `No exact match for "${pick.system}" - showing ${pick.catalog.name} as the closest reference schema`}
        . "Lands in" maps each table to the FSDM target model; amber entries have no target table yet.
      </div>
    </div>
  );
}
