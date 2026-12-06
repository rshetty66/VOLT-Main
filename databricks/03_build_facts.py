# Databricks notebook source
# MAGIC %md
# MAGIC # 03 - Instrument-level facts, built from the registry
# MAGIC
# MAGIC Creates the three priority-1 tables the product reads from:
# MAGIC
# MAGIC   fact_instrument    one row per instrument, with the non-financial attributes
# MAGIC   fact_event         one row per lifecycle event, resolved to a registry event type
# MAGIC   fact_journal_line  Dr/Cr lines from arc_posting_rule, one rules version per line
# MAGIC
# MAGIC The pilot portfolio is generated deterministically from the registry itself: each
# MAGIC product's own event route drives its instruments' events, and the posting rules
# MAGIC table drives the journals. Replace the generator with source feeds per wave; the
# MAGIC table contracts and gates stay the same. Gates fail the task, never warn.

# COMMAND ----------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "finance_lab"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "finance_lab", "registry"

T = lambda name: f"{CATALOG}.{SCHEMA}.{name}"  # noqa: E731

PILOT_PRODUCTS = ["PRD-01", "PRD-04", "PRD-05", "PRD-07", "PRD-14", "PRD-21"]
INSTRUMENTS_PER_PRODUCT = 200
RUN_ID = f"facts-{spark.sql('SELECT current_timestamp() AS t').first()['t']}".replace(" ", "T")
CHANNELS = ["branch", "digital", "broker", "partner"]
BRANCHES = ["0142", "0217", "0331", "0455", "0512", "0678"]
SEGMENTS = ["retail", "sme", "wealth", "corporate"]
GRADES = ["A", "B", "C", "D", "E", "F"]
SYSTEM_BY_PRODUCT = {
    "PRD-01": "Temenos Transact", "PRD-04": "TSYS", "PRD-05": "Temenos Transact",
    "PRD-07": "Temenos Transact", "PRD-14": "Temenos Transact", "PRD-21": "Murex MX.3",
}

# COMMAND ----------

import zlib
from pyspark.sql import functions as F, types as Ty

events = spark.table(T("evt_event_catalogue")).select(
    "evt_id", "prd_id", "stg_id", "arc_id", "fpr_id", "transaction_event", "accounting_event"
)
rules = spark.table(T("arc_posting_rule")).select(
    "arc_id", "debit_account", "debit_account_name", "credit_account", "credit_account_name"
)
print("registry events:", events.count(), "posting rules:", rules.count())

route = {}
for row in events.where(F.col("prd_id").isin(PILOT_PRODUCTS)).collect():
    route.setdefault(row["prd_id"], []).append(
        (row["evt_id"], row["stg_id"], row["arc_id"], row["fpr_id"], row["transaction_event"])
    )
rule_map = {r["arc_id"]: r for r in rules.collect()}

def pick(seq, seed, k):
    """Deterministic sample of k items from seq, stable for a given seed."""
    if not seq:
        return []
    idx = sorted({zlib.crc32(f"{seed}:{i}".encode()) % len(seq) for i in range(k)})
    return [seq[i] for i in idx]

# COMMAND ----------

inst_rows, event_rows, line_rows = [], [], []
for prd in PILOT_PRODUCTS:
    prd_events = route.get(prd, [])
    if not prd_events:
        continue
    for n in range(INSTRUMENTS_PER_PRODUCT):
        iid = f"{prd}-{n:05d}"
        h = zlib.crc32(iid.encode())
        balance = 50_000 + (h % 850_000)
        stage = 1 + (h >> 3) % 3
        channel = CHANNELS[h % len(CHANNELS)]
        inst_rows.append({
            "instrument_id": iid,
            "arrangement_id": f"ARR-{h % 900_000:06d}",
            "prd_id": prd,
            "stg_id": prd_events[-1][1],
            "customer_masked": f"CUS-{h % 90_000:05d}",
            "currency": "CAD",
            "balance_minor": balance * 100,
            "eir_bps": 250 + (h >> 5) % 400,
            "ifrs9_stage": stage,
            "dpd": [0, 0, 30, 60, 90][(h >> 7) % 5] if stage > 1 else 0,
            "collateral_id": f"COL-{h % 50_000:05d}" if prd in ("PRD-05", "PRD-14") else "",
            "channel": channel,
            "branch_id": BRANCHES[h % len(BRANCHES)] if channel == "branch" else "",
            "atm_id": f"ATM-{h % 400:04d}" if prd == "PRD-04" else "",
            "segment": SEGMENTS[(h >> 9) % len(SEGMENTS)],
            "risk_grade": GRADES[(h >> 11) % len(GRADES)],
            "ltv": round(0.40 + ((h >> 13) % 55) / 100, 2),
            "source_system": SYSTEM_BY_PRODUCT.get(prd, "Temenos Transact"),
            "src_row_id": f"SRC-{h:08d}",
            "run_id": RUN_ID,
            "valid_from": "2026-01-01",
            "valid_to": "9999-12-31",
        })
        k = 6 + (h >> 15) % 5
        for j, (evt_id, stg_id, arc_id, fpr_id, txn) in enumerate(pick(prd_events, iid, k)):
            day = 1 + (h >> (j + 1)) % 28
            month = 1 + ((h >> (j + 3)) % 3)
            ts = f"2026-{month:02d}-{day:02d} 12:00:00"
            low = (txn or "").lower()
            if "interest" in low:
                amount = int(balance * (250 + (h >> 5) % 400) / 10000 / 12 * 100)
            elif "payment" in low or "disbursement" in low:
                amount = int(balance * 0.0055 * 100)
            elif "fee" in low:
                amount = (45 + h % 205) * 100
            elif "allowance" in low or "ecl" in low:
                amount = int(balance * 0.0125 * stage * 100)
            else:
                amount = (100 + h % 4900) * 100
            eid = f"{iid}-{evt_id}-{j:02d}"
            event_rows.append({
                "event_id": eid, "instrument_id": iid, "evt_id": evt_id,
                "event_ts": ts, "posting_date": ts[:10], "amount_minor": amount,
                "currency": "CAD", "arc_id": arc_id, "fpr_id": fpr_id,
                "source_system": SYSTEM_BY_PRODUCT.get(prd, "Temenos Transact"),
                "src_batch": f"BATCH-{h % 900:03d}", "run_id": RUN_ID,
            })
            rule = rule_map.get(arc_id)
            # a rule with no accounts is a non-financial lifecycle event: it posts nothing
            if rule and rule["debit_account"] and rule["credit_account"]:
                for line_no, (acct, name, side) in enumerate(
                    [(rule["debit_account"], rule["debit_account_name"], "DR"),
                     (rule["credit_account"], rule["credit_account_name"], "CR")], start=1):
                    line_rows.append({
                        "journal_id": f"J-{eid}", "line_no": line_no, "event_id": eid,
                        "instrument_id": iid, "account": acct, "account_name": name,
                        "dr_cr": side, "amount_minor": amount, "currency": "CAD",
                        "dim_entity": "ENT-CA-01", "dim_cost_centre": f"CC-{BRANCHES[h % len(BRANCHES)]}",
                        "dim_product": prd, "dim_channel": channel, "dim_project": "",
                        "dim_intercompany": "", "dim_geography": "CA-ON",
                        "dim_segment": SEGMENTS[(h >> 9) % len(SEGMENTS)], "dim_scenario": "ACTUAL",
                        "rule_version": "v1", "run_id": RUN_ID,
                    })

print("instruments:", len(inst_rows), "events:", len(event_rows), "journal lines:", len(line_rows))

# COMMAND ----------

def write(df, name, partition=None):
    spark.sql(f"DROP TABLE IF EXISTS {T(name)}")
    w = df.write.format("delta").mode("overwrite")
    if partition:
        w = w.partitionBy(*partition)
    w.saveAsTable(T(name))
    print(f"wrote {name}: {spark.table(T(name)).count()} rows")

write(spark.createDataFrame(inst_rows), "fact_instrument")
write(spark.createDataFrame(event_rows), "fact_event", ["posting_date"])
write(spark.createDataFrame(line_rows), "fact_journal_line", ["dim_scenario"])

# COMMAND ----------

# Gates: every one must be zero failures. A breach raises and fails the task.
gates = []
def gate(name, sql, expect_zero=True):
    n = spark.sql(sql).first()[0]
    ok = (n == 0) if expect_zero else (n > 0)
    gates.append((name, "PASS" if ok else "FAIL", str(n)))
    return ok

gate("fact_instrument rows > 0", f"SELECT CASE WHEN count(*) > 0 THEN 0 ELSE 1 END FROM {T('fact_instrument')}")
gate("fact_event rows > 0", f"SELECT CASE WHEN count(*) > 0 THEN 0 ELSE 1 END FROM {T('fact_event')}")
gate("orphan events -> instrument", f"""
  SELECT count(*) FROM {T('fact_event')} e
  LEFT ANTI JOIN {T('fact_instrument')} i ON e.instrument_id = i.instrument_id""")
gate("orphan events -> archetype", f"""
  SELECT count(*) FROM {T('fact_event')} e
  LEFT ANTI JOIN {T('arc_accounting_archetype')} a ON e.arc_id = a.arc_id""")
gate("orphan journal -> event", f"""
  SELECT count(*) FROM {T('fact_journal_line')} l
  LEFT ANTI JOIN {T('fact_event')} e ON l.event_id = e.event_id""")
gate("journals balanced (Dr = Cr)", f"""
  SELECT count(*) FROM (
    SELECT journal_id, sum(CASE WHEN dr_cr = 'DR' THEN amount_minor ELSE -amount_minor END) AS d
    FROM {T('fact_journal_line')} GROUP BY journal_id HAVING d <> 0)""")
gate("journal lines carry an account", f"""
  SELECT count(*) FROM {T('fact_journal_line')} WHERE account IS NULL OR account = ''""")
gate("one current row per instrument", f"""
  SELECT count(*) FROM (
    SELECT instrument_id FROM {T('fact_instrument')}
    WHERE valid_to = '9999-12-31' GROUP BY instrument_id HAVING count(*) > 1)""")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {T('ops_gate_results')}")
results.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(T("ops_gate_results"))
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} fact-build gates failed: {failed}")
print(f"fact build PASSED - {len(gates)} gates - run {RUN_ID}")
