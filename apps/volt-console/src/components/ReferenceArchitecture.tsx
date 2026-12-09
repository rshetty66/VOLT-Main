import { useEffect, useState } from "react";
import { errText } from "../netGuard";

/**
 * The reference architecture: what the bank has, drawn the way the reference pages draw it.
 *
 * Four rails under a band of agents and use cases, a bronze/silver/gold medallion down the
 * middle, and a citation on every tile. Clicking a tile opens its evidence: what it is, who
 * uses it, what it reads, and the registry file it was built from. Below the rails sit the
 * DFRA six layers, each stating what exists, what does not, and the numbers that prove it.
 *
 * Nothing on this screen is typed in: every figure comes from the registry CSVs or the
 * warehouse snapshot through /api/gsib/reference-architecture, which audits itself on the way
 * out and reports what does not hold.
 */

interface Tile {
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
}

interface Box {
  box: string;
  ic: string;
  tiles: Tile[];
}

interface Layer {
  n: string;
  p: string;
  name: string;
  d: string;
  have: string[];
  gap: string[];
  proof: { label: string; value: string }[];
}

interface Payload {
  generated: string;
  label: string;
  blurb: string;
  source: string;
  framework: string;
  medallion: Record<string, { s: string; long: string }>;
  rails: { src: Box[]; ing: Box[]; ppl: Box[]; cons: Box[] };
  top: { title: string; ic: string; span: number; cols: number; tiles: Tile[] }[];
  layers: Layer[];
  totals: Record<string, number>;
  warnings: string[];
}

const RAILS: { key: keyof Payload["rails"]; name: string; note: string }[] = [
  { key: "src", name: "Source systems", note: "where the record is born" },
  { key: "ing", name: "Landing & contracts", note: "what arrives, and the contract it arrives through" },
  { key: "ppl", name: "Accounting engine", note: "rule, ledger and control" },
  { key: "cons", name: "Consumption", note: "who reads the posted journal" },
];

/** A tile is identified by its rail and name, so the detail panel survives a re-render. */
function tileKey(rail: string, box: string, name: string) {
  return `${rail}|${box}|${name}`;
}

function Badge({ ic }: { ic: string }) {
  return (
    <span className="ra-ic" aria-hidden="true">
      {ic.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function ReferenceArchitecture() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<{ rail: string; box: string; tile: Tile } | null>(null);

  useEffect(() => {
    void fetch("/api/gsib/reference-architecture")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`reference architecture: HTTP ${r.status}`))))
      .then((body: Payload) => setData(body))
      .catch((e) => setError(errText(e)));
  }, []);

  if (error) return <p className="pv-error">{error}</p>;
  if (!data) return <p className="pv-skeleton">Reading the reference architecture…</p>;

  const pick = (rail: string, box: string, tile: Tile) => {
    setSelected((current) =>
      current && tileKey(current.rail, current.box, current.tile.n) === tileKey(rail, box, tile.n) ? null : { rail, box, tile },
    );
  };

  const isOn = (rail: string, box: string, tile: Tile) =>
    selected !== null && tileKey(selected.rail, selected.box, selected.tile.n) === tileKey(rail, box, tile.n);

  return (
    <div className="ra">
      <div className="ra-head">
        <div>
          <h3>
            {data.label} <span className="ra-framework">{data.framework}</span>
          </h3>
          <p>{data.blurb}</p>
        </div>
        <dl className="ra-totals">
          <div>
            <dt>Products</dt>
            <dd>{data.totals.products}</dd>
          </div>
          <div>
            <dt>Events</dt>
            <dd>{data.totals.events}</dd>
          </div>
          <div>
            <dt>Journal lines</dt>
            <dd>{data.totals.journals ? data.totals.journals.toLocaleString() : "—"}</dd>
          </div>
          <div>
            <dt>Rules</dt>
            <dd>{data.totals.rules}</dd>
          </div>
          <div>
            <dt>Gates</dt>
            <dd>{data.totals.gates}</dd>
          </div>
        </dl>
      </div>

      {data.warnings.length > 0 && (
        <ul className="ra-warn" role="status">
          {data.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="ra-band">
        {data.top.map((group) => (
          <div className="ra-group" key={group.title} style={{ flex: group.span }}>
            <span className="ra-group-name">
              {group.title} <i>{group.tiles.length}</i>
            </span>
            <div className="ra-tiles" style={{ gridTemplateColumns: `repeat(${group.cols}, minmax(0, 1fr))` }}>
              {group.tiles.map((tile) => (
                <button
                  type="button"
                  className={`ra-tile${isOn("top", group.title, tile) ? " on" : ""}`}
                  key={tile.n}
                  onClick={() => pick("top", group.title, tile)}
                  title={tile.long}
                >
                  <Badge ic={tile.ic} />
                  <span className="ra-tile-name">{tile.n}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="ra-detail" role="region" aria-label="Selected element">
          <div className="ra-detail-head">
            <Badge ic={selected.tile.ic} />
            <h4>{selected.tile.n}</h4>
            {selected.tile.cat && <span className="ra-cat">{selected.tile.cat}</span>}
            <button type="button" className="ra-close" onClick={() => setSelected(null)} aria-label="Close">
              Close
            </button>
          </div>
          <p className="ra-detail-long">{selected.tile.long}</p>
          <dl className="ra-facts">
            {selected.tile.what && (
              <>
                <dt>What it does</dt>
                <dd>{selected.tile.what}</dd>
              </>
            )}
            {selected.tile.users && (
              <>
                <dt>Who works in it</dt>
                <dd>{selected.tile.users}</dd>
              </>
            )}
            {selected.tile.counts && (
              <>
                <dt>Products it serves</dt>
                <dd>
                  {Object.entries(selected.tile.counts)
                    .sort((a, b) => b[1] - a[1])
                    .map(([role, count]) => `${count} ${role.toLowerCase()}`)
                    .join(" · ")}
                </dd>
              </>
            )}
            {selected.tile.journal && (
              <>
                <dt>Journal</dt>
                <dd className="mono">{selected.tile.journal}</dd>
              </>
            )}
            {selected.tile.result && (
              <>
                <dt>Resulting balance</dt>
                <dd>{selected.tile.result}</dd>
              </>
            )}
            {selected.tile.feeds && (
              <>
                <dt>Reads</dt>
                <dd>{selected.tile.feeds.join(" · ")}</dd>
              </>
            )}
            {selected.tile.teams && (
              <>
                <dt>Teams</dt>
                <dd>{selected.tile.teams.join(" · ")}</dd>
              </>
            )}
            {selected.tile.reads && (
              <>
                <dt>Served by</dt>
                <dd className="mono">{selected.tile.reads}</dd>
              </>
            )}
          </dl>
          <div className="ra-cites">
            <span>Source</span>
            {(selected.tile.cite ?? []).map((file) => (
              <code key={file}>{file}</code>
            ))}
          </div>
        </div>
      )}

      <div className="ra-medallion">
        {Object.entries(data.medallion).map(([medal, entry]) => (
          <div className={`ra-medal ${medal.toLowerCase()}`} key={medal}>
            <span className="ra-medal-name">{medal}</span>
            <span className="ra-medal-short">{entry.s}</span>
            <p>{entry.long}</p>
          </div>
        ))}
      </div>

      <div className="ra-rails">
        {RAILS.map((rail) => (
          <div className="ra-rail" key={rail.key}>
            <div className="ra-rail-label">
              <span className="ra-rail-name">{rail.name}</span>
              <span className="ra-rail-note">{rail.note}</span>
            </div>
            <div className="ra-boxes">
              {data.rails[rail.key].map((box) => (
                <div className="ra-box" key={box.box}>
                  <span className="ra-box-name">{box.box}</span>
                  {box.tiles.map((tile) => (
                    <button
                      type="button"
                      className={`ra-tile wide${isOn(rail.key, box.box, tile) ? " on" : ""}`}
                      key={tile.n}
                      onClick={() => pick(rail.key, box.box, tile)}
                      title={tile.long}
                    >
                      <Badge ic={tile.ic} />
                      <span className="ra-tile-name">{tile.n}</span>
                      {typeof tile.count === "number" && <span className="ra-tile-count">{tile.count}</span>}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <h3 className="ra-layers-head">The six layers, and what this build actually has</h3>
      <div className="ra-layers">
        {data.layers.map((layer) => (
          <div className="ra-layer" key={layer.n}>
            <div className="ra-layer-top">
              <span className="ra-layer-n">{layer.n}</span>
              <span className="ra-layer-p">{layer.p}</span>
            </div>
            <h4>{layer.name}</h4>
            <p>{layer.d}</p>
            <ul className="ra-have">
              {layer.have.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {layer.gap.length > 0 && (
              <ul className="ra-gap">
                {layer.gap.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            <div className="ra-proof">
              {layer.proof.map((row) => (
                <span key={row.label}>
                  {row.label}
                  <b>{row.value}</b>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
