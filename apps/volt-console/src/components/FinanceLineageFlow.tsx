import { useMemo, useState } from "react";

/**
 * End-to-end lineage: source system → business event → FIM line → ledger account → statement line.
 *
 * One row is one accounting path. The five columns are the five keys the ledger already groups by, so this is not a
 * second model of the book: it is the same rows, arranged so the chain can be followed with the eye.
 *
 * Volume is carried twice — by the ribbon between columns, and by the thin bar inside each box — because sizing the
 * boxes by volume produced a picture where one heavy source was a tower and everything else was a sliver. Uniform
 * rows keep every label readable; the ribbons still say where the weight sits.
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
  caption: string;
  /** How many of this column's nodes to draw; the rest are counted, not drawn. */
  keep: number;
  /** The identifier shown in mono above the name: a code, an account number, an event type. */
  code: (f: LineageFlow) => string;
  name: (f: LineageFlow) => string;
};

const COLS: ColDef[] = [
  { id:"src", title:"Source system", caption:"where it starts", keep:6,
    code:() => "SYSTEM", name:(f) => f.src },
  { id:"event", title:"Business event", caption:"what happened", keep:10,
    code:(f) => f.arc, name:(f) => f.event },
  { id:"fim", title:"FIM line", caption:"the accounting rule", keep:10,
    code:(f) => f.fpr, name:(f) => f.line4 || f.line },
  { id:"account", title:"Ledger account", caption:"where it posts", keep:12,
    code:(f) => f.account, name:(f) => f.account_name },
  { id:"fs", title:"Statement line", caption:"what it reports as", keep:10,
    code:() => "REPORT", name:(f) => f.fs_line },
];

/** No green. Blue, coral, amber, violet, cyan, pink — one hue per column, so the eye learns the ladder. */
const COLOUR = ["#5FC3E4", "#E8C068", "#7FA6FF", "#A78BFA", "#E0705A"];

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
const NODE_W = 196;
const GAP_X = (W - COLS.length * NODE_W) / (COLS.length - 1);
const TOP = 58;
const ROW_H = 44;
const ROW_GAP = 8;

type Node = {
  id: string; col: number; code: string; name: string;
  value: number; share: number; x: number; y: number;
};
type Link = { from: string; to: string; value: number; y0: number; y1: number; width: number; col: number };

function build(flows: LineageFlow[]) {
  const totals = COLS.map(() => new Map<string, number>());
  const names = COLS.map(() => new Map<string, string>());
  const codes = COLS.map(() => new Map<string, string>());

  flows.forEach((f) => {
    COLS.forEach((col, ci) => {
      const name = col.name(f) || "unassigned";
      totals[ci].set(name, (totals[ci].get(name) ?? 0) + f.journals);
      if (!names[ci].has(name)) {
        names[ci].set(name, name);
        codes[ci].set(name, col.code(f) || "");
      }
    });
  });

  // Which rows each column shows: its heaviest, so the picture is the book's weight rather than its long tail.
  const order: string[][] = totals.map((column, ci) => {
    const sorted = [...column.entries()].sort((a, b) => b[1] - a[1]);
    return sorted.slice(0, COLS[ci].keep).map(([name]) => name);
  });
  const hidden = totals.map((column, ci) => column.size - order[ci].length);
  const shown = order.map((list, ci) => new Set(list.map((name) => `${ci}:${name}`)));

  // Rails before rows: a link exists between two names whether or not they are drawn yet.
  const pairs = COLS.slice(0, -1).map(() => new Map<string, number>());
  flows.forEach((f) => {
    COLS.forEach((col, ci) => {
      if (ci === COLS.length - 1) return;
      const a = `${ci}:${col.name(f) || "unassigned"}`;
      const b = `${ci + 1}:${COLS[ci + 1].name(f) || "unassigned"}`;
      if (!shown[ci].has(a) || !shown[ci + 1].has(b)) return;
      const key = `${a}→${b}`;
      pairs[ci].set(key, (pairs[ci].get(key) ?? 0) + f.journals);
    });
  });

  /* Order each column by what it connects to, not by size: two passes of a barycentre sort is enough to stop the
     ribbons crossing each other into spaghetti, and the volume is on the label so nothing is lost by reordering. */
  const neighbours = (ci: number, name: string, side: "left" | "right") => {
    const from = side === "left" ? ci - 1 : ci + 1;
    if (from < 0 || from >= COLS.length) return [];
    const out: { key: string; value: number }[] = [];
    pairs[Math.min(ci, from)].forEach((value, key) => {
      const [a, b] = key.split("→");
      const mine = ci < from ? a : b;
      const other = ci < from ? b : a;
      if (mine === `${ci}:${name}`) out.push({ key: other.split(":")[1], value });
    });
    return out;
  };
  const barycentre = (ci: number, side: "left" | "right") => {
    const rank = new Map(order[side === "left" ? ci - 1 : ci + 1].map((n, i) => [n, i]));
    order[ci].sort((a, b) => {
      const mean = (name: string) => {
        const ns = neighbours(ci, name, side);
        const weight = ns.reduce((t, n) => t + n.value, 0);
        if (!weight) return Number.MAX_SAFE_INTEGER;
        return ns.reduce((t, n) => t + (rank.get(n.key) ?? 0) * n.value, 0) / weight;
      };
      return mean(a) - mean(b);
    });
  };
  for (let pass = 0; pass < 3; pass += 1) {
    for (let ci = 1; ci < COLS.length; ci += 1) barycentre(ci, "left");
    for (let ci = COLS.length - 2; ci >= 0; ci -= 1) barycentre(ci, "right");
  }

  const nodes: Node[] = [];
  const byId = new Map<string, Node>();
  order.forEach((list, ci) => {
    const columnTotal = [...totals[ci].values()].reduce((t, v) => t + v, 0) || 1;
    list.forEach((name, row) => {
      const value = totals[ci].get(name) ?? 0;
      const node: Node = {
        id: `${ci}:${name}`, col: ci,
        code: codes[ci].get(name) ?? "",
        name, value, share: value / columnTotal,
        x: ci * (NODE_W + GAP_X),
        y: TOP + row * (ROW_H + ROW_GAP),
      };
      nodes.push(node);
      byId.set(node.id, node);
    });
  });

  const links: Link[] = [];
  pairs.forEach((map, ci) => {
    map.forEach((value, key) => {
      const [from, to] = key.split("→");
      links.push({ from, to, value, y0: 0, y1: 0, width: 1, col: ci });
    });
  });

  // Layer each node's links inside its own row band, ordered by where they land, so one path stays one ribbon.
  for (let ci = 0; ci < COLS.length - 1; ci += 1) {
    const transition = links.filter((l) => l.col === ci);
    const outs = new Map<string, Link[]>();
    const ins = new Map<string, Link[]>();
    transition.forEach((l) => {
      if (!outs.has(l.from)) outs.set(l.from, []);
      if (!ins.has(l.to)) ins.set(l.to, []);
      outs.get(l.from)!.push(l);
      ins.get(l.to)!.push(l);
    });
    const slot = (list: Link[], node: Node, side: "y0" | "y1", neighbour: (l: Link) => string) => {
      const total = list.reduce((t, l) => t + l.value, 0) || 1;
      list.sort((a, b) => (byId.get(neighbour(a))?.y ?? 0) - (byId.get(neighbour(b))?.y ?? 0));
      const room = Math.max(6, ROW_H - 12);
      let cursor = node.y + 6;
      list.forEach((l) => {
        const slice = (l.value / total) * room;
        l[side] = cursor + slice / 2;
        cursor += slice;
      });
    };
    outs.forEach((list, id) => slot(list, byId.get(id)!, "y0", (l) => l.to));
    ins.forEach((list, id) => slot(list, byId.get(id)!, "y1", (l) => l.from));
  }

  const heaviest = links.reduce((t, l) => Math.max(t, l.value), 0) || 1;
  links.forEach((l) => {
    l.width = 1 + (l.value / heaviest) * 11;
  });

  const rows = Math.max(...order.map((list) => list.length), 1);
  return { nodes, byId, links, hidden, height: TOP + rows * (ROW_H + ROW_GAP) + 8 };
}

const band = (l: Link, byId: Map<string, Node>) => {
  const a = byId.get(l.from);
  const b = byId.get(l.to);
  if (!a || !b) return "";
  const x0 = a.x + NODE_W;
  const x1 = b.x;
  const dx = Math.max(22, (x1 - x0) * 0.42);
  return `M ${x0} ${l.y0.toFixed(1)} C ${(x0 + dx).toFixed(1)} ${l.y0.toFixed(1)}, ${(x1 - dx).toFixed(1)} ${l.y1.toFixed(1)}, ${x1} ${l.y1.toFixed(1)}`;
};

const clip = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, chars - 1)}…` : text);

export function LineageView({ flows, viewTotals }: {
  flows: LineageFlow[];
  viewTotals: { flows: number; of_flows: number; journals: number };
}) {
  const graph = useMemo(() => build(flows), [flows]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const focus = hovered ?? pinned;
  const selected = pinned ? graph.byId.get(pinned) ?? null : null;

  const lit = useMemo(() => {
    if (!focus) return null;
    const linkSet = new Set<Link>();
    const nodeSet = new Set<string>([focus]);
    graph.links.forEach((l) => {
      if (l.from === focus || l.to === focus) {
        linkSet.add(l);
        nodeSet.add(l.from);
        nodeSet.add(l.to);
      }
    });
    return { linkSet, nodeSet };
  }, [focus, graph.links]);

  /** The selected node's neighbours, so the rail says "how this relates" in words. */
  const around = useMemo(() => {
    if (!selected) return null;
    const columnFlow = flows.filter((f) => `${selected.col}:${COLS[selected.col].name(f) || "unassigned"}` === selected.id);
    const up = COLS[selected.col - 1];
    const down = COLS[selected.col + 1];
    const rank = (key: (f: LineageFlow) => string) => {
      const m = new Map<string, number>();
      columnFlow.forEach((f) => m.set(key(f), (m.get(key(f)) ?? 0) + f.journals));
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    };
    return {
      from: up ? rank((f) => up.name(f) || "unassigned") : [],
      to: down ? rank((f) => down.name(f) || "unassigned") : [],
      fromTitle: up?.title ?? "",
      toTitle: down?.title ?? "",
    };
  }, [flows, selected]);

  const rules = useMemo(() => {
    const inView = selected
      ? flows.filter((f) => `${selected.col}:${COLS[selected.col].name(f) || "unassigned"}` === selected.id)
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
    return [...grouped.values()].sort((a, b) => b.journals - a.journals).slice(0, 5).map((r) => ({
      ...r, drName: names.get(r.dr) ?? "", crName: names.get(r.cr) ?? "",
    }));
  }, [flows, selected]);

  const domains = useMemo(() => {
    const m = new Map<string, number>();
    flows.forEach((f) => m.set(f.domain, (m.get(f.domain) ?? 0) + f.journals));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [flows]);

  if (!flows.length) {
    return <p className="muted">No flow matches this filter, so there is nothing to trace.</p>;
  }

  const H = graph.height;

  return (
    <div className="fin-lineage">
      <div className="fin-graph-wrap">
        <div className="fin-legend">
          <span className="fin-legend-line">
            <b>How to read it:</b> one row is one accounting path. A ribbon&rsquo;s thickness is the journal legs on that
            path, and the bar inside each box is that box&rsquo;s share of its column. The lifecycle answers <i>when</i> an
            event happens; this answers <i>what it posts to</i>.
          </span>
          {COLS.map((c, i) => (
            <span className="fin-legend-key" key={c.id}>
              <i style={{ background: COLOUR[i] }} />
              {c.title}
            </span>
          ))}
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="fin-graph" role="img"
          aria-label={`Lineage of ${viewTotals.flows} flows from source system to statement line`}>
          {COLS.map((col, ci) => (
            <g key={col.id}>
              <text x={ci * (NODE_W + GAP_X)} y={16} className="fin-col-title">{col.title.toUpperCase()}</text>
              <text x={ci * (NODE_W + GAP_X)} y={30} className="fin-col-note">
                {col.caption}
                {graph.hidden[ci] ? ` · top ${col.keep} of ${col.keep + graph.hidden[ci]}` : ""}
              </text>
            </g>
          ))}

          <g>
            {graph.links.map((l) => {
              const on = !lit || lit.linkSet.has(l);
              return (
                <path key={`${l.from}${l.to}`} d={band(l, graph.byId)} fill="none"
                  stroke={COLOUR[Number(l.from.split(":")[0])]} strokeWidth={l.width} strokeLinecap="round"
                  opacity={on ? (lit ? 0.9 : 0.3) : 0.05} style={{ transition: "opacity 120ms" }}>
                  <title>{`${graph.byId.get(l.from)?.name ?? ""} → ${graph.byId.get(l.to)?.name ?? ""} · ${l.value.toLocaleString()} journal legs`}</title>
                </path>
              );
            })}
          </g>

          <g>
            {graph.nodes.map((n) => {
              const on = !lit || lit.nodeSet.has(n.id);
              const isSel = pinned === n.id;
              const hue = COLOUR[n.col];
              return (
                <g key={n.id} role="button" tabIndex={0} opacity={on ? 1 : 0.4}
                  aria-label={`${COLS[n.col].title}: ${n.name}, ${n.value.toLocaleString()} journal legs`}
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
                  }}>
                  <rect x={n.x} y={n.y} width={NODE_W} height={ROW_H} rx={6}
                    fill={hue} fillOpacity={isSel ? 0.26 : 0.1}
                    stroke={isSel ? hue : "var(--line)"} strokeWidth={isSel ? 0 : 1} />
                  <rect x={n.x} y={n.y} width={3} height={ROW_H} rx={1.5} fill={hue} fillOpacity={0.9} />
                  <text x={n.x + 11} y={n.y + 15} className="fin-node-code">{clip(n.code, 26)}</text>
                  <text x={n.x + 11} y={n.y + 31} className="fin-node-label">{clip(n.name, 30)}</text>
                  <text x={n.x + NODE_W - 9} y={n.y + 15} className="fin-node-value" textAnchor="end">
                    {n.value.toLocaleString()}
                  </text>
                  <rect x={n.x + 11} y={n.y + ROW_H - 6} width={Math.max(2, (NODE_W - 20) * n.share)}
                    height={2} rx={1} fill={hue} fillOpacity={0.75} />
                  <title>{`${n.name}${n.code && n.code !== "SYSTEM" && n.code !== "REPORT" ? ` (${n.code})` : ""} · ${n.value.toLocaleString()} journal legs · ${(n.share * 100).toFixed(1)}% of ${COLS[n.col].title.toLowerCase()}`}</title>
                </g>
              );
            })}
          </g>
        </svg>

        <p className="fin-caption">
          {viewTotals.flows.toLocaleString()} of {viewTotals.of_flows.toLocaleString()} flows in view,{" "}
          {viewTotals.journals.toLocaleString()} legs totalled. Hover to follow one path; click to keep it. Columns show
          their heaviest rows — narrow the product or segment filter to bring the long tail into view.
        </p>
      </div>

      <div className="fin-rail">
        <section className="fin-card">
          <div className="fin-rail-title">Selection</div>
          {selected ? (
            <>
              <div className="fin-rail-head">{COLS[selected.col].title}</div>
              <div className="fin-rail-name">{selected.name}</div>
              {selected.code && selected.code !== "SYSTEM" && selected.code !== "REPORT" && (
                <div className="fin-rail-code">{selected.code}</div>
              )}
              <div className="fin-rail-stat">
                <b>{selected.value.toLocaleString()}</b> journal legs
                <span className="muted"> · {(selected.share * 100).toFixed(1)}% of its column</span>
              </div>
              {around && (around.from.length > 0 || around.to.length > 0) && (
                <div className="fin-relate">
                  {around.from.length > 0 && (
                    <p><span className="fin-relate-label">comes from</span> {around.from.map(([name, v]) => `${clip(name, 30)} (${v.toLocaleString()})`).join(" · ")}</p>
                  )}
                  {around.to.length > 0 && (
                    <p><span className="fin-relate-label">leads to</span> {around.to.map(([name, v]) => `${clip(name, 30)} (${v.toLocaleString()})`).join(" · ")}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Nothing pinned. Click any box to keep its path; the boxes it feeds and the boxes that feed it stay lit while
              the rest step back.
            </p>
          )}
        </section>

        <section className="fin-card">
          <div className="fin-rail-title">The join · posting rule</div>
          <p className="fin-rail-note muted">
            {selected ? `Rules behind ${clip(selected.name, 34)}:` : "The heaviest rules in view:"}
          </p>
          <table className="fin-rule-table">
            <tbody>
              {rules.map((r) => (
                <tr key={`${r.dr}-${r.cr}`}>
                  <td>
                    <span className="fin-dr">Dr {r.dr}</span>
                    <span className="fin-acc">{r.drName}</span>
                    <br />
                    <span className="fin-cr">Cr {r.cr}</span>
                    <span className="fin-acc">{r.crName}</span>
                  </td>
                  <td className="fin-legs">{r.journals.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="fin-card">
          <div className="fin-rail-title">FIM domains · the filtered book</div>
          <ul className="fin-domain-list">
            {domains.map(([domain, journals]) => (
              <li key={domain}>
                <span className="fin-swatch" style={{ background: DOMAIN_COLOUR[domain] ?? "#9BB0D8" }} />
                <span className="fin-domain-name">{domain}</span>
                <span className="muted">{journals.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
