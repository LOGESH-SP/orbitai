import type { ReactNode } from "react";

export function PageHeader({
  code,
  title,
  subtitle,
  right,
}: {
  code: string;
  title: string;
  subtitle: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-[#0c0f13] px-4 py-2.5 md:px-5">
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="num shrink-0 text-[10px] text-[#6b7783]">{code}</span>
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.005em] text-[#e6eef5]">
            {title}
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-faint">{subtitle}</p>
        </div>
      </div>
      {right && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{right}</div>}
    </div>
  );
}

export function HeaderStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col leading-tight">
      <span className="micro !text-[9.5px]">{label}</span>
      <span className="num mt-0.5 text-[11.5px] text-ink-2">{value}</span>
    </div>
  );
}
