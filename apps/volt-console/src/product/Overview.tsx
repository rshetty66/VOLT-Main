/**
 * Overview: one screen, five layers across it.
 *
 * The board is a row of five columns — the two inputs, then the three steps of record-to-report —
 * because the diagram *is* the point: a source record becomes a journal, then a balance, then a
 * report. Stacking that vertically turned the screen into a scroll, and a reader who has to scroll
 * to see where a record goes never sees it. So the row takes the height of the screen, each column
 * scrolls inside itself, and detail opens over the board rather than pushing it down.
 *
 * Everything else on this screen is behind a click: the six figures are one compact strip, the
 * commentary and the standards this application cites are a fold, and a standards reference opens
 * the registry's own record instead of sending the reader to a setter's website.
 */
import { useMemo, useState } from "react";
import { Architecture } from "./Architecture";
import { StandardsPanel } from "./Standards";
import { businessNarrative, standardsInUse } from "./narrative";
import { Kpi } from "./ui";
import type { Palette } from "./chart";
import { num, type LayerChip, type ProductView } from "./types";

export function Overview({
  view,
  onEvent,
  onChip,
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
  const [reference, setReference] = useState<string | null>(null);

  const highlighted = useMemo(() => {
    if (!selectedChip) return null;
    const band = view.layers.find((row) => row.bandId === selectedChip.band);
    const chip = band?.chips.find((row) => row.key === selectedChip.key);
    return chip ? new Set(chip.evtIds) : null;
  }, [selectedChip, view.layers]);

  const standards = standardsInUse(view).slice(0, 5);
  /** Where the warehouse answered, the figure says so; otherwise it says snapshot rather than nothing. */
  const source = (figure: string): "live" | "snapshot" => view.provenance.live?.byFigure[figure] ?? "snapshot";

  return (
    <div className="pa-overview">
      <Architecture
        view={view}
        onEvent={onEvent}
        selectedChip={selectedChip}
        onChip={onChip}
        onClearChip={onClearChip}
      />

      <div className="pa-strip">
        <Kpi label="Events" value={num(view.counts.events.product)} hint={`of ${num(view.counts.events.global)}`} from={source("events")} />
        <Kpi label="Bookable" value={num(view.counts.bookable.product)} hint={`of ${num(view.counts.bookable.global)}`} from={source("bookable")} />
        <Kpi label="Verified" value={num(view.evidence.verified)} hint={`${num(view.evidence.gap)} gap`} from={source("evidence")} />
        <Kpi label="FIM lines" value={num(view.fim.counts.inUse)} hint={`of ${num(view.fim.counts.total)}`} from={source("fimLines")} />
        <Kpi label="Journals" value={num(view.book?.journals ?? view.counts.journals.product)} hint={view.book?.origin === "sample" ? "sample book" : "posted"} from={source("journals")} />
        <Kpi label="Gates" value={`${view.dashboards.gates.passed}/${view.dashboards.gates.total}`} hint="passing" from={source("gates")} />
        <div className="pa-strip-refs">
          <span className="pa-strip-label">Standards cited</span>
          {standards.map((standard) => (
            <button
              key={standard.code}
              type="button"
              className="pa-ref-btn"
              title={`${num(standard.events)} events cite this standard · opens the registry's own record`}
              onClick={() => setReference(standard.code)}
            >
              {standard.code}
              <b>{num(standard.events)}</b>
            </button>
          ))}
          <button type="button" className="pa-ref-btn policy" onClick={() => setReference("policy")} title="the divergence register is the policy basis">
            Policy basis
          </button>
        </div>
      </div>

      <details className="pa-fold">
        <summary>
          In words, and what this screen cannot answer
          {highlighted && <span className="pa-fold-note">{highlighted.size} events carry the selected value</span>}
        </summary>
        <div className="pa-narrative">
          {businessNarrative(view).map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}
        </div>
      </details>

      {reference && <StandardsPanel code={reference} onClose={() => setReference(null)} />}
    </div>
  );
}
