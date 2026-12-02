/** Lese-Abfragen für Radar-Seite, Lead-Detail und Einstellungen (Nutzer-Client, RLS). */
import { createClient } from "@/lib/supabase/server";
import type { RadarPlatform, RadarRun } from "@/lib/sales/types";
import { compatibleClient } from "@/lib/ai/providers";
import { apifyConfigured } from "./apify";
import { parseRadarSettings, RADAR_SETTINGS_KEY, type RadarSettings } from "./settings";

export type RadarFeedRow = {
  id: string;
  companyId: string;
  firma: string;
  stadt: string | null;
  platform: RadarPlatform;
  kind: "post" | "profile_change";
  url: string | null;
  postedAt: string | null;
  text: string | null;
  isBuyingSignal: boolean;
  signalType: string | null;
  confidence: number;
  summary: string | null;
  dmOpener: string | null;
  createdAt: string;
  dismissed: boolean;
};

export type RadarFilter = {
  signals: "ja" | "alle";
  platform: "" | RadarPlatform;
  days: number;
};

export async function fetchRadarFeed(filter: RadarFilter, companyId?: string): Promise<RadarFeedRow[]> {
  const supabase = await createClient();
  const since = new Date(Date.now() - filter.days * 24 * 60 * 60 * 1000).toISOString();
  let q = supabase
    .from("radar_signals")
    .select("*")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(300);
  if (filter.signals === "ja") q = q.eq("is_buying_signal", true).is("dismissed_at", null);
  if (companyId) q = q.eq("company_id", companyId);
  const { data: signals } = await q;
  if (!signals?.length) return [];

  const itemIds = signals.map((s) => s.item_id);
  const companyIds = [...new Set(signals.map((s) => s.company_id))];
  const [{ data: items }, { data: companies }] = await Promise.all([
    supabase.from("radar_items").select("id,platform,kind,url,posted_at,text").in("id", itemIds),
    supabase.from("companies").select("id,name,stadt").in("id", companyIds),
  ]);
  const itemById = new Map((items ?? []).map((i) => [i.id, i]));
  const companyById = new Map((companies ?? []).map((c) => [c.id, c]));

  return signals.flatMap((s): RadarFeedRow[] => {
    const it = itemById.get(s.item_id);
    if (!it) return [];
    if (filter.platform && it.platform !== filter.platform) return [];
    const c = companyById.get(s.company_id);
    return [
      {
        id: s.id,
        companyId: s.company_id,
        firma: c?.name ?? "Unbekannter Lead",
        stadt: c?.stadt ?? null,
        platform: it.platform,
        kind: it.kind,
        url: it.url,
        postedAt: it.posted_at,
        text: it.text,
        isBuyingSignal: s.is_buying_signal,
        signalType: s.signal_type,
        confidence: s.confidence,
        summary: s.summary,
        dmOpener: s.dm_opener,
        createdAt: s.created_at,
        dismissed: Boolean(s.dismissed_at),
      },
    ];
  });
}

export type RadarStatus = {
  apify: boolean;
  mistral: boolean;
  running: number;
  pending: number;
  lastRun: RadarRun | null;
  recentRuns: RadarRun[];
};

export async function fetchRadarStatus(): Promise<RadarStatus> {
  const supabase = await createClient();
  const [{ data: runs }, { count: running }, { count: pending }] = await Promise.all([
    supabase.from("radar_runs").select("*").order("started_at", { ascending: false }).limit(6),
    supabase.from("radar_runs").select("id", { count: "exact", head: true }).eq("status", "running"),
    supabase.from("radar_items").select("id", { count: "exact", head: true }).is("analyzed_at", null),
  ]);
  return {
    apify: apifyConfigured(),
    mistral: Boolean(compatibleClient("mistral")),
    running: running ?? 0,
    pending: pending ?? 0,
    lastRun: runs?.[0] ?? null,
    recentRuns: runs ?? [],
  };
}

export async function fetchRadarSettings(): Promise<RadarSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", RADAR_SETTINGS_KEY).maybeSingle();
  return parseRadarSettings(data?.value);
}

/** Lead-Detail: Heat Score + letzte Radar-Bewertungen (inkl. „kein Signal“). */
export async function fetchCompanyRadar(companyId: string): Promise<{ heat: number | null; rows: RadarFeedRow[] }> {
  const supabase = await createClient();
  const [{ data: heat }, rows] = await Promise.all([
    supabase.rpc("lead_heat", { p_company_id: companyId }),
    fetchRadarFeed({ signals: "alle", platform: "", days: 365 }, companyId).catch(() => []),
  ]);
  return {
    heat: typeof heat === "number" ? heat : null,
    rows: [...rows.filter((r) => r.isBuyingSignal && !r.dismissed), ...rows.filter((r) => !r.isBuyingSignal || r.dismissed)].slice(0, 8),
  };
}
