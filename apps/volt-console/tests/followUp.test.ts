import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { followUpKind, followUpPrompt, lastRequest, priorTurnsBlock, MAX_PRIOR_ANSWER_CHARS } from "../shared/followUp";
import { getSession, resolveFollowUp, withTemplate, type Emit } from "../server/orchestrator";
import { saveUpload } from "../server/uploads";
import { newRun, priorTurns, type Run } from "../src/runState";
import type { VoltEvent } from "../shared/events";

const ASK = "Design the target chart of accounts for this bank from the attached trial balance, IFRS primary";

let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "volt-followup-"));
  process.env.VOLT_DATA_DIR = dir;
});
afterEach(() => {
  delete process.env.VOLT_DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

const collect = () => {
  const events: VoltEvent[] = [];
  const emit: Emit = (e) => void events.push(e);
  return { events, emit };
};

describe("follow-up asks", () => {
  it("knows a rerun and a rerun with a change, and leaves real requests alone", () => {
    for (const p of ["RUN AGAIN", "run again", "Redo", "rerun", "re-run it", "try again", "do it again please", "again", "repeat the last request"]) expect(followUpKind(p), p).toBe("repeat");
    for (const p of ["same but for Q3", "Same, but in USD", "run it again for the insurer", "do the same for 2026-09"]) expect(followUpKind(p), p).toBe("variant");
    for (const p of [ASK, "Run a close assessment for the bank", "again, what is IFRS 9?", "Repeat customers by segment"]) expect(followUpKind(p), p).toBeNull();
  });

  it("stands for the previous request, and a second 'run again' still repeats the real one", () => {
    expect(followUpPrompt("RUN AGAIN", ASK)).toBe(ASK);
    expect(followUpPrompt("same but for Q3", ASK)).toBe(`${ASK}\n\nFollow-up for this run: same but for Q3`);
    expect(followUpPrompt("RUN AGAIN", undefined)).toBeNull();
    const files = [{ name: "tb.csv", uploadId: "11111111-1111-1111-1111-111111111111" }];
    expect(lastRequest([{ prompt: ASK, attachments: files }, { prompt: "RUN AGAIN" }])).toEqual({ prompt: ASK, attachments: files });
  });
});

describe("a follow-up when the server lost the conversation (the reported bug)", () => {
  it("reruns the previous request with its trial balance, and gives the model the earlier turns", () => {
    const tb = "account,debit,credit\n1000 Cash,500,0\n2000 Deposits,0,500";
    const up = saveUpload({ name: "tb.csv", text: tb, chars: tb.length, truncated: false }, new TextEncoder().encode(tb));
    const session = getSession(); // a new, empty conversation: what the server has after a restart or a dropped stream
    const { events, emit } = collect();
    const { req, earlier } = resolveFollowUp(
      { prompt: "RUN AGAIN", history: [{ prompt: ASK, answer: "Chart design pack v1", attachments: [{ name: "tb.csv", uploadId: up.id }] }] },
      session,
      emit,
    );
    expect(req.prompt).toBe(ASK);
    expect(req.attachments?.[0]).toMatchObject({ name: "tb.csv", uploadId: up.id, text: tb });
    expect(withTemplate(req)).toContain("1000 Cash");
    expect(earlier).toContain(`User asked: ${ASK}`);
    expect(earlier).toContain(`upload id: ${up.id}`);
    expect(events.some((e) => e.type === "status" && e.text.includes("previous request again, with tb.csv"))).toBe(true);
  });

  it("uses the live conversation's last request without sending its files twice", () => {
    const session = getSession();
    session.messages.push({ role: "user", content: ASK }, { role: "assistant", content: "Pack" });
    session.last = { prompt: ASK, attachments: [{ name: "tb.csv", text: "x" }] };
    const { req, earlier } = resolveFollowUp({ prompt: "same but for Q3" }, session, collect().emit);
    expect(req.prompt).toContain(ASK);
    expect(req.prompt).toContain("same but for Q3");
    expect(req.attachments).toBeUndefined();
    expect(earlier).toBe("");
    expect(session.last?.attachments?.[0].name).toBe("tb.csv");
  });

  it("leaves a new request as it is", () => {
    const { req, earlier } = resolveFollowUp({ prompt: ASK, history: [{ prompt: "What is IFRS 17?" }] }, getSession(), collect().emit);
    expect(req.prompt).toBe(ASK);
    expect(earlier).toContain("What is IFRS 17?");
  });
});

describe("the chat's earlier turns from the console", () => {
  it("sends finished turns with their files and a short answer, oldest first", () => {
    const done = (prompt: string, over: Partial<Run> = {}): Run => ({ ...newRun(prompt, "Rudra", "orchestrate"), state: "done", ...over });
    const turns = priorTurns([
      done(ASK, { text: "x".repeat(5000), files: [{ name: "tb.csv", uploadId: "11111111-1111-1111-1111-111111111111" }] }),
      { ...newRun("still running", "Rudra", "orchestrate") },
    ]);
    expect(turns).toHaveLength(1);
    expect(turns![0].answer).toHaveLength(MAX_PRIOR_ANSWER_CHARS);
    expect(turns![0].attachments?.[0].name).toBe("tb.csv");
    expect(priorTurns([])).toBeUndefined();
    expect(priorTurnsBlock(undefined)).toBe("");
  });
});
