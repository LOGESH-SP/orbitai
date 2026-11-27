import type { ReactNode } from "react";
import type { RiskLevel } from "@/lib/orbit/types";

/* ------------------------------------------------------------------ tones */

export const TONE = {
  cyan: "#46d9e6",
  amber: "#e5a33f",
  red: "#e25c4f",
  green: "#58c08d",
  ink: "#dde6ee",
  muted: "#8895a2",
  faint: "#77838f",
} as const;

export type Tone = keyof typeof TONE;

export const RISK: Record<RiskLevel, { color: string; tone: Tone }> = {
  critical: { color: TONE.red, tone: "red" },
  high: { color: TONE.amber, tone: "amber" },
  medium: { color: TONE.cyan, tone: "cyan" },
  low: { color: "#6b7a88", tone: "muted" },
};

export const riskColor = (level: RiskLevel) => RISK[level].color;

/* ------------------------------------------------------------- risk flag */

export function RiskFlag({ level, compact = false }: { level: RiskLevel; compact?: boolean }) {
  const tone = RISK[level].color;
  return (
    <span
      className="mono inline-flex items-center gap-1.5 border font-medium uppercase"
      style={{
        height: compact ? 17 : 20,
        padding: compact ? "0 5px" : "0 7px",
        fontSize: compact ? 9 : 10,
        letterSpacing: "0.1em",
        color: tone,
        borderColor: `${tone}55`,
        background: `${tone}14`,
      }}
    >
      <span
        className={level === "critical" ? "blink" : undefined}
        style={{ width: 4, height: 4, background: tone, display: "inline-block" }}
      />
      {level}
    </span>
  );
}

/* -------------------------------------------------------------- container */

export function Instrument({
  idx,
  title,
  meta,
  action,
  children,
  className = "",
  bodyClassName = "",
  flush = false,
  ticks = false,
  id,
}: {
  idx?: string;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
  ticks?: boolean;
  id?: string;
}) {
  return (
    <section className={`instrument ${className}`} id={id}>
      <header className="instrument-head">
        <div className="instrument-title">
          {idx && <span className="instrument-idx">{idx}</span>}
          <h2>{title}</h2>
          {meta && <span className="instrument-meta truncate">{meta}</span>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
      </header>
      <div className={`min-w-0 flex-1 ${flush ? "" : "p-3"} ${ticks ? "corner-ticks relative" : ""} ${bodyClassName}`}>
        {children}
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- metric */

export function Metric({
  label,
  value,
  unit,
  note,
  tone = "ink",
  size = "md",
  className = "",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  note?: ReactNode;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const px = size === "lg" ? 24 : size === "sm" ? 15 : 19;
  return (
    <div className={`min-w-0 px-3 py-2.5 ${className}`}>
      <div className="micro truncate">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="num leading-none" style={{ fontSize: px, color: TONE[tone] }}>
          {value}
        </span>
        {unit && <span className="num text-[10px] text-faint">{unit}</span>}
      </div>
      {note && <div className="mt-1 truncate text-[10.5px] text-faint">{note}</div>}
    </div>
  );
}

export function MetricStrip({
  items,
  min = 128,
  className = "",
}: {
  items: React.ComponentProps<typeof Metric>[];
  min?: number;
  className?: string;
}) {
  return (
    <div
      className={`grid border border-line bg-surface ${className}`}
      style={{
        gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`,
        gap: "1px",
        backgroundColor: "var(--color-line)",
      }}
    >
      {items.map((item) => (
        <Metric key={item.label} {...item} className={`bg-surface ${item.className ?? ""}`} />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- bar */

export function Bar({
  value,
  tone = "cyan",
  height = 3,
  track = true,
  className = "",
}: {
  value: number;
  tone?: Tone;
  height?: number;
  track?: boolean;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={`w-full overflow-hidden ${className}`}
      style={{ height, background: track ? "rgba(140,165,190,0.12)" : "transparent" }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          background: TONE[tone],
          transition: "width .35s ease",
        }}
      />
    </div>
  );
}

/* -------------------------------------------------------------- key/value */

export function Field({
  label,
  value,
  tone = "ink",
  mono = true,
  className = "",
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="micro truncate">{label}</div>
      <div
        className={`mt-1 truncate text-[12px] ${mono ? "num" : ""}`}
        style={{ color: TONE[tone] }}
        title={typeof value === "string" ? value : undefined}
      >
        {value}
      </div>
    </div>
  );
}

export function Row({
  label,
  value,
  tone = "ink",
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[6px]">
      <span className="shrink-0 text-[11.5px] text-muted">{label}</span>
      <span className="num truncate text-right text-[11.5px]" style={{ color: TONE[tone] }}>
        {value}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ empty */

export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center">
      <div className="micro">No data</div>
      <div className="text-[13px] font-medium text-ink-2">{title}</div>
      <div className="max-w-[46ch] text-[11.5px] leading-relaxed text-faint">{body}</div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* -------------------------------------------------------------- formatters */

export function fmtSci(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (v === 0) return "0";
  if (v < 1e-12) return "<1e-12";
  if (v >= 0.001) return v.toFixed(4);
  const exp = Math.floor(Math.log10(v));
  const mant = v / 10 ** exp;
  return `${mant.toFixed(2)}e${exp}`;
}

export function fmtEnergy(j: number): string {
  if (j >= 1e15) return `${(j / 1e15).toFixed(2)} PJ`;
  if (j >= 1e12) return `${(j / 1e12).toFixed(2)} TJ`;
  if (j >= 1e9) return `${(j / 1e9).toFixed(2)} GJ`;
  if (j >= 1e6) return `${(j / 1e6).toFixed(1)} MJ`;
  if (j >= 1e3) return `${(j / 1e3).toFixed(1)} kJ`;
  return `${j.toFixed(0)} J`;
}

export function fmtMass(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)} t`;
  if (kg >= 1) return `${kg.toFixed(1)} kg`;
  return `${(kg * 1000).toFixed(0)} g`;
}

export function fmtUtc(value: string | number): string {
  const d = new Date(value);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)}Z`;
}

export function fmtClock(ms: number): string {
  return `${new Date(ms).toISOString().slice(11, 19)}Z`;
}

export function fmtDuration(ms: number): string {
  const abs = Math.abs(ms);
  const d = Math.floor(abs / 86_400_000);
  const h = Math.floor((abs % 86_400_000) / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  if (h > 0) return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  return `${String(m).padStart(2, "0")}m`;
}

/** Decimal hours before TCA, signed. */
export function fmtLead(ms: number): string {
  const h = Math.abs(ms) / 3_600_000;
  const sign = ms < 0 ? "+" : "−";
  if (h >= 48) return `${sign}${(h / 24).toFixed(1)} d`;
  if (h >= 1) return `${sign}${h.toFixed(1)} h`;
  return `${sign}${Math.round(h * 60)} m`;
}

export function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}
