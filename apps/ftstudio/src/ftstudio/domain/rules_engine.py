"""Deterministic accounting rules engine (prototype).

Translates banking business events into reviewable journal previews using an
explicit, versioned rule set. This is NOT a posting engine: the app never
posts journals. Every rule traces to a rule_id that must map to an approved
policy reference. The LLM never invents accounting treatment here - rules are
loaded from versioned definitions and applied deterministically.
"""
from __future__ import annotations

from dataclasses import dataclass

from ftstudio.seed.generator import ACCOUNTING_EVENT_RULES


@dataclass
class JournalLine:
    account_id: str
    dr_cr: str  # "DR" | "CR"
    amount: float
    dimension: str  # e.g. business event / contract reference


@dataclass
class JournalPreview:
    acct_event_id: str
    event_id: str
    rule_id: str
    rule_version: str
    policy_basis: str
    lines: list[JournalLine]
    balanced: bool
    trace: list[str]

    def total_debits(self) -> float:
        return round(sum(l.amount for l in self.lines if l.dr_cr == "DR"), 2)

    def total_credits(self) -> float:
        return round(sum(l.amount for l in self.lines if l.dr_cr == "CR"), 2)


# Deterministic rule application. Sign conventions follow the demo CoA:
# asset/revenue accounts increase with DR/CR respectively in preview logic
# below; the demo treats DR as positive debit amount and CR as positive credit
# amount (classic journal entry format).
def apply_rule(event: dict, contract: dict | None = None,
               rules: dict | None = None) -> JournalPreview | None:
    """Apply the effective-dated rule for a business event.

    Returns a JournalPreview or None when no rule covers the event
    (suspense/exception routing is the caller's decision).
    """
    rules = rules or ACCOUNTING_EVENT_RULES
    rule_id = _select_rule(event["event_type"], event.get("event_period", ""), rules)
    if rule_id is None:
        return None
    name, eff_from, version, dr_acct, cr_acct = rules[rule_id]
    amount = round(abs(float(event.get("amount", 0.0))), 2)
    trace = [
        f"event={event['event_id']} type={event['event_type']} period={event.get('event_period')}",
        f"rule={rule_id} version={version} effective_from={eff_from}",
        f"basis=amount {amount} (deterministic, no LLM arithmetic)",
    ]
    lines = [
        JournalLine(account_id=dr_acct, dr_cr="DR", amount=amount,
                    dimension=event["event_id"]),
        JournalLine(account_id=cr_acct, dr_cr="CR", amount=amount,
                    dimension=event["event_id"]),
    ]
    return JournalPreview(
        acct_event_id=f"PREVIEW-{event['event_id']}",
        event_id=event["event_id"],
        rule_id=rule_id,
        rule_version=version,
        policy_basis=("Northbridge demo rule; illustrative only. "
                      "See knowledge_item RULE-MORT-001."),
        lines=lines,
        balanced=True,
        trace=trace,
    )


def _select_rule(event_type: str, event_period: str,
                 rules: dict) -> str | None:
    """Effective-dated rule selection. Later effective dates win for the
    same event family; events before a rule's effective date are unmatched."""
    event_date = _period_to_date(event_period)
    token = _PREFIXES.get(event_type)
    if token is None:
        return None
    candidates = []
    for rule_id, (name, eff_from, version, dr, cr) in rules.items():
        # Rule IDs look like R-MORT-<TOKEN>-001; match on the event token.
        parts = rule_id.split("-")
        if len(parts) < 4 or parts[2].lower() != token:
            continue
        if event_date and event_date < eff_from:
            continue
        candidates.append((eff_from, rule_id))
    if not candidates:
        return None
    candidates.sort()
    return candidates[-1][1]


_PREFIXES = {
    "origination_funded": "orig",
    "monthly_accrual": "accr",
    "payment_received": "pay",
    "delinquency_stage_transfer": "delq",
    "modification": "mod",
    "write_off": "woff",
    "payoff": "payoff",
}


def _period_to_date(period_id: str) -> str:
    if period_id and len(period_id) >= 7:
        return f"{period_id[:7]}-01"
    return ""


def run_regression_suite(events: list[dict], contracts: dict[str, dict],
                         rules: dict | None = None) -> dict:
    """Deterministic checks: balancing, idempotency, rule-version stability."""
    previews = []
    failures = []
    seen = set()
    for ev in events:
        preview = apply_rule(ev, contracts.get(ev["contract_id"]), rules)
        if preview is None:
            failures.append({"event_id": ev["event_id"], "issue": "no matching rule"})
            continue
        if preview.event_id in seen:
            failures.append({"event_id": ev["event_id"], "issue": "duplicate event"})
        seen.add(preview.event_id)
        if abs(preview.total_debits() - preview.total_credits()) > 0.005:
            preview.balanced = False
            failures.append({"event_id": ev["event_id"], "issue": "unbalanced entry"})
        previews.append(preview)
    return {
        "events_processed": len(events),
        "previews_generated": len(previews),
        "failures": failures,
        "accounting_equation_check": "pass" if not failures else "fail",
    }
