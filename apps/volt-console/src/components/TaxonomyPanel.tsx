import { useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import { CloseCalendarConfig } from "./CloseCalendarConfig";

/**
 * Reconciliation and variance inventory, and the close calendar proposed from it.
 *
 * Everything here is a read of docs/business/GSIB_Master RECVARIANCE_INVENTORY_Taxonomy.xlsx
 * through /api/taxonomy/*: 321 reconciliations, 135 variance analyses, 44 attestations.
 * Each row is a candidate agent configuration, so the table is the agent catalogue as
 * much as it is an inventory. The close days are derived by a stated rule, not read from
 * the workbook, and the header says so.
 */

interface ReconRow {
  rec_id: string;
  tower_code: string;
  l2_process: string;
  category: string;
  reconciliation: string;
  agent_pattern: string;
  priority: string;
  frequency: string;
  basis: string;
  "1st_line_owner": string;
  attestations_supported: string;
}

interface VarianceRow {
  var_id: string;
  tower_code: string;
  l2_process: string;
  variance_type: string;
  variance_analysis: string;
  agent_pattern: string;
  frequency: string;
  basis: string;
  owner: string;
}

interface Summary {
  counts: { reconciliations: number; variances: number; attestations: number; processes: number; sources: number; towers: number; categories: number };
  facets: { towers: string[]; categories: string[]; priorities: string[]; varianceTypes: string[] };
  calendar: {
    proposed: boolean;
    rule: string;
    stages: {
      stage: string;
      day: string;
      note: string;
      reconciliations: number;
      variances: number;
      p1: number;
      examples: Array<{ id: string; name: string; tower: string; priority: string }>;
    }[];
  };
  as_of: string;
  source: string;
}

export function TaxonomyPanel() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"recons" | "variances">("recons");
  const [tower, setTower] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [varianceType, setVarianceType] = useState("");
  const [q, setQ] = useState("");
  const [recons, setRecons] = useState<ReconRow[]>([]);
  const [variances, setVariances] = useState<VarianceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [calendarConfigured, setCalendarConfigured] = useState(false);

  useEffect(() => {
    void fetch("/api/taxonomy/recon-variance")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`taxonomy: HTTP ${r.status}`))))
      .then((body: Summary) => setSummary(body))
      .catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    void fetch("/api/close/calendar")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`calendar: HTTP ${r.status}`))))
      .then((body: { mode?: string }) => setCalendarConfigured(body.mode === "configured"))
      .catch(() => setCalendarConfigured(false));
  }, []);

  useEffect(() => {
    const query = new URLSearchParams({ limit: "60" });
    if (tower) query.set("tower", tower);
    if (q) query.set("q", q);
    if (mode === "recons") {
      if (category) query.set("category", category);
      if (priority) query.set("priority", priority);
      void fetch(`/api/taxonomy/reconciliations?${query}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`reconciliations: HTTP ${r.status}`))))
        .then((body: { total: number; rows: ReconRow[] }) => {
          setRecons(body.rows);
          setTotal(body.total);
        })
        .catch((e) => setError(errText(e)));
      return;
    }
    if (varianceType) query.set("type", varianceType);
    void fetch(`/api/taxonomy/variances?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`variances: HTTP ${r.status}`))))
      .then((body: { total: number; rows: VarianceRow[] }) => {
        setVariances(body.rows);
        setTotal(body.total);
      })
      .catch((e) => setError(errText(e)));
  }, [mode, tower, category, priority, varianceType, q]);

  const stages = useMemo(() => summary?.calendar.stages ?? [], [summary]);

  if (error) return <p className="pv-error">{error}</p>;
  if (!summary) return <p className="pv-skeleton">Reading the reconciliation and variance inventory…</p>;

  return (
    <div className="tx">
      <div className="tx-strip">
        <span>
          <b>{summary.counts.reconciliations}</b> reconciliations
        </span>
        <span>
          <b>{summary.counts.variances}</b> variance analyses
        </span>
        <span>
          <b>{summary.counts.attestations}</b> attestations
        </span>
        <span>
          <b>{summary.counts.processes}</b> processes
        </span>
        <span>
          <b>{summary.counts.sources}</b> regulatory sources
        </span>
        <span className="tx-src">
          {summary.source} · as of {summary.as_of}
        </span>
      </div>

      <h3 className="tx-head">
        Close calendar{" "}
        <span className="pv-proof defined">{calendarConfigured ? "configured" : "proposed"}</span>
      </h3>
      <p className="tx-rule">{summary.calendar.rule}</p>
      <CloseCalendarConfig onConfigured={() => setCalendarConfigured(true)} />
      <div className="tx-calendar">
        {stages.map((stage) => (
          <div className="tx-day" key={stage.stage}>
            <span className="tx-day-id">{stage.stage}</span>
            <span className="tx-day-day">{stage.day}</span>
            <span className="tx-day-nums">
              <b>{stage.reconciliations}</b> recons
              <b>{stage.variances}</b> variances
            </span>
            <span className="tx-day-p1">{stage.p1} P1</span>
            <span className="tx-day-eg" title={stage.examples.map((e) => `${e.id} · ${e.name}`).join("\n")}>
              {stage.examples
                .slice(0, 2)
                .map((e) => e.id)
                .join(" · ") || "no reconciliation listed"}
            </span>
            <span className="tx-day-note">{stage.note}</span>
          </div>
        ))}
      </div>

      <h3 className="tx-head">Inventory</h3>
      <div className="tx-filters">
        <button type="button" className={mode === "recons" ? "on" : ""} onClick={() => setMode("recons")}>
          Reconciliations
        </button>
        <button type="button" className={mode === "variances" ? "on" : ""} onClick={() => setMode("variances")}>
          Variances
        </button>
        <select value={tower} onChange={(e) => setTower(e.target.value)} aria-label="Tower">
          <option value="">All towers</option>
          {summary.facets.towers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {mode === "recons" && (
          <>
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              <option value="">All categories</option>
              {summary.facets.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priority">
              <option value="">All priorities</option>
              {summary.facets.priorities.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </>
        )}
        {mode === "variances" && (
          <select value={varianceType} onChange={(e) => setVarianceType(e.target.value)} aria-label="Variance type">
            <option value="">All variance types</option>
            {summary.facets.varianceTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the inventory" aria-label="Search" />
        <span className="tx-count">
          {total} matching · showing {mode === "recons" ? recons.length : variances.length}
        </span>
      </div>

      <div className="tx-table-wrap">
        <table className="tx-table">
          <thead>
            {mode === "recons" ? (
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Reconciliation</th>
                <th scope="col">Tower</th>
                <th scope="col">Category</th>
                <th scope="col">Pattern</th>
                <th scope="col">Owner</th>
                <th scope="col">Freq</th>
                <th scope="col">P</th>
              </tr>
            ) : (
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Variance analysis</th>
                <th scope="col">Tower</th>
                <th scope="col">Type</th>
                <th scope="col">Basis</th>
                <th scope="col">Owner</th>
                <th scope="col">Freq</th>
              </tr>
            )}
          </thead>
          <tbody>
            {mode === "recons"
              ? recons.map((row) => (
                  <tr key={row.rec_id}>
                    <td className="mono">{row.rec_id}</td>
                    <td title={row.reconciliation}>{row.reconciliation}</td>
                    <td>{row.tower_code}</td>
                    <td title={row.category}>{row.category}</td>
                    <td className="mono">{row.agent_pattern}</td>
                    <td title={row["1st_line_owner"]}>{row["1st_line_owner"]}</td>
                    <td>{row.frequency}</td>
                    <td className={`prio ${row.priority.toLowerCase()}`}>{row.priority}</td>
                  </tr>
                ))
              : variances.map((row) => (
                  <tr key={row.var_id}>
                    <td className="mono">{row.var_id}</td>
                    <td title={row.variance_analysis}>{row.variance_analysis}</td>
                    <td>{row.tower_code}</td>
                    <td title={row.variance_type}>{row.variance_type}</td>
                    <td className="mono">{row.basis}</td>
                    <td title={row.owner}>{row.owner}</td>
                    <td>{row.frequency}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
