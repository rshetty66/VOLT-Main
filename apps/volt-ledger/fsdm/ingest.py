"""Flat-file upload facility for the FSDM schema.

Loads user-provided input files (csv, txt, dat; comma, semicolon, pipe or tab delimited) into the
hosted schema. Every data row is either stored or rejected with a reason: stored + rejected == data
rows, always. Rules are strict by design -- exact column set, typed coercion, referential existence,
no silent casts -- because this is the door into a financial ledger.

Wide spreadsheets are transposed first: one row per period with one value column per date becomes one
row per (key, date). See ``transpose``.

Templates (header plus one example row) are emitted by ``template``; the CLI writes them with
``--template``. Files stay uncommitted and unversioned: they are user data, loaded into the hosted
database (Databricks Free Edition, or the local offline fallback).

Run:  python -m fsdm.ingest --db <file.db> --table fct_fx_rate --file rates.csv
      python -m fsdm.ingest --table fct_fx_rate --template
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import sqlite3
import sys
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

# ---------------------------------------------------------------------------
# Table specs: the upload surface. Engine output (fct_journal, fct_gl_balance,
# fsdm_fct_translation, fsdm_f_mgmt_allocation) is deliberately not loadable here --
# journals are derived, never a source. The operations fact tables below ARE sources:
# close tasks, reconciliations, invoices, treasury items, risk metrics, fund
# positions and ESG datapoints drive the reporting inventory.
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class TableSpec:
    table: str
    columns: tuple[str, ...]              # exact header; order-free, all required, no extras
    required: frozenset[str] = frozenset()
    ints: frozenset[str] = frozenset()
    decimals: frozenset[str] = frozenset()
    dates: frozenset[str] = frozenset()
    flags: frozenset[str] = frozenset()   # CHAR(1) Y/N
    lookups: tuple[tuple[str, str, str], ...] = ()   # (column, target table, target column)
    identity: str | None = None           # NOT NULL identity PK the file may omit; assigned on load
    example: tuple[str, ...] = ()         # one illustrative row for the template

    def template(self) -> str:
        buf = io.StringIO()
        w = csv.writer(buf, lineterminator="\n")
        w.writerow(self.columns)
        w.writerow(self.example)
        return buf.getvalue()


_TABLES: dict[str, TableSpec] = {
    "fsi_d_contract": TableSpec(
        table="fsi_d_contract",
        columns=("n_contract_sk", "v_contract_id", "v_source_system", "v_business_class",
                 "v_contract_family", "n_product_sk", "n_org_sk", "n_mgmt_org_sk", "v_ccy_code",
                 "d_origination", "d_start", "d_maturity", "v_status", "d_close", "v_book",
                 "v_asset_liab_flag", "v_channel"),
        required=frozenset({"v_contract_id", "v_source_system", "v_business_class", "v_contract_family",
                            "n_product_sk", "n_org_sk", "v_ccy_code", "d_origination", "v_status"}),
        ints=frozenset({"n_contract_sk", "n_product_sk", "n_org_sk", "n_mgmt_org_sk"}),
        dates=frozenset({"d_origination", "d_start", "d_maturity", "d_close"}),
        lookups=(("n_product_sk", "dim_product", "n_product_sk"), ("n_org_sk", "dim_org_unit", "n_org_sk"),
                 ("n_mgmt_org_sk", "dim_org_unit", "n_org_sk"), ("v_ccy_code", "dim_currency", "v_ccy_code")),
        identity="n_contract_sk",
        example=("", "LN-UP-900001", "UPLOADED", "BANKING", "MORTGAGE", "101", "201", "11", "CAD",
                 "2026-02-03", "2026-02-03", "2051-02-03", "ACTIVE", "", "BANKING_BOOK", "A", "BRANCH")),
    "fct_event": TableSpec(
        table="fct_event",
        columns=("n_event_sk", "n_contract_sk", "v_event_type", "d_effective", "d_booking",
                 "v_ccy_code", "n_amount", "n_claim_sk", "v_source_txn_id"),
        required=frozenset({"n_contract_sk", "v_event_type", "d_effective", "d_booking", "v_ccy_code", "n_amount"}),
        ints=frozenset({"n_event_sk", "n_contract_sk", "n_claim_sk"}),
        decimals=frozenset({"n_amount"}),
        dates=frozenset({"d_effective", "d_booking"}),
        lookups=(("n_contract_sk", "fsi_d_contract", "n_contract_sk"),
                 ("n_claim_sk", "fsi_d_ins_claim", "n_claim_sk"),
                 ("v_ccy_code", "dim_currency", "v_ccy_code")),
        identity="n_event_sk",
        example=("", "900001", "DISBURSEMENT", "2026-02-03", "2026-02-03", "CAD", "425000.00", "", "SRC-TXN-1")),
    "fct_position": TableSpec(
        table="fct_position",
        columns=("fic_mis_date", "n_contract_sk", "v_ledger", "v_ccy_code", "n_principal_bal",
                 "n_accrued_interest", "n_unamortised_fee", "n_carrying_amt", "n_fair_value",
                 "n_impairment_allow", "n_undrawn_amt", "n_carrying_amt_rpt", "n_days_past_due",
                 "n_ifrs9_stage", "f_poci", "v_measure_class", "n_account_value", "n_gross_reserve",
                 "n_unearned_premium"),
        required=frozenset({"fic_mis_date", "n_contract_sk", "v_ledger", "v_ccy_code"}),
        ints=frozenset({"n_contract_sk", "n_days_past_due", "n_ifrs9_stage"}),
        decimals=frozenset({"n_principal_bal", "n_accrued_interest", "n_unamortised_fee", "n_carrying_amt",
                            "n_fair_value", "n_impairment_allow", "n_undrawn_amt", "n_carrying_amt_rpt",
                            "n_account_value", "n_gross_reserve", "n_unearned_premium"}),
        dates=frozenset({"fic_mis_date"}),
        flags=frozenset({"f_poci"}),
        lookups=(("n_contract_sk", "fsi_d_contract", "n_contract_sk"), ("v_ccy_code", "dim_currency", "v_ccy_code")),
        example=("2026-06-30", "900001", "IFRS", "CAD", "425000.00", "980.15", "", "425980.15", "", "", "", "",
                 "", "", "N", "AC", "", "", "")),
    "fct_fx_rate": TableSpec(
        table="fct_fx_rate",
        columns=("fic_mis_date", "v_from_ccy", "v_to_ccy", "v_rate_type", "n_rate"),
        required=frozenset({"fic_mis_date", "v_from_ccy", "v_to_ccy", "v_rate_type", "n_rate"}),
        decimals=frozenset({"n_rate"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_from_ccy", "dim_currency", "v_ccy_code"), ("v_to_ccy", "dim_currency", "v_ccy_code")),
        example=("2026-06-30", "USD", "CAD", "CLOSING", "1.3642")),
    "fsi_d_lifecycle_event": TableSpec(
        table="fsi_d_lifecycle_event",
        columns=("v_product_code", "n_lifecycle_seq", "v_event_type", "v_event_name", "v_description",
                 "v_trigger", "v_acct_treatment", "v_rule_id", "f_gen_emitted", "v_status", "d_eff_start"),
        required=frozenset({"v_product_code", "n_lifecycle_seq", "v_event_type", "v_event_name",
                            "v_description", "d_eff_start"}),
        ints=frozenset({"n_lifecycle_seq"}),
        dates=frozenset({"d_eff_start"}),
        flags=frozenset({"f_gen_emitted"}),
        lookups=(("v_rule_id", "fsdm_d_acct_rule", "v_rule_id"),),
        example=("MORTGAGE", "90", "RECOVERY", "Post-write-off recovery", "Recoveries on written-off mortgages",
                 "Cash received on a written-off contract", "Reverse remaining allowance; recognise income",
                 "R-RECOV", "N", "DRAFT", "2026-01-01")),
    "fsdm_f_close_task": TableSpec(
        table="fsdm_f_close_task",
        columns=("fic_mis_date", "v_task_id", "v_task_name", "v_report_id", "v_owner",
                 "v_sod_role", "v_status", "d_due", "d_completed"),
        required=frozenset({"fic_mis_date", "v_task_id", "v_task_name", "v_sod_role", "v_status"}),
        dates=frozenset({"fic_mis_date", "d_due", "d_completed"}),
        lookups=(("v_report_id", "fsdm_d_report", "v_report_id"),),
        example=("2026-06-28", "CT-05-06", "Reconcile loan and deposit subledgers to GL",
                 "RPT-B-034", "Group Controller", "PREPARER", "DONE", "2026-06-15", "2026-06-14")),
    "fsdm_f_recon_item": TableSpec(
        table="fsdm_f_recon_item",
        columns=("fic_mis_date", "v_recon_id", "v_gl_account_code", "v_source_system", "v_status",
                 "v_aging_bucket", "n_amount", "v_ccy_code", "v_report_id"),
        required=frozenset({"fic_mis_date", "v_recon_id", "v_gl_account_code", "v_source_system",
                            "v_status", "n_amount", "v_ccy_code"}),
        decimals=frozenset({"n_amount"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_ccy_code", "dim_currency", "v_ccy_code"),
                 ("v_report_id", "fsdm_d_report", "v_report_id")),
        example=("2026-06-28", "RC-90012", "1030", "MORTGAGE_SYSTEM", "UNMATCHED", "31-60",
                 "42150.00", "CAD", "RPT-B-035")),
    "fsdm_f_invoice": TableSpec(
        table="fsdm_f_invoice",
        columns=("fic_mis_date", "v_invoice_id", "v_direction", "v_counterparty", "n_open_amt",
                 "n_days_outstanding", "v_status", "v_ccy_code"),
        required=frozenset({"fic_mis_date", "v_invoice_id", "v_direction", "v_counterparty",
                            "n_open_amt", "v_status", "v_ccy_code"}),
        ints=frozenset({"n_days_outstanding"}),
        decimals=frozenset({"n_open_amt"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_ccy_code", "dim_currency", "v_ccy_code"),),
        example=("2026-06-28", "INV-AP-90001", "AP", "Northwind Office Services", "18450.00",
                 "32", "OVERDUE", "CAD")),
    "fsdm_f_treasury_item": TableSpec(
        table="fsdm_f_treasury_item",
        columns=("fic_mis_date", "v_item_type", "v_item_id", "n_org_sk", "v_flow_category",
                 "n_amount", "v_ccy_code", "v_report_id"),
        required=frozenset({"fic_mis_date", "v_item_type", "v_item_id", "n_org_sk", "n_amount", "v_ccy_code"}),
        ints=frozenset({"n_org_sk"}),
        decimals=frozenset({"n_amount"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("n_org_sk", "dim_org_unit", "n_org_sk"), ("v_ccy_code", "dim_currency", "v_ccy_code"),
                 ("v_report_id", "fsdm_d_report", "v_report_id")),
        example=("2026-06-28", "POSITION", "OPS-CAD-01-001", "1", "CLIENT_CASH",
                 "42850000.00", "CAD", "RPT-D-077")),
    "fsdm_f_risk_metric": TableSpec(
        table="fsdm_f_risk_metric",
        columns=("fic_mis_date", "v_metric_code", "v_scope", "n_value", "v_unit",
                 "n_limit_value", "v_status", "v_report_id"),
        required=frozenset({"fic_mis_date", "v_metric_code", "n_value", "v_unit", "v_status"}),
        decimals=frozenset({"n_value", "n_limit_value"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_report_id", "fsdm_d_report", "v_report_id"),),
        example=("2026-06-28", "VAR_99_1D", "TRADING_BOOK", "14250000.00", "CAD",
                 "25000000.00", "WITHIN_LIMIT", "RPT-I-216")),
    "fsdm_f_am_position": TableSpec(
        table="fsdm_f_am_position",
        columns=("fic_mis_date", "v_fund_id", "v_fund_name", "n_nav", "n_aum",
                 "n_mgmt_fee_accrual", "n_client_count", "v_ccy_code"),
        required=frozenset({"fic_mis_date", "v_fund_id", "v_fund_name", "n_nav", "n_aum", "v_ccy_code"}),
        ints=frozenset({"n_client_count"}),
        decimals=frozenset({"n_nav", "n_aum", "n_mgmt_fee_accrual"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_ccy_code", "dim_currency", "v_ccy_code"),),
        example=("2026-06-28", "FUND-001", "VOLT Balanced Income Fund", "18730000.00",
                 "187300000.00", "101437.50", "2400", "CAD")),
    "fsdm_f_esg_datapoint": TableSpec(
        table="fsdm_f_esg_datapoint",
        columns=("fic_mis_date", "v_metric_code", "n_value", "v_unit", "v_methodology",
                 "v_data_quality", "v_framework", "v_report_id"),
        required=frozenset({"fic_mis_date", "v_metric_code", "n_value", "v_unit", "v_data_quality"}),
        decimals=frozenset({"n_value"}),
        dates=frozenset({"fic_mis_date"}),
        lookups=(("v_report_id", "fsdm_d_report", "v_report_id"),),
        example=("2026-06-28", "SCOPE_1", "1154800.00", "tCO2e", "OPERATIONAL_CONTROL",
                 "MEASURED", "ISSB_S2", "RPT-L-280")),
}

_DATE = re.compile(r"\d{4}-\d{2}-\d{2}$")
_DELIMS = [",", ";", "|", "\t"]


class IngestError(ValueError):
    pass


# ---------------------------------------------------------------------------
# Reading and transposing
# ---------------------------------------------------------------------------


def sniff_delimiter(header_line: str) -> str:
    counts = {d: header_line.count(d) for d in _DELIMS}
    best = max(counts, key=lambda d: counts[d])
    if counts[best] == 0:
        raise IngestError("delimiter: none of , ; | tab found in the header line")
    return best


def read_rows(text: str) -> list[list[str]]:
    """All rows as text, header first. Blank lines are skipped; numbers stay text until coercion."""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise IngestError("file is empty")
    delim = sniff_delimiter(lines[0])
    return [r for r in csv.reader(io.StringIO("\n".join(lines)), delimiter=delim) if r]


def transpose(header: list[str], rows: list[list[str]], id_cols: list[str],
              value_name: str = "n_amount", key_name: str = "fic_mis_date") -> tuple[list[str], list[list[str]]]:
    """Wide to narrow: every non-id header column becomes a row keyed by that column name.

    For a position snapshot per month (id cols + one column per mis date) this produces one row per
    (id, date). ``key_name`` names the emitted key column (the former wide header name, a date
    column of the target) and ``value_name`` the value column; both must exist in the target spec
    when the caller then loads the result.
    """
    bad = [c for c in id_cols if c not in header]
    if bad:
        raise IngestError(f"transpose id columns not in header: {', '.join(bad)}")
    idx = {c: i for i, c in enumerate(header)}
    value_cols = [c for c in header if c not in id_cols]
    out: list[list[str]] = []
    for row in rows:
        if len(row) != len(header):
            raise IngestError(f"transpose: row has {len(row)} fields, header has {len(header)}")
        for col in value_cols:
            out.append([row[idx[c]] for c in id_cols] + [col, row[idx[col]]])
    return [*id_cols, key_name, value_name], out


# ---------------------------------------------------------------------------
# Validation and load
# ---------------------------------------------------------------------------


def _coerce(spec: TableSpec, col: str, raw: str, row_no: int) -> object:
    text = raw.strip()
    if text == "":
        if col in spec.required:
            raise IngestError(f"row {row_no}: {col} is required")
        return None
    if col in spec.ints:
        try:
            return int(text)
        except ValueError:
            raise IngestError(f"row {row_no}: {col}={text!r} is not an integer") from None
    if col in spec.dates:
        if not _DATE.match(text):
            raise IngestError(f"row {row_no}: {col}={text!r} is not YYYY-MM-DD")
        try:
            date.fromisoformat(text)
        except ValueError:
            raise IngestError(f"row {row_no}: {col}={text!r} is not a real date") from None
        return text
    if col in spec.flags:
        if text not in ("Y", "N"):
            raise IngestError(f"row {row_no}: {col}={text!r} must be Y or N")
        return text
    if col in spec.decimals:
        try:
            Decimal(text)
        except InvalidOperation:
            raise IngestError(f"row {row_no}: {col}={text!r} is not a number") from None
        return float(text)  # NUMERIC affinity; precision is checked by the schema's own tie checks
    return text


def _check_header(spec: TableSpec, header: list[str]) -> None:
    """Structural check: fatal. Every spec column present, no extras, order-free."""
    missing = [c for c in spec.columns if c not in header]
    extra = [c for c in header if c not in spec.columns]
    if missing or extra:
        raise IngestError(f"header mismatch for {spec.table}: missing {missing}, unexpected {extra}")


def validate(spec: TableSpec, header: list[str], rows: list[list[str]]) -> list[dict[str, object]]:
    """Header and row-level checks only (no database). Returns typed row dicts."""
    _check_header(spec, header)
    idx = {c: i for i, c in enumerate(header)}
    if any(len(r) != len(header) for r in rows):
        raise IngestError(f"a row has a different field count than the header ({len(header)} columns)")
    out = []
    for n, row in enumerate(rows, start=2):  # 1 is the header
        out.append({c: _coerce(spec, c, row[idx[c]], n) for c in spec.columns})
    return out


def load(con: sqlite3.Connection, table: str, text: str, *, transpose_ids: list[str] | None = None,
         value_name: str = "n_amount", key_name: str = "fic_mis_date") -> dict:
    """Validate a flat file and load it. Returns counts and every rejection with its row number.

    Rows that duplicate an existing primary key are rejected, not fatal: a re-uploaded file only adds
    what is new. Referential checks run per row against the hosted database.
    """
    spec = _TABLES.get(table)
    if spec is None:
        raise IngestError(f"unknown table {table!r}; loadable tables: {', '.join(sorted(_TABLES))}")
    all_rows = read_rows(text)  # header first, as text
    header, rows = all_rows[0], all_rows[1:]
    if transpose_ids is not None:
        header, rows = transpose(header, rows, transpose_ids, value_name, key_name)
        if value_name not in spec.decimals and value_name not in spec.ints:
            raise IngestError(f"transpose value_name {value_name!r} is not a numeric column of {table}")
        if key_name not in spec.columns:
            raise IngestError(f"transpose key_name {key_name!r} is not a column of {table}")
        # pad the narrow output back to the full spec width (omitted optional
        # columns stay empty exactly as in a template with blank cells; NOT NULL
        # Y/N flag columns default to "N")
        pos = {c: i for i, c in enumerate(header)}
        rows = [[r[pos[c]] if c in pos else ("N" if c in spec.flags else "")
                 for c in spec.columns] for r in rows]
        header = list(spec.columns)
    _check_header(spec, header)
    idx = {c: i for i, c in enumerate(header)}

    lookups = {col: {(r[0] if r[0] is not None else None) for r in con.execute(
        f"SELECT DISTINCT {tcol} FROM {ttab}").fetchall()} for col, ttab, tcol in spec.lookups}
    cols = list(spec.columns)  # identity stays in the column list; assigned below when omitted
    placeholders = ",".join("?" for _ in cols)
    collist = ",".join(cols)
    sql = f"INSERT INTO {table} ({collist}) VALUES ({placeholders})"  # noqa: S608 - fixed column list

    with_default = con.isolation_level  # python sqlite3 auto-begins; take manual control for one atomic load
    con.isolation_level = None
    loaded, rejected = 0, []
    try:
        con.execute("BEGIN")
        if spec.identity is not None:
            nxt = con.execute(f"SELECT COALESCE(MAX({spec.identity}),0) FROM {table}").fetchone()[0]  # noqa: S608
        for i, raw_row in enumerate(rows):
            row_no = i + 2
            try:
                if len(raw_row) != len(header):
                    raise IngestError(f"row {row_no}: {len(raw_row)} fields, header has {len(header)}")
                row = {c: _coerce(spec, c, raw_row[idx[c]], row_no) for c in spec.columns}
                for col, ttab, tcol in spec.lookups:
                    val = row[col]
                    if val is not None and val not in lookups[col]:
                        raise IngestError(f"{col}={val!r} not found in {ttab}")
                if spec.identity is not None and row[spec.identity] is None:
                    nxt += 1
                    row[spec.identity] = nxt
                con.execute(sql, [row[c] for c in cols])
                loaded += 1
            except IngestError as e:
                rejected.append({"row": row_no, "reason": str(e)})
            except sqlite3.IntegrityError as e:
                rejected.append({"row": row_no, "reason": f"constraint: {e}"})
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
    finally:
        con.isolation_level = with_default
    return {"table": table, "data_rows": len(rows), "loaded": loaded, "rejected": rejected}


def template(table: str) -> str:
    spec = _TABLES.get(table)
    if spec is None:
        raise IngestError(f"unknown table {table!r}; loadable tables: {', '.join(sorted(_TABLES))}")
    return spec.template()


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Load a flat file into the FSDM schema (or write its template).")
    p.add_argument("--db", help="SQLite database file (omit with --template)")
    p.add_argument("--table", help="one of: " + ", ".join(sorted(_TABLES)))
    p.add_argument("--file", help="input file: .csv, .txt or .dat")
    p.add_argument("--transpose", help="comma-separated id columns for wide-to-narrow transpose")
    p.add_argument("--template", action="store_true", help="print the template and exit")
    a = p.parse_args(argv)
    if a.template:
        if not a.table:
            p.error("--template needs --table")
        sys.stdout.write(template(a.table))
        return 0
    if not (a.db and a.table and a.file):
        p.error("--db, --table and --file are required (or use --template)")
    con = sqlite3.connect(a.db)
    con.row_factory = sqlite3.Row
    text = open(a.file, encoding="utf-8-sig").read()  # noqa: SIM115 - CLI entry point
    ids = [c for c in a.transpose.split(",")] if a.transpose else None
    result = load(con, a.table, text, transpose_ids=ids)
    con.close()
    import json
    sys.stdout.write(json.dumps(result, indent=2) + "\n")
    return 0 if not result["rejected"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
