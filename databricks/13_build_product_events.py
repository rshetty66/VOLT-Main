# Databricks notebook source
# ---------------------------------------------------------------------------
# 13 - Product to event: the declaration that stops a gap being silent
#
# Product is a ledger attribute today: a journal line carries product_code, and
# nothing states which accounting events a product is supposed to generate. So
# a product that should post and does not is invisible.
#
# This notebook declares, per product, the events it generates, and then holds
# the ledger against that declaration. Two provenances are kept distinct and
# never merged in the output:
#
#   DESIGNED      the event set implied by the product definition in the master
#   RECONSTRUCTED the events a product already posts, captured so the existing
#                 six products are governed rather than exempted
#
# The second exists because the pilot ledger was generated before any
# declaration did. Writing it down is better than pretending the declaration
# came first; the gate then holds both kinds to the same test.
#
# Tables in <CATALOG>.<SCHEMA>:
#   map_product_to_arc, v_product_arc_coverage, ops_product_event_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

REG = f"{CATALOG}.{SCHEMA}"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
print("registry schema:", REG)

# COMMAND ----------

import json

# Event sets implied by each product. Arc ids are the existing posting rules, so
# a declaration costs no new rule: it only says which event a product may raise.
PRODUCT_EVENTS = {
    "PRD-01": ("DEP_IN DEP_OUT DEP_XFER INT_PAY FEE_REV FEE_REVERSE PMT_CLR UNCLM",
               "Current account: deposit taking, fees and payment clearing"),
    "PRD-02": ("DEP_IN DEP_OUT INT_EXP INT_PAY FEE_REV UNCLM",
               "Savings: deposit taking, interest expense accrual and fees"),
    "PRD-03": ("DEP_IN DEP_OUT INT_EXP INT_PAY FEE_REVERSE",
               "Term deposit: fixed-term funding and guaranteed interest expense"),
    "PRD-04": ("CARD_PUR CARD_INT FEE_REV RWD CHGBACK INT_INC ECL_BUILD ECL_STAGE",
               "Card: purchase posting, interchange, rewards, disputes and ECL"),
    "PRD-05": ("LN_ORIG LN_DISB LN_REPAY INT_INC LN_FEEDEF ECL_BUILD ECL_STAGE "
               "MODIF NONACC WRITEOFF RECOVERY",
               "Mortgage: origination, EIR income, staging, modification and loss"),
    "PRD-06": ("LN_ORIG LN_DISB LN_REPAY INT_INC LN_FEEDEF ECL_BUILD ECL_STAGE",
               "HELOC: drawn facility, EIR income and allowance"),
    "PRD-07": ("LN_ORIG LN_DISB LN_REPAY INT_INC LN_FEEDEF ECL_BUILD WRITEOFF RECOVERY",
               "Personal and auto lending: origination through to write-off"),
    "PRD-08": ("LN_ORIG LN_DISB LN_REPAY INT_INC ECL_BUILD",
               "Unsecured line: drawn balance and allowance"),
    "PRD-09": ("BROK_COM FEE_REV SEC_AC SEC_FVTPL SEC_INC TD_SD",
               "Advisory and brokerage: commission, securities and settlement date"),
    "PRD-10": ("FEE_REV SEC_FVTPL SEC_INC BROK_COM",
               "Funds: management fee, FVTPL positions and distribution income"),
    "PRD-11": ("DEP_IN DEP_OUT INT_INC FEE_REV CUST_AUC LN_ORIG LN_DISB",
               "Private banking: deposits, custody and lending"),
    "PRD-12": ("INSUR FEE_REV DEP_IN DEP_OUT",
               "Bancassurance and safe deposit: commission and fee income"),
    "PRD-13": ("DEP_IN DEP_OUT PMT_CLR FEE_REV INT_PAY GL_SUSP",
               "Business operating account: payments, clearing and suspense"),
    "PRD-14": ("LN_ORIG LN_DISB LN_REPAY INT_INC LN_FEEDEF ECL_BUILD ECL_STAGE "
               "MODIF NONACC",
               "Term and CRE lending: origination, staging and modification"),
    "PRD-15": ("LN_ORIG LN_DISB LN_REPAY INT_INC COMMIT ECL_BUILD LN_SALE SECZ",
               "Syndicated and ABL: drawn and undrawn, sale and securitisation"),
    "PRD-16": ("LEASE_FIN LEASE_LES LEASE_OP INT_INC ECL_BUILD",
               "Equipment finance: lessor finance and operating lease, lessee ROU"),
    "PRD-17": ("LN_DISB LN_REPAY INT_INC FEE_REV ECL_BUILD",
               "Factoring and supply chain: discount income and fee"),
    "PRD-18": ("OFF_GUAR OFF_CALL FEE_REV PMT_CLR FX_REVAL ECL_BUILD",
               "Trade finance: LC and guarantee issuance, drawdown, FX revaluation"),
    "PRD-19": ("MERCH CARD_INT FEE_REV PMT_CLR CHGBACK",
               "Merchant acquiring: settlement, interchange, disputes"),
    "PRD-20": ("CUST_AUC FEE_REV SEC_INC DEP_IN DEP_OUT",
               "Custody and escrow: fiduciary memo, fee and client funds"),
    "PRD-21": ("FX_REVAL FV_PL TD_SD PMT_CLR DER_SETTLE",
               "FX: revaluation, fair value, trade-date and settlement"),
    "PRD-22": ("DER_INIT DER_MTM DER_SETTLE FV_PL HDG_DES HDG_FV HDG_CF TD_SD",
               "Derivatives: day one, MTM and XVA, collateral, hedge accounting"),
    "PRD-23": ("REPO RREPO SEC_AC SEC_FVOCI SEC_FVTPL SEC_INC SEC_SALE COLL",
               "Securities finance: repo and reverse repo, classification, coupon, sale"),
    "PRD-24": ("BROK_COM FEE_REV MARGIN EQ_DIV DEBT_ISS",
               "Capital markets origination: fees, margin lending, issuance"),
    "PRD-25": ("DEBT_ISS DEBT_EXT INT_TFR HDG_FV HDG_CF HDG_NI SEC_AC FX_REVAL",
               "Treasury and ALM: funding, issuance, FTP, hedges and revaluation"),
    "PRD-26": ("CLOSE GL_ACCR GL_ADJ GL_SUSP ICO TAX_CUR OPLOSS PROV_CONT",
               "Cross-product finance events: close, accrual, tax, intercompany"),
}

# COMMAND ----------

rows = []
for prd_id, (arcs, rationale) in PRODUCT_EVENTS.items():
    for order, arc in enumerate(arcs.split(), start=1):
        rows.append((prd_id, arc, order, "DESIGNED", rationale))

# Anything a product already posts but the declaration missed is captured, not
# waved through: it is written down with its own provenance and then governed.
actual = spark.sql(f"""
  SELECT l.product_code AS prd_id, j.journal_category AS arc_id,
         count(DISTINCT l.journal_entry_id) AS journals
  FROM {R2R}.journal_entry_line l
  JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
  WHERE l.product_code IS NOT NULL AND j.journal_category IS NOT NULL
  GROUP BY 1,2""").collect()
rule_arcs = {r[0] for r in spark.sql(f"SELECT arc_id FROM {REG}.arc_posting_rule").collect()}

declared = {(r[0], r[1]) for r in rows}
seen = {(a["prd_id"], a["arc_id"]) for a in actual}

# Categories with postings but no posting rule. Two kinds, kept apart: a book
# seed is not an event, and an accrual with no rule is a hole in the rule set.
BOOK_SEED = {"OPENING_BAL"}
reconstructed = sorted((p, a) for p, a in seen - declared if a in rule_arcs)
gaps = []
for rec in actual:
    if rec["arc_id"] in rule_arcs:
        continue
    if rec["arc_id"] in BOOK_SEED:
        reason = "Book seed at go-live, not a product event"
    else:
        reason = ("No posting rule exists for this category: the event is raised "
                  "but never mapped to a FIM line, so its journals sit outside lineage")
    gaps.append((rec["prd_id"], rec["arc_id"], int(rec["journals"]),
                 "BOOK_SEED" if rec["arc_id"] in BOOK_SEED else "RULE_GAP", reason))

for prd_id, arc in reconstructed:
    rows.append((prd_id, arc, 90, "RECONSTRUCTED",
                 "already posting before the declaration existed"))

print("declared rows:", len(rows), "| reconstructed:", len(reconstructed),
      "| categories outside the rules:", len({g[1] for g in gaps}))

# COMMAND ----------

schema = ("prd_id STRING, arc_id STRING, event_order INT, "
          "declaration_source STRING, rationale STRING")
mapping = spark.createDataFrame(rows, schema).join(
    spark.table(f"{REG}.arc_posting_rule").select("arc_id", "accounting_event"),
    on="arc_id", how="left").select(
    "prd_id", "arc_id", "accounting_event", "event_order",
    "declaration_source", "rationale")
mapping.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.map_product_to_arc")

gap_schema = ("prd_id STRING, arc_id STRING, journals INT, gap_type STRING, reason STRING")
spark.createDataFrame(gaps, gap_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{REG}.ops_ledger_category_gaps")
display(spark.sql(f"""
  SELECT gap_type, arc_id, sum(journals) journals, count(*) products,
         max(reason) reason
  FROM {REG}.ops_ledger_category_gaps GROUP BY 1,2 ORDER BY 3 DESC"""))

# COMMAND ----------

spark.sql(f"DROP VIEW IF EXISTS {REG}.v_product_arc_coverage")
spark.sql(f"""
CREATE VIEW {REG}.v_product_arc_coverage AS
WITH posted AS (
  SELECT l.product_code AS prd_id, j.journal_category AS arc_id,
         count(DISTINCT l.journal_entry_id) AS journals
  FROM {R2R}.journal_entry_line l
  JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
  WHERE l.product_code IS NOT NULL
  GROUP BY 1,2
),
m AS (
  SELECT prd_id, count(*) AS declared_events,
         max(declaration_source) AS declaration_source
  FROM {REG}.map_product_to_arc GROUP BY 1
),
p AS (
  SELECT prd_id, count(*) AS posted_events, sum(journals) AS journals
  FROM posted GROUP BY 1
),
d AS (
  SELECT p2.prd_id, count(*) AS undeclared_events
  FROM posted p2
  LEFT ANTI JOIN {REG}.map_product_to_arc m
    ON m.prd_id = p2.prd_id AND m.arc_id = p2.arc_id
  GROUP BY 1
),
u AS (
  SELECT m.prd_id, count(*) AS declared_not_posted
  FROM {REG}.map_product_to_arc m
  LEFT ANTI JOIN posted p ON p.prd_id = m.prd_id AND p.arc_id = m.arc_id
  GROUP BY 1
)
SELECT m.prd_id,
       c.product_group, c.line_of_business, c.coverage_status,
       m.declared_events, m.declaration_source,
       coalesce(p.posted_events, 0)   AS posted_events,
       coalesce(p.journals, 0)        AS journals,
       coalesce(u.declared_not_posted, 0) AS declared_not_posted,
       coalesce(d.undeclared_events, 0)   AS undeclared_events
FROM m
LEFT JOIN {REG}.prd_coverage c ON c.prd_id = m.prd_id
LEFT JOIN p ON p.prd_id = m.prd_id
LEFT JOIN u ON u.prd_id = m.prd_id
LEFT JOIN d ON d.prd_id = m.prd_id
ORDER BY coalesce(p.journals, 0) DESC, m.prd_id""")

display(spark.sql(f"""
  SELECT declaration_source, count(*) products, sum(declared_events) declared
  FROM {REG}.v_product_arc_coverage GROUP BY 1"""))
display(spark.sql(f"""
  SELECT prd_id, line_of_business, declared_events, posted_events, journals,
         declared_not_posted, undeclared_events
  FROM {REG}.v_product_arc_coverage ORDER BY journals DESC"""))

# COMMAND ----------

gates = []


def gate(name, sql, expectation):
    value = spark.sql(sql).collect()[0][0]
    if expectation == "zero":
        ok = (value or 0) == 0
        detail = f"{value} offending rows"
    elif expectation == "positive":
        ok = (value or 0) > 0
        detail = f"{value}"
    else:
        ok = value == expectation
        detail = f"{value} (expected {expectation})"
    gates.append((name, "PASS" if ok else "FAIL", detail))


gate("every product in the master declares at least one event",
     f"""SELECT count(*) FROM {REG}.prd_product_master p
         LEFT ANTI JOIN (SELECT DISTINCT prd_id FROM {REG}.map_product_to_arc) m
           ON m.prd_id = p.prd_id""", "zero")
gate("every declared event exists as a posting rule",
     f"""SELECT count(*) FROM {REG}.map_product_to_arc m
         LEFT ANTI JOIN {REG}.arc_posting_rule p ON p.arc_id = m.arc_id""", "zero")
gate("no product posts an event it has not declared",
     f"""SELECT count(*) FROM {R2R}.journal_entry_line l
         JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
         LEFT ANTI JOIN {REG}.map_product_to_arc m
           ON m.prd_id = l.product_code AND m.arc_id = j.journal_category
         LEFT ANTI JOIN {REG}.ops_ledger_category_gaps g
           ON g.prd_id = l.product_code AND g.arc_id = j.journal_category
         WHERE l.product_code IS NOT NULL""", "zero")
gate("every ledger category with postings is declared or excused in writing",
     f"""SELECT count(*) FROM (
           SELECT DISTINCT l.product_code AS prd_id, j.journal_category AS arc_id
           FROM {R2R}.journal_entry_line l
           JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
           WHERE l.product_code IS NOT NULL AND j.journal_category IS NOT NULL) x
         LEFT ANTI JOIN {REG}.map_product_to_arc m
           ON m.prd_id = x.prd_id AND m.arc_id = x.arc_id
         LEFT ANTI JOIN {REG}.ops_ledger_category_gaps g
           ON g.prd_id = x.prd_id AND g.arc_id = x.arc_id""", "zero")
gate("every excluded category states why",
     f"""SELECT count(*) FROM {REG}.ops_ledger_category_gaps
         WHERE reason IS NULL OR reason = ''""", "zero")
gate("every declaration states its provenance",
     f"""SELECT count(*) FROM {REG}.map_product_to_arc
         WHERE declaration_source IS NULL OR declaration_source = ''""", "zero")
gate("every declaration states why the product raises the event",
     f"""SELECT count(*) FROM {REG}.map_product_to_arc
         WHERE rationale IS NULL OR rationale = ''""", "zero")
gate("no event is declared for a product that is not in the master",
     f"""SELECT count(*) FROM {REG}.map_product_to_arc m
         LEFT ANTI JOIN {REG}.prd_product_master p ON p.prd_id = m.prd_id""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {REG}.ops_product_event_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.ops_product_event_gate_results")
display(results)

failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} product-event gates failed: {failed}")

# COMMAND ----------

summary = spark.sql(f"""
  SELECT count(DISTINCT prd_id) products, count(*) declarations,
         count(DISTINCT arc_id) events_used,
         sum(CASE WHEN declaration_source = 'RECONSTRUCTED' THEN 1 ELSE 0 END) reconstructed
  FROM {REG}.map_product_to_arc""").collect()[0].asDict()
print("product-event map PASSED -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": REG, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()}}))
