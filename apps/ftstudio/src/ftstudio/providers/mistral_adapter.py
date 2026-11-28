"""Mistral-hosted API adapter.

Model IDs are configuration-driven (MISTRAL_CHAT_MODEL). Availability,
terms, and license vary by model and version - check the current Mistral
model catalog before advertising a model: https://docs.mistral.ai/models
(verified 2026-11-28). The API key is supplied by the user's environment and
never logged or embedded in generated files.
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

API_URL = "https://api.mistral.ai/v1/chat/completions"


class MistralProvider(ModelProvider):
    name = "mistral"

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
            tasks=["chat", "summarize", "plan", "agent_policy",
                   "agent_accounting", "agent_sox", "agent_osfi", "agent_tax",
                   "agent_esg", "agent_risk", "agent_basel", "agent_fpna",
                   "agent_catalog", "agent_analytics", "agent_appmap"],
            configured=self.is_configured(),
            max_classification="internal",
            caveats="Hosted route: prompt content leaves the local machine. "
                    "Verify current model ID, license, and terms at "
                    "docs.mistral.ai before production use.",
        )

    def check_reachability(self) -> dict:
        """POST a 1-token request; sends no user content."""
        if not self.is_configured():
            return {"reachable": False, "note": "no API key configured"}
        try:
            with httpx.Client() as client:
                request_json(client, "POST", API_URL, headers=self._headers(),
                             json_body=self._body("ping", max_tokens=1),
                             timeout_seconds=10.0)
            return {"reachable": True, "note": "endpoint responded"}
        except Exception as exc:
            return {"reachable": False, "note": type(exc).__name__}

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json"}

    def _body(self, user_prompt: str, *, system_prompt: str = "",
              max_tokens: int = 1024, temperature: float = 0.1) -> dict:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": user_prompt})
        return {
            "model": self._model_id,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }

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
            text = data["choices"][0]["message"]["content"]
            usage = data.get("usage", {}) or {}
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderBadOutput("unexpected Mistral response shape") from exc
        return ModelResponse(
            provider=self.name, model_id=self._model_id, text=text or "",
            usage={"prompt_tokens": usage.get("prompt_tokens", 0),
                   "completion_tokens": usage.get("completion_tokens", 0)},
            latency_ms=int((time.perf_counter() - started) * 1000),
            raw={"finish_reason": (data.get("choices") or [{}])[0].get("finish_reason")},
        )
