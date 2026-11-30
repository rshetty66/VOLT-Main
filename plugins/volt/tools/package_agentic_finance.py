"""Publish the repository-owned finance offering into the standalone VOLT plugin."""
import json
import re
from pathlib import Path
from shutil import copy2


SKILL = "volt-agentic-finance"
PLUGIN = Path(__file__).resolve().parents[1]
SERVICE = {
    "code": "MC-FT-011", "name": "Agentic Finance and Addressable Consulting Spend",
    "practice": "Management Consulting", "subPractice": "Finance Transformation",
    "description": "Scope finance agent workflows and qualify external consulting spend using client purchasing evidence. Controller-led pilots test the resulting opportunity.",
    "agents": ["si-finance-process-lead", "financial-modeling-agent"],
    "workflows": ["finance-assessment"], "skills": [SKILL], "coverage": "partial",
}


def upsert(path, key, record):
    rows = json.loads(path.read_text(encoding="utf-8"))
    rows = [r for r in rows if r[key] != record[key]] + [record]
    path.write_text(json.dumps(rows, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def append_section(path, heading, content):
    text = path.read_text(encoding="utf-8")
    section = heading + "\n\n" + content + "\n"
    pattern = re.compile("^" + re.escape(heading) + r"\n.*?(?=^## |\Z)", re.MULTILINE | re.DOTALL)
    if pattern.search(text):
        text = pattern.sub(lambda _: section + "\n", text, count=1)
    else:
        text = text.rstrip() + "\n\n" + section
    path.write_text(text.rstrip() + "\n", encoding="utf-8")


def publish():
    source = PLUGIN.parents[1] / "skills" / SKILL
    dest = PLUGIN / "skills" / SKILL
    for src in [source / "SKILL.md", *source.glob("references/*.md"),
                source / "scripts/estimate.py", source / "examples/account.json"]:
        target = dest / src.relative_to(source)
        target.parent.mkdir(parents=True, exist_ok=True)
        copy2(src, target)
    body = (source / "SKILL.md").read_text(encoding="utf-8")
    description = re.search(r"^description: (.+)$", body, re.MULTILINE).group(1)
    meta = dict(id=SKILL, name=SKILL, description=description, category="Finance Transformation", tier="core")
    upsert(PLUGIN / "data/skills.json", "id", meta)
    upsert(PLUGIN / "data/services.json", "code", SERVICE)
    append_section(PLUGIN / "skills/volt-skill-finder/references/skill-index.md",
                   "## Repository-owned finance offering", f"- `volt:{SKILL}` (core). {description}")
    append_section(PLUGIN / "skills/volt-services/references/services.md",
                   f"## {SERVICE['code']} {SERVICE['name']}",
                   f"*{SERVICE['practice']} > {SERVICE['subPractice']}* | coverage: **partial**\n\n"
                   f"{SERVICE['description']}\n\n- Skills: `volt:{SKILL}`\n"
                   "- Workflow: `/volt:run-finance-assessment`")


if __name__ == "__main__":
    publish()
