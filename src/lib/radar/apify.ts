/**
 * Apify-REST (nur Server). Token aus APIFY_TOKEN, nie im Client.
 * Läufe werden asynchron gestartet und später eingesammelt, weil Scrapes
 * länger dauern können als eine Vercel-Function laufen darf.
 */

const API = "https://api.apify.com/v2";

export function apifyConfigured(): boolean {
  return Boolean(process.env.APIFY_TOKEN?.trim());
}

function token(): string {
  const t = process.env.APIFY_TOKEN?.trim();
  if (!t) throw new Error("APIFY_TOKEN ist nicht gesetzt.");
  return t;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Apify ${res.status}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/** „user/name“ → „user~name“ (Apify-API-Schreibweise). */
const actorPath = (actor: string) => encodeURIComponent(actor.replace("/", "~"));

export type ScrapeKind = "linkedin" | "linkedin_comments" | "instagram";

/** Actor-Input je Scrape-Art. `sinceYmd` = ältestes Datum (YYYY-MM-DD), `days` = Zeitraum. */
export function actorInput(kind: ScrapeKind, urls: string[], sinceYmd: string, days: number): Record<string, unknown> {
  if (kind === "linkedin") {
    return {
      targetUrls: urls,
      maxPosts: 5,
      postedLimitDate: sinceYmd,
      includeReposts: false,
      includeQuotePosts: true,
      scrapeReactions: false,
      scrapeComments: false,
    };
  }
  if (kind === "linkedin_comments") {
    return {
      profiles: urls,
      maxItems: 3,
      postedLimit: days <= 7 ? "week" : "month",
    };
  }
  return {
    directUrls: urls,
    resultsType: "details",
    resultsLimit: 12,
    onlyPostsNewerThan: sinceYmd,
    addParentData: false,
  };
}

/** Kostendeckel je Lauf (USD), wie im Signal-Monitor v2. */
export const MAX_CHARGE_USD: Record<ScrapeKind, number> = {
  linkedin: 1.5,
  linkedin_comments: 1,
  instagram: 1.5,
};

type RunData = {
  id: string;
  status: string;
  defaultDatasetId: string;
};

export async function startActorRun(
  actor: string,
  input: Record<string, unknown>,
  maxTotalChargeUsd?: number,
): Promise<{ runId: string; datasetId: string }> {
  const qs = maxTotalChargeUsd ? `?maxTotalChargeUsd=${maxTotalChargeUsd}` : "";
  const { data } = await call<{ data: RunData }>(`/acts/${actorPath(actor)}/runs${qs}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return { runId: data.id, datasetId: data.defaultDatasetId };
}

export type RunState = "running" | "succeeded" | "failed";

export async function getRunState(runId: string): Promise<{ state: RunState; status: string; datasetId: string }> {
  const { data } = await call<{ data: RunData }>(`/actor-runs/${encodeURIComponent(runId)}`);
  const s = data.status;
  const state: RunState =
    s === "SUCCEEDED" ? "succeeded" : ["READY", "RUNNING"].includes(s) ? "running" : "failed";
  return { state, status: s, datasetId: data.defaultDatasetId };
}

/** Alle Dataset-Items (seitenweise, Obergrenze gegen Ausreißer). */
export async function getDatasetItems(datasetId: string, max = 5000): Promise<unknown[]> {
  const out: unknown[] = [];
  const limit = 500;
  for (let offset = 0; offset < max; offset += limit) {
    const res = await fetch(
      `${API}/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json&limit=${limit}&offset=${offset}`,
      {
        headers: { Authorization: `Bearer ${token()}` },
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!res.ok) throw new Error(`Apify-Dataset ${res.status}`);
    const page = (await res.json()) as unknown[];
    out.push(...page);
    if (page.length < limit) break;
  }
  return out;
}
