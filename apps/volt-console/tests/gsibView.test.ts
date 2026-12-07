import { describe, expect, it } from "vitest";
import {
  filterByLob,
  freshnessLine,
  gaapSeverityOf,
  pipelineHealth,
  ribbonCells,
  stageLanes,
  systemTrace,
  type ExplorerPipeline,
  type ExplorerRoute,
  type ExplorerSummary,
} from "../src/gsibView";

const summary: ExplorerSummary = {
  counts: {
    products: 26,
    stages: 10,
    events: 394,
    archetypes: 75,
    diffs: 49,
    materialDiffs: 28,
    transients: 43,
    interProduct: 49,
    drivers: 84,
    fimNodes: 152,
    fimDomains: 18,
  },
  stages: [],
  products: [
    { prdId: "PRD-04", productGroup: "Credit Card", lineOfBusiness: "Retail", events: 36 },
    { prdId: "PRD-05", productGroup: "Residential Mortgage", lineOfBusiness: "Retail", events: 28 },
    { prdId: "PRD-21", productGroup: "FX", lineOfBusiness: "Capital Markets", events: 9 },
  ],
  warnings: [],
};

const route: ExplorerRoute = {
  prdId: "PRD-05",
  product: "Residential Mortgage",
  productGroup: "Residential Mortgage",
  lineOfBusiness: "Retail",
  totalEvents: 3,
  stations: [
    {
      stgId: "STG-03",
      stage: "Booking & Initial Recognition",
      events: [
        {
          evtId: "EVT-0104",
          transactionEvent: "Closing fees",
          accountingEvent: "Fee & commission revenue",
          arcId: "ARC-012",
          klass: "Fee",
          ifrsVsGaap: "No",
          differenceNote: "",
          primarySystem: "Temenos Transact",
        },
        {
          evtId: "EVT-0105",
          transactionEvent: "Funding at closing",
          accountingEvent: "Loan origination / initial recognition",
          arcId: "ARC-001",
          klass: "Origination",
          ifrsVsGaap: "Yes",
          gaapSeverity: "Material",
          differenceNote: "EIR vs effective interest",
          primarySystem: "Temenos Transact",
        },
      ],
    },
    {
      stgId: "STG-05",
      stage: "Servicing & Ongoing Activity",
      events: [
        {
          evtId: "EVT-0111",
          transactionEvent: "Interest accrual (EIR)",
          accountingEvent: "Interest income accrual (EIR)",
          arcId: "ARC-005",
          klass: "Accrual",
          ifrsVsGaap: "Yes",
          gaapSeverity: "Minor",
          differenceNote: "",
          primarySystem: "SAP FPSL",
        },
      ],
    },
  ],
};

describe("ribbonCells", () => {
  it("renders the wireframe's seven registry-driven cells", () => {
    const cells = ribbonCells(summary);
    expect(cells.map((c) => c.label)).toEqual([
      "Events",
      "Product Lines",
      "Accounting Archetypes",
      "Material GAAP Divergences",
      "TRN In-Flight Queues",
      "Cross-LOB Flows",
      "FP&A Drivers",
    ]);
    expect(cells.map((c) => c.value)).toEqual([394, 26, 75, "28 / 49", 43, 49, 84]);
  });

  it("marks only the divergence cell as accented", () => {
    const accented = ribbonCells(summary).filter((c) => c.accent);
    expect(accented).toHaveLength(1);
    expect(accented[0].label).toBe("Material GAAP Divergences");
  });
});

describe("stageLanes", () => {
  it("summarises what data fires at each stage", () => {
    const lanes = stageLanes(route);
    expect(lanes).toHaveLength(2);
    expect(lanes[0]).toEqual({
      stgId: "STG-03",
      stage: "Booking & Initial Recognition",
      events: 2,
      systems: ["Temenos Transact"],
      archetypes: 2,
      materialDiffs: 1,
    });
    expect(lanes[1]).toEqual({
      stgId: "STG-05",
      stage: "Servicing & Ongoing Activity",
      events: 1,
      systems: ["SAP FPSL"],
      archetypes: 1,
      materialDiffs: 0,
    });
  });

  it("drops blank systems of record from the lanes", () => {
    const withGap: ExplorerRoute = {
      ...route,
      stations: [
        {
          ...route.stations[0],
          events: [
            route.stations[0].events[0],
            { ...route.stations[0].events[1], primarySystem: "", gaapSeverity: "" },
          ],
        },
      ],
    };
    expect(stageLanes(withGap)[0].systems).toEqual(["Temenos Transact"]);
  });
});

describe("systemTrace", () => {
  it("lists the events a system of record fires, in route order", () => {
    expect(systemTrace(route, "Temenos Transact")).toEqual(["EVT-0104", "EVT-0105"]);
    expect(systemTrace(route, "SAP FPSL")).toEqual(["EVT-0111"]);
  });

  it("is case-insensitive and empty for unlisted systems", () => {
    expect(systemTrace(route, "sap fpsl")).toEqual(["EVT-0111"]);
    expect(systemTrace(route, "Murex MX.3")).toEqual([]);
  });
});

describe("gaapSeverityOf", () => {
  it("prefers the joined diffs severity over the raw Yes/No column", () => {
    const evt = { ...route.stations[0].events[1] };
    expect(gaapSeverityOf(evt)).toBe("Material");
    expect(gaapSeverityOf({ ...evt, gaapSeverity: undefined })).toBe("Yes");
    expect(gaapSeverityOf({ ...evt, gaapSeverity: "", ifrsVsGaap: "No" })).toBe("No");
  });
});

describe("filterByLob", () => {
  it("keeps only the lines of business of the active pill", () => {
    expect(filterByLob(summary.products, "Retail").map((p) => p.prdId)).toEqual(["PRD-04", "PRD-05"]);
    expect(filterByLob(summary.products, null)).toHaveLength(3);
  });

  it("lists the LOBs present in the product master", () => {
    expect(filterByLob(summary.products, "lobs")).toEqual(["Retail", "Capital Markets"]);
  });
});

describe("pipelineHealth", () => {
  const pipeline: ExplorerPipeline = {
    runId: "run-1",
    startedAt: "2026-12-04T21:58:00Z",
    finishedAt: "2026-12-04T22:00:00Z",
    catalog: "workspace",
    schema: "registry",
    events: 394,
    passed: 14,
    failed: [],
    checks: [],
    perStage: { "STG-03": 32, "STG-05": 161 },
  };

  it("marks stages the published run covered as ok", () => {
    expect(pipelineHealth(route, pipeline)).toEqual([
      { stgId: "STG-03", health: "ok" },
      { stgId: "STG-05", health: "ok" },
    ]);
  });

  it("marks stages missing from the published run as stale", () => {
    const short: ExplorerPipeline = { ...pipeline, perStage: { "STG-03": 32 } };
    expect(pipelineHealth(route, short)[1]).toEqual({ stgId: "STG-05", health: "stale" });
  });

  it("reports unknown without a published run", () => {
    expect(pipelineHealth(route, undefined)).toEqual([
      { stgId: "STG-03", health: "unknown" },
      { stgId: "STG-05", health: "unknown" },
    ]);
  });
});

describe("freshnessLine", () => {
  const pipeline: ExplorerPipeline = {
    runId: "354508789520620",
    startedAt: "2026-12-04T21:58:00Z",
    finishedAt: "2026-12-04T22:00:00Z",
    catalog: "workspace",
    schema: "registry",
    events: 394,
    passed: 14,
    failed: [],
    checks: [],
    perStage: {},
  };
  const now = "2026-12-04T22:05:00Z";

  it("names the publishing run, its checks and its age", () => {
    expect(freshnessLine(pipeline, now)).toBe("Published by run 354508789520620 - 14 checks passed - 5m ago");
  });

  it("says when the pipeline has not published yet", () => {
    expect(freshnessLine(undefined, now)).toBe("Pipeline has not published yet");
  });
});
