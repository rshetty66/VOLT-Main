import { useState } from "react";
import example from "../../../../plugins/volt/skills/volt-agentic-finance/examples/account.json";
import { runTool } from "../api";

type Measure = { known_subtotal: string; complete: boolean; unknown_record_ids: string[] };
type Measures = Record<"gross_external_consulting" | "eligible" | "contestable" | "excluded", Measure>;
type Estimate = { account: string; period: string; currency: string; totals: Measures; workstreams: Record<string, Measures> };
const fields = ["gross_external_consulting", "eligible", "contestable", "excluded"] as const;

function display(measure: Measure) {
  return measure.complete ? measure.known_subtotal : `${measure.known_subtotal} known; unresolved: ${measure.unknown_record_ids.join(", ")}`;
}

export function ConsultingSpend({ onBack }: { onBack: () => void }) {
  const [input, setInput] = useState(JSON.stringify(example, null, 2));
  const [result, setResult] = useState<Estimate | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function calculate() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await runTool<Estimate>("estimate_consulting_spend", { account_json: input });
      if (response.ok && response.data) setResult(response.data);
      else setError(response.error || "The estimate could not be calculated.");
    } catch {
      setError("Could not reach the estimator. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="stack">
    <div><button type="button" className="btn sm" onClick={onBack}>Back to services</button></div>
    <h1 className="page-title">Addressable consulting spend</h1>
    <label className="stack">Account inputs (JSON)
      <span className="page-sub">Replace the synthetic example with one account, currency and annual period. Use each source line once and enter null for unknown amounts or shares.</span>
      <textarea className="input" rows={12} value={input} maxLength={32000} disabled={busy}
        onChange={e => { setInput(e.target.value); setResult(null); setError(""); }} />
    </label>
    <div><button type="button" className="btn" disabled={busy || !input.trim()} onClick={calculate}>
      {busy ? "Calculating…" : "Calculate spend"}
    </button></div>
    {error && <div role="alert">{error}</div>}
    {result && <div className="card table-wrap" aria-live="polite">
      <h2>{result.account} · {result.period} · {result.currency}</h2>
      <table className="table">
        <thead><tr>{["Workstream", "External consulting", "Eligible", "Contestable", "Excluded"].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{Object.entries(result.workstreams).map(([name, values]) =>
          <tr key={name}><th scope="row">{name}</th>{fields.map(f => <td key={f}>{display(values[f])}</td>)}</tr>
        )}</tbody>
        <tfoot><tr><th scope="row">Account total</th>{fields.map(f => <td key={f}>{display(result.totals[f])}</td>)}</tr></tfoot>
      </table>
    </div>}
  </section>;
}
