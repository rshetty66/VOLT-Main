/**
 * The ten working tabs.
 *
 * One rule across all of them: a figure is a pair. "36 of 394" comes from the payload, never from
 * adding two reads together, so the tabs cannot disagree about how many events a product has.
 * Tables appear only where a person asked for rows — Drilldown, and the drawer — and never more than
 * ten at a time.
 */
import { useEffect, useMemo, useState } from "react";
import { ActivityPanel } from "../components/ActivityPanel";
import { ProductBooks } from "../components/ProductBooks";
import { SubledgerPanel } from "../components/SubledgerPanel";
import { TaxonomyPanel } from "../components/TaxonomyPanel";
import { Chart, Progress, barOption, donutOption, heatmapOption, lineOption, sankeyOption, scatterOption, treemapOption, useOption, type Palette } from "./chart";
import { Card, Count, EmptyLane, Legend, Note, StatusChip, TenRows } from "./ui";
import { treatmentLinks } from "./narrative";

/** GET /api/gsib/lineage/event/:id — the chain, and which hops the warehouse actually recorded. */
interface LineageGraph {
  hops: {
    id: string;
    layer: string;
    label: string;
    table: string | null;
    column: string | null;
    value: string;
    observed: { fromTable: string; fromColumn: string; toColumn: string; rows: number }[];
    evidenced: boolean;
    note: string;
  }[];
  observed: { source: string; sourceColumn: string; target: string; targetColumn: string; rows: number }[];
  lastObserved: string | null;
  narrative: string[];
  coverage: { prdId: string; catalogued: number; posted: number; example: string | null };
}
import { StandardsPanel } from "./Standards";
import { money, num, type ProductView, type ViewEvent } from "./types";

const ACTOR_LABEL = (initiator: string): { label: string; kind: "system" | "agent" | "human" } => {
  const value = initiator.trim().toLowerCase();
  if (/system|interface|feed|batch/.test(value)) return { label: "system", kind: "system" };
  if (/agent|bot|rpa/.test(value)) return { label: "agent", kind: "agent" };
  return { label: "human", kind: "human" };
};

/* ── Business events ───────────────────────────────────────────────────────── */

export function BusinessEvents({
  view,
  palette,
  onEvent,
}: {
  view: ProductView;
  palette: Palette;
  onEvent: (event: ViewEvent) => void;
}) {
  const [stage, setStage] = useState<string>("");
  const rows = view.events.filter((event) => !stage || event.stageId === stage);

  const option = useOption(
    () =>
      barOption({
        palette,
        unit: "events",
        categories: view.stages.map((row) => row.stage),
        series: [
          { name: "This product", values: view.stages.map((row) => row.events), colour: palette.accent },
          { name: "Rest of portfolio", values: view.stages.map((row) => row.globalEvents - row.events), colour: palette.neutralLight },
        ],
        stack: true,
      }),
    [palette, view.stages],
  );

  return (
    <div className="pa-tab">
      <Card
        title="Events per lifecycle stage"
        hint={`${num(view.counts.events.product)} catalogued events of ${num(view.counts.events.global)} across the portfolio. Click a bar to filter the list.`}
      >
        <Chart
          option={option}
          height={220}
          ariaLabel="Events per lifecycle stage, this product against the portfolio"
          onClick={(params) => {
            const row = params as { name?: string };
            const found = view.stages.find((entry) => entry.stage === row.name);
            setStage(stage === (found?.stgId ?? "") ? "" : (found?.stgId ?? ""));
          }}
        />
      </Card>

      <Card
        title={`Business events${stage ? ` · ${view.stages.find((row) => row.stgId === stage)?.stage ?? ""}` : ""}`}
        hint="the transaction event a product triggers, and the accounting event it raises"
        action={
          stage ? (
            <button type="button" className="pa-chip-clear" onClick={() => setStage("")}>
              Clear stage
            </button>
          ) : null
        }
      >
        {rows.length === 0 ? (
          <EmptyLane
            what="No event in this stage"
            reason={`${view.product?.prdId ?? "This scope"} has no event in that lifecycle stage. The other stages still hold its ${num(view.counts.events.product)} events.`}
            onClear={() => setStage("")}
            clearLabel="Clear stage filter"
          />
        ) : (
          <TenRows
            rows={rows}
            columns={["Event", "Business event", "Accounting event", "Stage", "Archetype", "Evidence"]}
            render={(event) => (
              <tr key={event.evtId}>
                <td>
                  <button type="button" className="pa-link" onClick={() => onEvent(event)}>
                    {event.evtId}
                  </button>
                </td>
                <td>{event.business}</td>
                <td className="pa-muted">{event.accounting}</td>
                <td>{event.stage}</td>
                <td className="pa-mono">{event.archetype || "—"}</td>
                <td>
                  <span className={`pa-dot ${event.evidence === "verified" ? "ok" : event.evidence === "defined" ? "warn" : "bad"}`} title={event.evidenceWhy} />
                  {event.evidence}
                </td>
              </tr>
            )}
          />
        )}
      </Card>
    </div>
  );
}

/* ── Accounting events ─────────────────────────────────────────────────────── */

export function AccountingEvents({ view, palette, onEvent }: { view: ProductView; palette: Palette; onEvent: (event: ViewEvent) => void }) {
  const [reference, setReference] = useState<string | null>(null);
  const classes = useMemo(() => {
    const map = new Map<string, { verified: number; defined: number; gap: number }>();
    for (const event of view.events) {
      const row = map.get(event.klassLabel) ?? { verified: 0, defined: 0, gap: 0 };
      row[event.evidence] += 1;
      map.set(event.klassLabel, row);
    }
    return [...map.entries()].sort((left, right) => right[1].verified + right[1].defined + right[1].gap - (left[1].verified + left[1].defined + left[1].gap));
  }, [view.events]);

  const option = useOption(
    () =>
      barOption({
        palette,
        unit: "events",
        stack: true,
        categories: classes.map(([name]) => name),
        series: [
          { name: "Verified", values: classes.map(([, row]) => row.verified), colour: palette.ok },
          { name: "Defined", values: classes.map(([, row]) => row.defined), colour: palette.warn },
          { name: "Gap", values: classes.map(([, row]) => row.gap), colour: palette.bad },
        ],
      }),
    [palette, classes],
  );

  return (
    <div className="pa-tab">
      <Card
        title="Accounting events by ledger class"
        hint="each event lands in one class; the stack shows how much of that class is proved"
      >
        <Chart option={option} height={210} ariaLabel="Accounting events by ledger class and evidence" />
      </Card>
      <Card title="The rule behind each event" hint="debit and credit accounts come from the archetype's posting rule">
        <TenRows
          rows={view.events}
          columns={["Accounting event", "Archetype", "Class", "Debit", "Credit", "Treatment and standards"]}
          render={(event) => (
            <tr key={event.evtId}>
              <td>
                <button type="button" className="pa-link" onClick={() => onEvent(event)}>
                  {event.accounting}
                </button>
                <span className="pa-mono pa-block">{event.evtId}</span>
              </td>
              <td className="pa-mono">{event.archetype || "none"}</td>
              <td>
                {event.klass} <span className="pa-muted">{event.klassLabel}</span>
              </td>
              <td className="pa-mono">
                {event.dr || "—"} <span className="pa-muted">{event.drName}</span>
              </td>
              <td className="pa-mono">
                {event.cr || "—"} <span className="pa-muted">{event.crName}</span>
              </td>
              <td className="pa-small">
                {treatmentLinks(event).map((link) => (
                  <button
                    key={link.label}
                    type="button"
                    className="pa-ref"
                    onClick={() => setReference(link.code)}
                    title={`${link.note} · opens the registry's own record`}
                  >
                    {link.kind === "treatment" ? "record" : link.kind === "policy" ? "policy" : link.kind === "usgaap" ? "US GAAP" : "IFRS"}
                  </button>
                ))}
              </td>
            </tr>
          )}
        />
      </Card>
      {view.evidence.gap > 0 && (
        <Note>
          {view.evidence.gap} of {view.evidence.total} events carry no rule or no account pair. They are catalogued and not bookable, and the
          evidence drawer names the missing field for each one.
        </Note>
      )}
      {reference && <StandardsPanel code={reference} onClose={() => setReference(null)} />}
    </div>
  );
}

/* ── Orchestration ─────────────────────────────────────────────────────────── */

export function Orchestration({ view, palette, onStage, onEvent }: { view: ProductView; palette: Palette; onStage: (stage: string | null) => void; onEvent: (event: ViewEvent) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const active = selected ?? null;
  const rows = view.events.filter((event) => !active || event.stageId === active);

  const option = useOption(
    () =>
      barOption({
        palette,
        unit: "events",
        categories: view.stages.map((row) => row.stage),
        series: [
          { name: "This product", values: view.stages.map((row) => row.events), colour: palette.accent },
          { name: "Portfolio", values: view.stages.map((row) => row.globalEvents), colour: palette.neutralLight },
        ],
      }),
    [palette, view.stages],
  );

  return (
    <div className="pa-tab">
      <Card title="Ten stages, left to right" hint="the hand-off between stages is the arrow; the actor is who acts inside the stage">
        <div className="pa-lanes">
          {view.stages.map((stage, index) => {
            const events = view.events.filter((event) => event.stageId === stage.stgId);
            const actors = [...new Set(events.map((event) => ACTOR_LABEL(event.initiator)))];
            return (
              <div className="pa-lane" key={stage.stgId}>
                <button type="button" className={`pa-lane-head${active === stage.stgId ? " on" : ""}`} onClick={() => { setSelected(active === stage.stgId ? null : stage.stgId); onStage(active === stage.stgId ? null : stage.stgId); }}>
                  <span className="pa-lane-id">{stage.stgId}</span>
                  <span className="pa-lane-name">{stage.stage}</span>
                  <span className="pa-lane-count">
                    <b>{num(stage.events)}</b> of {num(stage.globalEvents)}
                  </span>
                </button>
                <div className="pa-lane-actors">
                  {actors.length === 0 ? (
                    <span className="pa-lane-none">no event</span>
                  ) : (
                    actors.map((actor) => (
                      <span key={actor.label} className={`pa-actor ${actor.kind}`} title={`${actor.label} acts in ${stage.stage}`}>
                        {actor.label}
                      </span>
                    ))
                  )}
                </div>
                {index < view.stages.length - 1 && <span className="pa-lane-arrow" aria-hidden="true">→</span>}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="pa-row">
        <Card title="Events per stage" hint="this product against the portfolio, so a thin stage is visible at once">
          <Chart option={option} height={200} ariaLabel="Events per stage" onClick={(params) => {
            const row = params as { name?: string };
            const found = view.stages.find((entry) => entry.stage === row.name)?.stgId ?? null;
            setSelected(found === active ? null : found);
            onStage(found === active ? null : found);
          }} />
        </Card>
        <Card
          title={active ? `Events in ${view.stages.find((row) => row.stgId === active)?.stage}` : "Choose a stage"}
          hint="the events inside the stage, each opening its evidence"
        >
          {rows.length === 0 ? (
            <EmptyLane
              what={active ? "No event in this stage" : "Nothing selected"}
              reason={active ? "This product has no event in that stage. Its events are in the stages marked with a count." : "Click a stage above to see the events inside it."}
              onClear={active ? () => { setSelected(null); onStage(null); } : undefined}
              clearLabel="Clear stage"
            />
          ) : (
            <TenRows
              rows={active ? rows : []}
              columns={["Event", "Business event", "Actor", "Archetype"]}
              render={(event) => (
                <tr key={event.evtId}>
                  <td>
                    <button type="button" className="pa-link" onClick={() => onEvent(event)}>
                      {event.evtId}
                    </button>
                  </td>
                  <td>{event.business}</td>
                  <td>{ACTOR_LABEL(event.initiator).label}</td>
                  <td className="pa-mono">{event.archetype || "—"}</td>
                </tr>
              )}
            />
          )}
        </Card>
      </div>
    </div>
  );
}

/* ── FIM ───────────────────────────────────────────────────────────────────── */

export function Fim({ view, palette }: { view: ProductView; palette: Palette }) {
  const option = useOption(
    () =>
      barOption({
        palette,
        unit: "FIM lines",
        stack: true,
        horizontal: true,
        categories: view.fim.byL1.map((row) => row.l1),
        series: [
          { name: "Resolved by this product", values: view.fim.byL1.map((row) => row.covered), colour: palette.accent },
          { name: "Not resolved here", values: view.fim.byL1.map((row) => row.uncovered), colour: palette.neutralLight },
        ],
      }),
    [palette, view.fim.byL1],
  );

  return (
    <div className="pa-tab">
      <Card
        title="FIM coverage by L1 process"
        hint={`${num(view.fim.counts.inUse)} of ${num(view.fim.counts.total)} FIM lines are resolved by this product's events; the portfolio resolves ${num(view.fim.counts.globalInUse)}`}
      >
        {view.fim.byL1.length === 0 ? (
          <EmptyLane what="No FIM lines" reason="The registry carries no finance information model line in this snapshot." />
        ) : (
          <Chart option={option} height={240} ariaLabel="FIM lines resolved and not resolved, per L1 process" />
        )}
      </Card>
      <Card title="Lines this product resolves" hint="each line is a finance information model node, with the events that reach it">
        {view.fim.lines.length === 0 ? (
          <EmptyLane
            what="No FIM line resolved"
            reason="None of this product's events carries a FIM key, so no line is claimed. The catalogued lines are still counted in the chart above as unresolved."
          />
        ) : (
          <TenRows
            rows={view.fim.lines}
            columns={["FIM line", "L1 process", "Treatment", "Reference", "Events"]}
            render={(line) => (
              <tr key={line.fprId}>
                <td className="pa-mono">{line.fprId}</td>
                <td>{line.l1}</td>
                <td>{line.treatment}</td>
                <td className="pa-mono">{line.reference}</td>
                <td>{num(line.events)}</td>
              </tr>
            )}
          />
        )}
      </Card>
    </div>
  );
}

/* ── Lineage ───────────────────────────────────────────────────────────────── */

/**
 * The chain as the warehouse records it, fetched for the event on screen.
 *
 * Deliberately a separate read from the product payload: lineage is a question about one event at a
 * time, and the answer names the tables, the key columns and which hops have a recorded write. When
 * the read fails the tab says so and shows nothing rather than the older shape.
 */
function LiveLineage({ evtId, onTrace }: { evtId: string; onTrace?: (evtId: string) => void }) {
  const [graph, setGraph] = useState<LineageGraph | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setGraph(null);
    setProblem(null);
    fetch(`/api/gsib/lineage/event/${encodeURIComponent(evtId)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!live) return;
        if (!response.ok || !body || body.error) {
          setProblem(body?.error ?? `The lineage read failed (${response.status}).`);
          return;
        }
        setGraph(body as LineageGraph);
      })
      .catch((failure: Error) => live && setProblem(`The lineage read failed: ${failure.message}`));
    return () => {
      live = false;
    };
  }, [evtId]);

  if (problem) return <p className="pa-warn-text">{problem}</p>;
  if (!graph) return <p className="pa-skeleton">Reading the lineage from the warehouse…</p>;

  return (
    <>
      <div className="pa-lin-row" role="list" aria-label={`Lineage for ${evtId}`}>
        {graph.hops.map((hop, index) => (
          <div className="pa-lin-cell" key={hop.id}>
            <div className={`pa-lin-hop ${hop.layer}${hop.evidenced ? " recorded" : ""}`} role="listitem">
              <span className="pa-lin-layer">{hop.layer}</span>
              <strong className="pa-lin-label">{hop.label}</strong>
              <span className="pa-lin-value">{hop.value}</span>
              {hop.table && (
                <span className="pa-lin-table" title={`${hop.table}.${hop.column ?? ""}`}>
                  {hop.table.replace(/^workspace\./, "")}.{hop.column}
                </span>
              )}
              <span className={`pa-lin-proof ${hop.evidenced ? "recorded" : "declared"}`}>
                {hop.evidenced ? `recorded · ${hop.observed.length} edge${hop.observed.length === 1 ? "" : "s"}` : "declared key"}
              </span>
              <span className="pa-lin-note">{hop.note}</span>
            </div>
            {index < graph.hops.length - 1 && (
              <span className="pa-lin-link" aria-hidden="true">
                <svg viewBox="0 0 34 12" width="34" height="12" preserveAspectRatio="none">
                  <line x1="0" y1="6" x2="26" y2="6" />
                  <path d="M26 1 L34 6 L26 11 Z" />
                </svg>
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="pa-lin-narrative">
        {graph.narrative.map((sentence) => (
          <p key={sentence.slice(0, 40)}>{sentence}</p>
        ))}
      </div>

      {graph.hops.find((hop) => hop.id === "journal")?.value === "no line" && graph.coverage.posted > 0 && (
        <p className="pa-lin-coverage">
          One event, not a broken product: {graph.coverage.posted} of {graph.coverage.prdId}&apos;s{" "}
          {graph.coverage.catalogued} catalogued events carry journal lines.
          {graph.coverage.example && onTrace && (
            <>
              {" "}
              <button type="button" className="pa-link" onClick={() => onTrace(graph.coverage.example as string)}>
                Trace {graph.coverage.example}
              </button>
            </>
          )}
        </p>
      )}

      {graph.observed.length > 0 && (
        <details className="pa-fold">
          <summary>
            The recorded column edges ({graph.observed.length})
            {graph.lastObserved && <span className="pa-fold-note">latest {graph.lastObserved}</span>}
          </summary>
          <ul className="pa-lin-edges">
            {graph.observed.slice(0, 12).map((edge, index) => (
              <li key={`${edge.source}-${edge.sourceColumn}-${edge.target}-${edge.targetColumn}-${index}`}>
                <span>{edge.source.replace(/^workspace\./, "")}.{edge.sourceColumn}</span>
                <b>→</b>
                <span>{edge.target.replace(/^workspace\./, "")}.{edge.targetColumn}</span>
                <em>{edge.rows}</em>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function Lineage({ view, palette, onEvent, selected }: { view: ProductView; palette: Palette; onEvent: (event: ViewEvent) => void; selected: ViewEvent | null }) {
  // Open on an event that posts, so the first thing a controller sees is a chain with a journal in
  // it. The design-only event is still one click away, and it says so on its own line.
  const event = selected ?? view.events.find((row) => row.evidence === "verified") ?? view.events[0] ?? null;
  const steps = event
    ? [
        { key: "source", label: "Source system", value: event.primarySystem, note: "the system of record that captured it" },
        { key: "contract", label: "Landing & contract", value: event.fim.l1 || "unclassified", note: "the process area it is typed into" },
        { key: "engine", label: "Accounting engine", value: event.archetype || "no rule", note: event.accounting },
        { key: "journal", label: "Journal", value: `${event.dr || "—"} / ${event.cr || "—"}`, note: `${event.drName || "no debit account"} · ${event.crName || "no credit account"}` },
        { key: "ledger", label: "Ledger & measurement", value: `${event.klass} ${event.klassLabel}`, note: event.ifrs.ref ? `IFRS ${event.ifrs.ref}` : "no standard reference" },
        { key: "consume", label: "Consumption", value: event.consumers.length > 0 ? `${event.consumers.length} consumers` : "no consumer", note: event.consumers.join(", ") || "no consumer reads this event" },
      ]
    : [];

  const consumerOption = useOption(
    () =>
      barOption({
        palette,
        unit: "events",
        horizontal: true,
        categories: view.consumers.map((row) => row.label),
        series: [{ name: "Events reaching it", values: view.consumers.map((row) => row.events), colour: palette.accent }],
      }),
    [palette, view.consumers],
  );

  if (!event) {
    return <EmptyLane what="No event to trace" reason="This product has no event in the registry, so there is no lineage to draw." />;
  }


  return (
    <div className="pa-tab">
      <Card
        title={`Lineage for ${event.evtId}, from the warehouse`}
        hint="each hop is a table and the key that carries the link; a hop marked recorded has a column edge in system.access, a hop marked declared rests on the registry key alone"
      >
        <LiveLineage
          evtId={event.evtId}
          onTrace={(evtId) => {
            const next = view.events.find((row) => row.evtId === evtId);
            if (next) onEvent(next);
          }}
        />
        <div className="pa-row-actions">
          <button type="button" className="pa-link" onClick={() => onEvent(event)}>
            Open the evidence drawer (all seven tabs)
          </button>
          <select value={event.evtId} onChange={(change) => {
            const next = view.events.find((row) => row.evtId === change.target.value);
            if (next) onEvent(next);
          }} aria-label="Trace another event">
            {view.events.map((row) => (
              <option key={row.evtId} value={row.evtId}>
                {row.evtId} · {row.business} · {row.evidence}
              </option>
            ))}
          </select>
        </div>
      </Card>
      <Card title="Which books read this product" hint="events reaching each of the eight consumers, this product against the portfolio">
        <Chart option={consumerOption} height={200} ariaLabel="Events reaching each consumer" />
      </Card>
    </div>
  );
}

/* ── Process flows: the calendar, and the queue as cards ───────────────────── */

export function ProcessFlows({ view, palette }: { view: ProductView; palette: Palette }) {
  const [edit, setEdit] = useState(false);
  const [state, setState] = useState<string>("");
  const calendar = view.dashboards.calendar;
  const queue = view.dashboards.queue;

  const calendarOption = useOption(
    () =>
      calendar
        ? barOption({
            palette,
            unit: "items",
            stack: true,
            categories: calendar.stages.map((row) => row.stage),
            series: [
              { name: "Reconciliations", values: calendar.stages.map((row) => row.reconciliations), colour: palette.accent },
              { name: "Variances", values: calendar.stages.map((row) => row.variances), colour: palette.info },
            ],
          })
        : {},
    [palette, calendar],
  );

  const byState = queue.byState;
  const filtered = queue.items.filter((item) => !state || item.state === state);

  return (
    <div className="pa-tab">
      <Card
        title="Close calendar"
        hint={calendar ? `${calendar.rule}${calendar.configured ? "" : " Proposed by rule, not yet configured."}` : "no calendar in this snapshot"}
        action={
          <button type="button" className="pa-chip-clear" onClick={() => setEdit(true)} disabled={!calendar}>
            Edit dates
          </button>
        }
      >
        {!calendar ? (
          <EmptyLane what="No close calendar" reason="The reconciliation inventory is not loaded, so the close days cannot be placed." />
        ) : (
          <>
            <Chart option={calendarOption} height={190} ariaLabel="Reconciliations and variances per close day" />
            <div className="pa-timeline" role="list">
              {calendar.stages.map((row) => (
                <div className="pa-timeline-day" key={row.stage} role="listitem">
                  <span className="pa-timeline-id">{row.stage}</span>
                  <span className="pa-timeline-count">
                    <b>{row.reconciliations}</b> recons
                  </span>
                  <span className="pa-timeline-count">
                    <b>{row.variances}</b> variances
                  </span>
                  <span className="pa-timeline-p1">{row.p1} P1</span>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card title="Work queue" hint={`${queue.grain}. ${queue.rule}`}>
        <div className="pa-filters">
          <button type="button" className={state === "" ? "on" : ""} onClick={() => setState("")}>
            All {queue.total}
          </button>
          {byState.map((row) => (
            <button key={row.state} type="button" className={state === row.state ? "on" : ""} onClick={() => setState(row.state)}>
              {row.state} {row.count}
            </button>
          ))}
        </div>
        {filtered.length === 0 ? (
          <EmptyLane
            what="No item in this state"
            reason={`Nothing is in "${state}" right now. ${queue.total} items are routed across the other states.`}
            onClear={() => setState("")}
            clearLabel="Clear state filter"
          />
        ) : (
          <div className="pa-cards">
            {filtered.slice(0, 9).map((item) => (
              <article className={`pa-qcard ${item.state}`} key={item.id}>
                <header>
                  <b>{item.id}</b>
                  <span className="pa-qcard-state">{item.state}</span>
                </header>
                <p className="pa-qcard-object">{item.object}</p>
                <p className="pa-qcard-amount">{money(item.amount)}</p>
                <footer>
                  <span>{item.ageDays}d</span>
                  <span>{item.routedTo}</span>
                  <span className="pa-qcard-why" title={item.reason}>
                    {item.classification}
                  </span>
                </footer>
              </article>
            ))}
          </div>
        )}
        <Note>Approve and resolve happen in Governance, where the trail and the duties are; this tab shows what is waiting and for whom.</Note>
      </Card>

      {edit && calendar && <CalendarModal onClose={() => setEdit(false)} stages={calendar.stages} />}

      <details className="pa-details">
        <summary>The subledger processes behind the close: invoices, fixed assets, allocations, intercompany</summary>
        <SubledgerPanel />
      </details>

      <details className="pa-details">
        <summary>The reconciliation and variance inventory the close days are built from</summary>
        <TaxonomyPanel />
      </details>
    </div>
  );
}

function CalendarModal({ stages, onClose }: { stages: { stage: string; day: string }[]; onClose: () => void }) {
  const [dates, setDates] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [saved, setSaved] = useState("");

  const save = async () => {
    setProblems([]);
    const response = await fetch("/api/close/calendar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: localStorage.getItem("volt.actor") ?? "controller", reason, dates }),
    });
    const body = (await response.json()) as { ok?: boolean; problems?: string[]; error?: string };
    if (response.ok && body.ok) {
      setSaved("Saved. The calendar now carries your name and reason.");
      return;
    }
    setProblems(body.problems ?? [body.error ?? `the server answered ${response.status}`]);
  };

  return (
    <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit the close calendar">
      <div className="pa-modal">
        <header>
          <h3>Close dates</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <p className="pa-note">
          The server enforces the rules: days must run in order, none may fall on a weekend, a row may move at most two stages, and a
          P1 control may not land after BD3.
        </p>
        <div className="pa-modal-dates">
          {stages.map((row) => (
            <label key={row.stage}>
              <span>{row.stage}</span>
              <input
                type="date"
                value={dates[row.stage] ?? ""}
                onChange={(event) => setDates((current) => ({ ...current, [row.stage]: event.target.value }))}
              />
            </label>
          ))}
        </div>
        <label className="pa-modal-reason">
          <span>Why</span>
          <input type="text" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="the reason the calendar moves" />
        </label>
        {problems.length > 0 && (
          <ul className="pa-problems">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
        {saved && <p className="pa-ok-text">{saved}</p>}
        <footer>
          <button type="button" className="pa-chip-clear" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="pa-primary" onClick={() => void save()}>
            Save dates
          </button>
        </footer>
      </div>
    </div>
  );
}

/* ── Drilldown ─────────────────────────────────────────────────────────────── */

export function Drilldown({ view, palette, onEvent }: { view: ProductView; palette: Palette; onEvent: (event: ViewEvent) => void }) {
  const [klass, setKlass] = useState("");
  const [evidence, setEvidence] = useState("");
  const rows = view.events.filter((event) => (!klass || event.klass === klass) && (!evidence || event.evidence === evidence));
  const classes = [...new Set(view.events.map((event) => event.klass))].sort();

  const accountOption = useOption(
    () =>
      treemapOption({
        palette,
        unit: view.accounts.from === "journal lines" ? "journal lines" : "events",
        rows: view.accounts.rows.slice(0, 18).map((row) => ({ name: row.account, value: row.value, detail: row.name })),
      }),
    [palette, view.accounts],
  );

  return (
    <div className="pa-tab">
      <Card title="Accounts this product touches" hint={view.accounts.note}>
        {view.accounts.rows.length === 0 || view.scope.kind === "all" ? (
          <EmptyLane
            what="No account chart for this scope"
            reason={view.accounts.note}
          />
        ) : (
          <Chart option={accountOption} height={210} ariaLabel="Accounts by journal lines" />
        )}
      </Card>
      <Card
        title="Every event behind the figures"
        hint={`${num(rows.length)} of ${num(view.counts.events.product)} events match the filters. Ten rows at a time.`}
        action={
          klass || evidence ? (
            <button type="button" className="pa-chip-clear" onClick={() => { setKlass(""); setEvidence(""); }}>
              Clear filters
            </button>
          ) : null
        }
      >
        <div className="pa-filters">
          <button type="button" className={klass === "" && evidence === "" ? "on" : ""} onClick={() => { setKlass(""); setEvidence(""); }}>
            All
          </button>
          {classes.map((row) => (
            <button key={row} type="button" className={klass === row ? "on" : ""} onClick={() => setKlass(klass === row ? "" : row)}>
              {row}
            </button>
          ))}
          {(["verified", "defined", "gap"] as const).map((row) => (
            <button key={row} type="button" className={evidence === row ? "on" : ""} onClick={() => setEvidence(evidence === row ? "" : row)}>
              {row}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <EmptyLane
            what="No event matches those filters"
            reason="The combination is empty for this product, so nothing is shown rather than a blank table that reads as missing data."
            onClear={() => { setKlass(""); setEvidence(""); }}
            clearLabel="Clear filters"
          />
        ) : (
          <TenRows
            rows={rows}
            columns={["Event", "Accounting event", "Stage", "Class", "Debit", "Credit", "FIM", "Consumers", "Evidence"]}
            render={(event) => (
              <tr key={event.evtId}>
                <td>
                  <button type="button" className="pa-link" onClick={() => onEvent(event)}>
                    {event.evtId}
                  </button>
                </td>
                <td>{event.accounting}</td>
                <td className="pa-small">{event.stage}</td>
                <td>{event.klass}</td>
                <td className="pa-mono">{event.dr || "—"}</td>
                <td className="pa-mono">{event.cr || "—"}</td>
                <td className="pa-mono">{event.fim.fprId || "—"}</td>
                <td className="pa-small">{event.consumers.join(", ") || "none"}</td>
                <td>{event.evidence}</td>
              </tr>
            )}
          />
        )}
      </Card>

      <details className="pa-details">
        <summary>Comparatives and breaks by period, tower and scenario</summary>
        <ActivityPanel />
      </details>

      <details className="pa-details">
        <summary>The posted and sample books, one per product</summary>
        <ProductBooks seedProduct={view.product?.prdId} />
      </details>
    </div>
  );
}

/* ── Dashboards ────────────────────────────────────────────────────────────── */

export function Dashboards({ view, palette }: { view: ProductView; palette: Palette }) {
  const d = view.dashboards;
  /**
   * A chart with no rows in it draws axes, and an axis reads as zero. Where the warehouse holds no
   * break inventory the frame says so instead, because "we have no table for this" and "there are no
   * breaks" are different statements and only one of them is true.
   */
  const breakGap =
    d.breaks.byAge.length === 0 && d.breaks.towers.length === 0
      ? "No break inventory in the warehouse: there is no reconciliation-break table to read, so nothing is drawn rather than a chart that would read as zero."
      : null;

  const sankey = useOption(() => {
    const nodes: { name: string; depth?: number }[] = [];
    const links: { source: string; target: string; value: number }[] = [];
    // A tall frame full of rules is what stacked the names on top of each other, so the eight
    // busiest archetypes keep their own lane and the tail is named as a tail rather than hidden.
    const byArchetype = new Map<string, number>();
    for (const event of view.events) {
      const key = event.archetype || "no rule";
      byArchetype.set(key, (byArchetype.get(key) ?? 0) + 1);
    }
    const ranked = [...byArchetype.entries()].sort((a, b) => b[1] - a[1]);
    const kept = new Set(ranked.slice(0, 8).map(([name]) => name));
    const tail = ranked.length - kept.size;
    const tailName = tail > 0 ? `${tail} smaller rules` : "";
    const archetypeOf = (name: string) => (kept.has(name) ? name : tailName);
    const add = (name: string, depth: number) => {
      if (!nodes.some((node) => node.name === name)) nodes.push({ name, depth });
    };
    const counted = new Map<string, number>();
    const bump = (source: string, target: string) => {
      const key = `${source}→${target}`;
      counted.set(key, (counted.get(key) ?? 0) + 1);
    };
    for (const event of view.events) {
      const archetype = archetypeOf(event.archetype || "no rule");
      const klass = `${event.klass} ${event.klassLabel}`;
      add(archetype, 0);
      add(klass, 1);
      bump(archetype, klass);
      for (const consumer of event.consumers) {
        add(consumer, 2);
        bump(klass, consumer);
      }
    }
    for (const [key, value] of counted) {
      const [source, target] = key.split("→");
      links.push({ source, target, value });
    }
    return sankeyOption({ palette, nodes, links });
  }, [palette, view.events]);

  const fimStack = useOption(
    () =>
      barOption({
        palette,
        unit: "FIM lines",
        stack: true,
        horizontal: true,
        labelMax: 26,
        categories: view.fim.byL1.slice(0, 8).map((row) => row.l1),
        series: [
          { name: "Covered", values: view.fim.byL1.slice(0, 8).map((row) => row.covered), colour: palette.accent },
          { name: "Uncovered", values: view.fim.byL1.slice(0, 8).map((row) => row.uncovered), colour: palette.neutralLight },
        ],
      }),
    [palette, view.fim.byL1],
  );

  const ageBreak = useOption(
    () =>
      barOption({
        palette,
        unit: "breaks",
        stack: true,
        categories: d.breaks.byAge.map((row) => `${row.bucket} days`),
        series: [
          { name: "Open breaks", values: d.breaks.byAge.map((row) => row.count), colour: palette.bad },
        ],
      }),
    [palette, d.breaks.byAge],
  );

  const closeBreak = useOption(
    () =>
      barOption({
        palette,
        unit: "breaks",
        stack: true,
        categories: d.breaks.byCloseDay.map((row) => row.stage),
        series: [{ name: "Open at that close day", values: d.breaks.byCloseDay.map((row) => row.count), colour: palette.warn }],
      }),
    [palette, d.breaks.byCloseDay],
  );

  const towerSeries = useMemo(() => {
    const periods = [...new Set(d.breaks.towers.flatMap((tower) => tower.quarters.map((quarter) => quarter.period)))].sort();
    return {
      periods,
      series: d.breaks.towers.slice(0, 6).map((tower, index) => ({
        name: tower.tower,
        values: periods.map((period) => tower.quarters.find((quarter) => quarter.period === period)?.breakRate ?? 0),
        colour: [palette.accent, palette.accentDeep, palette.info, palette.neutral, palette.neutralLight, palette.warn][index % 6],
      })),
    };
  }, [d.breaks.towers, palette]);

  const towerLine = useOption(
    () => lineOption({ palette, categories: towerSeries.periods, series: towerSeries.series, unit: "bp" }),
    [palette, towerSeries],
  );

  const bubble = useOption(
    () =>
      scatterOption({
        palette,
        xUnit: "compared value ($)",
        yUnit: "break rate (bp)",
        // Ticks carry no pennies: "$100.00bn" four times over runs together on a 250px axis.
        xFormat: (value) => (Math.abs(value) >= 1_000_000_000 ? `$${Math.round(value / 1_000_000_000)}bn` : money(value)),
        points: d.breaks.bubble.map((row) => ({ name: row.tower, x: row.compared, y: row.breakRateBp, size: row.breaks })),
      }),
    [palette, d.breaks.bubble],
  );

  const queueOption = useOption(
    () =>
      barOption({
        palette,
        unit: "items",
        stack: true,
        categories: d.queue.byAge.map((row) => `${row.bucket} days`),
        series: [{ name: "Items", values: d.queue.byAge.map((row) => row.count), colour: palette.info }],
      }),
    [palette, d.queue.byAge],
  );

  return (
    <div className="pa-tab pa-grid">
      <Card title="Archetype → ledger class → consumer" hint={`${num(view.counts.events.product)} events; a link is one event, from the rule that made it to the books that read it`}>
        {view.events.length === 0 ? (
          <EmptyLane what="No path to draw" reason="This product has no event, so there is no path from source to consumer." />
        ) : (
          <Chart option={sankey} height={300} ariaLabel="Sankey of archetype to ledger class to consumer" />
        )}
      </Card>

      <Card title="FIM coverage" hint="covered lines are resolved by this product's events">
        <Chart
          option={fimStack}
          height={260}
          ariaLabel="FIM coverage per L1 process"
          empty={view.fim.counts.inUse === 0 ? "No event of this application resolves to a FIM line yet, so there is no coverage to draw." : null}
        />
      </Card>

      <Card title="Open breaks by ageing" hint={`${d.breaks.grain}: ${num(d.breaks.openCount)} open, ${money(d.breaks.openValue)}`}>
        <Chart option={ageBreak} height={190} ariaLabel="Open breaks by ageing bucket" empty={breakGap} />
      </Card>

      <Card title="Open breaks by close day" hint="the day the reconciliation is placed on, from the inventory's own rule">
        <Chart option={closeBreak} height={190} ariaLabel="Open breaks by close day" empty={breakGap} />
      </Card>

      <Card title="Break rate by tower, last eight quarters" hint="basis points of the value compared; one line per tower">
        <Chart option={towerLine} height={260} ariaLabel="Break rate in basis points by tower over eight quarters" empty={breakGap} />
      </Card>

      <Card title="Compared value against break rate" hint="bubble size is the number of open breaks">
        <Chart option={bubble} height={280} ariaLabel="Compared value against break rate in basis points" empty={breakGap} />
      </Card>

      <Card title="Control gates" hint={d.gates.note}>
        <Progress passed={d.gates.passed} failed={d.gates.failed} label="Control gates passing" />
        <ul className="pa-gate-groups">
          {d.gates.groups.map((group) => (
            <li key={group.group}>
              <span>{group.group}</span>
              <b>
                {group.passed}/{group.gates.length}
              </b>
            </li>
          ))}
        </ul>
      </Card>

    </div>
  );
}

/* ── Heatmap helper used by Governance ─────────────────────────────────────── */

export function riskHeatmap(palette: Palette, rows: { id: string; rating: string; status: string }[]) {
  const columns = ["low", "medium", "high"];
  const lines = ["approved", "not approved"];
  const cells = lines.flatMap((status, rowIndex) =>
    columns.map((rating, columnIndex) => {
      const matched = rows.filter((row) => row.rating === rating && (status === "approved" ? row.status === "approved" : row.status !== "approved"));
      return {
        row: rowIndex,
        column: columnIndex,
        value: matched.length,
        detail: matched.map((row) => row.id).join(", ") || "no agent",
      };
    }),
  );
  return heatmapOption({ palette, columns, rows: lines, cells, unit: "agents" });
}

export { donutOption, Legend, StatusChip, Count };
