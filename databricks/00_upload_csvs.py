#!/usr/bin/env python
"""Upload the GSIB registry CSVs from apps/volt-console/server/knowledge/gsib into a UC Volume.

Run this on your machine, once (rerunnable - it overwrites):

    pip install databricks-sdk
    export DATABRICKS_HOST="https://adb-xxxxxxxx.azuredatabricks.net"
    export DATABRICKS_TOKEN="dapi..."
    python databricks/00_upload_csvs.py [--catalog finance_lab] [--schema registry]

The target Volume <catalog>.<schema>_files.raw_csv is created if missing. The workspace-side
ingestion notebook (01_ingest_registry.py) then reads the Volume and builds the tables.
"""

import argparse
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
CSV_DIR = REPO_ROOT / "apps" / "volt-console" / "server" / "knowledge" / "gsib"

VOLUME_FILE_LIMIT = 50 * 1024 * 1024  # single-file upload cap (UC volumes accept far more than this)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", default="finance_lab")
    parser.add_argument("--schema", default="registry")
    args = parser.parse_args()

    host = os.environ.get("DATABRICKS_HOST")
    token = os.environ.get("DATABRICKS_TOKEN")
    if not host or not token:
        print("Set DATABRICKS_HOST and DATABRICKS_TOKEN in the environment first.", file=sys.stderr)
        return 2

    from databricks.sdk import WorkspaceClient

    files = sorted(CSV_DIR.glob("*.csv"))
    if not files:
        print(f"No CSVs found in {CSV_DIR}", file=sys.stderr)
        return 1
    total = sum(f.stat().st_size for f in files)
    if total > VOLUME_FILE_LIMIT:
        print(f"CSV payload too large for one-shot upload: {total} bytes", file=sys.stderr)
        return 1

    client = WorkspaceClient(host=host, token=token)
    volume_name = f"{args.schema}_files"
    volume_path = f"/Volumes/{args.catalog}/{volume_name}/raw_csv"

    # Create the schema and volume if they do not exist (idempotent).
    from databricks.sdk.service.catalog import SchemaInfo, VolumeInfo, VolumeType

    try:
        client.warehouses  # touch to fail fast on auth problems
    except Exception as error:  # noqa: BLE001 - report any auth failure with context
        print(f"Authentication against {host} failed: {error}", file=sys.stderr)
        return 2

    try:
        client.schemas.create(SchemaInfo(catalog_name=args.catalog, name=volume_name.replace("_files", "")))
    except Exception:
        pass  # already exists
    try:
        client.volumes.create(VolumeInfo(catalog_name=args.catalog, schema_name=volume_name.replace("_files", ""), name=volume_name, volume_type=VolumeType.MANAGED))
    except Exception:
        pass  # already exists

    for f in files:
        remote = f"{volume_path}/{f.name}"
        with open(f, "rb") as handle:
            client.files.upload(remote, handle, overwrite=True)
        print(f"uploaded {f.name} -> {remote}")

    print(f"Done: {len(files)} CSVs in {volume_path}")
    print("Next: run databricks/01_ingest_registry.py inside the workspace.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
