import { useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";

/**
 * The finance process axis: invoices, fixed assets, allocations, intercompany and
 * close, next to the product axis.
 *
 * The book behind these cards is generated from a fixed seed by
 * `databricks/wireframes/build_subledger_snapshot.py`, because the register and the
 * allocation runs do not exist as warehouse tables yet. The screen says so on the
 * strip and on every card: a generated book is useful, a generated book passed off
 * as a warehouse read is not.
 */

interface Headline {
  label: string;
  value: number;
}

interface Document {
  id?: string;
  // p2p
  supplier?: string;
  value?: number;
  currency?: string;
  po?: string;
  grn?: string;
  status?: string;
  exception?: string;
  age_days?: number;
  posting?: { dr: { account: string; name: string; amount: number }; cr: { account: string; name: string; amount: number }; fpr: string; balanced: boolean };
  // assets
  name?: string;
  class?: string;
  in_service?: string;
  cost?: number;
  life_years?: number;
  accumulated?: number;
  nbv?: number;
  depreciation_this_run?: number;
  // allocations
  cycle?: string;
  driver?: string;
  from?: string;
  to?: string;
  amount?: number;
  // intercompany
  eliminated?: number;
  difference?: number;
  rate_version?: string;
  // close stages
  stage?: string;
  tasks?: number;
  complete?: number;
  controls?: [string, string][];
}

interface Process {
  key: string;
  name: string;
  tag: string;
  tables: string[];
  headline: Headline[];
  value: number;
  proof: "verified" | "defined" | "gap";
  note: string;
  documents: Document[];
}

interface Payload {
  generated: string;
  synthetic: boolean;
  seed: number;
  note: string;
  processes: Process[];
  aging: Array<{ bucket: string; invoices: number; value: number }>;
}

const money = (v: number | undefined) => (v === undefined ? "—" : "$" + Math.round(v).toLocaleString());
const label = (p: Process["proof"]) => (p === "verified" ? "Verified" : p === "defined" ? "Defined" : "Gap");

export function SubledgerPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [key, setKey] = useState("p2p");
  const [docId, setDocId] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/finance/processes")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`finance processes: HTTP ${r.status}`))))
      .then((body: Payload) => setData(body))
      .catch((e) => setError(errText(e)));
  }, []);

  const process = useMemo(() => data?.processes.find((p) => p.key === key), [data, key]);
  const chosen = useMemo(() => {
    if (!process) return undefined;
    return process.documents.find((d) => (d.id ?? d.stage) === docId) ?? process.documents[0];
  }, [process, docId]);

  if (error) return <p className="pv-error">{error}</p>;
  if (!data) return <p className="pv-skeleton">Reading the subledger book…</p>;

  return (
    <div className="sl">
      <p className="sl-strip">
        <span className="sl-synth">Synthetic book</span>
        seed {data.seed} · built {data.generated} · {data.note}
      </p>

      <div className="sl-cards">
        {data.processes.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`sl-card${p.key === key ? " on" : ""}`}
            onClick={() => {
              setKey(p.key);
              setDocId(null);
            }}
          >
            <span className="sl-card-top">
              <span className="sl-tag">{p.tag}</span>
              <span className={`pv-proof ${p.proof}`}>{label(p.proof)}</span>
            </span>
            <span className="sl-card-name">{p.name}</span>
            <span className="sl-nums">
              {p.headline.map((h) => (
                <span key={h.label}>
                  <b>{h.value.toLocaleString()}</b>
                  {h.label}
                </span>
              ))}
            </span>
            <span className="sl-tables">{p.tables.join(" · ")}</span>
            <span className="sl-note">{p.note}</span>
          </button>
        ))}
      </div>

      {process && (
        <div className="sl-body">
          <div className="sl-table-wrap">
            <table className="sl-table">
              <thead>
                <tr>
                  <th scope="col">Document</th>
                  <th scope="col">Detail</th>
                  <th scope="col" className="r">
                    Value
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {process.documents.map((d) => {
                  const id = d.id ?? d.stage ?? "";
                  const detail =
                    key === "p2p"
                      ? `${d.supplier ?? ""} · ${d.po ?? ""}${d.grn ? ` · ${d.grn}` : ""}`
                      : key === "assets"
                        ? `${d.class ?? ""} · ${d.life_years ?? "—"} yr · ${d.in_service ?? ""}`
                        : key === "allocations"
                          ? `${d.cycle ?? ""} · ${d.driver ?? ""} · ${d.from ?? ""} → ${d.to ?? ""}`
                          : key === "intercompany"
                            ? `${d.from ?? ""} → ${d.to ?? ""} · ${d.rate_version ?? ""}`
                            : `tasks ${d.tasks ?? 0} · complete ${d.complete ?? 0}`;
                  const value =
                    key === "p2p" ? d.value : key === "assets" ? d.cost : key === "allocations" ? d.amount : key === "intercompany" ? d.amount : undefined;
                  const status =
                    key === "p2p"
                      ? (d.status ?? "")
                      : key === "assets"
                        ? `NBV ${money(d.nbv)}`
                        : key === "allocations"
                          ? "posted"
                          : key === "intercompany"
                            ? `eliminated ${money(d.eliminated)}`
                            : `${d.complete ?? 0}/${d.tasks ?? 0}`;
                  return (
                    <tr
                      key={id}
                      className={id === (chosen?.id ?? chosen?.stage) ? "on" : ""}
                      onClick={() => setDocId(id)}
                      tabIndex={0}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          setDocId(id);
                        }
                      }}
                    >
                      <td className="mono">{id}</td>
                      <td className="muted">{detail}</td>
                      <td className="r">{money(value)}</td>
                      <td>{status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {chosen && (
            <aside className="sl-detail">
              <h3>{chosen.id ?? chosen.stage}</h3>
              {chosen.posting && (
                <div className="pv-legs">
                  <div className="pv-leg dr">
                    <span className="pv-leg-side">Dr</span>
                    <span className="pv-leg-account">
                      {chosen.posting.dr.account} · {money(chosen.posting.dr.amount)}
                    </span>
                    <span className="pv-leg-name">{chosen.posting.dr.name}</span>
                  </div>
                  <div className="pv-leg cr">
                    <span className="pv-leg-side">Cr</span>
                    <span className="pv-leg-account">
                      {chosen.posting.cr.account} · {money(chosen.posting.cr.amount)}
                    </span>
                    <span className="pv-leg-name">{chosen.posting.cr.name}</span>
                  </div>
                </div>
              )}
              {chosen.controls && (
                <ul className="pv-gates">
                  {chosen.controls.map(([gate, status]) => (
                    <li key={gate} className={status === "PASS" ? "" : "fail"}>
                      <span>{gate}</span>
                      <span>{status}</span>
                    </li>
                  ))}
                </ul>
              )}
              {key === "assets" && chosen.cost !== undefined && (
                <dl className="pv-facts">
                  <div>
                    <dt>Cost</dt>
                    <dd>{money(chosen.cost)}</dd>
                  </div>
                  <div>
                    <dt>Accumulated</dt>
                    <dd>{money(chosen.accumulated)}</dd>
                  </div>
                  <div>
                    <dt>This run</dt>
                    <dd>{money(chosen.depreciation_this_run)}</dd>
                  </div>
                  <div>
                    <dt>Life</dt>
                    <dd>{chosen.life_years} years</dd>
                  </div>
                </dl>
              )}
              {key === "p2p" && chosen.exception && (
                <p className="pv-diff-note">Outside tolerance: {chosen.exception}. Nothing posted for this document.</p>
              )}
            </aside>
          )}
        </div>
      )}

      {data.aging.length > 0 && (
        <p className="sl-aging">
          AP aging:{" "}
          {data.aging.map((b) => (
            <span key={b.bucket}>
              <b>{b.bucket}</b> {b.invoices} · {money(b.value)}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
