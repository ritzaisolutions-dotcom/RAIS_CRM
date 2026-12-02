import { NextRequest } from "next/server";
import { assertCronAuth } from "@/lib/sales/cronAuth";
import { startScan } from "@/lib/radar/run";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Wochenscan (Montag 06:00/07:00 Berlin): Apify-Läufe starten. Eingesammelt wird über /api/cron/radar. */
export async function GET(req: NextRequest) {
  const denied = assertCronAuth(req);
  if (denied) return denied;
  try {
    const started = await startScan({ trigger: "weekly" });
    return Response.json({ ok: true, started });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Radar-Wochenscan fehlgeschlagen";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
