import { confirmDialog, toast } from "../ui";
import { useEffect, useState } from "react";
import type { Run } from "../runState";
import { deleteChat, listChats, restoreChat } from "../projects";
import { recentChatLabel } from "../recentChatLabel";

interface Props {
  projectId: string;
  projectName: string;
  history: Run[];
  onOpen: (run: Run) => void;
  onDeleted: (id: string) => void;
  onRestored: () => void;
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Board-ready headline for the Chats page: saved and archived counts. */
export function chatsHeadline(active: number, archived: number | null, project: string): string {
  const a = `${active.toLocaleString()} saved ${active === 1 ? "chat" : "chats"} in ${project}`;
  return archived === null ? `${a}.` : `${a}; ${archived.toLocaleString()} archived after 30 days untouched.`;
}
const matches = (r: Run, q: string) => !q || `${r.prompt}\n${r.title}\n${r.text}`.toLowerCase().includes(q.toLowerCase());

/** The project's saved chats. Active ones by default; chats untouched for 30 days are under Archived, never deleted. */
export function History({ projectId, projectName, history, onOpen, onDeleted, onRestored }: Props) {
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [archived, setArchived] = useState<Run[] | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setArchived(null);
    void listChats(projectId, true).then((cs) => setArchived(cs.map((c) => c.run)), () => setArchived([]));
  }, [projectId]);

  const list = (tab === "active" ? history : archived ?? []).filter((r) => matches(r, query));
  const open = async (r: Run) => {
    if (tab === "archived") {
      await restoreChat(r.id);
      onRestored();
    }
    onOpen(r);
  };
  const remove = async (r: Run) => {
    if (!(await confirmDialog("Delete this chat for good? Archived chats are kept; this one will not be.", "Delete"))) return;
    await deleteChat(r.id);
    if (tab === "archived") setArchived((a) => a?.filter((x) => x.id !== r.id) ?? null);
    onDeleted(r.id);
    toast("Chat deleted");
  };

  return (
    <div className="lib bd">
      <header className="bd-head">
        <p className="bd-eyebrow">Library · Chats</p>
        <h1 className="bd-headline">{chatsHeadline(history.length, archived?.length ?? null, projectName)}</h1>
        <p className="bd-caption">Saved on the server, so a chat opens on any device. Archived chats stay searchable and open again.</p>
      </header>
      <div className="lib-bar">
        <div className="bd-tabs lib-tabs" role="tablist" aria-label="Chats">
          <button role="tab" aria-selected={tab === "active"} className={tab === "active" ? "on" : ""} onClick={() => setTab("active")}>Active <span className="bd-num">{history.length}</span></button>
          <button role="tab" aria-selected={tab === "archived"} className={tab === "archived" ? "on" : ""} onClick={() => setTab("archived")}>Archived{archived ? <> <span className="bd-num">{archived.length}</span></> : null}</button>
        </div>
        <input className="input" aria-label="Search chats" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {tab === "archived" && archived === null ? (
        <div className="lib-list" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="lib-row skel" />)}</div>
      ) : list.length === 0 ? (
        <div className="bd-empty"><b>{query ? `No chat matches "${query}".` : tab === "active" ? "No saved chats yet." : "No archived chats."}</b><p>{query ? "Try other words from the question or answer." : tab === "active" ? "Ask something in the Console; finished chats appear here." : "Chats move here after 30 days untouched."}</p></div>
      ) : (
        <div className="lib-list">
          {list.map((r) => (
            <div key={r.id} className="lib-row">
              <span className="lib-ico chat" aria-hidden="true">Chat</span>
              <div className="lib-main" title={r.prompt.slice(0, 400)}>
                <b>{recentChatLabel(r.prompt, 160)}</b>
                <small>{r.title}{r.tier ? ` · ${r.tier}` : ""}</small>
              </div>
              <time className="lib-date" dateTime={new Date(r.startedAt).toISOString()}>{when(r.startedAt)}</time>
              <div className="lib-acts">
                <button className="bd-btn" onClick={() => void open(r)}>{tab === "archived" ? "Restore and open" : "Open"}</button>
                <button className="bd-btn danger" onClick={() => void remove(r)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
