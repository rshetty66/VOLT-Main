"""The Databricks executor behind a release.

The SDK takes a SQL string, so the parameter markers the planner emits are
rendered here: strings quoted and escaped, numbers left bare, booleans spelled.
Only values the caller produced (account codes, amounts, period names) travel
this way, and every one of them is quoted rather than interpolated blindly.

Configuration, all optional. The warehouse is always required; the credential
takes one of two shapes, because a laptop and a container hold it differently:

    VOLT_DATABRICKS_WAREHOUSE  the SQL warehouse id
    VOLT_DATABRICKS_PROFILE    a CLI profile name in ~/.databrickscfg (a laptop)
    DATABRICKS_HOST            the workspace URL, with DATABRICKS_TOKEN (a container:
    DATABRICKS_TOKEN           the SDK's own auth, no config file to mount)

When the warehouse or the credential is missing the executor is not configured,
releases are refused by the chain, and nothing pretends to have been posted.
"""
from __future__ import annotations

import os
from typing import Any

from .release import Executor, ReleaseError, Statement


def render(statement: Statement) -> str:
    """Substitutes the planner's markers with literals, escaping every string."""
    sql = statement.sql
    values = list(statement.params)
    parts: list[str] = []
    index = 0
    for char in sql:
        if char != "?":
            parts.append(char)
            continue
        if index >= len(values):
            raise ReleaseError("render", "more placeholders than values")
        parts.append(_literal(values[index]))
        index += 1
    if index != len(values):
        raise ReleaseError("render", f"{len(values) - index} values had no placeholder")
    return "".join(parts)


def _literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("\\", "\\\\").replace("'", "''") + "'"


def _profile() -> str | None:
    return os.environ.get("VOLT_DATABRICKS_PROFILE") or None


def _host_and_token() -> tuple[str, str] | None:
    host = os.environ.get("DATABRICKS_HOST")
    token = os.environ.get("DATABRICKS_TOKEN")
    return (host, token) if host and token else None


def configured() -> bool:
    """A warehouse, and a credential of either shape, is all a release needs."""
    if not os.environ.get("VOLT_DATABRICKS_WAREHOUSE"):
        return False
    return bool(_profile() or _host_and_token())


def make_executor() -> Executor | None:
    """A statement executor, or None when the warehouse is not configured."""
    if not configured():
        return None

    warehouse = os.environ["VOLT_DATABRICKS_WAREHOUSE"]

    try:
        from databricks.sdk import WorkspaceClient
        from databricks.sdk.service.sql import StatementState
    except ImportError as failure:  # pragma: no cover - depends on the install
        raise ReleaseError(
            "no_sdk", f"databricks-sdk is not installed: {failure} (pip install databricks-sdk)"
        ) from failure

    profile = _profile()
    if profile:
        client = WorkspaceClient(profile=profile)
    else:
        host, token = _host_and_token()  # keyword-only on the SDK client
        client = WorkspaceClient(host=host, token=token)

    def execute(statement: Statement) -> list[tuple]:
        response = client.statement_execution.execute_statement(
            warehouse_id=warehouse, statement=render(statement), wait_timeout="50s")
        while response.status.state in (StatementState.PENDING, StatementState.RUNNING):
            response = client.statement_execution.get_statement(response.statement_id)
        if response.status.state != StatementState.SUCCEEDED:
            raise ReleaseError("warehouse", str(response.status.error)[:300])
        return [tuple(row) for row in (response.result.data_array or [])]

    return execute
