import { describe, expect, it } from "vitest";
import { actorFor } from "../server/access.js";
import { readOnly, sqlString } from "../server/warehouse.js";

describe("actorFor", () => {
  it("keeps the signed-in session when the body claims someone else", () => {
    expect(actorFor({ actor: "analyst.demo", actorSource: "session" }, "cfo.demo")).toBe("analyst.demo");
  });
  it("uses the claim when there is no session (shared-token mode)", () => {
    expect(actorFor({ actor: "controller.demo", actorSource: "claimed" }, "cfo.demo")).toBe("cfo.demo");
    expect(actorFor({ actor: "controller.demo", actorSource: "claimed" })).toBe("controller.demo");
    expect(actorFor({ actor: "", actorSource: "none" })).toBe("");
  });
});

describe("sqlString", () => {
  it("escapes quotes and backslashes for Databricks SQL", () => {
    expect(sqlString("O'Brien")).toBe("'O\\'Brien'");
    expect(sqlString("a\\b")).toBe("'a\\\\b'");
  });
  it("keeps a backslash-quote payload inside the literal", () => {
    const statement = `SELECT * FROM t WHERE x = ${sqlString("x\\' OR 1=1 --")}`;
    expect(statement).toBe("SELECT * FROM t WHERE x = 'x\\\\\\' OR 1=1 --'");
    // The guard's own literal stripper sees one string, so nothing after it reads as code.
    expect(readOnly(`SELECT 1 WHERE x = ${sqlString("'; DROP TABLE t; ")}`)).toEqual({ ok: true });
  });
});
