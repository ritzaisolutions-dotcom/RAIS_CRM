/**
 * Radar-Ablauf (nur Server, service_role):
 *   startScan      → Kandidaten wählen, Apify-Läufe starten
 *   collectRuns    → fertige Läufe einsammeln, Items + Profiländerungen speichern
 *   analyzePending → offene Items je Lead mit Mistral bewerten, Signale anwenden
 */
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { businessToday } from "@/lib/sales/dates";
import type { RadarPlatform } from "@/lib/sales/types";
import { actorInput, apifyConfigured, getDatasetItems, getRunState, startActorRun } from "./apify";
import { analyzeLeadItems, RadarAiNotConfigured, type ItemForAnalysis, type Verdict } from "./analyze";
import {
  canonicalProfileUrl,
  normalizeInstagram,
  normalizeLinkedin,
  profileChange,
  type NormalizedItem,
  type ProfileSnapshot,
  type RadarTarget,
} from "./normalize";
import { parseRadarSettings, RADAR_SETTINGS_KEY, type RadarSettings } from "./settings";

type Admin = ReturnType<typeof createAdminClient>;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Apify-Läufe, die länger hängen, gelten als fehlgeschlagen. */
const RUN_TIMEOUT_MS = 6 * 60 * 60 * 1000;
/** Items, deren Bewertung so lange scheitert, werden ohne Signal abgeschlossen. */
const GIVE_UP_MS = 2 * DAY_MS;

export async function loadRadarSettings(supabase: Admin): Promise<RadarSettings> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", RADAR_SETTINGS_KEY).maybeSingle();
  return parseRadarSettings(data?.value);
}

function revalidateRadar() {
  revalidatePath("/radar");
  revalidatePath("/leads");
  revalidatePath("/wiedervorlagen");
}

/* ------------------------------------------------------------------ */
/* 1. Start                                                            */
/* ------------------------------------------------------------------ */

export type StartResult = { runs: number; profiles: number; skipped?: string };

export async function startScan(input: {
  trigger: "weekly" | "manual";
  companyIds?: string[] | null;
}): Promise<StartResult> {
  if (!apifyConfigured()) throw new Error("APIFY_TOKEN ist nicht gesetzt.");
  const supabase = createAdminClient();
  const settings = await loadRadarSettings(supabase);
  if (input.trigger === "weekly" && !settings.weeklyEnabled) {
    return { runs: 0, profiles: 0, skipped: "Wochenlauf ist in den Einstellungen aus." };
  }

  const { data: candidates, error } = await supabase.rpc("radar_candidates", {
    p_limit: input.companyIds?.length ? 2000 : settings.maxProfiles,
    p_company_ids: input.companyIds?.length ? input.companyIds : null,
  });
  if (error) throw new Error(`Kandidaten: ${error.message}`);
  if (!candidates?.length) return { runs: 0, profiles: 0, skipped: "Keine Leads mit LinkedIn- oder Instagram-Link." };

  const today = businessToday();
  let runs = 0;
  let profiles = 0;

  for (const platform of ["linkedin", "instagram"] as const) {
    const rows = candidates.filter((c) => c.platform === platform);
    const targets: RadarTarget[] = [];
    const seen = new Set<string>();
    let oldest = today;
    for (const r of rows) {
      const url = canonicalProfileUrl(platform, r.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      targets.push({ companyId: r.company_id, url });
      const since = r.last_scanned_at
        ? businessToday(new Date(new Date(r.last_scanned_at).getTime() - DAY_MS))
        : businessToday(new Date(Date.now() - settings.firstScanDays * DAY_MS));
      if (since < oldest) oldest = since;
    }
    if (!targets.length) continue;

    const actor = platform === "linkedin" ? settings.linkedinActor : settings.instagramActor;
    const { runId, datasetId } = await startActorRun(
      actor,
      actorInput(
        platform,
        targets.map((t) => t.url),
        oldest,
      ),
    );
    const { error: insErr } = await supabase.from("radar_runs").insert({
      platform,
      actor_id: actor,
      apify_run_id: runId,
      dataset_id: datasetId,
      trigger: input.trigger,
      targets,
      status: "running",
    });
    if (insErr) throw new Error(`Lauf speichern: ${insErr.message}`);

    const now = new Date().toISOString();
    await supabase
      .from("radar_profile_state")
      .upsert(
        targets.map((t) => ({ company_id: t.companyId, platform, last_scanned_at: now })),
        { onConflict: "company_id,platform" },
      );
    runs++;
    profiles += targets.length;
  }

  revalidatePath("/radar");
  return { runs, profiles };
}

/* ------------------------------------------------------------------ */
/* 2. Einsammeln                                                       */
/* ------------------------------------------------------------------ */

function parseTargets(v: unknown): RadarTarget[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((t) =>
    t && typeof t === "object" && typeof (t as RadarTarget).companyId === "string" && typeof (t as RadarTarget).url === "string"
      ? [{ companyId: (t as RadarTarget).companyId, url: (t as RadarTarget).url }]
      : [],
  );
}

export async function collectRuns(): Promise<{ collected: number; failed: number; items: number }> {
  const supabase = createAdminClient();
  const settings = await loadRadarSettings(supabase);
  const { data: runs } = await supabase
    .from("radar_runs")
    .select("*")
    .eq("status", "running")
    .order("started_at")
    .limit(10);

  let collected = 0;
  let failed = 0;
  let itemCount = 0;

  for (const run of runs ?? []) {
    const fail = async (message: string) => {
      failed++;
      await supabase
        .from("radar_runs")
        .update({ status: "failed", error: message.slice(0, 2000), finished_at: new Date().toISOString() })
        .eq("id", run.id);
    };

    try {
      if (!run.apify_run_id) {
        await fail("Kein Apify-Lauf gespeichert.");
        continue;
      }
      const state = await getRunState(run.apify_run_id);
      if (state.state === "running") {
        if (Date.now() - new Date(run.started_at).getTime() > RUN_TIMEOUT_MS) {
          await fail(`Apify-Lauf hängt (${state.status}).`);
        }
        continue;
      }
      if (state.state === "failed") {
        await fail(`Apify-Lauf ${state.status}.`);
        continue;
      }

      const raw = await getDatasetItems(state.datasetId || run.dataset_id || "");
      const targets = parseTargets(run.targets);
      const normalized =
        run.platform === "linkedin" ? normalizeLinkedin(raw, targets) : normalizeInstagram(raw, targets);

      // Posts älter als das Erstscan-Fenster (z. B. angepinnte) ignorieren.
      const cutoff = new Date(run.started_at).getTime() - (settings.firstScanDays + 1) * DAY_MS;
      const items: NormalizedItem[] = normalized.items.filter(
        (i) => !i.postedAt || new Date(i.postedAt).getTime() >= cutoff,
      );

      // Profiländerungen gegen den gespeicherten Snapshot.
      if (normalized.snapshots.size) {
        const ids = [...normalized.snapshots.keys()];
        const { data: states } = await supabase
          .from("radar_profile_state")
          .select("company_id,snapshot")
          .eq("platform", run.platform)
          .in("company_id", ids);
        const before = new Map((states ?? []).map((s) => [s.company_id, (s.snapshot ?? null) as ProfileSnapshot | null]));
        const now = new Date();
        for (const [companyId, snap] of normalized.snapshots) {
          const change = profileChange(run.platform as RadarPlatform, companyId, before.get(companyId) ?? null, snap, now);
          if (change) items.push(change);
        }
        await supabase.from("radar_profile_state").upsert(
          ids.map((company_id) => ({
            company_id,
            platform: run.platform,
            snapshot: normalized.snapshots.get(company_id) ?? null,
          })),
          { onConflict: "company_id,platform" },
        );
      }

      if (items.length) {
        const { error } = await supabase.from("radar_items").upsert(
          items.map((i) => ({
            company_id: i.companyId,
            run_id: run.id,
            platform: i.platform,
            kind: i.kind,
            external_id: i.externalId,
            url: i.url,
            posted_at: i.postedAt,
            text: i.text,
            raw: i.raw,
          })),
          { onConflict: "platform,external_id", ignoreDuplicates: true },
        );
        if (error) throw new Error(`Items speichern: ${error.message}`);
      }

      itemCount += items.length;
      collected++;
      await supabase
        .from("radar_runs")
        .update({ status: "collected", item_count: items.length, finished_at: new Date().toISOString(), error: null })
        .eq("id", run.id);
    } catch (e) {
      await fail(e instanceof Error ? e.message : "Einsammeln fehlgeschlagen.");
    }
  }

  return { collected, failed, items: itemCount };
}

/* ------------------------------------------------------------------ */
/* 3. Bewerten + Signale anwenden                                      */
/* ------------------------------------------------------------------ */

type PendingItem = {
  id: string;
  company_id: string;
  platform: RadarPlatform;
  kind: "post" | "profile_change";
  url: string | null;
  posted_at: string | null;
  text: string | null;
  created_at: string;
};

async function leadContexts(supabase: Admin, companyIds: string[]) {
  const [{ data: companies }, { data: people }] = await Promise.all([
    supabase.from("companies").select("id,name,stadt").in("id", companyIds),
    supabase
      .from("people")
      .select("company_id,name,ist_entscheider,created_at")
      .in("company_id", companyIds)
      .order("ist_entscheider", { ascending: false })
      .order("created_at"),
  ]);
  const firstPerson = new Map<string, string>();
  for (const p of people ?? []) if (p.name && !firstPerson.has(p.company_id)) firstPerson.set(p.company_id, p.name);
  return new Map(
    (companies ?? []).map((c) => [
      c.id,
      { firma: c.name, stadt: c.stadt ?? null, entscheider: firstPerson.get(c.id) ?? null },
    ]),
  );
}

async function applyVerdicts(supabase: Admin, companyId: string, items: PendingItem[], verdicts: Verdict[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const { error } = await supabase.from("radar_signals").upsert(
    verdicts.map((v) => ({
      company_id: companyId,
      item_id: v.itemId,
      is_buying_signal: v.isBuyingSignal,
      signal_type: v.signalType,
      confidence: v.confidence,
      gewicht: v.gewicht,
      summary: v.summary,
      dm_opener: v.dmOpener,
    })),
    { onConflict: "item_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`Signale speichern: ${error.message}`);

  const hits = verdicts.filter((v) => v.isBuyingSignal);
  if (hits.length) {
    await supabase.from("signals").upsert(
      hits.map((v) => {
        const it = byId.get(v.itemId);
        return {
          company_id: companyId,
          quelle: `radar_${it?.platform ?? "social"}`,
          typ: v.signalType ?? "Sonstiges",
          beschreibung: v.summary,
          url: it?.url ?? null,
          gewicht: v.gewicht,
          signal_datum: it?.posted_at ? businessToday(new Date(it.posted_at)) : businessToday(),
          hash: `radar:${v.itemId}`,
        };
      }),
      { onConflict: "hash", ignoreDuplicates: true },
    );

    // Wiedervorlage heute: ein Notiz-Touch je Lead und Bewertung (idempotent über source_key).
    const types = [...new Set(hits.map((h) => h.signalType ?? "Sonstiges"))].join(", ");
    const first = hits[0];
    const { error: touchErr } = await supabase.rpc("log_touch", {
      p_company_id: companyId,
      p_kanal: "note",
      p_ergebnis: "kein_ergebnis",
      p_notiz: `Radar-Kaufsignal: ${types}. ${first.summary ?? ""}`.trim().slice(0, 1000),
      p_naechster: businessToday(),
      p_source_key: `radar:${first.itemId}`,
    });
    if (touchErr) throw new Error(`Wiedervorlage: ${touchErr.message}`);
  }

  await supabase
    .from("radar_items")
    .update({ analyzed_at: new Date().toISOString() })
    .in(
      "id",
      items.map((i) => i.id),
    );
  return hits.length;
}

export async function analyzePending(opts: { maxLeads?: number; deadlineMs?: number } = {}): Promise<{
  leads: number;
  items: number;
  signals: number;
  error?: string;
}> {
  const supabase = createAdminClient();
  const settings = await loadRadarSettings(supabase);
  const started = Date.now();
  const deadline = opts.deadlineMs ?? 200_000;

  const { data } = await supabase
    .from("radar_items")
    .select("id,company_id,platform,kind,url,posted_at,text,created_at")
    .is("analyzed_at", null)
    .order("created_at")
    .limit(400);
  const pending = (data ?? []) as PendingItem[];
  if (!pending.length) return { leads: 0, items: 0, signals: 0 };

  const groups = new Map<string, PendingItem[]>();
  for (const it of pending) {
    const g = groups.get(it.company_id) ?? [];
    if (g.length < 15) g.push(it);
    groups.set(it.company_id, g);
  }
  const companyIds = [...groups.keys()].slice(0, opts.maxLeads ?? 25);
  const contexts = await leadContexts(supabase, companyIds);

  let leads = 0;
  let items = 0;
  let signals = 0;
  for (const companyId of companyIds) {
    if (Date.now() - started > deadline) break;
    const group = groups.get(companyId)!;
    const ctx = contexts.get(companyId);
    try {
      if (!ctx) throw new Error("Lead nicht gefunden.");
      const forAi: ItemForAnalysis[] = group
        .filter((g) => g.text)
        .map((g) => ({ id: g.id, platform: g.platform, kind: g.kind, postedAt: g.posted_at, text: g.text! }));
      const verdicts = await analyzeLeadItems(settings, ctx, forAi);
      signals += await applyVerdicts(supabase, companyId, group, verdicts);
      leads++;
      items += group.length;
    } catch (e) {
      if (e instanceof RadarAiNotConfigured) return { leads, items, signals, error: e.message };
      const stale = group.filter((g) => Date.now() - new Date(g.created_at).getTime() > GIVE_UP_MS);
      if (stale.length) {
        await supabase
          .from("radar_items")
          .update({ analyzed_at: new Date().toISOString() })
          .in(
            "id",
            stale.map((s) => s.id),
          );
      }
      console.error("[radar] Bewertung fehlgeschlagen", companyId, e instanceof Error ? e.message : e);
    }
  }
  return { leads, items, signals };
}

/** Cron/after(): einsammeln, dann bewerten. */
export async function processRadar() {
  const collect = await collectRuns();
  const analyze = await analyzePending();
  if (collect.collected || collect.failed || analyze.items) revalidateRadar();
  return { collect, analyze };
}
