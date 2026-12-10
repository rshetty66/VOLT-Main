import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { lobGroups, productFlow, tiles as toTiles, topAccounts, type CoverageRow, type LedgerFlow, type ProductFlow, type Tile } from "../../shared/ledgerDesign";

/**
 * Banking > Ledger design (wireframe v13): every product in the Databricks product master as a small tile with its
 * own mini flow (events > posting rules > GL accounts > FIM lines), grouped by line of business, and the selected
 * product's flow from product to accounting line to FIM line. Fits the screen; nothing scrolls.
 */
interface Coverage {
  generated: string;
  rows: CoverageRow[];
  /** Products the caller's role may not read (server/access.ts). */
  withheld?: number;
  scoped_to?: { label: string };
  gates: { gate: string; status: string }[];
}
interface Lineage {
  flows: LedgerFlow[];
}

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#94a3b8", "#4ade80", "#7c90e8", "#fb923c"];
const GAP = "#fb923c";
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");

function Step({ v, l, c, dash }: { v: string | number; l: string; c: string; dash?: boolean }) {
  return (
    <span className={`ld-st${dash ? " d" : ""}`} style={cvar(c)}>
      <b>{v}</b>
      <small>{l}</small>
    </span>
  );
}

function TileCard({ t, color, max, on, pick }: { t: Tile; color: string; max: number; on: boolean; pick: () => void }) {
  return (
    <button className={`ld-tile${t.posting ? "" : " gap"}${on ? " on" : ""}`} style={cvar(t.posting ? color : GAP)} onClick={pick} aria-pressed={on} title={`${t.product} ${t.group}`}>
      <span className="ld-th">
        <span className="ld-id">{t.short}</span>
        <span className="ld-nm">{t.group}</span>
      </span>
      <span className="ld-fl">
        <Step v={t.events} l="events" c="#2dd4bf" />
        <i>›</i>
        {t.posting ? (
          <>
            <Step v={t.rules} l="rules" c="#f5c542" />
            <i>›</i>
            <Step v={t.accounts} l="GL" c="#fb923c" />
            <i>›</i>
            <Step v={t.fimLines} l="FIM" c="#4ade80" />
          </>
        ) : (
          <>
            <Step v="set" l="rules" c="#f5c542" />
            <i className="x">›</i>
            <Step v={t.instruments} l="instr." c={GAP} dash />
            <i className="x">›</i>
            <Step v="—" l="FIM" c="#5b637a" dash />
          </>
        )}
      </span>
      <span className="ld-ft">
        {t.posting ? (
          <>
            <span className="ld-bar">
              <u style={{ width: `${Math.max(3, Math.round((t.lines / max) * 100))}%` }} />
            </span>
            <em>{n0(t.lines)} lines</em>
          </>
        ) : (
          <em className="g">Gap · waiting for instruments</em>
        )}
      </span>
    </button>
  );
}

/** Product > accounting line > FIM line, band width = journal lines. */
export function MiniFlow({ flow, color }: { flow: ProductFlow; color: string }) {
  const X = [0, 130, 268];
  const W = [86, 100, 112];
  const k = 190 / Math.max(1, flow.total);
  const pos = flow.columns.map((col, c) => {
    let y = 0;
    return col.map((n) => {
      const h = Math.max(12, n.value * k);
      const o = { ...n, x: X[c], y, w: W[c], h, inO: 0, outO: 0 };
      y += h + (c === 0 ? 0 : 6);
      return o;
    });
  });
  const H = Math.max(...pos.map((col) => (col.length ? col[col.length - 1].y + col[col.length - 1].h : 0))) + 14;
  const colour = (c: number) => (c === 0 ? color : c === 1 ? "#a78bfa" : "#4ade80");
  return (
    <svg className="ld-mini" viewBox={`0 -12 ${X[2] + W[2] + 2} ${H}`} role="img" aria-label="Selected product flow">
      {["Product", "Accounting line", "FIM line"].map((t, i) => (
        <text key={t} x={X[i]} y={-4} className="ld-mh">
          {t.toUpperCase()}
        </text>
      ))}
      {flow.links.map((l, i) => {
        const a = pos[l.from[0]][l.from[1]];
        const b = pos[l.to[0]][l.to[1]];
        const t = Math.max(0.8, l.value * k);
        const y1 = a.y + a.outO + t / 2;
        const y2 = b.y + b.inO + t / 2;
        a.outO += t;
        b.inO += t;
        const x1 = a.x + a.w;
        const x2 = b.x;
        const m = (x1 + x2) / 2;
        return <path key={i} d={`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`} stroke={colour(l.to[0])} strokeWidth={t} fill="none" opacity={0.4} />;
      })}
      {pos.map((col, c) =>
        col.map((o) => (
          <g key={`${c}-${o.name}`}>
            <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={3} fill="#0b0d12" stroke={colour(c)} />
            <rect x={o.x} y={o.y} width={2.5} height={o.h} fill={colour(c)} />
            <text x={o.x + 5} y={o.y + 8.5} className="ld-mt">
              {o.name.length > 22 ? `${o.name.slice(0, 21)}…` : o.name}
            </text>
            {o.h >= 18 && (
              <text x={o.x + 5} y={o.y + 16} className="ld-mv">
                {n0(o.value)}
              </text>
            )}
          </g>
        )),
      )}
    </svg>
  );
}

export function LedgerDesign() {
  const [cov, setCov] = useState<Coverage | null>(null);
  const [flows, setFlows] = useState<LedgerFlow[]>([]);
  const [error, setError] = useState("");
  const [sel, setSel] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  useEffect(() => {
    Promise.all([getJSON<Coverage>("/api/finance/coverage"), getJSON<Lineage>("/api/finance/lineage?limit=1000")]).then(
      ([c, l]) => {
        setCov(c);
        setFlows(l.flows);
      },
      (e) => setError(errText(e)),
    );
  }, []);

  const all = useMemo(() => (cov ? toTiles(cov.rows, flows) : []), [cov, flows]);
  const groups = useMemo(() => lobGroups(all), [all]);
  const colorOf = useMemo(() => new Map(groups.map((g, i) => [g.lob, PAL[i % PAL.length]])), [groups]);
  const max = Math.max(1, ...all.map((t) => t.lines));
  const current = all.find((t) => t.product === sel) ?? all.find((t) => t.posting) ?? all[0];
  const posting = all.filter((t) => t.posting).length;
  const gates = cov?.gates ?? [];
  const passed = gates.filter((g) => g.status === "PASS").length;
  const flow = current ? productFlow(flows, current.product, current.group) : null;
  const accts = current ? topAccounts(flows, current.product) : [];

  return (
    <div className="bk ld">
      <div className="bk-head">
        <div className="bk-crumb">Industry solutions › Banking › Ledger design</div>
        <h1>{cov ? `${all.length} products: ${posting} post to the ledger, ${all.length - posting} are designed and waiting for instruments` : "Ledger design"}</h1>
        {cov?.withheld ? (
          <div className="bk-sub ld-scope">
            {cov.withheld} more products are outside the {cov.scoped_to?.label ?? "current"} role's lines of business. Sign in with a group role to see all of them.
          </div>
        ) : null}
      </div>
      {error ? (
        <div className="empty">Could not read the Databricks finance model: {error}</div>
      ) : !cov ? (
        <div className="empty">Reading the product master from Databricks…</div>
      ) : (
        <>
          <div className="ld-top">
            <div className="bk-kpis">
              {(
                [
                  [all.length, "Products", "#38bdf8"],
                  [posting, "Posting", "#4ade80"],
                  [all.length - posting, "Gap", GAP],
                  [new Set(flows.map((f) => f.fpr)).size, "Posting rules", "#f5c542"],
                  [new Set(flows.map((f) => f.account)).size, "GL accounts", "#fb923c"],
                  [`${passed}/${gates.length} PASS`, "Coverage gates", "#4ade80"],
                ] as [string | number, string, string][]
              ).map(([v, l, c]) => (
                <span key={l} style={cvar(c)}>
                  <b>{v}</b>
                  {l}
                </span>
              ))}
            </div>
            <div className="ld-flt" role="group" aria-label="Show">
              <button className={gapsOnly ? "" : "on"} onClick={() => setGapsOnly(false)}>
                All products
              </button>
              <button className={gapsOnly ? "on" : ""} onClick={() => setGapsOnly(true)}>
                Gaps only
              </button>
            </div>
          </div>
          <div className="ld-body">
            <div className="ld-board">
              {groups.map((g) => {
                const shown = gapsOnly ? g.tiles.filter((t) => !t.posting) : g.tiles;
                if (!shown.length) return null;
                const c = colorOf.get(g.lob) ?? PAL[0];
                return (
                  <div className="ld-grp" key={g.lob} style={cvar(c)}>
                    <div className="ld-gh">
                      <b>{g.lob}</b>
                      <span>
                        {g.posting}/{g.tiles.length} posting
                      </span>
                    </div>
                    <div className="ld-tiles">
                      {shown.map((t) => (
                        <TileCard key={t.product} t={t} color={c} max={max} on={t.product === current?.product} pick={() => setSel(t.product)} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {current && (
              <aside className="bk-sec ld-insp" aria-label="Selected product">
                <h2>
                  {current.product} · {current.group}
                </h2>
                <div className="ld-kp">
                  {(
                    [
                      ["Events", current.events],
                      ["Rules", current.posting ? current.rules : "set"],
                      ["GL accts", current.accounts],
                      ["FIM lines", current.fimLines],
                      ["Lines", n0(current.lines)],
                    ] as [string, string | number][]
                  ).map(([l, v]) => (
                    <span key={l}>
                      {l}
                      <b>{v}</b>
                    </span>
                  ))}
                </div>
                {current.posting && flow ? (
                  <>
                    <MiniFlow flow={flow} color={colorOf.get(current.lob) ?? PAL[0]} />
                    <div className="ld-units">
                      {accts.map((a) => (
                        <div className="ld-u" key={a.account}>
                          <b>{a.account}</b>
                          <em>{n0(a.lines)}</em>
                          <small>{a.name}</small>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="ld-gapc">
                    <b>Designed, not posting yet</b>
                    <br />
                    {current.events} events are declared and mapped to posting rules, but the product has {current.instruments} instruments in Databricks, so no
                    journal can exist. It flows through here on the next refresh once instruments are created.
                  </div>
                )}
              </aside>
            )}
          </div>
          <div className="ld-foot">
            Source: Databricks product master, coverage and lineage · as of {cov.generated} · each tile reads events › posting rules › GL accounts › FIM lines
          </div>
        </>
      )}
    </div>
  );
}
