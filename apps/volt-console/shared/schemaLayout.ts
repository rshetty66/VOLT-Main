/**
 * Lays the Unity Catalog schema map out flat in 2D: one band per schema, left to right in the order the catalog
 * returns them, tables stacked inside a band and wrapped into a second column when a band would run past `maxH`,
 * so the whole map fits one screen.
 */
export interface LayoutTable {
  schema: string;
  table: string;
  columns: { name: string; type: string }[];
  total_columns: number;
}
export interface Placed extends LayoutTable {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  band: number;
}
export interface Band {
  schema: string;
  x: number;
  w: number;
}

export const CARD_W = 128;
const HEAD = 13;
const ROW = 8.5;
const PAD = 4;
const GAP_Y = 8;
const GAP_X = 10;
const BAND_GAP = 34;
const TOP = 16;

export const cardHeight = (t: LayoutTable) => HEAD + t.columns.length * ROW + (t.total_columns > t.columns.length ? ROW : 0) + PAD;

export function layoutSchema(tables: LayoutTable[], maxH = 560): { placed: Placed[]; bands: Band[]; width: number; height: number } {
  const schemas: string[] = [];
  for (const t of tables) if (!schemas.includes(t.schema)) schemas.push(t.schema);
  const placed: Placed[] = [];
  const bands: Band[] = [];
  let x = 0;
  let height = 0;
  schemas.forEach((schema, band) => {
    const ts = tables.filter((t) => t.schema === schema);
    let col = 0;
    let y = TOP;
    for (const t of ts) {
      const h = cardHeight(t);
      if (y + h > maxH && y > TOP) {
        col += 1;
        y = TOP;
      }
      placed.push({ ...t, key: `${t.schema}.${t.table}`, x: x + 6 + col * (CARD_W + GAP_X), y, w: CARD_W, h, band });
      y += h + GAP_Y;
      height = Math.max(height, y);
    }
    const w = 12 + (col + 1) * CARD_W + col * GAP_X;
    bands.push({ schema, x, w });
    x += w + BAND_GAP;
  });
  return { placed, bands, width: Math.max(0, x - BAND_GAP), height: height + 4 };
}
