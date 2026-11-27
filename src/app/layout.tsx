import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { AppShell } from "@/components/shell/app-shell";
import { catalogEpoch } from "@/lib/db/client";
import { catalogStats } from "@/lib/db/repo";

export const metadata: Metadata = {
  title: "OrbitAI — Debris Conjunction Assessment",
  description:
    "Space debris tracking, conjunction screening, collision probability, physical characterization and evasive maneuver planning.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const stats = catalogStats();
  const epoch = catalogEpoch();

  return (
    <html lang="en">
      <body>
        <AppShell
          catalog={{
            objects: stats.objects,
            satellites: stats.satellites,
            debris: stats.debris,
            conjunctions: stats.conjunctions,
            alerts: stats.alerts,
            epoch: new Date(epoch).toISOString(),
          }}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
