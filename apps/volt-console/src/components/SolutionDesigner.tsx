/** The Solution Designer: pick products from the pipeline's own picker, name the core finance
 * systems (ERP, subledgers, EPM, core, data platform... - as many per kind as needed), and the
 * designer derives the target-state data model in three views - business, tech and data - in the
 * Future-of-Finance page grammar: action title, KPI strip, interactive core visual, "So what" with
 * the trade-off, source line. The data view reads the loaded model's real schema; nothing here
 * invents tables or figures. Every node, step and dataset row is clickable and hands a grounded
 * question to the assistant. */
import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import { businessView, dataView, DEFAULT_SLOTS, designerKpis, EXAMPLE_CONFIG, namedSystems,
         techView, SYSTEM_KIND_SPECS, type SchemaTableLite, type SystemSlot } from "../designerView";
import { refCatalogsFor, type RefSystem } from "../erpSchema";
import { C } from "./SolutionVisuals";

/** The 3D tech view: three.js through @react-three/fiber, lazily loaded so the 3D bundle only
 * downloads when the view is opened. */
const Designer3D = lazy(() => import("./Designer3D"));

const FLOW_LABEL = { all: "Full architecture", a: "Accounting flow", r: "Risk flow" } as const;
const FLOW_COLOR = { a: "#B07A00", r: "#9C2F45" } as const;

export interface DesignerProduct { segment: string; label: string; family: string }

export function SolutionDesigner({ products, onAsk }: { products: DesignerProduct[]; onAsk: (q: string) => void }) {
  const [picked, setPicked] = useState<string[]>(products.map((p) => p.segment));
  const [systems, setSystems] = useState<SystemSlot[]>(DEFAULT_SLOTS);
  const [view, setView] = useState<"business" | "tech" | "data">("business");
  const [flow, setFlow] = useState<"all" | "a" | "r">("all");
  const [dim3, setDim3] = useState(false);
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
  const tech = useMemo(() => techView(systems, fams), [systems, fams]);
  const dataByProduct = useMemo(() => products.filter((p) => active.includes(p.segment))
    .map((p) => ({ product: p, ...dataView(p.family, schema) })), [products, active, schema]);
  const data = useMemo(() => ({
    chosen: dataByProduct.flatMap((d) => d.chosen),
    gaps: [...new Set(dataByProduct.flatMap((d) => d.gaps))],
  }), [dataByProduct]);
  const kpis = useMemo(() => designerKpis(business, tech, data), [business, tech, data]);
  const refCats = useMemo(() => refCatalogsFor(systems), [systems]);
  const refPick = refCats[Math.min(refSel, Math.max(refCats.length - 1, 0))] ?? null;

  const setSlot = (id: string, name: string) =>
    setSystems((ss) => ss.map((s) => (s.id ?? s.kind) === id ? { ...s, name } : s));
  const addSlot = (kind: SystemSlot["kind"]) =>
    setSystems((ss) => [...ss, { kind, name: "", id: `${kind}_${(ss.filter((s) => s.kind === kind).length + 1)}_${Date.now()}` }]);
  const removeSlot = (id: string) => setSystems((ss) => ss.filter((s) => (s.id ?? s.kind) !== id));
  const toggleProduct = (seg: string) =>
    setPicked((ps) => (ps.includes(seg) ? ps.filter((s) => s !== seg) : [...ps, seg]));

  // One input per slot, plus an add button per kind - as many systems of a kind as needed.
  const formSlots = SYSTEM_KIND_SPECS.flatMap((spec) => {
    const mine = systems.filter((s) => s.kind === spec.kind);
    return (mine.length ? mine : [{ kind: spec.kind, name: "", id: spec.kind }]).map((s) => ({ spec, slot: s }));
  });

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
          The products you picked in the pipeline drive this design. Name the systems - add as many as you need per
          kind - and read it three ways: the value stream, the layered architecture with its accounting and risk flows,
          and the datasets the target model holds. Everything is clickable: hand any node, step or dataset to the assistant.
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
        <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          {formSlots.map(({ spec, slot }) => {
            const id = slot.id ?? slot.kind;
            return (
              <label key={id} style={{ fontSize: 10.5 }}>
                <div className="micro muted" style={{ marginBottom: 2 }}>{spec.label}</div>
                <span className="row" style={{ gap: 3 }}>
                  <input className="input" list={`sug-${spec.kind}`} placeholder={spec.placeholder}
                         style={{ minWidth: 150, fontSize: 11 }} value={slot.name}
                         onChange={(e) => setSlot(id, e.target.value)} />
                  {systems.filter((s) => s.kind === spec.kind).length > 0 &&
                    systems.filter((s) => s.kind === spec.kind).some((s) => (s.id ?? s.kind) === id) && (
                    <button className="btn ghost sm" aria-label={`Remove this ${spec.label} slot`}
                            title="Remove this system" onClick={() => removeSlot(id)}>x</button>
                  )}
                </span>
                <datalist id={`sug-${spec.kind}`}>
                  {spec.suggestions.map((s) => <option key={s} value={s} />)}
                </datalist>
              </label>
            );
          })}
        </div>
        <div className="row" style={{ gap: 6, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
          {SYSTEM_KIND_SPECS.map((spec) => (
            <button key={spec.kind} className="btn ghost sm" onClick={() => addSlot(spec.kind)}
                    title={`Add another ${spec.label.toLowerCase()} system`}>+ {spec.label.split(" (")[0]}</button>
          ))}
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
          <div className="section-cards" style={{ gridTemplateColumns: "repeat(6, 1fr)" }}>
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
                          onClick={() => onAsk(`Step "${s.title}" of the target value stream${s.owns.length ? `, owned by ${s.owns.join(" and ")}` : ""}: what capabilities, controls and data contracts does it need for ${active.length > 1 ? "each picked product" : "this product"}?`)}>
                    <div className="micro muted" style={{ fontSize: 9 }}>STEP {i + 1} - {s.process}</div>
                    <b style={{ fontSize: 11.5 }}>{s.title}</b>
                    <div className="muted" style={{ fontSize: 10.5, marginTop: 3 }}>{s.detail}</div>
                    <div className="micro" style={{ marginTop: 5, fontSize: 9.5 }}>
                      owns: <span style={{ color: C.cyan }}>{s.owns.length ? s.owns.join(", ") : "(name the system)"}</span>
                    </div>
                  </button>
                ))}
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
                <button className={`chip click${dim3 ? " on" : ""}`} aria-pressed={dim3} onClick={() => setDim3((d) => !d)}
                        title="The same layers and wiring as an interactive 3D scene - drag to orbit, scroll to zoom">
                  3D view
                </button>
              </div>
              {dim3 ? (
                <Suspense fallback={<div className="empty-state">loading the 3D scene - first open downloads the renderer...</div>}>
                  <Designer3D layers={tech.layers} wiring={tech.wiring} flow={flow} onAsk={onAsk} />
                </Suspense>
              ) : (
              <>
              <div style={{ display: "flex", gap: 0, overflowX: "auto", alignItems: "stretch", paddingBottom: 4 }}>
                {tech.layers.map((layer, i) => {
                  const nodeVisible = (flows: string) => flow === "all" || flows.includes(flow);
                  const anyVisible = layer.nodes.some((n) => nodeVisible(n.flows));
                  return (
                    <Fragment key={layer.id}>
                      {i > 0 && (
                        <span aria-hidden="true" style={{ display: "grid", placeItems: "center", padding: "0 3px", minWidth: 26, color: C.dim }}>
                          <span style={{ fontSize: 12 }}>&#8594;</span>
                        </span>
                      )}
                      <div style={{ flex: "1 1 0", minWidth: 168, opacity: anyVisible ? 1 : 0.25 }}>
                        <div className="micro muted" style={{ margin: "0 2px 4px", fontSize: 9, textTransform: "uppercase", letterSpacing: 0.6 }}>
                          {layer.title}</div>
                        {layer.nodes.map((n) => {
                          const vis = nodeVisible(n.flows);
                          const tint = flow === "a" ? FLOW_COLOR.a : flow === "r" ? FLOW_COLOR.r : undefined;
                          return (
                            <button key={n.id} title={`${n.role} - click to ask the assistant`}
                                    onClick={() => onAsk(`In the target architecture, what does "${n.title}" do${n.system ? ` (${n.system})` : ""}, which datasets does it read and write, and which controls sit on it?`)}
                                    style={{ display: "block", width: "100%", textAlign: "left", cursor: "pointer",
                                             border: `1px solid ${vis && tint ? tint : "var(--line)"}`, borderRadius: 8,
                                             padding: "4px 7px", marginBottom: 4, opacity: vis ? 1 : 0.25 }}>
                              <b style={{ fontSize: 10.5, color: vis && tint ? tint : "inherit" }}>{n.title}</b>
                              <div className="muted" style={{ fontSize: 9.5, marginTop: 2 }}>{n.role}</div>
                              {n.system && <div className="micro" style={{ fontSize: 9, color: C.cyan, marginTop: 2 }}>{n.system}</div>}
                            </button>
                          );
                        })}
                        <div className="micro muted" style={{ fontSize: 8.5 }}>{layer.control}</div>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              </>
              )}
              <div className="micro muted mono" style={{ marginTop: 8, fontSize: 9.5 }}>
                {tech.wiring.map(([a, b, label], i) => <div key={i}>{a} &#8594; {b}: {label}</div>)}
              </div>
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
