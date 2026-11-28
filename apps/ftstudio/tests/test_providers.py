import httpx
import pytest

from ftstudio.providers.base import (
    ModelRequest,
    ProviderAuthError,
    ProviderBadOutput,
    ProviderRateLimit,
    ProviderTimeout,
    ProviderUnavailable,
)
from ftstudio.providers.demo_provider import DemoProvider
from ftstudio.providers.http_common import request_json
from ftstudio.providers.mistral_adapter import MistralProvider
from ftstudio.providers.openai_compatible import OpenAICompatibleProvider


class FakeClient:
    def __init__(self, behavior):
        self._behavior = behavior

    def request(self, *args, **kwargs):
        return self._behavior()


def _ok_json():
    resp = httpx.Response(200, json={"choices": [{"message": {"content": "hi"},
                                                   "finish_reason": "stop"}],
                                     "usage": {"prompt_tokens": 1,
                                               "completion_tokens": 1}})
    return resp


def test_demo_provider_always_available():
    p = DemoProvider()
    resp = p.complete(ModelRequest(task="chat", system_prompt="s", user_prompt="u"))
    assert resp.provider == "demo"
    assert "no model provider is configured" in resp.text


def test_demo_provider_custom_responder():
    p = DemoProvider(responder=lambda task, prompt, meta: f"grounded:{prompt}")
    resp = p.complete(ModelRequest(task="chat", system_prompt="", user_prompt="q"))
    assert resp.text == "grounded:q"


def test_mistral_success():
    p = MistralProvider("k", "mistral-large-latest")
    orig = httpx.Client
    httpx.Client = lambda *a, **k: FakeClient(lambda: _ok_json())
    try:
        resp = p.complete(ModelRequest(task="chat", system_prompt="s", user_prompt="u"))
    finally:
        httpx.Client = orig
    assert resp.text == "hi" and resp.provider == "mistral"


@pytest.mark.parametrize("behavior,expected", [
    (lambda: (_ for _ in ()).throw(httpx.TimeoutException("t")), ProviderTimeout),
    (lambda: (_ for _ in ()).throw(httpx.ConnectError("c")), ProviderUnavailable),
    (lambda: httpx.Response(429, json={}), ProviderRateLimit),
    (lambda: httpx.Response(401, json={}), ProviderAuthError),
    (lambda: httpx.Response(500, json={}), ProviderUnavailable),
    (lambda: httpx.Response(200, text="not json"), ProviderBadOutput),
])
def test_error_mapping(behavior, expected):
    import ftstudio.providers.http_common as hc
    client = FakeClient(behavior)
    with pytest.raises(expected):
        request_json(client, "POST", "https://example.invalid/v1",
                     headers={}, json_body={}, timeout_seconds=1)


def test_unconfigured_provider_flags():
    assert MistralProvider("", "m").is_configured() is False
    assert OpenAICompatibleProvider("", "", "m").is_configured() is False
    assert OpenAICompatibleProvider("http://x", "k", "").is_configured() is False


def test_auth_error_names_the_provider_reason_without_the_key():
    import httpx
    from ftstudio.providers.base import ProviderAuthError
    from ftstudio.providers.http_common import request_json

    key = "sk-ant-api03-" + "x" * 40
    body = {"error": {"type": "authentication_error", "message": f"invalid x-api-key {key}"}}
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401, json=body)))
    try:
        request_json(client, "POST", "https://api.example/v1", headers={"x-api-key": key},
                     json_body={}, timeout_seconds=1)
    except ProviderAuthError as exc:
        assert "authentication_error" in str(exc)
        assert key not in str(exc)
    else:
        raise AssertionError("expected ProviderAuthError")


def test_env_values_lose_pasted_quotes(monkeypatch):
    from ftstudio.config import Settings
    monkeypatch.setenv("ANTHROPIC_API_KEY", ' "abc" ')
    assert Settings().anthropic_api_key == "abc"
