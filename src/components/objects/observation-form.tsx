"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Instrument, TONE } from "@/components/ui/primitives";

export function ObservationForm({ objectId, currentSigmaM }: { objectId: string; currentSigmaM: number }) {
  const [sigmaM, setSigmaM] = useState(120);
  const [source, setSource] = useState("Community optical");
  const [observer, setObserver] = useState("");
  const [result, setResult] = useState<{ sigmaAfter: number; innovationKm: number; gain: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const submit = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/observations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          objectId,
          source,
          observer: observer || "Anonymous station",
          sigmaM,
          offsetKm: 1.2,
        }),
      });
      const data = await res.json();
      if (data.fusion) setResult(data.fusion);
      startTransition(() => router.refresh());
    } finally {
      setLoading(false);
    }
  };

  return (
    <Instrument idx="04" title="Contribute observation" meta="Kalman fuse">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <div className="micro mb-1 !text-[9.5px]">Source</div>
          <select value={source} onChange={(e) => setSource(e.target.value)} className="!h-7 !text-[11px]">
            <option>Community optical</option>
            <option>Radar ranging</option>
            <option>Laser ranging</option>
            <option>Space telescope</option>
          </select>
        </div>
        <div>
          <div className="micro mb-1 !text-[9.5px]">Observer</div>
          <input
            value={observer}
            onChange={(e) => setObserver(e.target.value)}
            placeholder="station designation"
            className="!h-7 !text-[11px]"
          />
        </div>
      </div>

      <div className="mt-2.5">
        <div className="flex items-baseline justify-between">
          <span className="micro !text-[9.5px]">Measurement σ</span>
          <span className="num text-[10.5px] text-cyan">{(sigmaM / 1000).toFixed(3)} km</span>
        </div>
        <input
          type="range"
          min={30}
          max={1500}
          step={10}
          value={sigmaM}
          onChange={(e) => setSigmaM(Number(e.target.value))}
          className="mt-1 w-full"
        />
      </div>

      <button className="btn btn-primary mt-2.5 w-full !h-7 !text-[11px]" onClick={submit} disabled={loading}>
        {loading ? "Fusing…" : "Fuse observation"}
      </button>

      {result && (
        <div className="fade-in mt-2 border-l-2 px-2.5 py-1.5" style={{ borderColor: TONE.cyan, background: "rgba(70,217,230,0.05)" }}>
          <div className="micro !text-[9.5px]">Fusion result</div>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-2">
            Gain {result.gain.toFixed(2)} · innovation {result.innovationKm.toFixed(2)} km · covariance{" "}
            {currentSigmaM.toFixed(0)} → <span className="num text-cyan">{result.sigmaAfter.toFixed(0)} m</span>. Element
            set updated; next screening pass uses the tightened orbit.
          </p>
        </div>
      )}
    </Instrument>
  );
}
