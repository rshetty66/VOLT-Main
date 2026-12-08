/**
 * Overview: the whole product on one row, and what it posts.
 *
 * The five layers sit side by side with arrows between them, because the point of the diagram is that
 * a source record becomes a journal through four steps, and stacking them vertically loses the "then".
 * Clicking a chip highlights every chip on the path that carries the same events, so "this source
 * reaches these three rules and that consumer" is a click rather than an explanation.
 *
 * Nothing here is computed in the browser: the numbers arrive paired as "this product of the
 * portfolio", and a chip whose product count is zero is simply absent rather than drawn at zero.
 */
import { useMemo } from "react";
import { Architecture } from "./Architecture";
import { businessNarrative, standardsInUse, treatmentLinks } from "./narrative";
import { Chart, donutOption, useOption, type Palette } from "./chart";
import { Card, Count, EmptyLane, Kpi, Note, StatusChip } from "./ui";
import { num, ofGlobal, type LayerChip, type ProductView } from "./types";

export function Overview({
  view,
  palette,
  onChip,
  onEvent,
  selectedChip,
  onClearChip,
}: {
  view: ProductView;
  palette: Palette;
  onChip: (chip: { band: string; chip: LayerChip } | null) => void;
  onEvent: (evtId: string) => void;
  selectedChip: { band: string; key: string } | null;
  onClearChip: () => void;
}) {
  const highlighted = useMemo(() => {
    if (!selectedChip) return null;
    const band = view.layers.find((row) => row.bandId === selectedChip.band);
    const chip = band?.chips.find((row) => row.key === selectedChip.key);
    return chip ? new Set(chip.evtIds) : null;
  }, [selectedChip, view.layers]);

  const donut = useOption(
    () =>
      donutOption({
        palette,
        unit: "events",
        rows: [
          { name: "Verified", value: view.evidence.verified, colour: palette.ok },
          { name: "Defined", value: view.evidence.defined, colour: palette.warn },
          { name: "Gap", value: view.evidence.gap, colour: palette.bad },
        ].filter((row) => row.value > 0),
      }),
    [palette, view.evidence],
  );

  const perStage = useOption(
    () =>
      donutOption({
        palette,
        unit: "events",
        rows: view.stages
          .filter((stage) => stage.events > 0)
          .slice(0, 6)
          .map((stage, index) => ({ name: stage.stage, value: stage.events, colour: [palette.accent, palette.accentDeep, palette.info, palette.neutral, palette.neutralLight, palette.warn][index % 6] })),
      }),
    [palette, view.stages],
  );

  if (view.layers.every((band) => band.chips.length === 0)) {
    return (
      <EmptyLane
        what="This product has no events in the registry"
        reason="The registry carries the product row but no event for it, so there is no source, rule or journal to show. Nothing is drawn rather than showing an empty diagram."
      />
    );
  }

  return (
    <div className="pa-overview">
      <Card
        title="The architecture, built from the application"
        hint="Five layers left to right. The line runs in the order a source record becomes a journal; every box opens."
      >
        <Architecture view={view} onEvent={onEvent} selectedChip={selectedChip} onChip={onChip} onClearChip={onClearChip} />
        {selectedChip && (
          <Note>
            {highlighted ? `${highlighted.size} event(s) carry that value.` : "That value carries no event of this application."} The outlined
            layers are on the same path; open a layer to reach the events behind it.
          </Note>
        )}
      </Card>

      <div className="pa-kpis">
        <Kpi label="Events" pair={view.counts.events} hint="catalogued events for this product, against the portfolio" />
        <Kpi label="Bookable" pair={view.counts.bookable} hint="events with a posting rule and both accounts" />
        <Kpi label="Stages used" pair={view.counts.stages} hint="lifecycle stages this product has events in" />
        <Kpi label="FIM lines" pair={view.counts.fimLines} hint="finance information model lines its events resolve to" />
        <Kpi label="Journals" pair={view.counts.journals} hint={view.book?.origin === "sample" ? "sample book, not posted" : "posted to the warehouse book"} />
        <Kpi label="Control gates" value={`${view.dashboards.gates.passed} of ${view.dashboards.gates.total}`} hint={view.dashboards.gates.note} />
      </div>

      <Card title="What this application does, in words" hint="written from the fields on this screen: no figure here appears that the tabs below do not carry">
        <div className="pa-narrative">
          {businessNarrative(view).map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}
        </div>
        <ul className="pa-links">
          {standardsInUse(view).slice(0, 6).map((standard) => (
            <li key={standard.code}>
              <a href={standard.href} target="_blank" rel="noreferrer" title={`${standard.events} events cite this standard`}>
                {standard.code}
              </a>
              <span>{num(standard.events)}</span>
            </li>
          ))}
          {view.events[0] && (
            <li>
              <a href={treatmentLinks(view.events[0])[0].href} target="_blank" rel="noreferrer">
                Treatment record
              </a>
              <span>JSON</span>
            </li>
          )}
        </ul>
        <Note>
          The standards links go to the IFRS Foundation and the FASB codification; the reference text is the registry's, not a paraphrase.
          The treatment record is this repository's own card for the event. There is no policy document in this build, so a policy claim
          would rest on the divergence record alone.
        </Note>
      </Card>

      <div className="pa-row">
        <Card title="Evidence behind these events" hint="verified: posted with a rule and both accounts · defined: the rule exists and nothing posted · gap: no rule or no account">
          {view.evidence.total === 0 ? (
            <EmptyLane what="No events to evidence" reason="There is no event for this product, so nothing can be verified, defined or missing." />
          ) : (
            <Chart option={donut} height={150} ariaLabel={`Evidence: ${view.evidence.verified} verified, ${view.evidence.defined} defined, ${view.evidence.gap} gap`} />
          )}
        </Card>
        <Card title={`Where the ${num(view.counts.events.product)} events sit`} hint="the first six lifecycle stages with events; the rest are in Orchestration">
          <Chart option={perStage} height={150} ariaLabel="Events by lifecycle stage" />
        </Card>
        <Card title="This product, in one line" hint="status, bookable events and the book it reads">
          <dl className="pa-facts">
            <div>
              <dt>Status</dt>
              <dd>
                {view.status ? <StatusChip status={view.status.value} why={view.status.why} /> : <span className="pa-muted">portfolio</span>}
                {view.status && <span className="pa-fact-why">{view.status.why}</span>}
              </dd>
            </div>
            <div>
              <dt>Events</dt>
              <dd>
                <Count pair={view.counts.events} /> {view.status?.bookableNote && <span className="pa-warn-text">{view.status.bookableNote}</span>}
              </dd>
            </div>
            <div>
              <dt>Book</dt>
              <dd>
                {view.book
                  ? `${view.book.origin === "sample" ? "sample" : view.book.origin} · ${num(view.book.journals)} journals${view.book.balanced === true ? " · balanced" : ""}`
                  : "no book in this snapshot"}
              </dd>
            </div>
            <div>
              <dt>FIM</dt>
              <dd>
                <Count pair={{ product: view.fim.counts.inUse, global: view.fim.counts.total }} /> lines resolve
              </dd>
            </div>
          </dl>
          {view.events.length > 0 && (
            <button type="button" className="pa-link" onClick={() => onEvent(view.events[0].evtId)}>
              Open the evidence for {view.events[0].evtId}
            </button>
          )}
        </Card>
      </div>

      <p className="pa-foot">
        {view.scope.role} · events counted from the registry, gates and the book from the finance snapshot of{" "}
        {view.provenance.snapshot} · {ofGlobal(view.counts.events)} events
      </p>
    </div>
  );
}
