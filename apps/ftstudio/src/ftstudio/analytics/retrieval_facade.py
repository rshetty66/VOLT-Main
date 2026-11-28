"""Retrieval facade: the typed tool surface specialist agents are allowed to
call. Wraps the query service and domain metrics; nothing else reaches the
database. Every method returns the same result shape with provenance.
"""
from __future__ import annotations

import sqlite3

from ftstudio.analytics.query_service import QueryService
from ftstudio.analytics.sql_guard import QUERY_TEMPLATES, TABLE_ALLOWLIST
from ftstudio.domain import metrics


class RetrievalFacade:
    def __init__(self, db_path: str):
        self.queries = QueryService(db_path)

    # -- named templates (allowlisted by the SQL guard) ----------------
    def run_template(self, name: str, params: list | None = None,
                     row_limit: int = 500) -> dict:
        return self.queries.run_template(name, params, row_limit)

    def run_template_auto(self, name: str, row_limit: int = 500) -> dict:
        """Run a template filling each required binding with the latest
        demo period. Used by agents that don't carry explicit parameters."""
        placeholders = QUERY_TEMPLATES[name].count("?")
        params = [self._latest_period() for _ in range(placeholders)]
        return self.queries.run_template(name, params, row_limit)

    def _latest_period(self) -> str:
        row = self._conn().execute(
            "SELECT MAX(period_id) FROM dim_period").fetchone()
        return row[0] if row and row[0] else "2025-06"

    # -- knowledge search ------------------------------------------------
    def search_knowledge(self, scope: str = "") -> dict:
        like = f"%{scope.lower()}%" if scope else "%"
        return self.queries.run_template("knowledge_search", [like, like])

    # -- metric services (deterministic; wrapped in the same shape) ------
    def _wrap(self, rows: list[dict], label: str) -> dict:
        return {"template": label, "params": [], "columns": sorted(rows[0]) if rows else [],
                "rows": rows, "row_count": len(rows), "truncated": False,
                "provenance": {"database": "local demo (synthetic demonstration data)",
                               "readonly": True, "source_tables": [label]}}

    def variance_by_period(self, period_id: str | None = None) -> dict:
        return self._wrap(metrics.variance_bridge(self._conn(), period_id),
                          "fact_budget")

    def product_profitability(self, period_id: str | None = None) -> dict:
        return self._wrap(metrics.product_profitability(self._conn(), period_id),
                          "fact_budget")

    def cash_position(self, period_id: str | None = None) -> dict:
        return self._wrap(metrics.cash_position(self._conn(), period_id),
                          "fact_cash")

    def nii(self, period_id: str | None = None) -> dict:
        return self._wrap(metrics.nii(self._conn(), period_id), "fact_gl_balance")

    def ecl_by_period(self, as_of_period: str | None = None) -> dict:
        summary = metrics.ecl_summary(self._conn(), as_of_period)
        rows = [{"stage": k, **v} for k, v in summary["by_stage"].items()]
        return self._wrap(rows, "fact_ecl_exposure")

    def close_readiness(self, period_id: str | None = None) -> dict:
        data = metrics.close_readiness(self._conn(), period_id)
        rows = [{"period_id": k, **v} for k, v in data.items()]
        return self._wrap(rows, "close_task")

    def reconciliation_summary(self, period_id: str | None = None) -> dict:
        summary = metrics.reconciliation_summary(self._conn(), period_id)
        rows = [{"type": k, **v} for k, v in summary["by_type"].items()]
        return self._wrap(rows, "fact_recon_item")

    # -- catalog / connectors ---------------------------------------------
    def table_names(self) -> list[str]:
        return sorted(TABLE_ALLOWLIST)

    def catalog_tables(self) -> dict:
        conn = self._conn()
        names = [r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        return {"rows": [{"table": n} for n in names], "row_count": len(names),
                "provenance": {"readonly": True}}

    def connector_catalog(self) -> dict:
        from ftstudio.prototypes.library import CONNECTOR_CATALOG
        return {"rows": CONNECTOR_CATALOG, "row_count": len(CONNECTOR_CATALOG),
                "provenance": {"readonly": True}}

    def _conn(self) -> sqlite3.Connection:
        return self.queries._get_conn()
