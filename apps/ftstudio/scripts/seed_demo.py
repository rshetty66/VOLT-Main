"""One-command demo seed/reset:  python scripts/seed_demo.py [--scale N]"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from ftstudio.config import get_settings  # noqa: E402
from ftstudio.seed.generator import DataPackParams, generate_pack  # noqa: E402
from ftstudio.seed.store import seed_database  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed or reset the synthetic demo database")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--contracts", type=int, default=120)
    parser.add_argument("--anomaly-rate", type=float, default=0.06)
    args = parser.parse_args()

    settings = get_settings()
    params = DataPackParams(seed=args.seed, n_contracts=args.contracts,
                            anomaly_rate=args.anomaly_rate)
    pack = generate_pack(params)
    result = seed_database(settings.db_path, pack)
    print("Seeded synthetic demo database (deterministic, seed=%d)" % args.seed)
    for table, count in sorted(result["row_counts"].items()):
        print(f"  {table:28s} {count:>7,} rows")
    print(f"  database: {result['db_path']}")
    print("  label:    Synthetic demonstration data - not real bank data")


if __name__ == "__main__":
    main()
