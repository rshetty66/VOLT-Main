"""OpenAI-compatible chat-completions adapter.

Works with self-hosted inference servers that implement the
OpenAI-compatible /v1/chat/completions contract (e.g. vLLM serving a
Mistral open-weight model) or any other compatible endpoint. Base URL,
key, and model ID are configuration-driven. License and runtime support
are model-specific: verify the model card before advertising support
(https://docs.mistral.ai/models, verified 2026-11-28).
"""
from __future__ import annotations

import time

import httpx

from ftstudio.providers.base import (
    ModelProvider,
    ModelRequest,
    ModelResponse,
    ProviderBadOutput,
    ProviderDescriptor,
)
from ftstudio.providers.http_common import request_json


class OpenAICompatibleProvider(ModelProvider):
    name = "openai-compatible"

    def __init__(self, base_url: str, api_key: str, model_id: str):
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._model_id = model_id

    def is_configured(self) -> bool:
        return bool(self._base_url and self._api_key and self._model_id)

    def descriptor(self) -> ProviderDescriptor:
        return ProviderDescriptor(
            provider=self.name,
            model_id=self._model_id,
            route="self-hosted-or-compatible",
            tasks=["chat", "summarize", "plan"],
            configured=self.is_configured(),
            max_classification="internal",
            caveats="Behavior depends on the serving runtime and model. "
                    "Self-hosted routes keep prompt content on your "
                    "infrastructure; hosted-compatible routes may not.",
        )

    def check_reachability(self) -> dict:
        if not self.is_configured():
            return {"reachable": False, "note": "endpoint, key, or model not configured"}
        try:
            with httpx.Client() as client:
                request_json(
                    client, "POST", f"{self._base_url}/v1/chat/completions",
                    headers={"Authorization": f"Bearer {self._api_key}",
                             "Content-Type": "application/json"},
                    json_body={"model": self._model_id,
                               "messages": [{"role": "user", "content": "ping"}],
                               "max_tokens": 1},
                    timeout_seconds=10.0,
                )
            return {"reachable": True, "note": "endpoint responded"}
        except Exception as exc:
            return {"reachable": False, "note": type(exc).__name__}

    def complete(self, request: ModelRequest) -> ModelResponse:
        started = time.perf_counter()
        messages = []
        if request.system_prompt:
            messages.append({"role": "system", "content": request.system_prompt})
        messages.append({"role": "user", "content": request.user_prompt})
        data = request_json(
            httpx.Client(), "POST", f"{self._base_url}/v1/chat/completions",
            headers={"Authorization": f"Bearer {self._api_key}",
                     "Content-Type": "application/json"},
            json_body={"model": self._model_id, "messages": messages,
                       "max_tokens": request.max_tokens,
                       "temperature": request.temperature},
            timeout_seconds=request.timeout_seconds,
        )
        try:
            text = data["choices"][0]["message"]["content"]
            usage = data.get("usage", {}) or {}
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderBadOutput("unexpected response shape") from exc
        return ModelResponse(
            provider=self.name, model_id=self._model_id, text=text or "",
            usage={"prompt_tokens": usage.get("prompt_tokens", 0),
                   "completion_tokens": usage.get("completion_tokens", 0)},
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
