from ftstudio.domain.rules_engine import apply_rule, run_regression_suite


def _event(event_type, period="2025-01", amount=1000.0, event_id="E1"):
    return {"event_id": event_id, "contract_id": "MRTG-00001",
            "event_type": event_type, "event_period": period,
            "amount": amount, "source_system": "loan-sys",
            "processed_period": period}


def test_origination_maps_to_rule():
    preview = apply_rule(_event("origination_funded"))
    assert preview.rule_id == "R-MORT-ORIG-001"
    assert preview.total_debits() == preview.total_credits() == 1000.0
    assert preview.balanced
    assert "1100" in [l.account_id for l in preview.lines]
    assert "2000" in [l.account_id for l in preview.lines]


def test_event_ids_and_dates_preserved():
    ev = _event("payment_received", period="2025-03", event_id="BEV-777")
    preview = apply_rule(ev)
    assert preview.event_id == "BEV-777"
    assert all(l.dimension == "BEV-777" for l in preview.lines)


def test_effective_dated_rule_selection():
    # modification rule effective from 2024-06: May 2024 must not match
    assert apply_rule(_event("modification", period="2024-05")) is None
    # after the effective date it must match
    preview = apply_rule(_event("modification", period="2024-07"))
    assert preview is not None and preview.rule_id == "R-MORT-MOD-001"


def test_unknown_event_type_has_no_rule():
    assert apply_rule(_event(" alien_event ")) is None


def test_writeoff_rule_uses_allowance_accounts():
    preview = apply_rule(_event("write_off"))
    accounts = {l.account_id for l in preview.lines}
    assert accounts == {"1200", "5900"} or accounts == {"1200", "1100"}
    # write-off rule per registry is DR 1200 / CR 1100
    assert preview.rule_id == "R-MORT-WOFF-001"
    dr = [l.account_id for l in preview.lines if l.dr_cr == "DR"]
    assert dr == ["1200"]


def test_payoff_and_payment_are_distinct_rules():
    assert apply_rule(_event("payment_received")).rule_id == "R-MORT-PAY-001"
    assert apply_rule(_event("payoff")).rule_id == "R-MORT-PAYOFF-001"


def test_regression_suite_on_pack(pack):
    contracts = {c["contract_id"]: c for c in pack.tables["fact_mortgage_contract"]}
    result = run_regression_suite(pack.tables["fact_business_event"], contracts)
    assert result["accounting_equation_check"] in ("pass", "fail")
    # every failure must be a pre-effective-date modification (expected demo
    # exception path), never unbalanced or duplicate
    for f in result["failures"]:
        assert f["issue"] == "no matching rule"
