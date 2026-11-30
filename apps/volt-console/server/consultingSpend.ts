import { execFile } from "node:child_process";
import path from "node:path";
import { PLUGIN_DIR } from "./catalog.js";
import type { LocalResult } from "./tools.js";

/** Use the same decimal arithmetic and validation as the standalone skill. */
export function estimateConsultingSpend(accountJson: string): Promise<LocalResult> {
  const python = process.platform === "win32" ? "python" : "python3";
  const script = path.join(PLUGIN_DIR, "skills", "volt-agentic-finance", "scripts", "estimate.py");
  return new Promise(resolve => {
    const child = execFile(python, ["-I", "-X", "utf8", script, "-"],
      { timeout: 5000, maxBuffer: 1024 * 1024, windowsHide: true, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error) {
          const validation = error.code === 2 && stderr.startsWith("Input error:");
          resolve({ ok: false, error: validation ? stderr.trim().slice(0, 500) : "Spend estimator unavailable. Check Python 3 and the installed finance skill." });
          return;
        }
        try {
          resolve({ ok: true, data: JSON.parse(stdout), summary: "Account spend assessed by workstream." });
        } catch {
          resolve({ ok: false, error: "Spend estimator returned an unreadable result." });
        }
      });
    // execFile reports startup and early exit errors via its completion callback.
    child.stdin?.on("error", () => child.kill());
    child.stdin?.end(accountJson, "utf8");
  });
}
