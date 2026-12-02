/** The tech view in 3D, in the spirit of a cloud-architecture diagram tool: the same layers and
 * wiring as the flat view, laid out as slabs along one axis, nodes as solid blocks, the wiring as
 * arcs with pulses travelling along them. Drag to orbit, scroll to zoom, click a node to hand a
 * grounded question to the assistant. Rendered with three.js through @react-three/fiber, loaded
 * lazily so the 3D bundle only downloads when the view is opened. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { type TechLayer } from "../designerView";

const PALETTE = ["#2AB3A6", "#EB8C00", "#B07A00", "#9C2F45", "#4A7EBB", "#7A5FA0"];

interface NodeSpot { id: string; pos: [number, number, number]; layer: number; title: string; role: string;
  system?: string; flows: string; }

const NODE_W = 3.0, NODE_H = 0.95, NODE_D = 1.9, LAYER_GAP = 11;

/** Text rendered into a canvas texture - keeps labels offline (no font fetch) and crisp enough. */
function labelTexture(text: string, sub?: string): { tex: THREE.CanvasTexture; w: number; h: number } {
  const lines = [text, ...(sub ? [sub] : [])];
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = "600 30px 'Segoe UI', system-ui, sans-serif";
  const main = lines[0];
  const mainW = ctx.measureText(main).width;
  ctx.font = "400 22px 'Segoe UI', system-ui, sans-serif";
  const subW = sub ? ctx.measureText(sub).width : 0;
  const w = Math.ceil(Math.max(mainW, subW) + 28);
  const h = sub ? 84 : 52;
  c.width = w; c.height = h;
  ctx.fillStyle = "rgba(16,13,10,0.82)";
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, 9); ctx.fill();
  ctx.strokeStyle = "rgba(235,140,0,0.55)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#F5EFE6"; ctx.textBaseline = "top";
  ctx.font = "600 30px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(main, 14, sub ? 8 : 13, w - 24);
  if (sub) {
    ctx.font = "400 22px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#B9AFA2";
    ctx.fillText(sub, 14, 46, w - 24);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, w: w / 42, h: h / 42 };
}

/** Orbit rig: drag rotates around the scene centre, the wheel dollies. No OrbitControls import -
 * the wrapper div owns the pointer state so node clicks still pass through the raycaster. */
function Rig({ dist0 }: { dist0: number }) {
  const { camera, gl } = useThree();
  const st = useRef({ az: 0.72, pol: 1.02, dist: dist0, down: false, px: 0, py: 0 });
  useEffect(() => {
    const el = gl.domElement;
    const s = st.current;
    const down = (e: PointerEvent) => { s.down = true; s.px = e.clientX; s.py = e.clientY; };
    const move = (e: PointerEvent) => {
      if (!s.down) return;
      s.az -= (e.clientX - s.px) * 0.005;
      s.pol = Math.min(1.42, Math.max(0.22, s.pol - (e.clientY - s.py) * 0.004));
      s.px = e.clientX; s.py = e.clientY;
    };
    const up = () => { s.down = false; };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      s.dist = Math.min(90, Math.max(14, s.dist + e.deltaY * 0.03));
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [gl]);
  useFrame(() => {
    const { az, pol, dist } = st.current;
    camera.position.set(dist * Math.sin(pol) * Math.sin(az), 2.2 + dist * Math.cos(pol),
                        dist * Math.sin(pol) * Math.cos(az));
    camera.lookAt(0, 1.4, 0);
  });
  return null;
}

/** Pulses travelling along the wiring arcs - the accounting/risk flow made visible. */
function Pulses({ curves, color, active }: { curves: THREE.QuadraticBezierCurve3[]; color: string; active: boolean }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!active) return;
    t.current += dt * 0.14;
    curves.forEach((c, i) => {
      const m = refs.current[i];
      if (!m) return;
      m.position.copy(c.getPoint((t.current + i * 0.17) % 1));
    });
  });
  return (
    <>
      {curves.map((c, i) => (
        <mesh key={i} ref={(r) => { refs.current[i] = r; }} visible={active}>
          <sphereGeometry args={[0.16, 10, 10]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </>
  );
}

function NodeBlock({ spot, dim, tint, onAsk }: {
  spot: NodeSpot; dim: boolean; tint: string; onAsk: (q: string) => void;
}) {
  const [hover, setHover] = useState(false);
  const label = useMemo(() => labelTexture(spot.title, spot.system ?? spot.role.split(".")[0]), [spot]);
  useEffect(() => () => label.tex.dispose(), [label]);
  return (
    <group position={spot.pos}
           onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = "pointer"; }}
           onPointerOut={() => { setHover(false); document.body.style.cursor = "auto"; }}
           onClick={(e) => {
             e.stopPropagation();
             onAsk(`In the target architecture, what does "${spot.title}" do${spot.system ? ` (${spot.system})` : ""}, which datasets does it read and write, and which controls sit on it?`);
           }}>
      <mesh position={[0, NODE_H / 2, 0]}>
        <boxGeometry args={[NODE_W, NODE_H, NODE_D]} />
        <meshStandardMaterial color={hover ? "#FFB84D" : tint} transparent opacity={dim ? 0.14 : 0.9}
                              emissive={hover ? "#EB8C00" : "#000000"} emissiveIntensity={hover ? 0.45 : 0}
                              roughness={0.55} metalness={0.1} />
      </mesh>
      <sprite position={[0, 1.18 + label.h / 2, 0]} scale={[label.w, label.h, 1]}>
        <spriteMaterial map={label.tex} transparent opacity={dim ? 0.25 : 1} depthWrite={false} />
      </sprite>
    </group>
  );
}

export default function Designer3D({ layers, wiring, flow, onAsk }: {
  layers: TechLayer[];
  wiring: [string, string, string][];
  flow: "all" | "a" | "r";
  onAsk: (q: string) => void;
}) {
  const visible = (flows: string) => flow === "all" || flows.includes(flow);

  const spots = useMemo<NodeSpot[]>(() => {
    const out: NodeSpot[] = [];
    const n = layers.length;
    layers.forEach((layer, li) => {
      const lx = li * LAYER_GAP - ((n - 1) * LAYER_GAP) / 2;
      const count = layer.nodes.length;
      const rows = Math.ceil(count / 2);
      layer.nodes.forEach((node, ni) => {
        const row = Math.floor(ni / 2), col = ni % 2;
        const nx = lx + (row - (rows - 1) / 2) * (NODE_W + 0.7);
        const nz = (col - 0.5) * (NODE_D + 1.5);
        out.push({ id: node.id, pos: [nx, 0, nz], layer: li, title: node.title, role: node.role,
                   system: node.system, flows: node.flows });
      });
    });
    return out;
  }, [layers]);

  const byId = useMemo(() => new Map(spots.map((s) => [s.id, s])), [spots]);

  const layerSlabs = useMemo(() => layers.map((layer, li) => {
    const n = layers.length;
    const lx = li * LAYER_GAP - ((n - 1) * LAYER_GAP) / 2;
    const rows = Math.ceil(layer.nodes.length / 2);
    const w = Math.max(2, rows) * (NODE_W + 0.7) + 1.2;
    const d = 2 * (NODE_D + 1.5) + 1.4;
    const label = labelTexture(layer.title.toUpperCase(), layer.control);
    return { layer, lx, w, d, tint: PALETTE[li % PALETTE.length], label };
  }), [layers]);

  const edges = useMemo(() => wiring
    .map(([a, b, label]) => {
      const A = byId.get(a), B = byId.get(b);
      if (!A || !B) return null;
      const from = new THREE.Vector3(A.pos[0], 1.0, A.pos[2]);
      const to = new THREE.Vector3(B.pos[0], 1.0, B.pos[2]);
      const lift = Math.max(2.2, from.distanceTo(to) * 0.22);
      const mid = from.clone().add(to).multiplyScalar(0.5).add(new THREE.Vector3(0, lift, 0));
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const on = visible(A.flows) && visible(B.flows);
      return { curve, on, a: A.flows, b: B.flows };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null), [byId, wiring, flow]);

  const lineObjs = useMemo(() => edges.map((e) => {
    const g = new THREE.BufferGeometry().setFromPoints(e.curve.getPoints(28));
    const m = new THREE.LineBasicMaterial({ color: "#7FD1C8", transparent: true,
                                            opacity: e.on ? 0.38 : 0.07 });
    return new THREE.Line(g, m);
  }), [edges]);
  useEffect(() => () => lineObjs.forEach((l) => { l.geometry.dispose(); (l.material as THREE.Material).dispose(); }),
    [lineObjs]);

  const pulseCurves = useMemo(() => edges.filter((e) => e.on).slice(0, 14).map((e) => e.curve), [edges]);

  useEffect(() => () => layerSlabs.forEach((s) => s.label.tex.dispose()), [layerSlabs]);

  const dist0 = Math.max(26, layers.length * LAYER_GAP * 0.95);

  return (
    <div>
      <div style={{ position: "relative", height: 440, borderRadius: 10, overflow: "hidden",
                    border: "1px solid var(--line)", background: "radial-gradient(ellipse at 50% 30%, #1A1512 0%, #100D0A 70%)" }}>
        <Canvas camera={{ fov: 46, near: 0.1, far: 400, position: [0, 18, dist0] }}
                gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
          <Rig dist0={dist0} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[12, 24, 10]} intensity={1.1} />
          <gridHelper args={[140, 28, "#3A342C", "#241F1A"]} position={[0, -0.35, 0]} />
          {layerSlabs.map((s) => (
            <group key={s.layer.id} position={[s.lx, 0, 0]}>
              <mesh position={[0, -0.12, 0]}>
                <boxGeometry args={[s.w, 0.22, s.d]} />
                <meshStandardMaterial color={s.tint} transparent opacity={0.16} roughness={0.9} />
              </mesh>
              <mesh position={[0, -0.005, 0]}>
                <boxGeometry args={[s.w, 0.01, s.d]} />
                <meshBasicMaterial color={s.tint} transparent opacity={0.5} />
              </mesh>
              <sprite position={[0, 1.9 + s.label.h / 2, s.d / 2 + 1.4]} scale={[s.label.w, s.label.h, 1]}>
                <spriteMaterial map={s.label.tex} transparent depthWrite={false} />
              </sprite>
            </group>
          ))}
          {lineObjs.map((l, i) => <primitive key={i} object={l} />)}
          <Pulses curves={pulseCurves} color="#7FD1C8" active={pulseCurves.length > 0} />
          {spots.map((s) => (
            <NodeBlock key={s.id} spot={s} dim={!visible(s.flows)}
                       tint={PALETTE[s.layer % PALETTE.length]} onAsk={onAsk} />
          ))}
        </Canvas>
        <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: 9.5, color: "#B9AFA2" }}>
          drag to orbit &middot; scroll to zoom &middot; click a block to ask the assistant
          {flow !== "all" && <> &middot; showing the {flow === "a" ? "accounting" : "risk"} flow</>}
        </div>
        <div className="row" style={{ position: "absolute", left: 10, top: 8, gap: 6, flexWrap: "wrap" }}>
          {layers.map((l, i) => (
            <span key={l.id} style={{ fontSize: 9, color: PALETTE[i % PALETTE.length] }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2,
                             background: PALETTE[i % PALETTE.length], marginRight: 4, opacity: 0.8 }} />
              {l.title}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
