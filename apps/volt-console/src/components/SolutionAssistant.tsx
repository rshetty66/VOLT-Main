/** The VOLT assistant as a docked sidebar for the Solution Architect screen. It reuses the console's
 * finance scenario chat (`/api/finance-model/chat`) and grounds every turn with an attachment holding
 * exactly what is on screen - products, stages, the GL trace, the KPI catalog - so the assistant answers
 * about the loaded model instead of making figures up. Preset questions are one small row; the text box
 * is the primary path. */
import { useEffect, useRef, useState } from "react";
import { REFERENCE_MODEL } from "../../shared/financeReference";
import type { ChatChart, ChatTable } from "../../shared/financeChat";
import { HBars } from "./SolutionVisuals";

export interface AssistantCtx { text: string; starters: string[] }
interface Turn { role: "user" | "assistant"; text: string; demo?: boolean; table?: ChatTable; chart?: ChatChart }

/** The sidebar. `ctx` changes when the screen's focus changes; `askNow` seeds a question and sends it. */
export function SolutionAssistant({ ctx, askNow, onClose }: { ctx: AssistantCtx; askNow: string | null; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const sentRef = useRef<string | null>(null);

  const send = async (msg: string) => {
    const q = msg.trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    const history = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((ts) => [...ts, { role: "user", text: q }]);
    setText("");
    try {
      const r = await fetch("/api/finance-model/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: REFERENCE_MODEL, history, message: q,
          attachments: [{ name: "solution-architect-context.md", text: ctx.text }] }),
      });
      const body = (await r.json().catch(() => ({}))) as { bullets?: string[]; error?: string; demo?: boolean; table?: ChatTable; chart?: ChatChart };
      if (!r.ok || body.error) throw new Error(body.error ?? `the assistant failed (${r.status})`);
      setTurns((ts) => [...ts, { role: "assistant", text: (body.bullets ?? []).map((b) => `- ${b}`).join("\n") || "(no answer)", demo: body.demo, table: body.table, chart: body.chart }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setTurns((ts) => ts.filter((t, i) => !(i === ts.length - 1 && t.role === "user" && t.text === q)));
      setText(q);
    } finally {
      setBusy(false);
    }
  };

  // A drilldown click seeds and sends its question once.
  useEffect(() => {
    if (askNow && askNow !== sentRef.current) {
      sentRef.current = askNow;
      void send(askNow);
    }
  }, [askNow]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight }); }, [turns, busy]);

  return (
    <aside className="fv-chat" aria-label="VOLT assistant" style={{ height: "auto", minHeight: 0, fontSize: 12 }}>
      <div className="fv-msgs" ref={boxRef}>
        <div className="fv-h">
          <span>VOLT assistant</span>
          <button className="fv-refresh" disabled={busy || turns.length === 0} title="Clear this conversation"
                  onClick={() => setTurns([])}>Clear</button>
          <button className="fv-refresh" onClick={onClose} title="Collapse the sidebar">Hide</button>
        </div>
        {turns.length === 0 && <p className="usage">Ask about what is on screen - the tie, a contract's journals, an architecture zone. Numbers come from the loaded ledger model, not from me.</p>}
        {turns.map((t, i) => t.role === "user"
          ? <div key={i} className="fv-m fv-u">{t.text}</div>
          : <div key={i} className="fv-m">{t.text.split("\n").map((line, j) => line.startsWith("- ")
              ? <li key={j}>{line.slice(2)}</li> : <p key={j} style={{ margin: 0 }}>{line}</p>)}
              {t.table && (
                <div style={{ overflowX: "auto", marginTop: 6 }}>
                  <table className="table" style={{ fontSize: 10.5 }}>
                    <thead><tr>{t.table.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>{t.table.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              )}
              {t.chart && (
                <figure style={{ margin: "8px 0 0" }}>
                  <figcaption className="micro muted" style={{ fontSize: 10, marginBottom: 4 }}>{t.chart.title}</figcaption>
                  <HBars rows={t.chart.items.map((it) => ({ label: it.label, value: it.value }))} fmt={(v) => v.toLocaleString("en-US")} />
                </figure>
              )}
              {t.demo && <div className="fv-upd">Demo mode: connect a Claude key for live answers.</div>}
            </div>)}
        {busy && <div className="usage">Thinking...</div>}
        {error && <div className="fv-rej">{error}</div>}
        {turns.length === 0 && !busy && ctx.starters.length > 0 && (
          <div className="fv-sugg">{ctx.starters.slice(0, 4).map((q) => <button key={q} className="fv-lk" disabled={busy} onClick={() => void send(q)}>{q}</button>)}</div>
        )}
      </div>
      <div className="fv-box">
        <textarea className="input" rows={3} maxLength={4000} disabled={busy} value={text}
                  placeholder="Ask about this screen - or describe the solution you want to design"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
        <button className="btn primary" disabled={busy || text.trim().length < 3} onClick={() => void send(text)}>{busy ? "Working..." : "Send"}</button>
      </div>
    </aside>
  );
}
