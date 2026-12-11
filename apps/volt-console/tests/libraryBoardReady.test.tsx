import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chatsHeadline } from "../src/components/History";
import { fileKind, kbError, kbHeadline } from "../src/components/Uploads";
import type { UploadMeta } from "../src/api";

const u = (bytes: number, extra: Partial<UploadMeta> = {}) => ({ id: "x", name: "x", ext: "pdf", bytes, chars: 1, truncated: false, createdAt: 0, uses: 0, ...extra }) as UploadMeta;

describe("board-ready Chats and Knowledge base (spec 2026-12-11, screen 9)", () => {
  it("leads both pages with a headline that carries counts", () => {
    expect(chatsHeadline(6, 1, "General")).toBe("6 saved chats in General; 1 archived after 30 days untouched.");
    expect(chatsHeadline(1, null, "General")).toBe("1 saved chat in General.");
    expect(kbHeadline([u(1048576 * 3), u(1048576 * 2.5)], 2)).toBe("2 sources in the knowledge base (5.5 MB); 2 archived.");
  });
  it("gives every file a type badge", () => {
    expect(fileKind({ ext: "pdf" })).toEqual({ label: "PDF", kind: "pdf" });
    expect(fileKind({ ext: "xlsx" }).kind).toBe("sheet");
    expect(fileKind({ ext: "", url: "https://a" }).label).toBe("Web");
    expect(fileKind({ ext: "mov" }).label).toBe("Video");
  });
  it("never shows a status code", () => {
    expect(kbError(new Error("Could not update that file (500)"))).toBe("Couldn't reach the VOLT server. Retry in a moment.");
    expect(kbError(new Error("Could not add that link (403)"))).toBe("Sign in to change the knowledge base.");
    expect(kbError(new Error("Could not add that link (422)"))).toBe("Could not add that link");
  });
  it("uses primary Open/Download, red secondary Delete/Remove, tertiary text Archive", () => {
    const h = readFileSync(join(__dirname, "../src/components/History.tsx"), "utf8");
    const k = readFileSync(join(__dirname, "../src/components/Uploads.tsx"), "utf8");
    expect(h).toMatch(/className="bd-btn" onClick=\{\(\) => void open\(r\)\}/);
    expect(h).toMatch(/className="bd-btn danger" onClick=\{\(\) => void remove\(r\)\}/);
    expect(h).toContain("confirmDialog(");
    expect(k).toMatch(/className="bd-btn" href=\{`\/api\/uploads/);
    expect(k).toMatch(/className="lib-text"[^\n]*?>\{u\.archived \? "Restore" : "Archive"\}/);
    expect(k).toMatch(/className="bd-btn danger"[\s\S]*?confirmDialog\(`Remove/);
  });
});
