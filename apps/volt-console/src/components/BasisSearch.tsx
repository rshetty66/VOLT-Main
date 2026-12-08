import { useState } from "react";
import { errText } from "../netGuard";

/**
 * Search the basis text this repository already holds, and cite it.
 *
 * The Standards tab could quote IFRS and US GAAP, but a reader had no way to check a claim against
 * a passage. This searches the lexical index over the inventory, the standards text and the agent
 * methods, and shows each hit with the file and key path it came from, so the citation can be read
 * at the source.
 *
 * It says what the index is: words, not meaning. A paraphrase that shares no vocabulary will miss,
 * and the panel states that rather than letting a hit look like a judgement.
 */

interface Hit {
  score: number;
  source: string;
  pointer: string;
  snippet: string;
  matched: string[];
}

interface Answer {
  q: string;
  hits: Hit[];
  note: string;
  index: { chunks: number; documents: number; mode: string };
}

const SEEDS = ["IFRS 9", "tolerance", "segregation of duties", "journal entry"];

export function BasisSearch({ seed = "IFRS 9" }: { seed?: string }) {
  const [query, setQuery] = useState(seed);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const find = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setError("Three characters or more, or there is nothing to search for.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/retrieval/search?q=${encodeURIComponent(trimmed)}&limit=5`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setAnswer((await response.json()) as Answer);
    } catch (failure) {
      setError(errText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bs">
      <div className="bs-bar">
        <label htmlFor="bs-q" className="bs-label">
          Check the basis
        </label>
        <input
          id="bs-q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void find(query);
          }}
          placeholder="IFRS 9, tolerance, segregation of duties…"
        />
        <button type="button" onClick={() => void find(query)} disabled={busy}>
          {busy ? "Searching…" : "Search"}
        </button>
      </div>
      <div className="bs-seeds">
        {SEEDS.map((item) => (
          <button
            type="button"
            key={item}
            onClick={() => {
              setQuery(item);
              void find(item);
            }}
          >
            {item}
          </button>
        ))}
      </div>
      {error && <p className="pv-error">{error}</p>}
      {answer && (
        <>
          {answer.hits.length === 0 ? (
            <p className="pv-empty">No passage carries those words. The index matches words, not meaning, so try the words the source uses.</p>
          ) : (
            <ul className="bs-hits">
              {answer.hits.map((hit) => (
                <li key={`${hit.source}-${hit.pointer}`}>
                  <span className="bs-where">
                    <code>{hit.source}</code> → {hit.pointer}
                  </span>
                  <p>{hit.snippet}</p>
                  <span className="bs-matched">matched {hit.matched.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="bs-note">
            {answer.index.chunks.toLocaleString()} chunks from {answer.index.documents} files. {answer.index.mode}
          </p>
        </>
      )}
    </div>
  );
}
