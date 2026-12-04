"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeDatabaseError, validationError } from "@/lib/sales/validation";
import { processRadar, startScan } from "./run";
import { RADAR_SETTINGS_KEY, radarSettingsSchema, type RadarSettings } from "./settings";

type Result<T extends object = Record<never, never>> =
  | ({ ok: true; error?: never } & T)
  | ({ error: string; ok?: never } & { [K in keyof T]?: never });

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? supabase : null;
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Scan starten: ohne IDs alle aktiven Leads (Kostenbremse greift), sonst genau diese Leads. */
export async function startRadarScan(input: { companyIds?: string[] } = {}): Promise<
  Result<{ runs: number; profiles: number; note: string | null }>
> {
  const parsed = z.object({ companyIds: z.array(z.string().uuid()).max(500).optional() }).safeParse(input);
  if (!parsed.success) return { error: validationError(parsed.error) };
  if (!(await requireUser())) return { error: "Nicht angemeldet." };

  try {
    const res = await startScan({ trigger: "manual", companyIds: parsed.data.companyIds ?? null });
    return { ok: true, runs: res.runs, profiles: res.profiles, note: res.skipped ?? null };
  } catch (e) {
    return { error: message(e, "Scan konnte nicht gestartet werden.") };
  }
}

/** Fertige Läufe jetzt einsammeln und bewerten (statt auf den Cron zu warten). */
export async function refreshRadar(): Promise<Result<{ collected: number; running: boolean; signals: number }>> {
  const supabase = await requireUser();
  if (!supabase) return { error: "Nicht angemeldet." };
  try {
    const { collect, analyze } = await processRadar();
    const { count } = await supabase
      .from("radar_runs")
      .select("id", { count: "exact", head: true })
      .eq("status", "running");
    revalidatePath("/radar");
    if (analyze.error) return { error: analyze.error };
    return { ok: true, collected: collect.collected, running: (count ?? 0) > 0, signals: analyze.signals };
  } catch (e) {
    return { error: message(e, "Aktualisieren fehlgeschlagen.") };
  }
}

export async function dismissRadarSignal(id: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { error: "Ungültige ID." };
  const supabase = await requireUser();
  if (!supabase) return { error: "Nicht angemeldet." };
  const { error } = await supabase.rpc("radar_dismiss_signal", { p_id: parsed.data });
  if (error) return { error: safeDatabaseError(error, "radar-dismiss") };
  revalidatePath("/radar");
  revalidatePath("/leads");
  return { ok: true };
}

/** DM als kontaktiert markieren (führt die DM-Liste nach SOP nach) oder verwerfen. Versendet nichts. */
export async function finishOutreach(id: string, status: "versendet" | "verworfen"): Promise<Result> {
  const parsed = z.object({ id: z.string().uuid(), status: z.enum(["versendet", "verworfen"]) }).safeParse({ id, status });
  if (!parsed.success) return { error: "Ungültige Eingabe." };
  const supabase = await requireUser();
  if (!supabase) return { error: "Nicht angemeldet." };
  const { data, error } = await supabase.rpc("radar_outreach_done", {
    p_outreach_id: parsed.data.id,
    p_status: parsed.data.status,
  });
  if (error) return { error: safeDatabaseError(error, "radar-outreach-done") };
  if (!data || typeof data !== "object" || Array.isArray(data) || data.ok !== true) {
    return { error: "Eintrag ist schon erledigt." };
  }
  revalidatePath("/radar");
  return { ok: true };
}

export async function saveRadarSettings(input: RadarSettings): Promise<Result> {
  const parsed = radarSettingsSchema.safeParse(input);
  if (!parsed.success) return { error: validationError(parsed.error) };
  const codes = parsed.data.signalTypes.map((t) => t.code.toUpperCase());
  if (new Set(codes).size !== codes.length) return { error: "Signal-Typen müssen eindeutige Codes haben." };

  const supabase = await requireUser();
  if (!supabase) return { error: "Nicht angemeldet." };
  const { error } = await supabase.from("app_settings").upsert({
    key: RADAR_SETTINGS_KEY,
    value: parsed.data,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: safeDatabaseError(error, "radar-settings") };
  revalidatePath("/einstellungen");
  revalidatePath("/radar");
  return { ok: true };
}
