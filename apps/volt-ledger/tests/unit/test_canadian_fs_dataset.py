"""Canadian FS metrics Databricks builder: pure logic (no Spark, no network)."""
from __future__ import annotations

import importlib.util
from pathlib import Path

_MODULE_PATH = Path(__file__).resolve().parents[2] / "notebooks" / "build_canadian_fs_dataset.py"
_spec = importlib.util.spec_from_file_location("build_canadian_fs_dataset", _MODULE_PATH)
cafs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cafs)


def test_registry_has_the_exact_seven_sources() -> None:
    assert len(cafs.DATA_SOURCE_REGISTRY) == 7
    by_id = {r["source_id"]: r for r in cafs.DATA_SOURCE_REGISTRY}
    assert set(by_id) == {"OSFI-BANKS-FIN", "OSFI-ENTITIES", "BOC-VALET-RATES",
                          "BOC-VALET-CHARTERED", "STATCAN-1010000601",
                          "ISED-SME-FINPERF", "SEDAR-PLUS"}
    assert by_id["OSFI-BANKS-FIN"]["url"] == \
        "https://open.canada.ca/data/en/dataset/91ed76b4-a1a2-4f87-9c4c-59cd64f7a9de"
    assert by_id["BOC-VALET-RATES"]["url"] == \
        "https://www.bankofcanada.ca/valet/observations/V39079,V122530,V80691311/json?recent=24"
    assert by_id["BOC-VALET-RATES"]["description"] == \
        "Target overnight rate, 5-year GoC bond yield, prime business rate"
    assert by_id["STATCAN-1010000601"]["data_format"] == "CSV / WDS API"
    assert by_id["ISED-SME-FINPERF"]["organization"] == "ISED"


def test_sanitize_columns() -> None:
    assert cafs.sanitize_columns(["Institution Name", " CLASS ", "2024 Value"]) == \
        ["institution_name", "class", "c_2024_value"]
    assert cafs.sanitize_columns(["a-b", "a b", "a  b!"]) == ["a_b", "a_b_2", "a_b_3"]
    assert cafs.sanitize_columns(["---"]) == ["col"]


def test_parse_boc_payload_flat_and_nested_values() -> None:
    payload = {"observations": [
        {"v": "2026-10-01", "V39079": "2.25", "V122530": {"v": "3.10"},
         "V80691311": "5.75"},
        {"v": "2026-11-01", "V39079": "2.00", "V122530": {"v": "n/a"}},
    ]}
    rows = cafs.parse_boc_payload(payload)
    assert rows[0] == {"date": "2026-10-01", "target_overnight_rate": 2.25,
                       "goc_5yr_bond_yield": 3.10, "prime_business_rate": 5.75}
    assert rows[1]["goc_5yr_bond_yield"] is None  # unparseable becomes null
    assert rows[1]["prime_business_rate"] is None  # missing series becomes null
    assert rows[1]["target_overnight_rate"] == 2.00


class _StubMessage:
    def __init__(self, content: str) -> None:
        self.content = content


class _StubChoice:
    def __init__(self, content: str) -> None:
        self.message = _StubMessage(content)


class _StubResponse:
    def __init__(self, content: str) -> None:
        self.choices = [_StubChoice(content)]


class _StubChat:
    def __init__(self, content: str) -> None:
        self._content = content
        self.calls: list[dict] = []

    def complete(self, **kwargs):
        self.calls.append(kwargs)
        return _StubResponse(self._content)


class _StubClient:
    def __init__(self, content: str) -> None:
        self.chat = _StubChat(content)


def test_extract_sedar_metrics_uses_json_object_and_temperature_zero() -> None:
    content = ('{"institution_name": "Northwind Bank", "reporting_period_end": "2026-10-31", '
               '"cet1_ratio_pct": 13.2, "roe_pct": 14.6, "pcl_cad_millions": 1842, '
               '"net_interest_margin_pct": 2.14}')
    client = _StubClient(content)
    record = cafs.extract_sedar_metrics("mda text", "https://www.sedarplus.ca/", client)
    call = client.chat.calls[0]
    assert call["response_format"] == {"type": "json_object"}
    assert call["temperature"] == 0.0
    assert record == {"institution_name": "Northwind Bank", "reporting_period_end": "2026-10-31",
                      "cet1_ratio_pct": 13.2, "roe_pct": 14.6, "pcl_cad_millions": 1842.0,
                      "net_interest_margin_pct": 2.14, "source_url": "https://www.sedarplus.ca/"}


def test_extract_sedar_metrics_coerces_garbage_to_null() -> None:
    content = ('{"institution_name": "X", "cet1_ratio_pct": "not-a-number", '
               '"reporting_period_end": "2026-10-31T00:00:00"}')
    record = cafs.extract_sedar_metrics("text", "u", _StubClient(content))
    assert record["cet1_ratio_pct"] is None
    assert record["reporting_period_end"] == "2026-10-31"
    assert record["roe_pct"] is None


def test_sedar_mock_sample_declares_itself_synthetic() -> None:
    assert "SYNTHETIC SAMPLE" in cafs.SEDAR_MOCK_MDA
    assert "fictional" in cafs.SEDAR_MOCK_MDA
