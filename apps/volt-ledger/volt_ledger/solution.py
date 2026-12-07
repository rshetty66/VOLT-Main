"""Solution showcase: the product lifecycle view, the KPI catalog and the target architecture.

`lifecycle_view` composes, for one product and optionally one contract, what the FSDM model actually
holds: the product's accounting treatment, its map rules, the lifecycle events its contracts fired,
the journals those events produced by GL account, the top contracts by carrying amount, and the GL
tie for the product's carrying account. It reads only; every figure comes straight from the loaded
model, never estimated. Where the model has no data (intercompany pairs, eliminations) the view says
so through the status and note fields rather than inventing a number.

The KPI catalog and the target architecture are reference data, like fsdm/report_inventory.py:
static definitions. Each KPI names the FSDM datasets it computes from and the report inventory lines
it serves; each architecture node carries the CFO question the VOLT console should ask next, so the
console's "Ask VOLT" handoff is data-driven, not hard-coded in the UI.
"""
from __future__ import annotations

from . import fim
from .fim import FimError, cents

# ---- lifecycle view ------------------------------------------------------------------------------------------------

# Ledger name -> the valuation area whose accounting rules apply to it.
ACCT_AREA = {"IFRS": "VAL_IFRS", "USGAAP": "VAL_USGAAP", "LOCALGAAP": "VAL_LOCALGAAP", "TAX": "VAL_TAX"}


def _acct_rules(con, ledger: str, segment: str) -> list[dict]:
    """The rules engine's own scenario catalog (fsdm_d_acct_rule): per event type, the ordered posting
    lines that define what would post. A rule exists whether or not the loaded model has fired its
    event, so a scenario the book has not seen yet still has a rule path to show - the model's own
    definition, not an invention. Wildcard rules (v_product_code 'ALL') apply to every segment."""
    area = ACCT_AREA.get(ledger, "VAL_IFRS")
    codes = [r[0] for r in con.execute(
        "SELECT DISTINCT v_product_code FROM dim_product WHERE v_segment_code = ? AND n_product_sk != -1",
        (segment,))]
    marks = ",".join("?" * (len(codes) + 1))
    out: dict[str, dict] = {}
    for rid, etype, prod, ent, seq, dc, acct, basis, sign, dcode, policy, ptrace in con.execute(
            f"SELECT v_rule_id, v_event_type, v_product_code, v_entity_code, n_line_seq, v_dr_cr, "
            f"v_gl_account_code, v_amount_basis, n_sign, v_delta_code, v_policy_id, v_policy_trace "
            f"FROM fsdm_d_acct_rule WHERE v_valuation_area = ? AND v_status = 'EFFECTIVE' "
            f"AND (v_product_code IN ({marks})) ORDER BY v_event_type, v_rule_id, n_line_seq",
            [area] + codes + ["ALL"]):
        grp = out.setdefault(etype, {"event_type": etype, "rules": []})
        rule = grp["rules"][-1] if grp["rules"] and grp["rules"][-1]["rule_id"] == rid else None
        if rule is None:
            rule = {"rule_id": rid, "product": prod, "entity": ent, "policy": policy, "note": ptrace, "lines": []}
            grp["rules"].append(rule)
        rule["lines"].append({"seq": seq, "dr_cr": dc, "account": acct, "basis": basis,
                              "sign": int(sign), "delta": dcode})
    return sorted(out.values(), key=lambda g: g["event_type"])


def _by_dimension(positions: list[dict], key: str) -> list[dict]:
    """Contracts and carrying amount grouped by a position dimension (channel, customer segment).
    Positions without the dimension (an unmigrated model) group under 'unknown' - reported, never dropped."""
    out: dict[str, dict] = {}
    for p in positions:
        name = p.get(key) or "unknown"
        d = out.setdefault(name, {"contracts": 0, "carrying_minor": 0})
        d["contracts"] += 1
        d["carrying_minor"] += fim._position_amount(p, "CARRYING")
    return [{"name": name, **v} for name, v in
            sorted(out.items(), key=lambda kv: (-kv[1]["carrying_minor"], kv[0]))]


def lifecycle_view(store, product: str, ledger: str = "IFRS", contract: str | None = None) -> dict:
    """One product's story: treatment, map rules, events, journals, top contracts and the GL tie."""
    con = fim._require(store)
    prow = con.execute(
        "SELECT n_product_sk, v_product_code, v_product_name, v_business_class, v_contract_family, "
        "v_acct_treatment, v_segment_code FROM dim_product WHERE v_segment_code = ? OR v_product_code = ? "
        "ORDER BY n_hierarchy_level", (product, product)).fetchone()
    if prow is None:
        raise FimError("unknown_product", f"{product} matches no product segment or code")
    # A segment (the Product filter value) can span several product codes; the book is the segment.
    segment = prow["v_segment_code"]
    sks = [r[0] for r in con.execute(
        "SELECT n_product_sk FROM dim_product WHERE v_segment_code = ? AND n_product_sk != -1", (segment,))]
    marks = ",".join("?" * len(sks))
    rules = [r for r in fim._rules(con, ledger) if r["product"] == segment]

    events = [{"event_type": r[0], "count": r[1], "first": r[2], "last": r[3]} for r in con.execute(
        f"SELECT ev.v_event_type, COUNT(*), MIN(ev.d_effective), MAX(ev.d_effective) "
        f"FROM fct_event ev JOIN fsi_d_contract c ON c.n_contract_sk = ev.n_contract_sk "
        f"WHERE c.n_product_sk IN ({marks}) GROUP BY ev.v_event_type ORDER BY 2 DESC", sks)]

    # The product's own lifecycle library: the event types this book can fire at all. The console
    # uses it to separate "not fired yet" from "not part of this book's lifecycle".
    library = [r[0] for r in con.execute(
        "SELECT DISTINCT l.v_event_type FROM fsi_d_lifecycle_event l "
        "WHERE l.v_status = 'ACTIVE' AND l.v_product_code = ? ORDER BY 1", (prow["v_contract_family"],))]

    positions = [p for p in fim._positions(con, ledger) if p["product"] == segment]
    top = sorted(positions, key=lambda p: fim._position_amount(p, "CARRYING"), reverse=True)[:5]

    # Journals the product's events produced, by GL account: exact sums in minor units (amounts are text).
    debits = credits = 0
    by_account: dict[str, dict] = {}
    for d, c, code, name in con.execute(
            f"SELECT j.n_debit_amt, j.n_credit_amt, a.v_gl_account_code, a.v_gl_account_name "
            f"FROM fct_journal j JOIN fct_event ev ON ev.n_event_sk = j.n_event_sk "
            f"JOIN fsi_d_contract c2 ON c2.n_contract_sk = ev.n_contract_sk "
            f"JOIN dim_gl_account a ON a.n_gl_account_sk = j.n_gl_account_sk "
            f"WHERE c2.n_product_sk IN ({marks}) AND j.v_ledger = ?", sks + [ledger]):
        dr, cr = cents(d), cents(c)
        debits += dr
        credits += cr
        acc = by_account.setdefault(code, {"account": code, "name": name, "debit_minor": 0, "credit_minor": 0, "journals": 0})
        acc["debit_minor"] += dr
        acc["credit_minor"] += cr
        acc["journals"] += 1

    chosen = contract or (top[0]["v_contract_id"] if top else None)
    one = fim.instrument_summary(store, chosen, ledger) if chosen else None
    trace = None
    carrying = next((r for r in rules if r["v_balance_type"] == "CARRYING"), None)
    if carrying:
        trace = fim.trace_gl_balance(store, carrying["account"], {"product": prow["v_segment_code"]}, ledger)

    # The accounting policies behind the product's rules (fsdm_d_policy), for the treatment popup.
    acct = _acct_rules(con, ledger, segment)
    policy_ids = sorted({r["policy"] for g in acct for r in g["rules"] if r.get("policy")})
    policies: list[dict] = []
    if policy_ids:
        pmarks = ",".join("?" * len(policy_ids))
        policies = [dict(zip(("policy_id", "title", "source_org", "source_ref", "jurisdiction",
                              "version", "status", "owner"), row)) for row in con.execute(
            f"SELECT v_policy_id, v_title, v_source_org, v_source_ref, v_jurisdiction, v_version, "
            f"v_status, v_owner FROM fsdm_d_policy WHERE v_policy_id IN ({pmarks})", policy_ids)]

    return {
        "product": {"code": prow["v_product_code"], "name": prow["v_product_name"], "segment": segment,
                    "business_class": prow["v_business_class"], "family": prow["v_contract_family"],
                    "treatment": prow["v_acct_treatment"]},
        "ledger": ledger,
        "contract_count": len(positions),
        "map_rules": [{"balance_type": r["v_balance_type"], "account": r["account"], "sign": r["n_sign"]} for r in rules],
        "acct_rules": acct,
        "policies": policies,
        "events": events,
        "event_library": library,
        # The family's governed lifecycle catalog (fsi_d_lifecycle_event), in order: the console
        # builds the stage stepper from these entries, so each product walks its own lifecycle.
        "lifecycle": [{"event_type": r[0], "name": r[1], "description": r[2], "seq": int(r[3]), "emitted": r[4]}
                      for r in con.execute(
                          "SELECT v_event_type, v_event_name, v_description, n_lifecycle_seq, f_gen_emitted "
                          "FROM fsi_d_lifecycle_event WHERE v_status = 'ACTIVE' AND v_product_code = ? "
                          "ORDER BY n_lifecycle_seq", (prow["v_contract_family"],))],
        "channels": _by_dimension(positions, "channel"),
        "customer_segments": _by_dimension(positions, "customer_segment"),
        "top_contracts": [{"contract_id": p["v_contract_id"], "entity": p["entity"], "business_line": p["business_line"],
                           "credit_stage": fim._stage(p), "carrying_minor": fim._position_amount(p, "CARRYING")}
                          for p in top],
        "contract": one,
        "journal_accounts": sorted(by_account.values(), key=lambda a: a["debit_minor"] + a["credit_minor"], reverse=True),
        "product_totals": {"debits_minor": debits, "credits_minor": credits,
                           "balanced": debits == credits},
        "gl_trace": trace,
    }


# ---- product list --------------------------------------------------------------------------------------------------

def product_list(store) -> list[dict]:
    """Products with a presence in the loaded model, for the console's product picker: segment, a
    representative product code, treatment and contract count. The product chart is ledger-agnostic;
    lifecycle traces apply the ledger."""
    con = fim._require(store)
    out = []
    for seg, code, name, treat in con.execute(
            "SELECT p.v_segment_code, MIN(p.v_product_code), MIN(p.v_product_name), MAX(p.v_acct_treatment) "
            "FROM dim_product p WHERE p.v_segment_code != 'NONE' AND p.n_product_sk != -1 "
            "GROUP BY p.v_segment_code ORDER BY p.v_segment_code"):
        sks = [r[0] for r in con.execute(
            "SELECT n_product_sk FROM dim_product WHERE v_segment_code = ? AND n_product_sk != -1", (seg,))]
        marks = ",".join("?" * len(sks))
        n = con.execute(f"SELECT COUNT(DISTINCT v_contract_id) FROM fsi_d_contract WHERE n_product_sk IN ({marks})",
                        sks).fetchone()[0]
        out.append({"segment": seg, "code": code, "name": name, "treatment": treat, "contracts": n})
    return out


# ---- KPI catalog (reference data) ----------------------------------------------------------------------------------

# (kpi_id, name, category, definition, formula, unit, source datasets, related reports, CFO question)
_KPIs = [
    ("KPI-NII", "Net interest income", "Earnings",
     "Interest income less interest expense for the period on the mapped accounts.",
     "sum(4010) - sum(6010) - sum(6020)", "USD", ["fct_gl_balance", "dim_gl_map_rule"],
     ["NII / NIM analysis", "Executive KPI dashboard"],
     "Walk me through net interest income this period and the accounts behind it."),
    ("KPI-NIM", "Net interest margin", "Earnings",
     "Net interest income over average interest-earning assets.",
     "KPI-NII / avg(interest-earning positions)", "%", ["fct_gl_balance", "fct_position"],
     ["NII / NIM analysis", "Margin bridge"],
     "Is margin holding, and which book moved it?"),
    ("KPI-ECL-COVERAGE", "ECL coverage", "Credit",
     "Allowance over carrying amount, by product and IFRS 9 stage.",
     "sum(ALLOWANCE positions) / sum(CARRYING positions)", "%",
     ["fct_position", "fct_expected_loss", "dim_gl_map_rule"],
     ["ECL model output", "Loan loss provision movement"],
     "Why did our allowance change this period and is it material?"),
    ("KPI-STAGE-MIX", "IFRS 9 stage mix", "Credit",
     "Share of carrying amount in Stage 1 / 2 / 3 per product.",
     "carrying by v_credit_stage / total carrying", "%", ["fct_position"],
     ["Stage 1/2/3 migration report"],
     "Which contracts migrated stages this quarter and why?"),
    ("KPI-GL-TIE", "GL tie-out rate", "Close",
     "Instrument-backed GL balances that trace to the cent; breaks are reported, never smoothed.",
     "ties / balances_checked via ledger_trace_gl_balance", "%", ["fct_gl_balance", "fct_journal", "dim_gl_map_rule"],
     ["Subledger-to-GL reconciliation", "Close KPI dashboard"],
     "Prove the mortgage book ties before I sign the pack."),
    ("KPI-DAYS-CLOSE", "Days to close", "Close",
     "Working days from period end to sign-off, from the close task log.",
     "max(due_date) of sign-off tasks - period end", "days", ["fsdm_f_close_task"],
     ["Close calendar", "Close KPI dashboard"],
     "Where did close lose days this month?"),
    ("KPI-AUTO-RECON", "Auto-reconciliation rate", "Close",
     "Reconciliation items cleared without manual intervention.",
     "auto-cleared recon items / total", "%", ["fsdm_f_recon_item"],
     ["Account reconciliation status", "Close KPI dashboard"],
     "Which accounts still reconcile by hand?"),
    ("KPI-FTP-CHARGE", "FTP funding charge", "Management book",
     "Funds transfer pricing charged to the business through the memo book.",
     "sum(7100) by business line", "USD", ["fct_gl_balance", "fct_journal"],
     ["Funds transfer pricing report"],
     "What is funding really costing each business line?"),
    ("KPI-ALLOC-RATE", "Overhead allocation rate", "Management book",
     "Share of the overhead pool allocated out to consuming cost centres.",
     "sum(7300) / (sum(7300) + sum(7310))", "%", ["fct_gl_balance"],
     ["Cost allocation report"],
     "How much overhead landed on my unit and by what driver?"),
    ("KPI-COST-INCOME", "Cost-to-income ratio", "Earnings",
     "Operating expenses over total income.",
     "sum(5000..5040) / sum(4000..4040)", "%", ["fct_gl_balance"],
     ["Efficiency ratio trend", "Monthly management pack"],
     "Is the efficiency ratio moving for volume or for cost?"),
    ("KPI-ROE", "Return on equity", "Earnings",
     "Net income over average equity.",
     "net income / avg(3000..3020)", "%", ["fct_gl_balance"],
     ["Rating agency metrics pack", "Board financial package"],
     "What drove ROE this quarter, margin or volume?"),
    ("KPI-CTR-CONC", "Credit concentration", "Credit",
     "Share of a product's carrying amount in its largest contracts.",
     "top-20 contracts / product carrying", "%", ["fct_position"],
     ["Credit concentration by sector"],
     "How concentrated is the mortgage book at the top?"),
]

KPI_FIELDS = ("kpi_id", "name", "category", "definition", "formula", "unit", "source_datasets", "related_reports", "ask")


def kpi_catalog(category: str | None = None) -> list[dict]:
    rows = [dict(zip(KPI_FIELDS, k)) for k in _KPIs]
    if category:
        want = category.strip().lower()
        rows = [k for k in rows if k["category"].lower() == want]
    return rows


# ---- target architecture (reference data) --------------------------------------------------------------------------

_ARCH = {
    "flow": ["ENTER", "STAGE", "ORGANIZE", "TRANSLATE", "REPORT", "ANALYZE"],
    "zones": [
        {"id": "sources", "title": "Source systems", "control": "load status + exceptions", "nodes": [
            {"id": "mortgage_src", "title": "Mortgage origination + servicing", "datasets": ["src_mortgage"],
             "note": "Loan system of record: contracts, lifecycle events, positions (the MRTG book).",
             "ask": "Walk me through the origination posting for the largest mortgage contract."},
            {"id": "other_src", "title": "Cards, deposits, treasury, insurance", "datasets": ["src_other"],
             "note": "Every product carries a governed lifecycle catalog and map rules - same event contract.",
             "ask": "Which products feed the GL, and what treatment does each carry?"}]},
        {"id": "foundation", "title": "Databricks data foundation", "control": "data quality + source recon", "nodes": [
            {"id": "land", "title": "Land + standardize (FSDM schema, Unity Catalog)",
             "datasets": ["stg_events", "fsi_d_contract", "fct_position", "fct_event"],
             "note": "Raw events land and standardize into the FSDM schema; the schema is the contract between sources and accounting.",
             "ask": "Why is the FSDM schema the canonical home for the finance information model?"},
            {"id": "dims", "title": "Dimensions + hierarchies",
             "datasets": ["dim_product", "dim_gl_account", "dim_gl_map_rule", "dim_org_unit"],
             "note": "Shared reference data every downstream engine reads - no per-report copies.",
             "ask": "Where do hierarchies live and who owns them?"}]},
        {"id": "rules", "title": "Accounting rules engine", "control": "balancing gate + validations", "nodes": [
            {"id": "map_rules", "title": "Map rules", "datasets": ["dim_gl_map_rule"],
             "note": "Business events become journal lines deterministically: same event, same posting, every time.",
             "ask": "How does the rules engine decide which accounts a {product} event hits, and what happens to an event that matches no rule?"},
            {"id": "ecl", "title": "ECL + measurement", "datasets": ["fct_expected_loss"],
             "note": "IFRS 9 stage moves and allowance land as journals, with model governance controls attached.",
             "ask": "How does ECL staging work for the {product} book, and who governs the model?"}]},
        {"id": "ledger", "title": "GL + group close", "control": "GL tie-out at every hand-off", "nodes": [
            {"id": "fsdm_ledger", "title": "FSDM ledger", "datasets": ["fct_journal", "fct_gl_balance"],
             "note": "Append-only, evidence-sealed; balances tie to instruments at every close.",
             "ask": "Prove to me the {product} book ties before I sign the pack."},
            {"id": "group_close", "title": "Allocation, intercompany, consolidation",
             "datasets": ["fct_gl_balance", "fsdm_f_mgmt_allocation"],
             "note": "Entity close, then overhead + FTP through the memo book (71xx-73xx), IC matrix and netting, eliminations and CTA (3510) to group FS.",
             "ask": "Show me how entity results become the group P&L, including allocations and eliminations."}]},
        {"id": "value", "title": "Value layer", "control": "human approval on postings", "nodes": [
            {"id": "kpi", "title": "Profitability + KPI catalog", "datasets": ["fsdm_d_report", "kpi_catalog"],
             "note": "FTP and allocation books carry management profitability; the catalog serves executive and regulatory views.",
             "ask": "Show me how {product} profitability is built from the allocation and FTP books, and which catalog KPIs it feeds."},
            {"id": "agents", "title": "VOLT agents + AO", "datasets": ["fsdm_d_capability_agent"],
             "note": "Agents run on the same tables the close reads: close deck, reconciliation, variance, CFO Q&A.",
             "ask": "Which VOLT agents run on the {product} tables, and what can each do from here?"}]},
    ],
    "wiring": [
        ["mortgage_src", "land", "fct_event"],
        ["other_src", "land", "fct_event"],
        ["land", "map_rules", "standardized events + positions"],
        ["dims", "map_rules", "reference data"],
        ["map_rules", "fsdm_ledger", "balanced journals"],
        ["ecl", "fsdm_ledger", "allowance journals"],
        ["fsdm_ledger", "group_close", "entity GL"],
        ["group_close", "kpi", "group + management views"],
        ["kpi", "agents", "same tables, no side stack"],
    ],
}


def solution_architecture() -> dict:
    return _ARCH


# ---- analytics series -----------------------------------------------------------------------------------------------

def analytics_series(store, ledger: str = "IFRS") -> dict:
    """Monthly carrying balance per product book, the raw material for the console's
    financial analytics (returns, volatility, drawdown, concentration, momentum).

    Month-end positions summed by product segment over every period the model holds,
    straight from fct_position: no figure is estimated or annualised here. Amounts are
    minor units; the console computes the metrics."""
    con = fim._require(store)
    rows = con.execute(
        "SELECT substr(p.fic_mis_date, 1, 7) AS period, pr.v_segment_code AS product, p.n_carrying_amt "
        "FROM fct_position p JOIN fsi_d_contract c ON c.n_contract_sk = p.n_contract_sk "
        "JOIN dim_product pr ON pr.n_product_sk = c.n_product_sk "
        "WHERE p.v_ledger = ? AND pr.v_segment_code != 'NONE'", (ledger,))
    periods: list[str] = []
    by: dict[str, dict[str, int]] = {}
    for period, product, amount in rows:
        if period not in by:
            by[period] = {}
            periods.append(period)
        by[period][product] = by[period].get(product, 0) + cents(amount)
    periods.sort()
    products = sorted({product for month in by.values() for product in month})
    series = [{"product": product, "balances_minor": [by[p].get(product, 0) for p in periods]}
              for product in products]
    # The books' originating currency: the position currency the model was built in.
    ccy = con.execute(
        "SELECT v_ccy_code FROM fct_position WHERE v_ledger = ? AND v_ccy_code IS NOT NULL AND v_ccy_code != '' "
        "GROUP BY v_ccy_code ORDER BY COUNT(*) DESC LIMIT 1", (ledger,)).fetchone()
    return {"ledger": ledger, "currency": ccy[0] if ccy else "USD", "periods": periods, "series": series}
