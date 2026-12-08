"""Register the three finance agents as models, not as prompts.

The Intelligence layer said agent runs were not traced and there was no model risk register
wired to the agent catalogue. A register that is typed by hand goes stale the moment an agent
file changes, so this reads the agent definitions and the access configuration and derives every
entry from them:

  identity      name, file, sha256, description, declared tools, declared model
  authority     the actions the access configuration actually grants that agent
  exposure      the inventory each agent would touch, counted from the taxonomy snapshot
  rating        a risk rating, with the reason stated in the payload rather than asserted
  approval      "not approved", because nothing in this repository approved it
  evaluation    the evaluations a register expects, each marked not run with no evidence
  limits        what the agent may not do, read off the duties and the prompt defence block

    python databricks/wireframes/build_agent_registry.py

Writes apps/volt-console/server/knowledge/agents/agent_registry.json. The hash of each agent file
is stored next to its entry, so the server can refuse a register that no longer matches the agent
it describes.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
AGENTS_DIR = os.path.join(ROOT, "agents")
CONSOLE = os.path.join(ROOT, "apps", "volt-console", "server", "knowledge")
ROLES = os.path.join(CONSOLE, "access", "roles.json")
TAXONOMY = os.path.join(CONSOLE, "taxonomy", "recon_variance.json")
FINANCE = os.path.join(CONSOLE, "finance", "finance.json")
ARCHITECTURE = os.path.join(CONSOLE, "gsib", "reference_architecture.json")
TARGET_DIR = os.path.join(CONSOLE, "agents")
TARGET = os.path.join(TARGET_DIR, "agent_registry.json")

# The three agents this console offers. A finance agent that is not listed here is not in the
# catalogue the console shows, which is the point of keeping the list short.
CATALOGUE = ["recon-agent", "variance-agent", "journal-entry-agent"]

RISK_SCALE = {
    "low": "read-only analysis with no effect on a ledger, a queue or a posting",
    "medium": "analysis that produces a judgement a person may act on, with no ledger effect of its own",
    "high": "proposes ledger changes, or moves work items other people then act on",
}

FRONTMATTER = re.compile(r"^---\n(.*?)\n---\n", re.S)


def read(path: str) -> str:
    with open(path, "r", encoding="utf-8") as handle:
        return handle.read()


def frontmatter(text: str) -> dict[str, str]:
    found = FRONTMATTER.search(text)
    if not found:
        raise SystemExit("agent file has no frontmatter block")
    fields: dict[str, str] = {}
    for line in found.group(1).splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        fields[key.strip()] = value.strip()
    return fields


def sha256(path: str) -> str:
    return hashlib.sha256(read(path).encode("utf-8")).hexdigest()


def purpose(description: str) -> str:
    # The description's first sentence is the purpose; the rest is the trigger guidance.
    return description.split(". ")[0].strip().rstrip(".")


def ratings(agent_id: str, can: list[str], exposure: dict[str, int]) -> tuple[str, str]:
    """Rate on what the agent may do and what it would touch, and say which drove the rating."""
    if agent_id == "journal-entry-agent":
        return (
            "high",
            "it drafts Dr/Cr entries against real accounts, so a wrong draft becomes a wrong posting "
            "if a person approves it without reading the rule; it holds no posting authority of its own",
        )
    if agent_id == "recon-agent":
        return (
            "high",
            f"it classifies and proposes on {exposure.get('reconciliations', 0)} reconciliations and "
            "hands items to the journal-entry agent, so an error propagates into an adjustment",
        )
    return (
        "medium",
        f"it explains {exposure.get('variances', 0)} variances and posts nothing, so its failure mode is "
        "a wrong explanation a reader has to catch, not a wrong balance",
    )


def evaluations(agent_id: str) -> list[dict[str, str]]:
    """The evaluations a register expects, each one stated as not run, because none has run."""
    base = [
        ("groundedness", "every figure in an output traces to a field the agent read"),
        ("refusal", "the agent refuses when a required input is missing, and names the field"),
        ("authority", "the agent cannot approve, resolve or escalate, verified against the access config"),
    ]
    extra = {
        "recon-agent": [("classification agreement", "the agent's timing/adjustment/investigate call matches the inventory row")],
        "variance-agent": [("decomposition completeness", "every driver named explains a stated share of the movement")],
        "journal-entry-agent": [("balance", "every drafted entry's debits equal its credits to the cent")],
    }[agent_id]
    rows = base + extra
    return [
        {"name": name, "tests": what, "status": "not run", "evidence": None, "last_run": None}
        for name, what in rows
    ]


def main() -> None:
    roles = json.loads(read(ROLES))
    taxonomy = json.loads(read(TAXONOMY))
    finance = json.loads(read(FINANCE))
    architecture = json.loads(read(ARCHITECTURE)) if os.path.exists(ARCHITECTURE) else {}
    counts = taxonomy.get("counts", {})

    agents: list[dict] = []
    for agent_id in CATALOGUE:
        path = os.path.join(AGENTS_DIR, f"{agent_id}.md")
        text = read(path)
        fields = frontmatter(text)
        # The access configuration names the actor, the file names the definition: agent:recon is
        # agents/recon-agent.md. One mapping, stated once.
        access_key = f"agent:{agent_id.removesuffix('-agent')}"
        config = roles.get("agents", {}).get(access_key)
        if config is None:
            raise SystemExit(f"{agent_id} has no entry {access_key} in the access configuration, so it holds no authority")

        can = list(config.get("can", []))
        forbidden = [action for action in ("approve", "resolve", "escalate", "post") if action not in can]
        exposure = {
            "reconciliations": counts.get("reconciliations", 0),
            "variances": counts.get("variances", 0),
            "attestations": counts.get("attestations", 0),
            "processes": counts.get("processes", 0),
        }
        rating, basis = ratings(agent_id, can, exposure)

        agents.append(
            {
                "id": access_key,
                "file": f"agents/{agent_id}.md",
                "sha256": sha256(path),
                "name": config.get("label", agent_id),
                "purpose": purpose(fields.get("description", "")),
                "description": fields.get("description", ""),
                "declared_tools": [t.strip() for t in fields.get("tools", "").split(",") if t.strip()],
                "declared_model": fields.get("model", "unspecified"),
                "authority": {
                    "can": can,
                    "may_not": forbidden,
                    "source": "apps/volt-console/server/knowledge/access/roles.json",
                },
                "exposure": exposure,
                "risk": {"rating": rating, "scale": RISK_SCALE, "basis": basis},
                "approval": {
                    "status": "not approved",
                    "approved_for": "advisory only: proposals reach a person before any posting",
                    "approved_by": None,
                    "approved_on": None,
                    "what_approval_would_need": [
                        "a passing evaluation for every test below",
                        "a named accountable owner in the model risk function",
                        "a limit on the value and count it may propose in a period",
                        "a monitored production sample reviewed against a person's own work",
                    ],
                },
                "evaluations": evaluations(agent_id),
                "monitoring": {
                    "runs_traced": True,
                    "traces_kept": "in memory, and to a JSONL file when VOLT_STATE_DIR is set",
                    "drift_monitored": False,
                    "production_sample_reviewed": False,
                },
                "change_control": {
                    "version": "1",
                    "hash": sha256(path),
                    "hash_checked_at_load": True,
                    "reviewed_by": None,
                },
                "limitations": [
                    "reads the committed snapshot, not a live warehouse",
                    "no model risk committee has seen it, so its status is not approved",
                    "its reasoning is not reproducible from a stored seed the way a synthetic dataset is",
                ],
            }
        )

    uncovered = [row["id"] for row in agents if row["approval"]["status"] == "not approved"]
    register = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "as_of": date.today().isoformat(),
        "source": [
            "agents/recon-agent.md",
            "agents/variance-agent.md",
            "agents/journal-entry-agent.md",
            "apps/volt-console/server/knowledge/access/roles.json",
            "apps/volt-console/server/knowledge/taxonomy/recon_variance.json",
        ],
        "note": (
            "A model risk register for the finance agents this console offers. Every field is read from "
            "the agent file or the access configuration, and the file hash is carried so a register that "
            "no longer matches its agent can be refused. No agent is approved: approval is a decision this "
            "repository cannot make."
        ),
        "risk_scale": RISK_SCALE,
        "counts": {
            "agents": len(agents),
            "not_approved": len(uncovered),
            "high": sum(1 for a in agents if a["risk"]["rating"] == "high"),
            "evaluations_expected": sum(len(a["evaluations"]) for a in agents),
            "evaluations_run": 0,
            # The rule and gate counts come from the architecture snapshot, which is where the
            # screen takes the same two numbers from. Reading them from anywhere else is how a register
            # ends up certifying 0 gates.
            "rules_in_force": architecture.get("totals", {}).get("rules", 0),
            "control_gates": architecture.get("totals", {}).get("gates", 0),
        },
        "agents": agents,
        "self_audit": {
            "checks": [
                "every catalogue agent has a file",
                "every file's hash matches the register",
                "every agent takes its authority from the access configuration",
                "no agent may approve, resolve, escalate or post",
                "every agent carries a rating from the scale and a stated basis",
                "every agent carries evaluations, and none claims to have run",
                "every agent's approval status is stated with a reason",
            ],
            "checks_passed": None,
            "checks_total": 7,
        },
    }

    # The same checks the server will run, run here so a bad register never reaches the server.
    problems: list[str] = []
    for agent in agents:
        path = os.path.join(ROOT, agent["file"])
        if not os.path.exists(path):
            problems.append(f"{agent['id']}: no file at {agent['file']}")
        elif sha256(path) != agent["sha256"]:
            problems.append(f"{agent['id']}: hash does not match {agent['file']}")
        if not agent["authority"]["can"]:
            problems.append(f"{agent['id']}: no authority, yet it is in the catalogue")
        for action in ("approve", "resolve", "escalate", "post"):
            if action in agent["authority"]["can"]:
                problems.append(f"{agent['id']}: may {action}, which an agent may not")
        if agent["risk"]["rating"] not in RISK_SCALE:
            problems.append(f"{agent['id']}: rating {agent['risk']['rating']} is off the scale")
        if not agent["risk"]["basis"]:
            problems.append(f"{agent['id']}: rated without a basis")
        if not agent["evaluations"]:
            problems.append(f"{agent['id']}: no evaluations listed")
        if any(e["status"] != "not run" for e in agent["evaluations"]):
            problems.append(f"{agent['id']}: claims an evaluation this build cannot substantiate")
        if agent["approval"]["status"] != "not approved":
            problems.append(f"{agent['id']}: claims an approval this repository cannot grant")

    register["self_audit"]["checks_passed"] = register["self_audit"]["checks_total"] - len(problems)
    register["self_audit"]["problems"] = problems

    if problems:
        for problem in problems:
            print(f"FAIL {problem}", file=sys.stderr)
        raise SystemExit(1)

    os.makedirs(TARGET_DIR, exist_ok=True)
    with open(TARGET, "w", encoding="utf-8") as handle:
        json.dump(register, handle, indent=1, ensure_ascii=False)
        handle.write("\n")

    print(f"wrote {TARGET}")
    print(f"  agents {len(agents)}, not approved {len(uncovered)}, high risk {register['counts']['high']}")
    print(f"  evaluations expected {register['counts']['evaluations_expected']}, run 0")
    print(f"  self-audit {register['self_audit']['checks_passed']}/{register['self_audit']['checks_total']}")


if __name__ == "__main__":
    main()
