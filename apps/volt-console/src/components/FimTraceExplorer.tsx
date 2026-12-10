import { useMemo, useState, type CSSProperties } from "react";
import { lineageStages, stageNodes, type LineageRow, type RowKey } from "../../shared/bankingEvents";
import { useBankingData, type BankingData } from "./BankingEvents";

/**
 * FIM & lineage > Lineage trace (Rakesh 2026-12-10: cut FIM to 3 tabs; stages must not be hardcoded). One lineage row
 * hop by hop, where every hop is a column of the Databricks lineage rows in order (the snapshot's own stage list wins).
 * Click a hop to see everything that flows through that value in every other column, then the rows behind it.
 */
type Stage = { key: RowKey; label: string };
const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const FAN = 8;
const ROWS = 14;

/** The value of one row at every stage, with the posting rule's debit and credit and the GL account number as notes. */
export function hops(row: LineageRow, stages: Stage[]): { key: RowKey; label: string; value: string; note: string }[] {
  return stages.map((s) => ({
    key: s.key,
    label: s.label,
    value: row[s.key] || "—",
    note: s.key === "fpr" ? `Dr ${row.dr} / Cr ${row.cr}` : s.key === "account_name" ? `GL ${row.account}` : s.key === "event" ? row.arc : "",
  }));
}

/** Rows that pass through one value of one stage, and their journal lines. */
export function through(rows: LineageRow[], key: RowKey, value: string): { rows: LineageRow[]; journals: number } {
  const r = rows.filter((x) => x[key] === value);
  return { rows: r, journals: r.reduce((t, x) => t + x.journals, 0) };
}

export function TraceExplorerView({ data }: { data: BankingData }) {
  const stages = useMemo(() => lineageStages(data.rows, data.stages ?? undefined), [data]);
  const segments = useMemo(() => [...new Set(data.rows.map((r) => r.segment))].filter(Boolean).sort(), [data.rows]);
  const [segment, setSegment] = useState("");
  const [mode, setMode] = useState<"forward" | "backward">("forward");
  const list = useMemo(() => data.rows.filter((r) => !segment || r.segment === segment).sort((a, b) => b.journals - a.journals).slice(0, 40), [data.rows, segment]);
  const [pick, setPick] = useState(0);
  const [focus, setFocus] = useState<RowKey>("fs_line");
  const row = list[Math.min(pick, list.length - 1)];
  if (!row || !stages.length) return <div className="wb-err">No lineage rows in the Databricks snapshot yet.</div>;

  const hs = hops(row, stages);
  const order = mode === "forward" ? hs : [...hs].reverse();
  const fKey = stages.some((s) => s.key === focus) ? focus : stages[0].key;
  const fLabel = stages.find((s) => s.key === fKey)!.label;
  const fVal = row[fKey];
  const t = through(data.rows, fKey, fVal);
  const total = data.rows.reduce((s, r) => s + r.journals, 0) || 1;
  const passed = data.gates.filter((g) => g.status === "PASS").length;
  const rules = new Set(data.rows.map((r) => r.fpr)).size;
  const label = (r: LineageRow) => `${r.src} · ${r.event} → ${r.account_name}`;

  return (
    <div className="te">
      <div className="lm-bar">
        <h2>Lineage trace · one number, hop by hop</h2>
        <label className="lm-sel">Direction
          <select value={mode} onChange={(e) => setMode(e.target.value as "forward" | "backward")}><option value="forward">Forward: source to report</option><option value="backward">Backward: report to source</option></select>
        </label>
        <label className="lm-sel">Segment
          <select value={segment} onChange={(e) => { setSegment(e.target.value); setPick(0); }}><option value="">All segments</option>{segments.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </label>
        <label className="lm-sel">Trace
          <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>{list.map((x, i) => <option key={i} value={i}>{label(x)}</option>)}</select>
        </label>
      </div>
      <div className="te-kpis">
        <span><b>{stages.length}</b> hops, one per lineage column</span>
        <span><b>{n0(row.journals)}</b> journal lines on this trace</span>
        <span><b>{rules}</b> posting rules in scope</span>
        {data.gates.length > 0 && <span><b className={passed === data.gates.length ? "ok" : "warn"}>{passed}/{data.gates.length}</b> control gates pass</span>}
        <span><b className={data.outside ? "warn" : "ok"}>{data.outside}</b> journal{data.outside === 1 ? "" : "s"} outside lineage</span>
      </div>

      <section className="wb-sec te-graph" aria-label="Hop by hop trace">
        <div className="te-hops" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }}>
          {order.map((h, i) => {
            const c = PAL[stages.findIndex((s) => s.key === h.key) % PAL.length];
            return (
              <div key={h.key} className="te-col">
                <div className="te-colh">Hop {i + 1} · {h.label}</div>
                <button className={`te-node${fKey === h.key ? " on" : ""}`} style={cvar(c)} onClick={() => setFocus(h.key)} aria-pressed={fKey === h.key} title={h.value}>
                  <b>{h.value}</b>
                  <i>{h.note || " "}</i>
                </button>
                {i < order.length - 1 && <span className="te-arrow" aria-hidden="true">{mode === "forward" ? "→" : "←"}</span>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="wb-sec te-fan" aria-label="What flows through the selected hop">
        <h2>Everything that flows through {fLabel.toLowerCase()} <b>{fVal}</b> <span>{n0(t.journals)} journal lines · {((t.journals / total) * 100).toFixed(1)}% of lineage · {t.rows.length} rows</span></h2>
        <div className="te-fanc" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s, i) => {
            const nodes = stageNodes(t.rows, s.key, [row]);
            const max = nodes[0]?.journals || 1;
            return (
              <div key={s.key} className="te-fcol" style={cvar(PAL[i % PAL.length])}>
                <h3>{s.label}<small>{nodes.length}</small></h3>
                {nodes.slice(0, FAN).map((n) => (
                  <div key={n.value} className={`te-fv${n.on ? " on" : ""}`} title={n.value}>
                    <span>{n.value}</span>
                    <em>{n0(n.journals)}</em>
                    <i style={{ width: `${(n.journals / max) * 100}%` }} />
                  </div>
                ))}
                {nodes.length > FAN && <div className="te-more">+ {nodes.length - FAN} more</div>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="wb-sec te-drill" aria-label="Rows behind the selected hop">
        <h2>Rows behind {fVal} <span>Databricks snapshot · {data.generated}</span></h2>
        <table className="te-table">
          <thead><tr>{stages.map((s) => <th key={s.key}>{s.label}</th>)}<th className="n">Lines</th></tr></thead>
          <tbody>
            {t.rows.slice().sort((a, b) => b.journals - a.journals).slice(0, ROWS).map((r, i) => (
              <tr key={i} className={r === row ? "on" : ""}>{stages.map((s) => <td key={s.key} title={r[s.key]}>{r[s.key]}</td>)}<td className="n">{n0(r.journals)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="te-stream">● {stages.length} hops read from the Databricks lineage columns · {data.outside ? `${data.outside} journal outside lineage waits for an owner` : "no journals outside lineage"}</div>
    </div>
  );
}

export function FimTraceExplorer() {
  const { data, error } = useBankingData();
  if (error) return <div className="wb-err">The finance model could not be read from Databricks: {error}</div>;
  if (!data) return <div className="wb-err" style={{ borderColor: "#2f3443", color: "#8c95ae" }}>Reading the lineage from Databricks…</div>;
  return <TraceExplorerView data={data} />;
}
