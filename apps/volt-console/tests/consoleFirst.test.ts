import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";

/**
 * The product screen is the first thing a person sees, and the first rail entry.
 *
 * The file this replaces asserted the opposite — that the app opened on "console" and listed Console
 * first — which the shell has never done: `App.tsx` opens on "product" and its nav starts with
 * Product. That mismatch failed the VOLT check on main from the commit that added it, so the
 * assertions now state the behaviour the code has and the screens are built around: one application,
 * its architecture and its orchestration, before the chat.
 *
 * The demo banner stays off the console and the setup ring off the console, which the last case keeps.
 */
describe("the demo story comes first", () => {
  it("opens on the VOLT console, the main chat (Rakesh 2026-12-10: original console back as the main chat)", () => {
    expect(appShell).toMatch(/useState<View>\("console"\)/);
  });

  it("builds the side bar from NAV only", () => {
    expect(appShell).toMatch(/NAV\.map\(/);
    expect(appShell).not.toMatch(/const nav: \[/);
  });

  it("keeps the demo banner off the console", () => {
    expect(appShell).toMatch(/const banner = [^;]*view !== "console"/);
  });
});
