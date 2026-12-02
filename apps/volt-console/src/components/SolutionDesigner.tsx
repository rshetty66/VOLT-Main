/** The Solution Designer: pick a product, name the core finance systems (ERP, EPM, core, data
 * platform...), and the designer derives the target-state data model in three views - business,
 * tech and data - in the Future-of-Finance page grammar: action title, KPI strip, interactive
 * core visual, "So what" with the trade-off, source line. The data view reads the loaded model's
 * real schema; nothing here invents tables or figures. */
import { Fragment, useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import { businessView, dataView, DEFAULT_SLOTS, designerKpis, EXAMPLE_CONFIG, namedSystems,
         techView, SYSTEM_KIND_SPECS, type SchemaTableLite, type SystemSlot } from "../designerView";
import { refCatalogsFor, type RefSystem } from "../erpSchema";
import { C } from "./SolutionVisuals";

const FLOW_LABEL = { all: "Full architecture", a: "Accounting flow", r: "Risk flow" } as const;
const FLOW_COLOR = { a: "#B07A00", r: "#9C2F45" } as const;

export function SolutionDesigner({ catalog, defaultProduct, family, onAsk }: {
  catalog: { segment: string; name?: string | null }[]; defaultProduct: string; family: string;
  onAsk: (q: string) => void;
}) {
  const [product, setProduct] = useState(defaultProduct);
  const [systems, setSystems] = useState<SystemSlot[]>(DEFAULT_SLOTS);
  const [view, setView] = useState<"business" | "tech" | "data">("business");
  const [flow, setFlow] = useState<"all" | "a" | "r">("all");
  const [schema, setSchema] = useState<SchemaTableLite[]>([]);
  const [error, setError] = useState("");
  const [built, setBuilt] = useState(false);

  useEffect(() => {
    void fetch("/api/ledger/schema").then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as { tables?: SchemaTableLite[] };
      setSchema(body.tables ?? []);
    }).catch((e) => setError(errText(e)));
  }, []);

  const business = useMemo(() => businessView(systems), [systems]);
  const tech = useMemo(() => techView(systems, family), [systems, family]);
  const data = useMemo(() => dataView(family, schema), [family, schema]);
  const kpis = useMemo(() => designerKpis(business, tech, data), [business, tech, data]);
  const refCats = useMemo(() => refCatalogsFor(systems), [systems]);
  const [refSel, setRefSel] = useState(0);
  const refPick = refCats[Math.min(refSel, Math.max(refCats.length - 1, 0))] ?? null;
  const setSlot = (id: string, name: string) =>
    setSystems((ss) => ss.map((s) => (s.id ?? s.kind) === id ? { ...s, name } : s));
  // One input per slot, so the example's two subledgers each get their own field.
  const formSlots = SYSTEM_KIND_SPECS.flatMap((spec) => {
    const mine = systems.filter((s) => s.kind === spec.kind);
    return (mine.length ? mine : [{ kind: spec.kind, name: "", id: spec.kind }]).map((s) => ({ spec, slot: s }));
  });

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div>
        <div className="micro" style={{ fontSize: 9.5, letterSpacing: 1.2, color: "#EB8C00", textTransform: "uppercase" }}>
          SOLUTION DESIGNER &middot; TARGET STATE &middot; BUSINESS &middot; TECH &middot; DATA
        </div>
        <h3 style={{ margin: "2px 0 2px", fontSize: 16 }}>
          Name the systems, and the designer derives the target data model that carries this product end to end
        </h3>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          Pick the product, name the core finance systems, and read the design three ways: the product&apos;s value
          stream, the layered systems architecture with its accounting and risk flows, and the datasets the target
          model holds - read from the loaded model&apos;s real schema.
        </p>
      </div>

      <div className="section"><div className="section-body">
        <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ fontSize: 11 }}>
            <div className="micro muted" style={{ marginBottom: 2 }}>product</div>
            <select className="input" value={product} onChange={(e) => setProduct(e.target.value)} style={{ minWidth: 200 }}>
              {catalog.map((p) => <option key={p.segment} value={p.segment}>{p.name ?? p.segment}</option>)}
            </select>
          </label>
          {formSlots.map(({ spec, slot }) => {
            const id = slot.id ?? slot.kind;
            return (
              <label key={id} style={{ fontSize: 11 }}>
                <div className="micro muted" style={{ marginBottom: 2 }}>{spec.label}</div>
                <input className="input" list={`sug-${spec.kind}`} placeholder={spec.placeholder} style={{ minWidth: 170 }}
                       value={slot.name}
                       onChange={(e) => setSlot(id, e.target.value)} />
                <datalist id={`sug-${spec.kind}`}>
                  {spec.suggestions.map((s) => <option key={s} value={s} />)}
                </datalist>
              </label>
            );
          })}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn sm primary" onClick={() => setBuilt(true)}
                  disabled={!namedSystems(systems).length}>Build the target architecture</button>
          <button className="btn sm" onClick={() => {
            setProduct(EXAMPLE_CONFIG.product);
            setSystems(EXAMPLE_CONFIG.systems.map((s) => ({ ...s })));
            setBuilt(true);
          }}>Load the example: residential mortgages</button>
          {namedSystems(systems).length > 0 &&
            <span className="micro muted">{namedSystems(systems).length} system{namedSystems(systems).length === 1 ? "" : "s"} named - unnamed slots stay generic</span>}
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
                <div style={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{k.value}</div>
                <div className="micro muted" style={{ fontSize: 9.5 }}>{k.label}</div>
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
                  <div key={s.title} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", borderTop: "3px solid #EB8C00" }}>
                    <div className="micro muted" style={{ fontSize: 9.5 }}>STEP {i + 1}</div>
                    <b style={{ fontSize: 12 }}>{s.title}</b>
                    <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{s.detail}</div>
                    <div className="micro" style={{ marginTop: 5, fontSize: 10 }}>
                      owns: <span style={{ color: C.cyan }}>{s.owns.length ? s.owns.join(", ") : "(name the system)"}</span>
                      <span className="muted"> &middot; {s.process}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 10, fontSize: 12 }}>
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
              <div style={{ display: "flex", gap: 0, overflowX: "auto", alignItems: "stretch", paddingBottom: 4 }}>
                {tech.layers.map((layer, i) => {
                  const nodeVisible = (flows: string) => flow === "all" || flows.includes(flow);
                  const anyVisible = layer.nodes.some((n) => nodeVisible(n.flows));
                  return (
                    <Fragment key={layer.id}>
                      {i > 0 && (
                        <span aria-hidden="true" style={{ display: "grid", placeItems: "center", padding: "0 3px", minWidth: 30, color: C.dim }}>
                          <span style={{ fontSize: 13 }}>&#8594;</span>
                        </span>
                      )}
                      <div style={{ flex: "1 1 0", minWidth: 176, opacity: anyVisible ? 1 : 0.25 }}>
                        <div className="micro muted" style={{ margin: "0 2px 4px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>
                          {layer.title}</div>
                        {layer.nodes.map((n) => {
                          const vis = nodeVisible(n.flows);
                          const tint = flow === "a" ? FLOW_COLOR.a : flow === "r" ? FLOW_COLOR.r : undefined;
                          return (
                            <div key={n.id} title={n.role}
                                 style={{ border: `1px solid ${vis && tint ? tint : "var(--line)"}`, borderRadius: 8, padding: "5px 7px", marginBottom: 4, opacity: vis ? 1 : 0.25 }}>
                              <b style={{ fontSize: 11, color: vis && tint ? tint : "inherit" }}>{n.title}</b>
                              <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>{n.role}</div>
                              {n.system && <div className="micro" style={{ fontSize: 9.5, color: C.cyan, marginTop: 2 }}>{n.system}</div>}
                            </div>
                          );
                        })}
                        <div className="micro muted" style={{ fontSize: 9 }}>{layer.control}</div>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              <div className="micro muted mono" style={{ marginTop: 8, fontSize: 10 }}>
                {tech.wiring.map(([a, b, label], i) => <div key={i}>{a} &#8594; {b}: {label}</div>)}
              </div>
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 8, fontSize: 12 }}>
                <b>So what.</b> Apply the accounting rules once, at source-event level, and keep a thin GL: detail lives in
                the hub, not the ledger, so risk and finance read the same reconciled balances. <b>Trade-off:</b> it needs an
                up-front investment in the rules hub, provisioning and master data before the GL can be thinned.
              </div>
            </div></div>
          )}

          {view === "data" && (
            <div className="section"><div className="section-body">
              <div className="micro muted" style={{ marginBottom: 6, fontSize: 10.5 }}>
                {data.chosen.length} datasets in scope for the {family || "product"} book, read live from the loaded model
                {schema.length ? ` (${schema.length} tables total)` : ""}. Row counts are the loaded model&apos;s, not estimates.
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5 }}>
                <thead><tr>
                  {["DATASET", "LAYER", "GRAIN", "KEY COLUMNS", "ROWS"].map((h) => (
                    <th key={h} className="micro muted" style={{ textAlign: "left", padding: "3px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {data.chosen.map((t) => {
                    const keys = (t.columns ?? []).filter((c) => c.pk).map((c) => c.name);
                    const shown = (keys.length ? keys : (t.columns ?? []).map((c) => c.name)).slice(0, 4);
                    return (
                      <tr key={t.name}>
                        <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", color: C.cyan }}>{t.name}</td>
                        <td className="muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{t.layer}</td>
                        <td className="muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontSize: 10 }}>{t.grain}</td>
                        <td className="mono muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>{shown.join(" | ")}{shown.length ? "" : "-"}</td>
                        <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{t.rows.toLocaleString("en-US")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {data.gaps.length > 0 && (
                <div className="micro" style={{ marginTop: 6, fontSize: 10.5, color: C.amber }}>
                  Not in the loaded model (a scope gap to design for, not an error): {data.gaps.join(", ")}.
                </div>
              )}

              {refPick && (
                <div style={{ marginTop: 12 }}>
                  <div className="micro muted" style={{ fontSize: 9.5, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 4 }}>
                    Source systems &middot; full reference schema
                  </div>
                  <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                    <select className="input" value={Math.min(refSel, refCats.length - 1)}
                            onChange={(e) => setRefSel(Number(e.target.value))} style={{ minWidth: 260 }}>
                      {refCats.map((r, i) => (
                        <option key={`${r.system}-${r.catalog.id}`} value={i}>
                          {r.system} &rarr; {r.catalog.name}{r.exact ? "" : " (closest match)"}
                        </option>
                      ))}
                    </select>
                    <span className="micro muted">{refPick.catalog.tables.length} tables across {new Set(refPick.catalog.tables.map((t2) => t2.area)).size} functional areas</span>
                  </div>
                  <SourceSchemaTable system={refPick} />
                </div>
              )}
              <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "8px 10px", marginTop: 8, fontSize: 12 }}>
                <b>So what.</b> The dataset slice is the contract: whatever lands in these tables is all the accounting
                rules ever see. <b>Trade-off:</b> a wider slice brings richer postings and more source obligations to govern.
              </div>
              <div style={{ marginTop: 8 }}>
                <button className="btn ghost sm"
                        onClick={() => onAsk(`The target data model for ${product} holds ${data.chosen.length} datasets${data.gaps.length ? ` and is missing ${data.gaps.length}` : ""}. Walk me through the grain of the core ones and how the events reach the GL.`)}>
                  ask the assistant about this data model
                </button>
              </div>
            </div></div>
          )}

          <div className="micro muted" style={{ fontSize: 10.5 }}>
            Source: the loaded VOLT information model (schema, products), this screen&apos;s reference architecture
            catalog, and published reference schemas for the named ERP/EPM/subledger systems (vendor standard models -
            verify against your actual configuration before design sign-off). System names are yours. The example
            configuration is illustrative, not a vendor recommendation.
          </div>
        </>
      )}
      {error && <div className="micro" style={{ color: C.amber, fontSize: 10.5 }}>{error}</div>}
    </div>
  );
}

/** The reference schema browser: one named system's tables grouped by functional area, each mapped
 * to its landing spot in the FSDM model - or flagged amber as a gap the design must cover. */
function SourceSchemaTable({ system }: { system: { system: string; catalog: RefSystem; exact: boolean } }) {
  const areas: { area: string; tables: RefSystem["tables"] }[] = [];
  for (const t of system.catalog.tables) {
    const a = areas.find((x) => x.area === t.area);
    if (a) a.tables.push(t); else areas.push({ area: t.area, tables: [t] });
  }
  return (
    <div>
      {areas.map(({ area, tables }) => (
        <div key={area} style={{ marginBottom: 8 }}>
          <div className="micro" style={{ fontSize: 10, color: C.gold, textTransform: "uppercase", letterSpacing: 0.8 }}>{area}</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5 }}>
            <tbody>
              {tables.map((t) => (
                <tr key={t.name}>
                  <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap", color: C.cyan, verticalAlign: "top" }}>{t.name}</td>
                  <td className="muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", verticalAlign: "top" }}>{t.note}</td>
                  <td className="mono muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5, whiteSpace: "nowrap", verticalAlign: "top" }}>{t.key.join(" | ")}</td>
                  <td style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", verticalAlign: "top" }}>
                    {t.landsIn.map((l) => l.startsWith("gap:")
                      ? <span key={l} className="mono" style={{ fontSize: 9.5, color: C.amber, marginRight: 6 }}>{l.slice(4)} (gap)</span>
                      : <span key={l} className="mono" style={{ fontSize: 9.5, color: C.cyan, marginRight: 6 }}>{l}</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="micro muted" style={{ fontSize: 9.5 }}>
        {system.exact
          ? `${system.catalog.name} matched by name`
          : `No exact match for "${system.system}" - showing ${system.catalog.name} as the closest reference schema`}
        . "Lands in" maps each table to the FSDM target model; amber entries have no target table yet.
      </div>
    </div>
  );
}
