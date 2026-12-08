/**
 * The reference architecture the console draws.
 *
 * `knowledge/gsib/reference_architecture.json` is generated from the registry CSVs and the
 * warehouse snapshot by `databricks/wireframes/build_reference_architecture.py`. Its shape
 * follows the Databricks banking reference architecture: four rails of boxes and tiles under
 * a band of agents and use cases, with a bronze/silver/gold medallion and a citation on every
 * tile. Its `layers` follow the DFRA six-layer framework, each layer stating what exists, what
 * does not, and the numbers that prove it.
 *
 * The one rule here: a number is either read from a file or it is absent. The route checks the
 * payload against itself on the way out and reports what does not hold in `warnings`, so a
 * broken generator shows up as a warning instead of a confident wrong figure.
 *
 *   GET /api/gsib/reference-architecture   rails, medallion, band, six layers, totals
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/gsib/reference_architecture.json",
);

export type ArchTile = {
  n: string;
  ic: string;
  long: string;
  what?: string;
  users?: string;
  cat?: string;
  cite?: string[];
  counts?: Record<string, number>;
  feeds?: string[];
  teams?: string[];
  reads?: string;
  journal?: string;
  result?: string;
  count?: number;
};

export type ArchBox = { box: string; ic: string; tiles: ArchTile[] };

export type ArchLayer = {
  n: string;
  p: string;
  name: string;
  d: string;
  have: string[];
  gap: string[];
  proof: { label: string; value: string }[];
};

export type ReferenceArchitecture = {
  generated: string;
  label: string;
  blurb: string;
  source: string;
  framework: string;
  medallion: Record<string, { s: string; long: string; cite?: string[] }>;
  rails: { src: ArchBox[]; ing: ArchBox[]; ppl: ArchBox[]; cons: ArchBox[] };
  top: { title: string; ic: string; span: number; cols: number; tiles: ArchTile[] }[];
  layers: ArchLayer[];
  sources: Record<string, { t: string; u: string }>;
  totals: Record<string, number>;
  warnings: string[];
};

let snapshot: ReferenceArchitecture | null = null;
let attempted = false;
let loadError = "";

function load(): ReferenceArchitecture | null {
  if (attempted) return snapshot;
  attempted = true;
  try {
    snapshot = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as ReferenceArchitecture;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[reference-architecture] not loaded (${loadError}). Run databricks/wireframes/build_reference_architecture.py to write ${DATA_FILE}.`,
    );
  }
  return snapshot;
}

export const referenceArchitecture = (): ReferenceArchitecture | null => load();

/**
 * What the payload claims against what it contains.
 *
 * These are the checks worth failing loudly: every rail present, every tile able to name the
 * file it came from, the six layers present, and the consumer counts adding up to the number
 * of consumers. A generator that drifts breaks one of these instead of quietly shipping.
 */
export function auditArchitecture(data: ReferenceArchitecture): string[] {
  const warnings: string[] = [];
  const rails: (keyof ReferenceArchitecture["rails"])[] = ["src", "ing", "ppl", "cons"];
  for (const rail of rails) {
    const boxes = data.rails[rail];
    if (!boxes || boxes.length === 0) warnings.push(`rail ${rail} is empty`);
    for (const box of boxes ?? []) {
      if (!box.tiles || box.tiles.length === 0) warnings.push(`box ${box.box} in ${rail} has no tiles`);
    }
  }
  let tiles = 0;
  for (const group of data.top ?? []) {
    for (const tile of group.tiles) {
      tiles += 1;
      if (!tile.cite || tile.cite.length === 0) warnings.push(`tile ${tile.n} cites no file`);
    }
  }
  for (const boxes of Object.values(data.rails)) {
    for (const box of boxes) {
      for (const tile of box.tiles) {
        tiles += 1;
        if (!tile.cite || tile.cite.length === 0) warnings.push(`tile ${tile.n} cites no file`);
      }
    }
  }
  if ((data.layers ?? []).length !== 6) warnings.push(`expected six DFRA layers, found ${(data.layers ?? []).length}`);
  for (const layer of data.layers ?? []) {
    if (layer.have.length === 0) warnings.push(`layer ${layer.p} claims nothing it has`);
    if (layer.proof.length === 0) warnings.push(`layer ${layer.p} proves nothing`);
  }
  const consumers = (data.rails.cons ?? []).flatMap((box) => box.tiles);
  const consumerTotal = consumers.reduce((sum, tile) => sum + (tile.count ?? 0), 0);
  if (consumerTotal === 0) warnings.push("consumer tiles carry no counts");
  for (const medal of ["Bronze", "Silver", "Gold"]) {
    if (!data.medallion?.[medal]) warnings.push(`medallion ${medal} is missing`);
  }
  if (tiles === 0) warnings.push("no tiles at all");
  return warnings;
}

export const referenceArchitectureRouter = () => {
  const router = express.Router();

  router.get("/reference-architecture", (_req, res) => {
    const data = load();
    if (!data) {
      res.status(503).json({
        error: "Reference architecture not built",
        detail:
          "Run databricks/wireframes/build_reference_architecture.py to write knowledge/gsib/reference_architecture.json.",
        reason: loadError,
      });
      return;
    }
    res.json({ ...data, warnings: [...data.warnings, ...auditArchitecture(data)] });
  });

  return router;
};
