/**
 * FIM & lineage > Dataset grid (Rakesh 2026-12-10, "change this to this view": the data catalog and schema-to-ledger
 * drilldown layout). Pure helpers over the Databricks lineage rows: one pipeline stage per lineage column, the
 * stage's distinct values, journal lines and how completely the column is filled, and the hop-by-hop trace of one row.
 */
import type { LineageRow, RowKey } from "./bankingEvents";

export interface PipelineStage {
  key: RowKey;
  label: string;
  /** Distinct values in this column, e.g. 69 business events. */
  values: number;
  /** The value carrying the most journal lines, shown as the stage's dataset. */
  top: string;
  journals: number;
  /** Share of journal lines whose row has this column filled. 1 = fully linked. */
  linked: number;
}

export function pipeline(rows: LineageRow[], stages: { key: RowKey; label: string }[]): PipelineStage[] {
  const total = rows.reduce((s, r) => s + r.journals, 0) || 1;
  return stages.map((s) => {
    const m = new Map<string, number>();
    let filled = 0;
    for (const r of rows) {
      const v = r[s.key];
      if (v === undefined || v === "") continue;
      filled += r.journals;
      m.set(v, (m.get(v) ?? 0) + r.journals);
    }
    const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    return { key: s.key, label: s.label, values: m.size, top: top?.[0] ?? "", journals: filled, linked: filled / total };
  });
}

export interface Hop {
  label: string;
  value: string;
  note: string;
}

/** The trace of one lineage row through every stage, with the posting rule's debit and credit at the rule hop. */
export function traceRow(row: LineageRow, stages: { key: RowKey; label: string }[]): Hop[] {
  return stages.map((s) => ({
    label: s.label,
    value: row[s.key] || "—",
    note: s.key === "fpr" ? `Dr ${row.dr} / Cr ${row.cr}` : s.key === "account_name" ? `GL ${row.account}` : s.key === "event" ? row.arc : s.key === "line" ? row.domain : "",
  }));
}
