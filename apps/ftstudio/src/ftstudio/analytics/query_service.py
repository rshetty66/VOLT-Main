"""Read-only analytics query service.

Executes allowlisted, parameterized queries against the local demo database
and returns typed results with provenance. Used by the chat layer, the chart
builder, and the analytics-query specialist agent.
"""
from __future__ import annotations

import sqlite3
from typing import Any

from ftstudio.analytics.sql_guard import (
    QUERY_TEMPLATES,
    TABLE_ALLOWLIST,
    SqlGuardError,
    check_sql,
    check_template_name,
)
from ftstudio.seed.store import connect

DEFAULT_ROW_LIMIT = 500
MAX_ROW_LIMIT = 2000


class QueryService:
    def __init__(self, db_path: str):
        self.db_path = db_path
        self._conn: sqlite3.Connection | None = None

    def _get_conn(self) -> sqlite3.Connection:
        if self._conn is None:
            self._conn = connect(self.db_path)  # PRAGMA query_only = ON
        return self._conn

    def close(self) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    def run_template(self, name: str, params: list[Any] | None = None,
                     row_limit: int = DEFAULT_ROW_LIMIT) -> dict:
        """Run a named, allowlisted template with bound parameters."""
        check_template_name(name)
        sql = QUERY_TEMPLATES[name]
        check_sql(sql)  # defense in depth even for internal templates
        limit = max(1, min(int(row_limit or DEFAULT_ROW_LIMIT), MAX_ROW_LIMIT))
        conn = self._get_conn()
        try:
            cur = conn.execute(sql, tuple(params or []))
            rows = cur.fetchmany(limit + 1)
            truncated = len(rows) > limit
            rows = rows[:limit]
            columns = [d[0] for d in cur.description] if cur.description else []
        except sqlite3.Error as exc:
            raise SqlGuardError(f"query execution failed: {exc}", code="sql_execution_error") from exc
        return {
            "template": name,
            "params": list(params or []),
            "columns": columns,
            "rows": [dict(zip(columns, r)) for r in rows],
            "row_count": len(rows),
            "truncated": truncated,
            "row_limit": limit,
            "provenance": {
                "database": "local demo (synthetic demonstration data)",
                "readonly": True,
                "source_tables": sorted(
                    {t for t in _tables_in(sql)} & TABLE_ALLOWLIST),
            },
        }


def _tables_in(sql: str) -> list[str]:
    import re
    return re.findall(r"\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_]*)", sql, re.IGNORECASE)
