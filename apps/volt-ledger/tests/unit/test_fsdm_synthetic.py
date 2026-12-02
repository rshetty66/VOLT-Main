"""Build the FSDM G-SIB pack, run the engine, and prove the hosted schema is internally consistent.

The schema's own post-load checks (9.1-9.19) are executed after the engine run; every one must return
zero rows. SQLite stands in for Oracle/Databricks here (mechanical dialect rewrites, foreign keys
enforced); that proves the data and engine, not the Oracle DDL itself.
"""
from __future__ import annotations

import re
import sqlite3
from pathlib import Path

import pytest

from volt_ledger.fim import to_sqlite

FSDM = Path(__file__).resolve().parents[2] / "fsdm"
SCHEMA = FSDM / "schema.sql"

FAMILIES = {"LOAN", "MORTGAGE", "CASA", "TERM_DEPOSIT", "CARD", "INVESTMENT", "DERIVATIVE",
            "REPO_SBL", "BORROWING", "PNC", "REINS_ASSUMED", "INTERNAL"}


def checks(schema: str) -> list[tuple[str, str]]:
    section = schema[schema.index("-- 9. POST-LOAD CHECKS"):]
    out = []
    for m in re.finditer(r"^-- (9\.\d+) .*?\n(.*?)(?=^-- 9\.\d+ |\Z)", section, flags=re.S | re.M):
        body = "\n".join(line for line in m.group(2).splitlines() if not line.lstrip().startswith("--")).strip()
        if body:
            out.append((m.group(1), to_sqlite(body).rstrip(";")))
    return out


@pytest.fixture(scope="module")
def db() -> sqlite3.Connection:
    from fsdm import engine
    return engine.build_and_run()


def test_build_is_deterministic():
    from fsdm import make_synthetic
    first, second = make_synthetic.build(), make_synthetic.build()
    assert first.sql() == second.sql(), "seed 42 must reproduce the pack exactly, in-process too"


def test_foreign_keys_hold(db):
    assert db.execute("PRAGMA foreign_key_check").fetchall() == []


def test_contract_modifications_are_well_keyed(db):
    rows = db.execute("SELECT n_modification_sk, n_contract_sk, v_modification_type FROM fsi_d_contract_modification").fetchall()
    assert rows, "the book fires restructures and modifications"
    sks = [r[0] for r in rows]
    assert len(set(sks)) == len(sks), "one surrogate key per modification row, never the contract key"
    assert set(r[2] for r in rows) <= {"RESTRUCTURE", "FORBEARANCE", "RATE_CHANGE", "TENOR_EXTENSION", "MODIFICATION"}
    assert {"RESTRUCTURE", "MODIFICATION"} <= set(r[2] for r in rows), "both producers fire in the book"


@pytest.mark.parametrize("check_id, sql", checks(SCHEMA.read_text()))
def test_post_load_check_returns_no_rows(db, check_id, sql):
    assert db.execute(sql).fetchall() == [], f"check {check_id} found breaks"


def test_engine_run_completed(db):
    journals, status = db.execute("SELECT n_journals_posted, v_status FROM fsdm_f_run_log").fetchone()
    assert status == "COMPLETE"
    assert journals > 0


def test_trial_balance_sums_to_zero_everywhere(db):
    # The CTA account (3510) carries the consolidated translation plug on the parent only, so it is
    # excluded per cut and asserted on the consolidated cut instead (mirrors schema check 9.7/9.10).
    rows = db.execute(
        "SELECT o.v_segment_code, g.v_ledger, g.v_ccy_code, SUM(g.n_balance) AS d "
        "FROM fct_gl_balance g JOIN dim_org_unit o ON o.n_org_sk = g.n_org_sk "
        "JOIN dim_gl_account a ON a.n_gl_account_sk = g.n_gl_account_sk "
        "WHERE a.v_gl_account_code <> '3510' "
        "GROUP BY 1, 2, 3 HAVING ABS(d) > 0.005").fetchall()
    assert rows == [], "every entity/ledger/currency cut of the GL must balance"
    # Consolidated CTA is tied by schema check 9.10 (3510 GL rows == translation CTA rows), not by
    # a full-cut zero: the plug sits on the parent only by design.
    tie = db.execute(
        "SELECT SUM(g.n_balance) FROM fct_gl_balance g JOIN dim_gl_account a "
        "ON a.n_gl_account_sk = g.n_gl_account_sk WHERE a.v_gl_account_code = '3510'").fetchone()[0]
    cta = db.execute("SELECT SUM(n_cta_amount) FROM fsdm_fct_translation WHERE v_rate_basis = 'CTA'").fetchone()[0]
    assert abs(tie - cta) < 0.005, "consolidated CTA plug must equal the translation CTA rows"


def test_every_product_family_has_contracts(db):
    have = {r[0] for r in db.execute("SELECT DISTINCT v_contract_family FROM fsi_d_contract")}
    assert have == FAMILIES
    assert db.execute("SELECT COUNT(*) FROM fsi_d_ins_reins_treaty").fetchone()[0] > 0


def test_lifecycle_library_covers_every_product(db):
    """The lifecycle library is the governed event catalog: every product family covered, and every
    event the generator emitted is a library row flagged as generated."""
    missing = db.execute(
        "SELECT DISTINCT c.v_contract_family FROM fsi_d_contract c WHERE NOT EXISTS ("
        "SELECT 1 FROM fsi_d_lifecycle_event l WHERE l.v_product_code = c.v_contract_family)").fetchall()
    assert missing == []
    orphan = db.execute(
        "SELECT DISTINCT e.v_event_type FROM fct_event e WHERE NOT EXISTS ("
        "SELECT 1 FROM fsi_d_lifecycle_event l WHERE l.v_event_type = e.v_event_type "
        "AND l.f_gen_emitted = 'Y')").fetchall()
    assert orphan == [], f"emitted events absent from the library: {orphan}"
    internal = db.execute(
        "SELECT v_event_type FROM fsi_d_lifecycle_event WHERE v_product_code = 'INTERNAL' "
        "AND f_gen_emitted = 'Y'").fetchall()
    assert {r[0] for r in internal} >= {"OPEN_BALANCE", "FX_REVAL", "TAX_DEFER", "IFRS17_MEASURE"}


def test_controls_registry_and_agents(db):
    assert db.execute("SELECT COUNT(*) FROM fsdm_d_control").fetchone()[0] > 0
    agents = {r[0] for r in db.execute("SELECT v_agent_id FROM fsdm_d_capability_agent")}
    required = {"AGT-POLICY-RETRIEVAL", "AGT-ACCT-EVENT-RULES", "AGT-SOX-CONTROLS", "AGT-OSFI-REG", "AGT-TAX",
                "AGT-ESG-CLIMATE", "AGT-RISK-ECL", "AGT-BASEL-CAPITAL", "AGT-FPNA", "AGT-DATA-CATALOG",
                "AGT-ANALYTICS-QUERY", "AGT-ENTERPRISE-MAP"}
    assert required <= agents, f"missing specialist agents: {sorted(required - agents)}"
    # Every capability agent runs through the GAN harness workflow; none is a bespoke runtime.
    runtimes = {r[0] for r in db.execute("SELECT DISTINCT v_execution_runtime FROM fsdm_d_capability_agent")}
    assert runtimes == {"GAN-HARNESS"}
    assert db.execute("SELECT COUNT(*) FROM fsdm_f_control_coverage").fetchone()[0] > 0


def test_disclosures_present_and_mapped(db):
    unmapped = db.execute(
        "SELECT d.v_disclosure_id FROM fsdm_d_disclosure d WHERE NOT EXISTS "
        "(SELECT 1 FROM fsdm_d_disclosure_map m WHERE m.v_disclosure_id = d.v_disclosure_id)").fetchall()
    assert unmapped == []
    dangling = db.execute(
        "SELECT m.v_disclosure_id FROM fsdm_d_disclosure_map m WHERE NOT EXISTS "
        "(SELECT 1 FROM fsdm_d_disclosure d WHERE d.v_disclosure_id = m.v_disclosure_id)").fetchall()
    assert dangling == []


def test_connectors_catalogued(db):
    ids = {r[0] for r in db.execute("SELECT v_connector_id FROM ent_d_connector")}
    for expected in ("CONN-OSFI-OD", "CONN-S4HANA", "CONN-ORA-ERP", "CONN-ORA-EPM",
                     "CONN-WORKDAY", "CONN-ONESTREAM", "CONN-ANAPLAN"):
        assert expected in ids, f"missing connector: {expected}"
    assert db.execute("SELECT COUNT(*) FROM ent_d_mcp_tool").fetchone()[0] > 0


def test_regulatory_reports_registered(db):
    ids = {r[0] for r in db.execute("SELECT v_report_id FROM fsdm_d_report")}
    for expected in ("RPT-STAT-BS", "RPT-STAT-IS", "RPT-REG-CAP", "RPT-MGT-VAR", "RPT-PROFIT-SEG", "RPT-OPS-CLOSE"):
        assert expected in ids, f"missing report: {expected}"
