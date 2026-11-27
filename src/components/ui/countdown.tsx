"use client";

import { useEffect, useState } from "react";

/** Live T-minus counter for a conjunction epoch. */
export function Countdown({
  targetMs,
  className = "",
  signal = false,
}: {
  targetMs: number;
  className?: string;
  signal?: boolean;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (now === null) return <span className={`num ${className}`}>--:--:--</span>;

  const diff = targetMs - now;
  const past = diff < 0;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60000);
  const s = Math.floor((abs % 60000) / 1000);

  const color = past ? "#77838f" : !signal ? undefined : abs < 3_600_000 ? "#e25c4f" : abs < 21_600_000 ? "#e5a33f" : undefined;

  return (
    <span className={`num ${className}`} style={{ color }}>
      {past ? "T+" : "T−"}
      {String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
    </span>
  );
}
