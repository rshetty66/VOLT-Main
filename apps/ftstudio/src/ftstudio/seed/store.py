"""SQLite local store: one-command demo seed/reset.

The local demo uses SQLite so it runs with no cloud account and no keys.
The same table shapes are what the optional Databricks setup notebook loads,
so the demo and the Databricks path share one schema definition.
"""
from __future__ import annotations

import sqlite3
from pathlib import Path

from ftstudio.seed.generator import DataPack, generate_pack

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS dim_legal_entity (entity_id TEXT PRIMARY KEY, entity_name TEXT, country TEXT, functional_currency TEXT);
CREATE TABLE IF NOT EXISTS dim_business_unit (bu_id TEXT PRIMARY KEY, bu_name TEXT, entity_id TEXT);
CREATE TABLE IF NOT EXISTS dim_product (product_id TEXT PRIMARY KEY, product_name TEXT, product_type TEXT);
CREATE TABLE IF NOT EXISTS dim_cost_centre (cc_id TEXT PRIMARY KEY, cc_name TEXT, entity_id TEXT);
CREATE TABLE IF NOT EXISTS dim_period (period_id TEXT PRIMARY KEY, year INTEGER, month INTEGER, start_date TEXT, end_date TEXT, fiscal_year TEXT);
CREATE TABLE IF NOT EXISTS dim_account (account_id TEXT PRIMARY KEY, account_name TEXT, account_type TEXT, fs_line TEXT);
CREATE TABLE IF NOT EXISTS dim_fx_rate (period_id TEXT, currency TEXT, rate_to_cad REAL, rate_type TEXT);
CREATE TABLE IF NOT EXISTS fact_gl_balance (period_id TEXT, entity_id TEXT, account_id TEXT, currency TEXT, amount REAL);
CREATE TABLE IF NOT EXISTS fact_journal_header (journal_id TEXT PRIMARY KEY, period_id TEXT, entity_id TEXT, source_system TEXT, journal_category TEXT, status TEXT, created_day INTEGER, late_flag INTEGER, missing_mapping INTEGER);
CREATE TABLE IF NOT EXISTS fact_journal_line (line_id TEXT PRIMARY KEY, journal_id TEXT, account_id TEXT, dr_cr TEXT, amount REAL);
CREATE TABLE IF NOT EXISTS fact_mortgage_contract (contract_id TEXT PRIMARY KEY, entity_id TEXT, product_id TEXT, customer_segment TEXT, origination_period TEXT, principal_amount REAL, annual_rate REAL, status TEXT);
CREATE TABLE IF NOT EXISTS fact_business_event (event_id TEXT PRIMARY KEY, contract_id TEXT, event_type TEXT, event_period TEXT, amount REAL, source_system TEXT, processed_period TEXT);
CREATE TABLE IF NOT EXISTS fact_accounting_event (acct_event_id TEXT PRIMARY KEY, event_id TEXT, rule_id TEXT, rule_version TEXT, accounting_effect_period TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS fact_recon_item (recon_id TEXT PRIMARY KEY, period_id TEXT, recon_type TEXT, account_id TEXT, status TEXT, age_days INTEGER, root_cause TEXT, evidence_status TEXT, preparer TEXT, reviewer TEXT);
CREATE TABLE IF NOT EXISTS fact_budget (period_id TEXT, bu_id TEXT, product_id TEXT, scenario TEXT, revenue REAL, expense REAL);
CREATE TABLE IF NOT EXISTS fact_cash (period_id TEXT, entity_id TEXT, cash_actual REAL, cash_forecast REAL, undrawn_facility REAL);
CREATE TABLE IF NOT EXISTS fact_ecl_exposure (exposure_id TEXT, as_of_period TEXT, contract_id TEXT, stage INTEGER, pd REAL, lgd REAL, ead REAL, ecl REAL, model_version TEXT, overlay_amount REAL, scenario TEXT);
CREATE TABLE IF NOT EXISTS close_task (task_id TEXT PRIMARY KEY, period_id TEXT, task_name TEXT, owner_cc TEXT, due_day INTEGER, actual_day INTEGER, status TEXT);
CREATE TABLE IF NOT EXISTS knowledge_item (item_id TEXT PRIMARY KEY, item_type TEXT, title TEXT, source_org TEXT, source_url TEXT, jurisdiction TEXT, applicability TEXT, owner TEXT, approval_status TEXT, effective_from TEXT, effective_to TEXT, version TEXT, retrieved_date TEXT, confidentiality TEXT, implementation_status TEXT);
CREATE TABLE IF NOT EXISTS control_item (control_id TEXT PRIMARY KEY, process TEXT, control_objective TEXT, risk TEXT, assertion TEXT, key_flag TEXT, nature TEXT, frequency TEXT, owner TEXT, test_procedure TEXT, status TEXT);
CREATE INDEX IF NOT EXISTS ix_gl_period ON fact_gl_balance(period_id, entity_id);
CREATE INDEX IF NOT EXISTS ix_jh_period ON fact_journal_header(period_id);
CREATE INDEX IF NOT EXISTS ix_bev_contract ON fact_business_event(contract_id);
CREATE INDEX IF NOT EXISTS ix_ecl_period ON fact_ecl_exposure(as_of_period);
"""


def pack_to_table_defs(pack: DataPack) -> dict[str, list[dict]]:
    return pack.tables


def seed_database(db_path: str, params: DataPack | None = None) -> dict:
    """Seed (or reset) the local SQLite demo database. Deterministic."""
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()

    pack = params if params is not None else generate_pack()
    conn = sqlite3.connect(str(path))
    try:
        conn.executescript(SCHEMA_SQL)
        counts = {}
        for name, rows in pack.tables.items():
            if not rows:
                counts[name] = 0
                continue
            cols = list(rows[0].keys())
            placeholders = ", ".join("?" for _ in cols)
            sql = f"INSERT INTO {name} ({', '.join(cols)}) VALUES ({placeholders})"
            conn.executemany(sql, [[r[c] for c in cols] for r in rows])
            counts[name] = len(rows)
        conn.commit()
    finally:
        conn.close()
    return {"db_path": str(path), "row_counts": counts, "label": "Synthetic demonstration data"}


def connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only = ON")
    return conn
