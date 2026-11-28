"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { CalendarClock, ChevronDown, Globe, Mail, Pencil, Phone, Plus, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
} from "@/components/ui/menu";
import {
  FacebookIcon,
  InstagramIcon,
  LinkedinIcon,
  TiktokIcon,
  XingIcon,
  YoutubeIcon,
} from "@/components/leads/BrandIcons";
import { insertTouchpoint, setListPipelineStatus, updateListFields } from "@/lib/sales/actions";
import {
  fetchLeadNotes,
  setLeadContactField,
  setLeadKategorie,
  setLeadQuelle,
  setWiedervorlage,
  type LeadNote,
} from "@/lib/sales/leadActions";
import { businessToday, skipWeekend } from "@/lib/sales/dates";
import {
  FOLLOW_UP_QUICK,
  LATER_QUICK,
  STATUS_MENU,
  displayKategorie,
  dueTone,
  kategorieTone,
  formatDateDe,
  nichtErreichtCount,
  normalizeUrl,
  relativeDueLabel,
  resolveStatusChoice,
  statusLabel,
  statusTone,
} from "@/lib/sales/leads";
import {
  CRM_OPTIONS,
  ICP_LABELS,
  ICP_OPTIONS,
  type Icp,
  LEAD_QUELLEN,
  LEAD_QUELLE_LABELS,
  type CrmSystem,
  type LeadQuelle,
  type PipelineStatus,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

/** Kanal für den Status-Touch: Anruf-Ergebnisse zählen als Anruf. */
function kanalFor(status: PipelineStatus) {
  return nichtErreichtCount(status) > 0 ||
    status === "callback" ||
    status === "set_appointment"
    ? ("call" as const)
    : ("status_change" as const);
}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

export function StatusMenu({
  companyId,
  status,
  size = "sm",
  onChanged,
}: {
  companyId: string;
  status: PipelineStatus | null;
  /** field: volle Breite wie ein Auswahlfeld (Überblick im Lead). */
  size?: "sm" | "md" | "field";
  onChanged?: (next: PipelineStatus) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState<PipelineStatus | null>(status);
  const [error, setError] = useState<string | null>(null);
  const current = pending ? optimistic : status;
  const menuValue = nichtErreichtCount(current) > 0 ? "kein_anschluss_1" : (current ?? "");

  function choose(value: string) {
    const next = resolveStatusChoice(value as PipelineStatus, current);
    if (next === current) return;
    setOptimistic(next);
    start(async () => {
      const res = await setListPipelineStatus({
        companyId,
        pipelineStatus: next,
        kanal: kanalFor(next),
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      onChanged?.(next);
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "group inline-flex items-center rounded outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          size === "field" && "w-full",
          pending && "opacity-60",
        )}
        title={error ?? "Status ändern"}
        onClick={(e) => e.stopPropagation()}
      >
        <Badge
          tone={statusTone(current)}
          dot
          className={cn(
            size === "md" && "h-6 px-2 text-xs",
            size === "field" && "h-8 w-full justify-between rounded-md px-2.5 text-[13px]",
            error && "ring-1 ring-[var(--tone-red-fg)]",
          )}
        >
          {statusLabel(current)}
          <ChevronDown
            className={cn("size-3 opacity-50 group-hover:opacity-100", size === "field" && "ml-auto size-3.5")}
          />
        </Badge>
      </DropdownMenuTrigger>
      <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Status</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={menuValue} onValueChange={choose}>
          {STATUS_MENU.map((s) => (
            <DropdownMenuRadioItem key={s.value} value={s.value}>
              <Badge tone={statusTone(s.value)} dot className="bg-transparent px-0">
                {s.value === "kein_anschluss_1" && nichtErreichtCount(current) > 0
                  ? `Nicht erreicht (${Math.min(nichtErreichtCount(current) + 1, 5)}. Versuch)`
                  : s.label}
              </Badge>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Wiedervorlage                                                       */
/* ------------------------------------------------------------------ */

export function DueText({ date, className }: { date: string | null; className?: string }) {
  if (!date) return <span className={cn("text-fg-subtle", className)}>—</span>;
  const tone = dueTone(date);
  return (
    <span
      title={formatDateDe(date)}
      className={cn(
        "tabular-nums",
        tone === "overdue" && "font-medium text-[var(--tone-red-fg)]",
        tone === "today" && "font-medium text-accent-fg",
        tone === "future" && "text-fg",
        className,
      )}
    >
      {relativeDueLabel(date)}
    </span>
  );
}

export function FollowUpPicker({
  companyId,
  date,
  personId,
  variant = "inline",
}: {
  companyId: string;
  date: string | null;
  personId?: string | null;
  variant?: "inline" | "field";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(date ?? "");
  const [error, setError] = useState<string | null>(null);

  function save(next: string) {
    const rolled = skipWeekend(next);
    start(async () => {
      const res = await setWiedervorlage({ companyId, date: rolled, personId });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setOpen(false);
      router.refresh();
    });
  }

  const today = businessToday();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "inline-flex items-center gap-1.5 rounded text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          variant === "inline" && "-mx-1 px-1 py-0.5 hover:bg-surface-3",
          variant === "field" &&
            "h-8 w-full justify-between rounded-md border border-line-strong bg-surface px-2.5 hover:bg-surface-2",
          pending && "opacity-60",
        )}
      >
        {date ? (
          <DueText date={date} />
        ) : (
          <span className="flex items-center gap-1 text-fg-subtle hover:text-fg-muted">
            {variant === "inline" ? <CalendarClock className="size-3.5" /> : null}
            Festlegen
          </span>
        )}
        {variant === "field" ? <CalendarClock className="size-3.5 text-fg-muted" /> : null}
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1.5" onClick={(e) => e.stopPropagation()}>
        <p className="px-1.5 pb-1 pt-0.5 text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
          Wiedervorlage
        </p>
        <div className="grid">
          {[...FOLLOW_UP_QUICK, ...LATER_QUICK].map((p, i) => {
            const due = p.due(today);
            return (
              <button
                key={p.key}
                type="button"
                disabled={pending}
                onClick={() => save(due)}
                className={cn(
                  "flex h-8 items-center justify-between rounded-md px-2 text-[13px] hover:bg-surface-2",
                  i === FOLLOW_UP_QUICK.length && "mt-1 border-t border-line pt-1",
                )}
              >
                <span>{p.label}</span>
                <span className="text-xs text-fg-subtle">{formatDateDe(due)}</span>
              </button>
            );
          })}
        </div>
        <form
          className="mt-1.5 flex gap-1.5 border-t border-line px-0.5 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (custom) save(custom);
          }}
        >
          <Input
            type="date"
            value={custom}
            min={today}
            onChange={(e) => setCustom(e.target.value)}
            className="h-7 text-xs"
            aria-label="Datum wählen"
          />
          <Button type="submit" size="sm" disabled={!custom || pending}>
            OK
          </Button>
        </form>
        <p className="px-1.5 pt-1.5 text-[11px] text-fg-subtle">
          Wochenenden rollen auf Montag.
        </p>
        {error ? (
          <p className="px-1.5 pt-1 text-xs text-[var(--tone-red-fg)]">{error}</p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ */
/* Quelle                                                              */
/* ------------------------------------------------------------------ */

const QUELLE_LOGOS: Partial<Record<LeadQuelle, string>> = {
  IS24: "/source-logos/is24.png",
  Immowelt: "/source-logos/immowelt.png",
  IVD: "/source-logos/ivd.png",
  Meta: "/source-logos/meta.jpg",
};

/** Logo der Lead-Quelle; LinkedIn invertiert (weiß auf LinkedIn-Blau). */
export function QuelleIcon({ quelle, className }: { quelle: LeadQuelle; className?: string }) {
  const box = cn("flex size-5 shrink-0 items-center justify-center overflow-hidden rounded", className);
  const logo = QUELLE_LOGOS[quelle];
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- winzige lokale Logos
    return <img src={logo} alt={LEAD_QUELLE_LABELS[quelle]} className={cn(box, "bg-white object-contain")} />;
  }
  if (quelle === "LinkedIn") {
    return (
      <span className={cn(box, "bg-[#0a66c2] text-white")} aria-label="LinkedIn">
        <LinkedinIcon className="size-3" />
      </span>
    );
  }
  const Icon = quelle === "manuell" ? Pencil : Globe;
  return (
    <span className={cn(box, "bg-surface-3 text-fg-muted")} aria-label={LEAD_QUELLE_LABELS[quelle]}>
      <Icon className="size-3" />
    </span>
  );
}

/** In der Liste nur das Logo, Name im Tooltip. */
export function QuelleText({ quelle, withLabel = false }: { quelle: LeadQuelle | null; withLabel?: boolean }) {
  if (!quelle) return <span className="text-fg-subtle">—</span>;
  if (withLabel) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <QuelleIcon quelle={quelle} />
        <span className="truncate text-fg">{LEAD_QUELLE_LABELS[quelle]}</span>
      </span>
    );
  }
  return (
    <Tooltip content={LEAD_QUELLE_LABELS[quelle]}>
      <span className="inline-flex">
        <QuelleIcon quelle={quelle} />
      </span>
    </Tooltip>
  );
}

export function QuelleMenu({
  companyId,
  quelle,
}: {
  companyId: string;
  quelle: LeadQuelle | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex h-8 w-full items-center justify-between rounded-md border border-line-strong bg-surface px-2.5 text-[13px] hover:bg-surface-2",
          pending && "opacity-60",
        )}
      >
        <QuelleText quelle={quelle} withLabel />
        <ChevronDown className="size-3.5 text-fg-muted" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup
          value={quelle ?? ""}
          onValueChange={(v) =>
            start(async () => {
              await setLeadQuelle({ companyId, quelle: (v || null) as LeadQuelle | null });
              router.refresh();
            })
          }
        >
          {LEAD_QUELLEN.map((q) => (
            <DropdownMenuRadioItem key={q} value={q}>
              <QuelleText quelle={q} withLabel />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Schnelle Notiz aus der Liste                                        */
/* ------------------------------------------------------------------ */

const noteStamp = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Notiz-Icon am Zeilenende: Popover mit den letzten Notizen und Eingabefeld (mit Zeitstempel gespeichert). */
export function NotePopover({
  companyId,
  personId,
  firma,
}: {
  companyId: string;
  personId: string | null;
  firma: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [notes, setNotes] = useState<LeadNote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setNotes(null);
    fetchLeadNotes(companyId).then((res) => {
      if (!alive) return;
      if ("error" in res) setError(res.error);
      else setNotes(res);
    });
    return () => {
      alive = false;
    };
  }, [open, companyId]);

  function save() {
    const v = text.trim();
    if (!v) return;
    start(async () => {
      const res = await insertTouchpoint({
        company_id: companyId,
        person_id: personId,
        kanal: "note",
        ergebnis: "kein_ergebnis",
        notiz: v,
        naechster_touch: null,
        abbruchgrund: null,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setText("");
      setSaved(true);
      setNotes((n) => [{ id: Date.now(), notiz: v, occurred_at: new Date().toISOString(), kanal: "note" }, ...(n ?? [])]);
      router.refresh();
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setSaved(false);
          setError(null);
        }
      }}
    >
      <Tooltip content="Notiz">
        <PopoverTrigger
          aria-label={`${firma}: Notiz`}
          onClick={(e) => e.stopPropagation()}
          className="flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-3 hover:text-fg"
        >
          <StickyNote className="size-3.5" />
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-80" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 truncate text-[13px] font-medium">{firma}</div>
        <Textarea
          autoFocus
          rows={4}
          maxLength={4000}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          placeholder="Kontext oder Notiz hier einfügen …"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-fg-subtle">
            {saved ? "Gespeichert ✓" : "Strg + Enter speichert"}
          </span>
          <Button size="sm" disabled={pending || !text.trim()} onClick={save}>
            {pending ? "Speichert…" : "Speichern"}
          </Button>
        </div>
        {error ? <p className="mt-1 text-xs text-[var(--tone-red-fg)]">{error}</p> : null}
        <div className="mt-3 border-t border-line pt-2">
          {notes === null ? (
            <p className="text-xs text-fg-subtle">Lade Notizen…</p>
          ) : notes.length === 0 ? (
            <p className="text-xs text-fg-subtle">Noch keine Notizen.</p>
          ) : (
            <ol className="max-h-48 space-y-2 overflow-y-auto">
              {notes.map((n) => (
                <li key={n.id} className="border-l-2 border-line-strong pl-2">
                  <div className="text-[11px] tabular-nums text-fg-subtle">
                    {noteStamp.format(new Date(n.occurred_at))}
                    {n.kanal !== "note" ? ` · ${n.kanal === "call" ? "Anruf" : n.kanal === "dm" ? "DM" : "Meeting"}` : ""}
                  </div>
                  <p className="line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed">{n.notiz}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ */
/* Fehlende Telefonnummer / E-Mail direkt aus der Liste ergänzen        */
/* ------------------------------------------------------------------ */

export function AddContactField({
  companyId,
  personId,
  personName,
  firma,
  field,
}: {
  companyId: string;
  personId: string | null;
  personName: string | null;
  firma: string;
  field: "telefon" | "email";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isPhone = field === "telefon";
  const Icon = isPhone ? Phone : Mail;
  const label = isPhone ? "Telefon" : "E-Mail";

  function save() {
    start(async () => {
      const res = await setLeadContactField({
        companyId,
        personId,
        field,
        value,
        name: personId ? undefined : name,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setValue("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setError(null);
      }}
    >
      <Tooltip content={`${label} ergänzen`}>
        <PopoverTrigger
          aria-label={`${firma}: ${label} ergänzen`}
          onClick={(e) => e.stopPropagation()}
          className="relative flex size-7 items-center justify-center rounded-md text-fg-subtle/70 hover:bg-surface-3 hover:text-fg"
        >
          <Icon className="size-3.5" />
          <Plus className="absolute right-0.5 top-0.5 size-2.5" strokeWidth={3} />
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-72" onClick={(e) => e.stopPropagation()}>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="text-[13px] font-medium">
            {label} ergänzen
            <div className="truncate text-xs font-normal text-fg-muted">
              {personName ? `für ${personName} · ${firma}` : firma}
            </div>
          </div>
          {!personId ? (
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name des Ansprechpartners"
            />
          ) : null}
          <Input
            autoFocus={!!personId}
            type={isPhone ? "tel" : "email"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={isPhone ? "+49 …" : "name@firma.de"}
          />
          {error ? <p className="text-xs text-[var(--tone-red-fg)]">{error}</p> : null}
          <div className="flex justify-end">
            <Button size="sm" type="submit" disabled={pending || !value.trim() || (!personId && !name.trim())}>
              {pending ? "Speichert…" : "Speichern"}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ */
/* ICP-Bewertung                                                       */
/* ------------------------------------------------------------------ */

const ICP_TONE: Record<Icp, string> = {
  JA: "text-[var(--tone-green-fg)]",
  Grenzfall: "text-[var(--tone-yellow-fg)]",
  RAUS: "text-[var(--tone-red-fg)]",
  offen: "text-fg-muted",
};

export function IcpMenu({
  companyId,
  icp,
  status,
}: {
  companyId: string;
  icp: Icp;
  status: PipelineStatus;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState<Icp>(icp);
  const [error, setError] = useState<string | null>(null);
  const current = pending ? optimistic : icp;

  function choose(v: string) {
    const next = v as Icp;
    if (next === current) return;
    const exclude =
      next === "RAUS" &&
      status !== "disqualified" &&
      confirm("ICP raus: Lead auch auf „Kein Interesse“ setzen, damit er nicht mehr kontaktiert wird?");
    setOptimistic(next);
    start(async () => {
      const res = await updateListFields(companyId, { icp: next });
      if (res.error) {
        setError(res.error);
        return;
      }
      if (exclude) {
        const s = await setListPipelineStatus({ companyId, pipelineStatus: "disqualified", kanal: "status_change" });
        if (s.error) {
          setError(s.error);
          return;
        }
      }
      setError(null);
      router.refresh();
    });
  }

  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="ICP-Bewertung wählen"
          className={cn(
            "flex h-8 w-full items-center justify-between rounded-md border border-line-strong bg-surface px-2.5 text-[13px] hover:bg-surface-2",
            pending && "opacity-60",
          )}
        >
          <span className={cn("font-medium", ICP_TONE[current])}>{ICP_LABELS[current]}</span>
          <ChevronDown className="size-3.5 text-fg-muted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup value={current} onValueChange={choose}>
            {ICP_OPTIONS.map((o) => (
              <DropdownMenuRadioItem key={o} value={o}>
                <span className={ICP_TONE[o]}>{ICP_LABELS[o]}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {error ? <p className="mt-1 text-xs text-[var(--tone-red-fg)]">{error}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Maklersoftware (CRM des Leads)                                      */
/* ------------------------------------------------------------------ */

/** Markenzeichen der Maklersoftware. Logo-Dateien liegen unter /public/crm-logos. */
const CRM_BRANDS: Record<CrmSystem, { mark: string; bg: string; fg: string; logo?: string }> = {
  onOffice: { mark: "oO", bg: "#e30613", fg: "#fff", logo: "/crm-logos/onoffice.png" },
  Propstack: { mark: "P", bg: "#1f2a44", fg: "#fff", logo: "/crm-logos/propstack.png" },
  FlowFact: { mark: "FF", bg: "#0067b1", fg: "#fff", logo: "/crm-logos/flowfact.png" },
  "FIO Webmakler": { mark: "FIO", bg: "#5b6770", fg: "#fff", logo: "/crm-logos/fio.png" },
  "kein CRM": { mark: "–", bg: "var(--surface-3)", fg: "var(--fg-muted)" },
  unbekannt: { mark: "?", bg: "var(--surface-3)", fg: "var(--fg-muted)" },
};

export function CrmLogo({ crm, className }: { crm: CrmSystem; className?: string }) {
  const brand = CRM_BRANDS[crm];
  // Logo erst zeigen, wenn die Datei wirklich lädt; sonst bleibt das Kürzel (kein kaputtes Bild-Icon).
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    if (!brand.logo) return;
    const img = new Image();
    img.onload = () => setLoaded(brand.logo!);
    img.src = brand.logo;
  }, [brand.logo]);
  if (brand.logo && loaded === brand.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- winzige lokale Logos, kein Bild-Optimizer nötig
      <img
        src={brand.logo}
        alt=""
        className={cn("size-4 shrink-0 rounded-[3px] bg-white object-contain p-px ring-1 ring-line", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[3px] text-[7.5px] font-bold leading-none tracking-tight",
        className,
      )}
      style={{ background: brand.bg, color: brand.fg }}
    >
      {brand.mark}
    </span>
  );
}

export function CrmText({ crm }: { crm: CrmSystem | null }) {
  if (!crm) return <span className="text-fg-subtle">—</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <CrmLogo crm={crm} />
      <span className={cn("truncate", crm === "unbekannt" || crm === "kein CRM" ? "text-fg-muted" : "text-fg")}>
        {crm}
      </span>
    </span>
  );
}

export function CrmMenu({
  companyId,
  crm,
  variant = "field",
}: {
  companyId: string;
  crm: CrmSystem | null;
  /** field: volle Breite mit Rahmen (Lead-Detail) · inline: kompakt in der Tabelle */
  variant?: "field" | "inline";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState<CrmSystem | null>(crm);
  const [error, setError] = useState<string | null>(null);
  const current = pending ? optimistic : crm;

  function choose(value: string) {
    const next = (value || null) as CrmSystem | null;
    if (next === current) return;
    setOptimistic(next);
    start(async () => {
      const res = await updateListFields(companyId, { crm_system: next });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      router.refresh();
    });
  }

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Maklersoftware wählen"
          className={cn(
            "flex items-center justify-between gap-2 text-[13px]",
            variant === "field"
              ? "h-8 w-full rounded-md border border-line-strong bg-surface px-2.5 hover:bg-surface-2"
              : "h-7 max-w-[150px] rounded-md px-1.5 hover:bg-surface-3",
            pending && "opacity-60",
          )}
        >
          <CrmText crm={current} />
          <ChevronDown className="size-3.5 shrink-0 text-fg-muted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Maklersoftware</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={current ?? ""} onValueChange={choose}>
            {CRM_OPTIONS.map((c) => (
              <DropdownMenuRadioItem key={c} value={c}>
                <CrmText crm={c} />
              </DropdownMenuRadioItem>
            ))}
            <DropdownMenuRadioItem value="">
              <span className="text-fg-muted">Nicht gesetzt</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {error ? <p className="mt-1 text-xs text-[var(--tone-red-fg)]">{error}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Social-Links                                                        */
/* ------------------------------------------------------------------ */

export type SocialKey =
  | "website"
  | "linkedin_url"
  | "xing_url"
  | "instagram_url"
  | "facebook_url"
  | "youtube_url"
  | "tiktok_url";

const SOCIALS: {
  key: SocialKey;
  label: string;
  Icon: (p: { className?: string }) => React.ReactNode;
  placeholder: string;
}[] = [
  { key: "website", label: "Website", Icon: Globe, placeholder: "beispiel.de" },
  {
    key: "linkedin_url",
    label: "LinkedIn",
    Icon: LinkedinIcon,
    placeholder: "linkedin.com/company/…",
  },
  { key: "xing_url", label: "XING", Icon: XingIcon, placeholder: "xing.com/pages/…" },
  {
    key: "instagram_url",
    label: "Instagram",
    Icon: InstagramIcon,
    placeholder: "instagram.com/…",
  },
  {
    key: "facebook_url",
    label: "Facebook",
    Icon: FacebookIcon,
    placeholder: "facebook.com/…",
  },
  { key: "youtube_url", label: "YouTube", Icon: YoutubeIcon, placeholder: "youtube.com/@…" },
  { key: "tiktok_url", label: "TikTok", Icon: TiktokIcon, placeholder: "tiktok.com/@…" },
];

/** Kompakte Icon-Reihe für Tabellenzeilen — nur vorhandene Links. */
export function SocialIcons({
  links,
}: {
  links: Partial<Record<SocialKey, string | null>>;
}) {
  const present = SOCIALS.filter((s) => links[s.key]);
  if (present.length === 0) return <span className="text-fg-subtle">—</span>;
  return (
    <div className="flex items-center gap-0.5">
      {present.map(({ key, label, Icon }) => (
        <Tooltip key={key} content={label}>
          <a
            href={normalizeUrl(links[key]) ?? "#"}
            target="_blank"
            rel="noreferrer noopener"
            onClick={(e) => e.stopPropagation()}
            className="flex size-6 items-center justify-center rounded text-fg-muted hover:bg-surface-3 hover:text-fg"
            aria-label={label}
          >
            <Icon className="size-3.5" />
          </a>
        </Tooltip>
      ))}
    </div>
  );
}

/**
 * Button-Leiste im Lead-Steckbrief: vorhandene Links öffnen,
 * fehlende als gedimmtes „+" zum Einfügen.
 */
export function SocialButtons({
  companyId,
  links,
}: {
  companyId: string;
  links: Partial<Record<SocialKey, string | null>>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<SocialKey | null>(null);
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function save(key: SocialKey, raw: string) {
    const v = raw.trim();
    start(async () => {
      const res = await updateListFields(companyId, {
        [key]: v ? (key === "website" ? v : (normalizeUrl(v) ?? v)) : null,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setEditing(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {SOCIALS.map(({ key, label, Icon, placeholder }) => {
          const url = links[key];
          return (
            <Popover
              key={key}
              open={editing === key}
              onOpenChange={(o) => {
                setEditing(o ? key : null);
                setValue(url ?? "");
                setError(null);
              }}
            >
              {url ? (
                <div className="flex overflow-hidden rounded-md border border-line-strong">
                  <Tooltip content={`${label} öffnen`}>
                    <a
                      href={normalizeUrl(url) ?? "#"}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex h-7 items-center gap-1.5 bg-surface px-2 text-xs font-medium text-fg hover:bg-surface-2"
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </a>
                  </Tooltip>
                  <PopoverTrigger
                    className="flex h-7 w-5 items-center justify-center border-l border-line-strong bg-surface text-fg-subtle hover:bg-surface-2 hover:text-fg"
                    aria-label={`${label} bearbeiten`}
                  >
                    <ChevronDown className="size-3" />
                  </PopoverTrigger>
                </div>
              ) : (
                <PopoverTrigger
                  className="flex h-7 items-center gap-1 rounded-md border border-dashed border-line-strong px-2 text-xs text-fg-muted hover:border-fg-subtle hover:text-fg"
                  title={`${label} hinzufügen`}
                >
                  <Plus className="size-3" />
                  <Icon className="size-3.5" />
                  {label}
                </PopoverTrigger>
              )}
              <PopoverContent className="w-72">
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    save(key, value);
                  }}
                >
                  <label className="text-xs font-medium text-fg-muted" htmlFor={`social-${key}`}>
                    {label}
                  </label>
                  <Input
                    id={`social-${key}`}
                    autoFocus
                    value={value}
                    placeholder={placeholder}
                    onChange={(e) => setValue(e.target.value)}
                  />
                  {error ? (
                    <p className="text-xs text-[var(--tone-red-fg)]">{error}</p>
                  ) : null}
                  <div className="flex justify-between gap-2">
                    {url ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => save(key, "")}
                      >
                        Entfernen
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button type="submit" size="sm" disabled={pending}>
                      Speichern
                    </Button>
                  </div>
                </form>
              </PopoverContent>
            </Popover>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kategorie                                                           */
/* ------------------------------------------------------------------ */

export function KategorieMenu({
  companyId,
  kategorie,
  relationship,
}: {
  companyId: string;
  kategorie: "lead" | "kontakt";
  relationship: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const shown = displayKategorie(kategorie, relationship);
  if (shown === "kunde") {
    return (
      <span title="Kunde ergibt sich aus dem Status „Kunde“">
        <Badge tone="green">Kunde</Badge>
      </span>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex h-8 w-full items-center justify-between rounded-md border border-line-strong bg-surface px-2.5 text-[13px] hover:bg-surface-2",
          pending && "opacity-60",
        )}
      >
        <Badge tone={kategorieTone(shown)}>{shown === "kontakt" ? "Kontakt (Netzwerk)" : "Lead"}</Badge>
        <ChevronDown className="size-3.5 text-fg-muted" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup
          value={kategorie}
          onValueChange={(v) =>
            start(async () => {
              await setLeadKategorie({ companyId, kategorie: v as "lead" | "kontakt" });
              router.refresh();
            })
          }
        >
          <DropdownMenuRadioItem value="lead">Lead (Zielgruppe)</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="kontakt">Kontakt (Netzwerk)</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
