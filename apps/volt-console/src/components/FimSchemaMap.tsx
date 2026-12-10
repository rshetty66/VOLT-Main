import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { CARD_W, layoutSchema, type Placed } from "../../shared/schemaLayout";

/**
 * FIM & lineage > Schema map (wireframe v10, 2D only): every table in the finance model's Unity Catalog schemas, its
 * first columns, and the joins table lineage records between them. Click a table to light its joins and read it in
 * the inspector. Read live from /api/finance/schema; nothing on this screen is a fixed list.
 */
interface SchemaMapData {
  catalog: string;
  schemas: string[];
  tables: { schema: string; table: string; columns: { name: string; type: string }[]; total_columns: number }[];
  joins: { from: string; to: string; on: string[] }[];
}

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];

export function FimSchemaMap() {
  const [data, setData] = useState<SchemaMapData | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState("");
  useEffect(() => {
    getJSON<SchemaMapData>("/api/finance/schema").then(setData, (e) => setError(errText(e)));
  }, []);
  // Wrap tall schemas until the map is about as wide as the panel, so it fills the screen without scrolling.
  const lay = useMemo(() => {
    if (!data) return null;
    let best = layoutSchema(data.tables);
    for (let h = 600; h >= 120; h -= 20) {
      const l = layoutSchema(data.tables, h);
      if (Math.abs(l.width / l.height - 1.7) < Math.abs(best.width / best.height - 1.7)) best = l;
    }
    return best;
  }, [data]);
  if (error) return <div className="empty">The schema map reads Unity Catalog live and could not: {error}</div>;
  if (!data || !lay) return <div className="empty">Reading tables and joins from Unity Catalog…</div>;

  const at = new Map(lay.placed.map((p) => [p.key, p]));
  const color = (band: number) => PAL[band % PAL.length];
  const current = at.get(sel) ?? null;
  const touches = (j: { from: string; to: string }) => !current || j.from === current.key || j.to === current.key;
  const lit = new Set(current ? data.joins.filter(touches).flatMap((j) => [j.from, j.to]) : []);
  const mine = current ? data.joins.filter(touches) : [];

  return (
    <div className="sm">
      <div className="bk-kpis">
        {(
          [
            [data.schemas.length, "Schemas", "#38bdf8"],
            [data.tables.length, "Tables", "#a78bfa"],
            [data.tables.reduce((s, t) => s + t.total_columns, 0), "Columns", "#2dd4bf"],
            [data.joins.length, "Joins (table lineage)", "#f5c542"],
          ] as [number, string, string][]
        ).map(([v, l, c]) => (
          <span key={l} style={{ ["--c" as string]: c }}>
            <b>{v.toLocaleString("en-US")}</b>
            {l}
          </span>
        ))}
      </div>
      <div className="sm-body">
        <div className="bk-sec sm-graph">
          <h2>Tables, columns and joins in {data.catalog} · click a table</h2>
          <svg viewBox={`-2 0 ${lay.width + 4} ${lay.height}`} preserveAspectRatio="xMidYMin meet" role="img" aria-label="Schema map">
            {lay.bands.map((b, i) => (
              <g key={b.schema}>
                <rect x={b.x} y={0} width={b.w} height={lay.height} rx={6} fill={color(i)} fillOpacity={0.04} stroke={color(i)} strokeOpacity={0.35} />
                <text x={b.x + 6} y={10} className="sm-band" fill={color(i)}>
                  {b.schema}
                </text>
              </g>
            ))}
            {data.joins.map((j) => {
              const a = at.get(j.from);
              const b = at.get(j.to);
              if (!a || !b) return null;
              const right = b.x >= a.x;
              const x1 = right ? a.x + a.w : a.x;
              const x2 = right ? b.x : b.x + b.w;
              const y1 = a.y + 7;
              const y2 = b.y + 7;
              const m = (x1 + x2) / 2;
              const on = current ? touches(j) : false;
              return (
                <g key={`${j.from}>${j.to}`} className={on ? "sm-j on" : current ? "sm-j off" : "sm-j"}>
                  <path d={`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`} />
                  {on && j.on[0] && (
                    <text x={m} y={(y1 + y2) / 2 - 2} textAnchor="middle" className="sm-jl">
                      JOIN {j.on[0]}
                    </text>
                  )}
                </g>
              );
            })}
            {lay.placed.map((t: Placed) => {
              const c = color(t.band);
              const on = t.key === sel;
              return (
                <g key={t.key} className={`sm-t${on ? " on" : ""}${current && !on && !lit.has(t.key) ? " dim" : ""}`} onClick={() => setSel(on ? "" : t.key)} role="button" aria-label={t.key}>
                  <rect x={t.x} y={t.y} width={CARD_W} height={t.h} rx={3} fill="#0b0d12" stroke={on ? "#f5c542" : c} />
                  <rect x={t.x} y={t.y} width={CARD_W} height={12} rx={3} fill={c} fillOpacity={0.18} />
                  <text x={t.x + 4} y={t.y + 8.5} className="sm-tn">
                    {t.table.length > 26 ? `${t.table.slice(0, 25)}…` : t.table}
                  </text>
                  {t.columns.map((col, i) => (
                    <text key={col.name} x={t.x + 5} y={t.y + 20 + i * 8.5} className={`sm-c${/_id$/.test(col.name) ? " k" : ""}`}>
                      {col.name.length > 24 ? `${col.name.slice(0, 23)}…` : col.name}
                    </text>
                  ))}
                  {t.total_columns > t.columns.length && (
                    <text x={t.x + 5} y={t.y + 20 + t.columns.length * 8.5} className="sm-more">
                      +{t.total_columns - t.columns.length} columns
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
        <aside className="bk-sec sm-insp" aria-label="Table">
          {current ? (
            <>
              <h2>{current.key}</h2>
              <div className="sm-sub">{current.total_columns} columns · {mine.length} joins</div>
              <h3>Columns</h3>
              {current.columns.map((c) => (
                <div className="sm-row" key={c.name}>
                  <b>{c.name}</b>
                  <span>{c.type}</span>
                </div>
              ))}
              <h3>Joins</h3>
              {mine.length ? (
                mine.map((j) => (
                  <div className="sm-row" key={`${j.from}>${j.to}`}>
                    <b>{j.from === current.key ? `→ ${j.to}` : `← ${j.from}`}</b>
                    <span>{j.on.join(", ") || "lineage edge"}</span>
                  </div>
                ))
              ) : (
                <div className="sm-sub">No lineage edge recorded for this table.</div>
              )}
            </>
          ) : (
            <>
              <h2>How to read it</h2>
              <div className="sm-sub">
                Each band is a Unity Catalog schema; each card a table with its first columns (key columns in gold). Lines are the joins table
                lineage records, so a line means a job wrote one table from the other. Click a table to see its columns and joins.
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
