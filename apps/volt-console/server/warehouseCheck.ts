/**
 * One command that answers "is the warehouse reachable, and what is missing if not".
 *
 * The seam in server/warehouse.ts is built but unconfigured, and no code can supply a token. This
 * turns the gap into a five-second answer: it names the variables that are not set, and when they are
 * set it runs one read-only statement and reports what came back, or the exact error the warehouse
 * gave. Nothing here writes anything anywhere.
 *
 *   DATABRICKS_HOST=https://dbc-xxxx.cloud.databricks.com \
 *   DATABRICKS_TOKEN=dapi… DATABRICKS_WAREHOUSE_ID=abcdef123456 \
 *   npx tsx server/warehouseCheck.ts
 *
 * Exit code 0 when a statement succeeded, 1 when it did not, so it can be used in CI or a smoke test.
 */
import { readOnly, runStatement, warehouseStatus } from "./warehouse.js";

const line = (label: string, value: string) => console.log(`${label.padEnd(22)} ${value}`);

async function main(): Promise<void> {
  const status = warehouseStatus();
  line("mode", status.mode);
  line("host", status.host ?? "not set");
  line("warehouse id", status.warehouse_id_set ? "set" : "not set");
  line("token", status.token_set ? "set (not printed)" : "not set");
  line("allowed statements", status.allowed_statements.join(", "));

  if (!status.configured) {
    console.log("");
    console.log(status.reason);
    console.log("");
    console.log("Set all three and run this again. Nothing else in the console needs to change:");
    console.log("  DATABRICKS_HOST=https://dbc-xxxx.cloud.databricks.com");
    console.log("  DATABRICKS_TOKEN=dapi…");
    console.log("  DATABRICKS_WAREHOUSE_ID=abcdef123456");
    process.exitCode = 1;
    return;
  }

  const statements = [
    "SELECT current_user() AS who, current_date() AS today",
    "SELECT count(*) AS products FROM system.information_schema.tables WHERE table_schema <> 'information_schema'",
  ];

  for (const statement of statements) {
    const check = readOnly(statement);
    if (!check.ok) {
      line("refused", check.reason);
      process.exitCode = 1;
      continue;
    }
    const started = Date.now();
    try {
      const result = await runStatement(statement, 5);
      if (result.mode === "snapshot") {
        line("not configured", result.reason);
        process.exitCode = 1;
        return;
      }
      console.log("");
      line("statement", statement);
      line("rows", String(result.rows.length));
      line("took", `${Date.now() - started} ms`);
      for (const row of result.rows) console.log("  ", JSON.stringify(row));
    } catch (failure) {
      line("failed", (failure as Error).message);
      process.exitCode = 1;
    }
  }
}

await main();
