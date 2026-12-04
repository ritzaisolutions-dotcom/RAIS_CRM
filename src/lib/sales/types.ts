export type Relationship = "Prospect" | "Kunde" | "Ausgeschlossen";

export type MitarbeiterKlasse = "1-2" | "3-5" | "5-25" | "25+" | "unbekannt";

export type CrmSystem =
  | "onOffice"
  | "Propstack"
  | "FlowFact"
  | "FIO Webmakler"
  | "kein CRM"
  | "unbekannt";

export type TouchKanal =
  | "call"
  | "dm"
  | "email"
  | "meeting"
  | "engagement"
  | "status_change"
  | "sms"
  | "note"
  | "task";

export type TouchErgebnis =
  | "nicht_erreicht"
  | "erreicht_ohne_gespraech"
  | "disqualifiziert"
  | "gespraech_ohne_termin"
  | "termin_gebucht"
  | "kein_ergebnis";

/** Legacy call pipeline on companies (list Status column) */
export type PipelineStatus =
  | "neu"
  | "kontaktiert"
  | "kein_anschluss_1"
  | "kein_anschluss_2"
  | "kein_anschluss_3"
  | "kein_anschluss_4"
  | "kein_anschluss_5"
  | "callback"
  | "later"
  | "disqualified"
  | "set_appointment"
  | "closed"
  | "kunde";

export type Abbruchgrund =
  | "zu_klein"
  | "kein_schmerz"
  | "kein_budget"
  | "kein_interesse"
  | "timing";

export type OppVariante = "system_3k" | "system_crm_6k";
export type OppStage = "offen" | "angebot_raus" | "gewonnen" | "verloren";

export type TaskStatus = "offen" | "erledigt" | "storniert";
export type TaskArt = "follow_up" | "email" | "sonstiges";
export type EmailTaskPreset = "info" | "ueber_uns" | "frei";

export type SalesTask = {
  id: string;
  company_id: string;
  person_id: string | null;
  titel: string;
  notiz: string | null;
  due_on: string;
  status: TaskStatus;
  created_at: string;
  completed_at: string | null;
  firma?: string | null;
  art?: TaskArt;
  email_preset?: EmailTaskPreset | null;
};

export type CustomFieldType =
  | "single_select"
  | "multi_select"
  | "text"
  | "number"
  | "url"
  | "phone";

export type CustomFieldDef = {
  id: string;
  name: string;
  slug: string;
  field_type: CustomFieldType;
  options: string[];
  active: boolean;
  sort_order: number;
  created_at: string;
};

export type CustomFieldValue = {
  company_id: string;
  field_id: string;
  value_text: string | null;
  value_number: number | null;
  value_json: string[] | null;
};

/** Art eines überwachten Kundensystems (Monitor). */
export type SystemKind =
  | "Plattform"
  | "Buchungs-App"
  | "Kalender"
  | "Postfach"
  | "Automatisierung"
  | "Datenbank";

export type SystemCheckResult = "ok" | "warnung" | "fehler";

/** Aggregierter Ampelstatus inkl. „noch nie geprüft“. */
export type SystemStatus =
  | "ok"
  | "warnung"
  | "fehler"
  | "nicht_geprueft";

export type MonitoredSystem = {
  code: string;
  name: string;
  company_id: string;
  kind: SystemKind;
  project_url: string | null;
  vercel_project_id: string | null;
  github_repo: string | null;
  n8n_workflow_ids: string[];
  supabase_ref: string | null;
  active: boolean;
  created_at: string;
};

export type SystemCheck = {
  id: number;
  system_code: string;
  check_kind: string;
  checked_at: string;
  result: SystemCheckResult;
  duration_ms: number | null;
  message: string | null;
  action: string | null;
};

export type SystemStatusRow = {
  code: string;
  name: string;
  company_id: string;
  company_name: string;
  kind: SystemKind;
  project_url: string | null;
  vercel_project_id: string | null;
  github_repo: string | null;
  n8n_workflow_ids: string[];
  supabase_ref: string | null;
  active: boolean;
  created_at: string;
  last_checked_at: string | null;
  status: SystemStatus;
  action: string | null;
  message: string | null;
};

export const SYSTEM_STATUS_LABELS: Record<SystemStatus, string> = {
  ok: "In Ordnung",
  warnung: "Warnung",
  fehler: "Fehler",
  nicht_geprueft: "Nicht geprüft",
};

export type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  created_at: string;
  /** Standard-Anhänge (IDs aus email_attachments). */
  attachment_ids: string[];
};

export type EmailAttachment = {
  id: string;
  name: string;
  storage_path: string;
  size_bytes: number;
  mime_type: string;
  active: boolean;
  created_at: string;
};

/** Max. Anhänge pro Mail und Größe je Datei. */
export const MAX_ATTACHMENTS_PER_EMAIL = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_BUCKET = "sales-documents";

export type SequenceKanal = "email" | "call" | "sms" | "task";

export type Sequence = {
  id: string;
  name: string;
  active: boolean;
  created_at: string;
};

export type SequenceStep = {
  id: string;
  sequence_id: string;
  step_order: number;
  kanal: SequenceKanal;
  delay_days: number;
  subject: string | null;
  body: string | null;
  task_titel: string | null;
};

export type SequenceEnrollment = {
  id: string;
  sequence_id: string;
  company_id: string;
  person_id: string | null;
  status: "aktiv" | "pausiert" | "gestoppt" | "fertig";
  current_step: number;
  next_run_on: string | null;
  stop_reason: string | null;
  created_at: string;
};

export type WorkflowRule = {
  id: string;
  name: string;
  active: boolean;
  trigger_pipeline_status: PipelineStatus;
  action_type: "create_task";
  task_titel: string;
  task_due_days: number;
  created_at: string;
};

export type SavedView = {
  id: string;
  name: string;
  scope: "liste" | "kunden";
  filters: {
    status?: string;
    due?: string;
    q?: string;
    sort?: string;
  };
  created_at: string;
};

export type CallListeRow = {
  company_id: string;
  firma: string;
  entscheider: string | null;
  bundesland: string | null;
  stadt: string | null;
  crm: CrmSystem | null;
  "anfragen/woche": number | null;
  naechster_touch: string | null;
  status: PipelineStatus | null;
  tage_seit_touch: number | null;
  tel: string | null;
  email: string | null;
  linkedin_url: string | null;
  inserate_aktiv: number | null;
  mitarbeiterzahl: MitarbeiterKlasse | null;
  meta_ads: boolean | null;
  website: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  /** Open opportunity stage (offen / angebot_raus), if any. */
  opp_stage: OppStage | null;
};

/** Lead = Zielgruppe in Akquise, Kontakt = Netzwerk. „Kunde“ folgt aus relationship. */
export type LeadKategorie = "lead" | "kontakt";

export const LEAD_QUELLEN = [
  "IS24",
  "Immowelt",
  "IVD",
  "LinkedIn",
  "Meta",
  "manuell",
  "Inbound Website",
] as const;
export type LeadQuelle = (typeof LEAD_QUELLEN)[number];

export const LEAD_QUELLE_LABELS: Record<LeadQuelle, string> = {
  IS24: "ImmoScout24",
  Immowelt: "Immowelt",
  IVD: "IVD",
  LinkedIn: "LinkedIn",
  Meta: "Meta (Facebook/Instagram)",
  manuell: "Manuell",
  "Inbound Website": "Website-Anfrage",
};

/** Zeile aus `sales.v_leads` — alle Leads über alle Beziehungen. */
export type LeadRow = Omit<CallListeRow, "bundesland"> & {
  person_id: string | null;
  relationship: Relationship;
  letzter_touch_am: string | null;
  letzter_kanal: TouchKanal | null;
  firma_telefon: string | null;
  person_linkedin_url: string | null;
  linkedin_company_url: string | null;
  quelle: LeadQuelle | null;
  quell_url: string | null;
  xing_url: string | null;
  youtube_url: string | null;
  tiktok_url: string | null;
  /** Echte Kontakte (Anruf, E-Mail, DM, SMS, Meeting), ohne stornierte. */
  kontaktversuche: number;
  kategorie: LeadKategorie;
  /** Kanal des letzten / vorletzten echten Kontakts (Kontaktweg). */
  letzter_kontakt_kanal: TouchKanal | null;
  letzter_kontakt_am: string | null;
  vorheriger_kontakt_kanal: TouchKanal | null;
  created_at: string;
  icp: Icp;
  notion_id: string | null;
  /** Heat Score 0–100 (`sales.lead_heat`); null bei Kunde / Kein Interesse / ICP raus. */
  heat_score: number | null;
};

export type RadarPlatform = "linkedin" | "instagram";

export type RadarRun = {
  id: string;
  platform: RadarPlatform;
  actor_id: string;
  apify_run_id: string | null;
  dataset_id: string | null;
  trigger: "weekly" | "manual";
  targets: unknown;
  status: "running" | "collected" | "failed";
  item_count: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type RadarItem = {
  id: string;
  company_id: string;
  run_id: string | null;
  platform: RadarPlatform;
  kind: "post" | "comment" | "profile_change";
  external_id: string;
  url: string | null;
  posted_at: string | null;
  text: string | null;
  raw: unknown;
  analyzed_at: string | null;
  created_at: string;
};

export type RadarSignal = {
  id: string;
  company_id: string;
  item_id: string;
  is_buying_signal: boolean;
  stufe: "A" | "B" | null;
  code: string | null;
  beleg_zitat: string | null;
  hook: string | null;
  wettbewerber: boolean;
  signal_type: string | null;
  confidence: number;
  gewicht: number;
  summary: string | null;
  dm_opener: string | null;
  created_at: string;
  dismissed_at: string | null;
  dismissed_by: string | null;
};

export type RadarProfileState = {
  company_id: string;
  platform: RadarPlatform;
  snapshot: unknown;
  last_scanned_at: string | null;
};

/** sales.signals (gemeinsam mit der Lead-Engine). */
export type LeadSignal = {
  id: string;
  company_id: string;
  quelle: string;
  typ: string;
  beschreibung: string | null;
  url: string | null;
  gewicht: number;
  signal_datum: string | null;
  gefunden_am: string;
  hash: string;
  created_at: string;
  /** Signal-Monitor v2: Stufe A (DM schreiben) oder B (Aufhänger). */
  stufe: "A" | "B" | null;
  code: string | null;
  /** Wörtliches Zitat aus dem Post, höchstens 15 Wörter. */
  beleg_zitat: string | null;
  hook: string | null;
  sicher: number | null;
  person_id: string | null;
};

export type OutreachAktion = "tag0" | "pitch" | "fu" | "vernetzen";

/** sales.outreach (DM-Entwürfe aus dem Signal-Monitor). */
export type Outreach = {
  id: string;
  company_id: string;
  person_id: string | null;
  heat_score: number | null;
  signal_ids: string[];
  hook: string | null;
  subject: string | null;
  body: string | null;
  dm_text: string | null;
  logo_url: string | null;
  brand_color: string | null;
  video_url: string | null;
  video_status: string;
  status: "entwurf" | "freigegeben" | "versendet" | "verworfen";
  aktion: OutreachAktion | null;
  faellig_am: string | null;
  created_at: string;
  updated_at: string;
};

export type ImportLeadResult = {
  index: number;
  status: "created" | "duplicate" | "error";
  company_id?: string;
  message?: string;
};

/** Fälligkeits-Filter der Call-Liste — geteilt von Server-Query und Tabelle. */
export type ListeDueFilter = "" | "today" | "overdue";

/**
 * Sortierung der Liste. `""` = Anruf-Priorität aus der View
 * (überfällig zuerst, dann nächster Touch, dann Anfragen/Woche).
 */
export type ListeSort = "" | "firma" | "faellig" | "tage";

export type ListeColumnId =
  | "Firma"
  | "Entscheider"
  | "Status"
  | "Nächster Touch"
  | "Tage"
  | "Tel"
  | "Email"
  | "Website"
  | "LinkedIn"
  | "Instagram"
  | "Facebook"
  | "CRM"
  | "Anfragen/W"
  | "Mitarbeiter"
  | "Inserate"
  | "Stadt"
  | "Bundesland"
  | "Meta Ads"
  | "Opp/Stage";

export const LISTE_COLUMN_CATALOG: ListeColumnId[] = [
  "Firma",
  "Entscheider",
  "Status",
  "Nächster Touch",
  "Tage",
  "Tel",
  "Email",
  "Stadt",
  "Bundesland",
  "Mitarbeiter",
  "Inserate",
  "Website",
  "LinkedIn",
  "Instagram",
  "Facebook",
  "CRM",
  "Anfragen/W",
  "Meta Ads",
  "Opp/Stage",
];

export const OPP_STAGE_LABELS: Record<OppStage, string> = {
  offen: "Offen",
  angebot_raus: "Angebot raus",
  gewonnen: "Gewonnen",
  verloren: "Verloren",
};

export const EMAIL_TASK_PRESETS: {
  id: EmailTaskPreset;
  label: string;
}[] = [
  { id: "info", label: "Nur Info" },
  { id: "ueber_uns", label: "Über uns / Details" },
  { id: "frei", label: "Freitext" },
];

export const TASK_ART_LABELS: Record<TaskArt, string> = {
  follow_up: "Follow-up",
  email: "E-Mail",
  sonstiges: "Sonstiges",
};

export type AnalyticsRange = "day" | "week" | "month" | "year";
export type AnalyticsGrain = "hour" | "day" | "week" | "month";

export type AnalyticsSummaryValues = {
  attempts: number;
  connects: number;
  conversations: number;
  appointments: number;
  connect_rate_pct: number | null;
  appointment_rate_pct: number | null;
};

export type AnalyticsSummary = AnalyticsSummaryValues & {
  dials: number;
  dms: number;
  prior: AnalyticsSummaryValues;
};

export type AnalyticsFunnelKey =
  | "attempts"
  | "connects"
  | "conversations"
  | "appointments";

export type AnalyticsFunnelStep = {
  key: AnalyticsFunnelKey;
  value: number;
  conversion_pct: number | null;
};

export type AnalyticsChannel = {
  channel: "call" | "dm";
  attempts: number;
  connects: number;
  conversations: number;
  appointments: number;
  connect_rate_pct: number | null;
  appointment_rate_pct: number | null;
};

export type AnalyticsTrendPoint = {
  bucket: string;
  dials: number;
  dms: number;
  appointments: number;
};

export type AnalyticsActions = {
  due_today: number;
  overdue: number;
  callbacks: number;
  contacted_today: number;
};

export type AnalyticsCommercial = {
  total_opportunities: number;
  open_opportunities: number;
  open_offers: number;
  won: number;
  lost: number;
  won_setup_revenue: number;
  won_monthly_retainer: number;
  open_setup_value: number;
  close_rate_pct: number | null;
};

export type AnalyticsDashboardData = {
  from: string;
  to: string;
  grain: AnalyticsGrain;
  summary: AnalyticsSummary;
  funnel: AnalyticsFunnelStep[];
  channels: AnalyticsChannel[];
  trend: AnalyticsTrendPoint[];
  actions: AnalyticsActions;
  pipeline: PipelineStatusCount[];
  company_counts: {
    customers: number;
    disqualified: number;
  };
  commercial: AnalyticsCommercial;
};

/** `rangeBounds` lebt in `@/lib/sales/dates` — dort mit Geschäftszeitzone. */

export type Company = {
  id: string;
  name: string;
  stadt: string | null;
  /** Read-only in UI — never client-written. */
  bundesland: string | null;
  website: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  linkedin_url: string | null;
  telefon: string | null;
  mitarbeiterzahl: MitarbeiterKlasse | null;
  crm_system: CrmSystem | null;
  anfragen_pro_woche: number | null;
  inserate_aktiv: number | null;
  meta_ads: boolean | null;
  relationship: Relationship;
  /** Freitext-Recherchenotizen zur Firma. */
  recherche: string | null;
  pipeline_status: PipelineStatus;
  quelle: LeadQuelle | null;
  quell_url: string | null;
  /** Freitext: Wie tickt der Ansprechpartner, was ist ihm wichtig? */
  persona: string | null;
  kategorie: LeadKategorie;
  xing_url: string | null;
  youtube_url: string | null;
  tiktok_url: string | null;
  /** ICP-Bewertung (aus Notion oder manuell). */
  icp: Icp;
  notion_id: string | null;
  created_at: string;
  updated_at: string;
};

export const ICP_OPTIONS = ["JA", "Grenzfall", "RAUS", "offen"] as const;
export type Icp = (typeof ICP_OPTIONS)[number];
export const ICP_LABELS: Record<Icp, string> = {
  JA: "ICP ja",
  Grenzfall: "Grenzfall",
  RAUS: "ICP raus",
  offen: "Nicht bewertet",
};

export type PipelineStatusCount = {
  status: PipelineStatus;
  n: number;
};

export type Person = {
  id: string;
  company_id: string;
  name: string;
  rolle: string | null;
  email: string | null;
  telefon: string | null;
  linkedin_url: string | null;
  ist_entscheider: boolean;
  /** Freitext: Haltung, Alter, was ihm wichtig ist … */
  kontext: string | null;
  created_at: string;
  /** Verkauft selbst KI/Software/Coaching an Makler (Signal-Monitor). */
  wettbewerber?: boolean;
};

export type Touchpoint = {
  id: number;
  company_id: string;
  person_id: string | null;
  kanal: TouchKanal;
  ergebnis: TouchErgebnis;
  abbruchgrund: Abbruchgrund | null;
  notiz: string | null;
  naechster_touch: string | null;
  occurred_at: string;
  created_at: string;
  /** Auth-Nutzer, der den Touch protokolliert hat. NULL bei Altbestand/Import. */
  created_by: string | null;
  /** Gesetzt, wenn der Touch als Fehleingabe storniert wurde. */
  voided_at: string | null;
  voided_by: string | null;
  void_grund: string | null;
};

export type Opportunity = {
  id: string;
  company_id: string;
  variante: OppVariante;
  setup_preis: number | null;
  retainer_monatlich: number | null;
  stage: OppStage;
  close_grund: string | null;
  created_at: string;
  closed_at: string | null;
  titel: string | null;
  erwarteter_umsatz: number | null;
};

export const MITARBEITER_OPTIONS: MitarbeiterKlasse[] = [
  "1-2",
  "3-5",
  "5-25",
  "25+",
  "unbekannt",
];

export const CRM_OPTIONS: CrmSystem[] = [
  "onOffice",
  "Propstack",
  "FlowFact",
  "FIO Webmakler",
  "kein CRM",
  "unbekannt",
];

export const RELATIONSHIP_OPTIONS: Relationship[] = [
  "Prospect",
  "Kunde",
  "Ausgeschlossen",
];

export const KANAL_OPTIONS: TouchKanal[] = [
  "call",
  "dm",
  "email",
  "sms",
  "note",
  "task",
  "meeting",
  "engagement",
  "status_change",
];

/** Channels shown in the shared company timeline composer. */
export const TIMELINE_KANAL_OPTIONS: TouchKanal[] = [
  "call",
  "dm",
  "email",
  "sms",
  "note",
  "task",
  "meeting",
  "engagement",
];

export const ERGEBNIS_OPTIONS: TouchErgebnis[] = [
  "nicht_erreicht",
  "erreicht_ohne_gespraech",
  "disqualifiziert",
  "gespraech_ohne_termin",
  "termin_gebucht",
  "kein_ergebnis",
];

export const ERGEBNIS_LABELS: Record<TouchErgebnis, string> = {
  nicht_erreicht: "Nicht erreicht",
  erreicht_ohne_gespraech: "Erreicht ohne Gespräch",
  disqualifiziert: "Disqualifiziert",
  gespraech_ohne_termin: "Gespräch ohne Termin",
  termin_gebucht: "Termin gebucht",
  kein_ergebnis: "Kein Ergebnis",
};

export const KANAL_LABELS: Record<TouchKanal, string> = {
  call: "Call",
  dm: "DM (LinkedIn)",
  email: "E-Mail",
  sms: "SMS",
  note: "Notiz",
  task: "Aufgabe",
  meeting: "Meeting",
  engagement: "Engagement",
  status_change: "Statusänderung",
};

export const PIPELINE_STATUS_OPTIONS: PipelineStatus[] = [
  "neu",
  "kontaktiert",
  "kein_anschluss_1",
  "kein_anschluss_2",
  "kein_anschluss_3",
  "kein_anschluss_4",
  "kein_anschluss_5",
  "callback",
  "later",
  "disqualified",
  "set_appointment",
  "closed",
  "kunde",
];

/** Common dispositions on the dial sheet; rest sit under „Mehr…“. */
export const PIPELINE_STATUS_PRIMARY: PipelineStatus[] = [
  "neu",
  "kontaktiert",
  "kein_anschluss_1",
  "callback",
  "set_appointment",
  "disqualified",
];

export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  neu: "Neu",
  kontaktiert: "Kontaktiert",
  kein_anschluss_1: "Nicht erreicht",
  kein_anschluss_2: "Nicht erreicht 2",
  kein_anschluss_3: "Nicht erreicht 3",
  kein_anschluss_4: "Nicht erreicht 4",
  kein_anschluss_5: "Nicht erreicht 5",
  callback: "Rückruf",
  later: "Später",
  disqualified: "Kein Interesse",
  set_appointment: "Termin gebucht",
  closed: "Closing",
  kunde: "Kunde",
};

/** Options for a row status select: primary first, then the rest (always includes current). */
export function pipelineStatusSelectOptions(
  current: PipelineStatus | null | undefined,
): { primary: PipelineStatus[]; more: PipelineStatus[] } {
  const primary = [...PIPELINE_STATUS_PRIMARY];
  if (current && !primary.includes(current)) {
    primary.push(current);
  }
  const primarySet = new Set(primary);
  const more = PIPELINE_STATUS_OPTIONS.filter((s) => !primarySet.has(s));
  return { primary, more };
}

/** Dialen work-queue chips (filter, not membership). */
export type DialenQueue = "" | "today" | "wiedervorlage" | "no_phone" | "call";

export type LeadList = {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
  member_count?: number;
};

/** Call | DM for list/status logging (DM increments Analytics LinkedIn DMs) */
export const OUTREACH_KANAL_OPTIONS: Extract<TouchKanal, "call" | "dm">[] = [
  "call",
  "dm",
];

export const OUTREACH_KANAL_LABELS: Record<"call" | "dm", string> = {
  call: "Call",
  dm: "DM",
};

export const ABBRUCH_OPTIONS: Abbruchgrund[] = [
  "zu_klein",
  "kein_schmerz",
  "kein_budget",
  "kein_interesse",
  "timing",
];

export const OPP_VARIANTE_OPTIONS: OppVariante[] = [
  "system_3k",
  "system_crm_6k",
];

export const OPP_STAGE_OPTIONS: OppStage[] = [
  "offen",
  "angebot_raus",
  "gewonnen",
  "verloren",
];

export type StatusTone = "grau" | "orange" | "gelb" | "gruen" | "rot";

/** Status colors for touch Ergebnisse — grau / orange / gelb / grün / rot */
export function ergebnisTone(
  ergebnis: TouchErgebnis | null | undefined,
): StatusTone {
  switch (ergebnis) {
    case "termin_gebucht":
      return "gruen";
    case "gespraech_ohne_termin":
      return "gelb";
    case "erreicht_ohne_gespraech":
      return "orange";
    case "disqualifiziert":
      return "rot";
    case "nicht_erreicht":
    case "kein_ergebnis":
    default:
      return "grau";
  }
}

export function pipelineTone(
  status: PipelineStatus | null | undefined,
): StatusTone {
  switch (status) {
    case "closed":
    case "kunde":
      return "gruen";
    case "set_appointment":
      return "gelb";
    case "callback":
      return "orange";
    case "later":
      return "grau";
    case "disqualified":
      return "rot";
    case "kontaktiert":
      return "orange";
    case "neu":
    case "kein_anschluss_1":
    case "kein_anschluss_2":
    case "kein_anschluss_3":
    case "kein_anschluss_4":
    case "kein_anschluss_5":
    default:
      return "grau";
  }
}

export function abbruchAllowed(ergebnis: TouchErgebnis): boolean {
  return (
    ergebnis === "gespraech_ohne_termin" || ergebnis === "disqualifiziert"
  );
}
