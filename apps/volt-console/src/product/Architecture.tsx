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
import { useEffect, useMemo, useRef, useState } from "react";
import { num } from "./types";
import type { LayerBand, LayerChip, ProductView } from "./types";

const prefersReduced = () =>
  typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;

/**
 * Record to Report is the spine: the accounting engine is step 1, because that is where a source
 * record becomes an accounting event. The ledger and the consumers follow it. Source systems and
 * landing sit above the spine as the inputs that feed the engine — upstream, not steps, which is
 * why they are drawn smaller and to the side rather than given a number they do not have.
 */
const R2R = ["engine", "ledger", "consume"] as const;
const INPUTS = ["source", "contract"] as const;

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
  const trackRef = useRef<HTMLDivElement | null>(null);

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
            The accounting engine is step 1: it is where a source record becomes an accounting event. The ledger and the consumers follow it;
            source systems and landing are the inputs above. {num(view.counts.events.product)} of {num(view.counts.events.global)} events.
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

      <div className="pa-arch-inputs">
        <span className="pa-arch-inputs-label">Inputs</span>
        {INPUTS.map((id) => {
          const band = view.layers.find((row) => row.bandId === id);
          if (!band) return null;
          const distinct = new Set<string>();
          for (const chip of band.chips) for (const evtId of chip.evtIds) distinct.add(evtId);
          const isOpen = openLayer === band.bandId;
          return (
            <button
              key={band.bandId}
              type="button"
              className={`pa-arch-input${isOpen ? " open" : ""}`}
              onClick={() => setOpenLayer(isOpen ? null : band.bandId)}
              title={`${band.name}: ${band.chips.length} values, ${distinct.size} distinct events`}
            >
              <span className="pa-arch-input-name">{band.name}</span>
              <b>{num(distinct.size)}</b>
            </button>
          );
        })}
        <span className="pa-arch-inputs-arrow" aria-hidden="true">
          feeds ↓
        </span>
      </div>

      <div className="pa-arch-track" ref={trackRef} role="list" aria-label="Record to report">
        {R2R.map((id, index) => {
          const band = view.layers.find((row) => row.bandId === id);
          if (!band) return null;
          const productChips = band.chips.filter((chip) => chip.events > 0);
          const shown = productChips.slice(0, 2);
          const distinct = new Set<string>();
          for (const chip of band.chips) for (const evtId of chip.evtIds) distinct.add(evtId);
          const isOpen = openLayer === band.bandId;
          const onPath = highlighted ? band.chips.some((chip) => chip.evtIds.some((evtId) => highlighted.has(evtId))) : false;
          return (
            <div className="pa-arch-cell" key={`${band.bandId}-${run}-${index}`}>
              <button
                type="button"
                role="listitem"
                className={`pa-arch-node${isOpen ? " open" : ""}${onPath ? " on-path" : ""}`}
                style={animate ? { animationDelay: `${index * 190}ms` } : undefined}
                onClick={() => setOpenLayer(isOpen ? null : band.bandId)}
                aria-expanded={isOpen}
                title={`${band.name}: ${band.chips.length} values, ${distinct.size} distinct events`}
              >
                <span className="pa-arch-index">R2R {String(index + 1).padStart(2, "0")}</span>
                <span className="pa-arch-name">{band.name}</span>
                <span className="pa-arch-count">
                  <b>{num(distinct.size)}</b> events · {band.chips.length === 0 ? "no value" : `${productChips.length} of ${band.chips.length} values`}
                </span>
                {shown.length > 0 && (
                  <span className="pa-arch-chips">
                    {shown.map((chip) => (
                      <span
                        key={chip.key}
                        className={`pa-arch-chip${
                          selectedChip?.band === band.bandId && selectedChip.key === chip.key ? " selected" : ""
                        }${highlighted && chip.evtIds.some((evtId) => highlighted.has(evtId)) ? " on-path" : ""}`}
                      >
                        {chip.label}
                        <b>{chip.events}</b>
                      </span>
                    ))}
                    {productChips.length > shown.length && <span className="pa-arch-more">+{productChips.length - shown.length}</span>}
                  </span>
                )}
                <span className="pa-arch-drill" aria-hidden="true">
                  {isOpen ? "close layer" : "open layer"}
                </span>
              </button>
              {index < R2R.length - 1 && (
                <span className={`pa-arch-link${onPath ? " on-path" : ""}`} aria-hidden="true">
                  <svg viewBox="0 0 44 12" width="44" height="12" preserveAspectRatio="none">
                    <line x1="0" y1="6" x2="34" y2="6" />
                    <path d="M34 1 L44 6 L34 11 Z" />
                  </svg>
                  {animate && <span className="pa-arch-dash" style={{ animationDelay: `${index * 190}ms` }} />}
                </span>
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
