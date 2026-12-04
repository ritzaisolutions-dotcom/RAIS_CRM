/**
 * Radar / Signal-Monitor v2 (nur Server, service_role):
 *   startScan      → Kandidaten wählen, Apify-Läufe starten (Posts, Kommentare, Instagram)
 *   collectRuns    → fertige Läufe einsammeln, Items + Profiländerungen speichern
 *   analyzePending → Vorfilter, Bewertung je Lead (Mistral), Signale, Outreach nach DM-Fenster
 */
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { businessToday } from "@/lib/sales/dates";
import type { RadarPlatform } from "@/lib/sales/types";
import {
  actorInput,
  apifyConfigured,
  getDatasetItems,
  getRunState,
  MAX_CHARGE_USD,
  startActorRun,
  type ScrapeKind,
} from "./apify";
import {
  analyzeLeadItems,
  RadarAiNotConfigured,
  writeDm,
  type ItemForAnalysis,
  type ItemKind,
  type LeadContext,
  type Verdict,
} from "./analyze";
import {
  canonicalProfileUrl,
  normalizeInstagram,
  normalizeLinkedin,
  normalizeLinkedinComments,
  profileChange,
  type NormalizedItem,
  type ProfileSnapshot,
  type RadarTarget,
} from "./normalize";
import { parseRadarSettings, passesPrefilter, RADAR_SETTINGS_KEY, type RadarSettings } from "./settings";
import { dmWindow } from "./window";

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

  // Wochenlauf: letzte Woche; Handstart und Profile ohne früheren Scan: Erstscan-Fenster.
  let runs = 0;
  let profiles = 0;

  for (const platform of ["linkedin", "instagram"] as const) {
    const rows = candidates.filter((c) => c.platform === platform);
    const targets: RadarTarget[] = [];
    const seen = new Set<string>();
    let days = input.trigger === "weekly" ? settings.weeklyDays : settings.firstScanDays;
    for (const r of rows) {
      const url = canonicalProfileUrl(platform, r.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      targets.push({ companyId: r.company_id, url });
      if (!r.last_scanned_at) days = Math.max(days, settings.firstScanDays);
    }
    if (!targets.length) continue;
    const since = businessToday(new Date(Date.now() - (days + 1) * DAY_MS));

    const kinds: ScrapeKind[] =
      platform === "instagram"
        ? ["instagram"]
        : settings.scanComments
          ? ["linkedin", "linkedin_comments"]
          : ["linkedin"];

    for (const kind of kinds) {
      // Kommentare gibt es nur für Personenprofile.
      const kindTargets = kind === "linkedin_comments" ? targets.filter((t) => t.url.includes("/in/")) : targets;
      if (!kindTargets.length) continue;
      const actor =
        kind === "linkedin"
          ? settings.linkedinActor
          : kind === "linkedin_comments"
            ? settings.linkedinCommentsActor
            : settings.instagramActor;
      const { runId, datasetId } = await startActorRun(
        actor,
        actorInput(
          kind,
          kindTargets.map((t) => t.url),
          since,
          days,
        ),
        MAX_CHARGE_USD[kind],
      );
      const { error: insErr } = await supabase.from("radar_runs").insert({
        platform,
        actor_id: actor,
        apify_run_id: runId,
        dataset_id: datasetId,
        trigger: input.trigger,
        targets: kindTargets,
        status: "running",
      });
      if (insErr) throw new Error(`Lauf speichern: ${insErr.message}`);
      runs++;
    }

    const now = new Date().toISOString();
    await supabase
      .from("radar_profile_state")
      .upsert(
        targets.map((t) => ({ company_id: t.companyId, platform, last_scanned_at: now })),
        { onConflict: "company_id,platform" },
      );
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
      const isComments = run.actor_id === settings.linkedinCommentsActor || /comment/i.test(run.actor_id);
      const normalized =
        run.platform === "instagram"
          ? normalizeInstagram(raw, targets)
          : isComments
            ? { items: normalizeLinkedinComments(raw, targets), snapshots: new Map<string, ProfileSnapshot>() }
            : normalizeLinkedin(raw, targets);

      // Ältere Beiträge (z. B. angepinnte) ignorieren.
      const cutoff = new Date(run.started_at).getTime() - (settings.firstScanDays + 1) * DAY_MS;
      const items: NormalizedItem[] = normalized.items.filter(
        (i) => !i.postedAt || new Date(i.postedAt).getTime() >= cutoff,
      );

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
/* 3. Bewerten, Signale, Outreach                                      */
/* ------------------------------------------------------------------ */

type PendingItem = {
  id: string;
  company_id: string;
  platform: RadarPlatform;
  kind: ItemKind;
  url: string | null;
  posted_at: string | null;
  text: string | null;
  created_at: string;
};

type LeadInfo = LeadContext & {
  personId: string | null;
  lo: { id: string; status: string; nextTouch: string | null; statusSeit: string | null; tag0: string | null } | null;
};

async function leadInfos(supabase: Admin, companyIds: string[]): Promise<Map<string, LeadInfo>> {
  const [{ data: companies }, { data: people }, { data: lo }] = await Promise.all([
    supabase.from("companies").select("id,name,stadt").in("id", companyIds),
    supabase
      .from("people")
      .select("id,company_id,name,ist_entscheider,created_at,wettbewerber")
      .in("company_id", companyIds)
      .order("ist_entscheider", { ascending: false })
      .order("created_at"),
    supabase.rpc("radar_dm_status", { p_company_ids: companyIds }),
  ]);
  const firstPerson = new Map<string, { id: string; name: string }>();
  for (const p of people ?? []) if (!firstPerson.has(p.company_id)) firstPerson.set(p.company_id, { id: p.id, name: p.name });
  const loByCompany = new Map<string, LeadInfo["lo"]>();
  for (const l of lo ?? []) {
    if (!loByCompany.has(l.company_id)) {
      loByCompany.set(l.company_id, {
        id: l.id,
        status: l.status,
        nextTouch: l.next_touch_date,
        statusSeit: l.status_seit,
        tag0: l.tag0,
      });
    }
  }
  return new Map(
    (companies ?? []).map((c) => {
      const p = firstPerson.get(c.id) ?? null;
      return [
        c.id,
        {
          firma: c.name,
          stadt: c.stadt ?? null,
          entscheider: p?.name ?? null,
          personId: p?.id ?? null,
          lo: loByCompany.get(c.id) ?? null,
        },
      ];
    }),
  );
}

const STUFE_RANK = { A: 0, B: 1 } as const;

/** Stärkstes Signal: A vor B, dann Sicherheit, dann neuer. */
export function strongest(verdicts: Verdict[], items: Map<string, PendingItem>): Verdict | null {
  const hits = verdicts.filter((v) => v.isBuyingSignal && v.stufe);
  hits.sort(
    (a, b) =>
      STUFE_RANK[a.stufe!] - STUFE_RANK[b.stufe!] ||
      b.confidence - a.confidence ||
      (items.get(b.itemId)?.posted_at ?? "").localeCompare(items.get(a.itemId)?.posted_at ?? ""),
  );
  return hits[0] ?? null;
}

function signalQuelle(it: PendingItem | undefined): string {
  if (!it) return "radar";
  if (it.platform === "instagram") return "instagram";
  return it.kind === "comment" ? "linkedin_kommentar" : "linkedin";
}

async function applyVerdicts(
  supabase: Admin,
  settings: RadarSettings,
  companyId: string,
  lead: LeadInfo,
  items: PendingItem[],
  verdicts: Verdict[],
): Promise<{ signals: number; outreach: boolean }> {
  const byId = new Map(items.map((i) => [i.id, i]));

  const { error } = await supabase.from("radar_signals").upsert(
    verdicts.map((v) => ({
      company_id: companyId,
      item_id: v.itemId,
      is_buying_signal: v.isBuyingSignal,
      stufe: v.stufe,
      code: v.code,
      signal_type: v.signalType,
      beleg_zitat: v.belegZitat,
      hook: v.hook,
      wettbewerber: v.wettbewerber,
      confidence: v.confidence,
      gewicht: v.gewicht,
      summary: v.summary ?? v.note,
      dm_opener: null,
    })),
    { onConflict: "item_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`Bewertungen speichern: ${error.message}`);

  // Wettbewerber: markieren, kein Signal, kein Outreach.
  if (verdicts.some((v) => v.wettbewerber)) {
    if (lead.personId) await supabase.from("people").update({ wettbewerber: true }).eq("id", lead.personId);
    await markAnalyzed(supabase, items);
    return { signals: 0, outreach: false };
  }

  const hits = verdicts.filter((v) => v.isBuyingSignal);
  let outreach = false;
  if (hits.length) {
    const { data: inserted } = await supabase
      .from("signals")
      .upsert(
        hits.map((v) => {
          const it = byId.get(v.itemId);
          return {
            company_id: companyId,
            person_id: lead.personId,
            quelle: signalQuelle(it),
            typ: v.code ?? "radar",
            stufe: v.stufe,
            code: v.code,
            beleg_zitat: v.belegZitat,
            hook: v.hook,
            sicher: v.confidence / 100,
            beschreibung: v.summary,
            url: it?.url ?? null,
            gewicht: v.gewicht,
            signal_datum: it?.posted_at ? businessToday(new Date(it.posted_at)) : businessToday(),
            hash: `radar:${v.itemId}`,
          };
        }),
        { onConflict: "hash" },
      )
      .select("id");
    const signalIds = (inserted ?? []).map((s) => s.id);

    const best = strongest(hits, byId)!;
    const win = dmWindow({
      stufe: best.stufe!,
      loStatus: lead.lo?.status ?? null,
      tag0: lead.lo?.tag0 ?? null,
      statusSeit: lead.lo?.statusSeit ?? null,
      nextTouch: lead.lo?.nextTouch ?? null,
      today: businessToday(),
    });

    if (win) {
      const { data: open } = await supabase
        .from("outreach")
        .select("id,signal_ids,aktion,hook")
        .eq("company_id", companyId)
        .in("status", ["entwurf", "freigegeben"])
        .maybeSingle();
      const openStufeA = open ? await outreachHasA(supabase, open.signal_ids) : false;
      const replace = !open || (best.stufe === "A" && !openStufeA);
      const dmText = replace ? await writeDm(settings, lead, best, win.aktion).catch(() => null) : null;

      if (!open) {
        await supabase.from("outreach").insert({
          company_id: companyId,
          person_id: lead.personId,
          signal_ids: signalIds,
          hook: best.hook,
          aktion: win.aktion,
          faellig_am: win.faelligAm,
          dm_text: dmText,
          status: "entwurf",
        });
      } else {
        await supabase
          .from("outreach")
          .update({
            signal_ids: [...new Set([...(open.signal_ids ?? []), ...signalIds])],
            ...(replace ? { hook: best.hook, aktion: win.aktion, faellig_am: win.faelligAm, dm_text: dmText } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", open.id);
      }
      outreach = true;

      // Wiedervorlage auf den Fälligkeitstag (append-only über log_touch, idempotent).
      const { error: touchErr } = await supabase.rpc("log_touch", {
        p_company_id: companyId,
        p_kanal: "note",
        p_ergebnis: "kein_ergebnis",
        p_person_id: lead.personId,
        p_notiz: `Radar ${best.stufe} ${best.code}: ${best.summary ?? ""}${win.hinweis ? ` (${win.hinweis})` : ""}`
          .trim()
          .slice(0, 1000),
        p_naechster: win.faelligAm,
        p_source_key: `radar:${best.itemId}`,
      });
      if (touchErr) throw new Error(`Wiedervorlage: ${touchErr.message}`);
    }
  }

  await markAnalyzed(supabase, items);
  return { signals: hits.length, outreach };
}

async function outreachHasA(supabase: Admin, ids: string[] | null): Promise<boolean> {
  if (!ids?.length) return false;
  const { count } = await supabase.from("signals").select("id", { count: "exact", head: true }).in("id", ids).eq("stufe", "A");
  return (count ?? 0) > 0;
}

async function markAnalyzed(supabase: Admin, items: { id: string }[]) {
  if (!items.length) return;
  await supabase
    .from("radar_items")
    .update({ analyzed_at: new Date().toISOString() })
    .in(
      "id",
      items.map((i) => i.id),
    );
}

export async function analyzePending(opts: { maxLeads?: number; deadlineMs?: number } = {}): Promise<{
  leads: number;
  items: number;
  prefiltered: number;
  signals: number;
  outreach: number;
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
    .limit(600);
  const pending = (data ?? []) as PendingItem[];
  const result = { leads: 0, items: 0, prefiltered: 0, signals: 0, outreach: 0 };
  if (!pending.length) return result;

  // Vorfilter (Kostenbremse): Texte ohne Stichwort gehen nicht an die KI.
  const pass: PendingItem[] = [];
  const drop: PendingItem[] = [];
  for (const it of pending) {
    if (it.text && (it.kind === "profile_change" || passesPrefilter(it.text, settings.vorfilter))) pass.push(it);
    else drop.push(it);
  }
  await markAnalyzed(supabase, drop);
  result.prefiltered = drop.length;

  const groups = new Map<string, PendingItem[]>();
  for (const it of pass) {
    const g = groups.get(it.company_id) ?? [];
    if (g.length < 15) g.push(it);
    groups.set(it.company_id, g);
  }
  const companyIds = [...groups.keys()].slice(0, opts.maxLeads ?? 25);
  if (!companyIds.length) return result;
  const infos = await leadInfos(supabase, companyIds);

  for (const companyId of companyIds) {
    if (Date.now() - started > deadline) break;
    const group = groups.get(companyId)!;
    const lead = infos.get(companyId);
    try {
      if (!lead) throw new Error("Lead nicht gefunden.");
      const forAi: ItemForAnalysis[] = group.map((g) => ({
        id: g.id,
        platform: g.platform,
        kind: g.kind,
        postedAt: g.posted_at,
        text: g.text!,
      }));
      const verdicts = await analyzeLeadItems(settings, lead, forAi);
      const r = await applyVerdicts(supabase, settings, companyId, lead, group, verdicts);
      result.leads++;
      result.items += group.length;
      result.signals += r.signals;
      if (r.outreach) result.outreach++;
    } catch (e) {
      if (e instanceof RadarAiNotConfigured) return { ...result, error: e.message };
      const stale = group.filter((g) => Date.now() - new Date(g.created_at).getTime() > GIVE_UP_MS);
      await markAnalyzed(supabase, stale);
      console.error("[radar] Bewertung fehlgeschlagen", companyId, e instanceof Error ? e.message : e);
    }
  }

  if (result.signals) await supabase.rpc("recompute_heat_scores");
  return result;
}

/** Cron/after(): einsammeln, dann bewerten. */
export async function processRadar() {
  const collect = await collectRuns();
  const analyze = await analyzePending();
  if (collect.collected || collect.failed || analyze.items || analyze.prefiltered) revalidateRadar();
  return { collect, analyze };
}
