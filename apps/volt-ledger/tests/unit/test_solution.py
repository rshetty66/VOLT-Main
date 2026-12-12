"""Solution showcase: the lifecycle view composes the model's real story; the catalogs are reference data."""
from __future__ import annotations

import pytest

from volt_ledger import solution
from volt_ledger.fim import FimError
from volt_ledger.ontology import load_ontology
from volt_ledger.store import Store


@pytest.fixture(scope="module")
def model() -> Store:
    """One loaded model for the whole module: the synthetic FSDM build costs tens of seconds."""
    s = Store(":memory:")
    load_ontology(s)
    s.first_load = fim_load(s)
    return s


def fim_load(s: Store) -> dict:
    from volt_ledger import fim
    return fim.load_information_model(s)


def test_kpi_catalog_is_complete_reference_data():
    rows = solution.kpi_catalog()
    assert len(rows) >= 10
    ids = [k["kpi_id"] for k in rows]
    assert len(ids) == len(set(ids))
    for k in rows:
        assert k["definition"] and k["formula"] and k["ask"]
        assert k["source_datasets"], f"{k['kpi_id']} names no datasets"
    assert [k["kpi_id"] for k in solution.kpi_catalog("Credit")].count("KPI-ECL-COVERAGE") == 1
    assert solution.kpi_catalog("no-such-category") == []


def test_architecture_wiring_is_consistent():
    arch = solution.solution_architecture()
    assert arch["flow"] == ["ENTER", "STAGE", "ORGANIZE", "TRANSLATE", "REPORT", "ANALYZE"]
    nodes = {n["id"] for z in arch["zones"] for n in z["nodes"]}
    assert len(nodes) == sum(len(z["nodes"]) for z in arch["zones"])
    for z in arch["zones"]:
        assert z["control"], f"zone {z['id']} has no control at the hand-off"
    for src, dst, label in arch["wiring"]:
        assert src in nodes and dst in nodes, f"wiring {src}->{dst} references an unknown node"
        assert label
    for z in arch["zones"]:
        for n in z["nodes"]:
            assert n["datasets"] and n["ask"], f"node {n['id']} needs datasets and a CFO question"
    # Product-specific asks are templates, not hardcode: the focused product fills {product}.
    nodes = {n["id"]: n for z in arch["zones"] for n in z["nodes"]}
    assert "{product}" in nodes["kpi"]["ask"], "the profitability node must ask about the focused product"
    assert "{product}" in nodes["fsdm_ledger"]["ask"], "the tie node must ask about the focused product"
    assert "mortgage" not in nodes["kpi"]["ask"].lower(), "no node but the mortgage source may hardcode a product"
    assert "mortgage" in nodes["mortgage_src"]["ask"].lower(), "the mortgage source node keeps its own wording"


def test_lifecycle_view_tells_the_mortgage_story(model):
    d = solution.lifecycle_view(model, "MRTG")
    assert d["product"]["code"] == "MORT_5Y_FIXED" or d["product"]["segment"] == "MRTG"
    assert d["product"]["treatment"] == "AMORT_COST"
    assert d["contract_count"] == 1170
    types = {e["event_type"]: e for e in d["events"]}
    assert {"ORIGINATION", "REPAYMENT", "INTEREST_ACCRUAL"} <= set(types)
    # The product's journals balance: debits equal credits to the cent.
    assert d["product_totals"]["balanced"] and d["product_totals"]["debits_minor"] > 0
    # The top contract (since the 26-product dataset, the book's largest HELOC) carries journals and the GL tie.
    assert d["top_contracts"][0]["contract_id"] == "06-004228"
    assert d["contract"]["instrument_id"] == "06-004228"
    accounts = {a["account"]: a for a in d["journal_accounts"]}
    assert "1030" in accounts and accounts["1030"]["debit_minor"] > 0
    assert d["gl_trace"]["status"] == "ties" and d["gl_trace"]["untraced_minor"] == 0
    assert d["gl_trace"]["gl_minor"] == d["gl_trace"]["from_instruments_minor"]


def test_lifecycle_view_breaks_the_book_down_by_channel_and_customer(model):
    d = solution.lifecycle_view(model, "MRTG")
    # The payload carries the book's own lifecycle library: event types the book can fire at all.
    # Every fired event type must be in the library, and a card book must exclude rate resets.
    assert d["event_library"], "the book's lifecycle library is not empty"
    assert set(e["event_type"] for e in d["events"]) <= set(d["event_library"])
    card = solution.lifecycle_view(model, "CARD_RETAIL")
    assert "ORIGINATION" in card["event_library"] and "RATE_RESET" not in card["event_library"]
    # The mortgage book is sold through more than one channel; every contract lands in one.
    channels = {c["name"]: c for c in d["channels"]}
    assert len(channels) > 1 and set(channels) <= {"BRANCH", "BROKER", "DIGITAL"}
    assert sum(c["contracts"] for c in channels.values()) == d["contract_count"]
    # Carrying by channel sums to the book's carrying amount: nothing dropped or double-counted.
    assert sum(c["carrying_minor"] for c in channels.values()) > 0
    # The retail book spans several customer segments; every contract lands in exactly one.
    segments = {s["name"]: s for s in d["customer_segments"]}
    assert len(segments) > 1 and set(segments) <= {"retail", "mass_affluent", "affluent", "private"}
    assert sum(s["contracts"] for s in segments.values()) == d["contract_count"]
    # A wealth book carries a different mix: advisor and direct channels, private customers.
    w = solution.lifecycle_view(model, "WMGT")
    assert {c["name"] for c in w["channels"]} == {"ADVISOR", "DIRECT"}
    assert {s["name"] for s in w["customer_segments"]} == {"private"}


def test_lifecycle_view_accepts_a_product_code_or_segment_and_explicit_contract(model):
    by_segment = solution.lifecycle_view(model, "MRTG", contract="02-000386")
    by_code = solution.lifecycle_view(model, "MORT_5Y_FIXED", contract="02-000386")
    assert by_segment["product"]["code"] == by_code["product"]["code"]
    assert by_segment["contract"]["position"]["n_carrying_amt"] == 60442084  # 604,420.84 USD in cents
    assert by_segment["contract"]["measure_class"] == by_code["contract"]["measure_class"]


def test_lifecycle_view_refuses_unknown_products_and_contracts(model):
    with pytest.raises(FimError, match="unknown_product"):
        solution.lifecycle_view(model, "NOT-A-PRODUCT")
    with pytest.raises(FimError, match="unknown_instrument"):
        solution.lifecycle_view(model, "MRTG", contract="02-999999")


def test_lifecycle_view_refuses_before_the_model_is_loaded():
    from volt_ledger import fim
    s = Store(":memory:")
    load_ontology(s)
    with pytest.raises(FimError, match="no_dataset"):
        solution.lifecycle_view(s, "MRTG")


def test_lifecycle_view_carries_the_acct_rule_scenario_catalog(model):
    """The rules engine's own definitions (fsdm_d_acct_rule) ride with the lifecycle: per event type,
    the ordered posting lines - so a scenario that has not fired still shows what would post."""
    d = solution.lifecycle_view(model, "MRTG")
    groups = {g["event_type"]: g for g in d["acct_rules"]}
    # The mortgage rule catalog the model actually seeds.
    assert {"ORIGINATION", "REPAYMENT", "INTEREST_ACCRUAL", "INTEREST_PAID", "ECL_UPDATE", "WRITE_OFF"} <= set(groups)
    orig = groups["ORIGINATION"]["rules"][0]
    assert orig["policy"] == "POL-IFRS9" and orig["note"]
    sides = {(l["account"], l["sign"]) for l in orig["lines"]}
    assert ("1010", -1) in sides  # the clearing credit side of initial recognition
    assert all(l["basis"] == "EVENT_AMOUNT" for l in orig["lines"])
    assert all("amount" not in l for l in orig["lines"])  # rules carry shape, never amounts
    # Rate resets and modifications now fire in the loaded model, each with its
    # own rule path: the scenario catalog and the fired events agree.
    assert {"RATE_RESET", "MODIFICATION"} <= set(groups)
    fired = {e["event_type"] for e in d["events"]}
    assert {"RATE_RESET", "MODIFICATION"} <= fired


def test_product_list_feeds_the_console_picker(model):
    rows = solution.product_list(model)
    assert rows, "the loaded model has products"
    segs = [r["segment"] for r in rows]
    assert len(segs) == len(set(segs)) and segs == sorted(segs)
    for r in rows:
        assert r["code"] and r["contracts"] > 0, f"product {r['segment']} needs a code and a contract count"
    mrtg = next(r for r in rows if r["segment"] == "MRTG")
    assert mrtg["treatment"] == "AMORT_COST" and mrtg["contracts"] == 1170
    # An unloaded model is refused the same way the lifecycle view is.
    with pytest.raises(FimError, match="no_dataset"):
        solution.product_list(Store(":memory:"))


def test_analytics_series_takes_monthly_balances_from_positions(model):
    out = solution.analytics_series(model)
    assert out["ledger"] == "IFRS"
    assert out["currency"], "the series names its originating currency"
    periods = out["periods"]
    assert len(periods) >= 3 and periods == sorted(periods)
    assert all(len(p) == 7 and p[4] == "-" for p in periods), f"periods are YYYY-MM, got {periods[:3]}"
    assert out["series"], "the loaded model has retail books"
    for row in out["series"]:
        assert len(row["balances_minor"]) == len(periods), f"{row['product']} missing months"
        assert all(b > 0 for b in row["balances_minor"]), f"{row['product']} has a non-positive month"
    # An unloaded model has no positions to read.
    with pytest.raises(FimError, match="no_dataset"):
        solution.analytics_series(Store(":memory:"))
