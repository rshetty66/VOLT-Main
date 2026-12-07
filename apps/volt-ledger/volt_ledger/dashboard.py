"""The finance dashboard, read live from the warehouse.

The console renders whatever this returns. It used to render a file that
`databricks/wireframes/build_console_snapshot.py` wrote by hand, which meant the
screen could only ever show the moment the file was generated. The same queries
now run on request, in the one service allowed to hold a warehouse credential.

Shape compatibility is deliberate: this returns exactly the JSON the snapshot
did, so the console's types and screens did not have to change. `generated` is
kept in the old format and `generated_at` added beside it for anything that
wants a real timestamp.
"""
from __future__ import annotations

import datetime as _datetime
import time
from typing import Callable

from .release import Statement

Executor = Callable[[Statement], list[tuple]]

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
# No rule dimension exists: dim_gaap_ledger holds the two ledgers, and the rules that differ are the
# arc_ids that produced a delta.
GAAP_TOTALS = """
SELECT count(DISTINCT arc_id) AS rules,
       count(DISTINCT CASE WHEN upper(severity) = 'MATERIAL' THEN arc_id END) AS material_rules
FROM workspace.registry_gaap.fact_gaap_delta
"""
R2R_GATES = "SELECT gate, status, detail FROM workspace.registry_r2r.ops_r2r_gate_results ORDER BY gate"


def f(value) -> float:
    return float(value) if value is not None else 0.0


def i(value) -> int:
    return int(float(value)) if value not in (None, "", "null") else 0


def gates(executor: Executor, sql: str) -> list[dict]:
    """A gate set that cannot be read is a failing gate, not a missing section."""
    try:
        return [{"gate": r[0], "status": r[1], "detail": r[2]} for r in executor(Statement(sql))]
    except Exception as failure:  # pragma: no cover - exercised with a fake executor
        return [{"gate": "gate results not available", "status": "FAIL",
                 "detail": type(failure).__name__}]


def build(executor: Executor) -> dict:
    """Every section the console renders, read now. One statement per section."""
    coverage = [
        {"product": r[0], "group": r[1], "lob": r[2], "events": i(r[3]),
         "sources": r[4] or "", "instruments": i(r[5]), "journals": i(r[6]),
         "accounts": i(r[7]), "fim_lines": i(r[8]), "status": r[9], "note": r[10] or ""}
        for r in executor(Statement(COVERAGE))
    ]

    flows = [
        {"src": r[0], "arc": r[1], "event": r[2], "rule_dr": r[3], "rule_cr": r[4],
         "fpr": r[5], "domain": r[6], "line": r[7], "line4": r[8], "account": r[9],
         "account_name": r[10], "fs_line": r[11], "segment": r[12] or "unassigned",
         "product": r[13] or "unassigned", "journals": i(r[14]), "dr": f(r[15])}
        for r in executor(Statement(FLOWS))
    ]

    totals = executor(Statement(LINEAGE_TOTALS))[0]

    fx_currency = [
        {"currency": r[0], "lines": i(r[1]), "functional": f(r[2]), "expected": f(r[3]),
         "actual": f(r[4]), "difference": f(r[5]), "explained": f(r[6]),
         "residual": f(r[7]), "volt_rate": f(r[8]), "consol_rate": f(r[9])}
        for r in executor(Statement(FX_CURRENCY))
    ]
    fx_entity = [
        {"entity": r[0], "currency": r[1], "lines": i(r[2]), "functional": f(r[3]),
         "expected": f(r[4]), "actual": f(r[5]), "difference": f(r[6]),
         "explained": f(r[7]), "residual": f(r[8])}
        for r in executor(Statement(FX_ENTITY))
    ]

    close_run = [
        {"period": r[0], "entities": i(r[1]), "pre": f(r[2]), "elim": f(r[3]),
         "post": f(r[4]), "cta": f(r[5]), "status": r[6]}
        for r in executor(Statement(CLOSE_RUN))
    ]
    close_tasks = [{"stage": r[0], "tasks": i(r[1]), "complete": i(r[2])}
                   for r in executor(Statement(CLOSE_TASKS))]

    try:
        gaap_row = executor(Statement(GAAP_TOTALS))[0]
        gaap = {"rules": i(gaap_row[0]), "material_rules": i(gaap_row[1])}
    except Exception as failure:
        gaap = {"rules": 0, "material_rules": 0, "error": str(failure)[:200]}

    now = _datetime.datetime.now()
    return {
        "generated": now.strftime("%Y-%m-%d %H:%M"),
        "generated_at": now.isoformat(timespec="seconds"),
        "source": "warehouse",
        "catalog": "workspace",
        "coverage": {
            "products_total": len(coverage),
            "posted": sum(1 for c in coverage if c["status"] == "POSTED"),
            "uninstantiated": sum(1 for c in coverage if c["status"] == "NO_INSTRUMENTS"),
            "instruments": sum(c["instruments"] for c in coverage),
            "journal_pairs": sum(c["journals"] for c in coverage),
            "rows": coverage,
            "gates": gates(executor, COVERAGE_GATES),
        },
        "events": {
            "gates": gates(executor, EVENT_GATES),
            "gaps": [{"arc": r[0], "type": r[1], "journals": i(r[2]), "products": i(r[3]),
                      "reason": r[4] or ""} for r in executor(Statement(GAPS))],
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
            "gates": gates(executor, FX_GATES),
        },
        "close": {
            "runs": close_run,
            "tasks": close_tasks,
            "gates": gates(executor, CLOSE_GATES),
        },
        "gaap": {"totals": gaap, "gates": gates(executor, GAAP_GATES)},
        "r2r": {"gates": gates(executor, R2R_GATES)},
    }


class Cache:
    """One dashboard, reused for a few seconds.

    The screen polls; the warehouse bills per statement and does not need the
    same seventeen queries for every browser tab. A caller can always ask for a
    fresh read.
    """

    def __init__(self, ttl_seconds: int = 30) -> None:
        self.ttl = max(0, ttl_seconds)
        self.payload: dict | None = None
        self.built_at = 0.0
        self.seconds = 0.0

    def get(self, executor: Executor, *, refresh: bool = False) -> tuple[dict, bool]:
        """Returns the payload and whether it was rebuilt."""
        age = time.time() - self.built_at
        if not refresh and self.payload is not None and age < self.ttl:
            return self.payload, False
        started = time.time()
        payload = build(executor)
        payload["build_seconds"] = round(time.time() - started, 2)
        self.payload = payload
        self.built_at = time.time()
        return payload, True
