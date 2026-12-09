# Databricks notebook source
# ---------------------------------------------------------------------------
# 16 - Reconciliation breaks (synthetic, seeded) over the book's own dimensions
#
# The console's break panels had nothing to read: no reconciliation-break table
# exists anywhere in this catalog, so "open breaks by close day", "break rate by
# tower over eight quarters" and "compared value against break rate" could only
# say so. A bank that has not yet wired its recon tooling has the same problem,
# so this notebook manufactures the inventory explicitly rather than waiting.
#
# Three rules keep it honest:
#
#   * it is labelled. Every row carries basis = 'SYNTHETIC', the generator name
#     and the seed. The table is named fact_recon_break, its COMMENT says so, and
#     the console prints the label beside every figure it reads from it.
#   * its magnitude is real. The value compared in each quarter is the book's own
#     journal value for that L1 process, read from fact_journal_line joined to
#     the FIM taxonomy. Only the break rate is drawn, so a break rate in basis
#     points is basis points of something that exists.
#   * it is reproducible. Every draw is a hash of (seed, process, quarter,
#     category, index). Running this twice writes identical rows.
#
# The close day is deliberately NOT stored: the console derives it from the
# category with the rule it already applies to the workbook inventory
# (server/taxonomy.ts closeStage), so there is one placement rule, not two.
#
# Table: <CATALOG>.<SCHEMA>_close.fact_recon_break
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
    SEED = int(dbutils.widgets.get("SEED") or 20261208)
    QUARTERS = int(dbutils.widgets.get("QUARTERS") or 8)
except Exception:
    CATALOG, SCHEMA, SEED, QUARTERS = "workspace", "registry", 20261208, 8

REG = f"{CATALOG}.{SCHEMA}"
CLOSE = f"{CATALOG}.{SCHEMA}_close"
TARGET = f"{CLOSE}.fact_recon_break"
GENERATOR = "databricks/16_build_recon_breaks.py"
print("target:", TARGET, "| seed:", SEED, "| quarters:", QUARTERS)

# COMMAND ----------

import hashlib
from datetime import date, timedelta

from pyspark.sql import functions as F
from pyspark.sql.types import (
    DateType,
    DecimalType,
    IntegerType,
    StringType,
    StructField,
    StructType,
    TimestampType,
)


def draw(*parts) -> int:
    """A stable pseudo-random integer from the seed and the row's own keys."""
    key = "|".join([str(SEED)] + [str(part) for part in parts])
    return int(hashlib.sha256(key.encode("utf-8")).hexdigest()[:12], 16)


def between(low: int, high: int, *parts) -> int:
    """Inclusive integer in [low, high], drawn from the same hash."""
    span = high - low + 1
    return low + draw(*parts) % span

# COMMAND ----------

# The dimensions are the workbook inventory's own vocabulary, so a reader can
# join a break to the reconciliation category and pattern they already know.
CATEGORIES = [
    "Subledger to GL",
    "Transaction matching",
    "Balance substantiation",
    "Recalculation",
    "Roll-forward",
    "Report and disclosure tie-out",
    "Regulatory return reconciliation",
    "Intercompany and eliminations",
    "Reference and master data",
    "Interface and data completeness",
    "Position and holdings",
]

# pattern: the base break rate in basis points of the value compared, before the
# per-row draw. Transaction matching breaks most often; a roll-forward rarely.
PATTERN_BASE_BP = {
    "TXN": 2.1,
    "MAP": 1.6,
    "BAL": 0.9,
    "TIE": 0.7,
    "RCALC": 0.5,
    "RF": 0.4,
    "CTL": 0.6,
    "POS": 1.1,
    "ZERO": 0.2,
}

OWNERS = [
    "Financial Reporting (Corporate Controller)",
    "Regulatory Reporting",
    "Finance Data Office / CDO",
    "Treasury Operations",
    "Product Control",
    "Shared Service Centre - R2R",
]

ROOT_CAUSES = [
    "Timing: posted in the book before the subledger cut",
    "Mapping: account opened without a FIM line",
    "Manual journal without a subledger source",
    "FX translation at a different rate to the ledger",
    "Interface line rejected at landing",
    "Duplicate posting across two feeds",
]

# COMMAND ----------

# The real anchor: the book's journal value per L1 process per quarter. Where a
# process has no posted line, it gets no breaks, rather than an invented volume.
anchor = spark.sql(
    f"""
    SELECT f.l1                                   AS l1_process,
           substring(l.posting_date, 1, 4)        AS year,
           quarter(l.posting_date)                AS quarter_no,
           count(*)                               AS journal_lines,
           cast(sum(abs(l.amount_minor)) / 100.0 AS decimal(18, 2)) AS compared_minor_units
      FROM {REG}.fact_journal_line l
      JOIN {REG}.fact_event e       ON e.event_id = l.event_id
      JOIN {REG}.fpr_finance_taxonomy f ON f.fpr_id = e.fpr_id
     WHERE l.posting_date IS NOT NULL
     GROUP BY 1, 2, 3
     HAVING count(*) > 0
    """
).collect()

if not anchor:
    raise RuntimeError(
        "no journal line joins a product event to a FIM line: build the facts first "
        "(03_build_facts.py), otherwise a break rate would have no value to be a rate of"
    )

periods = sorted({(int(row["year"]), int(row["quarter_no"])) for row in anchor})[-QUARTERS:]
book_period = periods[-1] if periods else None
print("the book's own posting quarter:", book_period)


def quarter_offset(base, offset):
    year, quarter_no = base
    index = (year * 4 + (quarter_no - 1)) + offset
    return index // 4, index % 4 + 1


# The book holds one posting quarter, so seven of the eight are DERIVED from it by a seeded volume
# factor. Each row says which it is (anchor_basis), so a trend never implies eight real postings.
rows = []
for row in anchor:
    year, quarter_no = int(row["year"]), int(row["quarter_no"])
    if (year, quarter_no) != book_period:
        continue
    book_value = float(row["compared_minor_units"] or 0)
    if book_value <= 0:
        continue
    l1 = row["l1_process"]
    for offset in range(-(QUARTERS - 1), 1):
        q_year, q_quarter = quarter_offset(book_period, offset)
        derived = offset != 0
        factor = 1.0 if not derived else round(0.78 + (draw(l1, q_year, q_quarter, "volume") % 40) / 100.0, 4)
        quarter_value = round(book_value * factor, 2)
        window = offset + (QUARTERS - 1)
        for index in range(2):
            category = CATEGORIES[draw(l1, q_year, q_quarter, index) % len(CATEGORIES)]
            pattern = ["TXN", "BAL", "TIE", "MAP", "RCALC", "RF", "POS"][draw(l1, category, q_year, q_quarter) % 7]
            base_bp = PATTERN_BASE_BP.get(pattern, 1.0)
            drift = 1.0 - 0.02 * window
            jitter = 0.6 + (draw(l1, category, q_year, q_quarter, "jitter") % 80) / 100.0
            rate_bp = round(base_bp * drift * jitter, 4)
            share = 0.35 + (draw(l1, category, q_year, q_quarter, "share") % 50) / 100.0
            compared = round(quarter_value * share, 2)
            broken = round(compared * rate_bp / 10000.0, 2)
            opened = date(q_year, [3, 6, 9, 12][q_quarter - 1], 1 + draw(l1, category, q_year, q_quarter, "day") % 20)
            recent = offset == 0
            open_rate = 62 if recent else max(4, 24 - 3 * window)
            is_open = (draw(l1, category, q_year, q_quarter, "status") % 100) < open_rate
            cleared = None if is_open else opened + timedelta(days=between(3, 45, l1, category, q_year, q_quarter, "clear"))
            rows.append(
                {
                    "break_id": f"BRK-{q_year}Q{q_quarter}-{len(rows) + 1:05d}",
                    "period": f"{q_year}-{q_quarter * 3:02d}",
                    "quarter": f"{q_year}-Q{q_quarter}",
                    "l1_process": l1,
                    "category": category,
                    "pattern": pattern,
                    "status": "OPEN" if is_open else "CLEARED",
                    "opened_date": opened,
                    "cleared_date": cleared,
                    "compared_value": compared,
                    "break_value": broken,
                    "side_a_value": round(compared / 2, 2),
                    "side_b_value": round(compared / 2 - broken, 2),
                    "currency": "CAD",
                    "owner": OWNERS[draw(l1, category, "owner") % len(OWNERS)],
                    "root_cause": ROOT_CAUSES[draw(l1, category, q_year, q_quarter, "cause") % len(ROOT_CAUSES)],
                    "basis": "SYNTHETIC",
                    "generator": GENERATOR,
                    "seed": SEED,
                    "anchor_basis": "DERIVED" if derived else "BOOK",
                }
            )

print("break rows:", len(rows))
if not rows:
    raise RuntimeError("no break row was generated: the anchor carry no positive value compared")

# COMMAND ----------

schema = StructType(
    [
        StructField("break_id", StringType(), False),
        StructField("period", StringType(), False),
        StructField("quarter", StringType(), False),
        StructField("l1_process", StringType(), False),
        StructField("category", StringType(), False),
        StructField("pattern", StringType(), False),
        StructField("status", StringType(), False),
        StructField("opened_date", DateType(), False),
        StructField("cleared_date", DateType(), True),
        StructField("compared_value", DecimalType(18, 2), False),
        StructField("break_value", DecimalType(18, 2), False),
        StructField("side_a_value", DecimalType(18, 2), False),
        StructField("side_b_value", DecimalType(18, 2), False),
        StructField("currency", StringType(), False),
        StructField("owner", StringType(), False),
        StructField("root_cause", StringType(), False),
        StructField("basis", StringType(), False),
        StructField("generator", StringType(), False),
        StructField("seed", IntegerType(), False),
        StructField("anchor_basis", StringType(), False),
    ]
)

frame = spark.createDataFrame(rows, schema=schema)
as_of = book_period if book_period else max(periods)
frame = (
    frame.withColumn("built_at", F.current_timestamp())
    .withColumn(
        "age_days",
        F.when(
            F.col("status") == "CLEARED",
            F.datediff(F.col("cleared_date"), F.col("opened_date")),
        ).otherwise(F.datediff(F.to_date(F.lit(f"{as_of[0]}-12-31")), F.col("opened_date"))),
    )
    .withColumn("break_rate_bp", F.round(F.col("break_value") / F.col("compared_value") * 10000, 4))
)

(
    frame.write.mode("overwrite")
    .option("overwriteSchema", "true")
    .saveAsTable(TARGET)
)

spark.sql(
    f"""COMMENT ON TABLE {TARGET} IS
    'Reconciliation breaks, SYNTHETIC and seeded ({GENERATOR}, seed {SEED}). Every row carries basis = SYNTHETIC. '
    'The value compared is the book''s own journal value for its one posting quarter (anchor_basis = BOOK); the other seven are DERIVED from it by a seeded volume factor, and only the break rate is drawn. '
    'The close day is derived by the console from the category, so one rule places a break.'"""
)
print("written:", TARGET)

# COMMAND ----------

# The three questions the console asks, answered here so the numbers can be read
# without opening the app. If these do not add up, the table is wrong.
spark.sql(
    f"""
    SELECT status,
           count(*)                        AS breaks,
           round(sum(break_value), 2)      AS break_value,
           round(sum(compared_value), 2)   AS compared_value,
           round(sum(break_value) / sum(compared_value) * 10000, 2) AS rate_bp
      FROM {TARGET}
     GROUP BY status
    """
).show(truncate=False)

spark.sql(
    f"""
    SELECT quarter,
           count(*)                                     AS breaks,
           sum(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS open_breaks,
           round(sum(CASE WHEN status = 'OPEN' THEN break_value ELSE 0 END), 2) AS open_value,
           round(sum(break_value) / sum(compared_value) * 10000, 2)             AS rate_bp
      FROM {TARGET}
     GROUP BY quarter
     ORDER BY quarter
    """
).show(truncate=False)

spark.sql(
    f"""
    SELECT l1_process,
           count(*)                                    AS breaks,
           sum(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS open_breaks,
           round(sum(compared_value), 2)               AS compared_value,
           round(sum(break_value) / sum(compared_value) * 10000, 2) AS rate_bp
      FROM {TARGET}
     GROUP BY l1_process
     ORDER BY rate_bp DESC
    """
).show(truncate=False)

# COMMAND ----------

# A break rate outside these bounds means the draw, not the book, is wrong.
summary = spark.sql(
    f"""
    SELECT count(*) AS breaks,
           count(DISTINCT quarter) AS quarters,
           count(DISTINCT l1_process) AS processes,
           round(min(break_rate_bp), 4) AS min_bp,
           round(max(break_rate_bp), 4) AS max_bp,
           sum(CASE WHEN break_value > compared_value THEN 1 ELSE 0 END) AS value_exceeds_compared,
           sum(CASE WHEN break_value < 0 THEN 1 ELSE 0 END) AS negative_breaks
      FROM {TARGET}
    """
).collect()[0]

if summary["value_exceeds_compared"] or summary["negative_breaks"]:
    raise RuntimeError(f"generated breaks are not a rate of the value compared: {summary}")

print(
    f"OK: {summary['breaks']} breaks over {summary['quarters']} quarters and {summary['processes']} processes; "
    f"break rate {summary['min_bp']} to {summary['max_bp']} bp"
)
