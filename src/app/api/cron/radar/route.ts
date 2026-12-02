import { NextRequest } from "next/server";
import { assertCronAuth } from "@/lib/sales/cronAuth";
import { processRadar } from "@/lib/radar/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Alle 15 Minuten: fertige Apify-Läufe einsammeln und offene Items bewerten. */
export async function GET(req: NextRequest) {
  const denied = assertCronAuth(req);
  if (denied) return denied;

  try {
    const result = await processRadar();
    return Response.json({ ok: true, ...result });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Radar fehlgeschlagen";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
