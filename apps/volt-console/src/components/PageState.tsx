import type { FriendlyError } from "../netGuard";

/**
 * Loading, error and empty states shared by the board-ready pages (spec 2026-12-11: skeleton while loading,
 * plain-language error with Retry, empty state that says why and what to do next). No raw paths or codes.
 */
export function Skeleton({ blocks = [1, 4, 3], label = "Loading" }: { blocks?: number[]; label?: string }) {
  return (
    <div className="bd bd-skel" role="status" aria-label={label}>
      <i className="bd-sk bd-sk-head" />
      {blocks.map((n, r) => (
        <div key={r} className="bd-sk-row">
          {Array.from({ length: n }, (_, i) => <i key={i} className="bd-sk" />)}
        </div>
      ))}
      <span className="bd-sr">{label}…</span>
    </div>
  );
}

export function ErrorState({ error, onRetry, who }: { error: FriendlyError; onRetry?: () => void; who?: string }) {
  return (
    <div className="bd bd-state" role="alert">
      <h1 className="bd-headline">{error.title}</h1>
      {error.kind === "auth" && who && <p className="bd-sub">{who}</p>}
      {error.kind === "down" && <p className="bd-sub">The data warehouse did not answer. Nothing on this page has changed.</p>}
      {onRetry && error.kind !== "auth" && <button className="bd-btn" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function EmptyState({ title, next }: { title: string; next: string }) {
  return (
    <div className="bd-empty">
      <b>{title}</b>
      <p>{next}</p>
    </div>
  );
}
