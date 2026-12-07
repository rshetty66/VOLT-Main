#!/usr/bin/env python
"""Upload and run one build notebook, without re-running the whole pipeline.

    DATABRICKS_CONFIG_PROFILE=my-profile python databricks/21_run_notebook.py \
        databricks/05_build_osfi_bridge.py [--catalog workspace] [--schema registry]

20_run_pipeline.py chains ingest -> validate -> facts -> r2r. While developing a
single downstream build that is minutes wasted per iteration, so this runs one
notebook as a one-task job and prints its exit value.
"""
import argparse
import os
import sys
from pathlib import Path

NOTEBOOK_DIR = "/Users/{user}/gsib-registry"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("notebook")
    parser.add_argument("--catalog", default=os.environ.get("VOLT_CATALOG", "workspace"))
    parser.add_argument("--schema", default=os.environ.get("VOLT_SCHEMA", "registry"))
    args = parser.parse_args()

    from databricks.sdk import WorkspaceClient
    from databricks.sdk.service.jobs import NotebookTask, RunResultState, Task
    from databricks.sdk.service.workspace import ImportFormat, Language

    client = WorkspaceClient(profile=os.environ.get("DATABRICKS_CONFIG_PROFILE") or None)
    me = client.current_user.me()
    print(f"auth ok: {me.user_name} @ {client.config.host}", flush=True)

    source = Path(args.notebook)
    if not source.exists():
        raise SystemExit(f"no such notebook: {source}")
    ws_dir = NOTEBOOK_DIR.format(user=me.user_name)
    ws_path = f"{ws_dir}/{source.stem}"
    client.workspace.mkdirs(ws_dir)
    with open(source, "rb") as handle:
        client.workspace.upload(
            ws_path, handle, format=ImportFormat.SOURCE,
            language=Language.PYTHON, overwrite=True)
    print(f"uploaded {source.name} -> {ws_path}", flush=True)

    job_name = f"volt-build-{source.stem}"
    for existing in client.jobs.list(name=job_name):
        client.jobs.delete(existing.job_id)

    task = Task(
        task_key=source.stem.replace("_", "-"),
        notebook_task=NotebookTask(
            notebook_path=ws_path,
            base_parameters={"CATALOG": args.catalog, "SCHEMA": args.schema}),
    )
    created = client.jobs.create(name=job_name, tasks=[task])
    print(f"job {created.job_id} running...", flush=True)
    waiter = client.jobs.run_now(created.job_id)
    run_id = waiter.run_id
    try:
        run = waiter.result()
        result_state = run.state.result_state
    except Exception as failure:  # noqa: BLE001
        print(f"run did not succeed: {type(failure).__name__}", flush=True)
        result_state = None
    detail = client.jobs.get_run(run_id)
    state = detail.state
    print(f"life_cycle={state.life_cycle_state} result={state.result_state}", flush=True)
    task_run_id = detail.tasks[0].run_id if detail.tasks else run_id
    if detail.tasks:
        print("task state:", detail.tasks[0].state.state_message, flush=True)
    try:
        output = client.jobs.get_run_output(task_run_id)
    except Exception as failure:  # noqa: BLE001
        print(f"no run output: {type(failure).__name__} {failure}", flush=True)
        output = None
    if output:
        note = output.notebook_output.result if output.notebook_output else None
        if note:
            print("exit value:", note, flush=True)
        error = getattr(output, "error", None)
        if error:
            print("error:", error, flush=True)
        trace = getattr(output, "error_trace", None)
        if trace and state.result_state != RunResultState.SUCCESS:
            print(trace[:4000], flush=True)

    if state.result_state != RunResultState.SUCCESS:
        sys.exit(1)


if __name__ == "__main__":
    main()
