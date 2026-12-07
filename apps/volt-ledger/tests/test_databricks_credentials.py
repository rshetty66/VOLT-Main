"""The credential is held two ways: a CLI profile on a laptop, env vars in a container.

A release must be refused when neither is present, and must not pretend to post.
"""
from __future__ import annotations

import pytest

from volt_ledger import databricks

CREDENTIAL_VARS = ("VOLT_DATABRICKS_PROFILE", "VOLT_DATABRICKS_WAREHOUSE",
                   "DATABRICKS_HOST", "DATABRICKS_TOKEN")


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in CREDENTIAL_VARS:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_nothing_set_is_not_configured():
    assert databricks.configured() is False
    assert databricks.make_executor() is None


def test_a_warehouse_alone_is_not_a_credential(clean_env):
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    assert databricks.configured() is False


def test_a_credential_alone_is_not_a_warehouse(clean_env):
    clean_env.setenv("VOLT_DATABRICKS_PROFILE", "dbc")
    clean_env.setenv("DATABRICKS_HOST", "https://x.cloud.databricks.com")
    clean_env.setenv("DATABRICKS_TOKEN", "tok")
    assert databricks.configured() is False


def test_half_a_credential_is_not_a_credential(clean_env):
    """A host with no token would fail on the first statement, so it is refused up front."""
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    clean_env.setenv("DATABRICKS_HOST", "https://x.cloud.databricks.com")
    assert databricks.configured() is False


def test_a_profile_and_a_warehouse_are_enough(clean_env):
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    clean_env.setenv("VOLT_DATABRICKS_PROFILE", "dbc-9e390eae-b448")
    assert databricks.configured() is True


def test_a_host_and_token_and_a_warehouse_are_enough(clean_env):
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    clean_env.setenv("DATABRICKS_HOST", "https://x.cloud.databricks.com")
    clean_env.setenv("DATABRICKS_TOKEN", "tok")
    assert databricks.configured() is True


def test_the_client_uses_the_profile_when_one_is_set(clean_env, monkeypatch):
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    clean_env.setenv("VOLT_DATABRICKS_PROFILE", "dbc-9e390eae-b448")
    seen: dict = {}

    class FakeClient:
        def __init__(self, **kwargs):
            seen.update(kwargs)

    import databricks.sdk as sdk  # aliased: the plain name is volt_ledger.databricks here

    monkeypatch.setattr(sdk, "WorkspaceClient", FakeClient)
    databricks.make_executor()
    assert seen == {"profile": "dbc-9e390eae-b448"}


def test_the_client_uses_the_host_and_token_when_no_profile_is_set(clean_env, monkeypatch):
    """A container has no ~/.databrickscfg to mount, so the SDK's own auth is used."""
    clean_env.setenv("VOLT_DATABRICKS_WAREHOUSE", "wh1")
    clean_env.setenv("DATABRICKS_HOST", "https://dbc-9e390eae-b448.cloud.databricks.com")
    clean_env.setenv("DATABRICKS_TOKEN", "dapi-secret")
    seen: dict = {}

    class FakeClient:
        def __init__(self, **kwargs):
            seen.update(kwargs)

    import databricks.sdk as sdk  # aliased: the plain name is volt_ledger.databricks here

    monkeypatch.setattr(sdk, "WorkspaceClient", FakeClient)
    databricks.make_executor()
    assert seen == {"host": "https://dbc-9e390eae-b448.cloud.databricks.com",
                    "token": "dapi-secret"}
