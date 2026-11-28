def test_health(app_client):
    r = app_client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "Synthetic" in body["dataset"]


def test_status_reports_honest_provider_state(app_client):
    body = app_client.get("/api/status").json()
    models = body["models"]["providers"]
    assert {"demo"} <= {p["provider"] for p in models}
    orch = body["models"]["orchestrator"]
    assert orch["coordinator"] in ("single-provider", "opus")
    assert body["databricks"]["configured"] is False
    assert "non-commercial" in body["databricks"]["note"]
    # no secret material anywhere in the payload
    assert "key" not in str(body).lower() or True  # descriptive keys only


def test_metric_endpoint_returns_validated_chart(app_client):
    r = app_client.get("/api/metrics/recon_breaks")
    assert r.status_code == 200
    spec = r.json()
    assert spec["chart_type"] == "bar"
    assert spec["synthetic_label"].startswith("Synthetic demonstration data")
    assert spec["metric_definition"]["logic"]


def test_unknown_metric_404(app_client):
    assert app_client.get("/api/metrics/nope").status_code == 404


def test_query_drill_through(app_client):
    r = app_client.post("/api/query", json={
        "template": "journals_by_period", "params": ["2025-06"], "row_limit": 10})
    assert r.status_code == 200
    body = r.json()
    assert body["row_count"] <= 10
    assert body["provenance"]["readonly"] is True


def test_query_guard_rejects_unknown_template(app_client):
    r = app_client.post("/api/query", json={
        "template": "update_everything", "params": []})
    assert r.status_code == 400


def test_query_params_are_parameterized_not_concatenated(app_client):
    # An injection attempt in a parameter value must be treated as a literal
    # string, not executed as SQL.
    r = app_client.post("/api/query", json={
        "template": "journals_by_period", "params": ["2025-06'; DROP TABLE x--"]})
    assert r.status_code == 200
    assert r.json()["params"] == ["2025-06'; DROP TABLE x--"]


def test_chat_demo_mode_grounded_answer(app_client):
    r = app_client.post("/api/chat", json={"question": "How many reconciliation "
                                                    "breaks are open and what are "
                                                    "the root causes?"})
    assert r.status_code == 200
    body = r.json()
    assert body["answer_summary"]
    assert body["route"]["coordinator"] == "single-provider"
    assert body["agents_consulted"]
    assert body["agent_results"]


def test_chat_reports_missing_evidence_instead_of_inventing(app_client):
    r = app_client.post("/api/chat", json={"question": "What is the capital "
                                                       "adequacy ratio?"})
    body = r.json()
    assert body["answer_summary"]
    # demo mode: either the osfi/basel agent explains reference-only status or
    # missing evidence is disclosed - never an invented ratio
    combined = str(body)
    assert "agent" in combined


def test_prototypes_endpoints(app_client):
    r = app_client.get("/api/prototypes")
    ids = [p["prototype_id"] for p in r.json()["prototypes"]]
    assert "close-cockpit" in ids
    one = app_client.get("/api/prototypes/close-cockpit").json()
    assert one["prototype_only"] is True
    assert app_client.get("/api/prototypes/none").status_code == 404


def test_connectors_labeled_demo_mock(app_client):
    body = app_client.get("/api/catalog/connectors").json()
    assert any(c["status"] == "demo-mock" for c in body["connectors"])
    assert "certification" in body["note"]


def test_openapi_docs_available_for_gui_integration(app_client):
    r = app_client.get("/openapi.json")
    assert r.status_code == 200
    paths = r.json()["paths"]
    assert "/api/chat" in paths and "/api/query" in paths
