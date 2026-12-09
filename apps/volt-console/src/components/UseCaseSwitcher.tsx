import { useEffect, useRef } from "react";
import type { UseCase } from "../../shared/useCases";

/**
 * The top bar's engagement and use case switcher (wireframes v2): one control says whose story is on screen. The
 * engagement is the console project (its chats, files and memory); the use case drives every screen and the demo bar.
 */
export function UseCaseSwitcher({ engagements, engagementId, onEngagement, useCases, useCaseId, onUseCase }: {
  engagements: { id: string; name: string }[];
  engagementId: string;
  onEngagement: (id: string) => void;
  useCases: UseCase[];
  useCaseId: string;
  onUseCase: (id: string) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const engagement = engagements.find((e) => e.id === engagementId)?.name ?? "General";
  const useCase = useCases.find((u) => u.id === useCaseId) ?? useCases[0];
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (el?.open && (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !el.contains(e.target as Node))) el.open = false;
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const pick = (fn: () => void) => () => {
    fn();
    if (ref.current) ref.current.open = false;
  };
  return (
    <details className="uc-switch" ref={ref}>
      <summary aria-label={`Engagement ${engagement}, use case ${useCase.name}. Change`}>
        <b>{engagement}</b>
        <span className="uc-sep">·</span>
        <span>{useCase.name}</span>
        <span aria-hidden="true">▾</span>
      </summary>
      <div className="uc-pop" role="group" aria-label="Engagement and use case">
        <div className="uc-h">Engagement</div>
        {engagements.map((e) => (
          <button key={e.id} className={e.id === engagementId ? "on" : ""} aria-pressed={e.id === engagementId} onClick={pick(() => onEngagement(e.id))}>
            {e.name}
          </button>
        ))}
        <button className="uc-new" onClick={pick(() => onEngagement("new"))}>+ New engagement…</button>
        <div className="uc-h">Use case</div>
        {useCases.map((u) => (
          <button key={u.id} className={u.id === useCase.id ? "on" : ""} aria-pressed={u.id === useCase.id} onClick={pick(() => onUseCase(u.id))}>
            {u.name}
            <span className="uc-meta">{u.steps.length} demo steps</span>
          </button>
        ))}
      </div>
    </details>
  );
}
