import type { ManeuverOption } from "@/lib/orbit/types";

/**
 * Burn trade space: clearance achieved against propellant spent. The safety
 * gate is drawn as a hard line, so dominated candidates are visible at a glance.
 */
export function TradeSpace({
  options,
  gateKm,
  highlightId,
  width = 420,
  height = 210,
}: {
  options: ManeuverOption[];
  gateKm: number;
  highlightId?: string | null;
  width?: number;
  height?: number;
}) {
  const m = { l: 40, r: 12, t: 14, b: 26 };
  const w = width - m.l - m.r;
  const h = height - m.t - m.b;

  const maxDV = Math.max(...options.map((o) => o.deltaVMps), 0.2) * 1.08;
  const maxMiss = Math.max(...options.map((o) => o.postMissKm * 1000), gateKm * 1000 * 1.6);
  const gateM = gateKm * 1000;

  const x = (dv: number) => m.l + (dv / maxDV) * w;
  const y = (missM: number) => m.t + h - (Math.min(missM, maxMiss) / maxMiss) * h;

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxDV);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxMiss);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" style={{ display: "block" }} role="img" aria-label="Burn trade space">
      <rect x={m.l} y={m.t} width={w} height={h} fill="rgba(6,9,12,0.6)" stroke="var(--color-line)" />

      {xTicks.map((v) => (
        <line key={`x${v}`} x1={x(v)} y1={m.t} x2={x(v)} y2={m.t + h} stroke="rgba(140,165,190,0.07)" />
      ))}
      {yTicks.map((v) => (
        <line key={`y${v}`} x1={m.l} y1={y(v)} x2={m.l + w} y2={y(v)} stroke="rgba(140,165,190,0.07)" />
      ))}

      <line x1={m.l} y1={y(gateM)} x2={m.l + w} y2={y(gateM)} stroke="#e5a33f" strokeWidth={1} strokeDasharray="5 3" opacity={0.85} />
      <text x={m.l + w - 2} y={y(gateM) - 4} fontSize={7.5} fill="#e5a33f" textAnchor="end" fontFamily="var(--font-mono)">
        SAFETY GATE {gateM.toFixed(0)} m
      </text>

      {options.map((o) => {
        const cx = x(o.deltaVMps);
        const cy = y(o.postMissKm * 1000);
        const color = o.recommended ? "#46d9e6" : o.postMissKm >= gateKm ? "#58c08d" : "#e5a33f";
        const active = o.id === highlightId;
        return (
          <g key={o.id}>
            <title>{`${o.label} · Δv ${o.deltaVMps.toFixed(2)} m/s · clearance ${(o.postMissKm * 1000).toFixed(0)} m`}</title>
            {active && <circle cx={cx} cy={cy} r={9} fill={color} opacity={0.14} />}
            <circle cx={cx} cy={cy} r={o.recommended ? 4 : 2.6} fill={o.recommended || active ? color : "none"} stroke={color} strokeWidth={active ? 1.6 : 1} />
            {o.recommended && (
              <circle cx={cx} cy={cy} r={8} fill="none" stroke={color} strokeWidth={0.7} opacity={0.45} />
            )}
          </g>
        );
      })}

      {xTicks.map((v) => (
        <text key={`xt${v}`} x={x(v)} y={height - 9} fontSize={7.5} fill="#77838f" textAnchor="middle" fontFamily="var(--font-mono)">
          {v.toFixed(2)}
        </text>
      ))}
      {yTicks.map((v) => (
        <text key={`yt${v}`} x={m.l - 5} y={y(v) + 2.5} fontSize={7.5} fill="#77838f" textAnchor="end" fontFamily="var(--font-mono)">
          {v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0)}
        </text>
      ))}

      <text x={m.l - 28} y={m.t + h / 2} fontSize={7.5} fill="#77838f" textAnchor="middle" transform={`rotate(-90 ${m.l - 28} ${m.t + h / 2})`} letterSpacing="0.12em">
        CLEARANCE m
      </text>
      <text x={m.l + w / 2} y={height - 0.5} fontSize={7.5} fill="#77838f" textAnchor="middle" letterSpacing="0.12em">
        Δv m/s
      </text>
    </svg>
  );
}
