import { useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import { money, orderEvents, shortMoney, topInstruments, type Kpi, type SolutionPayload } from "../solutionView";

/** The Solution Architect screen: one product's lifecycle from business event through the map rules to the GL
 * tie, the target architecture, and the KPI catalog - all read from the ledger's showcase tools, so every figure
 * is the loaded model's. Each drilldown carries the CFO question that hands the drilldown to the VOLT console
 * (onAsk starts that run); nothing here estimates. */
export function SolutionArchitect({ onAsk }: { onAsk: (question: string, title: string) => void }) {
  const [tab, setTab] = useState<"lifecycle" | "architecture" | "kpis">("lifecycle");
  const [data, setData] = useState<SolutionPayload | null>(null);
  const [error, setError] = useState("");
  const [stage, setStage] = useState(0);
  const [product, setProduct] = useState("MRTG");
  const [productInput, setProductInput] = useState("MRTG");
  const [contract, setContract] = useState("");
  const [kpiCat, setKpiCat] = useState("");

  const load = () => {
    const q = new URLSearchParams({ product });
    if (contract) q.set("contract", contract);
    void fetch(`/api/ledger/solution?${q}`)
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as SolutionPayload;
        if (!r.ok || body.error) throw new Error(body.error ?? `Could not load (${r.status})`);
        setData(body);
        setError("");
      })
      .catch((e) => setError(errText(e)));
  };
  useEffect(load, [product, contract]);

  const events = useMemo(() => orderEvents(data?.lifecycle?.events ?? []), [data]);
  const life = data?.lifecycle ?? null;
  const trace = life?.gl_trace ?? null;
  const selected = events.length ? events[Math.min(stage, events.length - 1)] : null;
  const categories = useMemo(() => [...new Set((data?.kpis ?? []).map((k) => k.category))], [data]);

  if (error) {
    return (
      <div className="stack">
        <div><h2 className="page-title">Solution architect</h2>
          <p className="page-sub">Event to GL to group: the product lifecycle, the architecture and the KPIs, read live from the VOLT Ledger.</p></div>
        <div className="empty-state">{error}<div style={{ marginTop: 12 }}><button className="btn ghost sm" onClick={load}>Retry</button></div></div>
      </div>
    );
  }
  if (!data) return <div className="skeleton-page" />;
  if (!data.enabled) {
    return (
      <div className="stack">
        <div><h2 className="page-title">Solution architect</h2>
          <p className="page-sub">This screen reads the VOLT Ledger service. Configure VOLT_LEDGER_URL and VOLT_LEDGER_TOKEN to bring it to life.</p></div>
        <div className="empty-state">The ledger service is not configured, so there is nothing to show - no figures are invented here.</div>
      </div>
    );
  }

  const askTrace = "Prove the mortgage book ties before I sign the pack: trace the GL balance to instruments and show any untraced amount.";
  const askProduct = life ? `Walk me through the ${life.product.code} book: treatment, map rules, lifecycle events and how the journals build the GL.` : "";

  return (
    <div className="stack">
      <div>
        <h2 className="page-title">Solution architect</h2>
        <p className="page-sub">One product traced end to end - business event, accounting rules, GL, group close, KPIs and agents - from the loaded VOLT Ledger model. Ask VOLT hands any drilldown to the console as a live question.</p>
      </div>

      <div className="row" style={{ alignItems: "center", gap: 8 }}>
        <input className="input" style={{ maxWidth: 220 }} value={productInput} onChange={(e) => setProductInput(e.target.value.toUpperCase())}
               onKeyDown={(e) => e.key === "Enter" && setProduct(productInput.trim() || "MRTG")} aria-label="Product segment" placeholder="Product segment, e.g. MRTG" />
        <button className="btn ghost sm" onClick={() => setProduct(productInput.trim() || "MRTG")}>Load product</button>
        {contract && <span className="chip on">contract {contract} <button className="link-btn" onClick={() => setContract("")}>clear</button></span>}
      </div>

      <div className="run-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "lifecycle"} onClick={() => setTab("lifecycle")}>Lifecycle pipeline</button>
        <button role="tab" aria-selected={tab === "architecture"} onClick={() => setTab("architecture")}>Target architecture</button>
        <button role="tab" aria-selected={tab === "kpis"} onClick={() => setTab("kpis")}>KPI catalog</button>
      </div>

      {tab === "lifecycle" && life && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="section-cards">
            <div className="section-card"><div className="micro muted">Product</div><div>{life.product.code}</div><div className="micro muted">{life.product.treatment ?? "treatment not set"} - {life.ledger} ledger</div></div>
            <div className="section-card"><div className="micro muted">Contracts</div><div>{life.contract_count.toLocaleString("en-US")}</div><div className="micro muted">{life.product.segment} segment</div></div>
            <div className="section-card"><div className="micro muted">GL tie ({trace?.account ?? "?"})</div><div>{trace?.status ?? "n/a"}</div><div className="micro muted">untraced {money(trace?.untraced_minor ?? 0)}</div></div>
            <div className="section-card"><div className="micro muted">Journals balance</div><div>{life.product_totals?.balanced ? "yes" : "no"}</div>
              <div className="micro muted">DR {shortMoney(life.product_totals?.debits_minor)} = CR {shortMoney(life.product_totals?.credits_minor)}</div></div>
          </div>

          <div className="section">
            <div className="section-body">
              <b>Lifecycle events</b> <span className="micro muted">fct_event, the product's real event types in lifecycle order - select one to focus the strip below</span>
              <div className="chips" style={{ marginTop: 8 }}>
                {events.map((e, i) => (
                  <button key={e.event_type} className={`chip click${i === Math.min(stage, events.length - 1) ? " on" : ""}`}
                          onClick={() => setStage(i)} title={`${e.first ?? ""} to ${e.last ?? ""}`}>
                    {e.event_type.replaceAll("_", " ")} <span className="muted">{e.count.toLocaleString("en-US")}</span>
                  </button>
                ))}
              </div>
              {selected && <div className="micro muted" style={{ marginTop: 6 }}>
                {selected.count.toLocaleString("en-US")} events from {selected.first} to {selected.last}. Every one posted through the map rules below; a broken event parks in suspense and is reported, never smoothed.</div>}
            </div>
          </div>

          <div className="section-cards">
            <div className="section-card">
              <b>Map rules</b> <span className="micro muted">dim_gl_map_rule, {life.ledger} ledger</span>
              <div className="table-wrap" style={{ marginTop: 6 }}>
                <table className="table">
                  <thead><tr><th>Balance type</th><th>GL account</th><th>Sign</th></tr></thead>
                  <tbody>
                    {life.map_rules.map((r) => (
                      <tr key={r.balance_type + r.account}><td>{r.balance_type}</td><td className="mono">{r.account}</td><td>{r.sign > 0 ? "DR +" : "CR -"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="section-card">
              <b>Journals by GL account</b> <span className="micro muted">fct_journal, product-wide</span>
              <div className="table-wrap" style={{ marginTop: 6 }}>
                <table className="table">
                  <thead><tr><th>Account</th><th>Journals</th><th>Debit</th><th>Credit</th></tr></thead>
                  <tbody>
                    {life.journal_accounts.slice(0, 12).map((a) => (
                      <tr key={a.account}><td className="mono" title={a.name}>{a.account}</td><td>{a.journals.toLocaleString("en-US")}</td>
                        <td>{shortMoney(a.debit_minor)}</td><td>{shortMoney(a.credit_minor)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="section">
            <div className="section-body">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                <span><b>GL trace</b> <span className="micro muted">ledger_trace_gl_balance - {trace?.status}, untraced {money(trace?.untraced_minor ?? 0)}</span></span>
                <button className="btn ghost sm" onClick={() => onAsk(askTrace, "Ask VOLT: GL tie-out")}>Ask VOLT</button>
              </div>
              <div className="table-wrap" style={{ marginTop: 6 }}>
                <table className="table">
                  <thead><tr><th>Largest contracts</th><th>Entity</th><th>Line</th><th>Stage</th><th>Carrying</th></tr></thead>
                  <tbody>
                    {life.top_contracts.map((c) => (
                      <tr key={c.contract_id}>
                        <td><button className="link-btn mono" onClick={() => setContract(c.contract_id)}>{c.contract_id}</button></td>
                        <td>{c.entity}</td><td>{c.business_line}</td><td>{c.credit_stage}</td><td>{money(c.carrying_minor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {topInstruments(trace).length > 0 && (
                <div className="micro muted" style={{ marginTop: 6 }}>
                  Top instruments behind the tie: {topInstruments(trace).map((t) => `${t.instrument_id} (${money(t.amount_minor)})`).join(", ")}.
                  {trace?.note ? ` Note: ${trace.note}` : ""}</div>
              )}
            </div>
          </div>

          {life.contract && (
            <div className="section">
              <div className="section-body">
                <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                  <span><b>Selected contract {life.contract.instrument_id}</b> <span className="micro muted">{(life.contract.journals ?? []).length} journals on the IFRS ledger</span></span>
                  <button className="btn ghost sm" onClick={() => onAsk(`Explain contract ${life.contract?.instrument_id}: every journal it fired, and what changed the allowance.`, `Ask VOLT: contract ${life.contract?.instrument_id}`)}>Ask VOLT</button>
                </div>
                <div className="micro muted" style={{ marginTop: 4 }}>Ask VOLT to walk its journals; the agent cites the same trace this screen reads.</div>
              </div>
            </div>
          )}

          <div className="row">
            <button className="btn ghost sm" onClick={() => onAsk(askProduct, "Ask VOLT: product walkthrough")}>Ask VOLT: walk me through this product</button>
          </div>
        </div>
      )}

      {tab === "architecture" && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="chips">{(data.architecture.flow ?? []).map((f) => <span key={f} className="chip">{f}</span>)}</div>
          {(data.architecture.zones ?? []).map((z) => (
            <div className="section" key={z.id}>
              <div className="section-body">
                <b>{z.title}</b> <span className="micro muted">control: {z.control}</span>
                <div className="section-cards" style={{ marginTop: 8 }}>
                  {z.nodes.map((n) => (
                    <div className="section-card" key={n.id}>
                      <b>{n.title}</b>
                      <div className="micro muted" style={{ marginTop: 2 }}>{n.note}</div>
                      <div className="micro mono muted" style={{ marginTop: 4 }}>{n.datasets.join(" - ")}</div>
                      <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => onAsk(n.ask, `Ask VOLT: ${n.title}`)}>Ask VOLT</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
          <div className="micro muted mono">
            {(data.architecture.wiring ?? []).map(([a, b, label], i) => (
              <div key={i}>{a} &#8594; {b}: {label}</div>
            ))}
          </div>
        </div>
      )}

      {tab === "kpis" && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="chips">
            <button className={`chip click${kpiCat === "" ? " on" : ""}`} onClick={() => setKpiCat("")}>All</button>
            {categories.map((c) => (
              <button key={c} className={`chip click${kpiCat === c ? " on" : ""}`} onClick={() => setKpiCat(c)}>{c}</button>
            ))}
          </div>
          {data.kpis.filter((k) => !kpiCat || k.category === kpiCat).map((k) => <KpiRow key={k.kpi_id} k={k} onAsk={onAsk} />)}
        </div>
      )}
    </div>
  );
}

function KpiRow({ k, onAsk }: { k: Kpi; onAsk: (question: string, title: string) => void }) {
  return (
    <div className="section">
      <div className="section-body">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <span><b>{k.name}</b> <span className="chip">{k.category}</span></span>
          <button className="btn ghost sm" onClick={() => onAsk(k.ask, `Ask VOLT: ${k.name}`)}>Ask VOLT</button>
        </div>
        <div className="micro muted" style={{ marginTop: 2 }}>{k.definition}</div>
        <div className="micro mono" style={{ marginTop: 4 }}>formula: {k.formula} ({k.unit})</div>
        <div className="micro muted" style={{ marginTop: 2 }}>computes from {k.source_datasets.join(", ")} - serves {k.related_reports.join(", ")}</div>
      </div>
    </div>
  );
}
