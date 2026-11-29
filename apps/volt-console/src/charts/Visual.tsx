import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { LIGHT, screenPalette, type Palette } from "./palette";
import { renderMermaid } from "./mermaid";
import { archSpecResult, parseChartSpec, parseProcessSpec } from "../../shared/viz";
import { processSvg } from "./specProcess";
import { archSvg } from "./specArch";
import { viewSvg } from "./specViews";
import { parseView } from "../../shared/views";
import { specSvg } from "./specChart";
import { voltFileName, downloadBlob, downloadText, svgToPng } from "../download";
import { chartGif } from "./gif";
import { installViz } from "./vizScript";
import type { ChartSpec, ProcessSpec } from "../../shared/viz";

/** Light-palette SVG markup for a chart, used by every download. */
export async function chartSvg(render: (p: Palette) => ReactElement): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(render(LIGHT));
}

export function DownloadButtons({ name, svg, gif, onReplay }: { name: string; svg: () => Promise<string>; gif?: () => Promise<Blob>; onReplay?: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (kind: "svg" | "png" | "gif") => {
    setBusy(true);
    try {
      if (kind === "gif" && gif) return downloadBlob(voltFileName(name, "gif"), await gif());
      const markup = await svg();
      if (kind === "svg") downloadText(voltFileName(name, "svg", markup), markup, "image/svg+xml");
      else downloadBlob(voltFileName(name, "png", markup), await svgToPng(markup, 2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="visual-actions">
      {onReplay && <button className="btn ghost sm" onClick={onReplay} aria-label={`Replay ${name} animation`}>Replay</button>}
      <button className="btn ghost sm" disabled={busy} onClick={() => run("svg")} aria-label={`Download ${name} as SVG`}>SVG</button>
      <button className="btn ghost sm" disabled={busy} onClick={() => run("png")} aria-label={`Download ${name} as PNG`}>PNG</button>
      {gif && <button className="btn ghost sm" disabled={busy} onClick={() => run("gif")} aria-label={`Download ${name} as an animated GIF`} title="Animated, for slides and email">GIF</button>}
    </div>
  );
}

/** A chart on screen (in the console's theme) with SVG and PNG downloads (light). */
export function ChartFrame({ name, render }: { name: string; render: (p: Palette) => ReactElement }) {
  const [ref, reveal] = useReveal<HTMLElement>();
  return (
    <figure ref={ref} className={`visual ${reveal}`}>
      {render(screenPalette())}
      <DownloadButtons name={name} svg={() => chartSvg(render)} />
    </figure>
  );
}

/** A ```mermaid block from agent output, rendered as a diagram. Falls back to the source if it does not parse. */
export function MermaidDiagram({ code }: { code: string }) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [ref, reveal] = useReveal<HTMLElement>(!!svg);
  const mode = screenPalette() === LIGHT ? "default" : "dark";
  useEffect(() => {
    let live = true;
    // Wait for the block to stop changing: agent output streams in, and a half-written diagram does not parse.
    const t = setTimeout(() => {
      renderMermaid(code, mode).then(
        (s) => live && (setSvg(s), setError("")),
        (e) => live && setError(String(e?.message ?? e)),
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [code, mode]);

  if (error)
    return (
      <figure className="visual">
        <pre><code>{code}</code></pre>
        <figcaption className="muted" style={{ fontSize: "var(--fs-2)" }}>Diagram could not be drawn: {error.split("\n")[0]}</figcaption>
      </figure>
    );
  return (
    <figure ref={ref} className={`visual mermaid ${reveal}`}>
      {svg ? <div className="mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} /> : <span className="muted"><span className="spinner" /> drawing diagram</span>}
      {svg && <DownloadButtons name="diagram" svg={() => renderMermaid(code, "default")} />}
    </figure>
  );
}

/**
 * Wipes a chart or diagram in the first time it scrolls into view. Without IntersectionObserver it shows at once, so
 * nothing stays hidden; with reduced motion the CSS only fades it.
 */
function useReveal<T extends HTMLElement>(ready = true): [React.RefObject<T | null>, string] {
  const ref = useRef<T>(null);
  const [cls, setCls] = useState("");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!ready || !el || typeof IntersectionObserver !== "function") return;
    setCls("reveal-wait");
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setCls("reveal-in");
      io.disconnect();
    });
    io.observe(el);
    return () => {
      io.disconnect();
      setCls("");
    };
  }, [ready]);
  return [ref, cls];
}

/** Length of a chart's entrance: one authored moment, within Impeccable's 500 to 800 ms for a focal entrance. */
const ENTRANCE_MS = 800;

/**
 * Plays a chart's entrance once, the first time it is drawn: returns the progress (0 to 1) to draw at. The chart is
 * fully drawn by default and on any interruption, so it never stays hidden; with reduced motion it only fades (CSS).
 * It waits until the chart scrolls into view, so a chart drawn below the fold still animates when the reader gets there.
 */
function useEntrance(key: string | null, el: React.RefObject<HTMLElement | null>): number {
  const [t, setT] = useState(1);
  const played = useRef(false);
  useLayoutEffect(() => {
    if (!key || played.current) return;
    played.current = true;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const play = () => {
      const start = performance.now();
      const step = (now: number) => {
        const x = Math.min(1, (now - start) / ENTRANCE_MS);
        setT(x);
        if (x < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    setT(0);
    let io: IntersectionObserver | undefined;
    if (el.current && typeof IntersectionObserver === "function") {
      io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        io?.disconnect();
        play();
      });
      io.observe(el.current);
    } else play();
    return () => {
      io?.disconnect();
      cancelAnimationFrame(raf);
      played.current = false;
      setT(1);
    };
  }, [key]);
  return t;
}

/** A ```chart block from agent output: a data chart drawn from its JSON. Shows the source until the JSON is complete. */
export function SpecChart({ code }: { code: string }) {
  const [spec, setSpec] = useState(() => parseChartSpec(code));
  const [waited, setWaited] = useState(false);
  const [replay, setReplay] = useState(0);
  const fig = useRef<HTMLElement>(null);
  const t = useEntrance(spec ? `${spec.title}${spec.type}${replay}` : null, fig);
  useEffect(() => {
    // Agent output streams in: wait for the block to stop changing before judging it.
    const t = setTimeout(() => {
      setSpec(parseChartSpec(code));
      setWaited(true);
    }, 300);
    return () => clearTimeout(t);
  }, [code]);
  if (!spec)
    return waited ? (
      <figure className="visual">
        <pre><code>{code}</code></pre>
        <figcaption className="muted" style={{ fontSize: "var(--fs-2)" }}>Chart could not be drawn: the data is not valid.</figcaption>
      </figure>
    ) : (
      <span className="muted"><span className="spinner" /> drawing chart</span>
    );
  return (
    <figure ref={fig} className="visual spec-chart">
      <ChartHost spec={spec} svg={specSvg(spec, screenPalette(), { t, interactive: true })} />
      <DownloadButtons name={spec.title || "chart"} svg={async () => specSvg(spec, LIGHT)} gif={() => chartGif((f) => specSvg(spec, LIGHT, { t: f }))} onReplay={() => setReplay((n) => n + 1)} />
    </figure>
  );
}

/** A ```taxonomy or ```lifecycle block from agent output: the process taxonomy or a product lifecycle view. */
export function SpecView({ kind, code }: { kind: string; code: string }) {
  const [spec, setSpec] = useState(() => parseView(kind, code));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setSpec(parseView(kind, code));
      setWaited(true);
    }, 300);
    return () => clearTimeout(t);
  }, [kind, code]);
  if (!spec)
    return waited ? (
      <figure className="visual">
        <pre><code>{code}</code></pre>
        <figcaption className="muted" style={{ fontSize: "var(--fs-2)" }}>This view could not be drawn: the data is not valid.</figcaption>
      </figure>
    ) : (
      <span className="muted"><span className="spinner" /> drawing {kind}</span>
    );
  return (
    <figure className="visual spec-arch">
      <div className="mermaid-svg" dangerouslySetInnerHTML={{ __html: viewSvg(spec, screenPalette()) }} />
      <DownloadButtons name={spec.spec.title || kind} svg={async () => viewSvg(spec, LIGHT)} />
    </figure>
  );
}

/** An ```architecture block from agent output: an architecture option drawn as a 3D layered stack. */
export function SpecArchitecture({ code }: { code: string }) {
  const [result, setResult] = useState(() => archSpecResult(code));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setResult(archSpecResult(code));
      setWaited(true);
    }, 300);
    return () => clearTimeout(t);
  }, [code]);
  const spec = "spec" in result ? result.spec : null;
  if (!spec)
    return waited ? (
      <figure className="visual">
        <figcaption className="muted" style={{ fontSize: "var(--fs-2)" }}>Architecture could not be drawn: {"error" in result ? result.error : "the data is not valid"}. Rerun the answer to redraw it; the raw data is below.</figcaption>
        <details><summary className="muted">Show the data</summary><pre><code>{code}</code></pre></details>
      </figure>
    ) : (
      <span className="muted"><span className="spinner" /> drawing architecture</span>
    );
  return (
    <figure className="visual spec-arch">
      <div className="mermaid-svg" dangerouslySetInnerHTML={{ __html: archSvg(spec, screenPalette()) }} />
      <DownloadButtons name={spec.title || "architecture"} svg={async () => archSvg(spec, LIGHT)} />
    </figure>
  );
}

/** A ```process block from agent output: a process flow drawn as swimlanes. Hover a step for its detail. */
export function SpecProcess({ code }: { code: string }) {
  const [spec, setSpec] = useState(() => parseProcessSpec(code));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setSpec(parseProcessSpec(code));
      setWaited(true);
    }, 300);
    return () => clearTimeout(t);
  }, [code]);
  if (!spec)
    return waited ? (
      <figure className="visual">
        <pre><code>{code}</code></pre>
        <figcaption className="muted" style={{ fontSize: "var(--fs-2)" }}>Process flow could not be drawn: the data is not valid.</figcaption>
      </figure>
    ) : (
      <span className="muted"><span className="spinner" /> drawing process flow</span>
    );
  return (
    <figure className="visual spec-process">
      <FlowHost spec={spec} svg={processSvg(spec, screenPalette())} />
      <DownloadButtons name={spec.title || "process"} svg={async () => processSvg(spec, LIGHT)} />
    </figure>
  );
}

/**
 * The SVG of a chart with the shared interaction script (vizScript.ts) attached: tooltips, legend toggles, focus, a
 * data table and drill-down, the same as in the HTML deliverable. Keyed by the spec, so a new answer rewires it.
 */
function ChartHost({ spec, svg }: { spec: ChartSpec; svg: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(spec);
  useEffect(() => {
    if (ref.current) installViz()?.chart(ref.current, spec, { render: (s) => specSvg(s as ChartSpec, screenPalette(), { interactive: true }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div key={key} ref={ref} className="vv-host">
      <div className="mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

/** A process flow with the walkthrough, travelling hand-offs, lane focus and pain-point filter of the HTML deliverable. */
function FlowHost({ spec, svg }: { spec: ProcessSpec; svg: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(spec);
  useEffect(() => {
    if (ref.current) installViz()?.flow(ref.current, flowSteps(spec));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div key={key} ref={ref} className="vv-host flow-host">
      <div className="mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

/** What the walkthrough shows for each step. */
export const flowSteps = (spec: ProcessSpec) =>
  spec.steps.map((st, i) => ({
    receives: handOffs(spec, i, "in"),
    handsOff: handOffs(spec, i, "out"),
    name: st.name, lane: spec.lanes[st.lane], stage: spec.stages[st.stage], system: st.system, control: st.control, owner: st.owner, duration: st.duration, status: st.status, issue: st.issue, detail: st.detail, pcf: st.pcf }));

/** A step's hand-offs in one direction, for the walkthrough panel: "trial balance from 10. Prepare entity trial balance". */
function handOffs(spec: ProcessSpec, i: number, dir: "in" | "out"): string | undefined {
  const items = spec.links
    .filter((l) => (dir === "in" ? l.to : l.from) === i)
    .map((l) => {
      const other = dir === "in" ? l.from : l.to;
      const who = `${other + 1}. ${spec.steps[other].name}`;
      return l.label ? `${l.label} ${dir === "in" ? "from" : "to"} ${who}` : who;
    });
  return items.length ? items.join("; ") : undefined;
}
