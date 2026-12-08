/**
 * The screen's vocabulary: one card, one count format, one status chip, one empty-lane rule.
 *
 * "36 of 394" is a component rather than a convention, because the number that ships is the number
 * a reader compares, and a tab that pairs them by hand is a tab that can pair them wrongly. An empty
 * lane is a component too: it must carry a sentence saying why it is empty and, when a filter caused
 * it, the button that clears that filter.
 */
import { useState, type ReactNode } from "react";
import { STATUS_TONE, money, num, sharePct, type Pair, type ProductStatus } from "./types";

export function Count({ pair, unit, compact }: { pair: Pair | undefined; unit?: string; compact?: boolean }) {
  if (!pair) return <span className="pa-count">—</span>;
  const pct = sharePct(pair);
  return (
    <span className={`pa-count${compact ? " compact" : ""}`} title={`${num(pair.product)} of ${num(pair.global)}${unit ? ` ${unit}` : ""}`}>
      <b>{num(pair.product)}</b>
      <span className="pa-count-of"> of {num(pair.global)}</span>
      {pct !== null && !compact && <span className="pa-count-pct">{pct}%</span>}
    </span>
  );
}

export function StatusChip({ status, why }: { status: ProductStatus; why?: string }) {
  const tone = STATUS_TONE[status];
  const meaning =
    status === "Posted"
      ? "the warehouse holds instruments for this product and its journals are in the posted book"
      : status === "Sample"
        ? "nothing has posted, so the book shown is a sample built from this product's own registry events"
        : "the registry designs the product and its events, and nothing has been booked against it yet";
  return (
    <span className={`pa-status ${tone}`} title={why ? `${meaning}. ${why}` : meaning}>
      {status}
      <span className="pa-sr">: {meaning}</span>
    </span>
  );
}

export function Card({
  title,
  hint,
  action,
  children,
  tall,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
  tall?: boolean;
}) {
  return (
    <section className={`pa-card${tall ? " tall" : ""}`}>
      <header className="pa-card-head">
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
        {action && <div className="pa-card-action">{action}</div>}
      </header>
      <div className="pa-card-body">{children}</div>
    </section>
  );
}

export function Kpi({
  label,
  value,
  pair,
  hint,
  from,
}: {
  label: string;
  value?: string;
  pair?: Pair;
  hint?: string;
  /** "live" reads the warehouse, "snapshot" reads the committed registry. Never left implicit. */
  from?: "live" | "snapshot";
}) {
  return (
    <div className="pa-kpi" title={hint}>
      <span className="pa-kpi-label">
        {label}
        {from && (
          <em className={`pa-from ${from}`} title={from === "live" ? "read from the Databricks warehouse" : "from the committed snapshot"}>
            {from === "live" ? "live" : "snap"}
          </em>
        )}
      </span>
      <span className="pa-kpi-value">{pair ? <Count pair={pair} compact /> : value}</span>
      {hint && <span className="pa-kpi-hint">{hint}</span>}
    </div>
  );
}

export function EmptyLane({
  what,
  reason,
  onClear,
  clearLabel = "Clear filter",
}: {
  what: string;
  reason: string;
  onClear?: () => void;
  clearLabel?: string;
}) {
  return (
    <div className="pa-empty">
      <strong>{what}</strong>
      <p>{reason}</p>
      {onClear && (
        <button type="button" onClick={onClear}>
          {clearLabel}
        </button>
      )}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="pa-note">{children}</p>;
}

export function MissingList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <details className="pa-missing">
      <summary>
        What this data cannot answer <span>{items.length}</span>
      </summary>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );
}

export function Legend({ rows }: { rows: { label: string; tone: "ok" | "warn" | "muted" | "info" | "bad"; detail?: string }[] }) {
  return (
    <ul className="pa-legend">
      {rows.map((row) => (
        <li key={row.label} title={row.detail}>
          <span className={`pa-dot ${row.tone}`} />
          {row.label}
          {row.detail && <em>{row.detail}</em>}
        </li>
      ))}
    </ul>
  );
}

export function Crumb({ trail, onJump }: { trail: { label: string; tab?: string }[]; onJump?: (index: number) => void }) {
  return (
    <nav className="pa-crumb" aria-label="Where you are">
      {trail.map((step, index) => (
        <span key={`${step.label}-${index}`}>
          {index > 0 && <span className="pa-crumb-sep">›</span>}
          {onJump && index < trail.length - 1 ? (
            <button type="button" onClick={() => onJump(index)}>
              {step.label}
            </button>
          ) : (
            <b>{step.label}</b>
          )}
        </span>
      ))}
    </nav>
  );
}

export const amount = money;

/** A table that only ever shows ten rows until a person asks for more. */
export function TenRows<T>({
  rows,
  columns,
  render,
  moreLabel,
}: {
  rows: T[];
  columns: string[];
  render: (row: T) => ReactNode;
  moreLabel?: string;
}) {
  const [shown, setShown] = useState(10);
  if (rows.length === 0) return null;
  return (
    <div className="pa-table-wrap">
      <table className="pa-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows.slice(0, shown).map((row) => render(row))}</tbody>
      </table>
      {rows.length > shown && (
        <button type="button" className="pa-more" onClick={() => setShown(shown + 10)}>
          {moreLabel ?? "Show more"} ({rows.length - shown} left)
        </button>
      )}
    </div>
  );
}
