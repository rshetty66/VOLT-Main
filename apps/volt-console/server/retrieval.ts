/**
 * A search index over the text this console already carries, with its citations.
 *
 * The Data layer said unstructured content was not vectorised, which meant no answer on the screen
 * could point at the passage it relied on. This is the honest half of that gap: a lexical index
 * (BM25) over the standards text, the inventory fields and the agent methods this repository already
 * holds, returning the passage, the file it came from and the key path inside that file.
 *
 * It says what it is. There are no embeddings here, so it matches words, not meaning: a question
 * phrased in different vocabulary from the source will miss. `mode` and `limits` travel with every
 * response so a hit is never read as more than a keyword match.
 *
 *   GET /api/retrieval/search?q=ifrs%209&limit=8
 *   GET /api/retrieval/index            what is indexed, and what is not
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..");
const KNOWLEDGE = path.join(HERE, "knowledge");

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "not", "are", "was", "were", "has", "have",
  "its", "their", "which", "when", "where", "what", "who", "how", "all", "any", "may", "can", "but",
  "than", "then", "them", "they", "there", "these", "those", "into", "onto", "over", "under", "each",
  "every", "other", "more", "most", "only", "also", "such", "been", "being", "does", "did", "one",
]);

export type Chunk = {
  id: string;
  source: string;
  pointer: string;
  text: string;
  tokens: string[];
};

export type IndexStats = {
  built_at: string;
  ms: number;
  documents: number;
  chunks: number;
  tokens: number;
  sources: { source: string; chunks: number }[];
  mode: string;
  limits: string[];
};

export type Hit = {
  score: number;
  source: string;
  pointer: string;
  snippet: string;
  matched: string[];
};

const tokenise = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && token.length <= 40 && !STOPWORDS.has(token));

let chunks: Chunk[] | null = null;
let stats: IndexStats | null = null;
let builtError = "";

function chunkMarkdown(file: string, source: string, into: Chunk[]): void {
  const text = fs.readFileSync(file, "utf8");
  const paragraphs = text.split(/\n{2,}/);
  let line = 1;
  for (const paragraph of paragraphs) {
    const startLine = line;
    line += paragraph.split("\n").length + 1;
    const clean = paragraph.replace(/^#+\s*/gm, "").replace(/\s+/g, " ").trim();
    if (clean.length < 60) continue;
    // A long paragraph is read in sentence-sized windows so a hit can point at the sentence.
    const parts = clean.length > 600 ? clean.match(/[^.;]+[.;]?/g) ?? [clean] : [clean];
    for (const part of parts) {
      const piece = part.trim();
      if (piece.length < 60) continue;
      into.push({
        id: `${source}#${startLine}-${into.length}`,
        source,
        pointer: `line ${startLine}`,
        text: piece,
        tokens: tokenise(piece),
      });
    }
  }
}

/** Walk a JSON file and index the string values, with the key path that holds each one. */
function chunkJson(file: string, source: string, into: Chunk[], prefix = ""): void {
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  const walk = (node: unknown, pointer: string): void => {
    if (typeof node === "string") {
      const clean = node.replace(/\s+/g, " ").trim();
      if (clean.length >= 30) {
        into.push({
          id: `${source}#${pointer}`,
          source,
          pointer: prefix + pointer,
          text: clean,
          tokens: tokenise(clean),
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${pointer}[${index}]`));
      return;
    }
    if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        walk(value, pointer ? `${pointer}.${key}` : key);
      }
    }
  };
  walk(data, "");
}

function build(): Chunk[] {
  const into: Chunk[] = [];
  const jsonSources: [string, string][] = [
    [path.join(KNOWLEDGE, "taxonomy/recon_variance.json"), "knowledge/taxonomy/recon_variance.json"],
    [path.join(KNOWLEDGE, "taxonomy/process_activity.json"), "knowledge/taxonomy/process_activity.json"],
    [path.join(KNOWLEDGE, "gsib/reference_architecture.json"), "knowledge/gsib/reference_architecture.json"],
    [path.join(KNOWLEDGE, "finance/finance.json"), "knowledge/finance/finance.json"],
  ];
  for (const [file, source] of jsonSources) {
    if (!fs.existsSync(file)) continue;
    try {
      chunkJson(file, source, into);
    } catch (failure) {
      builtError = `${source}: ${(failure as Error).message}`;
    }
  }

  const markdown: [string, string][] = [
    [path.join(REPO_ROOT, "agents/recon-agent.md"), "agents/recon-agent.md"],
    [path.join(REPO_ROOT, "agents/variance-agent.md"), "agents/variance-agent.md"],
    [path.join(REPO_ROOT, "agents/journal-entry-agent.md"), "agents/journal-entry-agent.md"],
    [path.join(REPO_ROOT, "docs/business/metrics-and-sponsorship.md"), "docs/business/metrics-and-sponsorship.md"],
  ];
  for (const [file, source] of markdown) {
    if (!fs.existsSync(file)) continue;
    try {
      chunkMarkdown(file, source, into);
    } catch (failure) {
      builtError = `${source}: ${(failure as Error).message}`;
    }
  }
  return into;
}

export function retrievalIndex(): { chunks: Chunk[]; stats: IndexStats } {
  if (chunks && stats) return { chunks, stats };
  const started = Date.now();
  chunks = build();
  const bySource = new Map<string, number>();
  for (const chunk of chunks) bySource.set(chunk.source, (bySource.get(chunk.source) ?? 0) + 1);
  stats = {
    built_at: new Date().toISOString(),
    ms: Date.now() - started,
    documents: bySource.size,
    chunks: chunks.length,
    tokens: chunks.reduce((sum, chunk) => sum + chunk.tokens.length, 0),
    sources: [...bySource.entries()].map(([source, count]) => ({ source, chunks: count })).sort((a, b) => b.chunks - a.chunks),
    mode: "lexical BM25 over the text this repository already holds. No embeddings, so it matches words rather than meaning.",
    limits: [
      "a paraphrase that shares no vocabulary with the source will miss",
      "only the files listed under sources are indexed; nothing is fetched",
      "the snippet is a sentence from the source, not a summary of it",
    ],
  };
  return { chunks, stats };
}

const K1 = 1.2;
const B = 0.75;

export function search(query: string, limit = 8): { hits: Hit[]; matched_tokens: string[]; note: string } {
  const { chunks: rows, stats: indexStats } = retrievalIndex();
  const queryTokens = [...new Set(tokenise(query))];
  if (queryTokens.length === 0) {
    return { hits: [], matched_tokens: [], note: "No searchable token in that query (three letters or more, not a stop word)." };
  }

  const df = new Map<string, number>();
  for (const token of queryTokens) {
    let count = 0;
    for (const chunk of rows) if (chunk.tokens.includes(token)) count += 1;
    df.set(token, count);
  }

  const averageLength = rows.reduce((sum, chunk) => sum + chunk.tokens.length, 0) / Math.max(rows.length, 1);
  const scored: Hit[] = [];
  for (const chunk of rows) {
    let score = 0;
    const matched: string[] = [];
    for (const token of queryTokens) {
      const termFrequency = chunk.tokens.filter((value) => value === token).length;
      if (termFrequency === 0) continue;
      matched.push(token);
      const documentsWithTerm = df.get(token) ?? 0;
      const idf = Math.log(1 + (rows.length - documentsWithTerm + 0.5) / (documentsWithTerm + 0.5));
      score += idf * ((termFrequency * (K1 + 1)) / (termFrequency + K1 * (1 - B + (B * chunk.tokens.length) / averageLength)));
    }
    if (score <= 0) continue;
    // A chunk that matches more distinct query terms ranks ahead of one that repeats a single term.
    scored.push({
      score: Number((score * (1 + (matched.length - 1) * 0.5)).toFixed(4)),
      source: chunk.source,
      pointer: chunk.pointer,
      snippet: chunk.text.length > 320 ? `${chunk.text.slice(0, 317)}...` : chunk.text,
      matched,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.source.localeCompare(b.source));
  return {
    hits: scored.slice(0, Math.max(1, Math.min(limit, 25))),
    matched_tokens: queryTokens,
    note: `Searched ${indexStats.chunks} chunks from ${indexStats.documents} files. ${indexStats.mode}`,
  };
}

export const resetRetrieval = (): void => {
  chunks = null;
  stats = null;
  builtError = "";
};

export const retrievalRouter = () => {
  const router = express.Router();

  router.get("/index", (_req, res) => {
    const { stats: indexStats } = retrievalIndex();
    res.json({ ...indexStats, error: builtError || null });
  });

  router.get("/search", (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const limit = Number.parseInt(String(req.query.limit ?? "8"), 10);
    if (query.length < 3) {
      res.status(400).json({ error: "A search needs at least three characters", q: query });
      return;
    }
    const { stats: indexStats } = retrievalIndex();
    const result = search(query, Number.isFinite(limit) ? limit : 8);
    res.json({
      q: query,
      ...result,
      index: { chunks: indexStats.chunks, documents: indexStats.documents, built_at: indexStats.built_at, mode: indexStats.mode },
    });
  });

  return router;
};
