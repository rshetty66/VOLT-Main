import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import {
  KNOWN_SECTIONS,
  auditPolicy,
  experienceRouter,
  landingFor,
  partnerMeasures,
  resetExperience,
  type LandingPolicy,
} from "../server/experience";
import { accessConfig } from "../server/access";
import { financeSnapshot } from "../server/finance";
import { productBooks } from "../server/productBooks";

const POLICY = path.join(__dirname, "..", "server", "knowledge", "experience", "landing.json");
const read = (): LandingPolicy => JSON.parse(fs.readFileSync(POLICY, "utf8")) as LandingPolicy;

const withServer = async (mount: (app: express.Express) => void, run: (base: string) => Promise<void>) => {
  const app = express();
  mount(app);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

beforeEach(() => {
  resetExperience();
});

describe("the landing policy", () => {
  it("passes its own audit against the roles and the sections that exist", () => {
    expect(auditPolicy(read())).toEqual([]);
  });

  it("gives every person role an order that covers every section, ordered or hidden", () => {
    const policy = read();
    for (const role of Object.keys(accessConfig().roles)) {
      const entry = policy.roles[role];
      expect(entry, `${role} has no policy`).toBeDefined();
      const covered = [...entry.order, ...entry.hidden].sort();
      expect(covered).toEqual([...KNOWN_SECTIONS].sort());
      expect(new Set(entry.order).size).toBe(entry.order.length);
    }
  });

  it("gives each role a different anchor, and a reason for it", () => {
    const policy = read();
    const anchors = Object.values(policy.roles).map((entry) => entry.lands_on);
    expect(new Set(anchors).size).toBeGreaterThan(2);
    for (const entry of Object.values(policy.roles)) {
      expect(entry.why.length).toBeGreaterThan(40);
      expect(entry.order).toContain(entry.lands_on);
    }
  });

  it("refuses a policy that hides a section it also orders", () => {
    const policy = read();
    policy.roles.analyst.hidden = ["pv-book"];
    const problems = auditPolicy(policy);
    expect(problems.some((problem) => problem.includes("both orders and hides"))).toBe(true);
  });

  it("refuses a policy that names a section the screen does not have", () => {
    const policy = read();
    policy.roles.cfo.order = [...policy.roles.cfo.order, "pv-imaginary"];
    expect(auditPolicy(policy).some((problem) => problem.includes("pv-imaginary"))).toBe(true);
  });

  it("refuses a policy that leaves a section out entirely", () => {
    const policy = read();
    policy.roles.auditor.order = policy.roles.auditor.order.filter((id) => id !== "pv-orchestration");
    expect(auditPolicy(policy).some((problem) => problem.includes("neither ordered nor hidden"))).toBe(true);
  });

  it("refuses a policy that lands a role on a section outside its own order", () => {
    const policy = read();
    policy.roles.auditor.lands_on = "pv-book";
    policy.roles.auditor.order = policy.roles.auditor.order.filter((id) => id !== "pv-book");
    expect(auditPolicy(policy).some((problem) => problem.includes("not in its own order"))).toBe(true);
  });

  it("refuses a policy that skips a role access control knows", () => {
    const policy = read();
    delete policy.roles.cfo;
    expect(auditPolicy(policy).some((problem) => problem.includes("cfo has no landing policy"))).toBe(true);
  });

  it("refuses a policy that describes a role access control does not have", () => {
    const policy = read();
    policy.roles["head-of-everything"] = { lands_on: "pv-book", order: [...KNOWN_SECTIONS], hidden: [], why: "invented" };
    expect(auditPolicy(policy).some((problem) => problem.includes("access control does not have"))).toBe(true);
  });
});

describe("what a role lands on", () => {
  it("gives the group controller the book first", () => {
    const landing = landingFor("group.controller");
    expect(landing.role).toBe("group-controller");
    expect(landing.lands_on).toBe("pv-book");
    expect(landing.order[0].id).toBe("pv-book");
    expect(landing.has_screen).toBe(true);
    expect(landing.fallback).toBe(false);
  });

  it("gives an unrecognised caller the narrowest role's landing, and says so", () => {
    const landing = landingFor("someone-from-the-street");
    expect(landing.role).toBe("analyst");
    expect(landing.unrecognised).toBe(true);
    expect(landing.lands_on).toBe("pv-activity");
  });

  it("hides from the analyst only what the policy hides, and nothing else", () => {
    const landing = landingFor("someone-from-the-street");
    expect(landing.hidden).toEqual(["pv-sample"]);
    expect(landing.order.map((section) => section.id)).not.toContain("pv-sample");
    for (const section of landing.order) expect(section.hidden).toBe(false);
  });

  it("says an agent has no screen rather than giving it somebody else's", () => {
    const landing = landingFor("agent:recon");
    expect(landing.role).toBe("agent");
    expect(landing.has_screen).toBe(false);
    expect(landing.lands_on).toBeNull();
    expect(landing.order).toEqual([]);
    expect(landing.why).toContain("no screen");
    expect(landing.partner_strip.shown).toBe(false);
  });

  it("carries a label and a purpose for every section it orders", () => {
    for (const actor of ["group.controller", "someone-from-the-street"]) {
      for (const section of landingFor(actor).order) {
        expect(section.label.length).toBeGreaterThan(0);
        expect(section.title.length).toBeGreaterThan(0);
        expect(section.is.length).toBeGreaterThan(20);
      }
    }
  });

  it("shows the partner strip to every role the policy lists, and not to audit", () => {
    expect(landingFor("group.controller").partner_strip.shown).toBe(true);
    expect(landingFor("cfo.demo").partner_strip.shown).toBe(true);
    expect(landingFor("auditor.demo").partner_strip.shown).toBe(false);
    expect(landingFor("group.controller").partner_strip.measures.length).toBeGreaterThanOrEqual(5);
  });
});

describe("the partner measures", () => {
  it("counts every product in the snapshot when the scope may read them all", () => {
    const view = partnerMeasures("group.controller");
    const coverage = financeSnapshot()!;
    expect(view.rows).toHaveLength(coverage.coverage.rows.length);
    expect(view.counts.withheld).toBe(0);
    expect(view.rows.length + view.counts.withheld).toBe(coverage.coverage.products_total);
  });

  it("withholds the products a narrow scope may not read, and says how many", () => {
    const view = partnerMeasures("someone-from-the-street");
    expect(view.scoped_to).toEqual(["Retail"]);
    expect(view.counts.withheld).toBeGreaterThan(0);
    expect(view.rows.every((row) => row.lob === "Retail")).toBe(true);
    expect(view.note).toContain("outside your scope");
  });

  it("shows no product to an agent, because an agent holds no line of business", () => {
    const view = partnerMeasures("agent:recon");
    expect(view.rows).toEqual([]);
    expect(view.counts.withheld).toBeGreaterThan(0);
  });

  it("takes its counts from the coverage rows rather than inventing them", () => {
    const view = partnerMeasures("group.controller");
    const coverage = financeSnapshot()!;
    const expected = coverage.coverage.rows.reduce((sum, row) => sum + row.journals, 0);
    expect(view.totals.journals).toBe(expected);
  });

  it("gives value only where a book exists, and null rather than zero where it does not", () => {
    const view = partnerMeasures("group.controller");
    const books = productBooks()!;
    const withBook = view.rows.filter((row) => row.product in books.books);
    expect(withBook.length).toBe(view.counts.with_value);
    for (const row of withBook) {
      expect(row.posting_value).not.toBeNull();
      expect(row.posting_value_basis).toContain("debit legs");
    }
    const withoutBook = view.rows.filter((row) => !(row.product in books.books));
    for (const row of withoutBook) {
      expect(row.posting_value).toBeNull();
      expect(row.posting_value_basis).toContain("no book");
    }
  });

  it("checks every sample book it totalled, and finds it balanced", () => {
    const view = partnerMeasures("group.controller");
    const checked = view.rows.filter((row) => row.balanced !== null);
    expect(checked.length).toBeGreaterThan(0);
    for (const row of checked) expect(row.balanced).toBe(true);
  });

  it("names the files its figures came from", () => {
    const view = partnerMeasures("group.controller");
    expect(view.sources).toHaveLength(2);
    expect(view.sources[0]).toContain("finance.json");
    expect(view.sources[1]).toContain("product_books.json");
  });

  it("sorts by journals, largest first", () => {
    const view = partnerMeasures("group.controller");
    for (let index = 1; index < view.rows.length; index += 1) {
      expect(view.rows[index - 1].journals).toBeGreaterThanOrEqual(view.rows[index].journals);
    }
  });
});

describe("the endpoints", () => {
  it("serves the landing for a named actor", async () => {
    await withServer((app) => app.use("/api/experience", experienceRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/experience/landing?actor=cfo.demo`)).json()) as {
        role: string;
        lands_on: string;
        audit: { ok: boolean };
      };
      expect(body.role).toBe("cfo");
      expect(body.lands_on).toBe("pv-reference");
      expect(body.audit.ok).toBe(true);
    });
  });

  it("serves the measures with their counts and their scope", async () => {
    await withServer((app) => app.use("/api/experience", experienceRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/experience/partner?actor=group.controller`)).json()) as {
        rows: unknown[];
        counts: { products: number };
        note: string;
      };
      expect(body.rows.length).toBe(body.counts.products);
      expect(body.note.length).toBeGreaterThan(40);
    });
  });
});
