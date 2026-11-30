import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog, PLUGIN_DIR, rankSkills } from "../server/catalog";
import { ORCHESTRATOR_TOOLS, runConsoleTool } from "../server/tools";

const catalog = loadCatalog();
const skill = "volt-agentic-finance";
const tool = "estimate_consulting_spend";

describe("agentic finance offering", () => {
  it("can be discovered by service and through Skill Finder", () => {
    expect(catalog.services.find(s => s.skills.includes(skill))?.coverage).toBe("partial");
    expect(rankSkills(catalog, "agentic finance addressable consulting spend", 3).map(x => x.skill.id)).toContain(skill);
    expect(ORCHESTRATOR_TOOLS).toContain(tool);
  });

  it("runs the installed skill on its standalone example", async () => {
    const account_json = readFileSync(resolve(PLUGIN_DIR, "skills", skill, "examples/account.json"), "utf8");
    const result = await runConsoleTool(catalog, tool, { account_json });
    expect(result).toMatchObject({ ok: true, data: { currency: "CAD", totals: {
      eligible: { known_subtotal: "600000", complete: true },
      contestable: { known_subtotal: "240000", complete: true },
    } } });
  });

  it("returns input errors without an estimate", async () => {
    const result = await runConsoleTool(catalog, tool, { account_json: "{}" });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Input error") });
  });

  it("rejects oversized console requests before launching a calculator", async () => {
    expect(await runConsoleTool(catalog, tool, { account_json: "0".repeat(32001) })).toMatchObject({ ok: false });
  });
});
