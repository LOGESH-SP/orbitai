"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { propagateElements, sampleOrbit } from "@/lib/orbit/propagator";
import { toGeodetic } from "@/lib/orbit/elements";
import { fmtClock, RiskFlag } from "@/components/ui/primitives";
import {
  IconCrosshair,
  IconPause,
  IconPlay,
  IconRefresh,
  IconTarget,
} from "@/components/ui/icons";
import type { OrbitalElements, RiskLevel } from "@/lib/orbit/types";

const EARTH_R = 6378.137;
const SCALE = 1 / EARTH_R;
const ALT_EXAGGERATION = 1.14;

export interface GlobeObject {
  id: string;
  name: string;
  kind: string;
  elements: OrbitalElements;
  risk: RiskLevel;
  altitudeKm: number;
}

const RISK_HEX: Record<RiskLevel, string> = {
  critical: "#e25c4f",
  high: "#e5a33f",
  medium: "#46d9e6",
  low: "#6f8290",
};

function toScene(x: number, y: number, z: number): [number, number, number] {
  return [x * SCALE, z * SCALE, -y * SCALE];
}

/** Radial exaggeration keeps LEO and GEO shells visually distinguishable. */
function lifted(sx: number, sy: number, sz: number): [number, number, number] {
  const r = Math.hypot(sx, sy, sz);
  if (r < 1e-6) return [sx, sy, sz];
  const factor = 1 + (r - 1) * ALT_EXAGGERATION;
  return [(sx / r) * factor, (sy / r) * factor, (sz / r) * factor];
}

function dotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.32, "rgba(255,255,255,0.92)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------- earth */

function Earth({ graticule }: { graticule: boolean }) {
  const lineGeo = useMemo(() => {
    const positions: number[] = [];
    const R = 1.0015;
    // parallels
    for (let lat = -60; lat <= 60; lat += 30) {
      const phi = (lat * Math.PI) / 180;
      for (let lon = 0; lon < 360; lon += 3) {
        const a = (lon * Math.PI) / 180;
        const b = ((lon + 3) * Math.PI) / 180;
        positions.push(
          R * Math.cos(phi) * Math.cos(a), R * Math.sin(phi), -R * Math.cos(phi) * Math.sin(a),
          R * Math.cos(phi) * Math.cos(b), R * Math.sin(phi), -R * Math.cos(phi) * Math.sin(b),
        );
      }
    }
    // meridians
    for (let lon = 0; lon < 360; lon += 30) {
      const a = (lon * Math.PI) / 180;
      for (let lat = -90; lat < 90; lat += 3) {
        const p1 = (lat * Math.PI) / 180;
        const p2 = ((lat + 3) * Math.PI) / 180;
        positions.push(
          R * Math.cos(p1) * Math.cos(a), R * Math.sin(p1), -R * Math.cos(p1) * Math.sin(a),
          R * Math.cos(p2) * Math.cos(a), R * Math.sin(p2), -R * Math.cos(p2) * Math.sin(a),
        );
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return g;
  }, []);

  useEffect(() => () => lineGeo.dispose(), [lineGeo]);

  const atmosphere = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { uColor: { value: new THREE.Color("#2f7fb8") } },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float rim = pow(1.0 - abs(dot(vNormal, vView)), 3.2);
            gl_FragColor = vec4(uColor, rim * 0.55);
          }
        `,
      }),
    [],
  );

  useEffect(() => () => atmosphere.dispose(), [atmosphere]);

  return (
    <group rotation={[0, 0, 0]}>
      <mesh>
        <sphereGeometry args={[1, 96, 64]} />
        <meshStandardMaterial
          color="#0a1724"
          roughness={0.92}
          metalness={0.25}
          emissive="#061421"
          emissiveIntensity={1}
        />
      </mesh>

      {/* faint equirectangular banding suggests ocean shading without a texture */}
      <mesh>
        <sphereGeometry args={[1.0008, 64, 48]} />
        <meshBasicMaterial color="#123047" transparent opacity={0.22} />
      </mesh>

      {graticule && (
        <lineSegments geometry={lineGeo}>
          <lineBasicMaterial color="#3a6b8c" transparent opacity={0.32} depthWrite={false} />
        </lineSegments>
      )}

      <mesh>
        <sphereGeometry args={[1.028, 64, 48]} />
        <primitive object={atmosphere} attach="material" />
      </mesh>
    </group>
  );
}

function Stars() {
  const geo = useMemo(() => {
    const count = 900;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const r = 22 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.cos(phi);
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <points geometry={geo}>
      <pointsMaterial color="#9fb8cf" size={0.038} sizeAttenuation transparent opacity={0.42} depthWrite={false} />
    </points>
  );
}

/* --------------------------------------------------------------- selection */

function OrbitTrack({ elements }: { elements: OrbitalElements }) {
  const line = useMemo(() => {
    const pts = sampleOrbit(elements).map((p) => {
      const [x, y, z] = lifted(...toScene(p.x, p.y, p.z));
      return new THREE.Vector3(x, y, z);
    });
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: "#46d9e6", transparent: true, opacity: 0.55 });
    return new THREE.Line(geo, mat);
  }, [elements]);

  useEffect(
    () => () => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    },
    [line],
  );

  return <primitive object={line} />;
}

function GroundTrack({ elements, timeMs }: { elements: OrbitalElements; timeMs: number }) {
  const line = useMemo(() => {
    const periodMin = 1440 / elements.meanMotion;
    const epochMs = Date.parse(elements.epoch);
    const segments: THREE.Vector3[][] = [];
    let current: THREE.Vector3[] = [];
    let prevLon: number | null = null;
    for (let i = 0; i <= 180; i += 1) {
      const tMin = (i / 180) * periodMin;
      const state = propagateElements(elements, (timeMs - epochMs) / 60000 + tMin);
      const { lat, lon } = toGeodetic(state.r, timeMs + tMin * 60000);
      if (prevLon !== null && Math.abs(lon - prevLon) > 180) {
        segments.push(current);
        current = [];
      }
      const phi = (lat * Math.PI) / 180;
      const lam = (lon * Math.PI) / 180;
      current.push(new THREE.Vector3(Math.cos(phi) * Math.cos(lam), Math.sin(phi), -Math.cos(phi) * Math.sin(lam)).multiplyScalar(1.0035));
      prevLon = lon;
    }
    if (current.length) segments.push(current);
    const group = new THREE.Group();
    for (const seg of segments) {
      if (seg.length < 2) continue;
      const geo = new THREE.BufferGeometry().setFromPoints(seg);
      const mat = new THREE.LineDashedMaterial({
        color: "#e5a33f",
        transparent: true,
        opacity: 0.7,
        dashSize: 0.02,
        gapSize: 0.014,
      });
      const l = new THREE.Line(geo, mat);
      l.computeLineDistances();
      group.add(l);
    }
    return group;
  }, [elements, timeMs]);

  useEffect(
    () => () => {
      line.traverse((child) => {
        if (child instanceof THREE.Line) {
          child.geometry.dispose();
          (child.material as THREE.Material).dispose();
        }
      });
    },
    [line],
  );

  return <primitive object={line} />;
}

function ObjectField({
  objects,
  timeMs,
  selectedId,
  onSelect,
  onHover,
  showTracks,
}: {
  objects: GlobeObject[];
  timeMs: number;
  selectedId: string | null;
  onSelect: (obj: GlobeObject) => void;
  onHover: (obj: GlobeObject | null, clientX: number, clientY: number) => void;
  showTracks: boolean;
}) {
  const geomRef = useRef<THREE.BufferGeometry>(null);
  const texture = useMemo(() => dotTexture(), []);
  const positions = useMemo(() => new Float32Array(objects.length * 3), [objects.length]);
  const colors = useMemo(() => new Float32Array(objects.length * 3), [objects.length]);
  const colorHelper = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    objects.forEach((obj, i) => {
      const state = propagateElements(obj.elements, (timeMs - Date.parse(obj.elements.epoch)) / 60000);
      const [sx, sy, sz] = lifted(...toScene(state.r.x, state.r.y, state.r.z));
      positions[i * 3] = sx;
      positions[i * 3 + 1] = sy;
      positions[i * 3 + 2] = sz;
      colorHelper.set(RISK_HEX[obj.risk]);
      colors[i * 3] = colorHelper.r;
      colors[i * 3 + 1] = colorHelper.g;
      colors[i * 3 + 2] = colorHelper.b;
    });
    const geom = geomRef.current;
    if (geom) {
      (geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geom.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      geom.computeBoundingSphere();
    }
  }, [objects, timeMs, positions, colors, colorHelper]);

  const selected = objects.find((o) => o.id === selectedId) ?? null;
  const selectedState = useMemo(() => {
    if (!selected) return null;
    const st = propagateElements(selected.elements, (timeMs - Date.parse(selected.elements.epoch)) / 60000);
    const [x, y, z] = lifted(...toScene(st.r.x, st.r.y, st.r.z));
    return { x, y, z };
  }, [selected, timeMs]);

  const ringRef = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    if (ringRef.current) ringRef.current.quaternion.copy(camera.quaternion);
  });

  const trackable = showTracks
    ? objects.filter((o) => o.risk === "critical" || o.risk === "high").slice(0, 14)
    : [];

  return (
    <group>
      {trackable.map((o) => (
        <group key={`t-${o.id}`}>
          <OrbitTrack elements={o.elements} />
        </group>
      ))}
      {selected && <OrbitTrack elements={selected.elements} />}
      {selected && <GroundTrack elements={selected.elements} timeMs={timeMs} />}

      <points
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.index != null && objects[e.index]) onSelect(objects[e.index]);
        }}
        onPointerMove={(e) => {
          if (e.index != null && objects[e.index]) {
            onHover(objects[e.index], e.nativeEvent.clientX, e.nativeEvent.clientY);
          }
        }}
        onPointerOut={() => onHover(null, 0, 0)}
        onPointerOver={() => {
          document.body.style.cursor = "crosshair";
        }}
      >
        <bufferGeometry ref={geomRef}>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          map={texture}
          vertexColors
          size={0.026}
          sizeAttenuation
          transparent
          depthWrite={false}
          alphaTest={0.02}
        />
      </points>

      {selected && selectedState && (
        <group position={[selectedState.x, selectedState.y, selectedState.z]}>
          <mesh ref={ringRef}>
            <ringGeometry args={[0.019, 0.023, 32]} />
            <meshBasicMaterial color="#46d9e6" transparent opacity={0.95} side={THREE.DoubleSide} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.006, 12, 12]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------- rig */

function Rig({
  autoRotate,
  selected,
  focusToken,
  resetToken,
}: {
  autoRotate: boolean;
  selected: GlobeObject | null;
  focusToken: number;
  resetToken: number;
}) {
  const { camera, gl, raycaster } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const anim = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    raycaster.params.Points = { threshold: 0.035 };
  }, [raycaster]);

  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.rotateSpeed = 0.45;
    c.zoomSpeed = 0.8;
    c.enablePan = false;
    c.minDistance = 1.25;
    c.maxDistance = 16;
    c.autoRotateSpeed = 0.28;
    c.zoomToCursor = false;
    controlsRef.current = c;
    return () => c.dispose();
  }, [camera, gl]);

  useEffect(() => {
    if (focusToken > 0 && selected) {
      const st = propagateElements(selected.elements, (Date.now() - Date.parse(selected.elements.epoch)) / 60000);
      const dir = new THREE.Vector3(...toScene(st.r.x, st.r.y, st.r.z)).normalize();
      anim.current = dir.multiplyScalar(2.7);
      if (controlsRef.current) controlsRef.current.autoRotate = false;
    }
  }, [focusToken, selected]);

  useEffect(() => {
    if (resetToken > 0) anim.current = new THREE.Vector3(0.6, 1.35, 3.4);
  }, [resetToken]);

  useFrame((_, delta) => {
    const c = controlsRef.current;
    if (anim.current) {
      camera.position.lerp(anim.current, Math.min(1, delta * 4.5));
      if (camera.position.distanceTo(anim.current) < 0.015) anim.current = null;
    }
    if (c) {
      c.autoRotate = autoRotate && !anim.current;
      c.update();
    }
  });

  return null;
}

/* ------------------------------------------------------------------- shell */

export function OrbitGlobe({
  objects,
  selectedId,
  onSelect,
  height = 460,
  autoRotate = true,
  showHud = true,
}: {
  objects: GlobeObject[];
  selectedId?: string | null;
  onSelect?: (obj: GlobeObject) => void;
  height?: number | string;
  autoRotate?: boolean;
  showHud?: boolean;
}) {
  const [internalId, setInternalId] = useState<string | null>(null);
  const [timeMs, setTimeMs] = useState(() => Date.now());
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [offsetMin, setOffsetMin] = useState(0);
  const [showTracks, setShowTracks] = useState(true);
  const [graticule, setGraticule] = useState(true);
  const [hover, setHover] = useState<{ obj: GlobeObject; x: number; y: number } | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [resetToken, setResetToken] = useState(0);
  const simRef = useRef(Date.now());

  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      simRef.current += (now - last) * speed;
      last = now;
      setTimeMs(simRef.current);
    }, 120);
    return () => clearInterval(id);
  }, [playing, speed]);

  useEffect(() => {
    const t = Date.now() + offsetMin * 60000;
    simRef.current = t;
    setTimeMs(t);
  }, [offsetMin]);

  const activeId = selectedId !== undefined ? selectedId : internalId;
  const selected = objects.find((o) => o.id === activeId) ?? null;
  const selectedTelemetry = useMemo(() => {
    if (!selected) return null;
    const state = propagateElements(selected.elements, (timeMs - Date.parse(selected.elements.epoch)) / 60000);
    const geo = toGeodetic(state.r, timeMs);
    const speedKms = Math.hypot(state.v.x, state.v.y, state.v.z);
    return { ...geo, radiusKm: Math.hypot(state.r.x, state.r.y, state.r.z), speedKms };
  }, [selected, timeMs]);

  const counts = useMemo(() => {
    const c: Record<RiskLevel, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const o of objects) c[o.risk] += 1;
    return c;
  }, [objects]);

  const borderless = !showHud;

  return (
    <div
      className={`relative w-full overflow-hidden ${borderless ? "" : "border border-line bg-[#05080b] corner-ticks"}`}
      style={{ height }}
    >
      <Canvas
        camera={{ position: [0.6, 1.35, 3.4], fov: 40, near: 0.01, far: 120 }}
        gl={{ antialias: true, alpha: false }}
        dpr={[1, 1.75]}
        onCreated={({ gl }) => gl.setClearColor("#05080b", 1)}
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[5, 2, 3]} intensity={1.25} color="#dcecff" />
        <directionalLight position={[-4, -1.5, -3]} intensity={0.3} color="#2f7fb8" />
        <Stars />
        <Earth graticule={graticule} />
        <ObjectField
          objects={objects}
          timeMs={timeMs}
          selectedId={activeId}
          onSelect={(o) => {
            setInternalId(o.id);
            onSelect?.(o);
          }}
          onHover={(obj, x, y) => setHover(obj ? { obj, x, y } : null)}
          showTracks={showTracks}
        />
        <Rig
          autoRotate={autoRotate && playing}
          selected={selected}
          focusToken={focusToken}
          resetToken={resetToken}
        />
      </Canvas>

      {hover && (
        <div
          className="pointer-events-none fixed z-50 border border-line-2 bg-[#0c1116]/95 px-2 py-1 shadow-lg"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <div className="num text-[11px] text-ink">{hover.obj.name}</div>
          <div className="text-[10px] uppercase tracking-[0.08em] text-faint">
            {hover.obj.kind.replace("_", " ")} · {hover.obj.altitudeKm.toFixed(0)} km
          </div>
        </div>
      )}

      {showHud && (
        <>
          <div className="pointer-events-none absolute left-3 top-2.5">
            <div className="micro !text-[9.5px] !tracking-[0.2em]">Inertial frame · ECI</div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="blink h-1 w-1 rounded-full bg-cyan" />
              <span className="num text-[11px] text-ink-2">{fmtClock(timeMs)}</span>
            </div>
          </div>

          <div className="absolute right-2.5 top-2 flex items-center gap-1">
            <button
              className="icon-btn border border-line bg-[#0a0e12]/85"
              onClick={() => setPlaying((p) => !p)}
              title={playing ? "Freeze propagation" : "Resume propagation"}
            >
              {playing ? <IconPause width={13} height={13} /> : <IconPlay width={13} height={13} />}
            </button>
            <button
              className="btn btn-xs border border-line bg-[#0a0e12]/85 px-2"
              onClick={() => setSpeed((s) => (s === 1 ? 60 : s === 60 ? 600 : 1))}
              title="Playback rate"
            >
              <span className="num">{speed}×</span>
            </button>
            <button
              className="icon-btn border border-line bg-[#0a0e12]/85"
              data-on={showTracks}
              onClick={() => setShowTracks((v) => !v)}
              title="Toggle high-risk orbit tracks"
              style={{ color: showTracks ? "#46d9e6" : undefined }}
            >
              <IconCrosshair width={13} height={13} />
            </button>
            <button
              className="icon-btn border border-line bg-[#0a0e12]/85"
              onClick={() => setGraticule((v) => !v)}
              title="Toggle graticule"
              style={{ color: graticule ? "#46d9e6" : undefined }}
            >
              <IconTarget width={13} height={13} />
            </button>
            <button
              className="icon-btn border border-line bg-[#0a0e12]/85"
              onClick={() => setFocusToken((v) => v + 1)}
              disabled={!selected}
              title="Focus camera on selection"
              style={{ opacity: selected ? 1 : 0.4 }}
            >
              <IconCrosshair width={13} height={13} />
            </button>
            <button
              className="icon-btn border border-line bg-[#0a0e12]/85"
              onClick={() => setResetToken((v) => v + 1)}
              title="Reset camera"
            >
              <IconRefresh width={13} height={13} />
            </button>
          </div>

          {selected && selectedTelemetry && (
            <div className="pointer-events-none absolute right-2.5 top-14 w-[186px] border border-line bg-[#0a0e12]/88 p-2 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="micro !text-[9.5px]">Selected</span>
                <RiskFlag level={selected.risk} compact />
              </div>
              <div className="mt-1 truncate text-[11.5px] text-ink">{selected.name}</div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
                <OverlayField label="Alt" value={`${selectedTelemetry.altitudeKm.toFixed(0)} km`} />
                <OverlayField label="Speed" value={`${selectedTelemetry.speedKms.toFixed(2)} km/s`} />
                <OverlayField label="Lat" value={`${selectedTelemetry.lat.toFixed(1)}°`} />
                <OverlayField label="Lon" value={`${selectedTelemetry.lon.toFixed(1)}°`} />
              </div>
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 border-t border-line bg-[#080b0f]/90 px-3 py-1.5 backdrop-blur-sm">
            <div className="hidden items-center gap-2.5 sm:flex">
              {(["critical", "high", "medium", "low"] as RiskLevel[]).map((lvl) => (
                <span key={lvl} className="flex items-center gap-1">
                  <span className="h-1 w-1" style={{ background: RISK_HEX[lvl] }} />
                  <span className="num text-[9.5px] text-muted">{counts[lvl]}</span>
                </span>
              ))}
            </div>
            <span className="hidden h-3 w-px bg-line sm:block" />
            <span className="num text-[9.5px] text-faint">{objects.length} obj</span>
            <div className="flex flex-1 items-center gap-2">
              <span className="micro !text-[9.5px]">T+</span>
              <input
                type="range"
                min={0}
                max={2880}
                step={15}
                value={offsetMin}
                onChange={(e) => setOffsetMin(Number(e.target.value))}
                className="min-w-0 flex-1"
                aria-label="Simulation offset"
              />
              <span className="num w-[52px] text-right text-[10px] text-ink-2">
                {offsetMin === 0 ? "NOW" : `+${(offsetMin / 60).toFixed(1)}h`}
              </span>
            </div>
            <span className="hidden text-[9.5px] uppercase tracking-[0.08em] text-faint md:block">
              alt ×1.14
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function OverlayField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="micro !text-[9.5px] !tracking-[0.12em]">{label}</div>
      <div className="num text-[10.5px] text-ink-2">{value}</div>
    </div>
  );
}
