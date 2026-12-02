import { describe, expect, it } from "vitest";
import { transcriptDeliverable } from "../src/components/SolutionAssistant";

describe("assistant transcript deliverable", () => {
  it("renders user questions as headings, answers as body, tables as markdown", () => {
    const d = transcriptDeliverable([
      { role: "user", text: "How does the mortgage book tie?" },
      { role: "assistant", text: "It ties to the cent.\n- GL 1030 matches instruments" },
      { role: "user", text: "Which channel holds the most?" },
      { role: "assistant", text: "Branch leads.",
        table: { columns: ["CHANNEL", "CONTRACTS"], rows: [["BRANCH", "420"], ["DIGITAL", "210"]] } },
    ]);
    expect(d.title).toContain("VOLT assistant - How does the mortgage book tie?");
    expect(d.markdown).toContain("## How does the mortgage book tie?");
    expect(d.markdown).toContain("- GL 1030 matches instruments");
    expect(d.markdown).toContain("| CHANNEL | CONTRACTS |");
    expect(d.markdown).toContain("| BRANCH | 420 |");
    expect(d.markdown).toContain("## Which channel holds the most?");
  });

  it("truncates a long first question in the title but keeps it whole in the body", () => {
    const q = "Walk me through the rate reset postings for the five year variable mortgage book in detail";
    const d = transcriptDeliverable([{ role: "user", text: q }, { role: "assistant", text: "Here." }]);
    expect(d.title.length).toBeLessThan(q.length + 20);
    expect(d.markdown).toContain(q);
  });

  it("renders a chart note and survives an empty conversation", () => {
    expect(transcriptDeliverable([]).title).toContain("VOLT assistant");
    const d = transcriptDeliverable([
      { role: "assistant", text: "Mix follows.", chart: { title: "Channel mix", items: [{ label: "BRANCH", value: 15530 }] } },
    ]);
    expect(d.markdown).toContain("*Channel mix: BRANCH 15,530*");
  });
});
