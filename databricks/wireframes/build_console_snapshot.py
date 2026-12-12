"""Build the console's finance snapshot from Databricks.

The console never computes a number: it renders what a service hands it. This
script is that service's data feed, written as one JSON file the console server
loads at start.

    DATABRICKS_CONFIG_PROFILE=my-profile python build_console_snapshot.py \
        --out /c/PRT/.../apps/volt-console/server/knowledge/finance/finance.json

Sections: coverage, events, lineage, fx, close, gaap, r2r, lifecycle, schema. Every figure is a
query against workspace.registry*, registry_r2r, registry_fx, registry_close,
registry_gaap; nothing is typed in here.
"""
import argparse
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"

COVERAGE = """
SELECT prd_id, product_group, line_of_business, events_declared, sources_mapped,
       instruments, journals, accounts, fim_lines, coverage_status, coverage_note
FROM workspace.registry.prd_coverage ORDER BY journals DESC, prd_id
"""
EVENT_GATES = "SELECT gate, status, detail FROM workspace.registry.ops_product_event_gate_results ORDER BY gate"
GAPS = """
SELECT arc_id, gap_type, sum(journals) AS journals, count(*) AS products, max(reason) AS reason
FROM workspace.registry.ops_ledger_category_gaps GROUP BY 1,2 ORDER BY 3 DESC
"""
COVERAGE_GATES = "SELECT gate, status, detail FROM workspace.registry.ops_product_gate_results ORDER BY gate"
FLOWS = """
SELECT j.subledger_source_system AS src, j.journal_category AS arc,
       p.accounting_event AS event_name, p.debit_account AS rule_dr,
       p.credit_account AS rule_cr, p.fpr_id AS fpr, f.l1 AS domain,
       f.l3 AS line_name, f.l4 AS line4, l.account_code AS account_code,
       c.account_name, c.financial_statement_line_item AS fs_line,
       l.business_segment_code AS segment, l.product_code AS product,
       count(*) AS journals,
       round(sum(coalesce(l.debit_amount, 0)), 0) AS dr
FROM workspace.registry_r2r.journal_entry_line l
JOIN workspace.registry_r2r.journal_entry j ON j.journal_entry_id = l.journal_entry_id
JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category
JOIN workspace.registry.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id
JOIN workspace.registry_r2r.chart_of_accounts c ON c.account_code = l.account_code
GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12,13,14
ORDER BY journals DESC
"""
LINEAGE_TOTALS = """
SELECT (SELECT count(*) FROM workspace.registry_r2r.journal_entry) journals,
       (SELECT count(*) FROM workspace.registry_r2r.journal_entry_line) lines,
       (SELECT count(*) FROM workspace.registry.arc_posting_rule) rules,
       (SELECT count(DISTINCT fpr_id) FROM workspace.registry.arc_posting_rule) fprs,
       (SELECT count(*) FROM workspace.registry.fpr_finance_taxonomy) taxonomy,
       (SELECT count(DISTINCT account_code) FROM workspace.registry_r2r.journal_entry_line) accounts,
       (SELECT count(DISTINCT j.journal_entry_id) FROM workspace.registry_r2r.journal_entry j
          LEFT ANTI JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category)
         AS journals_outside_lineage
"""
FX_CURRENCY = """
SELECT currency, count(*) AS lines,
       round(sum(functional_amount), 0) AS functional,
       round(sum(volt_expected), 0) AS expected,
       round(sum(consolidation_actual), 0) AS actual,
       round(sum(difference), 0) AS difference,
       round(sum(explained_rate_version), 0) AS explained,
       round(sum(unexplained_residual), 0) AS residual,
       max(volt_rate) AS volt_rate, max(consolidation_rate) AS consol_rate
FROM workspace.registry_fx.v_fx_reconciliation v
GROUP BY 1 ORDER BY abs(sum(v.functional_amount)) DESC
"""
FX_ENTITY = """
SELECT legal_entity_code AS entity, currency, count(*) AS lines,
       round(sum(functional_amount), 0) AS functional,
       round(sum(volt_expected), 0) AS expected,
       round(sum(consolidation_actual), 0) AS actual,
       round(sum(difference), 0) AS difference,
       round(sum(explained_rate_version), 0) AS explained,
       round(sum(unexplained_residual), 0) AS residual
FROM workspace.registry_fx.v_fx_reconciliation v
GROUP BY 1,2 ORDER BY abs(sum(v.difference)) DESC LIMIT 40
"""
FX_GATES = "SELECT gate, status, detail FROM workspace.registry_fx.ops_fx_gate_results ORDER BY gate"
CLOSE_RUN = """
SELECT period_name, entities, pre_consolidation_total, eliminations,
       post_consolidation_total, translation_reserve, run_status
FROM workspace.registry_close.fact_consolidation_run ORDER BY period_name
"""
CLOSE_TASKS = """
SELECT stage_code, count(*) AS tasks,
       sum(CASE WHEN status = 'COMPLETE' THEN 1 ELSE 0 END) AS complete
FROM workspace.registry_close.fact_close_task WHERE period_name = (
  SELECT max(period_name) FROM workspace.registry_close.fact_close_task)
GROUP BY 1 ORDER BY 1
"""
CLOSE_GATES = "SELECT gate, status, detail FROM workspace.registry_close.ops_close_gate_results ORDER BY gate"
GAAP_GATES = "SELECT gate, status, detail FROM workspace.registry_gaap.ops_gaap_gate_results ORDER BY gate"
# The rule summary comes from the delta fact, because there is no rule dimension: dim_gaap_ledger
# holds the two ledgers, and the rules that differ are the arc_ids that produced a delta.
LIFECYCLE = """
SELECT e.prd_id, e.arc_id, e.fpr_id, e.stg_id, s.stage, e.transaction_event,
       e.ifrs_vs_gaap, e.difference_note
FROM workspace.registry.evt_event_catalogue e
JOIN workspace.registry.stg_lifecycle_stage s ON s.stg_id = e.stg_id
ORDER BY e.prd_id, e.stg_id, e.evt_id
"""
GAAP_TOTALS = """
SELECT count(DISTINCT arc_id) AS rules,
       count(DISTINCT CASE WHEN upper(severity) = 'MATERIAL' THEN arc_id END) AS material_rules
FROM workspace.registry_gaap.fact_gaap_delta
"""
R2R_GATES = "SELECT gate, status, detail FROM workspace.registry_r2r.ops_r2r_gate_results ORDER BY gate"
# Schema map (Data lineage > Schema map): the same reads the console makes live (server/schemaMap.ts readSchemaMap),
# stored so the map opens from the snapshot. First 6 columns of each table, plus key columns further along.
SCHEMA_WHERE = "table_schema LIKE 'registry%' AND table_name NOT LIKE 'ops\\_%'"
SCHEMA_COLUMNS = f"""
SELECT table_schema, table_name, column_name, data_type FROM workspace.information_schema.columns
WHERE {SCHEMA_WHERE} AND (ordinal_position <= 6 OR column_name RLIKE '(_id|_code)$')
ORDER BY table_schema, table_name, ordinal_position
"""
SCHEMA_COUNTS = f"""
SELECT table_schema, table_name, count(*) AS n FROM workspace.information_schema.columns
WHERE {SCHEMA_WHERE} GROUP BY table_schema, table_name
"""
SCHEMA_EDGES = """
SELECT DISTINCT source_table_full_name AS source, target_table_full_name AS target
FROM system.access.table_lineage
WHERE target_table_catalog = 'workspace' AND source_table_full_name IS NOT NULL
  AND event_date >= date_sub(current_date(), 90)
"""


def connect():
    client = WorkspaceClient(profile=PROFILE)

    def q(sql):
        resp = client.statement_execution.execute_statement(
            warehouse_id=WAREHOUSE, statement=sql, wait_timeout="50s")
        while resp.status.state in (StatementState.PENDING, StatementState.RUNNING):
            time.sleep(2)
            resp = client.statement_execution.get_statement(resp.statement_id)
        if resp.status.state != StatementState.SUCCEEDED:
            raise RuntimeError(str(resp.status.error)[:400])
        return resp.result.data_array or []

    return q


def f(v):
    return float(v) if v is not None else 0.0


def i(v):
    return int(float(v)) if v not in (None, "", "null") else 0


def gates(q, sql):
    try:
        return [{"gate": r[0], "status": r[1], "detail": r[2]} for r in q(sql)]
    except Exception as failure:
        return [{"gate": "gate results not available", "status": "FAIL",
                 "detail": type(failure).__name__}]


def build(q):
    coverage = [
        {"product": r[0], "group": r[1], "lob": r[2], "events": i(r[3]),
         "sources": r[4] or "", "instruments": i(r[5]), "journals": i(r[6]),
         "accounts": i(r[7]), "fim_lines": i(r[8]), "status": r[9], "note": r[10] or ""}
        for r in q(COVERAGE)
    ]

    flows = [
        {"src": r[0], "arc": r[1], "event": r[2], "rule_dr": r[3], "rule_cr": r[4],
         "fpr": r[5], "domain": r[6], "line": r[7], "line4": r[8], "account": r[9],
         "account_name": r[10], "fs_line": r[11], "segment": r[12] or "unassigned",
         "product": r[13] or "unassigned", "journals": i(r[14]), "dr": f(r[15])}
        for r in q(FLOWS)
    ]

    totals = q(LINEAGE_TOTALS)[0]

    fx_currency = [
        {"currency": r[0], "lines": i(r[1]), "functional": f(r[2]), "expected": f(r[3]),
         "actual": f(r[4]), "difference": f(r[5]), "explained": f(r[6]),
         "residual": f(r[7]), "volt_rate": f(r[8]), "consol_rate": f(r[9])}
        for r in q(FX_CURRENCY)
    ]
    fx_entity = [
        {"entity": r[0], "currency": r[1], "lines": i(r[2]), "functional": f(r[3]),
         "expected": f(r[4]), "actual": f(r[5]), "difference": f(r[6]),
         "explained": f(r[7]), "residual": f(r[8])}
        for r in q(FX_ENTITY)
    ]

    close_run = [
        {"period": r[0], "entities": i(r[1]), "pre": f(r[2]), "elim": f(r[3]),
         "post": f(r[4]), "cta": f(r[5]), "status": r[6]}
        for r in q(CLOSE_RUN)
    ]
    close_tasks = [{"stage": r[0], "tasks": i(r[1]), "complete": i(r[2])} for r in q(CLOSE_TASKS)]

    try:
        gaap_totals = q(GAAP_TOTALS)[0]
        gaap = {"rules": i(gaap_totals[0]), "material_rules": i(gaap_totals[1])}
    except Exception as failure:
        # A stale table name used to read as a clean ledger with no rules. Say what went wrong instead.
        gaap = {"rules": 0, "material_rules": 0, "error": str(failure)[:200]}

    lifecycle_rows = q(LIFECYCLE)
    lifecycle = {
        "stages": sorted({(r[3], r[4]) for r in lifecycle_rows}),
        "events": [{"product": r[0], "arc": r[1], "fpr": r[2], "stg": r[3], "event": r[5],
                    "gaap": r[6] or "", "note": r[7] or ""} for r in lifecycle_rows],
    }
    lifecycle["stages"] = [{"id": a, "stage": b} for a, b in lifecycle["stages"]]

    schema = {
        "columns": [{"table_schema": r[0], "table_name": r[1], "column_name": r[2], "data_type": r[3]}
                    for r in q(SCHEMA_COLUMNS)],
        "counts": [{"table_schema": r[0], "table_name": r[1], "n": i(r[2])} for r in q(SCHEMA_COUNTS)],
        "edges": [],
    }
    try:
        schema["edges"] = [{"source": r[0], "target": r[1]} for r in q(SCHEMA_EDGES)]
    except Exception:
        # Lineage system tables need their own grant; the tables still draw without lineage links.
        pass

    return {
        "generated": time.strftime("%Y-%m-%d %H:%M"),
        "catalog": "workspace",
        "coverage": {
            "products_total": len(coverage),
            "posted": sum(1 for c in coverage if c["status"] == "POSTED"),
            "uninstantiated": sum(1 for c in coverage if c["status"] == "NO_INSTRUMENTS"),
            "instruments": sum(c["instruments"] for c in coverage),
            "journal_pairs": sum(c["journals"] for c in coverage),
            "rows": coverage,
            "gates": gates(q, COVERAGE_GATES),
        },
        "events": {
            "gates": gates(q, EVENT_GATES),
            "gaps": [{"arc": r[0], "type": r[1], "journals": i(r[2]),
                      "products": i(r[3]), "reason": r[4] or ""} for r in q(GAPS)],
        },
        "lineage": {
            "journals": i(totals[0]), "lines": i(totals[1]), "rules": i(totals[2]),
            "fprs": i(totals[3]), "taxonomy": i(totals[4]), "accounts": i(totals[5]),
            "journals_outside_lineage": i(totals[6]),
            "domains": sorted({fl["domain"] for fl in flows}),
            "flows": flows,
        },
        "fx": {
            "lines": sum(c["lines"] for c in fx_currency),
            "currencies": len(fx_currency),
            "difference": sum(c["difference"] for c in fx_currency),
            "explained": sum(c["explained"] for c in fx_currency),
            "residual": sum(c["residual"] for c in fx_currency),
            "by_currency": fx_currency,
            "by_entity": fx_entity,
            "gates": gates(q, FX_GATES),
        },
        "close": {
            "runs": close_run,
            "tasks": close_tasks,
            "gates": gates(q, CLOSE_GATES),
        },
        "gaap": {"totals": gaap, "gates": gates(q, GAAP_GATES)},
        "r2r": {"gates": gates(q, R2R_GATES)},
        "lifecycle": lifecycle,
        "schema": schema,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="console-finance.json")
    args = parser.parse_args()
    payload = build(connect())
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    print(json.dumps({
        "out": str(out), "bytes": out.stat().st_size,
        "products": payload["coverage"]["products_total"],
        "posted": payload["coverage"]["posted"],
        "flows": len(payload["lineage"]["flows"]),
        "currencies": payload["fx"]["currencies"],
        "gates": {"coverage": len(payload["coverage"]["gates"]),
                  "events": len(payload["events"]["gates"]),
                  "fx": len(payload["fx"]["gates"]),
                  "close": len(payload["close"]["gates"]),
                  "gaap": len(payload["gaap"]["gates"]),
                  "r2r": len(payload["r2r"]["gates"])},
    }, indent=2))
