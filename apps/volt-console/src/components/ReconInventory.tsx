/**
 * The reconciliations one process carries, each openable to its formula.
 *
 * The inventory in `knowledge/taxonomy/recon_variance.json` holds 321 reconciliations read from the
 * bank's own workbook. A count of them is not evidence; the row is. So each one opens to what it
 * compares, the grain key it matches on, the arithmetic that pattern applies, what a pass looks like,
 * who owns it and which attestation it supports — every field quoted from the workbook, and the
 * arithmetic stated by `reconFormula.ts` rather than inferred from the count.
 *
 * The join is by tower name. Where the workbook's tower names do not include the event's process area,
 * the panel says so and lists the towers the workbook does carry, instead of matching something close
 * and calling it a tie.
 */
import { useEffect, useState } from "react";
import { reconFormula } from "../reconFormula";

interface ReconRow {
  rec_id: string;
  tower: string;
  l2_process: string;
  category: string;
  reconciliation: string;
  side_a_source: string;
  side_b_compared_to: string;
  match_grain_key: string;
  frequency: string;
  "1st_line_owner"?: string;
  reviewer_approver: string;
  requirement_driver: string;
  attestations_supported: string;
  agent_pattern: string;
  pattern_name: string;
  default_tolerance_approach: string;
  priority: string;
}

interface Inventory {
  counts: { reconciliations: number };
  towers: Record<string, number> | Array<{ tower: string; reconciliations: number }>;
}

const towerCount = (towers: Inventory["towers"], name: string): number => {
  if (Array.isArray(towers)) return towers.find((row) => row.tower === name)?.reconciliations ?? 0;
  return towers[name] ?? 0;
};

const towerNames = (towers: Inventory["towers"]): string[] =>
  Array.isArray(towers) ? towers.map((row) => row.tower) : Object.keys(towers);

export function ReconInventory({ l1 }: { l1: string }) {
  const [rows, setRows] = useState<ReconRow[] | null>(null);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [total, setTotal] = useState(0);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let live = true;
    setProblem("");
    setRows(null);
    setTotal(0);
    const read = async () => {
      const [inventoryResponse, rowsResponse] = await Promise.all([
        fetch("/api/taxonomy/recon-variance"),
        fetch(`/api/taxonomy/reconciliations?tower=${encodeURIComponent(l1)}&limit=200`),
      ]);
      if (!live) return;
      if (!inventoryResponse.ok || !rowsResponse.ok) {
        setProblem("The reconciliation inventory could not be read, so no row is shown.");
        return;
      }
      const inventoryBody = (await inventoryResponse.json()) as Inventory;
      const rowsBody = (await rowsResponse.json()) as { total: number; rows: ReconRow[] };
      if (!live) return;
      setInventory(inventoryBody);
      setRows(rowsBody.rows);
      setTotal(rowsBody.total);
    };
    void read().catch(() => live && setProblem("The reconciliation inventory could not be read, so no row is shown."));
    return () => {
      live = false;
    };
  }, [l1]);

  if (problem) return <p className="pv-empty">{problem}</p>;
  if (!rows || !inventory) return <p className="pv-empty">Reading the reconciliation inventory…</p>;

  const all = inventory.counts.reconciliations;
  if (rows.length === 0) {
    const towers = towerNames(inventory.towers);
    return (
      <p className="pv-empty">
        The workbook carries no tower named {l1}, so no reconciliation is claimed for it. The {all} rows it does carry sit in{" "}
        {towers.length} towers: {towers.slice(0, 6).join(", ")}
        {towers.length > 6 ? `, and ${towers.length - 6} more` : ""}.
      </p>
    );
  }

  return (
    <>
      <p className="pv-ev-scope">
        {total} of the {all} reconciliations in the bank&apos;s inventory sit in {l1} ({towerCount(inventory.towers, l1)} by the workbook&apos;s own
        count). Open one for its formula.
      </p>
      <ul className="pv-recon-list">
        {rows.map((row) => {
          const formula = reconFormula(row);
          return (
            <li key={row.rec_id}>
              <details className="pv-recon-row">
                <summary>
                  <span className="pv-recon-id">{row.rec_id}</span>
                  <span className="pv-recon-title">{row.reconciliation}</span>
                  <span className="pv-recon-pattern" title={formula.name}>
                    {row.agent_pattern}
                  </span>
                </summary>
                <dl className="pv-facts">
                  <div>
                    <dt>Compares</dt>
                    <dd>
                      <b>{row.side_a_source}</b> against <b>{row.side_b_compared_to}</b>
                    </dd>
                  </div>
                  <div>
                    <dt>Grain key</dt>
                    <dd>{row.match_grain_key}</dd>
                  </div>
                  <div>
                    <dt>Formula</dt>
                    <dd className="pv-mono">{formula.formula}</dd>
                  </div>
                  <div>
                    <dt>With these sides</dt>
                    <dd>{formula.inWords}</dd>
                  </div>
                  <div>
                    <dt>Reconciled when</dt>
                    <dd>
                      {formula.pass}. The workbook&apos;s tolerance: {row.default_tolerance_approach}.
                    </dd>
                  </div>
                  <div>
                    <dt>Runs</dt>
                    <dd>{row.frequency}</dd>
                  </div>
                  <div>
                    <dt>Owner</dt>
                    <dd>
                      {row["1st_line_owner"] ?? "no first-line owner stated"} · reviewed by {row.reviewer_approver}
                    </dd>
                  </div>
                  <div>
                    <dt>Supports</dt>
                    <dd>
                      {row.attestations_supported || "no attestation named"} · driver: {row.requirement_driver}
                    </dd>
                  </div>
                  <div>
                    <dt>Process</dt>
                    <dd>
                      {row.l2_process} · {row.category} · {row.priority}
                    </dd>
                  </div>
                </dl>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
