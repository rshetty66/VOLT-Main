#!/usr/bin/env python
"""Smoke-test the rebuilt registry from your machine against the workspace SQL API.

    export DATABRICKS_HOST="https://adb-xxxxxxxx.azuredatabricks.net"
    export DATABRICKS_TOKEN="dapi..."
    python databricks/smoke_test.py --warehouse-id <sql-warehouse-id>

Runs the core counts and the FK anti-joins over the Statement Execution API and
compares against the expected registry shape. Exits non-zero on any failure.
Credentials are read from the environment only - never hardcode them.
"""

import argparse
import os
import sys
import time

EXPECTED = {
    "prd_product_master": 26,
    "stg_lifecycle_stage": 10,
    "evt_event_catalogue": 394,
    "arc_accounting_archetype": 75,
    "arc_posting_rule": 75,
    "arc_gaap_diff": 49,
    "fpr_finance_taxonomy": 152,
    "trn_transient_movement": 43,
    "xpl_inter_product": 49,
    "drv_fpa_driver": 84,
    "coa_account": 204,
}

FK_CHECKS = [
    ("evt_event_catalogue", "PRD_ID", "prd_product_master"),
    ("evt_event_catalogue", "STG_ID", "stg_lifecycle_stage"),
    ("evt_event_catalogue", "FPR_ID", "fpr_finance_taxonomy"),
    ("evt_event_catalogue", "ARC_ID", "arc_accounting_archetype"),
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warehouse-id", required=True)
    parser.add_argument("--catalog", default="finance_lab")
    parser.add_argument("--schema", default="registry")
    args = parser.parse_args()

    host = os.environ.get("DATABRICKS_HOST")
    token = os.environ.get("DATABRICKS_TOKEN")
    if not host or not token:
        print("Set DATABRICKS_HOST and DATABRICKS_TOKEN first.", file=sys.stderr)
        return 2

    from databricks import sql

    failures = []
    with sql.connect(server_hostname=host.removeprefix("https://"), http_path=args.warehouse_id, access_token=token) as connection:
        def count(table: str) -> int:
            with connection.cursor() as cursor:
                cursor.execute(f"SELECT count(*) FROM {args.catalog}.{args.schema}.{table}")
                return cursor.fetchone()[0]

        for table, expected in sorted(EXPECTED.items()):
            actual = count(table)
            status = "ok" if actual == expected else "FAIL"
            print(f"{status}: {table} = {actual} (expected {expected})")
            if actual != expected:
                failures.append(table)

        for child, key, parent in FK_CHECKS:
            with connection.cursor() as cursor:
                cursor.execute(
                    f"SELECT count(*) FROM {args.catalog}.{args.schema}.{child} c "
                    f"LEFT ANTI JOIN {args.catalog}.{args.schema}.{parent} p ON c.{key} = p.{key.replace('PRD', 'PRD').replace('STG', 'STG')}"
                )
                # parent join key matches the child column name for every pair we check here.
                orphans = cursor.fetchone()[0]
            status = "ok" if orphans == 0 else "FAIL"
            print(f"{status}: fk {child}.{key} -> {parent} ({orphans} orphans)")
            if orphans:
                failures.append(f"{child}.{key}")

    if failures:
        print(f"SMOKE TEST FAILED: {failures}", file=sys.stderr)
        return 1
    print("SMOKE TEST PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
