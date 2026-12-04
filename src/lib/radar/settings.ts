/**
 * Radar-Einstellungen (app_settings, Key `radar`): Signal-Katalog (Stufe A/B),
 * Ausschlüsse, Wettbewerber-Regel, Vorfilter, Hook- und DM-Regeln, Modell,
 * Kostenbremse, Apify-Actors. Reine Daten + Defaults, ohne Server-Code,
 * damit Client-Formular und Server dieselbe Form teilen.
 */
import { z } from "zod";

export const RADAR_SETTINGS_KEY = "radar";

export const signalTypeSchema = z.object({
  /** Kurzcode, z. B. A1_SCHMERZ_ANFRAGEN. Landet in sales.signals.code. */
  code: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Za-z0-9_]+$/, "Code nur aus Buchstaben, Ziffern und _"),
  name: z.string().trim().min(1).max(80),
  stufe: z.enum(["A", "B"]),
  beschreibung: z.string().trim().max(600).default(""),
  aktiv: z.boolean().default(true),
  /** Punkte für den Heat Score (0–50). */
  gewicht: z.number().int().min(0).max(50).default(15),
});
export type SignalType = z.infer<typeof signalTypeSchema>;

export const radarSettingsSchema = z.object({
  weeklyEnabled: z.boolean().default(true),
  maxProfiles: z.number().int().min(1).max(1000).default(200),
  /** Wochenlauf: so viele Tage zurück. Handstart und erster Scan: firstScanDays. */
  weeklyDays: z.number().int().min(1).max(60).default(7),
  firstScanDays: z.number().int().min(1).max(180).default(30),
  /** Unter dieser Sicherheit (0–100) höchstens Stufe B, nie A. */
  minConfidenceA: z.number().int().min(0).max(100).default(60),
  /** LinkedIn-Kommentare der GF mit scannen (B4). */
  scanComments: z.boolean().default(true),
  model: z.string().trim().min(1).max(100).default("mistral-medium-latest"),
  icp: z.string().trim().max(4000),
  signalPrompt: z.string().trim().max(8000),
  ausschluss: z.string().trim().max(4000),
  wettbewerberRegel: z.string().trim().max(4000),
  hookRegeln: z.string().trim().max(4000),
  dmRegeln: z.string().trim().max(4000),
  vorfilter: z.array(z.string().trim().min(2).max(40)).min(1).max(200),
  signalTypes: z.array(signalTypeSchema).min(1).max(30),
  linkedinActor: z.string().trim().min(3).max(120).default("harvestapi/linkedin-profile-posts"),
  linkedinCommentsActor: z.string().trim().min(3).max(120).default("harvestapi/linkedin-profile-comments"),
  instagramActor: z.string().trim().min(3).max(120).default("apify/instagram-scraper"),
});
export type RadarSettings = z.infer<typeof radarSettingsSchema>;

export const DEFAULT_SIGNAL_TYPES: SignalType[] = [
  {
    code: "A1_SCHMERZ_ANFRAGEN",
    name: "Schmerz Anfragen",
    stufe: "A",
    beschreibung:
      "GF beschreibt Überlastung, zu viele Anfragen, Rückrufe, Erreichbarkeit, Abend- oder Wochenendanfragen, Nachfassen, keine Zeit im Büro.",
    aktiv: true,
    gewicht: 30,
  },
  {
    code: "A2_STELLE_BACKOFFICE",
    name: "Stelle Backoffice",
    stufe: "A",
    beschreibung:
      "EIGENE Stelle für Assistenz, Backoffice, Vertriebsinnendienst, Kundenservice, Teamassistenz, Bürokraft.",
    aktiv: true,
    gewicht: 30,
  },
  {
    code: "A3_SYSTEM_UMBAU",
    name: "System-Umbau",
    stufe: "A",
    beschreibung:
      "GF schreibt über eigenes CRM, eigene Systeme, Prozesse optimieren, Digitalisierung, neue Website, KI im eigenen Büro.",
    aktiv: true,
    gewicht: 30,
  },
  {
    code: "A4_KOSTEN",
    name: "Kosten",
    stufe: "A",
    beschreibung: "Klage über Portalkosten, Leadkosten, Marketingbudget, Provisionsdruck.",
    aktiv: true,
    gewicht: 30,
  },
  {
    code: "A5_KI_MEINUNG",
    name: "KI-Meinung",
    stufe: "A",
    beschreibung: "GF äußert eine Haltung zu KI im Maklerbüro (pro oder contra), Interview, Umfrage.",
    aktiv: true,
    gewicht: 30,
  },
  {
    code: "B1_WACHSTUM",
    name: "Wachstum",
    stufe: "B",
    beschreibung: "Neue Mitarbeiter, Ausbildungsplätze, Stellen im Vertrieb, neues Büro, neuer Standort.",
    aktiv: true,
    gewicht: 15,
  },
  {
    code: "B2_MEILENSTEIN",
    name: "Meilenstein",
    stufe: "B",
    beschreibung: "Gründung, Jubiläum, erstes Jahr, Auszeichnung, Buch, Podcast.",
    aktiv: true,
    gewicht: 15,
  },
  {
    code: "B3_VOLUMEN",
    name: "Volumen",
    stufe: "B",
    beschreibung:
      "Viele neue Objekte, Anfragenflut bei einem Objekt, Eigentümer-Event mit vielen Teilnehmern.",
    aktiv: true,
    gewicht: 15,
  },
  {
    code: "B4_KOMMENTAR",
    name: "Kommentar",
    stufe: "B",
    beschreibung: "Kommentar des GF unter fremdem Post zu CRM, KI, Leads, Prozessen.",
    aktiv: true,
    gewicht: 15,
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
  "Du findest die Makler, denen Kevin JETZT eine DM schreiben sollte, mit belegtem Aufhänger.",
  "Lieber 5 starke Treffer als 30 schwache. Bewerte jeden Beitrag oder Kommentar einzeln.",
  "Stufe A heißt DM schreiben (ein Signal reicht), Stufe B ist ein Aufhänger, der nur passt, wenn das DM-Fenster passt.",
  "Erfinde nichts. Ohne wörtlichen Beleg im Text gibt es kein Signal.",
].join(" ");

export const DEFAULT_AUSSCHLUSS = [
  "Objektinserate und Exposé-Texte, Energieeffizienz von Gebäuden, Mieterhöhungen,",
  "Rechtsthemen (Räumungsprozess, Teilungserklärung, Gerichtsprozess), Finanzierungsprozess.",
  "Glückwünsche, Feiertage, Motivation, Sport, Privates ohne Firmenbezug.",
  "Reposts fremder Stellenanzeigen ohne Bezug zur eigenen Firma.",
  "Finanzierungsberatung, reine Hausverwaltung, Bauträger, Investoren.",
].join(" ");

export const DEFAULT_WETTBEWERBER = [
  "Verkauft der GF selbst KI, Software, CRM-Erweiterungen, Webinare, Coaching, Partnerprogramme oder Plattformen an Makler,",
  "ist das kein Signal, sondern wettbewerber = true.",
  "Bekannte Beispiele: Nicolas Kunz (KI-Webinare für Makler), Christian Seitz (PropTech Immesto),",
  "Ahmet Görken (Partnerprogramm mit Software), Justus Vogelsang (CoMakler).",
].join(" ");

export const DEFAULT_HOOK_REGELN = [
  "Ein Satz in Sie-Form, nur Fakten aus Beleg-Zitat und Beschreibung.",
  "Keine Gedankenstriche, keine Halbgeviertstriche, keine Doppelpunkte.",
].join(" ");

export const DEFAULT_DM_REGELN = [
  "Sie-Form, höchstens 60 Wörter, keine Gedankenstriche, keine Halbgeviertstriche, keine Doppelpunkte, kein Buchungslink.",
  "Tag 0 und Vernetzen: Hook als erster Satz, kurze Vorstellung (Kevin, RAIS, automatische Anfragenbearbeitung für Makler), eine Frage.",
  "Pitch und Follow-up: Hook als Einstieg, dann 'Bei einem anderen Maklerbüro haben wir die Reaktionszeit auf Anfragen von 15 Stunden auf 2 Minuten gesenkt und 40 Stunden im Monat eingespart.', dann eine Ja/Nein-Frage.",
  "Keine Zahlen über den Lead behaupten, keine Kundennamen, keine Bonitätsprüfung oder Objektbewertung.",
].join(" ");

export const DEFAULT_VORFILTER = (
  "crm, onoffice, propstack, flowfact, software, system, tool, ki, künstliche intelligenz, chatgpt, automatis, " +
  "digitalis, prozess, optimier, effizien, anfrage, interessent, rückruf, erreichbar, nachfass, überlast, zeit, " +
  "assistenz, backoffice, innendienst, wir suchen, verstärkung, stelle, ausbild, azubi, team, kolleg, büro, " +
  "standort, gründ, jubiläum, jahre, portal, immoscout, kosten, budget, provision"
).split(", ");

export const DEFAULT_RADAR_SETTINGS: RadarSettings = {
  weeklyEnabled: true,
  maxProfiles: 200,
  weeklyDays: 7,
  firstScanDays: 30,
  minConfidenceA: 60,
  scanComments: true,
  model: "mistral-medium-latest",
  icp: DEFAULT_ICP,
  signalPrompt: DEFAULT_SIGNAL_PROMPT,
  ausschluss: DEFAULT_AUSSCHLUSS,
  wettbewerberRegel: DEFAULT_WETTBEWERBER,
  hookRegeln: DEFAULT_HOOK_REGELN,
  dmRegeln: DEFAULT_DM_REGELN,
  vorfilter: DEFAULT_VORFILTER,
  signalTypes: DEFAULT_SIGNAL_TYPES,
  linkedinActor: "harvestapi/linkedin-profile-posts",
  linkedinCommentsActor: "harvestapi/linkedin-profile-comments",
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

export function activeSignalTypes(s: RadarSettings): SignalType[] {
  return s.signalTypes.filter((t) => t.aktiv);
}

/** Vorfilter: true, wenn der Text mindestens ein Stichwort enthält („ki“ nur als ganzes Wort). */
export function passesPrefilter(text: string, keywords: string[]): boolean {
  const t = text.toLowerCase();
  return keywords.some((raw) => {
    const k = raw.trim().toLowerCase();
    if (!k) return false;
    if (k.length <= 3) {
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|[^a-zäöüß0-9])${esc}([^a-zäöüß0-9]|$)`).test(t);
    }
    return t.includes(k);
  });
}
