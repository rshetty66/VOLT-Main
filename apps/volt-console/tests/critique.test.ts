import { describe, expect, it } from "vitest";
import { CRITICS, criticSystem, parseFindings } from "../shared/critique";
import { gateHandback, gatesFor } from "../shared/gates";
import { runCritics } from "../server/critics";
import type { Gate, SourceRecord } from "../shared/research";

const source = (key: string, type: string): SourceRecord => ({ key, title: `Source ${key}`, publisher: "APQC", date: "n/d", type, authority: 7 });

describe("the critic set", () => {
  it("covers contradiction, proof and redundancy, and nothing else", () => {
    expect(CRITICS.map((c) => c.id)).toEqual(["contradiction", "proof", "redundancy"]);
    expect(new Set(CRITICS.map((c) => c.name)).size).toBe(3);
  });

  it("gives each critic a narrow charter, not the same general instruction", () => {
    const charters = CRITICS.map((c) => c.charter);
    expect(new Set(charters).size).toBe(3);
    for (const c of CRITICS) expect(c.charter.length).toBeGreaterThan(120);
    expect(CRITICS.find((c) => c.id === "proof")?.charter).toMatch(/reviewer|standard|sourced/i);
    expect(CRITICS.find((c) => c.id === "redundancy")?.charter).toMatch(/cut|delete/i);
  });

  it("asks for findings only, and for PASS when there is nothing to send back", () => {
    const system = criticSystem(CRITICS[0]);
    expect(system).toMatch(/PASS/);
    expect(system).toMatch(/FINDINGS/);
    expect(system).toMatch(/no rewriting/i);
  });
});

describe("parseFindings", () => {
  it("reads the bullets of a FINDINGS reply", () => {
    const text = "FINDINGS\n- says 9 days in one place and 12 in another; pick one and cite it\n- the owner is never named; name the controller";
    expect(parseFindings(text)).toEqual([
      "says 9 days in one place and 12 in another; pick one and cite it",
      "the owner is never named; name the controller",
    ]);
  });

  it("treats PASS, and an unreadable reply, as no findings", () => {
    expect(parseFindings("PASS")).toEqual([]);
    expect(parseFindings("This draft is lovely.")).toEqual([]);
    expect(parseFindings("")).toEqual([]);
  });

  it("ignores a FINDINGS header with no bullets, and caps the list", () => {
    expect(parseFindings("FINDINGS\nnothing specific")).toEqual([]);
    const many = `FINDINGS\n${Array.from({ length: 8 }, (_, i) => `- problem ${i + 1}`).join("\n")}`;
    expect(parseFindings(many)).toHaveLength(3);
  });
});

describe("gatesFor", () => {
  const draft = "The close runs at 9 days, which is slow.";

  it("includes G7 beside the register checks", () => {
    const gates = gatesFor(draft, [source("S01", "client input")], "DEEP", "accounts: 42000 rows");
    expect(gates.map((g) => g.id)).toEqual(["G1", "G2", "G3", "G4", "G5", "G6", "G7"]);
    expect(gates.find((g) => g.id === "G7")?.pass).toBe(false);
  });

  it("passes G7 when a tool returned the figure", () => {
    const gates = gatesFor(draft, [source("S01", "client input")], "DEEP", "close report: 9 days end to end");
    expect(gates.find((g) => g.id === "G7")?.pass).toBe(true);
  });

  it("drops G3 to G5 for the client view, as the console shows them", () => {
    const gates = gatesFor(draft, [source("S01", "client input")], "DEEP", "close report: 9 days", false);
    expect(gates.map((g) => g.id)).toEqual(["G1", "G2", "G6", "G7"]);
  });
});

describe("gateHandback", () => {
  it("turns failing gates into one instruction naming each gate and its fix", () => {
    const failed: Gate[] = [
      { id: "G1", name: "Citation", pass: false, detail: "it cites [S09], which is not in the source register" },
      { id: "G7", name: "Number provenance", pass: false, detail: "1 figure(s) appear in no tool result of this run" },
    ];
    const text = gateHandback(failed);
    expect(text).toMatch(/G1 Citation: it cites/);
    expect(text).toMatch(/G7 Number provenance: 1 figure/);
    expect(text).toMatch(/whole corrected answer/i);
    expect(text.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(2);
  });
});

describe("runCritics", () => {
  const reply = (text: string) => ({ content: [{ type: "text", text }], usage: { input_tokens: 10, output_tokens: 5 } });
  const fake = (text: string, seen: string[] = []) =>
    ({ messages: { create: async (args: { system: string }) => (seen.push(args.system), reply(text)) } }) as never;
  const signal = () => new AbortController().signal;

  it("asks all three critics at once and keeps what each found", async () => {
    process.env.VOLT_CRITICS = "on";
    const seen: string[] = [];
    const out = await runCritics("the ask", "a draft", signal(), fake("FINDINGS" + String.fromCharCode(10) + "- one problem", seen));
    expect(out).toHaveLength(3);
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
    expect(out[0].findings).toEqual(["one problem"]);
    expect(out[0].inputTokens).toBe(10);
    delete process.env.VOLT_CRITICS;
  });

  it("drops a critic that fails instead of failing the run", async () => {
    process.env.VOLT_CRITICS = "on";
    const failing = { messages: { create: async () => { throw new Error("provider down"); } } } as never;
    expect(await runCritics("the ask", "a draft", signal(), failing)).toEqual([]);
    delete process.env.VOLT_CRITICS;
  });

  it("spends nothing when the switch is off, or there is no draft to read", async () => {
    process.env.VOLT_CRITICS = "off";
    const seen: string[] = [];
    const text = "FINDINGS" + String.fromCharCode(10) + "- x";
    expect(await runCritics("the ask", "a draft", signal(), fake(text, seen))).toEqual([]);
    expect(seen).toHaveLength(0);
    process.env.VOLT_CRITICS = "on";
    expect(await runCritics("the ask", "   ", signal(), fake(text, seen))).toEqual([]);
    expect(seen).toHaveLength(0);
    delete process.env.VOLT_CRITICS;
  });
});
