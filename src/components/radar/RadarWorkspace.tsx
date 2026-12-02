"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Loader2, RefreshCw, ScanSearch, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InstagramIcon, LinkedinIcon } from "@/components/leads/BrandIcons";
import { dismissRadarSignal, refreshRadar, startRadarScan } from "@/lib/radar/actions";
import type { RadarFeedRow } from "@/lib/radar/queries";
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
      title="DM-Opener kopieren"
      aria-label="DM-Opener kopieren"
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

function SignalCell({ row }: { row: RadarFeedRow }) {
  if (row.dismissed) return <Badge tone="gray">Verworfen</Badge>;
  return row.isBuyingSignal ? (
    <Badge tone="green" dot>
      Ja
    </Badge>
  ) : (
    <Badge tone="gray">Nein</Badge>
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
            {r.dmOpener ? (
              <div className="mt-1.5 flex items-start gap-1 rounded bg-surface-2 p-2 text-xs">
                <p className="flex-1 whitespace-pre-line">{r.dmOpener}</p>
                <CopyButton text={r.dmOpener} />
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
            <th className="px-2 py-2 font-medium">DM-Opener</th>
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
                    {r.kind === "profile_change" ? "Profil" : "Beitrag"}
                  </span>
                </td>
                <td className="px-2 py-2 tabular-nums text-fg-muted">{formatRadarDate(r.postedAt ?? r.createdAt)}</td>
                <td className="px-2 py-2">
                  <SignalCell row={r} />
                  <div className="mt-0.5 text-[11px] text-fg-subtle tabular-nums">{r.confidence} %</div>
                </td>
                <td className="px-2 py-2 font-medium">{r.signalType ?? "—"}</td>
                <td className="max-w-[22rem] px-2 py-2">
                  <p className="text-fg">{r.summary ?? "—"}</p>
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
                  {r.dmOpener ? (
                    <div className="flex items-start gap-1">
                      <p className="line-clamp-4 flex-1 whitespace-pre-line text-xs text-fg-muted">{r.dmOpener}</p>
                      <CopyButton text={r.dmOpener} />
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
