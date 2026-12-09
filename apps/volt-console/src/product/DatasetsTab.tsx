/**
 * Datasets: what this screen is actually reading.
 *
 * Two states, and the screen never blurs them. Without DATABRICKS_HOST, DATABRICKS_TOKEN and a
 * warehouse id, every figure in the console comes from the committed snapshot, and this tab says
 * which files that snapshot is and where to set the three variables. With them, the same tab browses
 * the warehouse itself — catalogs, schemas, tables — and previews rows through the read-only seam
 * (SELECT, WITH, SHOW, DESCRIBE only), with the statement, the duration and the row count shown
 * beside the rows so a reader can see it came from Databricks rather than from a fixture.
 */
import { useCallback, useEffect, useState } from "react";
import { Chart, barOption, useOption, type Palette } from "./chart";
import { cellsOf, columnValues, qualified } from "../datasetRows";
import { Card, EmptyLane, Note, TenRows } from "./ui";
import { num, type ProductView } from "./types";

interface WarehouseStatus {
  mode: "live" | "snapshot";
  configured: boolean;
  host: string | null;
  warehouse_id_set: boolean;
  warehouse_id_from: string | null;
  token_set: boolean;
  allowed_statements: string[];
  reason: string;
}

interface Probe {
  found: boolean;
  host?: string | null;
  warehouse_id: string | null;
  name?: string;
  state?: string;
  known?: { id: string; name: string; state: string }[];
  error?: string;
  fix?: string;
  calls?: { url: string; status: number; contentType: string; first: string; location?: string }[];
  /** One sentence naming what is wrong, read from the calls themselves. */
  verdict?: string;
  token?: { length: number; prefix: string; looksLikePat: boolean; whitespace: boolean; quotes: boolean } | null;
}

interface StatementResult {
  mode: string;
  /** The warehouse names the columns; the rows are keyed objects, which is what `cellsOf` reads. */
  columns: string[];
  rows: Array<Record<string, unknown> | Array<string | number | null>>;
  duration_ms?: number;
  statement?: string;
  truncated?: boolean;
}

const CATALOG_COLUMNS = ["catalog", "catalog_name"];
const SCHEMA_COLUMNS = ["databaseName", "database_name", "namespace", "schema_name", "schema"];
const TABLE_COLUMNS = ["tableName", "table_name", "name"];

const ENV_NAMES = ["DATABRICKS_HOST", "DATABRICKS_TOKEN", "DATABRICKS_WAREHOUSE_ID"];

export function DatasetsTab({ view, palette }: { view: ProductView; palette: Palette }) {
  const [status, setStatus] = useState<WarehouseStatus | null>(null);
  const [catalogs, setCatalogs] = useState<string[]>([]);
  const [schema, setSchema] = useState<{ catalog: string; name: string } | null>(null);
  const [tables, setTables] = useState<string[]>([]);
  const [preview, setPreview] = useState<StatementResult | null>(null);
  const [problem, setProblem] = useState("");
  const [probe, setProbe] = useState<Probe | null>(null);
  const [busy, setBusy] = useState("");

  const run = useCallback(async (statement: string): Promise<StatementResult | null> => {
    setProblem("");
    const response = await fetch("/api/warehouse/statement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statement }),
    });
    const body = (await response.json()) as StatementResult & { error?: string; reason?: string };
    if (!response.ok) {
      setProblem(body.error ?? body.reason ?? `The warehouse answered ${response.status}.`);
      // A refused statement is usually a wrong warehouse id; ask the control plane which ids exist
      // rather than leaving a bare error on screen.
      void fetch("/api/warehouse/probe")
        .then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error(String(answer.status)))))
        .then((answer: Probe) => setProbe(answer))
        .catch(() => setProbe(null));
      return null;
    }
    setProbe(null);
    return body;
  }, []);

  const loadCatalogs = useCallback(async () => {
    setBusy("catalogs");
    try {
      const result = await run("SHOW CATALOGS");
      if (result) {
        const names = columnValues(result, CATALOG_COLUMNS);
        setCatalogs(names);
        const system = names.find((name) => name === "system");
        const first = names.find((name) => !["system", "hive_metastore", "__databricks_internal"].includes(name)) ?? names[0];
        if (first) await loadSchemas(first);
      }
    } finally {
      setBusy("");
    }
    // loadSchemas is stable for the life of the tab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const loadSchemas = async (catalog: string) => {
    setBusy(`schemas:${catalog}`);
    try {
      const result = await run(`SHOW SCHEMAS IN ${qualified(catalog) ?? "null"}`);
      if (result) {
        const names = columnValues(result, SCHEMA_COLUMNS);
        setCatalogs((current) => (current.includes(catalog) ? current : [...current, catalog]));
        if (names[0]) await loadTables(catalog, names[0]);
      }
    } finally {
      setBusy("");
    }
  };

  const loadTables = async (catalog: string, name: string) => {
    setSchema({ catalog, name });
    setTables([]);
    setPreview(null);
    setBusy(`tables:${name}`);
    try {
      const where = qualified(catalog, name);
      if (!where) {
        setProblem("The schema could not be named: a catalog or schema is missing, so no statement was sent.");
        return;
      }
      const result = await run(`SHOW TABLES IN ${where}`);
      if (result) setTables(columnValues(result, TABLE_COLUMNS));
    } finally {
      setBusy("");
    }
  };

  const previewTable = async (table: string) => {
    if (!schema) return;
    const target = qualified(schema.catalog, schema.name, table);
    if (!target) {
      setProblem("The table could not be named: the catalog, schema or table name is missing, so no statement was sent.");
      return;
    }
    setBusy(`preview:${table}`);
    try {
      const statement = `SELECT * FROM ${target} LIMIT 20`;
      const result = await run(statement);
      if (result) setPreview({ ...result, statement });
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    void fetch("/api/warehouse/status")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: WarehouseStatus) => {
        setStatus(body);
        if (body.configured) void loadCatalogs();
      })
      .catch(() => setProblem("The warehouse status could not be read, so nothing here can say where the figures come from."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sourceOption = useOption(
    () =>
      barOption({
        palette,
        unit: "events",
        categories: view.layers[0]?.chips.slice(0, 8).map((chip) => chip.label) ?? [],
        series: [{ name: "Events by source system", values: view.layers[0]?.chips.slice(0, 8).map((chip) => chip.events) ?? [], colour: palette.accent }],
      }),
    [palette, view.layers],
  );

  return (
    <div className="pa-tab">
      <Card
        title={status?.mode === "live" ? "Reading Databricks" : "Reading the committed snapshot"}
        hint={status?.reason ?? "reading the warehouse status"}
        action={
          status?.configured ? (
            <button type="button" className="pa-chip-clear" onClick={() => void loadCatalogs()} disabled={busy !== ""}>
              Re-read catalogs
            </button>
          ) : null
        }
      >
        {!status ? (
          <p className="pa-skeleton">Checking the warehouse connection…</p>
        ) : status.configured ? (
          <div className="pa-row">
            <div>
              <ul className="pa-facts">
                <li>
                  <span>Host</span>
                  <b>{status.host ?? "set"}</b>
                </li>
                <li>
                  <span>Warehouse id</span>
                  <b>{status.warehouse_id_from ?? "set"}</b>
                </li>
                <li>
                  <span>Token</span>
                  <b>{status.token_set ? "set, never returned by any route" : "missing"}</b>
                </li>
                <li>
                  <span>Allowed statements</span>
                  <b>{status.allowed_statements.join(", ")}</b>
                </li>
              </ul>
              <Note>
                Every query runs read-only on this warehouse. A statement outside {status.allowed_statements.join(", ")} is refused before it
                reaches Databricks.
              </Note>
            </div>
            <p className="pa-note">Live: every preview below runs on this warehouse, read-only.</p>
          </div>
        ) : (
          <>
            <EmptyLane
              what="No warehouse is connected, so this screen reads a snapshot"
              reason="The three variables below are not set in this environment. Until they are, every chart on this screen comes from the committed snapshot, dated in the footer."
            />
            <ul className="pa-facts">
              {ENV_NAMES.map((name) => (
                <li key={name}>
                  <span>{name}</span>
                  <b className="pa-warn-text">not set</b>
                </li>
              ))}
              <li>
                <span>Where to set them</span>
                <b>apps/volt-console/.env locally, and the same names on the host (Render → Environment)</b>
              </li>
              <li>
                <span>Then check them</span>
                <b className="pa-mono">npm run warehouse:check</b>
              </li>
            </ul>
            <Note>
              The token needs CAN_USE on the SQL warehouse. It is read by the server only and is never sent to the browser or returned by any
              route.
            </Note>
          </>
        )}
        {problem && (
          <div className="pa-warn-block">
            <p className="pa-warn-text">{problem}</p>
            {probe?.verdict && (
              <p className="pa-verdict">
                <b>Verdict</b> {probe.verdict}
              </p>
            )}
            {probe?.fix && <p className="pa-small">{probe.fix}</p>}
            {probe?.token && (
              <ul className="pa-facts">
                <li>
                  <span>Token</span>
                  <b className="pa-mono">
                    {probe.token.prefix}… · {probe.token.length} chars · {probe.token.looksLikePat ? "looks like a PAT" : "not a PAT prefix"}
                  </b>
                </li>
                <li>
                  <span>Token carries whitespace</span>
                  <b className={probe.token.whitespace ? "pa-warn-text" : "pa-ok-text"}>{probe.token.whitespace ? "yes — a newline or space was pasted" : "no"}</b>
                </li>
                <li>
                  <span>Token carries quotes</span>
                  <b className={probe.token.quotes ? "pa-warn-text" : "pa-ok-text"}>{probe.token.quotes ? "yes — pasted with quotes" : "no"}</b>
                </li>
              </ul>
            )}
            {probe?.calls && probe.calls.length > 0 && (
              <ul className="pa-facts">
                {probe.calls.map((call) => (
                  <li key={call.url}>
                    <span className="pa-mono pa-small">{call.url}</span>
                    <b className={call.status === 200 ? "pa-ok-text" : "pa-warn-text"}>
                      {call.status} · {call.contentType || "no content type"}
                    </b>
                  </li>
                ))}
              </ul>
            )}
            {probe?.known && probe.known.length > 0 && (
              <ul className="pa-facts">
                {probe.known.slice(0, 8).map((row) => (
                  <li key={row.id}>
                    <span>
                      {row.name} <em className="pa-muted">{row.state}</em>
                    </span>
                    <b className="pa-mono">{row.id}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Card
        title="Where the events this application carries come from"
        hint={status?.mode === "live" ? "the source systems Databricks holds for them" : "the source systems the snapshot records, until a warehouse is connected"}
      >
        {view.layers[0]?.chips.length ? (
          <Chart option={sourceOption} height={180} ariaLabel="Events by source system" />
        ) : (
          <EmptyLane what="No source recorded" reason="This application's events carry no source system in the registry." />
        )}
      </Card>

      {status?.configured && (
        <Card title="Datasets" hint="catalogs, schemas and tables this token can see, and twenty rows of any table">
          <div className="pa-filters">
            {catalogs.map((catalog) => (
              <button key={catalog} type="button" className={schema?.catalog === catalog ? "on" : ""} onClick={() => void loadSchemas(catalog)}>
                {catalog}
              </button>
            ))}
          </div>
          {schema && (
            <p className="pa-small pa-muted">
              schema <b className="pa-mono">{schema.catalog}.{schema.name}</b>
            </p>
          )}
          <div className="pa-filters">
            {tables.slice(0, 24).map((table) => (
              <button key={table} type="button" className={preview?.statement?.includes(`.${table} `) ? "on" : ""} onClick={() => void previewTable(table)}>
                {table}
              </button>
            ))}
            {tables.length === 0 && busy.startsWith("tables") && <span className="pa-muted pa-small">reading tables…</span>}
          </div>
          {preview ? (
            <>
              <p className="pa-small pa-muted">
                <span className="pa-mono">{preview.statement}</span> · {num(preview.rows.length)} rows · {preview.duration_ms ?? 0} ms on Databricks
              </p>
              <TenRows
                rows={cellsOf(preview).map((cells, index) => ({ cells, index }))}
                columns={preview.columns}
                render={(row) => (
                  <tr key={row.index}>
                    {row.cells.map((cell, cellIndex) => (
                      <td key={cellIndex} className="pa-mono pa-small">
                        {cell === null ? "—" : String(cell)}
                      </td>
                    ))}
                  </tr>
                )}
              />
            </>
          ) : (
            <p className="pa-note">Choose a table to preview twenty rows. Nothing is written to this warehouse by any route.</p>
          )}
        </Card>
      )}
    </div>
  );
}
