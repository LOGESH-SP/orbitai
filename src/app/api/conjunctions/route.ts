import { NextResponse } from "next/server";
import { listConjunctions, objectMap } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const level = url.searchParams.get("level") ?? "all";
  const status = url.searchParams.get("status") ?? "all";
  const events = listConjunctions({ level, status, limit: 60 });
  const objects = objectMap();

  return NextResponse.json({
    events: events.map((e) => ({
      ...e,
      primary: objects.get(e.primaryId) ?? null,
      secondary: objects.get(e.secondaryId) ?? null,
    })),
  });
}
