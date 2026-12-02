/**
 * Radar-Einstellungen (app_settings, Key `radar`): Prompts, ICP, Signal-Typen,
 * Modell, Kostenbremse, Apify-Actors. Reine Daten + Defaults, ohne Server-Code,
 * damit Client-Formular und Server dieselbe Form teilen.
 */
import { z } from "zod";

export const RADAR_SETTINGS_KEY = "radar";

export const signalTypeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  beschreibung: z.string().trim().max(600).default(""),
  aktiv: z.boolean().default(true),
  /** Punkte für den Heat Score (0–50), wenn ein Signal dieses Typs gefunden wird. */
  gewicht: z.number().int().min(0).max(50).default(20),
});
export type SignalType = z.infer<typeof signalTypeSchema>;

export const radarSettingsSchema = z.object({
  weeklyEnabled: z.boolean().default(true),
  maxProfiles: z.number().int().min(1).max(1000).default(200),
  /** Erster Scan eines Profils: so viele Tage zurück. */
  firstScanDays: z.number().int().min(1).max(180).default(30),
  /** Ab dieser Sicherheit (0–100) zählt ein Urteil als Kaufsignal. */
  minConfidence: z.number().int().min(0).max(100).default(60),
  model: z.string().trim().min(1).max(100).default("mistral-medium-latest"),
  icp: z.string().trim().max(4000),
  signalPrompt: z.string().trim().max(8000),
  dmPrompt: z.string().trim().max(8000),
  signalTypes: z.array(signalTypeSchema).min(1).max(30),
  linkedinActor: z.string().trim().min(3).max(120).default("harvestapi/linkedin-profile-posts"),
  instagramActor: z.string().trim().min(3).max(120).default("apify/instagram-scraper"),
});
export type RadarSettings = z.infer<typeof radarSettingsSchema>;

export const FALLBACK_SIGNAL_TYPE = "Sonstiges";

export const DEFAULT_SIGNAL_TYPES: SignalType[] = [
  {
    name: "Anfragen-Überlastung",
    beschreibung:
      "Klagt über zu viele Anfragen, langsame Reaktionszeiten, volle Postfächer, Besichtigungs-Chaos oder fehlende Zeit fürs Kerngeschäft.",
    aktiv: true,
    gewicht: 35,
  },
  {
    name: "Mitarbeitersuche",
    beschreibung:
      "Sucht Assistenz, Backoffice, Vertriebsinnendienst, Immobilienkaufmann/-frau oder neue Makler. Zeigt Arbeitslast und Wachstum.",
    aktiv: true,
    gewicht: 30,
  },
  {
    name: "Wachstum/Expansion",
    beschreibung: "Neues Büro, neue Region, Team wächst, Jubiläum mit Wachstumszahlen, Übernahme.",
    aktiv: true,
    gewicht: 25,
  },
  {
    name: "Tool-/CRM-Wechsel",
    beschreibung:
      "Spricht über Digitalisierung, KI, Automatisierung, CRM (onOffice, Propstack, FLOWFACT) oder sucht neue Software.",
    aktiv: true,
    gewicht: 25,
  },
  {
    name: "Werbung gestartet",
    beschreibung: "Startet Kampagnen, Ads, Eigentümer-Akquise-Offensiven oder neue Lead-Kanäle.",
    aktiv: true,
    gewicht: 20,
  },
  {
    name: "Neugründung/Führungswechsel",
    beschreibung: "Neue Firma, neuer Geschäftsführer, Nachfolge, Rebranding.",
    aktiv: true,
    gewicht: 20,
  },
  {
    name: "Akquise-Offensive",
    beschreibung: "Viele neue Objekte, Vermarktungsoffensive, Hinweise auf steigendes Anfragevolumen.",
    aktiv: true,
    gewicht: 15,
  },
  {
    name: "Event/Messe",
    beschreibung: "Besucht oder spricht auf Messen/Events zu Prozessen, PropTech, Vertrieb (Gesprächsanlass).",
    aktiv: true,
    gewicht: 10,
  },
  {
    name: FALLBACK_SIGNAL_TYPE,
    beschreibung: "Echtes Kaufsignal, das in keinen anderen Typ passt.",
    aktiv: true,
    gewicht: 10,
  },
];

export const DEFAULT_ICP = [
  "RAIS (Ritz AI Solutions) automatisiert für Immobilienmakler die Bearbeitung eingehender Anfragen:",
  "Anfragen werden in Minuten beantwortet und qualifiziert, Interessenten buchen sich selbst Termine.",
  "Zielkunden: inhabergeführte Maklerbüros in Deutschland mit 5 bis 25 Mitarbeitenden,",
  "hohem Anfragevolumen über Portale (ImmoScout24, Immowelt), CRM vorhanden (onOffice, Propstack) oder geplant.",
  "Nicht passend: Solo-Makler, Franchise-Netzwerke (VON POLL, RE/MAX, Engel & Völkers, DAHLER, FALC, iad),",
  "bankgebundene Büros (LBS, Sparkasse, Volksbank), Hausverwaltungen.",
  "RAIS liefert keine Bonitätsprüfung und keine Objektbewertung.",
].join(" ");

export const DEFAULT_SIGNAL_PROMPT = [
  "Du prüfst Social-Media-Aktivität eines Leads auf echte Kaufsignale für unser Angebot.",
  "Ein Kaufsignal ist etwas, das einen konkreten Gesprächsanlass JETZT liefert:",
  "Schmerz, Wachstum, Veränderung oder Investitionsbereitschaft passend zu unserem Angebot.",
  "Kein Kaufsignal: reine Objektwerbung, Glückwünsche, Feiertagsgrüße, Reposts ohne eigene Aussage, allgemeine Branchennews.",
  "Sei streng. Lieber kein Signal als ein schwaches. Erfinde nichts, nur was im Text steht.",
].join(" ");

export const DEFAULT_DM_PROMPT = [
  "Schreib einen LinkedIn-DM-Einstieg nach RAIS Skript 2, Du-Form, unter 50 Wörtern, genau zwei Absätze.",
  "Absatz 1: 'Hi [Vorname],' direkt gefolgt von einem Icebreaker, der sich konkret auf diesen Post bezieht (Kategorie C, Post-Bezug).",
  "Absatz 2: Proof-Satz 'Bei einem anderen Maklerbüro haben wir Anfragen von 15 Stunden auf 2 Minuten Reaktionszeit gebracht",
  "und ihnen 40 Stunden im Monat abgenommen.' und eine direkte Ja/Nein-Frage wie 'Wäre das auch für euch interessant?'.",
  "Verboten: Gedankenstriche, Doppelpunkte, Sie-Form, 'Danke für die Vernetzung', Buchungslinks,",
  "behauptete Zahlen über den Lead, Kundennamen, Bonitätsprüfung oder Objektbewertung als Anker.",
  "Ist der Vorname unbekannt, schreib 'Hi,'.",
].join(" ");

export const DEFAULT_RADAR_SETTINGS: RadarSettings = {
  weeklyEnabled: true,
  maxProfiles: 200,
  firstScanDays: 30,
  minConfidence: 60,
  model: "mistral-medium-latest",
  icp: DEFAULT_ICP,
  signalPrompt: DEFAULT_SIGNAL_PROMPT,
  dmPrompt: DEFAULT_DM_PROMPT,
  signalTypes: DEFAULT_SIGNAL_TYPES,
  linkedinActor: "harvestapi/linkedin-profile-posts",
  instagramActor: "apify/instagram-scraper",
};

/** Gespeicherten Wert lesen; fehlende/ungültige Felder fallen auf Defaults zurück. */
export function parseRadarSettings(value: unknown): RadarSettings {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_RADAR_SETTINGS };
  for (const [key, schema] of Object.entries(radarSettingsSchema.shape)) {
    if (!(key in raw)) continue;
    const r = (schema as z.ZodTypeAny).safeParse(raw[key]);
    if (r.success) out[key] = r.data;
  }
  return radarSettingsSchema.parse(out);
}

/** Aktive Signal-Typen; „Sonstiges“ ist immer dabei. */
export function activeSignalTypes(s: RadarSettings): SignalType[] {
  const active = s.signalTypes.filter((t) => t.aktiv);
  if (!active.some((t) => t.name === FALLBACK_SIGNAL_TYPE)) {
    active.push(
      s.signalTypes.find((t) => t.name === FALLBACK_SIGNAL_TYPE) ??
        DEFAULT_SIGNAL_TYPES[DEFAULT_SIGNAL_TYPES.length - 1],
    );
  }
  return active;
}
