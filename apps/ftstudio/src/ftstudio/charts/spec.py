"""Allowlisted chart specification schema.

Charts are generated as typed specs, never as model-generated code. The
renderer consumes only these shapes; anything else is rejected. Every spec
must trace to the query result that produced it.
"""
from __future__ import annotations

from typing import Any

ALLOWED_TYPES = {
    "kpi_card", "time_series", "bar", "stacked_bar", "waterfall",
    "heatmap", "aging_distribution", "funnel", "table",
}

REQUIRED_FIELDS = {"chart_type", "title", "data", "source_query", "metric_definition"}
MAX_DATA_POINTS = 2000


class ChartSpecError(Exception):
    pass


def validate_chart_spec(spec: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(spec, dict):
        raise ChartSpecError("chart spec must be an object")
    missing = REQUIRED_FIELDS - spec.keys()
    if missing:
        raise ChartSpecError(f"missing required field(s): {sorted(missing)}")
    if spec["chart_type"] not in ALLOWED_TYPES:
        raise ChartSpecError(
            f"chart_type '{spec['chart_type']}' not allowed. "
            f"Allowed: {sorted(ALLOWED_TYPES)}")
    data = spec["data"]
    if not isinstance(data, (list, dict)):
        raise ChartSpecError("data must be a list of records or a single record")
    n = len(data) if isinstance(data, list) else 1
    if n > MAX_DATA_POINTS:
        raise ChartSpecError(f"too many data points ({n} > {MAX_DATA_POINTS})")
    if not spec.get("metric_definition"):
        raise ChartSpecError("metric_definition is required (definition, grain, currency, logic)")
    if not spec.get("source_query"):
        raise ChartSpecError("source_query is required (template name or metric id)")
    if spec.get("synthetic_label") is not False and not spec.get("synthetic_label"):
        spec = {**spec, "synthetic_label": "Synthetic demonstration data"}
    return spec
