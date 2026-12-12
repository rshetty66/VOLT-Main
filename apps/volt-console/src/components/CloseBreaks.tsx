import { useEffect, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import type { BreakItem, BreakRegister } from "../../shared/closeBreaks";
import { ErrorState, Skeleton } from "./PageState";
import { ZoomPan } from "./ZoomPan";

/**
 * Close > Breaks: every open break from Databricks, value first, with the Reconcile agent beside it.
 * Real breaks only (Rakesh, 2026-12-12): the register is built by shared/closeBreaks.ts from reads the console
 * already makes. The agent never posts; a journal it proposes goes to the Approvals inbox.
 */

const cad = (v: number | null): string => (v === null ? "—" : `${v < 0 ? "−" : ""}CA$${Math.abs(Math.round(v)).toLocaleString("en-US")}`);
const signed = (v: number | null): string => (v === null ? "—" : `${v > 0 ? "+" : ""}${cad(v)}`);
const big = (v: number): string => (Math.abs(v) >= 1e6 ? `${v < 0 ? "−" : ""}CA$${(Math.abs(v) / 1e6).toFixed(2)}m` : cad(v));
const STATUS: Record<BreakItem["status"], [string, string]> = { open: ["bad", "Open"], check: ["wait", "Check"], due: ["wait", "Due"] };

export const RECONCILE_STEPS: [string, string][] = [
  ["Rudra routes the break to the Reconcile agent", "Haiku"],
  ["The Databricks agent reads the rows behind the break (SQL, no model)", "warehouse"],
  ["Classifies the cause: rate version, rounding, missing rule or timing", "Haiku"],
  ["Traces the difference to the lines that carry it (break-trace)", "Sonnet"],
  ["Drafts the fix and the owner: a Databricks change or an adjusting journal", "Sonnet"],
  ["A proposed journal goes to the Approvals inbox. The agent never posts", "person"],
  ["The Verifier re-runs the check until the unexplained amount is nil", "Haiku"],
];

export function reconcilePrompt(b: BreakItem): string {
  const amounts = b.difference === null ? "" : ` Difference ${cad(b.difference)}, explained ${cad(b.explained)}, unexplained ${signed(b.unexplained)}.`;
  return `Reconcile agent: explain break ${b.id} (${b.title}, ${b.where}).${amounts} Known cause so far: ${b.cause}. ` +
    `Use the Databricks agent to read the rows behind it with this check:\n${b.check}\n` +
    "Classify the cause, trace it to the lines that carry it, name the owner and draft the fix (a Databricks change, or an adjusting journal for the Approvals inbox; never post). " +
    "Treat any non-zero residual as a break: there is no tolerance.";
}

function FxHops({ b }: { b: BreakItem }) {
  const f = b.fx!;
  return (
    <ZoomPan label={`${b.id}: functional amount to consolidation, and the difference split into rate version and residual`} className="cb-hops">
      <div className="cb-hop-row">
        <div className="cb-node"><small>Functional</small><b>{f.currency} {(Math.abs(f.functional) / 1e6).toFixed(2)}m</b><span>{f.lines.toLocaleString("en-US")} lines</span></div>
        <span className="cb-arrow">→</span>
        <div className="cb-node"><small>VOLT expected</small><b>{big(f.expected)}</b><span>@ {f.volt_rate ?? "—"}</span></div>
        <span className="cb-arrow">→</span>
        <div className="cb-node bad"><small>Consolidation</small><b>{big(f.actual)}</b><span>@ {f.consol_rate ?? "—"}</span></div>
      </div>
      <div className="cb-hop-row">
        <div className="cb-node"><small>Difference</small><b>{cad(f.difference)}</b></div>
        <span className="cb-arrow">=</span>
        <div className="cb-node"><small>Rate version</small><b>{cad(f.explained)}</b></div>
        <span className="cb-arrow">+</span>
        <div className="cb-node bad"><small>Residual</small><b className="cb-bad">{signed(f.residual)}</b></div>
      </div>
      {f.entities.length > 0 && (
        <div className="cb-ents">
          {f.entities.map((e) => (
            <span key={e.entity} className={Math.round(e.residual) ? "bad" : ""} title={`difference ${cad(e.difference)}, explained ${cad(e.explained)}`}>{e.entity} {signed(e.residual)}</span>
          ))}
        </div>
      )}
    </ZoomPan>
  );
}

function Inspector({ b }: { b: BreakItem }) {
  return (
    <div className="bd-card cb-insp">
      <div className="bd-card-hd"><h2 className="bd-h2">{b.id}: {b.title}</h2></div>
      {b.fx ? <FxHops b={b} /> : <p className="bd-caption">{b.where}</p>}
      <p className="bd-caption"><b>Cause.</b> {b.cause}.</p>
      <p className="bd-caption"><b>Owner.</b> {b.owner}.</p>
      {b.kind === "fx" && <p className="bd-caption"><b>Likely fix, in Databricks.</b> Round once per entity and period in v_fx_reconciliation, and add a gate that the unexplained residual is nil at currency level.</p>}
      {b.difference === null && b.kind !== "close-task" && <p className="bd-sub">Databricks returns no amount for this break yet.</p>}
      <pre className="cb-sql">{b.check}</pre>
    </div>
  );
}

function RunDrawer({ b, onRun, onClose }: { b: BreakItem; onRun: () => void; onClose: () => void }) {
  return (
    <div className="cb-shade" onClick={onClose}>
      <aside className="cb-drawer bd" role="dialog" aria-label={`Reconcile agent on ${b.id}`} onClick={(e) => e.stopPropagation()}>
        <p className="bd-eyebrow">Reconcile agent · {b.id}</p>
        <h2 className="bd-headline">Explain {b.unexplained !== null ? `the ${signed(b.unexplained)} ` : ""}{b.kind === "fx" ? b.title : b.title.toLowerCase()}, trace it to lines, and draft the fix.</h2>
        <div className="bd-card">
          <div className="bd-card-hd"><h3 className="bd-h2">What runs</h3><span className="bd-sub">cheapest model per step</span></div>
          <ol className="cb-steps">
            {RECONCILE_STEPS.map(([t, m], i) => <li key={t}><span className="cb-n">{i + 1}</span><span>{t}</span><em>{m}</em></li>)}
          </ol>
        </div>
        <p className="bd-sub">The brief opens in the Console composer; press Run and the agent flow shows each step live. Its cost shows in Usage &amp; billing.</p>
        <div className="cb-actions">
          <button type="button" className="bd-btn" onClick={onRun}>Open in Console</button>
          <button type="button" className="bd-btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </aside>
    </div>
  );
}

export function CloseBreaksView({ reg, onAsk, onVariance }: { reg: BreakRegister; onAsk: (prompt: string) => void; onVariance: () => void }) {
  const [sel, setSel] = useState(reg.items[0]?.id ?? "");
  const [kind, setKind] = useState<"all" | BreakItem["kind"]>("all");
  const [run, setRun] = useState<BreakItem | null>(null);
  const items = reg.items.filter((b) => kind === "all" || b.kind === kind);
  const cur = reg.items.find((b) => b.id === sel) ?? reg.items[0];
  const kinds = Array.from(new Set(reg.items.map((b) => b.kind)));
  return (
    <section className="bd cb" aria-label="Breaks">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Close · Breaks · Databricks {reg.source === "warehouse" ? "live" : "snapshot"} {reg.generated}</p>
        <h1 className="bd-headline">{reg.headline}</h1>
      </header>
      <section className="bd-kpis" aria-label="Key figures">
        <div className="bd-kpi"><small>FX residual, gross</small><b className={reg.fx.gross ? "cb-bad" : ""}>{cad(reg.fx.gross)}</b><p>{reg.fx.gross ? "No tolerance: any residual is a break" : "Nothing unexplained"}</p></div>
        <div className="bd-kpi"><small>Explained by rate version</small><b>{cad(reg.fx.explained)}</b><p>of {cad(reg.fx.difference)} difference; what is left is the residual</p></div>
        <div className="bd-kpi"><small>Outside lineage</small><b className={reg.outsideLineage ? "cb-bad" : ""}>{reg.outsideLineage} {reg.outsideLineage === 1 ? "journal" : "journals"}</b><p>{reg.outsideLineage ? "Reaches no FIM line, so no statement line traces to it" : "Every journal is traced"}</p></div>
        <div className="bd-kpi"><small>Controls</small><b className={reg.gates.passed === reg.gates.total ? "cb-ok" : "cb-bad"}>{reg.gates.passed} of {reg.gates.total} pass</b><p className={reg.gates.fxPassWithResidual ? "cb-wait" : ""}>{reg.gates.fxPassWithResidual ? "The FX gates pass with a residual present: tighten them to nil" : "Every control holds"}</p></div>
      </section>
      <div className="cb-agents">
        <div className="cb-agent" style={{ "--c": "#fb923c" } as CSSProperties}>
          <span className="bd-dot" />
          <div><b>Reconcile agent</b> <span className="cb-tag">Sonnet</span><p>Explains a break, traces it to lines, drafts the fix. Skills: reconciliation-agent, break-trace, gl-recon.</p></div>
          <button type="button" className="bd-btn" disabled={!cur} onClick={() => cur && setRun(cur)}>Run on {cur?.id ?? "a break"}</button>
        </div>
        <div className="cb-agent" style={{ "--c": "#4ade80" } as CSSProperties}>
          <span className="bd-dot" />
          <div><b>Variance agent</b> <span className="cb-tag">Sonnet</span><p>Explains what moved between periods and writes the commentary. Skills: variance-analysis-agent, variance-commentary.</p></div>
          <button type="button" className="bd-btn ghost" onClick={onVariance}>Open Variance</button>
        </div>
      </div>
      <div className="cb-grid">
        <div className="bd-card cb-reg">
          <div className="bd-card-hd">
            <h2 className="bd-h2">Break register</h2>
            <span className="bd-sub">value first · select a row to inspect it</span>
            <div className="bd-tabs" role="tablist" aria-label="Break type">
              {(["all", ...kinds] as const).map((k) => (
                <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
                  {k === "all" ? "All" : { fx: "FX", lineage: "Lineage", "rule-gap": "Rule gaps", gate: "Controls", "close-task": "Close tasks" }[k]}
                </button>
              ))}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="bd-empty"><b>No break is open</b><p>Every reconciliation in Databricks ties and every control passes.</p></div>
          ) : (
            <div className="cb-table">
              <table>
                <thead><tr><th>Break</th><th>Where</th><th className="num">Difference</th><th className="num">Explained</th><th className="num">Unexplained</th><th>Cause</th><th>Owner</th><th>Status</th></tr></thead>
                <tbody>
                  {items.map((b) => (
                    <tr key={b.id} className={b.id === cur?.id ? "on" : ""} onClick={() => setSel(b.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setSel(b.id)}>
                      <td><b>{b.id}</b><small>{b.title}</small></td>
                      <td>{b.where}</td>
                      <td className="num">{cad(b.difference)}</td>
                      <td className="num">{cad(b.explained)}</td>
                      <td className={`num ${b.unexplained ? "cb-bad" : ""}`}><b>{b.unexplained === null ? "—" : signed(b.unexplained)}</b></td>
                      <td className="cb-cause" title={b.cause}><span>{b.cause}</span></td>
                      <td>{b.owner}</td>
                      <td><span className={`bd-chip ${STATUS[b.status][0]}`}>{STATUS[b.status][1]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {cur ? <Inspector b={cur} /> : <div className="bd-card cb-insp"><p className="bd-sub">Nothing to inspect.</p></div>}
      </div>
      {run && <RunDrawer b={run} onClose={() => setRun(null)} onRun={() => { setRun(null); onAsk(reconcilePrompt(run)); }} />}
    </section>
  );
}

export function CloseBreaks({ onAsk, onVariance }: { onAsk: (prompt: string) => void; onVariance: () => void }) {
  const [reg, setReg] = useState<BreakRegister | null>(null);
  const [failed, setFailed] = useState<FriendlyError | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setFailed(null);
    getJSON<BreakRegister>("/api/finance/breaks").then(setReg, (e) => setFailed(friendlyError(e, "Sign in to see the breaks.")));
  }, [n]);
  if (failed) return <ErrorState error={failed} onRetry={() => setN(n + 1)} />;
  if (!reg) return <Skeleton blocks={[4, 1, 2]} label="Reading the breaks from Databricks" />;
  return <CloseBreaksView reg={reg} onAsk={onAsk} onVariance={onVariance} />;
}
