import { useEffect, useState } from "react";
import type { CatalogResponse } from "../../shared/events";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { Markdown } from "./Markdown";
import { ErrorState, Skeleton } from "./PageState";

export interface Match {
  id: string;
  name: string;
  description: string;
  category: string;
  resources: string[];
  score: number;
  usedBy: string[];
}

const SUGGESTIONS = ["nostro reconciliation", "IFRS 17 CSM", "month-end close acceleration", "OSFI capital", "lease accounting", "cloud ERP financials", "value creation plan", "chart of accounts design"];

/** First sentence of a skill description; the full text stays on hover. */
export function firstSentence(text: string): string {
  const s = text.split(/(?<=[.!?])\s/)[0].trim();
  return s || text;
}

/** The six starting points: the best-ranked pack for each of the first six common tasks, without repeats. */
const VENDOR = /\b(?:sap|oracle|workday|peoplesoft|netsuite|anaplan|onestream|blackline|concur|coupa|ariba|kyriba)\b/i;
export function startingPoints(results: { task: string; top?: Match }[], n = 6) {
  const seen = new Set<string>();
  return results
    .filter((r): r is { task: string; top: Match } => !!r.top && !VENDOR.test(`${r.top.id.replace(/-/g, " ")} ${r.top.description}`) && !seen.has(r.top.id) && !!seen.add(r.top.id))
    .slice(0, n);
}

/** The match score as a share of the best match, for the labelled bar. */
export const scoreShare = (score: number, top: number) => (top > 0 ? Math.max(4, Math.round((score / top) * 100)) : 0);

/** Skill Finder: rank VOLT's skill packs against a task, then read the one you need. */
export function SkillFinder({ catalog, onOpenAgent }: { catalog: CatalogResponse; onOpenAgent: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [open, setOpen] = useState<{ id: string; body: string; truncated: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [n, setN] = useState(0);
  const [popular, setPopular] = useState<{ task: string; top: Match }[] | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all(SUGGESTIONS.map((task) => getJSON<Match[]>(`/api/skills?q=${encodeURIComponent(task)}`).then((r) => ({ task, top: r[0] }))))
      .then((r) => live && setPopular(startingPoints(r)), (e) => live && setError(friendlyError(e)));
    return () => { live = false; };
  }, [n]);

  useEffect(() => {
    setError(null);
    if (!q.trim()) return setMatches(null);
    const t = setTimeout(() => {
      getJSON<Match[]>(`/api/skills?q=${encodeURIComponent(q)}`).then(setMatches, (e) => setError(friendlyError(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [q, n]);

  const openSkill = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      setOpen(await getJSON(`/api/skills/${encodeURIComponent(id)}`));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  if (open) {
    return (
      <div className="stack" style={{ maxWidth: 900 }}>
        <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(null)}>
          ← Back to results
        </button>
        <div className="micro">skill · {open.id}</div>
        {open.truncated && <div className="muted">Long skill: showing the first 120K characters.</div>}
        <div className="card">
          <Markdown text={open.body.replace(/^---[\s\S]*?---\s*/, "")} />
        </div>
      </div>
    );
  }

  const list: Match[] = matches ?? [];
  const top = list[0]?.score ?? 0;
  const agentName = (a: string) => catalog.agents.find((x) => x.id === a)?.name ?? a;
  const agentChips = (ids: string[]) => ids.slice(0, 4).map((a) => (
    <button key={a} type="button" className="sf-agent" onClick={(e) => { e.stopPropagation(); onOpenAgent(a); }}>{agentName(a)}</button>
  ));
  return (
    <div className="sf bd">
      <header className="bd-head">
        <p className="bd-eyebrow">Workspace · Skill finder</p>
        <h1 className="bd-headline">{catalog.skills.length} skill packs, ranked for your task the same way agents choose them.</h1>
      </header>
      <input className="input sf-q" autoFocus aria-label="Describe a task" placeholder="What are you trying to do? e.g. reconcile nostro accounts" value={q} onChange={(e) => setQ(e.target.value)} />
      {!q && (
        <div className="sf-sugg" aria-label="Try one">
          {SUGGESTIONS.map((s) => <button key={s} type="button" className="bd-chip info" onClick={() => setQ(s)}>{s}</button>)}
        </div>
      )}
      {error && <ErrorState error={error} onRetry={() => setN(n + 1)} />}
      {loading && <Skeleton blocks={[1, 3]} label="Opening the skill pack" />}
      {!q && !error && !popular && <Skeleton blocks={[3, 3]} label="Ranking the starting skill packs" />}
      {!q && !error && popular && (
        <section className="sf-sec" aria-label="Starting skill packs">
          <h2>Start with these skill packs <span>the top-ranked pack for six common finance tasks</span></h2>
          <div className="sf-grid">
            {popular.map(({ task, top: s }) => (
              <button key={s.id} type="button" className="sf-card" onClick={() => openSkill(s.id)} title={s.description}>
                <b>{s.id}</b>
                <small className="bd-chip">{s.category}</small>
                <p>{firstSentence(s.description)}</p>
                <span className="sf-meta">Top match for "{task}" · {s.resources.length} reference {s.resources.length === 1 ? "file" : "files"}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {q && !error && matches === null && <Skeleton blocks={[2, 2, 2]} label="Ranking skill packs" />}
      {matches && !list.length && <div className="bd-empty"><b>No skill pack matches "{q}".</b><p>Try the process or standard, such as reconciliation, IFRS 9 or close.</p></div>}
      {list.length > 0 && (
        <section className="sf-sec" aria-label="Matching skill packs">
          <h2>{list.length} matching skill packs <span>best match first · bar = match score against the best</span></h2>
          <div className="sf-grid results">
            {list.map((m) => (
              <div key={m.id} role="button" tabIndex={0} className="sf-card" onClick={() => openSkill(m.id)} onKeyDown={(e) => e.key === "Enter" && openSkill(m.id)} title={m.description}>
                <b>{m.id}</b>
                <small className="bd-chip">{m.category}</small>
                <span className="sf-score" aria-label={`Match score ${m.score}`}>
                  <em>Match</em><i><b style={{ width: `${scoreShare(m.score, top)}%` }} /></i><strong className="bd-num">{m.score}</strong>
                </span>
                <p>{firstSentence(m.description)}</p>
                <span className="sf-meta">
                  {m.resources.length > 0 && <>{m.resources.length} reference files</>}
                  {agentChips(m.usedBy)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
