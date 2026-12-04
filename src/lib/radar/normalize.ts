/**
 * Apify-Ausgaben → einheitliche Radar-Items. Defensiv, weil Actors ihre
 * Felder ändern: unbekannte Formen werden übersprungen, nicht geworfen.
 */
import { businessToday } from "../sales/dates";
import type { RadarPlatform } from "../sales/types";

export type RadarTarget = { companyId: string; url: string };

export type NormalizedItem = {
  companyId: string;
  platform: RadarPlatform;
  kind: "post" | "comment" | "profile_change";
  externalId: string;
  url: string | null;
  postedAt: string | null;
  text: string | null;
  raw: Record<string, unknown>;
};

export type ProfileSnapshot = Record<string, string | number | null>;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Profil-Kennung aus einer LinkedIn-/Instagram-URL: „in/max-muster“, „company/acme“, „acme_immo“. */
export function profileKey(platform: RadarPlatform, url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return null;
  }
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p).toLowerCase());
  if (platform === "linkedin") {
    const i = parts.findIndex((p) => p === "in" || p === "company" || p === "school" || p === "showcase");
    if (i < 0 || !parts[i + 1]) return null;
    const kind = parts[i] === "in" ? "in" : "company";
    return `${kind}/${parts[i + 1]}`;
  }
  const first = parts[0];
  if (!first || ["p", "reel", "reels", "explore", "stories", "tv"].includes(first)) return null;
  return first.replace(/^@/, "");
}

/** Saubere Ziel-URL für den Actor. */
export function canonicalProfileUrl(platform: RadarPlatform, url: string): string | null {
  const key = profileKey(platform, url);
  if (!key) return null;
  return platform === "linkedin" ? `https://www.linkedin.com/${key}/` : `https://www.instagram.com/${key}/`;
}

function toIso(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v;
    return new Date(ms).toISOString();
  }
  const s = str(v);
  if (!s) return null;
  if (/^\d{10,13}$/.test(s)) return toIso(Number(s));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function clip(text: string | null, max = 6000): string | null {
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Nur die für Prüfung und Anzeige nötigen Felder behalten (keine Kommentare/Reaktionen Dritter). */
function slimRaw(item: Obj, keys: string[]): Obj {
  const out: Obj = {};
  for (const k of keys) if (k in item) out[k] = item[k];
  return out;
}

function buildIndex(platform: RadarPlatform, targets: RadarTarget[]) {
  const map = new Map<string, string>();
  for (const t of targets) {
    const key = profileKey(platform, t.url);
    if (key) map.set(key, t.companyId);
  }
  return map;
}

/* ------------------------------------------------------------------ */
/* LinkedIn (harvestapi/linkedin-profile-posts, auch Company-URLs)     */
/* ------------------------------------------------------------------ */

function linkedinCandidates(item: Obj): (string | null)[] {
  const query = isObj(item.query) ? item.query : {};
  const author = isObj(item.author) ? item.author : {};
  const pid = str(author.publicIdentifier);
  const universal = str(author.universalName);
  return [
    str(query.targetUrl),
    str(query.url),
    str(query.profileUrl),
    str(item.inputUrl),
    str(item.targetUrl),
    str(author.linkedinUrl),
    str(author.url),
    pid ? `https://www.linkedin.com/in/${pid}/` : null,
    universal ? `https://www.linkedin.com/company/${universal}/` : null,
  ];
}

export function normalizeLinkedin(
  items: unknown[],
  targets: RadarTarget[],
): { items: NormalizedItem[]; snapshots: Map<string, ProfileSnapshot> } {
  const index = buildIndex("linkedin", targets);
  const out: NormalizedItem[] = [];
  const snapshots = new Map<string, ProfileSnapshot>();
  const single = targets.length === 1 ? targets[0].companyId : null;

  for (const it of items) {
    if (!isObj(it)) continue;
    if (str(it.type) && !["post", "article"].includes(String(it.type).toLowerCase())) continue;

    let companyId: string | null = null;
    for (const c of linkedinCandidates(it)) {
      const key = profileKey("linkedin", c);
      if (key && index.has(key)) {
        companyId = index.get(key)!;
        break;
      }
    }
    companyId ??= single;
    if (!companyId) continue;

    const postedAtObj = isObj(it.postedAt) ? it.postedAt : null;
    const postedAt =
      toIso(postedAtObj?.timestamp) ?? toIso(postedAtObj?.date) ?? toIso(it.postedAt) ?? toIso(it.postedDate);
    const text = clip(str(it.content) ?? str(it.text) ?? str(it.commentary));
    const url = str(it.linkedinUrl) ?? str(it.url) ?? str(it.postUrl);
    const id = str(it.id) ?? str(it.urn) ?? str(it.entityId) ?? url;
    if (!id || !text) continue;

    out.push({
      companyId,
      platform: "linkedin",
      kind: "post",
      externalId: `li:${id}`,
      url,
      postedAt,
      text,
      raw: slimRaw(it, ["id", "linkedinUrl", "postedAt", "author", "engagement", "type"]),
    });

    const author = isObj(it.author) ? it.author : null;
    const headline = str(author?.info) ?? str(author?.headline) ?? str(author?.position);
    if (headline && !snapshots.has(companyId)) snapshots.set(companyId, { headline });
  }
  return { items: out, snapshots };
}

/* ------------------------------------------------------------------ */
/* LinkedIn-Kommentare des GF (harvestapi/linkedin-profile-comments)   */
/* ------------------------------------------------------------------ */

export function normalizeLinkedinComments(items: unknown[], targets: RadarTarget[]): NormalizedItem[] {
  const index = buildIndex("linkedin", targets);
  const single = targets.length === 1 ? targets[0].companyId : null;
  const out: NormalizedItem[] = [];
  for (const it of items) {
    if (!isObj(it) || str(it.error)) continue;
    const query = isObj(it.query) ? it.query : {};
    const actor = isObj(it.actor) ? it.actor : isObj(it.author) ? it.author : {};
    const pid = str(actor.publicIdentifier);
    const candidates = [
      str(query.profile),
      str(query.profileUrl),
      str(query.targetUrl),
      str(query.url),
      str(it.inputUrl),
      str(it.profileUrl),
      str(actor.linkedinUrl),
      pid ? `https://www.linkedin.com/in/${pid}/` : null,
    ];
    let companyId: string | null = null;
    for (const c of candidates) {
      const key = profileKey("linkedin", c);
      if (key && index.has(key)) {
        companyId = index.get(key)!;
        break;
      }
    }
    companyId ??= single;
    if (!companyId) continue;

    const text = clip(str(it.commentary) ?? str(it.text) ?? str(it.content) ?? str(it.comment));
    const url = str(it.linkedinUrl) ?? str(it.commentUrl) ?? str(it.url) ?? str(it.postUrl);
    const id = str(it.id) ?? str(it.urn) ?? url;
    if (!id || !text) continue;
    const post = isObj(it.post) ? it.post : null;
    const postText = str(post?.content) ?? str(post?.text) ?? str(it.postContent);
    const createdAtObj = isObj(it.createdAt) ? it.createdAt : null;
    out.push({
      companyId,
      platform: "linkedin",
      kind: "comment",
      externalId: `lic:${id}`,
      url,
      postedAt: toIso(createdAtObj?.timestamp) ?? toIso(it.createdAt) ?? toIso(it.postedAt) ?? toIso(it.date),
      text: clip(postText ? `${text}

(Kommentar unter: ${postText.slice(0, 600)})` : text),
      raw: slimRaw(it, ["id", "linkedinUrl", "createdAt", "postedAt"]),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Instagram (apify/instagram-scraper, resultsType "details")          */
/* ------------------------------------------------------------------ */

function instagramPost(companyId: string, p: Obj): NormalizedItem | null {
  const shortCode = str(p.shortCode) ?? str(p.shortcode);
  const id = shortCode ?? str(p.id) ?? (num(p.id) !== null ? String(p.id) : null);
  const text = clip(str(p.caption));
  if (!id || !text) return null;
  return {
    companyId,
    platform: "instagram",
    kind: "post",
    externalId: `ig:${id}`,
    url: str(p.url) ?? (shortCode ? `https://www.instagram.com/p/${shortCode}/` : null),
    postedAt: toIso(p.timestamp) ?? toIso(p.taken_at_timestamp),
    text,
    raw: slimRaw(p, ["id", "shortCode", "url", "timestamp", "type", "likesCount", "commentsCount", "isPinned"]),
  };
}

export function normalizeInstagram(
  items: unknown[],
  targets: RadarTarget[],
): { items: NormalizedItem[]; snapshots: Map<string, ProfileSnapshot> } {
  const index = buildIndex("instagram", targets);
  const out: NormalizedItem[] = [];
  const snapshots = new Map<string, ProfileSnapshot>();

  for (const it of items) {
    if (!isObj(it) || str(it.error)) continue;
    const username = str(it.username) ?? str(it.ownerUsername);
    const key =
      profileKey("instagram", str(it.inputUrl)) ??
      (username ? username.toLowerCase() : null) ??
      profileKey("instagram", str(it.url));
    const companyId = key ? index.get(key) : undefined;
    if (!companyId) continue;

    if ("biography" in it || "followersCount" in it || "latestPosts" in it) {
      snapshots.set(companyId, {
        biography: str(it.biography),
        fullName: str(it.fullName),
        externalUrl: str(it.externalUrl),
        businessCategoryName: str(it.businessCategoryName),
        followersCount: num(it.followersCount),
        postsCount: num(it.postsCount),
      });
      const posts = Array.isArray(it.latestPosts) ? it.latestPosts : [];
      for (const p of posts) {
        if (!isObj(p)) continue;
        const n = instagramPost(companyId, p);
        if (n) out.push(n);
      }
      continue;
    }
    const n = instagramPost(companyId, it);
    if (n) out.push(n);
  }
  return { items: out, snapshots };
}

/* ------------------------------------------------------------------ */
/* Profiländerungen                                                    */
/* ------------------------------------------------------------------ */

const SNAPSHOT_TEXT_FIELDS: Record<string, string> = {
  headline: "Headline",
  biography: "Bio",
  fullName: "Name",
  externalUrl: "Link in Bio",
  businessCategoryName: "Kategorie",
};

/**
 * Textänderungen zwischen zwei Snapshots als Item. Follower-Zahlen allein sind
 * kein Signal (zu viel Rauschen). Erster Scan (kein alter Snapshot) → nichts.
 */
export function profileChange(
  platform: RadarPlatform,
  companyId: string,
  before: ProfileSnapshot | null,
  after: ProfileSnapshot,
  now: Date,
): NormalizedItem | null {
  if (!before) return null;
  const lines: string[] = [];
  for (const [field, label] of Object.entries(SNAPSHOT_TEXT_FIELDS)) {
    const a = before[field] ?? null;
    const b = after[field] ?? null;
    if (b === null || a === b) continue;
    lines.push(`${label} geändert.\nVorher: ${a ?? "(leer)"}\nJetzt: ${b}`);
  }
  if (!lines.length) return null;
  const day = businessToday(now);
  return {
    companyId,
    platform,
    kind: "profile_change",
    externalId: `${platform === "linkedin" ? "li" : "ig"}:profile:${companyId}:${day}`,
    url: null,
    postedAt: now.toISOString(),
    text: clip(lines.join("\n\n")),
    raw: { before, after },
  };
}
