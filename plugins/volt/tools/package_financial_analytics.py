"""Publish the repository-owned financial analytics skill into the standalone VOLT plugin."""
import json
import re
from pathlib import Path
from shutil import copy2


SKILL = "financial-analytics"
PLUGIN = Path(__file__).resolve().parents[1]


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
    for src in [source / "SKILL.md", *source.glob("references/*.md")]:
        target = dest / src.relative_to(source)
        target.parent.mkdir(parents=True, exist_ok=True)
        copy2(src, target)
    body = (source / "SKILL.md").read_text(encoding="utf-8")
    description = re.search(r"^description: (.+)$", body, re.MULTILINE).group(1)
    meta = dict(id=SKILL, name=SKILL, description=description, category="General", tier="on-demand")
    upsert(PLUGIN / "data/skills.json", "id", meta)
    append_section(PLUGIN / "skills/volt-skill-finder/references/skill-index.md",
                   "## Repository-owned analytics methods",
                   f"- `{SKILL}` (on-demand). Quantitative financial analytics (performance, risk, concentration, momentum) over VOLT's demo data set, mapped to the open-source quant toolchain.")


if __name__ == "__main__":
    publish()
