import pytest

from ftstudio.charts.builder import build_chart
from ftstudio.charts.spec import ChartSpecError, validate_chart_spec


def _valid_spec(**overrides):
    spec = {
        "chart_type": "bar",
        "title": "Test",
        "data": [{"a": 1}],
        "source_query": "recon_breaks",
        "metric_definition": {"definition": "d", "grain": "g", "currency": "CAD",
                              "logic": "l", "source_table": "t"},
    }
    spec.update(overrides)
    return spec


def test_valid_spec_passes_and_gets_synthetic_label():
    out = validate_chart_spec(_valid_spec())
    assert out["synthetic_label"].startswith("Synthetic demonstration data")


def test_unknown_chart_type_rejected():
    with pytest.raises(ChartSpecError):
        validate_chart_spec(_valid_spec(chart_type="dancing_bear"))


def test_missing_fields_rejected():
    with pytest.raises(ChartSpecError):
        validate_chart_spec({"chart_type": "bar"})


def test_too_many_points_rejected():
    with pytest.raises(ChartSpecError):
        validate_chart_spec(_valid_spec(data=[{"a": i} for i in range(3000)]))


def test_builder_produces_valid_spec():
    spec = build_chart("recon_breaks", [{"recon_type": "nostro", "break": 3}],
                       title="Recon breaks", chart_type="bar", x="recon_type")
    assert spec["chart_type"] == "bar"
    assert spec["drill_through"]["template"] == "recon_breaks_by_period"
    assert validate_chart_spec(spec)
