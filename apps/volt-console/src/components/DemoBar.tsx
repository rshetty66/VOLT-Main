import type { UseCase } from "../../shared/useCases";

/**
 * The demo bar: the use case's story as numbered steps across the four pillars. Clicking a step, or Back and Next,
 * opens that screen at the right tab; the line under the steps is what to say. Close hides the bar.
 */
export function DemoBar({ useCase, at, onGo, onClose }: { useCase: UseCase; at: number; onGo: (i: number) => void; onClose: () => void }) {
  const steps = useCase.steps;
  const step = steps[Math.min(Math.max(at, 0), steps.length - 1)];
  return (
    <div className="demo-bar" role="navigation" aria-label={`Demo: ${useCase.name}`}>
      <div className="demo-row">
        <b className="demo-name">{useCase.name}</b>
        <ol className="demo-steps">
          {steps.map((s, i) => (
            <li key={s.id}>
              <button className={i === at ? "on" : i < at ? "done" : ""} aria-current={i === at ? "step" : undefined} onClick={() => onGo(i)}>
                <span>{i + 1}</span> {s.label}
              </button>
            </li>
          ))}
        </ol>
        <button className="btn ghost sm" onClick={() => onGo(at - 1)} disabled={at <= 0}>Back</button>
        <button className="btn sm" onClick={() => onGo(at + 1)} disabled={at >= steps.length - 1}>Next</button>
        <button className="btn ghost sm" onClick={onClose} aria-label="Close the demo bar">Close</button>
      </div>
      <div className="demo-say">{step.say}</div>
    </div>
  );
}
