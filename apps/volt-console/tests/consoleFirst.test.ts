import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";

/**
 * The chat is the product. Everything that used to sit in front of it — a demo banner across the top, a setup
 * progress ring competing with the composer — now shows on the other views instead, where it does not interrupt
 * the first thing a person does. The mode is still stated twice on the console: the rail foot and the top-bar label.
 */
describe("the console comes first", () => {
  it("opens on the console", () => {
    expect(appShell).toMatch(/useState<View>\("console"\)/);
  });

  it("lists Console as the first rail entry", () => {
    const nav = appShell.match(/const nav: \[RailView, string, string, number \| string\]\[\] = \[([\s\S]*?)\n {2}\];/)?.[1] ?? "";
    expect(nav.trim().startsWith('["console"')).toBe(true);
  });

  it("keeps the demo banner off the console", () => {
    expect(appShell).toMatch(/const banner = [^;]*view !== "console"/);
  });

  it("keeps the setup ring off the console", () => {
    expect(appShell).toMatch(/progress\.done < progress\.total && view !== "console"/);
  });

  it("still states the mode on the console, so nothing is hidden", () => {
    expect(appShell).toMatch(/rail-mode/);
    expect(appShell).toMatch(/offline simulator|Live mode|demo/i);
  });
});
