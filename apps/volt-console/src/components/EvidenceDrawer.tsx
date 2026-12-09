import { useMemo, useState } from "react";
import { BasisSearch } from "./BasisSearch";
import { ReconInventory } from "./ReconInventory";
import {
  PROOF_LABEL,
  controlsEvidence,
  lineageSteps,
  proofStatus,
  reconciliationRows,
  standardsEvidence,
  type BookRow,
  type EvidenceCard,
  type EvidenceEvent,
  type Proof,
} from "../gsibEvidence";

/**
 * The evidence drawer: seven tabs that answer where a figure came from, which rule
 * produced it, whether it reconciles and who consumes it.
 *
 * Nothing here computes a number. Each tab shows what the registry and the snapshot
 * carry, and where a field does not exist it names the field instead of leaving a
 * blank that reads as zero.
 */

export interface EvidenceDrawerProps {
  event: EvidenceEvent;
  card: EvidenceCard | null;
  stage: string;
  book: BookRow | undefined;
  consumers: string[];
  gates: { passed: number; total: number; failing: string[] } | undefined;
  snapshot: { generated: string; source: string; liveError: string | null; outsideFim: number } | undefined;
  /** The second side of the tie-out: counts from the event stream, against the book's own register. */
  sides?: { journals?: number | null; accounts?: number | null; fimLines?: number | null };
  /** The process area the event sits in, used to find the reconciliations the workbook files under it. */
  processArea?: string;
  issue?: { date: string; time: string; claims: string[] } | undefined;
}

const TABS = ["Lineage", "Rule", "Journal", "Controls", "Standards", "Reconciliation", "Data quality"] as const;
type Tab = (typeof TABS)[number];

const badgeClass = (proof: Proof) => `pv-proof ${proof}`;

export function EvidenceDrawer({ event, card, stage, book, consumers, gates, snapshot, sides, processArea }: EvidenceDrawerProps) {
  const [tab, setTab] = useState<Tab>("Lineage");
  const e = card?.event;

  const proof = useMemo(
    () =>
      proofStatus({
        hasRule: Boolean(card?.postingRule) || event.klass === "NONE",
        bookStatus: book?.status,
        failingGates: gates?.failing.length ?? 0,
        klass: event.klass,
      }),
    [card, book, gates, event.klass],
  );

  const steps = useMemo(
    () => lineageSteps({ card, event, stage, book, consumers, gates, snapshot }),
    [card, event, stage, book, consumers, gates, snapshot],
  );
  const controls = controlsEvidence(gates);
  const standards = standardsEvidence(card, event);
  const recon = reconciliationRows(book, sides);

  return (
    <div className="pv-dossier pv-evidence">
      <header>
        <div className="pv-ev-kicker">
          <span className="pv-dossier-id">{event.evtId}</span>
          <span className={badgeClass(proof)}>{PROOF_LABEL[proof]}</span>
        </div>
        <h2>{event.transactionEvent}</h2>
        <p>
          {stage} · {event.accountingEvent}
        </p>
      </header>

      <nav className="pv-ev-tabs" role="tablist" aria-label="Evidence">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={tab === name} className={tab === name ? "on" : ""} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </nav>

      {tab === "Lineage" && (
        <section className="pv-ev-panel">
          <h3>Source to report</h3>
          <ol className="pv-chain">
            {steps.map((step) => (
              <li key={step.label} className={step.done ? "done" : ""}>
                <span className="pv-chain-dot" aria-hidden="true" />
                <div>
                  <span className="pv-chain-label">{step.label}</span>
                  <span className="pv-chain-value">{step.value}</span>
                  <span className="pv-chain-detail">{step.detail}</span>
                  {(step.missing ?? []).map((m) => (
                    <span className="pv-missing" key={m.field} title={m.why}>
                      {m.field}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {tab === "Rule" && (
        <section className="pv-ev-panel">
          <h3>Rule</h3>
          <dl className="pv-facts">
            <div>
              <dt>Archetype</dt>
              <dd>{event.arcId}</dd>
            </div>
            <div>
              <dt>Trigger</dt>
              <dd>
                <span className="pv-missing" title="the registry carries the archetype, not its trigger">
                  trigger condition not published
                </span>
              </dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>
                <span className="pv-missing" title="posting rules carry no version column yet">
                  rule id and version not published
                </span>
              </dd>
            </div>
            <div>
              <dt>FIM line</dt>
              <dd>{e?.fprId ?? "—"}</dd>
            </div>
          </dl>
          <h3>Dr / Cr template</h3>
          {card?.postingRule ? (
            <div className="pv-legs">
              <div className="pv-leg dr">
                <span className="pv-leg-side">Dr</span>
                <span className="pv-leg-account">{card.postingRule.debitAccount || "—"}</span>
                <span className="pv-leg-name">{card.postingRule.debitAccountName}</span>
              </div>
              <div className="pv-leg cr">
                <span className="pv-leg-side">Cr</span>
                <span className="pv-leg-account">{card.postingRule.creditAccount || "—"}</span>
                <span className="pv-leg-name">{card.postingRule.creditAccountName}</span>
              </div>
            </div>
          ) : (
            <p className="pv-empty">No posting rule resolves for this archetype.</p>
          )}
          {card?.postingRule?.postingNote && <p className="pv-rule-note">{card.postingRule.postingNote}</p>}
        </section>
      )}

      {tab === "Journal" && (
        <section className="pv-ev-panel">
          {e && e.klass === "NONE" && !e.drCoa && !e.debitAccount ? (
            <p className="pv-nojournal">
              No journal: this is a status event. The registry carries it because the lifecycle stage needs it, and it is
              consumed by reporting and operations rather than posted.
            </p>
          ) : (
            <>
              <h3>Journal legs</h3>
              <div className="pv-legs">
                <div className="pv-leg dr">
                  <span className="pv-leg-side">Dr</span>
                  <span className="pv-leg-account">{e?.drCoa || e?.debitAccount || "—"}</span>
                  <span className="pv-leg-name">{e?.debitAccountName || card?.postingRule?.debitAccountName || ""}</span>
                </div>
                <div className="pv-leg cr">
                  <span className="pv-leg-side">Cr</span>
                  <span className="pv-leg-account">{e?.crCoa || e?.creditAccount || "—"}</span>
                  <span className="pv-leg-name">{e?.creditAccountName || card?.postingRule?.creditAccountName || ""}</span>
                </div>
              </div>
              <p className="pv-rule-note">
                Debits equal credits by construction: both legs come from one rule, and the sample amounts are illustrative.
                <span className="pv-missing" title="this drawer shows the rule's template; the posted lines and their ids are in the Lineage tab for this event">
                  ids in Lineage
                </span>
              </p>
            </>
          )}
          <h3>In the book</h3>
          <dl className="pv-facts">
            <div>
              <dt>Journal pairs</dt>
              <dd>{book ? book.journals.toLocaleString() : "—"}</dd>
            </div>
            <div>
              <dt>Instrument count</dt>
              <dd>{book ? book.instruments.toLocaleString() : "—"}</dd>
            </div>
            <div>
              <dt>Posting status</dt>
              <dd>{book?.status ?? "—"}</dd>
            </div>
          </dl>
        </section>
      )}

      {tab === "Controls" && (
        <section className="pv-ev-panel">
          <h3>Control gates</h3>
          <p className="pv-ev-scope">{controls.scope}</p>
          {controls.rows.length > 0 ? (
            <ul className="pv-gates">
              {controls.rows.map((row) => (
                <li key={row.gate} className="fail">
                  <span>{row.gate}</span>
                  <span>{row.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pv-empty">No gate is failing, so nothing here contradicts the posting.</p>
          )}
          <p className="pv-ev-missing">
            <span className="pv-missing" title={controls.missing.why}>
              {controls.missing.field}
            </span>
          </p>
        </section>
      )}

      {tab === "Standards" && (
        <section className="pv-ev-panel">
          <h3>
            IFRS vs US GAAP <span className={`pv-sev sev-${standards.severity.toLowerCase() === "material" ? "material" : standards.severity.toLowerCase() === "minor" ? "minor" : "same"}`}>{standards.severity}</span>
          </h3>
          <div className="pv-entries">
            <div>
              <span>
                IFRS {standards.ifrs.ref !== "—" && <em>{standards.ifrs.ref}</em>}
              </span>
              <p>{standards.ifrs.entry}</p>
            </div>
            <div>
              <span>
                US GAAP {standards.usGaap.ref !== "—" && <em>{standards.usGaap.ref}</em>}
              </span>
              <p>{standards.usGaap.entry}</p>
            </div>
          </div>
          {standards.difference && <p className="pv-diff-note">{standards.difference}</p>}
          <p className="pv-ev-missing">
            <span className="pv-missing" title={standards.missing.why}>
              {standards.missing.field}
            </span>
          </p>
          <BasisSearch seed={standards.ifrs.ref !== "—" ? `IFRS ${standards.ifrs.ref}` : "IFRS 9"} />
        </section>
      )}

      {tab === "Reconciliation" && (
        <section className="pv-ev-panel">
          <h3>Tie-out: two sides and their difference</h3>
          {recon.length === 0 ? (
            <p className="pv-empty">No coverage row for this product, so there is nothing to tie to.</p>
          ) : (
            <table className="pv-recon">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col" className="r">A</th>
                  <th scope="col" className="r">B</th>
                  <th scope="col" className="r">A − B</th>
                </tr>
              </thead>
              <tbody>
                {recon.map((row) => (
                  <tr key={row.measure}>
                    <td>
                      {row.measure}
                      <span className="pv-recon-formula">{row.formula}</span>
                      <span className="pv-recon-sides">
                        A: {row.a.what}
                        <br />
                        B: {row.b.what}
                      </span>
                    </td>
                    <td className="r">{row.a.value === null ? "not read" : row.a.value.toLocaleString()}</td>
                    <td className="r">{row.b.value === null ? "not read" : row.b.value.toLocaleString()}</td>
                    <td className={row.difference === 0 ? "r ok" : "r"}>
                      {row.difference === null ? "not computed" : row.difference.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>Reconciliations this process carries</h3>
          {processArea ? (
            <ReconInventory l1={processArea} />
          ) : (
            <p className="pv-empty">
              This event carries no process area, so the reconciliations filed under one cannot be listed. That is a missing
              classification, not an empty inventory.
            </p>
          )}
        </section>
      )}

      {tab === "Data quality" && (
        <section className="pv-ev-panel">
          <h3>Provenance</h3>
          <dl className="pv-facts">
            <div>
              <dt>Snapshot</dt>
              <dd>{snapshot?.generated ?? "not read"}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>
                {snapshot?.source === "warehouse"
                  ? "warehouse, live"
                  : snapshot?.source === "stale"
                    ? "last live read, not refreshing"
                    : "snapshot on disk"}
              </dd>
            </div>
            <div>
              <dt>Lines outside FIM</dt>
              <dd>{snapshot ? snapshot.outsideFim : "—"}</dd>
            </div>
            {snapshot?.liveError && (
              <div>
                <dt>Live read</dt>
                <dd>{snapshot.liveError}</dd>
              </div>
            )}
          </dl>
          <h3>Open exceptions</h3>
          <ul className="pv-gates">
            <li className={snapshot && snapshot.outsideFim > 0 ? "fail" : ""}>
              <span>journal lines outside FIM lineage</span>
              <span>{snapshot ? snapshot.outsideFim : "—"}</span>
            </li>
            <li className={book && book.status.toUpperCase() !== "POSTED" ? "fail" : ""}>
              <span>this product has an instrument</span>
              <span>{book ? (book.status.toUpperCase() === "POSTED" ? "yes" : "no, design only") : "—"}</span>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
