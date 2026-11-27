import { stateAt } from "@/lib/orbit/conjunction";
import { dot, normalize } from "@/lib/orbit/vec";
import type { OrbitalElements, TrackedObject } from "@/lib/orbit/types";

/**
 * Encounter-plane view: the secondary's position relative to the asset in the
 * asset's local orbital frame (along-track vs radial), through TCA. This is the
 * standard picture an operator uses to judge encounter geometry.
 */
export function RelativeMotionPlot({
  primary,
  secondary,
  tcaMs,
  windowMinutes = 24,
  width = 360,
  height = 250,
  hardBodyKm = 0.01,
  postPrimaryElements,
}: {
  primary: TrackedObject;
  secondary: TrackedObject;
  tcaMs: number;
  windowMinutes?: number;
  width?: number;
  height?: number;
  hardBodyKm?: number;
  postPrimaryElements?: OrbitalElements | null;
}) {
  const samples = 140;

  const frameAt = (el: OrbitalElements, t: number) => {
    const p = stateAt({ ...primary, elements: el }, t);
    const radial = normalize(p.r);
    const vRad = dot(p.v, radial);
    const along = normalize({
      x: p.v.x - radial.x * vRad,
      y: p.v.y - radial.y * vRad,
      z: p.v.z - radial.z * vRad,
    });
    return { p, radial, along };
  };

  const project = (t: number, el: OrbitalElements) => {
    const { p, radial, along } = frameAt(el, t);
    const s = stateAt(secondary, t);
    const d = { x: s.r.x - p.r.x, y: s.r.y - p.r.y, z: s.r.z - p.r.z };
    return { x: dot(d, along), y: dot(d, radial) };
  };

  const baseline = Array.from({ length: samples + 1 }, (_, i) =>
    project(tcaMs + ((i / samples) * 2 - 1) * windowMinutes * 60000, primary.elements),
  );
  const post = postPrimaryElements
    ? Array.from({ length: samples + 1 }, (_, i) =>
        project(tcaMs + ((i / samples) * 2 - 1) * windowMinutes * 60000, postPrimaryElements),
      )
    : null;

  const all = post ? [...baseline, ...post] : baseline;
  const maxAbs = Math.max(...all.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))), hardBodyKm * 3, 0.05);

  const m = { l: 34, r: 10, t: 12, b: 24 };
  const w = width - m.l - m.r;
  const h = height - m.t - m.b;
  const toX = (v: number) => m.l + ((v + maxAbs) / (2 * maxAbs)) * w;
  const toY = (v: number) => m.t + h - ((v + maxAbs) / (2 * maxAbs)) * h;

  const path = (points: { x: number; y: number }[]) =>
    points.map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`).join(" ");

  const tca = baseline[Math.floor(samples / 2)];
  const missKm = Math.hypot(tca.x, tca.y);
  const hardR = Math.max(2.5, (hardBodyKm / (2 * maxAbs)) * Math.min(w, h));

  const ticks = [-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs];
  const fmt = (v: number) => `${v >= 0 ? "" : "−"}${Math.abs(v).toFixed(Math.abs(v) < 1 ? 2 : 1)}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      style={{ display: "block", maxHeight: height }}
      role="img"
      aria-label="Encounter geometry in the local orbital frame"
    >
      <rect x={m.l} y={m.t} width={w} height={h} fill="rgba(6,9,12,0.6)" stroke="var(--color-line)" />

      {ticks.map((v) => (
        <g key={`g-${v}`}>
          <line x1={toX(v)} y1={m.t} x2={toX(v)} y2={m.t + h} stroke="rgba(140,165,190,0.08)" />
          <line x1={m.l} y1={toY(v)} x2={m.l + w} y2={toY(v)} stroke="rgba(140,165,190,0.08)" />
          <text x={toX(v)} y={height - 8} fontSize={7.5} fill="#77838f" textAnchor="middle" fontFamily="var(--font-mono)">
            {fmt(v)}
          </text>
          <text x={m.l - 5} y={toY(v) + 2.5} fontSize={7.5} fill="#77838f" textAnchor="end" fontFamily="var(--font-mono)">
            {fmt(v)}
          </text>
        </g>
      ))}

      <line x1={toX(0)} y1={m.t} x2={toX(0)} y2={m.t + h} stroke="rgba(140,165,190,0.22)" strokeDasharray="2 4" />
      <line x1={m.l} y1={toY(0)} x2={m.l + w} y2={toY(0)} stroke="rgba(140,165,190,0.22)" strokeDasharray="2 4" />

      {post && (
        <path
          d={path(post)}
          fill="none"
          stroke="#e5a33f"
          strokeWidth={1.2}
          strokeDasharray="4 3"
          opacity={0.85}
          strokeLinejoin="round"
        />
      )}
      <path d={path(baseline)} fill="none" stroke="#46d9e6" strokeWidth={1.5} opacity={0.95} strokeLinejoin="round" />

      <circle cx={toX(0)} cy={toY(0)} r={hardR} fill="rgba(226,92,79,0.14)" stroke="#e25c4f" strokeWidth={1} />
      <circle cx={toX(tca.x)} cy={toY(tca.y)} r={2.8} fill="#e5a33f" />
      <circle cx={toX(tca.x)} cy={toY(tca.y)} r={6} fill="none" stroke="#e5a33f" strokeWidth={0.7} opacity={0.5} />

      <text
        x={toX(tca.x) + 8}
        y={toY(tca.y) - 7}
        fontSize={8}
        fill="#e5a33f"
        fontFamily="var(--font-mono)"
      >
        TCA {(missKm * 1000).toFixed(0)} m
      </text>

      <text x={m.l - 26} y={m.t + h / 2} fontSize={7.5} fill="#77838f" textAnchor="middle" transform={`rotate(-90 ${m.l - 26} ${m.t + h / 2})`} letterSpacing="0.12em">
        RADIAL km
      </text>
      <text x={m.l + w / 2} y={height - 0.5} fontSize={7.5} fill="#77838f" textAnchor="middle" letterSpacing="0.12em">
        ALONG-TRACK km
      </text>
    </svg>
  );
}
