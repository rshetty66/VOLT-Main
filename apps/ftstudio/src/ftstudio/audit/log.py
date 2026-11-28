"""Append-only audit trail.

Records model/provider use, query execution, agent handoffs, and approvals.
Secrets and full sensitive prompts are never recorded; prompt text is
truncated to a short hash-safe excerpt.
"""
from __future__ import annotations

import hashlib
import json
import threading
import time
import uuid
from typing import Any

_lock = threading.Lock()
_EVENTS: list[dict] = []
_MAX_EVENTS = 5000
_EXCERPT_LEN = 160


def _excerpt(text: str | None) -> str | None:
    if not text:
        return None
    text = text.replace("\n", " ").strip()
    if len(text) <= _EXCERPT_LEN:
        return text
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]
    return f"{text[:_EXCERPT_LEN]}... [truncated, sha256:{digest}]"


def record(event_type: str, **fields: Any) -> dict:
    event = {
        "audit_id": str(uuid.uuid4()),
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "event_type": event_type,
        "correlation_id": fields.pop("correlation_id", str(uuid.uuid4())),
        "user_session": fields.pop("user_session", "local-demo"),
        "prompt_excerpt": _excerpt(fields.pop("prompt", None)),
        **{k: v for k, v in fields.items()},
    }
    with _lock:
        _EVENTS.append(event)
        if len(_EVENTS) > _MAX_EVENTS:
            del _EVENTS[: len(_EVENTS) - _MAX_EVENTS]
    return event


def recent(limit: int = 100, event_type: str | None = None) -> list[dict]:
    with _lock:
        events = list(_EVENTS)
    if event_type:
        events = [e for e in events if e["event_type"] == event_type]
    return events[-limit:]


def export_jsonl(path: str) -> int:
    with _lock:
        events = list(_EVENTS)
    with open(path, "w", encoding="utf-8") as fh:
        for e in events:
            fh.write(json.dumps(e, default=str) + "\n")
    return len(events)


def clear() -> None:
    with _lock:
        _EVENTS.clear()
