import { describe, expect, it } from "vitest";
import { extractJson } from "../shared/diagram";

describe("extractJson", () => {
  it("reads fenced JSON and refuses text with none", () => {
    const ok = { title: "T", nodes: [{ id: "a" }] };
    expect(extractJson("```json\n" + JSON.stringify(ok) + "\n```")).toEqual(ok);
    expect(() => extractJson("no json")).toThrow();
  });
});
