"""Shared HTTP helpers for provider adapters.

Maps transport-level failures onto the provider error taxonomy. Keys are
read from settings and never logged.
"""
from __future__ import annotations

import httpx

from ftstudio.providers.base import (
    ProviderAuthError,
    ProviderBadOutput,
    ProviderRateLimit,
    ProviderTimeout,
    ProviderUnavailable,
)


def request_json(client: httpx.Client, method: str, url: str, *,
                 headers: dict, json_body: dict | None,
                 timeout_seconds: float) -> dict:
    try:
        resp = client.request(method, url, headers=headers,
                              json=json_body, timeout=timeout_seconds)
    except httpx.TimeoutException as exc:
        raise ProviderTimeout(f"provider timed out after {timeout_seconds}s") from exc
    except httpx.ConnectError as exc:
        raise ProviderUnavailable(f"cannot reach provider endpoint: {url_root(url)}") from exc
    except httpx.HTTPError as exc:
        raise ProviderUnavailable(f"provider request failed: {type(exc).__name__}") from exc

    if resp.status_code == 401 or resp.status_code == 403:
        raise ProviderAuthError("provider rejected credentials (HTTP %d)" % resp.status_code)
    if resp.status_code == 429:
        raise ProviderRateLimit("provider rate limit hit (HTTP 429)")
    if resp.status_code >= 500:
        raise ProviderUnavailable(f"provider unavailable (HTTP {resp.status_code})")
    if resp.status_code >= 400:
        raise ProviderBadOutput(f"provider returned HTTP {resp.status_code}")
    try:
        data = resp.json()
    except ValueError as exc:
        raise ProviderBadOutput("provider returned non-JSON response") from exc
    if not isinstance(data, dict):
        raise ProviderBadOutput("provider returned unexpected JSON shape")
    return data


def url_root(url: str) -> str:
    try:
        parts = url.split("/")
        return "/".join(parts[:3])
    except Exception:
        return "<endpoint>"
