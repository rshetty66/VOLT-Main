import { useCallback, useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import {
  filterByLob,
  freshnessLine,
  gaapSeverityOf,
  pipelineHealth,
  ribbonCells,
  stageLanes,
  systemTrace,
  type ExplorerPipeline,
  type ExplorerRoute,
  type ExplorerStationEvent,
  type ExplorerSummary,
  type StageHealth,
} from "../gsibView";

/**
 * Lifecycle Explorer: the console home of the GSIB registry, in the approved
 * "flow & rails" layout. The process is the screen - the selected product's
 * lifecycle stages run left to right, and the data each stage associates with
 * (systems of record, archetypes, GAAP divergences) hangs under it as lanes.
 * The right rail carries the stage association summary and, on an event click,
 * the full accounting and lineage dossier. Every figure is read from the
 * /api/gsib/* endpoints over the validated registry; nothing is hardcoded.
 */

interface SummaryPayload {
  counts?: ExplorerSummary["counts"];
  stages?: ExplorerSummary["stages"];
  products?: ExplorerSummary["products"];
  warnings?: string[];
}

interface StationCard {
  event: {
    evtId: string;
    prdId: string;
    stgId: string;
    arcId: string;
    fprId: string;
    product: string;
    transactionEvent: string;
    accountingEvent: string;
    initiator: string;
    klass: string;
    ifrsEntry: string;
    usGaapEntry: string;
    ifrsRef: string;
    usGaapRef: string;
    ifrsVsGaap: string;
    differenceNote: string;
    taxonomy: [string, string, string, string, string, string];
    debitAccount: string;
    debitAccountName: string;
    creditAccount: string;
    creditAccountName: string;
    drCoa: string;
    crCoa: string;
    consumption: { gl: boolean; consol: boolean; stat: boolean; mgt: boolean; reg: boolean; fpa: boolean; analytics: boolean; ops: boolean };
    regReports: string;
    temenos: string;
    sap: string;
    tsys: string;
    murex: string;
    primarySystem: string;
  };
  archetype: { arcId: string; accountingEvent: string } | undefined;
  postingRule:
    | {
        debitAccount: string;
        debitAccountName: string;
        creditAccount: string;
        creditAccountName: string;
        postingNote: string;
      }
    | undefined;
  diff: { severity: string; difference: string } | undefined;
}

/** The PRD-05 mortgage line is the registry's reference route and the demo default. */
const DEFAULT_PRODUCT = "PRD-05";

const CONSUMPTION: Array<[keyof StationCard["event"]["consumption"], string]> = [
  ["gl", "GL"],
  ["consol", "CONSOL"],
  ["stat", "STAT"],
  ["mgt", "MGT"],
  ["reg", "REG"],
  ["fpa", "FP&A"],
  ["analytics", "ANALYTICS"],
  ["ops", "OPS"],
];

const diffTone = (v: string) => (v.trim().toLowerCase() === "material" ? "mat" : v.trim().toLowerCase() === "minor" ? "min" : "same");
const healthDot = (h: StageHealth) => (h === "ok" ? "dot ok" : h === "stale" ? "dot stale" : "dot unknown");

export function LifecycleExplorer() {
  const [summary, setSummary] = useState<ExplorerSummary | null>(null);
  const [pipeline, setPipeline] = useState<ExplorerPipeline | undefined>(undefined);
  const [error, setError] = useState("");
  const [lob, setLob] = useState<string | null>(null);
  const [prdId, setPrdId] = useState(DEFAULT_PRODUCT);
  const [route, setRoute] = useState<ExplorerRoute | null>(null);
  const [selected, setSelected] = useState<ExplorerStationEvent | null>(null);
  const [card, setCard] = useState<StationCard | null>(null);
  const [tab, setTab] = useState<"stage" | "event">("stage");
  const [trace, setTrace] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date().toISOString());

  useEffect(() => {
    const tick = () => setNow(new Date().toISOString());
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [s, p] = await Promise.allSettled([
          fetch("/api/gsib/summary").then((r) => r.json()),
          fetch("/api/gsib/pipeline").then((r) => (r.ok ? r.json() : undefined)),
        ]);
        if (s.status === "fulfilled" && s.value?.counts) setSummary(s.value as ExplorerSummary);
        else setError(errText(new Error((s as PromiseRejectedResult).reason?.message ?? "registry summary unavailable")));
        if (p.status === "fulfilled") setPipeline(p.value as ExplorerPipeline | undefined);
      } catch (e) {
        setError(errText(e));
      }
    })();
  }, []);

  useEffect(() => {
    if (!prdId) return;
    setRoute(null);
    setSelected(null);
    setCard(null);
    setTrace(null);
    void fetch(`/api/gsib/products/${prdId}/route`)
      .then((r) => {
        if (!r.ok) throw new Error(`route ${prdId}: HTTP ${r.status}`);
        return r.json();
      })
      .then((v: ExplorerRoute) => setRoute(v))
      .catch((e) => setError(errText(e)));
  }, [prdId]);

  useEffect(() => {
    if (!selected) {
      setCard(null);
      return;
    }
    let live = true;
    void fetch(`/api/gsib/events/${selected.evtId}/card`)
      .then((r) => {
        if (!r.ok) throw new Error(`card ${selected.evtId}: HTTP ${r.status}`);
        return r.json();
      })
      .then((v: StationCard) => {
        if (live) setCard(v);
      })
      .catch((e) => {
        if (live) setError(errText(e));
      });
    return () => {
      live = false;
    };
  }, [selected]);

  const products = useMemo(() => filterByLob(summary?.products ?? [], lob), [summary, lob]);
  const lanes = useMemo(() => (route ? stageLanes(route) : []), [route]);
  const health = useMemo(() => (route ? pipelineHealth(route, pipeline) : []), [route, pipeline]);
  const healthByStage = useMemo(() => new Map(health.map((h) => [h.stgId, h.health])), [health]);
  const traced = useMemo(() => (route && trace ? new Set(systemTrace(route, trace)) : null), [route, trace]);
  const openDossier = useCallback((e: ExplorerStationEvent) => {
    setSelected(e);
    setTab("event");
  }, []);

  if (error && !summary) {
    return (
      <div className="explorer">
        <div className="card">
          <b>Lifecycle Explorer could not load the registry.</b>
          <p className="muted">{error}</p>
          <p className="muted">
            Ingest and validate it first: <code>python databricks/20_run_pipeline.py --catalog workspace --schema registry</code>
          </p>
        </div>
      </div>
    );
  }
  if (!summary) return <div className="explorer muted">Loading the GSIB registry...</div>;

  const cells = ribbonCells(summary);
  const stageById = new Map(summary.stages.map((s) => [s.stgId, s.stage]));
  const activeStation = selected ? route?.stations.find((s) => s.events.some((e) => e.evtId === selected.evtId)) : undefined;
  const lane = activeStation ? lanes.find((l) => l.stgId === activeStation.stgId) : undefined;

  return (
    <div className="explorer">
      <section className="card explorer-selector">
        <div className="explorer-row">
          <div className="lob-pills" role="tablist" aria-label="Lines of business">
            <span className="lbl">LOB family</span>
            <button type="button" className={lob === null ? "chip click on" : "chip click"} onClick={() => setLob(null)}>
              All
            </button>
            {filterByLob(summary.products, "lobs").map((name) => (
              <button key={name} type="button" className={lob === name ? "chip click on" : "chip click"} onClick={() => setLob(name === lob ? null : name)}>
                {name}
              </button>
            ))}
          </div>
          <div className="product-row">
            <span className="lbl">Active product line</span>
            <select className="product-select" value={prdId} onChange={(e) => setPrdId(e.target.value)} aria-label="Active product line">
              {products.map((p) => (
                <option key={p.prdId} value={p.prdId}>
                  {p.prdId} {p.productGroup}
                </option>
              ))}
            </select>
          </div>
        </div>
        <section className="kpi-ribbon" aria-label="Validated registry metrics">
          {cells.map((c) => (
            <div key={c.label} className={c.accent ? "kpi accent" : "kpi"}>
              <b>{c.value}</b>
              <span>{c.label}</span>
            </div>
          ))}
        </section>
        <div className="freshness mono muted">{freshnessLine(pipeline, now)}</div>
        {summary.warnings.length > 0 && <div className="muted small">{summary.warnings.join(" - ")}</div>}
      </section>

      {trace && (
        <div className="card tracebar" role="status">
          <span>
            Follow the data: <b>{trace}</b> fires {traced ? traced.size : 0} of {route?.totalEvents ?? 0} events on this route
          </span>
          <button type="button" className="chip click" onClick={() => setTrace(null)}>
            Clear trace
          </button>
        </div>
      )}

      <div className="explorer-main">
        <div className="flowcol">
          <section className="card lifecycle-card">
            <div className="lifecycle-head">
              <h2>
                {route ? `${route.prdId} ${route.productGroup}` : "Lifecycle"} - {route?.totalEvents ?? 0} events, STG-01 to STG-10
              </h2>
              <span className="legend muted small">dot = pipeline health - chip = system of record - gold edge = material GAAP divergence</span>
            </div>
            {!route && <div className="muted">Loading the {prdId} route...</div>}
            {route && (
              <div className="flow" role="list">
                {route.stations.map((station) => {
                  const laneForStation = lanes.find((l) => l.stgId === station.stgId);
                  const dim = traced ? station.events.every((e) => !traced.has(e.evtId)) : false;
                  return (
                    <div key={station.stgId} className={dim ? "station dim" : "station"} role="listitem">
                      <div className="station-hd">
                        <span className="mono stg">{station.stgId}</span>
                        <span className={healthDot(healthByStage.get(station.stgId) ?? "unknown")} title={healthByStage.get(station.stgId) ?? "unknown"} />
                      </div>
                      <div className="station-name">{station.stage}</div>
                      <div className="event-chips">
                        {station.events.map((e) => {
                          const dimEvent = traced ? !traced.has(e.evtId) : false;
                          return (
                            <button
                              key={e.evtId}
                              type="button"
                              className={`chip click evchip ${diffTone(gaapSeverityOf(e))}${selected?.evtId === e.evtId ? " on" : ""}`}
                              disabled={dimEvent}
                              onClick={() => openDossier(e)}
                              title={`${e.evtId} ${e.transactionEvent} -> ${e.accountingEvent}`}
                            >
                              <span className="mono">{e.evtId.replace(/^EVT-/, "")}</span> {e.transactionEvent}
                            </button>
                          );
                        })}
                      </div>
                      {laneForStation && (
                        <div className="lane" aria-label={`Data lanes for ${station.stage}`}>
                          {laneForStation.systems.map((sys) => (
                            <button key={sys} type="button" className="chip click syschip" onClick={() => setTrace(sys)} title={`Trace every event ${sys} fires`}>
                              {sys}
                            </button>
                          ))}
                          <span className="lane-meta mono muted">
                            {laneForStation.archetypes} ARC
                            {laneForStation.materialDiffs > 0 ? ` - ${laneForStation.materialDiffs} material` : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="rail card" aria-label="Data association rail">
          <div className="rail-tabs">
            <button type="button" className={tab === "stage" ? "rtab active" : "rtab"} onClick={() => setTab("stage")}>
              Stage Association
            </button>
            <button type="button" className={tab === "event" ? "rtab active" : "rtab"} onClick={() => setTab("event")}>
              Accounting &amp; Lineage Dossier
            </button>
          </div>

          {tab === "stage" && (
            <div className="rail-body">
              {!activeStation && <p className="muted">Select an event on the flow to open its dossier; the rail follows your selection.</p>}
              {activeStation && lane && (
                <>
                  <div className="panel-hd">
                    <h3>
                      {activeStation.stgId} {activeStation.stage}
                    </h3>
                    <span className="sub mono muted">
                      {lane.events} events - {lane.archetypes} archetypes
                    </span>
                  </div>
                  <dl className="kv">
                    <dt>Systems of record</dt>
                    <dd>{lane.systems.length ? lane.systems.join(", ") : "not declared (registry gap)"}</dd>
                    <dt>Material divergences</dt>
                    <dd>{lane.materialDiffs}</dd>
                    <dt>Pipeline health</dt>
                    <dd>{healthByStage.get(activeStation.stgId) ?? "unknown"}</dd>
                  </dl>
                  <div className="panel-hd">
                    <h3>Lifecycle Events</h3>
                    <span className="sub mono muted">{activeStation.events.length}</span>
                  </div>
                  <div className="events-list">
                    {activeStation.events.map((e) => (
                      <button key={e.evtId} type="button" className="evrow" onClick={() => openDossier(e)}>
                        <span className="mono">{e.evtId}</span>
                        <span>{e.transactionEvent}</span>
                        <span className="muted">{e.accountingEvent}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "event" && (
            <div className="rail-body">
              {!selected && <p className="muted">Click an event chip on the flow to open its accounting and lineage dossier.</p>}
              {selected && card && <Dossier card={card} stageName={stageById.get(card.event.stgId) ?? card.event.stgId} />}
              {selected && !card && <p className="muted">Loading the dossier...</p>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Dossier({ card, stageName }: { card: StationCard; stageName: string }) {
  const e = card.event;
  const tone = diffTone(card.diff?.severity || gaapSeverityOf(e));
  const regTags = e.regReports.split(";").map((t) => t.trim()).filter(Boolean);
  const coa = (s: string) => s.trim();
  return (
    <>
      <section>
        <div className="evt-id mono">{e.evtId}</div>
        <div className="evt-title">{e.transactionEvent}</div>
        <div className="badges">
          <span className="badge">
            <b>ARC</b>
            {e.arcId}
          </span>
          <span className="badge">
            <b>FPR</b>
            {e.fprId}
          </span>
          <span className="badge">
            <b>Class</b>
            {e.klass}
          </span>
          <span className={`badge diff ${tone}`}>{e.ifrsVsGaap || "Same"}</span>
        </div>
      </section>
      <section>
        <dl className="kv">
          <dt>Product line</dt>
          <dd>
            <b>{e.prdId}</b> {e.product}
          </dd>
          <dt>Lifecycle stage</dt>
          <dd>
            <b>{e.stgId}</b> {stageName}
          </dd>
          <dt>Accounting event</dt>
          <dd>{e.accountingEvent}</dd>
          <dt>Initiator</dt>
          <dd>{e.initiator || "n/a"}</dd>
          <dt>L1-L6 path</dt>
          <dd className="lpath">{e.taxonomy.filter(Boolean).join(" -> ") || "untagged"}</dd>
        </dl>
      </section>
      <section>
        <h4>Journal Treatment - IFRS 9 vs US GAAP</h4>
        <div className="jtable">
          <div className="jcell ifrs">
            <div className="jh">IFRS 9 Entry</div>
            <div className="entry">{e.ifrsEntry || "n/a"}</div>
            <div className="ref mono muted">{e.ifrsRef}</div>
          </div>
          <div className="jcell usgaap">
            <div className="jh">US GAAP Entry</div>
            <div className="entry">{e.usGaapEntry || "n/a"}</div>
            <div className="ref mono muted">{e.usGaapRef}</div>
          </div>
        </div>
        <div className={`diff-note ${tone === "mat" ? "mat" : ""}`}>
          <b>{e.ifrsVsGaap || "No"} divergence.</b> {e.differenceNote || "Same accounting treatment under both frameworks."}
          {card.diff ? ` ${card.diff.difference}` : ""}
        </div>
      </section>
      <section>
        <h4>System-to-Ledger Lineage</h4>
        <dl className="kv">
          <dt>Primary system</dt>
          <dd>{e.primarySystem || "not declared (registry gap)"}</dd>
          <dt>Temenos Transact</dt>
          <dd>{e.temenos || "n/a"}</dd>
          <dt>SAP FPSL / TB</dt>
          <dd>{e.sap || "n/a"}</dd>
          <dt>TSYS / Murex</dt>
          <dd>{[e.tsys, e.murex].filter((x) => x.trim()).join(" - ") || "n/a"}</dd>
        </dl>
      </section>
      <section>
        <h4>Posting Rule (illustrative default)</h4>
        <div className="posting">
          <div className="post-t">
            <b>DR {card.postingRule?.debitAccount ?? e.debitAccount}</b>
            <span>{card.postingRule?.debitAccountName ?? e.debitAccountName}</span>
          </div>
          <div className="post-t">
            <b>CR {card.postingRule?.creditAccount ?? e.creditAccount}</b>
            <span>{card.postingRule?.creditAccountName ?? e.creditAccountName}</span>
          </div>
        </div>
        {card.postingRule?.postingNote && <p className="muted small">{card.postingRule.postingNote}</p>}
      </section>
      <section>
        <h4>S/4HANA COA String - 9 Dimensions</h4>
        {coa(e.drCoa) || coa(e.crCoa) ? (
          <div className="coa mono">
            <div>DR {coa(e.drCoa) || "-"}</div>
            <div>CR {coa(e.crCoa) || "-"}</div>
          </div>
        ) : (
          <p className="muted">No COA coding - non-financial lifecycle event; nothing posts to ACDOCA.</p>
        )}
      </section>
      <section>
        <h4>Downstream Consumption</h4>
        <div className="consumption">
          {CONSUMPTION.map(([k, label]) => (
            <span key={k} className={e.consumption[k] ? "con on" : "con"}>
              {label}
            </span>
          ))}
        </div>
        {regTags.length > 0 && (
          <div className="regtags">
            {regTags.map((t) => (
              <span key={t} className="regtag">
                {t}
              </span>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
