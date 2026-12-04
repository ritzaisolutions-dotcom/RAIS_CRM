/**
 * DM-Fenster (Signal-Monitor v2): aus Stufe und Stand in der DM-Liste wird
 * eine Aktion mit Fälligkeit. Reine Funktion, Datumsangaben als YYYY-MM-DD
 * (Berliner Geschäftstag).
 */
import type { DmAktion } from "./analyze";

export type DmWindowInput = {
  stufe: "A" | "B";
  /** public.linkedin_outreach.status, null = nicht in der DM-Liste. */
  loStatus: string | null;
  /** Tag 0 = letzter Wechsel auf „erstkontakt“. */
  tag0: string | null;
  /** Letzte Statusänderung (für „kein_interesse“ nach 6 Monaten). */
  statusSeit: string | null;
  nextTouch: string | null;
  today: string;
};

export type DmWindowResult = {
  aktion: DmAktion;
  faelligAm: string;
  /** Hinweis für die Anzeige, z. B. „Todesliste, Wiederaufnahme“. */
  hinweis: string | null;
};

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

const later = (a: string, b: string) => (a > b ? a : b);

/** null = kein Outreach (nur Radar, kein Ping). */
export function dmWindow(i: DmWindowInput): DmWindowResult | null {
  const s = i.loStatus;
  const A = i.stufe === "A";

  if (s === "disqualified" || s === "termin_gesetzt") return null;

  if (s === null || s === "connection_sent") {
    return A ? { aktion: "vernetzen", faelligAm: i.today, hinweis: null } : null;
  }
  if (s === "connected") return { aktion: "tag0", faelligAm: i.today, hinweis: null };

  if (s === "erstkontakt") {
    const tag0 = i.tag0;
    if (!tag0 || daysBetween(tag0, i.today) >= 7) return { aktion: "pitch", faelligAm: i.today, hinweis: null };
    return { aktion: "pitch", faelligAm: later(addDays(tag0, A ? 3 : 7), i.today), hinweis: null };
  }

  if (s === "follow_up_1" || s === "follow_up_2") {
    if (A) return { aktion: "fu", faelligAm: i.today, hinweis: null };
    return { aktion: "fu", faelligAm: i.nextTouch ? later(i.nextTouch, i.today) : i.today, hinweis: "Hook für das nächste Follow-up" };
  }

  if (s.startsWith("ghost") || s === "todesliste") {
    return A ? { aktion: "pitch", faelligAm: i.today, hinweis: "Todesliste, Wiederaufnahme" } : null;
  }

  if (s === "kein_interesse") {
    if (!A || !i.statusSeit || daysBetween(i.statusSeit, i.today) < 183) return null;
    return { aktion: "pitch", faelligAm: i.today, hinweis: "Kein Interesse vor über 6 Monaten" };
  }

  return A ? { aktion: "pitch", faelligAm: i.today, hinweis: `Status ${s}` } : null;
}
