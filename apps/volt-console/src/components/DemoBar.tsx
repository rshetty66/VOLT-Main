import type { UseCase } from "../../shared/useCases";

/**
 * The demo bar: the use case's story as numbered steps across the four pillars, docked along the bottom of every
 * screen (wireframes v2). Clicking a step, or Back and Next, opens that screen at the right tab, and the step's line
 * says what to tell the client. `at` is null until the demo starts: no step is lit and Next starts at step 1.
 */
export function DemoBar({ useCase, at, onGo, onClose }: { useCase: UseCase; at: number | null; onGo: (i: number) => void; onClose: () => void }) {
  const steps = useCase.steps;
  const step = at === null ? null : steps[Math.min(Math.max(at, 0), steps.length - 1)];
  return (
    <div className="demo-bar" role="navigation" aria-label={`Demo: ${useCase.name}`}>
      <b className="demo-name">Demo</b>
      <ol className="demo-steps">
        {steps.map((s, i) => (
          <li key={s.id}>
            <button className={i === at ? "on" : at !== null && i < at ? "done" : ""} aria-current={i === at ? "step" : undefined} onClick={() => onGo(i)} title={s.say}>
              <span>{i + 1}</span> {s.label}
            </button>
          </li>
        ))}
      </ol>
      <div className="demo-say" aria-live="polite">{step ? step.say : `${useCase.name}: ${steps.length} steps. Press Next to start.`}</div>
      {at !== null && (
        <button className="btn ghost sm" onClick={onClose} aria-label="End the demo">End</button>
      )}
      <button className="btn ghost sm" onClick={() => onGo((at ?? 0) - 1)} disabled={at === null || at <= 0} aria-label="Previous step">◀</button>
      <button className="btn primary sm" onClick={() => onGo(at === null ? 0 : at + 1)} disabled={at !== null && at >= steps.length - 1}>{at === null ? "Start ▶" : "Next ▶"}</button>
    </div>
  );
}
