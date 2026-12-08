/**
 * The standards and policy basis, opened inside the screen.
 *
 * A reference on this screen is answered by this repository, not by a link out to the IFRS
 * Foundation, the FASB codification or a regulator's page. Those pages describe a framework in
 * general; they cannot say which FIM lines here cite the standard, which archetypes diverge, or how
 * the difference is rated. So the click reads `/api/gsib/standards/:code`, which is built from the
 * FIM's reference column and the IFRS-vs-US-GAAP difference register, and draws it.
 *
 * Two lookups are handled:
 *
 *   record:EVT-0101   the event's own card — archetype, posting rule, Dr/Cr, the difference
 *   any other code     the standards record — FIM lines citing it, the divergences, the severity mix
 *
 * Nothing is invented: a code the registry does not cite comes back as a plain statement that the
 * registry holds no line for it, with the files that were read named underneath.
 */
import { useEffect, useState } from "react";
import { num } from "./types";

interface StandardsRecord {
  code: string;
  lines: { fprId: string; l3Id: string; taxonomy: string[]; reference: string; treatment: string }[];
  differences: { arcId: string; accountingEvent: string; difference: string; severity: string; ifrsEntry: string; usGaapEntry: string }[];
  severity: Record<string, number>;
  summary: string;
  sources: { file: string; rows: number; role: string }[];
}

interface EventCard {
  event?: { evtId: string; accountingEvent: string; stgId: string; prdId: string };
  archetype?: { arcId: string; accountingEvent: string; klass: string };
  postingRule?: { debitAccount: string; debitAccountName: string; creditAccount: string; creditAccountName: string; ifrsTreatment: string; usGaapTreatment: string };
  diff?: { difference: string; severity: string; ifrsEntry: string; usGaapEntry: string };
}

type Payload = { kind: "standard"; record: StandardsRecord } | { kind: "record"; card: EventCard };

export function StandardsPanel({ code, onClose }: { code: string; onClose: () => void }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPayload(null);
    setError(null);
    const isRecord = code.startsWith("record:");
    const url = isRecord
      ? `/api/gsib/events/${encodeURIComponent(code.slice("record:".length))}/card`
      : `/api/gsib/standards/${encodeURIComponent(code)}`;
    fetch(url)
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!live) return;
        if (!response.ok || !body) {
          setError(
            response.status === 404
              ? `The registry holds no line or divergence for ${isRecord ? code.slice(7) : code}. Nothing is shown rather than a placeholder.`
              : `The registry could not be read (HTTP ${response.status}).`,
          );
          return;
        }
        setPayload(isRecord ? { kind: "record", card: body as EventCard } : { kind: "standard", record: body as StandardsRecord });
      })
      .catch((failure: Error) => live && setError(`The registry could not be read: ${failure.message}`));
    return () => {
      live = false;
    };
  }, [code]);

  const title = code.startsWith("record:") ? `Treatment record · ${code.slice(7)}` : code === "policy" ? "Policy basis · the divergence register" : `Standards basis · ${code}`;

  return (
    <section className="pa-standards" aria-label={title}>
      <header>
        <h5>{title}</h5>
        <button type="button" className="pa-chip-clear" onClick={onClose}>
          Close
        </button>
      </header>

      {error && <p className="pa-note">{error}</p>}
      {!payload && !error && <p className="pa-skeleton">Reading the registry…</p>}

      {payload?.kind === "standard" && (
        <>
          <p className="pa-standards-summary">{payload.record.summary}</p>
          {Object.keys(payload.record.severity).length > 0 && (
            <ul className="pa-standards-sev">
              {Object.entries(payload.record.severity).map(([rating, count]) => (
                <li key={rating} className={`sev ${rating}`}>
                  {count} {rating}
                </li>
              ))}
            </ul>
          )}
          {payload.record.lines.length > 0 && (
            <>
              <h6>FIM lines that cite it</h6>
              <ul className="pa-standards-lines">
                {payload.record.lines.slice(0, 6).map((line) => (
                  <li key={line.fprId}>
                    <b>{line.fprId}</b>
                    <span>{line.taxonomy.filter(Boolean).slice(0, 3).join(" › ")}</span>
                    <em>{line.reference || "no reference"}</em>
                  </li>
                ))}
                {payload.record.lines.length > 6 && <li className="more">+{payload.record.lines.length - 6} more lines</li>}
              </ul>
            </>
          )}
          {payload.record.differences.length > 0 && (
            <>
              <h6>Divergences recorded against the other framework</h6>
              <ul className="pa-standards-diffs">
                {payload.record.differences.slice(0, 6).map((diff) => (
                  <li key={diff.arcId}>
                    <b>{diff.arcId}</b>
                    <span>{diff.difference}</span>
                    <em className={`sev ${diff.severity.toLowerCase()}`}>{diff.severity}</em>
                  </li>
                ))}
                {payload.record.differences.length > 6 && <li className="more">+{payload.record.differences.length - 6} more</li>}
              </ul>
            </>
          )}
          {payload.record.lines.length === 0 && payload.record.differences.length === 0 && (
            <p className="pa-note">The registry carries no line and no divergence for this code, so nothing is claimed for it.</p>
          )}
          <h6>Read from</h6>
          <ul className="pa-standards-sources">
            {payload.record.sources.map((source) => (
              <li key={source.file}>
                <b>{source.file}</b> <span>{num(source.rows)} rows</span> <em>{source.role}</em>
              </li>
            ))}
          </ul>
        </>
      )}

      {payload?.kind === "record" && (
        <>
          {payload.card.event ? (
            <p className="pa-standards-summary">
              {payload.card.event.evtId} · {payload.card.event.accountingEvent}, at stage {payload.card.event.stgId} of {payload.card.event.prdId}
              {payload.card.archetype ? `. Archetype ${payload.card.archetype.arcId}, class ${payload.card.archetype.klass}.` : ". The registry carries no archetype for it, so nothing is posted."}
            </p>
          ) : (
            <p className="pa-note">The card came back without an event, which means the registry is incomplete for this id.</p>
          )}
          {payload.card.postingRule && (
            <ul className="pa-standards-lines">
              <li>
                <b>Dr</b>
                <span>{payload.card.postingRule.debitAccount}</span>
                <em>{payload.card.postingRule.debitAccountName}</em>
              </li>
              <li>
                <b>Cr</b>
                <span>{payload.card.postingRule.creditAccount}</span>
                <em>{payload.card.postingRule.creditAccountName}</em>
              </li>
              <li>
                <b>IFRS</b>
                <span>{payload.card.postingRule.ifrsTreatment || "no treatment recorded"}</span>
                <em />
              </li>
              <li>
                <b>US GAAP</b>
                <span>{payload.card.postingRule.usGaapTreatment || "no treatment recorded"}</span>
                <em />
              </li>
            </ul>
          )}
          {payload.card.diff ? (
            <>
              <h6>Divergence</h6>
              <ul className="pa-standards-diffs">
                <li>
                  <b>{payload.card.diff.severity}</b>
                  <span>{payload.card.diff.difference}</span>
                  <em>IFRS: {payload.card.diff.ifrsEntry || "—"} · US GAAP: {payload.card.diff.usGaapEntry || "—"}</em>
                </li>
              </ul>
            </>
          ) : (
            <p className="pa-note">No difference is recorded between the two frameworks for this archetype.</p>
          )}
        </>
      )}
    </section>
  );
}
