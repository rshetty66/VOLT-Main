/**
 * Subledger and close: the documents behind the process axis.
 *
 * The console's finance section is a read of the warehouse. Some of what a
 * controller needs next to it is not in that read: the fixed-asset register and the
 * allocation runs do not exist as tables yet, and the invoice, intercompany and
 * close documents are tables the snapshot section does not carry.
 *
 * `knowledge/finance/subledger.json` holds them, written by
 * `databricks/wireframes/build_subledger_snapshot.py` from a fixed seed. Every
 * response says so (`synthetic: true`, the seed, the note), and the screen labels it
 * "synthetic": a generated book is useful and a generated book passed off as a
 * warehouse read is not.
 *
 *   GET /api/finance/processes        the five processes, with a sample of documents
 *   GET /api/finance/processes/:key   one process in full
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/finance/subledger.json",
);

export type Invoice = {
  id: string;
  supplier: string;
  value: number;
  currency: string;
  po: string;
  grn: string;
  po_value: number;
  received_value: number;
  delta: number;
  tolerance: number;
  status: string;
  exception: string;
  age_days: number;
  loaded: string;
  posting: { dr: { account: string; name: string; amount: number }; cr: { account: string; name: string; amount: number }; fpr: string; balanced: boolean };
  controls: [string, string][];
};

export type Asset = {
  id: string;
  name: string;
  class: string;
  klass: string;
  cost: number;
  life_years: number;
  method: string;
  in_service: string;
  accumulated: number;
  nbv: number;
  asset_account: number;
  expense_account: number;
  accdep_account: number;
  depreciation_this_run: number;
  controls: [string, string][];
};

export type AllocationLine = {
  id: string;
  cycle: string;
  driver: string;
  from: string;
  to: string;
  amount: number;
  posted: boolean;
};

export type Intercompany = {
  id: string;
  from: string;
  to: string;
  amount: number;
  eliminated: number;
  difference: number;
  rate_version: string;
  controls: [string, string][];
};

export type SubledgerSnapshot = {
  generated: string;
  synthetic: boolean;
  seed: number;
  note: string;
  p2p: {
    invoices: number; posted: number; exceptions: number; value: number; posted_value: number; tolerance: number;
    aging: { bucket: string; invoices: number; value: number }[];
    documents: Invoice[];
  };
  assets: {
    assets: number; cost: number; accumulated: number; nbv: number; runs: number; classes: string[];
    documents: Asset[];
  };
  allocations: {
    drivers: string[]; cycles: string[]; lines: number; allocated: number; nets_to_zero: boolean;
    documents: AllocationLine[];
  };
  intercompany: { positions: number; eliminated: number; difference: number; runs: number; documents: Intercompany[] };
  close: { stages: { stage: string; tasks: number; complete: number }[]; tasks: number; complete: number; open: number };
};

export type ProcessKey = "p2p" | "assets" | "allocations" | "intercompany" | "close";

let snapshot: SubledgerSnapshot | null = null;
let attempted = false;
let loadError = "";

function load(): SubledgerSnapshot | null {
  if (attempted) return snapshot;
  attempted = true;
  try {
    snapshot = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as SubledgerSnapshot;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[subledger] not loaded (${loadError}). Run databricks/wireframes/build_subledger_snapshot.py to write ${DATA_FILE}.`,
    );
  }
  return snapshot;
}

export const subledgerSnapshot = (): SubledgerSnapshot | null => load();

/** One line per process, for the cards: what it holds and whether its controls pass. */
export function processSummaries(snapshot: SubledgerSnapshot) {
  const failed = (rows: { controls: [string, string][] }[]) =>
    rows.reduce((n, row) => n + row.controls.filter(([, status]) => status !== "PASS").length, 0);
  return [
    {
      key: "p2p" as ProcessKey,
      name: "Invoices & three-way match",
      tag: "P2P",
      tables: ["fact_supplier_invoice", "fact_purchase_order", "fact_goods_receipt", "fact_match_result"],
      headline: [
        { label: "invoices", value: snapshot.p2p.invoices },
        { label: "posted", value: snapshot.p2p.posted },
        { label: "exceptions", value: snapshot.p2p.exceptions },
      ],
      value: snapshot.p2p.value,
      proof: snapshot.p2p.posted > 0 ? "verified" : "gap",
      note: `${snapshot.p2p.exceptions} of ${snapshot.p2p.invoices} documents sit outside tolerance or have no receipt.`,
    },
    {
      key: "assets" as ProcessKey,
      name: "Capitalise, depreciate, dispose",
      tag: "Fixed assets",
      tables: ["dim_fixed_asset", "fact_depreciation_run"],
      headline: [
        { label: "assets", value: snapshot.assets.assets },
        { label: "runs", value: snapshot.assets.runs },
        { label: "classes", value: snapshot.assets.classes.length },
      ],
      value: snapshot.assets.cost,
      proof: failed(snapshot.assets.documents) === 0 ? "verified" : "gap",
      note: `Net book value ${snapshot.assets.nbv.toLocaleString()} on cost ${snapshot.assets.cost.toLocaleString()}.`,
    },
    {
      key: "allocations" as ProcessKey,
      name: "Drivers, cycles, postings",
      tag: "Allocations",
      tables: ["dim_allocation_driver", "dim_allocation_cycle", "fact_allocation_run", "fact_allocation_line"],
      headline: [
        { label: "drivers", value: snapshot.allocations.drivers.length },
        { label: "cycles", value: snapshot.allocations.cycles.length },
        { label: "lines", value: snapshot.allocations.lines },
      ],
      value: snapshot.allocations.allocated,
      proof: snapshot.allocations.nets_to_zero ? "verified" : "gap",
      note: snapshot.allocations.nets_to_zero
        ? "Every cycle nets to zero across its centres."
        : "A cycle does not net to zero.",
    },
    {
      key: "intercompany" as ProcessKey,
      name: "Eliminate and consolidate",
      tag: "Intercompany",
      tables: ["fact_intercompany_position", "fact_elimination_line", "fact_consolidation_run"],
      headline: [
        { label: "positions", value: snapshot.intercompany.positions },
        { label: "runs", value: snapshot.intercompany.runs },
        { label: "difference", value: snapshot.intercompany.difference },
      ],
      value: snapshot.intercompany.eliminated,
      proof: failed(snapshot.intercompany.documents) === 0 && snapshot.intercompany.difference === 0 ? "verified" : "gap",
      note: "Both legs eliminated; the pair must agree before it is removed.",
    },
    {
      key: "close" as ProcessKey,
      name: "BD0 to BD7",
      tag: "Close",
      tables: ["fact_close_run", "fact_close_task", "dim_close_stage"],
      headline: [
        { label: "tasks", value: snapshot.close.tasks },
        { label: "complete", value: snapshot.close.complete },
        { label: "open", value: snapshot.close.open },
      ],
      value: snapshot.close.tasks,
      proof: snapshot.close.open === 0 ? "verified" : "defined",
      note: `${snapshot.close.open} tasks still open across ${snapshot.close.stages.length} stages.`,
    },
  ];
}

/** The documents for one process, whichever shape they take. */
export function processDocuments(snapshot: SubledgerSnapshot, key: ProcessKey) {
  switch (key) {
    case "p2p":
      return snapshot.p2p.documents;
    case "assets":
      return snapshot.assets.documents;
    case "allocations":
      return snapshot.allocations.documents;
    case "intercompany":
      return snapshot.intercompany.documents;
    case "close":
      return snapshot.close.stages;
  }
}

export const subledgerRouter = () => {
  const router = express.Router();

  const requireSnapshot = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    const data = load();
    if (!data) {
      res.status(503).json({
        error: "Subledger snapshot not built",
        detail: "Run databricks/wireframes/build_subledger_snapshot.py to write server/knowledge/finance/subledger.json.",
        reason: loadError,
      });
      return;
    }
    next();
  };

  router.get("/processes", requireSnapshot, (_req, res) => {
    const data = subledgerSnapshot()!;
    res.json({
      generated: data.generated,
      synthetic: data.synthetic,
      seed: data.seed,
      note: data.note,
      processes: processSummaries(data).map((process) => ({
        ...process,
        documents: processDocuments(data, process.key).slice(0, 6),
      })),
      aging: data.p2p.aging,
      close: data.close,
    });
  });

  router.get("/processes/:key", requireSnapshot, (req, res) => {
    const data = subledgerSnapshot()!;
    const key = String(req.params.key).toLowerCase() as ProcessKey;
    const process = processSummaries(data).find((p) => p.key === key);
    if (!process) {
      return void res.status(404).json({ error: `no process ${req.params.key}`, known: ["p2p", "assets", "allocations", "intercompany", "close"] });
    }
    res.json({
      generated: data.generated,
      synthetic: data.synthetic,
      seed: data.seed,
      ...process,
      documents: processDocuments(data, key),
    });
  });

  return router;
};
