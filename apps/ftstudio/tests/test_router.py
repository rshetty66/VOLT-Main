import pytest

from ftstudio.config import Settings
from ftstudio.providers.anthropic_adapter import AnthropicProvider
from ftstudio.providers.demo_provider import DemoProvider
from ftstudio.providers.mistral_adapter import MistralProvider
from ftstudio.providers.router import Router


def _router(mistral=False, anthropic=False):
    providers = [DemoProvider()]
    if mistral:
        providers.append(MistralProvider("key", "mistral-large-latest"))
    if anthropic:
        providers.append(AnthropicProvider("key", "claude-opus-4-5"))
    return Router(providers, Settings())


def test_explicit_selection_honored():
    r = _router(mistral=True)
    p = r.select("mistral", "chat")
    assert p.name == "mistral"


def test_unknown_or_unconfigured_provider_rejected():
    r = _router()
    with pytest.raises(KeyError):
        r.select("mistral", "chat")


def test_auto_orchestration_prefers_opus_when_configured():
    r = _router(mistral=True, anthropic=True)
    assert r.select(None, "orchestrate").name == "anthropic"


def test_orchestrator_status_is_honest():
    r = _router(mistral=True)
    status = r.orchestrator_status()
    assert status["coordinator"] == "single-provider"
    assert "not configured" in status["note"]


def test_no_silent_external_fallback_for_restricted_data():
    r = _router(mistral=True)
    with pytest.raises(PermissionError):
        r.select("mistral", "chat", data_classification="restricted")


def test_demo_provider_accepts_any_classification():
    r = _router()
    assert r.select(None, "chat", data_classification="restricted").name == "demo"


def test_router_never_returns_unconfigured_provider_for_chat():
    r = _router()
    assert r.select(None, "chat").name == "demo"
