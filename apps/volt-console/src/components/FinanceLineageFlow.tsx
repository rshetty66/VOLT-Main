import { useMemo, useState } from "react";

/**
 * End-to-end lineage as a ribbon graph: source system → business event → FIM
 * line → ledger account → statement line, drawn from the flows currently in
 * view.
 *
 * Every band is a row of the lineage query. The five columns are the five keys
 * the ledger already groups by, so nothing here is a separate model: a band is
 * as thick as the journals on that leg. Each leg also carries the posting rule
 * it was produced from (Dr account → Cr account), which is what makes the FIM
 * line's accounting treatment visible rather than implied.
 */

export type LineageFlow = {
  src: string; arc: string; event: string; rule_dr: string; rule_cr: string;
  fpr: string; domain: string; line: string; line4: string; account: string;
  account_name: string; fs_line: string; segment: string; product: string;
  journals: number; dr: number;
};

type ColDef = {
  id: string;
  title: string;
  /** How many of this column's nodes to draw; the rest are counted, not drawn. */
  keep: number;
  label: (f: LineageFlow) => string;
  sub: (f: LineageFlow) => string;
};

const COLS: ColDef[] = [
  { id: "src", title: "Source system", keep: 6, label: (f) => f.src, sub: () => "feeds the event" },
  { id: "event", title: "Business event", keep: 16, label: (f) => f.event, sub: (f) => f.arc },
  { id: "fim", title: "FIM line", keep: 16, label: (f) => `${f.fpr} · ${f.line4 || f.line}`, sub: (f) => f.domain },
  { id: "account", title: "Ledger account", keep: 18, label: (f) => `${f.account} · ${f.account_name}`, sub: (f) => f.fs_line },
  { id: "fs", title: "Statement line", keep: 14, label: (f) => f.fs_line, sub: () => "what it reports to" },
];

/** No green anywhere: the palette is blue, coral, amber, violet, cyan, pink. */
const PALETTE = ["#7FA6FF", "#E0705A", "#E8C068", "#A78BFA", "#5FC3E4", "#E58FC0", "#9BB0D8", "#F0A07A"];

export const DOMAIN_COLOUR: Record<string, string> = {
  "Record to Report": "#7FA6FF",
  "Credit Loss & Provisioning": "#E0705A",
  "Product Control & Valuation": "#E8C068",
  "Treasury & Capital Accounting": "#A78BFA",
  "Consolidation & Group Reporting": "#5FC3E4",
  "Tax Accounting": "#E58FC0",
  "Fixed Assets & Capex": "#9BB0D8",
  "Procure to Pay": "#F0A07A",
};

const W = 1180;
const H = 760;
const COL_W = 190;
const GAP_X = 46;
const LEFT = 8;
const TOP = 46;
const BOTTOM = 20;
const NODE_GAP = 7;
const MIN_H = 22;
const GRAPH_H = H - TOP - BOTTOM;

type Node = {
  id: string; col: number; label: string; sub: string; value: number;
  colour: string; x: number; y: number; h: number;
};
type Link = { from: string; to: string; value: number; colour: string; y0: number; y1: number; width: number };

const colX = (i: number) => LEFT + i * (COL_W + GAP_X);
const fits = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, chars - 1)}…` : text);

function buildGraph(flows: LineageFlow[]) {
  const values = COLS.map(() => new Map<string, number>());
  const subs = COLS.map(() => new Map<string, string>());

  flows.forEach((f) => {
    COLS.forEach((col, ci) => {
      const key = col.label(f) || "unassigned";
      values[ci].set(key, (values[ci].get(key) ?? 0) + f.journals);
      if (!subs[ci].has(key)) subs[ci].set(key, col.sub(f) || "");
    });
  });

  const kept = values.map(() => new Set<string>());
  const nodes: Node[] = [];
  const byId = new Map<string, Node>();
  const hidden = COLS.map(() => 0);

  COLS.forEach((col, ci) => {
    const sorted = [...values[ci].entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, col.keep);
    hidden[ci] = sorted.length - top.length;
    const total = top.reduce((t, [, v]) => t + v, 0) || 1;
    const avail = GRAPH_H - NODE_GAP * (top.length - 1);
    const raw = top.map(([, v]) => Math.max(MIN_H, (v / total) * avail));
    const scale = Math.min(1, avail / (raw.reduce((t, h) => t + h, 0) || 1));

    let y = TOP;
    top.forEach(([key, value], index) => {
      const id = `${ci}:${key}`;
      const colour =
        ci === 2
          ? DOMAIN_COLOUR[subs[ci].get(key) ?? ""] ?? PALETTE[index % PALETTE.length]
          : PALETTE[(ci === 1 ? index + 1 : ci === 0 ? index : index + 2) % PALETTE.length];
      const h = raw[index] * scale;
      const node: Node = {
        id, col: ci, label: key, sub: subs[ci].get(key) ?? "", value,
        colour, x: colX(ci), y, h,
      };
      // Which nodes this column drew, and where, for the link pass below.
      kept[ci].add(id);
      nodes.push(node);
      byId.set(id, node);
      y += h + NODE_GAP;
    });
  });

  const linkMap = new Map<string, Link>();
  const links: Link[] = [];
  flows.forEach((f) => {
    const keys = COLS.map((col, ci) => `${ci}:${col.label(f) || "unassigned"}`);
    for (let i = 0; i < COLS.length - 1; i += 1) {
      if (!kept[i].has(keys[i]) || !kept[i + 1].has(keys[i + 1])) continue;
      const id = `${keys[i]}→${keys[i + 1]}`;
      const existing = linkMap.get(id);
      if (existing) existing.value += f.journals;
      else {
        const link: Link = {
          from: keys[i], to: keys[i + 1], value: f.journals,
          colour: byId.get(keys[i])?.colour ?? PALETTE[0], y0: 0, y1: 0, width: 1.5,
        };
        linkMap.set(id, link);
        links.push(link);
      }
    }
  });

  // Stack each node's links inside its own band, ordered by where they land, so
  // one path stays one continuous ribbon across all five columns.
  for (let ci = 0; ci < COLS.length - 1; ci += 1) {
    const transition = links.filter((l) => l.from.startsWith(`${ci}:`));
    const outs = new Map<string, Link[]>();
    const ins = new Map<string, Link[]>();
    transition.forEach((l) => {
      if (!outs.has(l.from)) outs.set(l.from, []);
      if (!ins.has(l.to)) ins.set(l.to, []);
      outs.get(l.from)!.push(l);
      ins.get(l.to)!.push(l);
    });
    outs.forEach((list, id) => {
      const node = byId.get(id)!;
      const total = list.reduce((t, l) => t + l.value, 0) || 1;
      list.sort((a, b) => (byId.get(a.to)?.y ?? 0) - (byId.get(b.to)?.y ?? 0));
      let cursor = node.y;
      list.forEach((l) => {
        const slice = (l.value / total) * node.h;
        l.y0 = cursor + slice / 2;
        cursor += slice;
      });
    });
    ins.forEach((list, id) => {
      const node = byId.get(id)!;
      const total = list.reduce((t, l) => t + l.value, 0) || 1;
      list.sort((a, b) => (byId.get(a.from)?.y ?? 0) - (byId.get(b.from)?.y ?? 0));
      let cursor = node.y;
      list.forEach((l) => {
        const slice = (l.value / total) * node.h;
        l.y1 = cursor + slice / 2;
        cursor += slice;
      });
    });
  }

  const heaviest = links.reduce((t, l) => Math.max(t, l.value), 0) || 1;
  links.forEach((l) => {
    l.width = 1.4 + (l.value / heaviest) * 30;
  });

  return { nodes, byId, links, hidden };
}

const bandPath = (l: Link, byId: Map<string, Node>) => {
  const a = byId.get(l.from);
  const b = byId.get(l.to);
  if (!a || !b) return "";
  const x0 = a.x + COL_W;
  const x1 = b.x;
  const dx = Math.max(26, (x1 - x0) * 0.45);
  return `M ${x0} ${l.y0.toFixed(1)} C ${(x0 + dx).toFixed(1)} ${l.y0.toFixed(1)}, ${(x1 - dx).toFixed(1)} ${l.y1.toFixed(1)}, ${x1} ${l.y1.toFixed(1)}`;
};

export function LineageView({ flows, viewTotals }: {
  flows: LineageFlow[];
  viewTotals: { flows: number; of_flows: number; journals: number };
}) {
  const { nodes, byId, links, hidden } = useMemo(() => buildGraph(flows), [flows]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const focus = hovered ?? pinned;
  const selected = pinned ? byId.get(pinned) ?? null : null;

  const lit = useMemo(() => {
    if (!focus) return null;
    const linkSet = new Set<Link>();
    const nodeSet = new Set<string>([focus]);
    links.forEach((l) => {
      if (l.from === focus || l.to === focus) {
        linkSet.add(l);
        nodeSet.add(l.from);
        nodeSet.add(l.to);
      }
    });
    return { linkSet, nodeSet };
  }, [focus, links]);

  const rules = useMemo(() => {
    const inView = selected
      ? flows.filter((f) => `${selected.col}:${COLS[selected.col].label(f) || "unassigned"}` === selected.id)
      : flows;
    const names = new Map<string, string>();
    flows.forEach((f) => names.set(f.account, f.account_name));
    const grouped = new Map<string, { dr: string; cr: string; journals: number }>();
    inView.forEach((f) => {
      const key = `${f.rule_dr}→${f.rule_cr}`;
      const row = grouped.get(key) ?? { dr: f.rule_dr, cr: f.rule_cr, journals: 0 };
      row.journals += f.journals;
      grouped.set(key, row);
    });
    return [...grouped.values()]
      .sort((a, b) => b.journals - a.journals)
      .slice(0, 6)
      .map((r) => ({ ...r, drName: names.get(r.dr) ?? "", crName: names.get(r.cr) ?? "" }));
  }, [flows, selected]);

  const domains = useMemo(() => {
    const m = new Map<string, number>();
    flows.forEach((f) => m.set(f.domain, (m.get(f.domain) ?? 0) + f.journals));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [flows]);

  if (!flows.length) {
    return <p className="muted">No flow matches this filter, so there is nothing to trace.</p>;
  }

  return (
    <div className="fin-lineage">
      <div className="fin-graph-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="fin-graph"
          role="img"
          aria-label={`Lineage of ${viewTotals.flows} flows from source system to statement line`}
        >
          <defs>
            <linearGradient id="fin-wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7FA6FF" stopOpacity="0.2" />
              <stop offset="52%" stopColor="#E8C068" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#E0705A" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width={W} height={H} fill="url(#fin-wash)" rx="12" opacity="0.5" />

          {COLS.map((col, ci) => {
            const count = nodes.filter((n) => n.col === ci).length;
            return (
              <g key={col.id}>
                <text x={colX(ci)} y={20} className="fin-col-title">{col.title.toUpperCase()}</text>
                <text x={colX(ci)} y={34} className="fin-col-note">
                  {count} drawn{hidden[ci] ? ` · ${hidden[ci]} more in view` : ""}
                </text>
              </g>
            );
          })}

          <g>
            {links.map((l) => {
              const on = !lit || lit.linkSet.has(l);
              return (
                <path
                  key={`${l.from}${l.to}`}
                  d={bandPath(l, byId)}
                  fill="none"
                  stroke={l.colour}
                  strokeWidth={l.width}
                  strokeLinecap="round"
                  opacity={on ? (lit ? 0.95 : 0.42) : 0.05}
                  style={{ transition: "opacity 120ms" }}
                >
                  <title>{`${byId.get(l.from)?.label ?? ""} → ${byId.get(l.to)?.label ?? ""} · ${l.value.toLocaleString()} journal legs`}</title>
                </path>
              );
            })}
          </g>

          <g>
            {nodes.map((n) => {
              const on = !lit || lit.nodeSet.has(n.id);
              const isSel = pinned === n.id;
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${COLS[n.col].title}: ${n.label}, ${n.value} journal legs`}
                  opacity={on ? 1 : 0.28}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHovered(n.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(n.id)}
                  onBlur={() => setHovered(null)}
                  onClick={() => setPinned(isSel ? null : n.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setPinned(isSel ? null : n.id);
                    }
                  }}
                >
                  <rect
                    x={n.x} y={n.y} width={COL_W} height={n.h} rx={5}
                    fill={n.colour} fillOpacity={isSel ? 0.42 : 0.2}
                    stroke={n.colour} strokeWidth={isSel ? 2 : 1}
                  />
                  <text x={n.x + 8} y={n.y + 14} className="fin-node-label">
                    {fits(n.label, 27)}
                  </text>
                  {n.h >= 38 && (
                    <text x={n.x + 8} y={n.y + n.h - 6} className="fin-node-value">
                      {n.value.toLocaleString()} legs · {fits(n.sub, 22)}
                    </text>
                  )}
                  <title>{`${n.label}${n.sub ? ` · ${n.sub}` : ""} · ${n.value.toLocaleString()} journal legs`}</title>
                </g>
              );
            })}
          </g>
        </svg>
        <p className="muted fin-caption">
          Band width is the journal legs on that path. {viewTotals.flows} of {viewTotals.of_flows} flows in view,{" "}
          {viewTotals.journals.toLocaleString()} legs totalled. Hover to isolate a path, click to keep it and read the
          rule on the right.
        </p>
      </div>

      <aside className="fin-rail">
        <div className="card fin-rail-card">
          <div className="fin-rail-title">Selection</div>
          {selected ? (
            <>
              <div className="fin-rail-head">{COLS[selected.col].title}</div>
              <strong>{selected.label}</strong>
              {selected.sub && <div className="muted">{selected.sub}</div>}
              <div className="fin-rail-stat">
                {selected.value.toLocaleString()} journal legs
                <span className="muted"> · {((selected.value / (viewTotals.journals || 1)) * 100).toFixed(1)}% of the view</span>
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Nothing pinned. Click a box in any column to keep its path and read the accounting treatment behind it.
            </p>
          )}
        </div>

        <div className="card fin-rail-card">
          <div className="fin-rail-title">The join · posting rule</div>
          <p className="muted fin-rail-note">
            {selected ? `Rules behind ${selected.label}:` : "The heaviest rules in view:"}
          </p>
          <table className="table fin-rail-table">
            <tbody>
              {rules.map((r) => (
                <tr key={`${r.dr}-${r.cr}`}>
                  <td>
                    <span className="fin-dr">Dr {r.dr}</span>
                    <span className="muted fin-rail-acc"> {fits(r.drName, 18)}</span>
                    <br />
                    <span className="fin-cr">Cr {r.cr}</span>
                    <span className="muted fin-rail-acc"> {fits(r.crName, 18)}</span>
                  </td>
                  <td style={{ textAlign: "right" }}>{r.journals.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card fin-rail-card">
          <div className="fin-rail-title">FIM domains in view</div>
          <ul className="fin-domain-list">
            {domains.map(([domain, journals]) => (
              <li key={domain}>
                <span className="fin-swatch" style={{ background: DOMAIN_COLOUR[domain] ?? "#9BB0D8" }} />
                <span className="fin-domain-name">{domain}</span>
                <span className="muted">{journals.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
