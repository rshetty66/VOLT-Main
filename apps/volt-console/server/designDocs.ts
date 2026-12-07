/**
 * The single-file design artefacts in `docs/design`, served as plain documents.
 *
 * They are written as self-contained HTML on purpose: no CDN, no fonts, no fetch,
 * so one can be opened from disk or emailed to a client and still work. That also
 * makes them cheap to publish — a static handler, not a screen with data access.
 *
 * The repository root is the source of truth (`docs/design`), and the Docker image
 * copies that one directory, so there is a single file to maintain rather than a
 * copy under the console's `public/` that drifts.
 *
 * Mounted outside `/api` deliberately: these documents hold no customer record and
 * no data access, exactly like the built React app they sit beside. Anything with
 * data behind it belongs under the API's authentication, not here.
 */
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** `docs/design` at the repository root, resolved from this file, in dev and in the image alike. */
export const DESIGN_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../docs/design",
);

export function mountDesignDocs(app: express.Express, dir: string = DESIGN_DIR): express.Express {
  // A design artefact is small and changes when someone fixes the thinking, so it is always revalidated.
  app.use(
    "/design",
    express.static(dir, {
      index: false,
      setHeaders: (res) => res.setHeader("Cache-Control", "no-cache"),
    }),
  );
  // A missing artefact says so in plain words; it does not fall through to the app shell, which would make a typo
  // look like a broken single-page route.
  app.use("/design", (_req, res) => {
    res.status(404).type("text/plain").send("No such design artefact.");
  });
  return app;
}
