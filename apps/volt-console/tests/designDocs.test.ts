import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DESIGN_DIR, mountDesignDocs } from "../server/designDocs";

/**
 * The design artefacts are the one document type served outside the API's authentication, so the test that matters
 * is the boundary: a real file comes back as HTML, anything else is a plain 404 and never the app shell, and the
 * directory is resolved from the repository root rather than from wherever the process happens to run.
 */
const ARTEFACT = "accounting-hub-process-view.html";

let server: Server;
let base = "";

beforeAll(async () => {
  const app = mountDesignDocs(express());
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("design artefacts", () => {
  it("resolves docs/design at the repository root, not inside the console", () => {
    expect(DESIGN_DIR.replace(/\\/g, "/")).toMatch(/\/docs\/design$/);
    expect(fs.existsSync(path.join(DESIGN_DIR, ARTEFACT))).toBe(true);
  });

  it("serves the process view as an HTML document, uncached", async () => {
    const res = await fetch(`${base}/design/${ARTEFACT}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    const body = await res.text();
    expect(body.startsWith("<!doctype html>")).toBe(true);
    // A single self-contained file: nothing is fetched from anywhere, so it works offline and in a client's inbox.
    expect(body.length).toBeGreaterThan(90_000);
  });

  it("answers a missing artefact in plain words instead of the app shell", async () => {
    const res = await fetch(`${base}/design/does-not-exist.html`);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("No such design artefact.");
  });

  it("does not list the directory, so the path cannot be enumerated by accident", async () => {
    const res = await fetch(`${base}/design/`);
    expect(res.status).toBe(404);
  });
});
