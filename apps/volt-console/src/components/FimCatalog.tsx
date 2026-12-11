import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { filterRows, lineageStages, type LineageRow } from "../../shared/bankingEvents";
import { pipeline, traceRow } from "../../shared/fimCatalog";
import { ErrorState, Skeleton } from "./PageState";
import { useBankingData } from "./BankingEvents";

/**
 * FIM & lineage > Dataset grid, in the data catalog layout Rakesh sent (2026-12-10): a stage pipeline over the
 * Databricks lineage columns, a metric strip, three panes (column trace of the selected row, the live rows with a
 * filter, the data-quality and reconciliation assertions) and a telemetry strip. Fits the screen; nothing scrolls.
 */
interface Overview {
  gates: { passed: number; total: number; byArea: Record<string, number>; failures: { gate: string; status: string; detail: string }[] };
  fx: { difference: number; explained: number; residual: number; currencies: number };
  journals: { count: number; lines: number; outside_lineage: number };
  products: { total: number; posted: number };
}

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const PAGE = 22;

export function FimCatalog() {
  const { data, error, retry } = useBankingData();
  const [ov, setOv] = useState<Overview | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    getJSON<Overview>("/api/finance/overview").then(setOv, () => setOv(null));
  }, []);
  const stages = useMemo(() => (data ? lineageStages(data.rows, data.stages ?? undefined) : []), [data]);
  const pipe = useMemo(() => (data ? pipeline(data.rows, stages) : []), [data, stages]);
  const rows = useMemo(() => (data ? filterRows(data.rows, { q }).sort((a, b) => b.journals - a.journals) : []), [data, q]);
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (!data) return <Skeleton blocks={[3]} label="Reading the lineage datasets from Databricks" />;

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const cur: LineageRow | undefined = rows[sel] ?? rows[0];
  const total = data.rows.reduce((s, r) => s + r.journals, 0);
  const hops = cur ? traceRow(cur, stages) : [];
  const allLinked = pipe.every((p) => p.linked === 1);
  const g = ov?.gates;
  const ok = g ? g.passed === g.total : data.gates.every((x) => x.status === "PASS");
  const acctHit = new Set(data.rows.map((r) => r.account)).size;

  return (
    <div className="fc">
      <section className="fc-sec">
        <h2>{stages.length}-stage FIM pipeline</h2>
        <div className="fc-pipe" style={{ gridTemplateColumns: `repeat(${pipe.length}, minmax(0, 1fr))` }}>
          {pipe.map((p, i) => (
            <div className="fc-st" key={p.key} style={cvar(PAL[i % PAL.length])}>
              <h4>
                Stage {i + 1}: {p.label}
              </h4>
              <b title={p.top}>{p.top}</b>
              <small>
                {n0(p.values)} values · {n0(p.journals)} lines
              </small>
              <em className={p.linked === 1 ? "ok" : "warn"}>{p.linked === 1 ? "Linked 100%" : `Linked ${(p.linked * 100).toFixed(1)}%`}</em>
            </div>
          ))}
        </div>
      </section>
      <section className="fc-strip" aria-label="Dataset metrics">
        <span>
          Journal lines in lineage <b>{n0(total)}</b>
        </span>
        <span>
          Columns linked <b>{allLinked ? "100%" : "partial"}</b>
        </span>
        <span>
          FX difference explained <b>{ov ? `${n0(ov.fx.explained)} of ${n0(ov.fx.difference)}` : "—"}</b>
        </span>
        <span>
          GL accounts hit <b>{data.accounts ? `${acctHit} of ${data.accounts}` : acctHit}</b>
        </span>
        <span>
          Audit status <b className={ok ? "ok" : "warn"}>{g ? `${ok ? "Verified" : "Exceptions"} ${g.passed}/${g.total}` : "—"}</b>
        </span>
      </section>
      <div className="fc-three">
        <section className="fc-sec">
          <h2>Column lineage trace (source → statement)</h2>
          {cur && (
            <div className="fc-trace">
              {hops.map((h, i) => (
                <div className="fc-hop" key={h.label} style={cvar(PAL[i % PAL.length])}>
                  <small>{h.label}</small>
                  <b title={h.value}>{h.value}</b>
                  {h.note && <em>{h.note}</em>}
                </div>
              ))}
              <div className="fc-note">
                {n0(cur.journals)} journal lines take this path · {hops.length} hops, none empty
              </div>
            </div>
          )}
        </section>
        <section className="fc-sec">
          <h2>
            Live dataset drilldown
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
                setSel(0);
              }}
              placeholder="Filter: event, rule, account, product…"
              aria-label="Filter rows"
            />
          </h2>
          <table className="fc-table">
            <thead>
              <tr>
                <th>Business event</th>
                <th>Rule</th>
                <th>Dr / Cr</th>
                <th>GL account</th>
                <th>FIM line</th>
                <th>Product</th>
                <th>Segment</th>
                <th className="n">Lines</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const idx = page * PAGE + i;
                return (
                  <tr key={idx} className={idx === sel ? "on" : ""} onClick={() => setSel(idx)}>
                    <td>{r.event}</td>
                    <td>{r.fpr}</td>
                    <td>
                      {r.dr} / {r.cr}
                    </td>
                    <td>{r.account}</td>
                    <td>{r.line}</td>
                    <td>{r.product}</td>
                    <td>{r.segment}</td>
                    <td className="n">{n0(r.journals)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="fc-pager">
            <span>
              Showing {rows.length ? page * PAGE + 1 : 0}-{Math.min(rows.length, page * PAGE + PAGE)} of {n0(rows.length)} lineage rows
            </span>
            <button disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
              ‹
            </button>
            <span>
              {page + 1} / {pages}
            </span>
            <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">
              ›
            </button>
          </div>
        </section>
        <section className="fc-sec">
          <h2>
            DQ assertions &amp; reconciliation <em className={ok ? "ok" : "warn"}>{ok ? "Healthy" : "Exceptions"}</em>
          </h2>
          <h3>Data quality checks</h3>
          {data.gates.slice(0, 4).map((x) => (
            <div className="fc-kv" key={x.gate}>
              <span>{x.gate}</span>
              <b className={x.status === "PASS" ? "ok" : "warn"}>{x.status}</b>
            </div>
          ))}
          <h3>Reconciliation &amp; balance</h3>
          <div className="fc-kv">
            <span>Journals outside lineage</span>
            <b className={data.outside ? "warn" : "ok"}>{n0(data.outside)}</b>
          </div>
          {ov && (
            <>
              <div className="fc-kv">
                <span>FX residual after explanation</span>
                <b className={ov.fx.residual ? "warn" : "ok"}>{n0(ov.fx.residual)}</b>
              </div>
              <div className="fc-kv">
                <span>Products posting</span>
                <b>
                  {ov.products.posted} of {ov.products.total}
                </b>
              </div>
            </>
          )}
          <h3>Control gates by area</h3>
          {g &&
            Object.entries(g.byArea).map(([area, n]) => (
              <div className="fc-kv" key={area}>
                <span>{area.toUpperCase()}</span>
                <b>{n} gates</b>
              </div>
            ))}
          {g?.failures.map((f) => (
            <div className="fc-kv" key={f.gate}>
              <span>{f.gate}</span>
              <b className="warn">{f.status}</b>
            </div>
          ))}
        </section>
      </div>
      <section className="fc-log" aria-label="Telemetry">
        <h2>Telemetry console</h2>
        <div>
          &gt; <b style={cvar(PAL[0])}>Ingestion agent</b> {n0(total)} journal lines in lineage from {pipe[0]?.values ?? 0} values of {pipe[0]?.label.toLowerCase() ?? "source"}.
        </div>
        {cur && (
          <div>
            &gt; <b style={cvar(PAL[3])}>Rules agent</b> traced {cur.event} through {cur.fpr} (Dr {cur.dr} / Cr {cur.cr}) to {cur.line}.
          </div>
        )}
        <div>
          &gt; <b style={cvar(PAL[5])}>Reconcile agent</b> {g ? `${g.passed}/${g.total} control gates pass` : "gates loading"}; {n0(data.outside)} journal outside lineage.
        </div>
      </section>
    </div>
  );
}
