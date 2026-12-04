"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Loader2, RefreshCw, ScanSearch, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InstagramIcon, LinkedinIcon } from "@/components/leads/BrandIcons";
import { dismissRadarSignal, finishOutreach, refreshRadar, startRadarScan } from "@/lib/radar/actions";
import type { OutreachRow, RadarFeedRow } from "@/lib/radar/queries";
import { cn } from "@/lib/utils";

const dateFmt = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

export function formatRadarDate(iso: string | null) {
  return iso ? dateFmt.format(new Date(iso)) : "—";
}

export function PlatformIcon({ platform, className }: { platform: "linkedin" | "instagram"; className?: string }) {
  const Icon = platform === "linkedin" ? LinkedinIcon : InstagramIcon;
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-label={platform === "linkedin" ? "LinkedIn" : "Instagram"} />;
}

/** Scan starten (alle oder bestimmte Leads) und Ergebnisse abholen. */
export function RadarControls({
  companyIds,
  label = "Jetzt scannen",
  showRefresh = true,
  size = "sm",
}: {
  companyIds?: string[];
  label?: string;
  showRefresh?: boolean;
  size?: "sm" | "default";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"scan" | "refresh" | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const scan = () =>
    start(async () => {
      setBusy("scan");
      setMsg(null);
      const res = await startRadarScan(companyIds ? { companyIds } : {});
      setBusy(null);
      if (res.error) return setMsg({ tone: "error", text: res.error });
      setMsg({
        tone: "ok",
        text:
          res.note ??
          `${res.profiles} Profil${res.profiles === 1 ? "" : "e"} in Arbeit. Ergebnisse kommen in wenigen Minuten (automatisch alle 15 Min.).`,
      });
      router.refresh();
    });

  const refresh = () =>
    start(async () => {
      setBusy("refresh");
      setMsg(null);
      const res = await refreshRadar();
      setBusy(null);
      if (res.error) return setMsg({ tone: "error", text: res.error });
      setMsg({
        tone: "ok",
        text: res.running
          ? "Apify scannt noch. Gleich nochmal aktualisieren."
          : res.signals
            ? `${res.signals} neue${res.signals === 1 ? "s" : ""} Kaufsignal${res.signals === 1 ? "" : "e"}.`
            : "Aktuell.",
      });
      router.refresh();
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {msg ? (
        <span
          role="status"
          className={cn("max-w-md text-xs", msg.tone === "error" ? "text-[var(--tone-red-fg)]" : "text-fg-muted")}
        >
          {msg.text}
        </span>
      ) : null}
      {showRefresh ? (
        <Button variant="secondary" size={size} onClick={refresh} disabled={pending}>
          {busy === "refresh" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Aktualisieren
        </Button>
      ) : null}
      <Button size={size} onClick={scan} disabled={pending}>
        {busy === "scan" ? <Loader2 className="animate-spin" /> : <ScanSearch />}
        {label}
      </Button>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title="Kopieren"
      aria-label="Kopieren"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check /> : <Copy />}
    </Button>
  );
}

function DismissButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title="Signal verwerfen"
      aria-label="Signal verwerfen"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await dismissRadarSignal(id);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <X />}
    </Button>
  );
}

export function StufeBadge({ stufe }: { stufe: "A" | "B" | null }) {
  if (!stufe) return null;
  return (
    <Badge tone={stufe === "A" ? "orange" : "gray"} title={stufe === "A" ? "Stufe A, DM schreiben" : "Stufe B, Aufhänger"}>
      {stufe}
    </Badge>
  );
}

function SignalCell({ row }: { row: RadarFeedRow }) {
  if (row.dismissed) return <Badge tone="gray">Verworfen</Badge>;
  if (row.wettbewerber) return <Badge tone="red">Wettbewerber</Badge>;
  return row.isBuyingSignal ? (
    <span className="inline-flex items-center gap-1">
      <Badge tone="green" dot>
        Ja
      </Badge>
      <StufeBadge stufe={row.stufe} />
    </span>
  ) : (
    <Badge tone="gray">Nein</Badge>
  );
}

function Zitat({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="mt-1 border-l-2 border-line-strong pl-2 text-xs italic text-fg-muted">„{text}“</p>
  );
}

/** Feed-Tabelle. `compact` = Lead-Detail (ohne Firmenspalte). */
export function RadarFeed({ rows, compact = false }: { rows: RadarFeedRow[]; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);

  if (compact) {
    return (
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-md border border-line p-2.5 text-[13px]">
            <div className="mb-1 flex items-center gap-1.5">
              <PlatformIcon platform={r.platform} className="text-fg-muted" />
              <SignalCell row={r} />
              {r.signalType ? <span className="truncate text-xs font-medium">{r.signalType}</span> : null}
              <span className="ml-auto text-xs text-fg-subtle tabular-nums">{formatRadarDate(r.postedAt ?? r.createdAt)}</span>
            </div>
            {r.summary ? <p className="text-fg-muted">{r.summary}</p> : null}
            <Zitat text={r.belegZitat} />
            {r.hook ? (
              <div className="mt-1.5 flex items-start gap-1 rounded bg-surface-2 p-2 text-xs">
                <p className="flex-1 whitespace-pre-line">{r.hook}</p>
                <CopyButton text={r.hook} />
              </div>
            ) : null}
            {r.url ? (
              <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-accent-fg hover:underline">
                Beitrag öffnen <ExternalLink className="size-3" />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-subtle">
            <th className="px-4 py-2 font-medium">Firma</th>
            <th className="px-2 py-2 font-medium">Plattform</th>
            <th className="px-2 py-2 font-medium">Datum</th>
            <th className="px-2 py-2 font-medium">Kaufsignal</th>
            <th className="px-2 py-2 font-medium">Typ</th>
            <th className="px-2 py-2 font-medium">Zusammenfassung</th>
            <th className="px-2 py-2 font-medium">Hook</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const expanded = open === r.id;
            return (
              <tr key={r.id} className={cn("align-top hover:bg-surface-2/60", r.dismissed && "opacity-60")}>
                <td className="max-w-[14rem] px-4 py-2">
                  <Link href={`/firma/${r.companyId}`} className="block truncate font-medium hover:underline">
                    {r.firma}
                  </Link>
                  <div className="truncate text-xs text-fg-subtle">{r.stadt ?? "—"}</div>
                </td>
                <td className="px-2 py-2">
                  <span className="inline-flex items-center gap-1.5 text-fg-muted">
                    <PlatformIcon platform={r.platform} />
                    {r.kind === "profile_change" ? "Profil" : r.kind === "comment" ? "Kommentar" : "Beitrag"}
                  </span>
                </td>
                <td className="px-2 py-2 tabular-nums text-fg-muted">{formatRadarDate(r.postedAt ?? r.createdAt)}</td>
                <td className="px-2 py-2">
                  <SignalCell row={r} />
                  <div className="mt-0.5 text-[11px] text-fg-subtle tabular-nums">{r.confidence} %</div>
                </td>
                <td className="px-2 py-2">
                  <div className="font-medium">{r.signalType ?? "—"}</div>
                  {r.code ? <div className="text-[11px] text-fg-subtle">{r.code}</div> : null}
                </td>
                <td className="max-w-[22rem] px-2 py-2">
                  <p className="text-fg">{r.summary ?? "—"}</p>
                  <Zitat text={r.belegZitat} />
                  {r.text ? (
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? null : r.id)}
                      className="mt-0.5 text-xs text-accent-fg hover:underline"
                    >
                      {expanded ? "Text ausblenden" : "Originaltext"}
                    </button>
                  ) : null}
                  {expanded && r.text ? (
                    <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-line rounded bg-surface-2 p-2 text-xs text-fg-muted">
                      {r.text}
                    </p>
                  ) : null}
                </td>
                <td className="max-w-[20rem] px-2 py-2">
                  {r.hook ? (
                    <div className="flex items-start gap-1">
                      <p className="line-clamp-4 flex-1 whitespace-pre-line text-xs text-fg-muted">{r.hook}</p>
                      <CopyButton text={r.hook} />
                    </div>
                  ) : (
                    <span className="text-fg-subtle">—</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  <div className="flex justify-end gap-0.5">
                    {r.url ? (
                      <Button variant="ghost" size="icon-sm" asChild>
                        <a href={r.url} target="_blank" rel="noreferrer" title="Beitrag öffnen" aria-label="Beitrag öffnen">
                          <ExternalLink />
                        </a>
                      </Button>
                    ) : null}
                    {r.isBuyingSignal && !r.dismissed ? <DismissButton id={r.id} /> : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Heute anschreiben                                                   */
/* ------------------------------------------------------------------ */

const AKTION_LABEL: Record<string, string> = { tag0: "Tag 0", pitch: "Pitch", fu: "Follow-up", vernetzen: "Vernetzen" };

function OutreachButtons({ row }: { row: OutreachRow }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const act = (status: "versendet" | "verworfen") =>
    start(async () => {
      setErr(null);
      const res = await finishOutreach(row.id, status);
      if (res.error) setErr(res.error);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.dmText ? <CopyTextButton text={row.dmText} label="DM kopieren" /> : null}
      {row.linkedinUrl ? (
        <Button variant="secondary" size="sm" asChild>
          <a href={row.linkedinUrl} target="_blank" rel="noreferrer">
            <ExternalLink />
            Profil
          </a>
        </Button>
      ) : null}
      <Button size="sm" disabled={pending} onClick={() => act("versendet")}>
        {pending ? <Loader2 className="animate-spin" /> : <Check />}
        Als kontaktiert markieren
      </Button>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => act("verworfen")}>
        Verwerfen
      </Button>
      {err ? <span className="text-xs text-[var(--tone-red-fg)]">{err}</span> : null}
    </div>
  );
}

function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "Kopiert" : label}
    </Button>
  );
}

export function OutreachQueue({ rows, today }: { rows: OutreachRow[]; today: string }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => {
        const due = r.faelligAm && r.faelligAm <= today;
        return (
          <li key={r.id} className="grid gap-2 px-4 py-3 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <StufeBadge stufe={r.stufe} />
              <Link href={`/firma/${r.companyId}`} className="font-medium hover:underline">
                {r.firma}
              </Link>
              <span className="text-xs text-fg-subtle">
                {[r.personName, r.stadt].filter(Boolean).join(" · ")}
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                {r.aktion ? <Badge tone="blue">{AKTION_LABEL[r.aktion] ?? r.aktion}</Badge> : null}
                {r.faelligAm ? (
                  <span className={cn("text-xs tabular-nums", due ? "font-medium text-accent-fg" : "text-fg-muted")}>
                    {due ? "heute fällig" : `fällig ${formatRadarDate(r.faelligAm)}`}
                  </span>
                ) : null}
                <Badge tone="gray">{r.dmStatus ? `DM ${r.dmStatus}` : "nicht in der DM-Liste"}</Badge>
              </span>
            </div>
            <div className="text-fg-muted">
              {r.code ? <span className="mr-1.5 text-xs font-medium text-fg">{r.code}</span> : null}
              {r.beschreibung}
              {r.signalDatum ? <span className="ml-1 text-xs text-fg-subtle">({formatRadarDate(r.signalDatum)})</span> : null}
              {r.signalUrl ? (
                <a href={r.signalUrl} target="_blank" rel="noreferrer" className="ml-1.5 text-xs text-accent-fg hover:underline">
                  Beleg ansehen
                </a>
              ) : null}
              <Zitat text={r.belegZitat} />
            </div>
            {r.dmText ? (
              <p className="whitespace-pre-line rounded-md bg-surface-2 p-2.5 text-[13px]">{r.dmText}</p>
            ) : r.hook ? (
              <p className="rounded-md bg-surface-2 p-2.5 text-[13px]">{r.hook}</p>
            ) : null}
            <OutreachButtons row={r} />
          </li>
        );
      })}
    </ul>
  );
}
