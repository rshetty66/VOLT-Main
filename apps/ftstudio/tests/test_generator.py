from ftstudio.seed.generator import DataPackParams, generate_pack
from ftstudio.seed.store import seed_database, SCHEMA_SQL


def test_generation_is_deterministic_for_fixed_seed():
    p1 = generate_pack(DataPackParams(seed=7))
    p2 = generate_pack(DataPackParams(seed=7))
    assert p1.tables == p2.tables


def test_different_seeds_differ():
    p1 = generate_pack(DataPackParams(seed=1))
    p2 = generate_pack(DataPackParams(seed=2))
    assert p1.tables != p2.tables


def test_referential_integrity(pack):
    entity_ids = {e["entity_id"] for e in pack.tables["dim_legal_entity"]}
    period_ids = {p["period_id"] for p in pack.tables["dim_period"]}
    account_ids = {a["account_id"] for a in pack.tables["dim_account"]}
    product_ids = {p["product_id"] for p in pack.tables["dim_product"]}

    for row in pack.tables["fact_gl_balance"]:
        assert row["entity_id"] in entity_ids
        assert row["account_id"] in account_ids
        assert row["period_id"] in period_ids

    contract_ids = {c["contract_id"] for c in pack.tables["fact_mortgage_contract"]}
    for ev in pack.tables["fact_business_event"]:
        assert ev["contract_id"] in contract_ids
    event_ids = {e["event_id"] for e in pack.tables["fact_business_event"]}
    for ae in pack.tables["fact_accounting_event"]:
        assert ae["event_id"] in event_ids
    for j in pack.tables["fact_journal_header"]:
        assert j["period_id"] in period_ids
    jids = {j["journal_id"] for j in pack.tables["fact_journal_header"]}
    for line in pack.tables["fact_journal_line"]:
        assert line["journal_id"] in jids


def test_seed_database_loads_all_tables(tmp_path, pack):
    db = str(tmp_path / "x.db")
    result = seed_database(db, pack)
    assert set(result["row_counts"]) >= {"fact_gl_balance", "fact_business_event",
                                         "fact_ecl_exposure", "knowledge_item"}
    assert result["label"].startswith("Synthetic demonstration data")


def test_schema_covers_all_tables(pack):
    import re
    tables_in_schema = set(re.findall(
        r"CREATE TABLE IF NOT EXISTS (\w+)", SCHEMA_SQL))
    assert tables_in_schema == set(pack.tables.keys())
