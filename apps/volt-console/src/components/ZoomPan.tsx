import { useRef, useState, type ReactNode } from "react";

/**
 * Zoom in / out / reset / fit and drag-to-pan for any diagram (Rakesh's rule, 2026-12-12: every diagram has them).
 * The children are drawn at their natural size; the wrapper scales and moves them, so the diagram itself stays simple.
 */
export function ZoomPan({ children, label, className = "" }: { children: ReactNode; label: string; className?: string }) {
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const zoom = (f: number) => setView((v) => ({ ...v, k: Math.min(4, Math.max(0.4, +(v.k * f).toFixed(3))) }));
  const fit = () => {
    const b = box.current, c = inner.current;
    if (!b || !c) return setView({ k: 1, x: 0, y: 0 });
    const k = Math.min(b.clientWidth / c.scrollWidth, b.clientHeight / c.scrollHeight, 4);
    setView({ k: +k.toFixed(3), x: 0, y: 0 });
  };
  return (
    <div className={`zp ${className}`}>
      <div className="zp-tools" role="toolbar" aria-label={`${label}: zoom`}>
        <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out" title="Zoom out">−</button>
        <button type="button" onClick={() => setView({ k: 1, x: 0, y: 0 })} aria-label="Reset" title="Reset">⟲</button>
        <button type="button" onClick={fit} aria-label="Fit" title="Fit">⤢</button>
      </div>
      <div
        ref={box}
        className="zp-box"
        role="img"
        aria-label={label}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; (e.target as Element).setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })); }}
        onPointerUp={() => { drag.current = null; }}
        onPointerLeave={() => { drag.current = null; }}
      >
        <div ref={inner} className="zp-inner" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>{children}</div>
      </div>
    </div>
  );
}
