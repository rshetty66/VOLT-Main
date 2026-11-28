"""Deterministic finance metrics.

Every metric has: definition, grain, period, currency, source table, and
calculation logic. All values come from the seeded demo data - the LLM never
computes authoritative numbers.
"""
from __future__ import annotations

import sqlite3

METRIC_CATALOG: dict[str, dict] = {
    "close_late_tasks": {
        "definition": "Count of close tasks completed after their due day",
        "grain": "period", "currency": "count",
        "source_table": "close_task",
        "logic": "COUNT(*) WHERE status = 'late'",
    },
    "recon_breaks": {
        "definition": "Count of reconciliation items in break status",
        "grain": "period x recon_type", "currency": "count",
        "source_table": "fact_recon_item",
        "logic": "COUNT(*) WHERE status = 'break'",
    },
    "recon_aging_over_30d": {
        "definition": "Open recon breaks aged over 30 days",
        "grain": "period", "currency": "count",
        "source_table": "fact_recon_item",
        "logic": "COUNT(*) WHERE status='break' AND age_days > 30",
    },
    "late_journals": {
        "definition": "Journals flagged late in the period",
        "grain": "period x entity", "currency": "count",
        "source_table": "fact_journal_header",
        "logic": "SUM(late_flag)",
    },
    "actual_vs_budget_revenue": {
        "definition": "Actual revenue minus budget revenue",
        "grain": "period x BU x product", "currency": "CAD",
        "source_table": "fact_budget",
        "logic": "SUM(revenue WHERE scenario='actual') - SUM(revenue WHERE scenario='budget')",
    },
    "product_profitability": {
        "definition": "Actual revenue minus actual expense by product",
        "grain": "period x product", "currency": "CAD",
        "source_table": "fact_budget",
        "logic": "SUM(revenue - expense) WHERE scenario='actual'",
    },
    "cash_position": {
        "definition": "Cash actual and forecast by period and entity",
        "grain": "period x entity", "currency": "CAD",
        "source_table": "fact_cash",
        "logic": "SELECT cash_actual, cash_forecast",
    },
    "ecl_allowance": {
        "definition": "Total ECL plus overlays by stage (IFRS 9-style, illustrative)",
        "grain": "as_of period x stage", "currency": "CAD",
        "source_table": "fact_ecl_exposure",
        "logic": "SUM(ecl + overlay_amount) GROUP BY stage",
    },
    "nii": {
        "definition": "Net interest income: mortgage interest income less deposit interest expense",
        "grain": "period x entity", "currency": "CAD",
        "source_table": "fact_gl_balance",
        "logic": "SUM(3000) - SUM(3100)",
    },
}


def close_readiness(conn: sqlite3.Connection, period_id: str | None = None) -> dict:
    q = ("SELECT period_id, status, COUNT(*) n, AVG(actual_day - due_day) avg_delay "
         "FROM close_task {} GROUP BY period_id, status ORDER BY period_id")
    q = q.format("WHERE period_id = ?" if period_id else "")
    rows = conn.execute(q, (period_id,) if period_id else ()).fetchall()
    out: dict[str, dict] = {}
    for r in rows:
        d = out.setdefault(r["period_id"], {"late": 0, "on_time": 0, "avg_delay_days": 0.0})
        d[r["status"]] = r["n"]
        if r["status"] == "late" and r["avg_delay"] is not None:
            d["avg_delay_days"] = round(r["avg_delay"], 1)
    return out


def reconciliation_summary(conn: sqlite3.Connection, period_id: str | None = None) -> dict:
    where = "WHERE period_id = ?" if period_id else ""
    rows = conn.execute(
        f"SELECT status, recon_type, COUNT(*) n, AVG(age_days) avg_age "
        f"FROM fact_recon_item {where} GROUP BY status, recon_type",
        (period_id,) if period_id else (),
    ).fetchall()
    summary = {"matched": 0, "break": 0, "by_type": {}, "root_causes": {}}
    for r in rows:
        summary[r["status"]] += r["n"]
        summary["by_type"].setdefault(r["recon_type"], {})[r["status"]] = r["n"]
    rc_rows = conn.execute(
        f"SELECT root_cause, COUNT(*) n FROM fact_recon_item "
        f"{where} AND root_cause IS NOT NULL GROUP BY root_cause"
        if period_id else
        "SELECT root_cause, COUNT(*) n FROM fact_recon_item "
        "WHERE root_cause IS NOT NULL GROUP BY root_cause",
        (period_id,) if period_id else (),
    ).fetchall()
    summary["root_causes"] = {r["root_cause"]: r["n"] for r in rc_rows}
    return summary


def variance_bridge(conn: sqlite3.Connection, period_id: str | None = None) -> list[dict]:
    where = "WHERE scenario IN ('actual','budget','forecast')" + (" AND period_id = ?" if period_id else "")
    args = (period_id,) if period_id else ()
    rows = conn.execute(
        f"SELECT period_id, bu_id, scenario, SUM(revenue) rev, SUM(expense) exp "
        f"FROM fact_budget {where} GROUP BY period_id, bu_id, scenario", args
    ).fetchall()
    agg: dict[tuple, dict] = {}
    for r in rows:
        key = (r["period_id"], r["bu_id"])
        agg.setdefault(key, {})[r["scenario"]] = {"revenue": r["rev"], "expense": r["exp"]}
    bridge = []
    for (pid, bu), scen in sorted(agg.items()):
        a, b = scen.get("actual", {}), scen.get("budget", {})
        if a and b:
            bridge.append({
                "period_id": pid, "bu_id": bu,
                "actual_revenue": round(a["revenue"], 2),
                "budget_revenue": round(b["revenue"], 2),
                "revenue_variance": round(a["revenue"] - b["revenue"], 2),
                "actual_expense": round(a["expense"], 2),
                "budget_expense": round(b["expense"], 2),
                "expense_variance": round(a["expense"] - b["expense"], 2),
            })
    return bridge


def product_profitability(conn: sqlite3.Connection, period_id: str | None = None) -> list[dict]:
    where = "WHERE scenario = 'actual'" + (" AND period_id = ?" if period_id else "")
    args = (period_id,) if period_id else ()
    rows = conn.execute(
        f"SELECT p.product_name, b.period_id, SUM(b.revenue) rev, SUM(b.expense) exp "
        f"FROM fact_budget b JOIN dim_product p ON p.product_id = b.product_id "
        f"{where} GROUP BY p.product_name, b.period_id", args
    ).fetchall()
    return [{
        "product_name": r["product_name"], "period_id": r["period_id"],
        "revenue": round(r["rev"], 2), "expense": round(r["exp"], 2),
        "profit": round(r["rev"] - r["exp"], 2),
        "margin_pct": round(100.0 * (r["rev"] - r["exp"]) / r["rev"], 2) if r["rev"] else None,
    } for r in rows]


def cash_position(conn: sqlite3.Connection, period_id: str | None = None) -> list[dict]:
    where = "WHERE 1=1" + (" AND period_id = ?" if period_id else "")
    args = (period_id,) if period_id else ()
    rows = conn.execute(
        f"SELECT period_id, SUM(cash_actual) ca, SUM(cash_forecast) cf, "
        f"SUM(undrawn_facility) uf FROM fact_cash {where} GROUP BY period_id ORDER BY period_id",
        args).fetchall()
    return [{"period_id": r["period_id"], "cash_actual": round(r["ca"], 2),
             "cash_forecast": round(r["cf"], 2),
             "variance": round(r["ca"] - r["cf"], 2),
             "undrawn_facility": round(r["uf"], 2)} for r in rows]


def ecl_summary(conn: sqlite3.Connection, as_of_period: str | None = None) -> dict:
    where = ("WHERE as_of_period = (SELECT MAX(as_of_period) FROM fact_ecl_exposure)"
             if not as_of_period else "WHERE as_of_period = ?")
    args = () if not as_of_period else (as_of_period,)
    rows = conn.execute(
        f"SELECT stage, COUNT(*) n, SUM(ecl) ecl, SUM(overlay_amount) ov "
        f"FROM fact_ecl_exposure {where} GROUP BY stage ORDER BY stage", args).fetchall()
    by_stage = {r["stage"]: {"exposures": r["n"], "ecl": round(r["ecl"], 2),
                             "overlay": round(r["ov"], 2),
                             "total": round(r["ecl"] + r["ov"], 2)} for r in rows}
    total = round(sum(v["total"] for v in by_stage.values()), 2)
    return {"as_of_period": as_of_period or "latest", "by_stage": by_stage,
            "total_allowance": total, "model_note": "Illustrative demo inputs, not an approved ECL methodology"}


def nii(conn: sqlite3.Connection, period_id: str | None = None) -> list[dict]:
    where = "WHERE account_id IN ('3000','3100')" + (" AND period_id = ?" if period_id else "")
    args = (period_id,) if period_id else ()
    rows = conn.execute(
        f"SELECT period_id, account_id, SUM(amount) amt FROM fact_gl_balance {where} "
        f"GROUP BY period_id, account_id", args).fetchall()
    agg: dict[str, dict] = {}
    for r in rows:
        agg.setdefault(r["period_id"], {})[r["account_id"]] = r["amt"]
    return [{
        "period_id": pid,
        "interest_income": round(v.get("3000", 0.0), 2),
        "interest_expense": round(v.get("3100", 0.0), 2),
        "nii": round(v.get("3000", 0.0) + v.get("3100", 0.0), 2),
    } for pid, v in sorted(agg.items())]
