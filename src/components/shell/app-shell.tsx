"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  IconAlert,
  IconDatabase,
  IconFlask,
  IconGlobe,
  IconGrid,
  IconManeuver,
  IconMenu,
  IconOrbit,
  IconRefresh,
  IconX,
} from "@/components/ui/icons";
import { fmtClock } from "@/components/ui/primitives";

const NAV = [
  {
    group: "Flight operations",
    items: [
      { href: "/", code: "01", label: "Mission", icon: IconGrid },
      { href: "/orbits", code: "02", label: "Orbital map", icon: IconGlobe },
      { href: "/conjunctions", code: "03", label: "Conjunctions", icon: IconAlert },
      { href: "/maneuvers", code: "04", label: "Maneuvers", icon: IconManeuver },
    ],
  },
  {
    group: "Analysis",
    items: [
      { href: "/simulator", code: "05", label: "Simulator", icon: IconFlask },
      { href: "/sources", code: "06", label: "Data link", icon: IconDatabase },
    ],
  },
];

export interface ShellCatalog {
  objects: number;
  satellites: number;
  debris: number;
  conjunctions: number;
  alerts: number;
  epoch: string;
}

export function AppShell({ catalog, children }: { catalog: ShellCatalog; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="flex min-h-screen flex-col bg-deck">
      <StatusBar catalog={catalog} onMenu={() => setOpen((v) => !v)} menuOpen={open} />

      <div className="flex flex-1">
        {/* desktop rail */}
        <aside className="sticky top-11 hidden h-[calc(100vh-44px)] w-[204px] shrink-0 flex-col border-r border-line bg-[#0a0d11] lg:flex">
          <SideNav pathname={pathname} isActive={isActive} catalog={catalog} />
        </aside>

        {/* mobile drawer */}
        {open && (
          <div className="fixed inset-0 top-11 z-30 lg:hidden">
            <button
              aria-label="Close navigation"
              className="absolute inset-0 bg-black/60"
              onClick={() => setOpen(false)}
            />
            <aside className="rise relative flex h-full w-[252px] flex-col border-r border-line bg-[#0a0d11]">
              <SideNav pathname={pathname} isActive={isActive} catalog={catalog} />
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

function SideNav({
  pathname,
  isActive,
  catalog,
}: {
  pathname: string;
  isActive: (href: string) => boolean;
  catalog: ShellCatalog;
}) {
  return (
    <>
      <div className="border-b border-line px-3 py-3">
        <div className="micro">Screening</div>
        <div className="mt-1 flex items-baseline justify-between">
          <span className="num text-[13px] text-ink">{catalog.objects}</span>
          <span className="micro !tracking-[0.08em]">objects</span>
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="num text-[13px] text-ink">{catalog.conjunctions}</span>
          <span className="micro !tracking-[0.08em]">events</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="blink h-1 w-1 rounded-full bg-green" />
          <span className="text-[10.5px] text-muted">96 h horizon · J2</span>
        </div>
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto py-2">
        {NAV.map((group) => (
          <div key={group.group} className="pb-3">
            <div className="px-3 pb-1.5 pt-2">
              <span className="micro !text-[9.5px] !tracking-[0.16em]">{group.group}</span>
            </div>
            {group.items.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group relative flex h-8 items-center gap-2.5 pl-3 pr-2 text-[11.5px] font-medium uppercase tracking-[0.08em] transition-colors"
                  style={{
                    color: active ? "#dceef2" : "#7f8d9a",
                    background: active ? "rgba(70,217,230,0.06)" : "transparent",
                  }}
                >
                  {active && <span className="absolute inset-y-0 left-0 w-[2px] bg-cyan" />}
                  <span
                    className="num text-[9.5px]"
                    style={{ color: active ? "#46d9e6" : "#6b7783" }}
                  >
                    {item.code}
                  </span>
                  <item.icon
                    width={14}
                    height={14}
                    style={{ color: active ? "#46d9e6" : "#5d6b78" }}
                    className="shrink-0"
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="micro !text-[9.5px]">Engine</span>
          <span className="flex items-center gap-1.5 text-[10px] text-green">
            <span className="h-1 w-1 rounded-full bg-green" />
            nominal
          </span>
        </div>
        <div className="mt-1.5 space-y-1 text-[10.5px] text-faint">
          <div className="flex justify-between">
            <span>Assets</span>
            <span className="num text-ink-2">{catalog.satellites}</span>
          </div>
          <div className="flex justify-between">
            <span>Debris</span>
            <span className="num text-ink-2">{catalog.debris}</span>
          </div>
          <div className="flex justify-between">
            <span>Critical</span>
            <span className="num" style={{ color: catalog.alerts > 0 ? "#e5a33f" : undefined }}>
              {catalog.alerts}
            </span>
          </div>
        </div>
      </div>

      <div className="border-t border-line px-3 py-2 text-[9.5px] leading-relaxed text-[#6b7783]">
        Research screening. Not certified for collision avoidance.
      </div>
    </>
  );
}

function StatusBar({
  catalog,
  onMenu,
  menuOpen,
}: {
  catalog: ShellCatalog;
  onMenu: () => void;
  menuOpen: boolean;
}) {
  const [now, setNow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const sync = async () => {
    setBusy(true);
    try {
      await fetch("/api/sync", { method: "POST" });
      startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  };

  const epochAgeMin = now ? Math.max(0, Math.round((now - Date.parse(catalog.epoch)) / 60000)) : 0;

  return (
    <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-3 border-b border-line bg-[#080a0d]/95 pr-2 backdrop-blur-md">
      <button
        className="icon-btn ml-1 h-9 w-9 lg:hidden"
        onClick={onMenu}
        aria-label={menuOpen ? "Close navigation" : "Open navigation"}
      >
        {menuOpen ? <IconX width={17} height={17} /> : <IconMenu width={17} height={17} />}
      </button>

      <Link href="/" className="flex h-full items-center gap-2.5 border-r border-line pl-1 pr-4 lg:pl-3">
        <IconOrbit width={19} height={19} className="text-cyan" />
        <span className="text-[13px] font-semibold tracking-[0.18em] text-[#e8f4f7]">ORBITAI</span>
        <span className="hidden text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#77838f] xl:inline">
          Debris risk
        </span>
      </Link>

      <div className="hidden min-w-0 items-center gap-2 md:flex">
        <span className="h-1 w-1 rounded-full bg-green" />
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#7f8d9a]">
          Track {catalog.objects} · Epoch {epochAgeMin}m
        </span>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <div className="hidden items-center gap-3 text-[10px] uppercase tracking-[0.1em] text-faint sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="h-1 w-1 rounded-full bg-green" />
            Link 6/6
          </span>
          <span className="h-3 w-px bg-line" />
          <span className="num text-[10px] text-muted">{catalog.epoch.slice(11, 19)}Z</span>
        </div>

        <div className="hidden h-6 items-center gap-2 border border-line px-2 sm:flex">
          <span className="micro !text-[9.5px] !tracking-[0.18em]">UTC</span>
          <span className="num text-[12px] text-ink">{now ? fmtClock(now) : "--:--:--Z"}</span>
        </div>

        <div
          className="hidden h-6 items-center gap-1.5 border px-2 sm:flex"
          style={{
            borderColor: catalog.alerts > 0 ? "rgba(226,92,79,0.4)" : "var(--color-line)",
            background: catalog.alerts > 0 ? "rgba(226,92,79,0.08)" : "transparent",
          }}
        >
          <span className="micro !text-[9.5px] !tracking-[0.18em]">Alerts</span>
          <span className="num text-[11px]" style={{ color: catalog.alerts > 0 ? "#e25c4f" : "#8895a2" }}>
            {String(catalog.alerts).padStart(2, "0")}
          </span>
        </div>

        <button className="btn btn-xs h-7" onClick={sync} disabled={busy}>
          <IconRefresh width={12} height={12} className={busy ? "animate-spin" : ""} />
          <span className="hidden sm:inline">{busy ? "Screening" : "Re-screen"}</span>
        </button>
      </div>
    </header>
  );
}
