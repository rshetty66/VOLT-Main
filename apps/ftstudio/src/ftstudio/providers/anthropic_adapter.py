"""Anthropic adapter - used ONLY as the orchestration coordinator (e.g. Opus).

The application runtime does not depend on an Anthropic subscription: if
this adapter is not configured the app runs in single-provider mode with an
alternate orchestrator, clearly labeled as such in the UI and API responses.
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

API_URL = "https://api.anthropic.com/v1/messages"
API_VERSION = "2023-06-01"


class AnthropicProvider(ModelProvider):
    name = "anthropic"

    def __init__(self, api_key: str, model_id: str):
        self._api_key = api_key
        self._model_id = model_id

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def descriptor(self) -> ProviderDescriptor:
        return ProviderDescriptor(
            provider=self.name,
            model_id=self._model_id,
            route="hosted-api",
            tasks=["orchestrate"],
            configured=self.is_configured(),
            max_classification="internal",
            caveats="Used as orchestration coordinator only. When not "
                    "configured, the app labels its route as single-provider "
                    "and never claims an Opus-to-Mistral handoff.",
        )

    def check_reachability(self) -> dict:
        if not self.is_configured():
            return {"reachable": False, "note": "no API key configured"}
        try:
            with httpx.Client() as client:
                request_json(
                    client, "POST", API_URL,
                    headers=self._headers(),
                    json_body=self._body("ping", max_tokens=1),
                    timeout_seconds=10.0,
                )
            return {"reachable": True, "note": "endpoint responded"}
        except Exception as exc:
            return {"reachable": False, "note": type(exc).__name__}

    def _headers(self) -> dict:
        return {"x-api-key": self._api_key,
                "anthropic-version": API_VERSION,
                "Content-Type": "application/json"}

    def _body(self, user_prompt: str, *, system_prompt: str = "",
              max_tokens: int = 1024, temperature: float = 0.1) -> dict:
        body: dict = {
            "model": self._model_id,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        if system_prompt:
            body["system"] = system_prompt
        return body

    def complete(self, request: ModelRequest) -> ModelResponse:
        started = time.perf_counter()
        data = request_json(
            httpx.Client(), "POST", API_URL, headers=self._headers(),
            json_body=self._body(
                request.user_prompt, system_prompt=request.system_prompt,
                max_tokens=request.max_tokens,
                temperature=request.temperature,
            ),
            timeout_seconds=request.timeout_seconds,
        )
        try:
            blocks = data.get("content", [])
            text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict))
            usage = data.get("usage", {}) or {}
        except (AttributeError, TypeError) as exc:
            raise ProviderBadOutput("unexpected Anthropic response shape") from exc
        if not text:
            raise ProviderBadOutput("Anthropic response contained no text")
        return ModelResponse(
            provider=self.name, model_id=self._model_id, text=text,
            usage={"prompt_tokens": usage.get("input_tokens", 0),
                   "completion_tokens": usage.get("output_tokens", 0)},
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
