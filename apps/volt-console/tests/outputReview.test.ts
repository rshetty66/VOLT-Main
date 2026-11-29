import { describe, expect, it } from "vitest";
import { clientTags, processLeak } from "../shared/clientOutput";
import { needsViews, trialBalanceGap } from "../shared/views";
import { fileBase } from "../shared/export";
import { sectionNumbers, splitPages } from "../src/htmlTemplate";
import { sectionSlides } from "../src/htmlDeck";
import { docxLayout } from "../server/export/docx";
import { styleFrom } from "../server/export/style";
import { markdownBlocks } from "../server/export/blocks";

// Fixes from the review of three VOLT outputs (2026-11-29): see project-files volt-deliverables/output-review.
describe("client files", () => {
  it("turn research tags into plain wording and keep source keys", () => {
    expect(clientTags("Three closes [ASSUMPTION: enough to smooth quarter-end]. Median 6.5 days [S04][SINGLE SOURCE]. Caps [JURIS]."))
      .toBe("Three closes *(assumption: enough to smooth quarter-end)*. Median 6.5 days [S04]*(single source)*. Caps *(varies by jurisdiction)*.");
    expect(clientTags("No day-1 loss [ASSUMPTION — document it]; netting [INFERENCE].")).toBe("No day-1 loss *(assumption: document it)*; netting *(our view)*.");
  });

  it("flag notes about how the file was made", () => {
    expect(processLeak("Template note: No POV template is attached to this conversation.")).toMatch(/how it was made/);
    expect(processLeak("Project memory records the reporting basis as IFRS.")).toMatch(/Project memory/);
    expect(processLeak("The scope is IFRS only, in line with the engagement's saved context.")).toBeDefined();
    expect(processLeak("IFRS is the primary basis. As set out in your brief, the close takes 8 days.")).toBeUndefined();
  });
});

describe("required views", () => {
  it("apply to finance transformation decks and POVs, not to catalogues", () => {
    expect(needsViews("doc", "Bank month-end close: a point of view for CFOs")).toBe(true);
    expect(needsViews("deck", "Close acceleration plan")).toBe(true);
    expect(needsViews("doc", "Credit card lifecycle catalogue: sub-ledger events and IFRS treatment")).toBe(false);
  });

  it("ask a trial balance piece for a balanced trial balance", () => {
    const req = "Cross-currency multi-GAAP trial balance for the ringgit desk";
    expect(trialBalanceGap("What is IFRS 9?", "")).toBeUndefined();
    expect(trialBalanceGap(req, "| Layer | Currency |\n|---|---|\n| Functional | USD |\n")).toMatch(/no trial balance/);
    const tb = "Exhibit 4\n\n| Account | IFRS base (USD) | US GAAP delta | US GAAP | CAD (closing) |\n|---|---|---|---|---|\n| Derivative assets | 500 | -420 | 80 | 690 |\n| **Total** | 0 | 0 | 0 | 0 |\n";
    expect(trialBalanceGap(req, tb)).toBeUndefined();
  });
});

describe("numbering and slides", () => {
  it("number sections with the writer's numbers; the opening summary and References have none", () => {
    expect(sectionNumbers(["Summary", "1. Executive summary", "5. Multi-GAAP view", "References"])).toEqual(["", "01", "05", ""]);
    expect(sectionNumbers(["Summary", "Plan", "Risks"])).toEqual(["01", "02", "03"]);
  });

  it("drop the document title repeated in the opening text", () => {
    expect(splitPages("<p>So what.</p><h1>Bank close</h1><p>Fix feeds first.</p><h2>1. Findings</h2><p>x</p>")[0].html).toBe("<p>So what.</p><p>Fix feeds first.</p>");
  });

  it("fold a section's one-line lede into the next slide", () => {
    const s = sectionSlides("2. Why the close matters", "<p><strong>A bank's close also feeds capital and liquidity returns.</strong></p><h3>2.1 Structure</h3><table></table>");
    expect(s).toHaveLength(1);
    expect(s[0].html).toBe(`<p class="lede">A bank's close also feeds capital and liquidity returns.</p><table></table>`);
  });
});

describe("file names and Word layout", () => {
  it("name the client, not the industry, and keep POV readable", () => {
    const d = new Date(2026, 10, 28);
    expect(fileBase("Bank Month-End Close: A Point of View", "Financial Services", d)).toBe("VOLT_Bank-Month-End-Close-POV_2026-11-28");
    expect(fileBase("Close plan", "TD Bank", d)).toBe("VOLT_TD-Bank_Close-Plan_2026-11-28");
  });

  it("go landscape with small type when a table has six columns, and leave client templates alone", () => {
    const wide = markdownBlocks("| a | b | c | d | e | f |\n|---|---|---|---|---|---|\n| 1 | 2 | 3 | 4 | 5 | 6 |\n");
    const s = docxLayout(styleFrom(null), wide);
    expect([s.page.widthIn, s.page.heightIn, s.page.margins.left, s.bodySizePt]).toEqual([11, 8.5, 0.6, 10]);
    expect(docxLayout(styleFrom(null), markdownBlocks("| a | b |\n|---|---|\n| 1 | 2 |\n")).page.widthIn).toBe(8.5);
  });

  it("keeps consulting firm names out of file names", () => {
    const d = new Date(2026, 10, 29);
    expect(fileBase("Point of view: EY's CFO services catalogue", "", d)).toBe("VOLT_POV-CFO-Services-Catalogue_2026-11-29");
    expect(fileBase("Deloitte, PwC and KPMG compared", "", d)).toBe("VOLT_Compared_2026-11-29");
    expect(fileBase("Key year review", "", d)).toBe("VOLT_Key-Year-Review_2026-11-29");
  });
});
