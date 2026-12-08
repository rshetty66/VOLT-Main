import { useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";

/**
 * The operating data of the reconciliation and variance inventory.
 *
 * Three views over one synthetic run: what each reconciliation compared and what broke, the
 * variance analyses with their quarter-on-quarter and year-on-year movements, and the
 * comparative series per tower. The payload says `synthetic` and names its seed, so nothing
 * here pretends to be a real bank's book; the arithmetic it shows does tie, though — a
 * break's difference sums into the tower total, and the ageing buckets partition the open
 * exposure exactly.
 */

type Tab = "comparatives" | "breaks" | "variances";

interface AgeingRow {
  bucket: string;
  count: number;
  exposure: number;
  share: number;
}

interface TowerTotal {
  code: string;
  tower: string;
  value_compared: number;
  break_count: number;
  break_value: number;
  open_breaks: number;
  open_exposure: number;
}

interface Summary {
  as_of: string;
  seed: number;
  synthetic: boolean;
  currency: string;
  unit: string;
  note: string;
  source: string;
  current_period: string;
  periods: string[];
  line_level_periods: string[];
  totals: {
    recon_periods: number;
    reconciliations_raising: number;
    breaks: number;
    variance_cases: number;
    open_breaks: number;
    open_exposure: number;
    lines_compared: number;
  };
  ageing: AgeingRow[];
  byTower: TowerTotal[];
  exposureByCloseDay: { stage: string; day: string; why: string; count: number; exposure: number }[];
  classifications: { classification: string; count: number; exposure: number }[];
}

interface ComparativeRow {
  period: string;
  value_compared: number;
  break_count: number;
  break_value: number;
  break_rate: number | null;
  qoq_value: number | null;
  qoq_break_value: number | null;
  yoy_value: number | null;
  yoy_break_value: number | null;
}

interface ComparativePayload {
  period: string;
  current_period: string;
  rows: ComparativeRow[];
  towers: (ComparativeRow & { code: string; tower: string })[];
}

interface BreakRow {
  break_id: string;
  rec_id: string;
  tower_code: string;
  priority: string;
  period: string;
  side_a: string;
  side_b: string;
  amount_a: number;
  amount_b: number;
  difference: number;
  higher_side: "a" | "b";
  classification: string;
  status: string;
  age_days: number;
  owner: string;
  root_cause: string;
  raised_on: string;
  line_key: string;
}

interface VarianceRow {
  var_id: string;
  tower_code: string;
  variance_type: string;
  analysis: string;
  audience: string;
  owner: string;
  actual: number;
  prior_quarter: number;
  prior_year: number;
  plan: number;
  qoq: number | null;
  yoy: number | null;
  vs_plan: number | null;
  needs_explanation: boolean;
  drivers: string[];
}

/** Compact money, because a table of billions does not need every digit. */
function money(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

/** A movement, signed and in per cent, or an em dash when there is no period to compare with. */
function pct(value: number | null): string {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}%`;
}

function movementClass(value: number | null): string {
  if (value === null) return "flat";
  if (Math.abs(value) < 0.01) return "flat";
  return value > 0 ? "up" : "down";
}

function bucketOf(ageDays: number): string {
  if (ageDays <= 30) return "0-30";
  if (ageDays <= 60) return "31-60";
  if (ageDays <= 90) return "61-90";
  return "90+";
}

export function ActivityPanel() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [comparatives, setComparatives] = useState<ComparativePayload | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("comparatives");

  const [tower, setTower] = useState("");
  const [period, setPeriod] = useState("");
  const [status, setStatus] = useState("");
  const [classification, setClassification] = useState("");
  const [bucket, setBucket] = useState("");
  const [explain, setExplain] = useState("");
  const [q, setQ] = useState("");

  const [breaks, setBreaks] = useState<BreakRow[]>([]);
  const [breakTotal, setBreakTotal] = useState(0);
  const [variances, setVariances] = useState<VarianceRow[]>([]);
  const [varianceTotal, setVarianceTotal] = useState(0);

  useEffect(() => {
    void fetch("/api/process-activity/summary")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`activity: HTTP ${r.status}`))))
      .then((body: Summary) => setSummary(body))
      .catch((e) => setError(errText(e)));
    void fetch("/api/process-activity/comparatives")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`comparatives: HTTP ${r.status}`))))
      .then((body: ComparativePayload) => setComparatives(body))
      .catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    if (tab !== "breaks") return;
    const query = new URLSearchParams({ limit: "60" });
    if (tower) query.set("tower", tower);
    if (period) query.set("period", period);
    if (status) query.set("status", status);
    if (classification) query.set("classification", classification);
    if (bucket) query.set("bucket", bucket);
    if (q) query.set("q", q);
    void fetch(`/api/process-activity/breaks?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`breaks: HTTP ${r.status}`))))
      .then((body: { total: number; rows: BreakRow[] }) => {
        setBreaks(body.rows);
        setBreakTotal(body.total);
      })
      .catch((e) => setError(errText(e)));
  }, [tab, tower, period, status, classification, bucket, q]);

  useEffect(() => {
    if (tab !== "variances") return;
    const query = new URLSearchParams({ limit: "60" });
    if (tower) query.set("tower", tower);
    if (explain) query.set("flag", explain);
    if (q) query.set("q", q);
    void fetch(`/api/process-activity/variances?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`variances: HTTP ${r.status}`))))
      .then((body: { total: number; rows: VarianceRow[] }) => {
        setVariances(body.rows);
        setVarianceTotal(body.total);
      })
      .catch((e) => setError(errText(e)));
  }, [tab, tower, explain, q]);

  const towers = useMemo(() => summary?.byTower.slice().sort((a, b) => b.break_value - a.break_value) ?? [], [summary]);

  if (error) return <p className="pv-error">{error}</p>;
  if (!summary || !comparatives) {
    return <p className="pv-skeleton">Reading the reconciliation, variance and comparative data…</p>;
  }

  const totalTowers = towers.reduce(
    (acc, row) => ({
      value: acc.value + row.value_compared,
      breaks: acc.breaks + row.break_value,
      count: acc.count + row.break_count,
      open: acc.open + row.open_exposure,
    }),
    { value: 0, breaks: 0, count: 0, open: 0 },
  );

  return (
    <div className="act">
      <div className="act-strip">
        <span className="act-synth" title={summary.note}>
          synthetic · seed {summary.seed}
        </span>
        <span>
          <b>{summary.totals.lines_compared > 0 ? money(summary.totals.lines_compared) : "—"}</b> compared in {summary.current_period}
        </span>
        <span>
          <b>{summary.totals.breaks}</b> break lines
        </span>
        <span>
          <b>{summary.totals.open_breaks}</b> still open
        </span>
        <span>
          <b>{money(summary.totals.open_exposure)}</b> open exposure
        </span>
        <span>
          <b>{summary.totals.reconciliations_raising}</b> of 321 reconciliations raised something
        </span>
      </div>
      <p className="act-asof">
        {summary.source} · as of {summary.as_of} · {summary.currency}
      </p>

      <div className="act-ageing">
        {summary.ageing.map((row) => (
          <div className="act-bucket" key={row.bucket}>
            <span className="act-bucket-name">{row.bucket} days</span>
            <span className="act-bucket-nums">
              <b>{money(row.exposure)}</b>
              {row.count} open
            </span>
            <span className="act-bar" aria-hidden="true">
              <i style={{ width: `${Math.max(2, Math.round(row.share * 100))}%` }} />
            </span>
          </div>
        ))}
        <div className="act-classes">
          {summary.classifications.map((row) => (
            <span key={row.classification} className={`act-class ${row.classification.replace(" ", "-")}`}>
              {row.classification}: {row.count} · {money(row.exposure)}
            </span>
          ))}
        </div>
      </div>

      <div className="act-days">
        <span className="act-days-label">Open exposure by close day</span>
        {summary.exposureByCloseDay.map((row) => (
          <span className="act-day" key={row.stage} title={`${row.day}: ${row.why}`}>
            <b>{row.stage}</b> {money(row.exposure)}
          </span>
        ))}
      </div>

      <div className="act-filters">
        <button type="button" className={tab === "comparatives" ? "on" : ""} onClick={() => setTab("comparatives")}>
          Comparatives
        </button>
        <button type="button" className={tab === "breaks" ? "on" : ""} onClick={() => setTab("breaks")}>
          Breaks
        </button>
        <button type="button" className={tab === "variances" ? "on" : ""} onClick={() => setTab("variances")}>
          Variances
        </button>

        {tab !== "comparatives" && (
          <select value={tower} onChange={(e) => setTower(e.target.value)} aria-label="Tower">
            <option value="">All towers</option>
            {summary.byTower.map((row) => (
              <option key={row.code} value={row.code}>
                {row.code}
              </option>
            ))}
          </select>
        )}

        {tab === "breaks" && (
          <>
            <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period">
              <option value="">All periods</option>
              {summary.line_level_periods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              <option value="">Any status</option>
              <option value="unresolved">Open and escalated</option>
              <option value="open">Open only</option>
              <option value="escalated">Escalated</option>
              <option value="cleared">Cleared</option>
            </select>
            <select value={classification} onChange={(e) => setClassification(e.target.value)} aria-label="Classification">
              <option value="">Any exception class</option>
              <option value="timing">Timing</option>
              <option value="adjustment required">Adjustment required</option>
              <option value="investigate">Investigate</option>
            </select>
            <select value={bucket} onChange={(e) => setBucket(e.target.value)} aria-label="Ageing">
              <option value="">Any age</option>
              <option value="0-30">0-30 days</option>
              <option value="31-60">31-60 days</option>
              <option value="61-90">61-90 days</option>
              <option value="90+">90+ days</option>
            </select>
          </>
        )}

        {tab === "variances" && (
          <select value={explain} onChange={(e) => setExplain(e.target.value)} aria-label="Explanation">
            <option value="">Any movement</option>
            <option value="explain">Needs an explanation</option>
            <option value="quiet">Inside the band</option>
          </select>
        )}

        {tab !== "comparatives" && (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" />
        )}

        {tab === "breaks" && (
          <span className="act-count">
            {breakTotal} matching · showing {breaks.length}
          </span>
        )}
        {tab === "variances" && (
          <span className="act-count">
            {varianceTotal} matching · showing {variances.length}
          </span>
        )}
        {tab === "comparatives" && <span className="act-count">times the prior quarter, and the same quarter last year</span>}
      </div>

      {tab === "comparatives" && (
        <>
          <div className="act-table-wrap">
            <table className="act-table">
              <caption>
                {summary.current_period}, by tower. Break rate is break value over value compared, in basis points.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Tower</th>
                  <th scope="col" className="r">
                    Compared
                  </th>
                  <th scope="col" className="r">
                    QoQ
                  </th>
                  <th scope="col" className="r">
                    YoY
                  </th>
                  <th scope="col" className="r">
                    Breaks
                  </th>
                  <th scope="col" className="r">
                    Break QoQ
                  </th>
                  <th scope="col" className="r">
                    Break YoY
                  </th>
                  <th scope="col" className="r" title="Break value over value compared, in basis points">
                    bp
                  </th>
                  <th scope="col" className="r">
                    Open
                  </th>
                </tr>
              </thead>
              <tbody>
                {towers.map((row) => {
                  const comparative = comparatives.towers.find((t) => t.code === row.code);
                  return (
                    <tr key={row.code}>
                      <td>
                        <span className="mono">{row.code}</span> {row.tower}
                      </td>
                      <td className="r">{money(row.value_compared)}</td>
                      <td className={`r move ${movementClass(comparative?.qoq_value ?? null)}`}>{pct(comparative?.qoq_value ?? null)}</td>
                      <td className={`r move ${movementClass(comparative?.yoy_value ?? null)}`}>{pct(comparative?.yoy_value ?? null)}</td>
                      <td className="r">{row.break_count}</td>
                      <td className={`r move ${movementClass(comparative?.qoq_break_value ?? null)}`}>
                        {pct(comparative?.qoq_break_value ?? null)}
                      </td>
                      <td className={`r move ${movementClass(comparative?.yoy_break_value ?? null)}`}>
                        {pct(comparative?.yoy_break_value ?? null)}
                      </td>
                      <td className="r">{((row.break_value / row.value_compared) * 10_000).toFixed(2)}</td>
                      <td className="r">{money(row.open_exposure)}</td>
                    </tr>
                  );
                })}
                <tr className="total">
                  <td>Portfolio</td>
                  <td className="r">{money(totalTowers.value)}</td>
                  <td className="r">{pct(comparatives.rows[comparatives.rows.length - 1]?.qoq_value ?? null)}</td>
                  <td className="r">{pct(comparatives.rows[comparatives.rows.length - 1]?.yoy_value ?? null)}</td>
                  <td className="r">{totalTowers.count}</td>
                  <td className="r">{pct(comparatives.rows[comparatives.rows.length - 1]?.qoq_break_value ?? null)}</td>
                  <td className="r">{pct(comparatives.rows[comparatives.rows.length - 1]?.yoy_break_value ?? null)}</td>
                  <td className="r">{((totalTowers.breaks / totalTowers.value) * 10_000).toFixed(2)}</td>
                  <td className="r">{money(totalTowers.open)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="act-table-wrap">
            <table className="act-table">
              <caption>Portfolio by quarter. The last three quarters carry line-level breaks; earlier ones are aggregate.</caption>
              <thead>
                <tr>
                  <th scope="col">Quarter</th>
                  <th scope="col" className="r">
                    Compared
                  </th>
                  <th scope="col" className="r">
                    QoQ
                  </th>
                  <th scope="col" className="r">
                    YoY
                  </th>
                  <th scope="col" className="r">
                    Breaks
                  </th>
                  <th scope="col" className="r">
                    Break $
                  </th>
                  <th scope="col" className="r">
                    Break QoQ
                  </th>
                  <th scope="col" className="r">
                    Break YoY
                  </th>
                  <th scope="col" className="r" title="Break value over value compared, in basis points">
                    bp
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparatives.rows.map((row) => (
                  <tr key={row.period} className={row.period === summary.current_period ? "on" : ""}>
                    <td className="mono">{row.period}</td>
                    <td className="r">{money(row.value_compared)}</td>
                    <td className={`r move ${movementClass(row.qoq_value)}`}>{pct(row.qoq_value)}</td>
                    <td className={`r move ${movementClass(row.yoy_value)}`}>{pct(row.yoy_value)}</td>
                    <td className="r">{row.break_count}</td>
                    <td className="r">{money(row.break_value)}</td>
                    <td className={`r move ${movementClass(row.qoq_break_value)}`}>{pct(row.qoq_break_value)}</td>
                    <td className={`r move ${movementClass(row.yoy_break_value)}`}>{pct(row.yoy_break_value)}</td>
                    <td className="r">{row.break_rate === null ? "—" : (row.break_rate * 10_000).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "breaks" && (
        <div className="act-table-wrap">
          <table className="act-table">
            <caption>
              Break lines, largest difference first. The two sides named are what was compared; the difference is the
              exposure.
            </caption>
            <thead>
              <tr>
                <th scope="col">Break</th>
                <th scope="col">Reconciliation</th>
                <th scope="col">Compared</th>
                <th scope="col" className="r">
                  Side A
                </th>
                <th scope="col" className="r">
                  Side B
                </th>
                <th scope="col" className="r">
                  Difference
                </th>
                <th scope="col">Class</th>
                <th scope="col" className="r">
                  Age
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {breaks.map((row) => (
                <tr
                  key={row.break_id}
                  title={`${row.rec_id} | ${row.tower_code} | ${row.line_key} | raised ${row.raised_on} | ${row.owner} | ${row.root_cause}`}
                >
                  <td className="mono">{row.break_id}</td>
                  <td className="mono">{row.rec_id}</td>
                  <td className="cmp">
                    {row.side_a} vs {row.side_b}
                  </td>
                  <td className="r">{money(row.amount_a)}</td>
                  <td className="r">{money(row.amount_b)}</td>
                  <td className="r strong">{money(row.difference)}</td>
                  <td className={`cls ${row.classification.replace(" ", "-")}`}>{row.classification}</td>
                  <td className="r">
                    {row.age_days}d <span className="muted">{bucketOf(row.age_days)}</span>
                  </td>
                  <td className={`st ${row.status}`}>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "variances" && (
        <div className="act-table-wrap">
          <table className="act-table">
            <caption>
              Variance analyses for {summary.current_period}, against the prior quarter, the same quarter last year and
              plan. A movement outside 5% quarter on quarter or 10% year on year is flagged for explanation.
            </caption>
            <thead>
              <tr>
                <th scope="col">Analysis</th>
                <th scope="col">Tower</th>
                <th scope="col" className="r">
                  Actual
                </th>
                <th scope="col" className="r">
                  Prior qtr
                </th>
                <th scope="col" className="r">
                  QoQ
                </th>
                <th scope="col" className="r">
                  Prior yr
                </th>
                <th scope="col" className="r">
                  YoY
                </th>
                <th scope="col" className="r">
                  vs plan
                </th>
                <th scope="col">Drivers</th>
                <th scope="col">Flag</th>
              </tr>
            </thead>
            <tbody>
              {variances.map((row) => (
                <tr
                  key={row.var_id}
                  title={`${row.var_id} | ${row.variance_type} | ${row.audience} | ${row.owner}`}
                >
                  <td>{row.analysis}</td>
                  <td>{row.tower_code}</td>
                  <td className="r">{money(row.actual)}</td>
                  <td className="r">{money(row.prior_quarter)}</td>
                  <td className={`r move ${movementClass(row.qoq)}`}>{pct(row.qoq)}</td>
                  <td className="r">{money(row.prior_year)}</td>
                  <td className={`r move ${movementClass(row.yoy)}`}>{pct(row.yoy)}</td>
                  <td className={`r move ${movementClass(row.vs_plan)}`}>{pct(row.vs_plan)}</td>
                  <td className="muted">{row.drivers.join(", ")}</td>
                  <td className={row.needs_explanation ? "flag" : "muted"}>{row.needs_explanation ? "explain" : "inside band"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
