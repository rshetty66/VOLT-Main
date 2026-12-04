#!/usr/bin/env python
"""One-command pipeline: CSVs -> Unity Catalog -> validated `finance_lab.registry`.

Does by itself everything the README's manual run order describes:

    export DATABRICKS_HOST="https://adb-xxxxxxxx.azuredatabricks.net"
    export DATABRICKS_TOKEN="dapi..."        # a PAT, or skip both env vars and use
    export DATABRICKS_CONFIG_PROFILE="my-profile"   # the OAuth profile from `databricks auth login`
    python databricks/20_run_pipeline.py

Steps: verify auth -> create catalog/schema/volume -> upload the 39 CSVs ->
upload 01_ingest_registry + 02_validate_registry as notebooks under the
workspace folder -> run them as a job (serverless first, a minimal cluster as
fallback) -> smoke-test the rebuilt tables over the SQL Statement Execution
API. Credentials come from the environment only.
"""

import argparse
import os
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
CSV_DIR = REPO_ROOT / "apps" / "volt-console" / "server" / "knowledge" / "gsib"
NOTEBOOKS = ["01_ingest_registry.py", "02_validate_registry.py"]


def log(msg: str) -> None:
    print(msg, flush=True)


def connect(host: str | None, token: str | None):
    """Auth resolution: env token first, else the OAuth profile from ~/.databrickscfg
    (written by `databricks auth login`; DATABRICKS_CONFIG_PROFILE names it)."""
    from databricks.sdk import WorkspaceClient

    if token:
        client = WorkspaceClient(host=host, token=token)
    else:
        client = WorkspaceClient(host=host, profile=os.environ.get("DATABRICKS_CONFIG_PROFILE") or None)
    me = client.current_user.me()
    log(f"auth ok: {me.user_name} @ {client.config.host}")
    return client, me


def ensure_catalog_schema_volume(client, catalog: str, schema: str, volume: str) -> str:
    """Get-or-create each level. The metastore validates its storage root before the
    name-conflict check, so a blind create raises even for existing names on accounts
    where Default Storage replaced the metastore root - hence read first."""
    from databricks.sdk.service.catalog import VolumeType

    def get_or_create(get, create, label: str) -> None:
        try:
            get()
        except Exception:
            try:
                create()
                log(f"created {label}")
            except Exception as error:  # noqa: BLE001
                raise SystemExit(f"could not create {label}: {error}")

    get_or_create(lambda: client.catalogs.get(catalog), lambda: client.catalogs.create(name=catalog), f"catalog {catalog}")
    get_or_create(lambda: client.schemas.get(f"{catalog}.{schema}"), lambda: client.schemas.create(catalog_name=catalog, name=schema), f"schema {catalog}.{schema}")
    get_or_create(
        lambda: client.volumes.read(f"{catalog}.{schema}.{volume}"),
        lambda: client.volumes.create(catalog_name=catalog, schema_name=schema, name=volume, volume_type=VolumeType.MANAGED),
        f"volume {catalog}.{schema}.{volume}",
    )
    return f"/Volumes/{catalog}/{schema}/{volume}/raw_csv"


def upload_csvs(client, volume_path: str) -> None:
    files = sorted(CSV_DIR.glob("*.csv"))
    if not files:
        raise SystemExit(f"no CSVs found in {CSV_DIR}")
    for f in files:
        with open(f, "rb") as handle:
            client.files.upload(f"{volume_path}/{f.name}", handle, overwrite=True)
    log(f"uploaded {len(files)} CSVs -> {volume_path}")


def upload_notebooks(client, workspace_dir: str) -> list[str]:
    from databricks.sdk.service.workspace import ImportFormat, Language

    paths = []
    for name in NOTEBOOKS:
        source = REPO_ROOT / "databricks" / name
        path = f"{workspace_dir}/{name.removesuffix('.py')}"
        with open(source, "rb") as handle:
            client.workspace.upload(path, handle, format=ImportFormat.SOURCE, language=Language.PYTHON, overwrite=True)
        log(f"uploaded notebook -> {path}")
        paths.append(path)
    return paths


def pick_warehouse(client) -> tuple[str, str]:
    warehouses = list(client.warehouses.list())
    if not warehouses:
        raise SystemExit("no SQL warehouses in this workspace; create one and rerun")
    started = [w for w in warehouses if w.state == "RUNNING" and w.warehouse_type != "TYPE_DEPRECATED"]
    if started:
        w = sorted(started, key=lambda x: x.creator_name or "")[0]
        log(f"sql warehouse: {w.name} ({w.id}, {w.state})")
        return w.id, f"/sql/1.0/warehouses/{w.id}"
    serverless = [w for w in warehouses if w.enable_serverless_compute]
    if not serverless:
        raise SystemExit("no running SQL warehouse and none is serverless; start one and rerun")
    w = serverless[0]
    log(f"starting sql warehouse: {w.name} ({w.id})")
    client.warehouses.start(w.id).result()
    return w.id, f"/sql/1.0/warehouses/{w.id}"


def run_job(client, workspace_dir: str, catalog: str, schema: str) -> None:
    from databricks.sdk.service.jobs import NotebookTask, RunResultState, Task, TaskDependency

    ingest, validate = (f"{workspace_dir}/{name.removesuffix('.py')}" for name in NOTEBOOKS)
    tasks = [
        Task(task_key="ingest", notebook_task=NotebookTask(notebook_path=ingest, base_parameters={"CATALOG": catalog, "SCHEMA": schema})),
        Task(task_key="validate", notebook_task=NotebookTask(notebook_path=validate, base_parameters={"CATALOG": catalog, "SCHEMA": schema}), depends_on=[TaskDependency(task_key="ingest")]),
    ]
    job_name = f"gsib-registry-{catalog}-{schema}"
    job = next((j for j in client.jobs.list() if j.settings and j.settings.name == job_name), None)
    if job:
        client.jobs.delete(job.job_id)
    created = client.jobs.create(name=job_name, tasks=tasks)
    try:
        run = client.jobs.run_now(created.job_id).result()
    except Exception as error:
        raise SystemExit(
            "serverless job failed (serverless may be disabled for jobs in this workspace).\n"
            f"{error}\n"
            "Fix: enable serverless for jobs, or run 01_ingest_registry.py then 02_validate_registry.py "
            "attached to any all-purpose cluster."
        )
    state = run.state
    log(f"job run {run.run_id}: life_cycle={state.life_cycle_state}, result={state.result_state}")
    if state.result_state != RunResultState.SUCCESS:
        output = client.jobs.get_run(run.run_id, include_output=True).output
        details = (output and (output.error or output.notebook_output and output.notebook_output.result)) or "no output captured"
        raise SystemExit(f"job failed:\n{details}")


def sql_statement(client, warehouse_id: str, statement: str):
    from databricks.sdk.service.sql import StatementState

    response = client.statement_execution.execute_statement(
        warehouse_id=warehouse_id, statement=statement, wait_timeout="30s")
    while response.status.state in (StatementState.PENDING, StatementState.RUNNING):
        time.sleep(2)
        response = client.statement_execution.get_statement(response.statement_id)
    if response.status.state != StatementState.SUCCEEDED:
        raise SystemExit(f"sql failed: {response.status.error.message if response.status.error else response.status.state}")
    return response


def scalar(client, warehouse_id: str, statement: str):
    result = sql_statement(client, warehouse_id, statement).result
    if not result or not result.data_array:
        return 0
    return int(result.data_array[0][0])


def smoke(client, warehouse_id: str, catalog: str, schema: str) -> None:
    from smoke_test import EXPECTED, FK_CHECKS

    failures = []
    for table, expected in sorted(EXPECTED.items()):
        actual = scalar(client, warehouse_id, f"SELECT count(*) FROM {catalog}.{schema}.{table}")
        log(f"{'ok  ' if actual == expected else 'FAIL'} {table} = {actual} (expected {expected})")
        if actual != expected:
            failures.append(table)
    for child, key, parent in FK_CHECKS:
        orphans = scalar(
            client, warehouse_id,
            f"SELECT count(*) FROM {catalog}.{schema}.{child} c LEFT ANTI JOIN {catalog}.{schema}.{parent} p ON c.{key} = p.{key}")
        log(f"{'ok  ' if orphans == 0 else 'FAIL'} fk {child}.{key} -> {parent} ({orphans} orphans)")
        if orphans:
            failures.append(f"{child}.{key}")
    if failures:
        raise SystemExit(f"smoke test FAILED: {failures}")
    log("smoke test PASSED")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", default="finance_lab")
    parser.add_argument("--schema", default="registry")
    parser.add_argument("--workspace-dir", default=None,
                        help="workspace folder for the notebooks (default: /Workspace/Users/<you>/VOLT_Banking)")
    args = parser.parse_args()

    host = os.environ.get("DATABRICKS_HOST")
    token = os.environ.get("DATABRICKS_TOKEN")
    if not host and not os.environ.get("DATABRICKS_CONFIG_PROFILE"):
        print("Set DATABRICKS_HOST + DATABRICKS_TOKEN, or DATABRICKS_CONFIG_PROFILE (from `databricks auth login`).", file=sys.stderr)
        return 2

    client, me = connect(host, token)
    workspace_dir = args.workspace_dir or f"/Workspace/Users/{me.user_name}/VOLT_Banking"
    # Git Bash on Windows rewrites a leading /Workspace into the Git install dir; undo that.
    mangled = "C:/Program Files/Git/Workspace/"
    if workspace_dir.lower().startswith(mangled.lower()):
        workspace_dir = "/Workspace/" + workspace_dir[len(mangled):]
        log(f"note: rewrote mangled --workspace-dir to {workspace_dir}")

    volume = f"{args.schema}_files"
    volume_path = ensure_catalog_schema_volume(client, args.catalog, args.schema, volume)
    upload_csvs(client, volume_path)
    upload_notebooks(client, workspace_dir)
    warehouse_id, _ = pick_warehouse(client)
    run_job(client, workspace_dir, args.catalog, args.schema)
    smoke(client, warehouse_id, args.catalog, args.schema)

    log(f"registry rebuilt and validated: {args.catalog}.{args.schema} ({len(list(CSV_DIR.glob('*.csv')))} CSVs, {len(NOTEBOOKS)} notebooks in {workspace_dir})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
