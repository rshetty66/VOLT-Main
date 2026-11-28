"""SQL safety guard.

The LLM may only produce a structured query plan referencing named,
allowlisted templates. Even so, any SQL string is checked here before
execution. Defense in depth: template allowlist + statement checks + row
limit + read-only connection.
"""
from __future__ import annotations

import re

# Allowlisted templates. The chat layer may reference these by name and bind
# parameters; it may never pass raw SQL.
QUERY_TEMPLATES: dict[str, str] = {
    "gl_balance_by_period": """
        SELECT period_id, account_id, SUM(amount) AS amount
        FROM fact_gl_balance WHERE period_id = ? AND entity_id = ?
        GROUP BY period_id, account_id ORDER BY account_id""",
    "journals_by_period": """
        SELECT journal_id, entity_id, source_system, journal_category,
               status, late_flag, missing_mapping
        FROM fact_journal_header WHERE period_id = ? ORDER BY journal_id""",
    "journal_lines": """
        SELECT l.line_id, l.journal_id, l.account_id, a.account_name,
               l.dr_cr, l.amount
        FROM fact_journal_line l JOIN dim_account a ON a.account_id = l.account_id
        WHERE l.journal_id = ?""",
    "events_by_contract": """
        SELECT event_id, contract_id, event_type, event_period, amount,
               source_system
        FROM fact_business_event WHERE contract_id = ? ORDER BY event_id""",
    "recon_breaks_by_period": """
        SELECT recon_id, recon_type, account_id, age_days, root_cause,
               evidence_status
        FROM fact_recon_item WHERE period_id = ? AND status = 'break'
        ORDER BY age_days DESC""",
    "variance_by_period": """
        SELECT period_id, bu_id, scenario, SUM(revenue) AS revenue,
               SUM(expense) AS expense
        FROM fact_budget WHERE period_id = ? GROUP BY period_id, bu_id, scenario""",
    "ecl_by_period": """
        SELECT stage, COUNT(*) AS exposures, SUM(ecl) AS ecl,
               SUM(overlay_amount) AS overlay
        FROM fact_ecl_exposure WHERE as_of_period = ? GROUP BY stage""",
    "knowledge_search": """
        SELECT item_id, item_type, title, source_org, source_url, jurisdiction,
               applicability, approval_status, effective_from, version,
               confidentiality, implementation_status
        FROM knowledge_item
        WHERE lower(title) LIKE ? OR lower(applicability) LIKE ?
        ORDER BY item_id""",
    "controls_by_process": """
        SELECT control_id, process, control_objective, risk, assertion,
               key_flag, nature, frequency, owner, test_procedure, status
        FROM control_item WHERE lower(process) LIKE ?""",
    "products": "SELECT product_id, product_name, product_type FROM dim_product ORDER BY product_id",
    "entities": "SELECT entity_id, entity_name, country, functional_currency FROM dim_legal_entity ORDER BY entity_id",
    "periods": "SELECT period_id, start_date, end_date FROM dim_period ORDER BY period_id",
}

TABLE_ALLOWLIST = {
    "dim_legal_entity", "dim_business_unit", "dim_product", "dim_cost_centre",
    "dim_period", "dim_account", "dim_fx_rate", "fact_gl_balance",
    "fact_journal_header", "fact_journal_line", "fact_mortgage_contract",
    "fact_business_event", "fact_accounting_event", "fact_recon_item",
    "fact_budget", "fact_cash", "fact_ecl_exposure", "close_task",
    "knowledge_item", "control_item",
}

_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|drop|alter|create|attach|detach|pragma|vacuum|"
    r"replace|grant|revoke|begin|commit|rollback)\b", re.IGNORECASE)

_MULTI_STATEMENT = re.compile(r";\s*\S")
_COMMENT = re.compile(r"(--)|(/\*)")
_MAX_SQL_LENGTH = 2000


class SqlGuardError(Exception):
    def __init__(self, reason: str, code: str = "sql_rejected"):
        super().__init__(reason)
        self.reason = reason
        self.code = code


def check_template_name(name: str) -> str:
    if name not in QUERY_TEMPLATES:
        raise SqlGuardError(
            f"Unknown query template '{name}'. Allowed: {sorted(QUERY_TEMPLATES)}")
    return name


def check_sql(sql: str) -> str:
    """Static checks on any SQL before execution (defense in depth)."""
    if not sql or not sql.strip():
        raise SqlGuardError("empty SQL")
    if len(sql) > _MAX_SQL_LENGTH:
        raise SqlGuardError("SQL exceeds maximum length")
    if _MULTI_STATEMENT.search(sql):
        raise SqlGuardError("multiple statements are not allowed")
    if _COMMENT.search(sql):
        raise SqlGuardError("SQL comments are not allowed")
    if _FORBIDDEN.search(sql):
        raise SqlGuardError("only read-only SELECT statements are allowed")
    if not re.match(r"\s*select\b", sql, re.IGNORECASE):
        raise SqlGuardError("only SELECT statements are allowed")
    tables = set(re.findall(r"\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_]*)", sql, re.IGNORECASE))
    unknown = tables - TABLE_ALLOWLIST
    if unknown:
        raise SqlGuardError(f"table(s) not in allowlist: {sorted(unknown)}")
    return sql
