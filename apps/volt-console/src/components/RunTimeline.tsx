import { useEffect, useState } from "react";

/**
 * Orchestration: a finished run as a timeline the consultant can step through in front of a client.
 *
 *   step     one step forward or back; the current step shows who did it and what it was given
 *   rewind   drag the slider back: later steps dim, so the room sees the run as it stood at that point
 *   play     replays the run one step at a time
 *   rerun    asks the agents again with the same prompt (a new version of the answer; nothing is overwritten)
 *
 * Steps come from the run's own activity, in the order the lead and each specialist recorded them. Nothing here
 * calls a model; a rerun is the only action that does, and it is the existing regenerate.
 */
export type Step = { id: string; who: string; text: string; detail?: string; bad: boolean; pending: boolean };

/** Keep the cursor on a real step: 0 when there are none, otherwise between the first and the last. */
export function clampCursor(cursor: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(0, Math.round(cursor)), count - 1);
}

/** Where each step stands against the cursor: already done, the one on screen, or still to come. */
export function stepState(index: number, cursor: number): "past" | "now" | "later" {
  return index < cursor ? "past" : index === cursor ? "now" : "later";
}

const PLAY_MS = 700;

export function RunTimeline({ steps, onRerun }: { steps: Step[]; onRerun?: () => void }) {
  const last = steps.length - 1;
  const [cursor, setCursor] = useState(last);
  const [playing, setPlaying] = useState(false);
  // A running run keeps adding steps: follow the newest unless the user has rewound.
  const [followed, setFollowed] = useState(steps.length);
  useEffect(() => {
    if (steps.length !== followed) {
      if (cursor >= followed - 1) setCursor(last);
      setFollowed(steps.length);
    }
  }, [steps.length, followed, cursor, last]);
  useEffect(() => {
    if (!playing) return;
    if (cursor >= last) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setCursor((c) => clampCursor(c + 1, steps.length)), PLAY_MS);
    return () => clearTimeout(t);
  }, [playing, cursor, last, steps.length]);

  if (!steps.length) return null;
  const at = clampCursor(cursor, steps.length);
  const now = steps[at];
  const go = (n: number) => {
    setPlaying(false);
    setCursor(clampCursor(n, steps.length));
  };
  const play = () => {
    if (at >= last) setCursor(0);
    setPlaying((p) => !p);
  };

  return (
    <div className="rt" aria-label="Run timeline">
      <div className="rt-bar">
        <button className="btn ghost sm" onClick={() => go(0)} disabled={at === 0} aria-label="Rewind to the first step">|&lt;</button>
        <button className="btn ghost sm" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Step back">&lt;</button>
        <button className="btn sm" onClick={play} aria-pressed={playing}>{playing ? "Pause" : at >= last ? "Replay" : "Play"}</button>
        <button className="btn ghost sm" onClick={() => go(at + 1)} disabled={at >= last} aria-label="Step forward">&gt;</button>
        <input
          type="range"
          min={0}
          max={last}
          value={at}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Rewind the run"
          aria-valuetext={`Step ${at + 1} of ${steps.length}`}
        />
        <span className="micro">Step {at + 1} of {steps.length}</span>
        {onRerun && (
          <button className="btn ghost sm" onClick={onRerun} title="Ask the agents again with the same prompt. The answer becomes a new version.">
            Rerun
          </button>
        )}
      </div>
      <div className="rt-now" role="status">
        <b>{now.who}</b> {now.text}
        {now.bad && <span className="rt-flag">failed</span>}
        {now.pending && <span className="muted"> · still working</span>}
        {now.detail && <div className="muted rt-detail">{now.detail.slice(0, 280)}</div>}
      </div>
      <ol className="rt-list">
        {steps.map((st, i) => (
          <li key={st.id} className={`${stepState(i, at)}${st.bad ? " bad" : ""}`}>
            <button className="link-btn" onClick={() => go(i)} aria-current={i === at ? "step" : undefined}>
              <span className="rt-n">{i + 1}</span>
              <b>{st.who}</b> {st.text}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
