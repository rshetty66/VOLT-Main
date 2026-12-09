/**
 * The architecture, built from the application you pick.
 *
 * Five layers left to right, joined by a dashed line that flows in sequence: source, landing,
 * engine, ledger, consumption. The animation is not decoration. It runs in the order the money
 * moves, so a reader sees that a source record becomes a journal before it reaches a consumer, and
 * the line between two boxes means a hand-off rather than a similarity.
 *
 * Every box is drillable. Clicking one opens the layer underneath it: all of its values with their
 * counts, and the events that carry them, each one opening the evidence drawer. Nothing is drawn at
 * zero — a value this product does not carry is absent, and the layer says how many of the
 * portfolio's values it actually holds.
 *
 * Motion is off for anyone who asks their machine to reduce it, and can be paused or replayed.
 */
import { useEffect, useMemo, useState } from "react";
import { num } from "./types";
import type { LayerBand, LayerChip, ProductView } from "./types";

const prefersReduced = () =>
  typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;

/**
 * Record to Report is the spine: the accounting engine is step 1, because that is where a source
 * record becomes an accounting event. The ledger and the consumers follow it. Source systems and
 * landing are the inputs that feed the engine — upstream of it, so they are tagged input rather
 * than given a number in the spine, but they sit on the same row, because a reader who cannot see
 * where the record came from cannot trust what was posted.
 */
const ORDER = ["source", "contract", "engine", "ledger", "consume"] as const;
const SPINE = new Set(["engine", "ledger", "consume"]);

const distinctOf = (band: LayerBand): number => {
  const seen = new Set<string>();
  for (const chip of band.chips) for (const evtId of chip.evtIds) seen.add(evtId);
  return seen.size;
};

export function Architecture({
  view,
  onEvent,
  selectedChip,
  onChip,
  onClearChip,
}: {
  view: ProductView;
  onEvent: (evtId: string) => void;
  selectedChip: { band: string; key: string } | null;
  onChip: (chip: { band: string; chip: LayerChip } | null) => void;
  onClearChip: () => void;
}) {
  const [openLayer, setOpenLayer] = useState<string | null>(null);
  const [animate, setAnimate] = useState(() => !prefersReduced());
  const [run, setRun] = useState(0);

  const highlighted = useMemo(() => {
    if (!selectedChip) return null;
    const band = view.layers.find((row) => row.bandId === selectedChip.band);
    const chip = band?.chips.find((row) => row.key === selectedChip.key);
    return chip ? new Set(chip.evtIds) : null;
  }, [selectedChip, view.layers]);

  // The animation is a reading of the data order, so it restarts when the application changes.
  useEffect(() => {
    setOpenLayer(null);
    setRun((value) => value + 1);
  }, [view.product?.prdId, view.scope.kind]);

  const layer = view.layers.find((row) => row.bandId === openLayer) ?? null;
  const eventsInLayer = layer
    ? view.events.filter((event) => layer.chips.some((chip) => chip.evtIds.includes(event.evtId)))
    : [];
  const eventsForChip = layer && selectedChip?.band === layer.bandId
    ? layer.chips.find((chip) => chip.key === selectedChip.key)?.evtIds ?? []
    : [];

  return (
    <div className={`pa-arch${animate ? " animating" : ""}`}>
      <header className="pa-arch-head">
        <div>
          <h4>
            {view.product ? `${view.product.prdId} ${view.product.group}` : "Portfolio"} · Record to Report, built from its events
          </h4>
          <p>
            Five layers on one row, read left to right. The accounting engine is step 1: it is where a source record becomes an accounting event.
            The ledger and the consumers follow it; source systems and landing are the inputs that feed it. Every plate opens, every value
            narrows the row to the events that carry it. {num(view.counts.events.product)} of {num(view.counts.events.global)} events.
          </p>
        </div>
        <div className="pa-arch-controls">
          {selectedChip && (
            <button type="button" className="pa-chip-clear" onClick={onClearChip}>
              Clear path
            </button>
          )}
          <button type="button" className="pa-chip-clear" onClick={() => setAnimate(!animate)} aria-pressed={animate}>
            {animate ? "Pause flow" : "Run flow"}
          </button>
          <button type="button" className="pa-chip-clear" onClick={() => setRun((value) => value + 1)}>
            Replay
          </button>
        </div>
      </header>

      <div className="pa-arch-row" role="list" aria-label="Record to report, five layers">
        {ORDER.map((id, index) => {
          const band = view.layers.find((row) => row.bandId === id);
          if (!band) return null;
          const productChips = band.chips.filter((chip) => chip.events > 0);
          const shown = productChips.slice(0, 14);
          const distinct = distinctOf(band);
          const isOpen = openLayer === band.bandId;
          const isSpine = SPINE.has(band.bandId);
          const onPath = highlighted ? band.chips.some((chip) => chip.evtIds.some((evtId) => highlighted.has(evtId))) : false;
          const next = index < ORDER.length - 1 ? view.layers.find((row) => row.bandId === ORDER[index + 1]) : null;
          return (
            <div className="pa-arch-cell" key={`${band.bandId}-${run}-${index}`}>
              <div
                className={`pa-arch-node${isSpine ? " spine" : " input"}${isOpen ? " open" : ""}${onPath ? " on-path" : ""}`}
                role="listitem"
                style={animate ? { animationDelay: `${index * 170}ms` } : undefined}
              >
                <button type="button" className="pa-arch-hit" onClick={() => setOpenLayer(isOpen ? null : band.bandId)} aria-expanded={isOpen}>
                  <span className="pa-arch-tag">
                    <span className={`pa-arch-kind${isSpine ? " spine" : ""}`}>{String(index + 1).padStart(2, "0")}</span>
                    <strong className="pa-arch-name">{band.name}</strong>
                    {!isSpine && <em className="pa-arch-input-tag">input</em>}
                  </span>
                  <span className="pa-arch-what">{band.note}</span>
                </button>
                <div className="pa-arch-chips">
                  {shown.map((chip) => (
                    <button
                      type="button"
                      key={chip.key}
                      className={`pa-arch-chip${
                        selectedChip?.band === band.bandId && selectedChip.key === chip.key ? " selected" : ""
                      }${highlighted && chip.evtIds.some((evtId) => highlighted.has(evtId)) ? " on-path" : ""}`}
                      title={chip.detail}
                      onClick={() =>
                        onChip(selectedChip?.band === band.bandId && selectedChip.key === chip.key ? null : { band: band.bandId, chip })
                      }
                    >
                      <span className="pa-arch-chip-label">{chip.label}</span>
                      <b>{chip.events}</b>
                    </button>
                  ))}
                  {productChips.length > shown.length && (
                    <button type="button" className="pa-arch-more" onClick={() => setOpenLayer(band.bandId)}>
                      +{productChips.length - shown.length} more
                    </button>
                  )}
                  {productChips.length === 0 && (
                    <span className="pa-arch-none">no value in this layer for this application</span>
                  )}
                </div>
                <button type="button" className="pa-arch-foot" onClick={() => setOpenLayer(isOpen ? null : band.bandId)}>
                  <span>
                    <b>{num(distinct)}</b> events
                  </span>
                  <span>
                    {productChips.length} of {band.chips.length} values
                  </span>
                </button>
              </div>
              {next ? (
                <span className={`pa-arch-link${onPath ? " on-path" : ""}`} aria-hidden="true">
                  <svg viewBox="0 0 40 12" width="40" height="12" preserveAspectRatio="none">
                    <line x1="0" y1="6" x2="31" y2="6" />
                    <path d="M31 1 L40 6 L31 11 Z" />
                  </svg>
                  <em>{num(distinctOf(view.layers.find((row) => row.bandId === ORDER[index + 1]) ?? band))}</em>
                  {animate && <span className="pa-arch-dash" style={{ animationDelay: `${index * 170}ms` }} />}
                </span>
              ) : (
                <span className="pa-arch-link blank" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      {layer && (
        <section className="pa-arch-panel" aria-label={`${layer.name} in detail`}>
          <header>
            <h5>
              {layer.name} <span>{layer.note}</span>
            </h5>
            <button type="button" className="pa-chip-clear" onClick={() => setOpenLayer(null)}>
              Close
            </button>
          </header>
          {layer.chips.length === 0 ? (
            <p className="pa-note">
              This application carries no value in this layer, so nothing is drawn here rather than a blank row. The portfolio layer holds{" "}
              {num(view.layers.find((row) => row.bandId === layer.bandId)?.chips.length ?? 0)} values.
            </p>
          ) : (
            <ul className="pa-arch-values">
              {layer.chips.map((chip) => (
                <li key={chip.key}>
                  <button
                    type="button"
                    className={`pa-arch-value${selectedChip?.band === layer.bandId && selectedChip.key === chip.key ? " selected" : ""}`}
                    onClick={() => onChip(selectedChip?.band === layer.bandId && selectedChip.key === chip.key ? null : { band: layer.bandId, chip })}
                    title={chip.detail}
                  >
                    <span className="pa-arch-value-label">{chip.label}</span>
                    <span className="pa-arch-value-count">
                      {num(chip.events)} of {num(chip.globalEvents)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {eventsInLayer.length === 0 ? (
            <p className="pa-note">No event of this application sits in this layer.</p>
          ) : (
            <div className="pa-arch-events">
              {eventsInLayer
                .filter((event) => eventsForChip.length === 0 || eventsForChip.includes(event.evtId))
                .slice(0, 8)
                .map((event) => (
                  <button type="button" key={event.evtId} className="pa-arch-ev" onClick={() => onEvent(event.evtId)}>
                    <span className={`pa-dot ${event.evidence === "verified" ? "ok" : event.evidence === "defined" ? "warn" : "bad"}`} />
                    <b>{event.evtId}</b>
                    <span>{event.business}</span>
                    <em>{event.archetype || "no rule"}</em>
                  </button>
                ))}
              {eventsInLayer.length > 8 && <span className="pa-arch-more">+{eventsInLayer.length - 8} more events</span>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export type { LayerBand };
