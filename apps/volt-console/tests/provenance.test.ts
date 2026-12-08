import { describe, expect, it } from "vitest";
import { amounts, provenanceGate } from "../shared/provenance";

describe("amounts", () => {
  it("reads the figures prose actually uses, with their units", () => {
    expect(amounts("the close is 9 days")).toEqual([9]);
    expect(amounts("an overlay of 8 million")).toEqual([8_000_000]);
    expect(amounts("$1.2bn of goodwill")).toEqual([1_200_000_000]);
    expect(amounts("42,000 accounts")).toEqual([42_000]);
    expect(amounts("38% of the effort")).toEqual([38]);
    expect(amounts("a 14-month programme")).toEqual([14]);
  });

  it("finds nothing in text with no figures", () => {
    expect(amounts("no numbers here at all")).toEqual([]);
  });
});

describe("provenanceGate", () => {
  it("passes at DEEP when the figure came from a tool result", () => {
    const gate = provenanceGate("The close runs at 9 days, which is slow.", "close report: 9 days end to end", "DEEP");
    expect(gate?.id).toBe("G7");
    expect(gate?.name).toBe("Number provenance");
    expect(gate?.pass).toBe(true);
  });

  it("fails at DEEP when no tool ever produced the figure", () => {
    const gate = provenanceGate("The close runs at 9 days, which is slow.", "accounts: 42,000 rows", "DEEP");
    expect(gate?.pass).toBe(false);
    expect(gate?.detail).toMatch(/9/);
    expect(gate?.detail).toMatch(/never|no tool|not/i);
  });

  it("matches a scale word against the full number the tool returned", () => {
    const gate = provenanceGate("The overlay is 42 million.", "display: {\"overlay\":42000000}", "DEEP");
    expect(gate?.pass).toBe(true);
  });

  it("treats a rounding difference as the same figure", () => {
    const gate = provenanceGate("The overlay is 42.1 million.", "display: {\"overlay\":42000000}", "DEEP");
    expect(gate?.pass).toBe(true);
  });

  it("leaves a cited or tagged figure to G1, which reads the register", () => {
    expect(provenanceGate("The close is 9 days [S02].", "", "DEEP")?.pass).toBe(true);
    expect(provenanceGate("The close is 9 days [INFERENCE].", "", "DEEP")?.pass).toBe(true);
  });

  it("allows one untraced figure at STANDARD and none at DEEP", () => {
    const draft = "The close runs at 9 days. The overlay is 7 million.";
    const corpus = "accounts: 42000 rows";
    expect(provenanceGate(draft, corpus, "STANDARD")?.pass).toBe(true);
    expect(provenanceGate(draft, corpus, "DEEP")?.pass).toBe(false);
    expect(provenanceGate(draft, corpus, "EXHAUSTIVE")?.pass).toBe(false);
  });

  it("does not gate a QUICK answer, and does not count it as a gate", () => {
    expect(provenanceGate("The close is 9 days.", "", "QUICK")).toBeNull();
  });

  it("ignores figures inside a fenced chart or diagram block", () => {
    const draft = ["The close is slow.", "```chart", "{\"labels\":[\"A\"],\"series\":[{\"name\":\"s\",\"values\":[9]}]}", "```"].join("\n");
    expect(provenanceGate(draft, "", "DEEP")?.pass).toBe(true);
  });
});
