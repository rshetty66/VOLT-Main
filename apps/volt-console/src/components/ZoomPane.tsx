import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IDENTITY, fit, pct, step, wheelFactor, zoomAt, type View } from "../../shared/zoom";

/**
 * Wraps any diagram with zoom in, zoom out, fit and reset buttons, wheel or pinch zoom, and drag to pan
 * (Rakesh 2026-12-12). Clicks on the diagram still work: a drag only starts after the pointer moves 4px, and
 * the click that ends a drag is swallowed. Keyboard: + / - / 0 (reset) / F (fit) while the pane has focus.
 */
export function ZoomPane({ children, label, className = "", initial = "reset" }: { children: ReactNode; label: string; className?: string; initial?: "reset" | "fit" }) {
  const pane = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<View>(IDENTITY);
  const view = useRef(v);
  view.current = v;
  const drag = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);
  const swallow = useRef(false);

  const size = () => {
    const r = pane.current?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0, left: r?.left ?? 0, top: r?.top ?? 0 };
  };
  const doFit = useCallback(() => {
    // Measure the diagram itself (offset sizes ignore the current transform), not the stretched wrapper.
    const el = (body.current?.firstElementChild as HTMLElement | null) ?? body.current;
    const w = pane.current?.clientWidth ?? 0;
    const h = pane.current?.clientHeight ?? 0;
    if (!el) return;
    const k = fit(el.offsetWidth, el.offsetHeight, w, h);
    // Fit never enlarges past 1:1 and keeps the diagram at the top left when it already fits.
    setV(k.k >= 1 ? IDENTITY : { ...k, y: 0, x: Math.max(0, k.x) });
  }, []);
  const reset = () => setV(IDENTITY);
  const zoom = (dir: 1 | -1) => {
    const { w, h } = size();
    setV((cur) => step(cur, dir, w, h));
  };

  useEffect(() => {
    if (initial === "fit") doFit();
  }, [initial, doFit]);

  // Non-passive wheel listener so the page does not scroll while zooming the diagram.
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { left, top } = size();
      const cur = view.current;
      setV(zoomAt(cur, cur.k * wheelFactor(e.deltaY, e.deltaMode), e.clientX - left, e.clientY - top));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".zp-ctl")) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.current.k };
      drag.current = null;
      return;
    }
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: view.current.x, oy: view.current.y, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      const { left, top } = size();
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      setV(zoomAt(view.current, (pinch.current.k * d) / pinch.current.d, (a.x + b.x) / 2 - left, (a.y + b.y) / 2 - top));
      return;
    }
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    if (!g.moved) {
      g.moved = true;
      pane.current?.setPointerCapture?.(e.pointerId);
    }
    setV((cur) => ({ ...cur, x: g.ox + dx, y: g.oy + dy }));
  };
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) {
      swallow.current = drag.current.moved;
      drag.current = null;
    }
  };
  const click = (e: React.MouseEvent) => {
    if (swallow.current) {
      e.stopPropagation();
      e.preventDefault();
      swallow.current = false;
    }
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.target !== pane.current) return;
    if (e.key === "+" || e.key === "=") zoom(1);
    else if (e.key === "-") zoom(-1);
    else if (e.key === "0") reset();
    else if (e.key === "f" || e.key === "F") doFit();
    else return;
    e.preventDefault();
  };
  const zoomed = v.k !== 1 || v.x !== 0 || v.y !== 0;

  return (
    <div
      ref={pane}
      className={`zp${zoomed ? " is-zoomed" : ""} ${className}`}
      role="group"
      aria-label={`${label}. Zoom with the buttons, the mouse wheel or a pinch; drag to pan.`}
      tabIndex={0}
      onKeyDown={key}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={click}
    >
      <div ref={body} className="zp-body" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})` }}>
        {children}
      </div>
      <div className="zp-ctl" role="toolbar" aria-label="Zoom">
        <button type="button" onClick={() => zoom(1)} aria-label="Zoom in" title="Zoom in (+)">+</button>
        <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out" title="Zoom out (-)">−</button>
        <button type="button" onClick={doFit} aria-label="Fit to view" title="Fit (F)">Fit</button>
        <button type="button" onClick={reset} aria-label="Reset zoom" title="Reset (0)" disabled={!zoomed}>1:1</button>
        <output aria-live="polite" className="bd-num">{pct(v)}</output>
      </div>
    </div>
  );
}
