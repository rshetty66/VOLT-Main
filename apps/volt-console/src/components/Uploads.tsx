import { ago, confirmDialog, toast } from "../ui";
import { useEffect, useRef, useState } from "react";
import { KB_MAX_FILE_MB as MAX_MB } from "../../shared/attachments";
import { addUrlSource, deleteUpload, listUploads, refreshUpload, updateUpload, uploadAttachment, type UploadMeta } from "../api";
import { activeProject } from "../projects";

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const NEW_FOLDER = "__new_folder__";

/** File-type badge for a row: a short label and a colour family (2D, no icons font needed). */
export function fileKind(u: Pick<UploadMeta, "ext" | "url">): { label: string; kind: string } {
  if (u.url) return { label: "Web", kind: "web" };
  const e = u.ext.toLowerCase().replace(/^\./, "");
  if (e === "pdf") return { label: "PDF", kind: "pdf" };
  if (/^(docx?|rtf|odt|txt|md)$/.test(e)) return { label: e === "md" ? "MD" : e === "txt" ? "TXT" : "DOC", kind: "doc" };
  if (/^(xlsx?|csv|ods)$/.test(e)) return { label: e === "csv" ? "CSV" : "XLS", kind: "sheet" };
  if (/^(pptx?|odp|key)$/.test(e)) return { label: "PPT", kind: "slide" };
  if (/^(zip|7z|rar|tar|gz)$/.test(e)) return { label: "ZIP", kind: "zip" };
  if (/^(mp3|wav|m4a|aac|flac|mov|mp4|m4v|avi|webm)$/.test(e)) return { label: /^(mp3|wav|m4a|aac|flac)$/.test(e) ? "Audio" : "Video", kind: "media" };
  if (/^(png|jpe?g|gif|webp|svg)$/.test(e)) return { label: "Image", kind: "media" };
  return { label: (e || "File").slice(0, 4).toUpperCase(), kind: "other" };
}

/** Knowledge base errors in plain words: no status codes. */
export function kbError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const code = Number(/\((\d{3})\)|:\s(\d{3})\b/.exec(msg)?.slice(1).find(Boolean) ?? 0);
  if (code === 401 || code === 403) return "Sign in to change the knowledge base.";
  if (code >= 500 || /failed to fetch|networkerror|load failed/i.test(msg)) return "Couldn't reach the VOLT server. Retry in a moment.";
  return msg.replace(/\s*\(\d{3}\)/g, "");
}

export function kbHeadline(items: UploadMeta[], archived: number): string {
  const mb = items.reduce((t, u) => t + u.bytes, 0) / 1048576;
  return `${items.length.toLocaleString()} ${items.length === 1 ? "source" : "sources"} in the knowledge base (${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB); ${archived.toLocaleString()} archived.`;
}

/**
 * The project's knowledge base: the uploads library for this project, files shared with all projects, and web pages added
 * by URL, in folders. Files unused for 30 days, or archived by hand, move to Archived: kept, not searched, restorable.
 */
export function Uploads({ projectName }: { projectName: string }) {
  const [items, setItems] = useState<UploadMeta[] | null>(null);
  const [archivedItems, setArchivedItems] = useState<UploadMeta[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [folder, setFolder] = useState(""); // "" = all files; also where new files go
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const load = () => {
    void listUploads().then(setItems);
    void listUploads({ archived: true }).then(setArchivedItems);
  };
  useEffect(load, []);

  const all = [...(items ?? []), ...archivedItems];
  const folders = [...new Set([...all.map((u) => u.folder).filter((f): f is string => !!f), ...extraFolders])].sort((a, b) => a.localeCompare(b));
  const shown = (showArchived ? archivedItems : items ?? []).filter((u) => !folder || u.folder === folder);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setError("");
    setBusy(label);
    try {
      await fn();
      load();
    } catch (e) {
      setError(kbError(e));
    } finally {
      setBusy("");
    }
  };
  const addFiles = (list: FileList | null) =>
    void run("Reading", async () => {
      for (const f of Array.from(list ?? [])) {
        if (f.size > MAX_MB * 1048576) throw new Error(`${f.name} is larger than ${MAX_MB} MB.`);
        const got = await uploadAttachment(f, { library: true, folder: folder || undefined });
        if (got.note) toast(`${f.name}: ${got.note}`);
      }
      if (fileInput.current) fileInput.current.value = "";
    });
  const addUrl = () =>
    url.trim() &&
    void run("Fetching", async () => {
      const got = await addUrlSource(url.trim());
      if (folder) await updateUpload(got.id, { folder });
      setUrl("");
    });
  const newFolder = (name: string) => {
    const n = name.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!n) return "";
    setExtraFolders((f) => (f.includes(n) ? f : [...f, n]));
    return n;
  };
  const pickFolder = (u: UploadMeta, value: string) => {
    const target = value === NEW_FOLDER ? newFolder(window.prompt("New folder name") ?? "") : value;
    if (value === NEW_FOLDER && !target) return;
    void run("Moving", () => updateUpload(u.id, { folder: target || null }));
  };

  const count = (f: string) => (items ?? []).filter((u) => u.folder === f).length;
  return (
    <div className="lib bd">
      <header className="bd-head">
        <p className="bd-eyebrow">Library · Knowledge base · {projectName}</p>
        <h1 className="bd-headline">{items ? kbHeadline(items, archivedItems.length) : "Reading the knowledge base"}</h1>
        <p className="bd-caption">VOLT uses these only when a request asks for them, and cites the passages it uses. Any file up to {MAX_MB} MB; files unused for 30 days move to Archived.</p>
      </header>
      <div className="lib-add">
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <button className="bd-btn" disabled={!!busy} onClick={() => fileInput.current?.click()}>Add files{folder ? ` to ${folder}` : ""}</button>
        <input className="input" aria-label="Web page or PDF link" placeholder="https://… a web page or PDF to add" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addUrl()} />
        <button className="bd-btn ghost" disabled={!!busy || !url.trim()} onClick={addUrl}>Add link</button>
      </div>
      <div className="lib-folders" role="toolbar" aria-label="Folders">
        <button className={`lib-folder${!folder && !showArchived ? " on" : ""}`} aria-pressed={!folder && !showArchived} onClick={() => { setFolder(""); setShowArchived(false); }}>All files <span className="bd-num">{(items ?? []).length}</span></button>
        {folders.map((f) => (
          <button key={f} className={`lib-folder${folder === f ? " on" : ""}`} aria-pressed={folder === f} onClick={() => setFolder(f)}>{f} <span className="bd-num">{count(f)}</span></button>
        ))}
        <button className="lib-folder add" title="Create a folder; new files go into the selected folder" onClick={() => {
          const n = newFolder(window.prompt("New folder name") ?? "");
          if (n) setFolder(n);
        }}>+ Folder</button>
        <span className="lib-gap" />
        <button className={`lib-folder${showArchived ? " on" : ""}`} aria-pressed={showArchived} onClick={() => setShowArchived((v) => !v)}>Archived <span className="bd-num">{archivedItems.length}</span></button>
      </div>
      {busy && <p className="bd-caption" role="status">{busy}…</p>}
      {error && <div className="lib-err" role="alert">{error}</div>}
      {items === null ? (
        <div className="lib-list" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="lib-row skel" />)}</div>
      ) : shown.length === 0 ? (
        <div className="bd-empty"><b>{showArchived ? "Nothing archived here." : folder ? `No files in ${folder} yet.` : "No sources yet."}</b><p>{showArchived ? "Files unused for 30 days, or archived by hand, appear here." : "Add files or a link above, or attach a file in a chat."}</p></div>
      ) : (
        <div className="lib-list">
          {shown.map((u) => {
            const shared = u.projectId !== undefined && u.projectId !== activeProject();
            const k = fileKind(u);
            return (
              <div key={u.id} className="lib-row kb">
                <span className={`lib-ico ${k.kind}`} aria-label={`${k.label} file`}>{k.label}</span>
                <div className="lib-main">
                  <b>{u.name}</b>
                  <small>
                    {u.note ?? `${u.chars.toLocaleString()} characters read${u.truncated ? " (truncated)" : ""}`}
                    {u.folder ? ` · ${u.folder}` : ""}
                    {u.allProjects ? (shared ? " · shared from another project" : " · all projects") : ""}
                    {u.url ? ` · last read ${ago(u.readAt ?? u.createdAt)}` : ""}
                  </small>
                </div>
                <span className="lib-size bd-num">{size(u.bytes)}</span>
                <time className="lib-date" dateTime={new Date(u.createdAt).toISOString()}>{when(u.createdAt)}</time>
                <div className="lib-acts">
                  {u.url ? (
                    <a className="bd-btn" href={u.url} target="_blank" rel="noopener noreferrer">Open page</a>
                  ) : (
                    <a className="bd-btn" href={`/api/uploads/${u.id}/file`}>Download</a>
                  )}
                  {u.url && <button className="bd-btn ghost" disabled={!!busy} title="Read this page again, so chats use its current text" onClick={() => void run("Refreshing", async () => (await refreshUpload(u.id), toast(`Refreshed ${u.name}`)))}>Refresh</button>}
                  <select className="select lib-sel" aria-label={`Folder of ${u.name}`} value={u.folder ?? ""} disabled={!!busy} onChange={(e) => pickFolder(u, e.target.value)}>
                    <option value="">No folder</option>
                    {folders.map((f) => <option key={f} value={f}>{f}</option>)}
                    <option value={NEW_FOLDER}>New folder…</option>
                  </select>
                  <button className="lib-text" disabled={!!busy} title={u.allProjects ? "Use this file in this project only" : "Make this file part of every project's knowledge base"} onClick={() => void run("Saving", () => updateUpload(u.id, { allProjects: !u.allProjects }))}>{u.allProjects ? "This project only" : "All projects"}</button>
                  <button className="lib-text" disabled={!!busy} title={u.archived ? "Bring it back into search and the main list" : "Keep it, but leave it out of search and the main list"} onClick={() => void run(u.archived ? "Restoring" : "Archiving", async () => (await updateUpload(u.id, { archived: !u.archived }), toast(`${u.archived ? "Restored" : "Archived"} ${u.name}`)))}>{u.archived ? "Restore" : "Archive"}</button>
                  <button className="bd-btn danger" onClick={async () => {
                    if (!(await confirmDialog(`Remove ${u.name} from the knowledge base? This deletes it; Archive keeps it.`, "Remove"))) return;
                    await run("Removing", () => deleteUpload(u.id));
                    toast(`Removed ${u.name}`);
                  }}>Remove</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
