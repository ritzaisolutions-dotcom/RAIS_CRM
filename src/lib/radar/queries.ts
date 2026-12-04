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
  kind: "post" | "comment" | "profile_change";
  url: string | null;
  postedAt: string | null;
  text: string | null;
  isBuyingSignal: boolean;
  stufe: "A" | "B" | null;
  code: string | null;
  signalType: string | null;
  belegZitat: string | null;
  hook: string | null;
  wettbewerber: boolean;
  confidence: number;
  summary: string | null;
  dmOpener: string | null;
  createdAt: string;
  dismissed: boolean;
};

export type RadarFilter = {
  /** ja = Kaufsignale (A+B), a / b = nur diese Stufe, alle = alle Bewertungen. */
  signals: "ja" | "a" | "b" | "alle";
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
  if (filter.signals !== "alle") q = q.eq("is_buying_signal", true).is("dismissed_at", null);
  if (filter.signals === "a") q = q.eq("stufe", "A");
  if (filter.signals === "b") q = q.eq("stufe", "B");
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

  const rows = signals.flatMap((s): RadarFeedRow[] => {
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
        stufe: s.stufe,
        code: s.code,
        signalType: s.signal_type,
        belegZitat: s.beleg_zitat,
        hook: s.hook,
        wettbewerber: s.wettbewerber,
        confidence: s.confidence,
        summary: s.summary,
        dmOpener: s.dm_opener,
        createdAt: s.created_at,
        dismissed: Boolean(s.dismissed_at),
      },
    ];
  });
  // Stufe A vor B, dann neueste zuerst.
  const rank = (r: RadarFeedRow) => (r.stufe === "A" ? 0 : r.stufe === "B" ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (b.postedAt ?? b.createdAt).localeCompare(a.postedAt ?? a.createdAt));
}

export type OutreachRow = {
  id: string;
  companyId: string;
  firma: string;
  stadt: string | null;
  personName: string | null;
  linkedinUrl: string | null;
  aktion: "tag0" | "pitch" | "fu" | "vernetzen" | null;
  faelligAm: string | null;
  hook: string | null;
  dmText: string | null;
  stufe: "A" | "B" | null;
  code: string | null;
  belegZitat: string | null;
  beschreibung: string | null;
  quelle: string | null;
  signalUrl: string | null;
  signalDatum: string | null;
  dmStatus: string | null;
  heat: number | null;
};

/** „Heute anschreiben“: offene Entwürfe, A vor B, dann nach Fälligkeit. */
export async function fetchOutreachQueue(): Promise<OutreachRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("radar_outreach_queue");
  if (error || !Array.isArray(data)) return [];
  return data.map((r) => ({
    id: r.id,
    companyId: r.company_id,
    firma: r.firma,
    stadt: r.stadt,
    personName: r.person_name,
    linkedinUrl: r.linkedin_url,
    aktion: r.aktion,
    faelligAm: r.faellig_am,
    hook: r.hook,
    dmText: r.dm_text,
    stufe: r.stufe,
    code: r.code,
    belegZitat: r.beleg_zitat,
    beschreibung: r.beschreibung,
    quelle: r.quelle,
    signalUrl: r.signal_url,
    signalDatum: r.signal_datum,
    dmStatus: r.dm_status,
    heat: r.heat_score,
  }));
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
