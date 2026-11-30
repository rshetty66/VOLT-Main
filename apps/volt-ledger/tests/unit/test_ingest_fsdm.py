"""Upload facility: flat-file templates, delimiter sniffing, transpose and load."""
from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from fsdm import make_synthetic
from fsdm.ingest import IngestError, _TABLES, load, template, transpose, validate

CONTRACT_COLS = _TABLES["fsi_d_contract"].columns

_BASE = {"v_source_system": "UPLOADED", "v_business_class": "BANKING",
         "v_contract_family": "MORTGAGE", "v_ccy_code": "CAD",
         "d_origination": "2026-03-02", "v_status": "ACTIVE"}


def _contract_file(rows: list[dict[str, object]], delim: str = ",") -> str:
    """A full-width fsi_d_contract file: one header, one row per dict."""
    out = [delim.join(CONTRACT_COLS)]
    for values in rows:
        out.append(delim.join(str(values.get(c, "")) for c in CONTRACT_COLS))
    return "\n".join(out) + "\n"


@pytest.fixture(scope="module")
def db(tmp_path_factory: pytest.TempPathFactory) -> sqlite3.Connection:
    import volt_ledger.fim as fimmod

    con = sqlite3.connect(":memory:")
    schema = (Path(__file__).resolve().parents[2] / "fsdm" / "schema.sql").read_text(encoding="utf-8")
    con.executescript(fimmod.to_sqlite(schema[:schema.index("-- 9. POST-LOAD CHECKS")]))
    con.executescript(fimmod.to_sqlite(make_synthetic.build().sql()))
    return con


def _one_contract(db: sqlite3.Connection) -> tuple[int, int]:
    prod, org = db.execute(
        "SELECT c.n_product_sk, c.n_org_sk FROM fsi_d_contract c LIMIT 1").fetchone()
    return int(prod), int(org)


def test_every_loadable_table_has_a_valid_template() -> None:
    for name, spec in _TABLES.items():
        lines = [ln for ln in template(name).splitlines() if ln.strip()]
        assert lines[0].split(",") == list(spec.columns), name
        # the illustrative example row must itself pass row-level validation
        typed = validate(spec, lines[0].split(","), [lines[1].split(",")])
        assert typed, name


def test_load_contract_assigns_identity(db: sqlite3.Connection) -> None:
    prod, org = _one_contract(db)
    before = db.execute("SELECT COALESCE(MAX(n_contract_sk), 0) FROM fsi_d_contract").fetchone()[0]
    text = _contract_file([{"v_contract_id": "LN-UP-TEST-1", "v_source_system": "UPLOADED",
                            "v_business_class": "BANKING", "v_contract_family": "MORTGAGE",
                            "n_product_sk": prod, "n_org_sk": org, "v_ccy_code": "CAD",
                            "d_origination": "2026-03-02", "v_status": "ACTIVE"}])
    report = load(db, "fsi_d_contract", text)
    assert report["loaded"] == 1 and report["rejected"] == []
    after = db.execute("SELECT COALESCE(MAX(n_contract_sk), 0) FROM fsi_d_contract").fetchone()[0]
    assert after == before + 1


def test_rejections_carry_row_numbers_and_reasons(db: sqlite3.Connection) -> None:
    prod, org = _one_contract(db)
    base = {"v_source_system": "UPLOADED", "v_business_class": "BANKING",
            "v_contract_family": "MORTGAGE", "n_product_sk": prod, "n_org_sk": org,
            "v_ccy_code": "CAD", "d_origination": "2026-03-02", "v_status": "ACTIVE"}
    text = _contract_file([
        {**base, "v_contract_id": "LN-UP-TEST-2"},
        {**base, "v_contract_id": "LN-UP-TEST-3", "v_ccy_code": "XYZ"},          # unknown currency
        {**base, "v_contract_id": "LN-UP-TEST-4", "n_product_sk": 999999},       # unknown product
        {**base, "v_contract_id": "LN-UP-TEST-5", "d_origination": "02/03/2026"},  # bad date
    ])
    report = load(db, "fsi_d_contract", text)
    assert report["loaded"] == 1 and len(report["rejected"]) == 3
    rows = [r["row"] for r in report["rejected"]]
    assert rows == [3, 4, 5]
    reasons = " | ".join(r["reason"] for r in report["rejected"])
    assert "not found" in reasons       # bad currency and product lookups
    assert "YYYY-MM-DD" in reasons      # bad date format


def test_duplicate_identity_pk_is_rejected_not_fatal(db: sqlite3.Connection) -> None:
    sk, prod, org = db.execute(
        "SELECT n_contract_sk, n_product_sk, n_org_sk FROM fsi_d_contract LIMIT 1").fetchone()
    text = _contract_file([{"n_contract_sk": sk, "v_contract_id": "LN-UP-DUP",
                            "v_source_system": "UPLOADED", "v_business_class": "BANKING",
                            "v_contract_family": "MORTGAGE", "n_product_sk": prod,
                            "n_org_sk": org, "v_ccy_code": "CAD",
                            "d_origination": "2026-03-02", "v_status": "ACTIVE"}])
    report = load(db, "fsi_d_contract", text)
    assert report["loaded"] == 0
    assert any("constraint" in r["reason"].lower() for r in report["rejected"])


def test_transpose_wide_position_snapshot(db: sqlite3.Connection) -> None:
    sk = db.execute("SELECT n_contract_sk FROM fsi_d_contract LIMIT 1").fetchone()[0]
    wide_header = ["n_contract_sk", "v_ledger", "v_ccy_code", "2026-03-31", "2026-04-30"]
    wide_rows = [[str(sk), "IFRS", "CAD", "1000.00", "1100.00"]]
    header, rows = transpose(wide_header, wide_rows,
                             ["n_contract_sk", "v_ledger", "v_ccy_code"],
                             value_name="n_carrying_amt")
    assert header == ["n_contract_sk", "v_ledger", "v_ccy_code", "fic_mis_date", "n_carrying_amt"]
    assert rows[0][:4] == [str(sk), "IFRS", "CAD", "2026-03-31"]
    assert rows[1][4] == "1100.00"
    text = ",".join(wide_header) + "\n" + ",".join(wide_rows[0]) + "\n"
    report = load(db, "fct_position", text, transpose_ids=["n_contract_sk", "v_ledger", "v_ccy_code"],
                  value_name="n_carrying_amt")
    assert report["loaded"] == 2 and report["rejected"] == []
    got = db.execute(
        "SELECT n_carrying_amt FROM fct_position WHERE n_contract_sk = ? AND fic_mis_date IN "
        "('2026-03-31','2026-04-30') ORDER BY fic_mis_date", (sk,)).fetchall()
    assert [float(r[0]) for r in got] == [1000.0, 1100.0]


def test_transpose_rejects_unknown_id_column() -> None:
    with pytest.raises(IngestError):
        transpose(["a", "b"], [["1", "2"]], ["nope"])


def test_pipe_delimited_dat_loads(db: sqlite3.Connection) -> None:
    prod, org = _one_contract(db)
    text = _contract_file([{"v_contract_id": "LN-UP-TEST-6", "v_source_system": "UPLOADED",
                            "v_business_class": "BANKING", "v_contract_family": "MORTGAGE",
                            "n_product_sk": prod, "n_org_sk": org, "v_ccy_code": "CAD",
                            "d_origination": "2026-03-02", "v_status": "ACTIVE"}], delim="|")
    report = load(db, "fsi_d_contract", text)
    assert report["loaded"] == 1 and report["rejected"] == []


def test_tab_delimited_txt_loads(db: sqlite3.Connection) -> None:
    prod, org = _one_contract(db)
    text = _contract_file([{**_BASE, "v_contract_id": "LN-UP-TEST-7", "n_product_sk": prod,
                            "n_org_sk": org}], delim="\t")
    report = load(db, "fsi_d_contract", text)
    assert report["loaded"] == 1 and report["rejected"] == []


def test_header_mismatch_is_fatal(db: sqlite3.Connection) -> None:
    with pytest.raises(IngestError):
        load(db, "fsi_d_contract", "a,b\n1,2\n")


def test_engine_output_tables_are_not_loadable(db: sqlite3.Connection) -> None:
    with pytest.raises(IngestError):
        load(db, "fct_journal", "n_journal_sk\n1\n")


def _ops_file(table: str, rows: list[dict[str, object]]) -> str:
    cols = _TABLES[table].columns
    out = [",".join(cols)]
    for values in rows:
        out.append(",".join(str(values.get(c, "")) for c in cols))
    return "\n".join(out) + "\n"


def test_load_close_task_round_trip(db: sqlite3.Connection) -> None:
    rpt = db.execute("SELECT v_report_id FROM fsdm_d_report WHERE v_report_id = 'RPT-B-034'").fetchone()
    assert rpt is not None  # inventory report referenced by the template example
    text = _ops_file("fsdm_f_close_task", [
        {"fic_mis_date": "2026-06-28", "v_task_id": "CT-UP-1", "v_task_name": "Upload test task",
         "v_report_id": "RPT-B-034", "v_owner": "Controller", "v_sod_role": "PREPARER",
         "v_status": "DONE", "d_due": "2026-06-15", "d_completed": "2026-06-14"},
        {"fic_mis_date": "2026-06-28", "v_task_id": "CT-UP-2", "v_task_name": "Bad report link",
         "v_report_id": "RPT-NOPE", "v_sod_role": "PREPARER", "v_status": "IN_PROGRESS"},
    ])
    report = load(db, "fsdm_f_close_task", text)
    assert report["loaded"] == 1 and len(report["rejected"]) == 1
    assert "not found in fsdm_d_report" in report["rejected"][0]["reason"]


def test_load_recon_item_round_trip(db: sqlite3.Connection) -> None:
    text = _ops_file("fsdm_f_recon_item", [
        {"fic_mis_date": "2026-06-28", "v_recon_id": "RC-UP-1", "v_gl_account_code": "1030",
         "v_source_system": "MORTGAGE_SYSTEM", "v_status": "UNMATCHED", "v_aging_bucket": "31-60",
         "n_amount": "42150.00", "v_ccy_code": "CAD", "v_report_id": "RPT-B-035"},
        {"fic_mis_date": "2026-06-28", "v_recon_id": "RC-UP-2", "v_gl_account_code": "1030",
         "v_source_system": "MORTGAGE_SYSTEM", "v_status": "UNMATCHED",
         "n_amount": "not-a-number", "v_ccy_code": "CAD"},
    ])
    report = load(db, "fsdm_f_recon_item", text)
    assert report["loaded"] == 1 and len(report["rejected"]) == 1
    assert "not a number" in report["rejected"][0]["reason"]
    amt = db.execute("SELECT n_amount FROM fsdm_f_recon_item WHERE v_recon_id = 'RC-UP-1'").fetchone()
    assert float(amt[0]) == 42150.0


def test_load_esg_datapoint_round_trip(db: sqlite3.Connection) -> None:
    # a metric code the synthetic pack does not generate, so the PK is free
    text = _ops_file("fsdm_f_esg_datapoint", [
        {"fic_mis_date": "2026-06-28", "v_metric_code": "WATER_WITHDRAWAL", "n_value": "84100.00",
         "v_unit": "m3", "v_methodology": "OPERATIONAL_CONTROL", "v_data_quality": "ESTIMATED",
         "v_framework": "INTERNAL", "v_report_id": "RPT-L-280"},
    ])
    report = load(db, "fsdm_f_esg_datapoint", text)
    assert report["loaded"] == 1 and report["rejected"] == []
