/**
 * Flows: every architecture figure in the source pack, on one tab.
 *
 * The process view is the spine — thirteen steps across five lanes on a D-2 to D+3 calendar, each
 * step carrying its owner, its technology and its APQC PCF reference — because that is the figure a
 * CFO reads to see when the close lands. The technology, mortgage, agentic and governance figures
 * follow as bands with their payloads, and the lifecycle closes the tab.
 *
 * Where a lane can be counted, this application's own figure sits on it: the source systems it
 * reads, the archetypes its engine derives, the journals it posts, the consumers that read it. Where
 * it cannot, the lane says "reference only" rather than borrowing a number.
 */
import { useMemo, useState } from "react";
import { FIGURES, LANES, LIFECYCLE, PROCESS_CAPTION, PROCESS_STEPS, type FlowFigure, type LaneId } from "./flows";
import { Card, Note } from "./ui";
import { money, num, type ProductView } from "./types";

const DAYS = ["D-2", "D-1", "D0", "D+1", "D+2", "D+3"] as const;

type View = "process" | "lifecycle" | string;

export function FlowsTab({ view, onEvent }: { view: ProductView; onEvent: (evtId: string) => void }) {
  const [current, setCurrent] = useState<View>("process");
  const [lane, setLane] = useState<LaneId | null>(null);

  const laneCounts = useMemo(() => {
    const sources = view.layers.find((band) => band.bandId === "source")?.chips.length ?? 0;
    const consumers = view.consumers.filter((consumer) => consumer.events > 0).length;
    return {
      sources: { value: `${sources} systems`, why: "the source systems this application's events carry" },
      engine: { value: `${view.events.filter((event) => event.archetype).length} events`, why: "its events carry an archetype, so the engine has a rule for them" },
      journals: { value: view.book ? `${num(view.book.journals)} journals` : "no book", why: view.book?.note ?? "no book in this snapshot" },
      consumers: { value: `${consumers} consumers`, why: "the books that read this application's events" },
    } as const;
  }, [view]);

  const figure = FIGURES.find((row) => row.id === current) ?? null;

  return (
    <div className="pa-tab">
      <Card
        title="Architecture flows"
        hint="every figure in the reference pack: the close as a dated process, the technology and mortgage bands, the agentic platform, its governance, and the product lifecycle"
      >
        <div className="pa-filters">
          <button type="button" className={current === "process" ? "on" : ""} onClick={() => setCurrent("process")}>
            Process view · 13 steps
          </button>
          {FIGURES.map((row) => (
            <button key={row.id} type="button" className={current === row.id ? "on" : ""} onClick={() => setCurrent(row.id)}>
              {row.id === "technology" ? "Technology" : row.id === "mortgage" ? "Mortgage reference" : row.id === "agentic" ? "Agentic platform" : row.id === "agentic-detail" ? "Agents to desk" : "Governance"}
            </button>
          ))}
          <button type="button" className={current === "lifecycle" ? "on" : ""} onClick={() => setCurrent("lifecycle")}>
            Product lifecycle · 6 stages
          </button>
        </div>

        {current === "process" ? (
          <ProcessView view={view} lane={lane} setLane={setLane} laneCounts={laneCounts} onEvent={onEvent} />
        ) : current === "lifecycle" ? (
          <LifecycleView view={view} />
        ) : figure ? (
          <BandsView figure={figure} />
        ) : null}
      </Card>

      {current === "process" && (
        <Card title="Stages this application actually reaches" hint="the same thirteen steps, with the product's events counted against the lifecycle stage they enter">
          <ul className="pa-facts">
            {PROCESS_STEPS.map((step) => (
              <li key={step.n}>
                <span>
                  {step.n}. {step.name} <em className="pa-muted">{step.day}</em>
                </span>
                <b>{laneCountsFor(step.lane, laneCounts) ?? "reference only"}</b>
              </li>
            ))}
          </ul>
          <Note>
            A step is "reference only" where the registry carries no field that maps this application's events onto it. That is the honest
            answer here: the engine and the GL can be counted, the SOX monitoring step cannot.
          </Note>
        </Card>
      )}

      <Note>
        Transcribed from the reference pack: process view, technology architecture, the residential mortgage variant, the agentic platform and
        its governance, and the product lifecycle. Overlays are this application's own figures; where none exists the figure stays reference.
      </Note>
    </div>
  );
}

function laneCountsFor(id: LaneId, counts: Record<string, { value: string }>): string | null {
  const lane = LANES.find((row) => row.id === id);
  if (!lane?.countsFrom) return null;
  return counts[lane.countsFrom]?.value ?? null;
}

function ProcessView({
  view,
  lane,
  setLane,
  laneCounts,
  onEvent,
}: {
  view: ProductView;
  lane: LaneId | null;
  setLane: (id: LaneId | null) => void;
  laneCounts: Record<string, { value: string; why: string }>;
  onEvent: (evtId: string) => void;
}) {
  const events = view.events;

  return (
    <>
      <p className="pa-commentary pa-inline">{PROCESS_CAPTION}</p>
      <div className="pa-pv">
        <div className="pa-pv-days">
          <span />
          {DAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {LANES.map((row) => {
          const counted = row.countsFrom ? laneCounts[row.countsFrom] : null;
          const steps = PROCESS_STEPS.filter((step) => step.lane === row.id);
          return (
            <div key={row.id} className={`pa-pv-lane${lane === row.id ? " on" : ""}`}>
              <button type="button" className="pa-pv-lane-name" onClick={() => setLane(lane === row.id ? null : row.id)}>
                <span>{row.name}</span>
                <b>{counted?.value ?? "reference only"}</b>
              </button>
              <div className="pa-pv-cells">
                {DAYS.map((day) => (
                  <div key={day} className="pa-pv-cell">
                    {steps
                      .filter((step) => step.day === day)
                      .map((step) => (
                        <button
                          key={step.n}
                          type="button"
                          className="pa-pv-step"
                          title={`${step.name} · ${step.owner} · ${step.tech}${step.pcf ? ` · ${step.pcf}` : ""}`}
                          onClick={() => {
                            // A step opens an event only where the lane can point at one; otherwise the
                            // step stays a reference, which its tooltip already says.
                            const first = row.id === "engine" || row.id === "gl" ? events.find((event) => event.archetype) : undefined;
                            if (first) onEvent(first.evtId);
                          }}
                        >
                          <span className="pa-pv-n">{step.n}</span>
                          <span className="pa-pv-name">{step.name}</span>
                          <span className="pa-pv-tech">{step.tech}</span>
                          {step.pcf && <span className="pa-pv-pcf">{step.pcf}</span>}
                          {step.marker && <span className="pa-pv-marker">{step.marker}</span>}
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function BandsView({ figure }: { figure: FlowFigure }) {
  return (
    <>
      <h4 className="pa-figure-title">{figure.title}</h4>
      <div className="pa-bands">
        {figure.bands.map((band) => (
          <div className="pa-band" key={band.name}>
            <span className="pa-band-name">{band.name}</span>
            <div className="pa-band-boxes">
              {band.boxes.map((box) => (
                <span className="pa-band-box" key={box}>
                  {box}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      {figure.payloads && (
        <p className="pa-payloads">
          <span>Hand-offs carry</span>
          {figure.payloads.map((payload) => (
            <span key={payload} className="pa-payload">
              {payload}
            </span>
          ))}
        </p>
      )}
      <p className="pa-note">{figure.caption}</p>
      {figure.legend && (
        <p className="pa-legend pa-legend-inline">
          {figure.legend.map((row) => (
            <span key={row} className="pa-payload">
              {row}
            </span>
          ))}
        </p>
      )}
    </>
  );
}

function LifecycleView({ view }: { view: ProductView }) {
  const stageNames = view.stages.map((stage) => stage.stage.toLowerCase());
  return (
    <>
      <ol className="pa-lifecycle">
        {LIFECYCLE.map((row) => {
          const matched = stageNames.some((name) => name.includes(row.stage.split(" ")[0].toLowerCase()));
          return (
            <li key={row.stage} className={`pa-life-stage ${row.change}`}>
              <span className="pa-life-name">{row.stage}</span>
              <span className="pa-life-tag">{row.change}</span>
              <span className="pa-life-note">{row.note}</span>
              <span className={matched ? "pa-ok-text pa-small" : "pa-muted pa-small"}>
                {matched ? "this application has events here" : "no event of this application here"}
              </span>
            </li>
          );
        })}
      </ol>
      <Note>
        The six stages are the product lifecycle from the reference pack. The tick is a name match against this application's own lifecycle
        stages, not a judgement: where the registry uses a different vocabulary the stage reads as unmatched rather than as missing.
      </Note>
      <p className="pa-note">
        {view.book ? `${num(view.book.journals)} journals, ${money(view.book.lines)} lines, ${view.book.origin} book` : "No book in this snapshot."}
      </p>
    </>
  );
}
