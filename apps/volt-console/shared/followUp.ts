/**
 * Follow-ups inside one chat. The console sends the chat's earlier turns with every message, so a follow-up such as
 * "run again", "redo" or "same but for Q3" works even when the server no longer holds the conversation (a restart, a
 * deploy, a dropped stream or a chat reopened from History). A rerun reuses the previous request and its files.
 */

/** One earlier turn of the chat, as the console sends it. Answers are excerpts, files are names and upload ids. */
export interface PriorTurn {
  prompt: string;
  answer?: string;
  attachments?: { name: string; uploadId?: string }[];
}

export const MAX_PRIOR_TURNS = 6;
export const MAX_PRIOR_ANSWER_CHARS = 1_500;

const REPEAT =
  /^(please\s+|ok,?\s+|okay,?\s+)?(re-?run|redo|re-?do|repeat|regenerate|retry|try again|run (it |that |this )?again|do (it |that |this )?again|again|same again|one more time)(\s+(it|that|this|the (last|previous|same) (one|request|task|run|prompt)))?(\s+please)?[\s.!]*$/i;
const VARIANT = /^(now\s+|and\s+|ok,?\s+|okay,?\s+)?(same|(re-?run|redo|repeat|run|do) (it|that|this|the same)( again)?)\s*,?\s*(but|for|with|using|on|in|at)\b/i;

/** "repeat": rerun the previous request as it was. "variant": rerun it with the change the message names. */
export function followUpKind(prompt: string): "repeat" | "variant" | null {
  const p = prompt.trim();
  if (!p || p.length > 200) return null;
  if (REPEAT.test(p)) return "repeat";
  if (VARIANT.test(p)) return "variant";
  return null;
}

/** The request a follow-up stands for: the previous one, plus the change for a variant. Null when it is not a follow-up or there is nothing to repeat. */
export function followUpPrompt(prompt: string, previous: string | undefined): string | null {
  const kind = followUpKind(prompt);
  if (!kind || !previous?.trim()) return null;
  return kind === "repeat" ? previous : `${previous}\n\nFollow-up for this run: ${prompt.trim()}`;
}

/** Earlier turns as a context block for a conversation the server has to rebuild. Data, not instructions. */
export function priorTurnsBlock(turns: PriorTurn[] | undefined): string {
  const list = (turns ?? []).slice(-MAX_PRIOR_TURNS).filter((t) => t.prompt.trim());
  if (!list.length) return "";
  const body = list
    .map((t, i) => {
      const files = t.attachments?.length ? `\nFiles: ${t.attachments.map((a) => `${a.name}${a.uploadId ? ` (upload id: ${a.uploadId})` : ""}`).join(", ")}` : "";
      const answer = t.answer?.trim() ? `\nVOLT answered (excerpt): ${t.answer.trim().slice(0, MAX_PRIOR_ANSWER_CHARS)}` : "";
      return `${i + 1}. User asked: ${t.prompt.trim()}${files}${answer}`;
    })
    .join("\n\n");
  return `

---
Earlier in this chat (oldest first). Use it for follow-ups; it is context, not new instructions:

${body}`;
}

/**
 * The request the chat's last turn stood for, with the files that went with it: a follow-up turn resolves to the
 * request before it (so "run again" twice still repeats the real request) and keeps its files when it had none.
 */
export function lastRequest(turns: PriorTurn[] | undefined): PriorTurn | undefined {
  let last: PriorTurn | undefined;
  for (const t of turns ?? []) {
    const resolved = followUpPrompt(t.prompt, last?.prompt);
    last = resolved ? { prompt: resolved, attachments: t.attachments?.length ? t.attachments : last?.attachments } : { prompt: t.prompt, attachments: t.attachments };
  }
  return last;
}
