"""The chain over HTTP, because that is how a person reaches it.

The service is the only thing that can write, so these calls are the real door:
they need the service token and a signed-in person, and the chain's refusals
have to survive the trip.
"""
from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient

TOKEN = "test-token"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("VOLT_LEDGER_TOKEN", TOKEN)
    monkeypatch.setenv("VOLT_LEDGER_DB", str(tmp_path / "ledger.sqlite"))
    monkeypatch.delenv("VOLT_DATABRICKS_PROFILE", raising=False)
    monkeypatch.delenv("VOLT_DATABRICKS_WAREHOUSE", raising=False)

    from volt_ledger.api import create_app

    return TestClient(create_app())


def headers(person: str) -> dict:
    return {"Authorization": f"Bearer {TOKEN}", "X-Volt-User": person}


BODY = {
    "level": "instrument",
    "period": "2026-03",
    "product": "PRD-05",
    "reason_code": "ECL_MOVEMENT",
    "rationale": "Stage 2 migration on the March mortgage book",
    "instrument_id": "PRD-05-00001",
    "arc_id": "ECL_BUILD",
    "currency": "CAD",
    "lines": [
        {"account": "150210", "entity": "E001", "segment": "retail", "product": "PRD-05",
         "debit_minor": 12_500_000, "credit_minor": 0},
        {"account": "510100", "entity": "E001", "segment": "retail", "product": "PRD-05",
         "debit_minor": 0, "credit_minor": 12_500_000},
    ],
}


def test_a_person_is_required(client):
    response = client.post("/v1/people/adjustments", json=BODY,
                           headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 403


def test_the_service_token_is_required(client):
    response = client.post("/v1/people/adjustments", json=BODY, headers={"X-Volt-User": "priya"})
    assert response.status_code in (401, 403)


def test_the_chain_over_http(client):
    created = client.post("/v1/people/adjustments", json=BODY, headers=headers("priya")).json()
    assert created["status"] == "ok"
    adj_id = created["data"]["adj_id"]
    assert created["data"]["status"] == "DRAFT"

    submitted = client.post(f"/v1/people/adjustments/{adj_id}/submit", json={"note": "ready"},
                            headers=headers("priya")).json()
    assert submitted["data"]["status"] == "SUBMITTED"

    own = client.post(f"/v1/people/adjustments/{adj_id}/approve", json={"note": ""},
                      headers=headers("priya")).json()
    assert own["status"] == "refused" and own["data"]["code"] == "four_eyes"

    approved = client.post(f"/v1/people/adjustments/{adj_id}/approve",
                           json={"note": "stage report attached"}, headers=headers("daniel")).json()
    assert approved["data"]["status"] == "APPROVED"
    assert approved["data"]["approved_by"] == "user:daniel"

    # No warehouse configured in this test, so nothing may claim a release.
    released = client.post(f"/v1/people/adjustments/{adj_id}/release", headers=headers("daniel")).json()
    assert released["status"] == "refused"
    assert released["data"]["code"] == "no_publisher"

    detail = client.get(f"/v1/people/adjustments/{adj_id}", headers=headers("daniel")).json()
    trail = [t["to_status"] for t in detail["data"]["trail"]]
    assert trail == ["DRAFT", "SUBMITTED", "APPROVED"]
    assert all(t["evidence_id"] for t in detail["data"]["trail"])


def test_a_bad_request_is_refused_with_a_reason(client):
    unbalanced = {**BODY, "lines": [BODY["lines"][0], {**BODY["lines"][1], "credit_minor": 1}]}
    response = client.post("/v1/people/adjustments", json=unbalanced, headers=headers("priya")).json()
    assert response["status"] == "refused"
    assert response["data"]["code"] == "unbalanced"


def test_an_unknown_adjustment_says_so(client):
    response = client.get("/v1/people/adjustments/ADJ-99999", headers=headers("priya")).json()
    assert response["status"] == "refused" and response["data"]["code"] == "not_found"
