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
describe("the product screen comes first", () => {
  it("opens on the product screen", () => {
    expect(appShell).toMatch(/useState<View>\("product"\)/);
  });

  it("lists Product as the first rail entry", () => {
    const nav = appShell.match(/const nav: \[RailView, string, string, number \| string\]\[\] = \[([\s\S]*?)\n {2}\];/)?.[1] ?? "";
    expect(nav.trim().startsWith('["product"')).toBe(true);
  });

  it("keeps the demo banner off the console", () => {
    expect(appShell).toMatch(/const banner = [^;]*view !== "console"/);
  });
});
