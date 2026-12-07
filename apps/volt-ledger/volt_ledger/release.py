"""The outward write: an approved adjustment becomes journals in Databricks.

Kept apart from the approval chain on purpose. The chain decides whether an
adjustment may leave the building; this module decides how, and it is written so
that the statements can be inspected without a warehouse.

The write is fast on purpose: journals and the adjustment row only. Reconciling
the trial balance is a separate step (`reconcile`), because a release should not
pay for a table rebuild and a reviewer should be able to see that a rebuild is
owed rather than assume one happened.

Two properties matter more than anything else here:

  * Idempotent by adjustment id. The journal's subledger_transaction_reference
    carries the adj_id, so a retried release finds the entry it already wrote and
    returns it rather than posting twice.
  * A release is all or nothing in effect. Databricks has no transaction across
    statements, so the write is verified afterwards and a failure (or a client
    that walks away mid-write) triggers a compensating delete. A journal header
    with no lines is worse than no journal at all.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Sequence

from .adjustments import AdjRequest


class ReleaseError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code


@dataclass(frozen=True)
class Statement:
    sql: str
    params: tuple = ()


Executor = Callable[[Statement], list[tuple]]

CATALOG = "workspace"
R2R = f"{CATALOG}.registry_r2r"
CLOSE = f"{CATALOG}.registry_close"

ENTITY_CODE = {"entity": "legal_entity_code"}


def _q(value: object) -> str:
    """A literal for the parts of the SQL that cannot be parameterised (identifiers we chose)."""
    return str(value).replace("'", "''")


def describe(request: AdjRequest) -> str:
    first = request.lines[0]
    return f"{request.reason_code} {request.product} {request.period}: {first.account} ..."


def existing_journal(request: AdjRequest) -> Statement:
    return Statement(
        f"SELECT journal_entry_id FROM {R2R}.journal_entry "
        f"WHERE subledger_transaction_reference = ? LIMIT 1", (request.adj_id,))


def lookups(request: AdjRequest) -> list[Statement]:
    periods = sorted({request.period})
    entities = sorted({line.entity for line in request.lines})
    accounts = sorted({line.account for line in request.lines})
    return [
        Statement(f"SELECT period_name, accounting_period_id, period_end_date "
                  f"FROM {R2R}.accounting_period WHERE period_name IN "
                  f"({', '.join('?' for _ in periods)})", tuple(periods)),
        Statement(f"SELECT legal_entity_code, legal_entity_id FROM {R2R}.legal_entity WHERE legal_entity_code IN "
                  f"({', '.join('?' for _ in entities)})", tuple(entities)),
        # Account ids are resolved here rather than in the INSERT: Databricks
        # refuses a scalar subquery in a VALUES clause.
        Statement(f"SELECT account_code, min(gl_account_id) FROM {R2R}.gl_account "
                  f"WHERE account_code IN ({', '.join('?' for _ in accounts)}) "
                  f"GROUP BY account_code", tuple(accounts)),
    ]


def centres(request: AdjRequest) -> Statement:
    """The cost and profit centre each line inherits.

    A posted line with no cost centre drops out of management reporting, so the
    warehouse refuses one. An adjustment has no instrument to read a dimension
    from, and the preparer does not declare one; the dominant posting on the
    account being corrected is the measured answer, and it keeps the line on the
    same grain as the balance it adjusts.
    """
    accounts = sorted({line.account for line in request.lines})
    return Statement(f"""
      SELECT account_code, cost_center_id, profit_center_id FROM (
        SELECT account_code, cost_center_id, profit_center_id,
               row_number() OVER (PARTITION BY account_code
                                  ORDER BY n DESC, cost_center_id) AS rn
        FROM (SELECT account_code, cost_center_id, profit_center_id, count(*) AS n
              FROM {R2R}.journal_entry_line
              WHERE cost_center_id IS NOT NULL AND profit_center_id IS NOT NULL
                AND account_code IN ({', '.join('?' for _ in accounts)})
              GROUP BY 1, 2, 3))
      WHERE rn = 1""", tuple(accounts))


def plan(request: AdjRequest, *, period_id: int, period_end: str, entity_ids: dict[str, int],
         account_ids: dict[str, int], centres_of: dict[str, tuple[int, int]],
         journal_id: int, first_line_id: int) -> list[Statement]:
    """The writes, in order, once the ids are known. Pure: no database needed."""
    total = sum(line.debit_minor for line in request.lines) / 100
    lines = list(request.lines)

    statements: list[Statement] = [Statement(
        f"INSERT INTO {R2R}.journal_entry (journal_entry_id, accounting_period_id, legal_entity_id, "
        f"journal_number, journal_source, journal_category, journal_entry_description, accounting_date, "
        f"posting_date, functional_currency_code, functional_total_debit_amount, "
        f"functional_total_credit_amount, posting_status, approval_status, batch_name, "
        f"subledger_source_system, subledger_transaction_reference, intercompany_indicator, "
        f"reversal_indicator, statistical_indicator) "
        f"VALUES (?, ?, ?, ?, 'ADJUSTMENT', ?, ?, ?, ?, ?, ?, ?, 'POSTED', 'APPROVED', ?, "
        f"'Adjustment', ?, false, ?, false)",
        (journal_id, period_id, entity_ids[lines[0].entity], request.adj_id,
         request.arc_id or "GL_ADJ", describe(request), period_end, period_end, request.currency,
         total, total, request.prepared_by, request.adj_id,
         request.reverses is not None))]

    for number, line in enumerate(lines, start=1):
        cost_center_id, profit_center_id = centres_of[line.account]
        statements.append(Statement(
            f"INSERT INTO {R2R}.journal_entry_line (journal_entry_line_id, journal_entry_id, line_number, "
            f"gl_account_id, accounting_period_id, cost_center_id, profit_center_id, account_code, "
            f"debit_amount, credit_amount, functional_currency_code, business_segment_code, product_code, "
            f"geography_code, project_code, intercompany_entity_code, tax_code, source_system_code, "
            f"subledger_type, posting_date, posting_status) "
            f"VALUES (?, ?, ?, ?, ?, ?, ?, ?, "
            f"?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, 'Adjustment', 'adj', ?, 'POSTED')",
            (first_line_id + number - 1, journal_id, number, account_ids[line.account], period_id,
             cost_center_id, profit_center_id, line.account,
             line.debit_minor / 100, line.credit_minor / 100, request.currency,
             line.segment, line.product, period_end)))

    if request.level == "instrument":
        statements.append(Statement(
            f"INSERT INTO {CLOSE}.fact_instrument_adjustment (adjustment_id, period_name, instrument_id, "
            f"account_code, amount, reason, prepared_by, approved_by, status, reversal_of) "
            f"VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RELEASED', ?)",
            (request.adj_id, request.period, request.instrument_id, lines[0].account, total,
             request.reason_code, request.prepared_by, request.approved_by, request.reverses)))

    return statements


def next_ids(executor: Executor) -> tuple[int, int]:
    journal = executor(Statement(f"SELECT coalesce(max(journal_entry_id), 0) FROM {R2R}.journal_entry"))
    line = executor(Statement(
        f"SELECT coalesce(max(journal_entry_line_id), 0) FROM {R2R}.journal_entry_line"))
    if not journal or not line:
        raise ReleaseError("no_ids", "could not read the next journal id")
    return int(journal[0][0]) + 1, int(line[0][0]) + 1


def release_to_databricks(request: AdjRequest, executor: Executor) -> str:
    """Writes one approved request. Returns the journal reference it created or found."""
    found = executor(existing_journal(request))
    if found:
        return f"JE-{found[0][0]}"

    periods = executor(lookups(request)[0])
    if not periods:
        raise ReleaseError("no_period", f"period {request.period} is not in the accounting calendar")
    period_id, period_end = int(periods[0][1]), periods[0][2]

    entities = executor(lookups(request)[1])
    entity_ids = {row[0]: int(row[1]) for row in entities}
    missing = sorted({line.entity for line in request.lines} - set(entity_ids))
    if missing:
        raise ReleaseError("no_entity", f"entity {', '.join(missing)} is not in the ledger")

    accounts = executor(lookups(request)[2])
    account_ids = {row[0]: int(row[1]) for row in accounts}
    unknown = sorted({line.account for line in request.lines} - set(account_ids))
    if unknown:
        raise ReleaseError("no_account", f"account {', '.join(unknown)} is not in the chart of accounts")

    inherited = executor(centres(request))
    centres_of = {row[0]: (int(row[1]), int(row[2])) for row in inherited}
    undimensioned = sorted({line.account for line in request.lines} - set(centres_of))
    if undimensioned:
        raise ReleaseError(
            "no_dimension",
            f"account {', '.join(undimensioned)} has no posting to inherit a cost centre from")

    journal_id, first_line_id = next_ids(executor)
    statements = plan(request, period_id=period_id, period_end=period_end,
                      entity_ids=entity_ids, account_ids=account_ids, centres_of=centres_of,
                      journal_id=journal_id, first_line_id=first_line_id)
    try:
        for statement in statements:
            executor(statement)
        written = executor(Statement(
            f"SELECT count(*) FROM {R2R}.journal_entry_line WHERE journal_entry_id = ?",
            (journal_id,)))
        if not written or int(written[0][0]) != len(request.lines):
            raise ReleaseError("partial_write", f"journal {journal_id} carries the wrong number of lines")
    except BaseException:
        # Compensation, not a transaction: Databricks cannot roll back across
        # statements, so we remove what this attempt wrote and re-raise.
        try:
            executor(Statement(f"DELETE FROM {R2R}.journal_entry_line WHERE journal_entry_id = ?",
                               (journal_id,)))
            executor(Statement(
                f"DELETE FROM {R2R}.journal_entry WHERE journal_entry_id = ? "
                f"AND subledger_transaction_reference = ?", (journal_id, request.adj_id)))
        finally:
            pass
        raise
    return f"JE-{journal_id}"


def reconcile(entity_id: int, currency: str = "CAD") -> Statement:
    """The trial-balance rebuild a release makes necessary. Run once, after a batch."""
    return Statement(f"""
      CREATE OR REPLACE TABLE {R2R}.trial_balance AS
      WITH agg AS (
        SELECT l.accounting_period_id, l.account_code,
               min(l.gl_account_id) AS gl_account_id,
               max_by(l.cost_center_id, 1) AS cost_center_id,
               max_by(l.profit_center_id, 1) AS profit_center_id,
               sum(coalesce(l.debit_amount,0)) AS dr,
               sum(coalesce(l.credit_amount,0)) AS cr
        FROM {R2R}.journal_entry_line l
        GROUP BY 1,2)
      SELECT row_number() OVER (ORDER BY accounting_period_id, account_code) AS trial_balance_id,
             accounting_period_id, {entity_id} AS legal_entity_id,
             gl_account_id, account_code, cost_center_id, profit_center_id,
             0.0 AS opening_balance_debit, 0.0 AS opening_balance_credit,
             dr AS period_debit_activity, cr AS period_credit_activity,
             dr AS closing_balance_debit, cr AS closing_balance_credit,
             '{_q(currency)}' AS functional_currency_code,
             'UNRECONCILED' AS reconciliation_status, 'FINAL' AS balance_status,
             current_timestamp() AS extraction_timestamp
      FROM agg""")


def subledger() -> Statement:
    """The source-system cut of the same lines, rebuilt with the trial balance.

    A released adjustment introduces a source system the ledger did not have, so
    the cut cannot be left describing an earlier ledger.
    """
    return Statement(f"""
      CREATE OR REPLACE TABLE {R2R}.subledger AS
      WITH agg AS (
        SELECT accounting_period_id, source_system_code,
               sum(coalesce(debit_amount, 0))  AS dr,
               sum(coalesce(credit_amount, 0)) AS cr
        FROM {R2R}.journal_entry_line
        GROUP BY 1, 2)
      SELECT row_number() OVER (ORDER BY accounting_period_id, source_system_code) AS subledger_id,
             accounting_period_id,
             (SELECT min(legal_entity_id) FROM {R2R}.legal_entity
               WHERE reporting_currency_code = 'CAD') AS legal_entity_id,
             upper(substring(source_system_code, 1, 6)) AS subledger_code,
             source_system_code AS subledger_name,
             'SYSTEM' AS subledger_type,
             source_system_code,
             source_system_code AS source_system_name,
             cast(cr - dr AS decimal(18,2)) AS balance_amount,
             cast(cr - dr AS decimal(18,2)) AS gl_posted_balance_amount,
             cast(0 AS decimal(18,2)) AS variance_amount,
             'OPEN' AS reconciliation_status,
             'DAILY' AS posting_frequency,
             true AS active_flag
      FROM agg""")


def reconcile_ledger(executor: Executor, entity_id: int, currency: str = "CAD") -> None:
    executor(reconcile(entity_id, currency))
    executor(subledger())
