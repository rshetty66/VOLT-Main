/**
 * Lineage for one event, from the warehouse's own records.
 *
 * Two kinds of link make up the chain, and the screen must never confuse them:
 *
 *   declared   a registry key: `evt_event_catalogue.fpr_id` is the FIM line, `arc_id` is the rule.
 *              It is true by definition and carries no proof that anything was written.
 *   observed   a column edge in `system.access.column_lineage`: this job, at this time, wrote that
 *              column of that table from this column of this one. That is evidence.
 *
 * So each hop carries whichever of the two applies, and a hop with no observed edge says so in a
 * sentence — "the link is the key, not a recorded write". The alternative, drawing both the same way,
 * is how a lineage diagram becomes decoration.
 *
 * The chain itself is derived, not hard-coded per event: the catalogue row gives the archetype, the
 * FIM line and the source system; the instance and journal hop counts come from `fact_event` and
 * `fact_journal_line` for this event's `event_id`; and the observed edges are read for the tables in
 * the chain, so a new table in the model appears here without an edit.
 */
import { runStatement } from "./warehouse.js";
import { loadLiveSource } from "./liveView.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const registry = (): string => process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry";
const r2r = (): string => process.env.VOLT_DATABRICKS_R2R_SCHEMA?.trim() || "registry_r2r";
const osfi = (): string => process.env.VOLT_DATABRICKS_OSFI_SCHEMA?.trim() || "osfi_banks";

const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const int = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export interface LineageHop {
  id: string;
  layer: "source" | "catalogue" | "engine" | "journal" | "book" | "ledger" | "fim" | "report";
  label: string;
  table: string | null;
  column: string | null;
  value: string;
  /** Column edges the warehouse recorded entering this hop's table from the previous one. */
  observed: { fromTable: string; fromColumn: string; toColumn: string; rows: number }[];
  /** True when the hop rests on a recorded write; false when it rests on a key. */
  evidenced: boolean;
  note: string;
}

export interface LineageGraph {
  event: { evtId: string; prdId: string; accounting: string; archetype: string; sourceSystem: string };
  /**
   * How many of this product's catalogued events actually post. Read so that an event with no
   * journal line can be told apart from a product that posts nothing: the first is one event of
   * twenty-eight, the second is a design-only product, and they are not the same finding.
   */
  coverage: { prdId: string; catalogued: number; posted: number; example: string | null };
  hops: LineageHop[];
  observed: { source: string; sourceColumn: string; target: string; targetColumn: string; rows: number }[];
  lastObserved: string | null;
  /** The chain written out in sentences, each clause taken from a field above. */
  narrative: string[];
  statements: { what: string; sql: string; rows: number; ms: number }[];
  error: string | null;
}

const query = async (
  collected: LineageGraph["statements"],
  what: string,
  sql: string,
  limit = 200,
): Promise<Record<string, unknown>[]> => {
  const result = await runStatement(sql, limit);
  if (result.mode !== "live") throw new Error(`${what}: ${result.reason}`);
  collected.push({ what, sql, rows: result.rows.length, ms: result.duration_ms });
  return result.rows;
};

export async function eventLineage(rawEvtId: string): Promise<LineageGraph | { error: string; status: number }> {
  const evtId = rawEvtId.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,24}$/.test(evtId)) return { error: `"${rawEvtId}" is not an event id`, status: 400 };

  const source = await loadLiveSource();
  const row = source.events.find((candidate) => str(candidate.evt_id).toUpperCase() === evtId);
  if (!row) return { error: `no event ${evtId} in the warehouse catalogue`, status: 404 };

  const c = `${catalog()}.${registry()}`;
  const book = `${catalog()}.${r2r()}`;
  const reports = `${catalog()}.${osfi()}`;
  const archetype = str(row.arc_id);
  const fprId = str(row.fpr_id);
  const problems: string[] = [];
  const statements: LineageGraph["statements"] = [];

  // The instance and its journal, counted rather than assumed: an event with no journal line is a
  // different story from one with twelve, and the chain has to say which it is.
  const eventRows = await query(
    statements,
    "the event instance",
    `SELECT event_id, count(*) AS rows FROM ${c}.fact_event WHERE evt_id = '${evtId}' GROUP BY event_id`,
    5,
  ).catch((failure: Error) => {
    problems.push(failure.message);
    return [] as Record<string, unknown>[];
  });
  const eventIds = eventRows.map((entry) => str(entry.event_id)).filter(Boolean);

  const journalRows =
    eventIds.length > 0
      ? await query(
          statements,
          "the journal lines for this event",
          `SELECT count(*) AS lines,
                  count(DISTINCT journal_id) AS journals,
                  sum(CASE WHEN dr_cr = 'DR' THEN amount_minor ELSE 0 END) AS dr,
                  sum(CASE WHEN dr_cr = 'CR' THEN amount_minor ELSE 0 END) AS cr
             FROM ${c}.fact_journal_line
            WHERE event_id IN (${eventIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(", ")})`,
          5,
        ).catch((failure: Error) => {
          problems.push(failure.message);
          return [] as Record<string, unknown>[];
        })
      : [];

  const journalLines = int(journalRows[0]?.lines);
  const journals = int(journalRows[0]?.journals);
  const dr = int(journalRows[0]?.dr);
  const cr = int(journalRows[0]?.cr);

  // Read against `fact_journal_line` alone, keyed by the product prefix of `event_id`, so this
  // statement never touches the instance table the earlier reads already went to.
  const prdId = str(row.prd_id);
  const safePrd = /^[A-Z0-9-]{3,24}$/.test(prdId) ? prdId : "";
  const coverageRows = safePrd
    ? await query(
        statements,
        "how much of this product posts",
        `SELECT count(DISTINCT regexp_extract(event_id, '(EVT-[0-9]+)', 1)) AS posted,
                min(regexp_extract(event_id, '(EVT-[0-9]+)', 1)) AS example
           FROM ${c}.fact_journal_line
          WHERE event_id LIKE '${safePrd}-%'`,
        5,
      ).catch((failure: Error) => {
        problems.push(failure.message);
        return [] as Record<string, unknown>[];
      })
    : [];
  const postedInProduct = int(coverageRows[0]?.posted);
  const postedExample = str(coverageRows[0]?.example);
  const cataloguedInProduct = safePrd ? source.events.filter((entry) => str(entry.prd_id) === safePrd).length : 0;

  const chainTables = [
    `${c}.evt_event_catalogue`,
    `${c}.fact_event`,
    `${c}.fact_journal_line`,
    `${book}.journal_entry_line`,
    `${c}.coa_account`,
    `${c}.fpr_finance_taxonomy`,
    `${reports}.fact_return_value`,
  ];
  const list = chainTables.map((table) => `'${table}'`).join(", ");
  const edgeRows = await query(
    statements,
    "the column edges the warehouse recorded",
    `SELECT source_table_full_name AS src, source_column_name AS sc, target_table_full_name AS tgt, target_column_name AS tc, count(*) AS n, max(event_time) AS last_seen
       FROM system.access.column_lineage
      WHERE source_column_name IS NOT NULL
        AND (source_table_full_name IN (${list}) OR target_table_full_name IN (${list}))
      GROUP BY 1,2,3,4
      ORDER BY n DESC
      LIMIT 60`,
    60,
  ).catch((failure: Error) => {
    problems.push(failure.message);
    return [] as Record<string, unknown>[];
  });

  const observed = edgeRows.map((edge) => ({
    source: str(edge.src),
    sourceColumn: str(edge.sc),
    target: str(edge.tgt),
    targetColumn: str(edge.tc),
    rows: int(edge.n),
  }));
  const lastObserved = edgeRows.reduce<string | null>((latest, edge) => {
    const value = str(edge.last_seen);
    if (!value) return latest;
    return !latest || value > latest ? value : latest;
  }, null);

  const into = (table: string) =>
    observed
      .filter((edge) => edge.target === table)
      .slice(0, 6)
      .map((edge) => ({ fromTable: edge.source, fromColumn: edge.sourceColumn, toColumn: edge.targetColumn, rows: edge.rows }));

  const hops: LineageHop[] = [
    {
      id: "source",
      layer: "source",
      label: "Source system",
      table: null,
      column: null,
      value: str(row.primary_system) || "unassigned",
      observed: [],
      evidenced: false,
      note: "the system of record that captured the transaction, as the catalogue records it",
    },
    {
      id: "catalogue",
      layer: "catalogue",
      label: "Contract & event definition",
      table: `${c}.evt_event_catalogue`,
      column: "evt_id",
      value: evtId,
      observed: into(`${c}.evt_event_catalogue`),
      evidenced: into(`${c}.evt_event_catalogue`).length > 0,
      note: `${str(row.transaction_event)} → ${str(row.accounting_event)}, FIM line ${fprId || "none"}, archetype ${archetype || "none"}`,
    },
    {
      id: "instance",
      layer: "engine",
      label: "Event instance",
      table: `${c}.fact_event`,
      column: "evt_id",
      value: eventIds.length > 0 ? `${eventIds.length} event id${eventIds.length === 1 ? "" : "s"}` : "no instance",
      observed: into(`${c}.fact_event`),
      evidenced: into(`${c}.fact_event`).length > 0,
      note:
        eventIds.length > 0
          ? `the instance rows the engine wrote for this event${eventIds.length > 0 ? ` (${eventIds[0]}${eventIds.length > 1 ? " and others" : ""})` : ""}`
          : "the catalogue defines the event and no instance row has been written, so nothing can post",
    },
    {
      id: "journal",
      layer: "journal",
      label: "Journal lines",
      table: `${c}.fact_journal_line`,
      column: "event_id",
      value: journalLines > 0 ? `${journalLines} lines, ${journals} journals` : "no line",
      observed: into(`${c}.fact_journal_line`),
      evidenced: into(`${c}.fact_journal_line`).length > 0,
      note:
        journalLines > 0
          ? `Dr ${dr.toLocaleString()} against Cr ${cr.toLocaleString()} — ${dr === cr ? "balanced" : "not balanced"}`
          : `no journal line carries this event's id, so this event is defined and not posted${
              postedInProduct > 0
                ? `. The product does post: ${postedInProduct} of ${safePrd}'s ${cataloguedInProduct} catalogued events have lines, ${postedExample} among them`
                : `, and no ${safePrd || "product"} event posts at all`
            }`,
    },
    {
      id: "book",
      layer: "book",
      label: "Book line",
      table: `${book}.journal_entry_line`,
      column: "journal_entry_id",
      value: `${into(`${book}.journal_entry_line`).length} column mapping${
        into(`${book}.journal_entry_line`).length === 1 ? "" : "s"
      }`,
      observed: into(`${book}.journal_entry_line`),
      evidenced: into(`${book}.journal_entry_line`).length > 0,
      note: "the warehouse's own record of which column of the line table was written from which column here; the journal_entry_id that carries the link is a registry key, not a write",
    },
    {
      id: "ledger",
      layer: "ledger",
      label: "Ledger account",
      table: `${c}.coa_account`,
      column: "account_code",
      value: `${str(row.debit_account) || "—"} / ${str(row.credit_account) || "—"}`,
      observed: into(`${c}.coa_account`),
      evidenced: into(`${c}.coa_account`).length > 0,
      note: `${str(row.debit_account_name) || "no debit account name"} · ${str(row.credit_account_name) || "no credit account name"}`,
    },
    {
      id: "fim",
      layer: "fim",
      label: "FIM line",
      table: `${c}.fpr_finance_taxonomy`,
      column: "fpr_id",
      value: fprId || "none",
      observed: into(`${c}.fpr_finance_taxonomy`),
      evidenced: into(`${c}.fpr_finance_taxonomy`).length > 0,
      note: `${str(row.l1) || "unclassified"} › ${str(row.l2)} › ${str(row.l3)}`,
    },
    {
      id: "report",
      layer: "report",
      label: "Reporting",
      table: `${reports}.fact_return_value`,
      column: "cell_id",
      value: str(row.reg_reports_feeds) ? "1 regulatory feed" : "no regulatory feed named",
      observed: into(`${reports}.fact_return_value`),
      evidenced: into(`${reports}.fact_return_value`).length > 0,
      note: str(row.reg_reports_feeds) || "the catalogue names no return this event feeds",
    },
  ];

  /** The chain in words: each clause reads a field above, so the text cannot drift from the drawing. */
  const narrative: string[] = [];
  const evidenced = hops.filter((hop) => hop.evidenced).length;
  narrative.push(
    `${evtId} starts in ${hops[0].value} and is defined at ${hops[1].table} on ${hops[1].column}. Its journal is ${
      journalLines > 0 ? `${journalLines} lines across ${journals} journals` : "absent"
    }${journalLines > 0 ? `, and they ${dr === cr ? "balance" : "do not balance"}` : ""}.`,
  );
  narrative.push(
    `${evidenced} of the ${hops.length} hops carry a column edge recorded in system.access.column_lineage${
      lastObserved ? `, the latest at ${lastObserved}` : ""
    }. The rest are registry keys: they say how the model is meant to fit, not that a write happened.`,
  );
  const firstObserved = hops.find((hop) => hop.observed.length > 0);
  if (firstObserved) {
    const example = firstObserved.observed[0];
    narrative.push(
      `The first recorded write is into ${firstObserved.table}: ${example.fromTable}.${example.fromColumn} → ${example.toColumn} (${example.rows} recorded edge${example.rows === 1 ? "" : "s"}).`,
    );
  } else {
    narrative.push("No column edge was recorded for any table in this chain, so every link shown is a declared key rather than an observed write.");
  }
  if (journalLines === 0) {
    narrative.push(
      `Because no journal line carries this event, the book, ledger, FIM and reporting hops carry keys only — the event is designed and not posted.${
        postedInProduct > 0
          ? ` That is this event and not this product: ${postedInProduct} of ${safePrd}'s ${cataloguedInProduct} catalogued events have journal lines, for example ${postedExample}.`
          : ""
      }`,
    );
  }
  for (const problem of problems) narrative.push(`One read failed: ${problem}`);

  return {
    event: {
      evtId,
      prdId: str(row.prd_id),
      accounting: str(row.accounting_event),
      archetype,
      sourceSystem: str(row.primary_system),
    },
    coverage: {
      prdId: safePrd,
      catalogued: cataloguedInProduct,
      posted: postedInProduct,
      example: postedExample || null,
    },
    hops,
    observed,
    lastObserved,
    narrative,
    statements,
    error: problems.length > 0 ? problems.join("; ") : null,
  };
}

/**
 * The route body, kept here so the Express layer stays a line long.
 *
 * It returns the error as a value rather than throwing, so the route can answer 400 for a malformed id
 * and 404 for an id the catalogue does not hold, which are different things to a reader.
 */
export const lineageFor = (evtId: string): Promise<LineageGraph | { error: string; status: number }> => eventLineage(evtId);
