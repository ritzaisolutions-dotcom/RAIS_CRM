import Link from "next/link";
import { Radar } from "lucide-react";
import { EfferdShell } from "@/components/EfferdShell";
import { OutreachQueue, RadarControls, RadarFeed } from "@/components/radar/RadarWorkspace";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { fetchOutreachQueue, fetchRadarFeed, fetchRadarStatus, type RadarFilter } from "@/lib/radar/queries";
import { businessToday } from "@/lib/sales/dates";
import { countOpenTasksDueToday } from "@/lib/sales/queries";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Radar" };

const DAYS = [7, 30, 90] as const;

const fmt = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function parseFilter(p: Record<string, string | undefined>): RadarFilter {
  const days = Number(p.d);
  return {
    signals: p.sig === "alle" || p.sig === "a" || p.sig === "b" ? p.sig : "ja",
    platform: p.p === "linkedin" || p.p === "instagram" ? p.p : "",
    days: DAYS.includes(days as (typeof DAYS)[number]) ? days : 30,
  };
}

function href(f: RadarFilter, patch: Partial<RadarFilter>) {
  const n = { ...f, ...patch };
  const qs = new URLSearchParams();
  if (n.signals !== "ja") qs.set("sig", n.signals);
  if (n.platform) qs.set("p", n.platform);
  if (n.days !== 30) qs.set("d", String(n.days));
  const s = qs.toString();
  return s ? `/radar?${s}` : "/radar";
}

function Chip({ active, href: to, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={to}
      className={cn(
        "inline-flex h-7 items-center rounded-md border px-2.5 text-xs font-medium transition-colors",
        active ? "border-accent bg-accent-soft text-accent-fg" : "border-line-strong text-fg-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      {children}
    </Link>
  );
}

export default async function RadarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filter = parseFilter(await searchParams);
  const [rows, status, todoBadge, queue] = await Promise.all([
    fetchRadarFeed(filter),
    fetchRadarStatus(),
    countOpenTasksDueToday(),
    fetchOutreachQueue(),
  ]);
  const today = businessToday();

  const last = status.lastRun;
  const statusLine = [
    last ? `Letzter Scan ${fmt.format(new Date(last.started_at))}` : "Noch kein Scan",
    status.running ? `${status.running} Lauf${status.running === 1 ? "" : "e"} aktiv` : null,
    status.pending ? `${status.pending} Beiträge warten auf Bewertung` : null,
    "Wochenscan montags früh",
  ]
    .filter(Boolean)
    .join(" · ");

  const missing = [
    !status.apify ? "APIFY_TOKEN" : null,
    !status.mistral ? "MISTRAL_API_KEY" : null,
  ].filter(Boolean);

  return (
    <EfferdShell bare todoBadge={todoBadge}>
      <div className="flex h-full min-h-0 flex-col">
        <PageHeader title="Radar" description={statusLine} actions={<RadarControls />} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-7xl gap-4 p-5">
            {missing.length ? (
              <Panel className="border-[var(--tone-yellow-fg)]/30 bg-[var(--tone-yellow-bg)] px-4 py-3 text-[13px] text-[var(--tone-yellow-fg)]">
                Für den Radar fehlt in der Server-Umgebung: {missing.join(", ")}. Ohne diese Schlüssel startet kein Scan
                bzw. es wird nichts bewertet.
              </Panel>
            ) : null}
            {last?.status === "failed" && last.error ? (
              <Panel className="px-4 py-3 text-[13px] text-[var(--tone-red-fg)]">Letzter Lauf fehlgeschlagen: {last.error}</Panel>
            ) : null}

            <Panel className="overflow-hidden">
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    Heute anschreiben
                    <span className="text-xs font-normal text-fg-subtle">{queue.length}</span>
                  </span>
                }
                description="Stufe A vor B, dann nach Fälligkeit. „Als kontaktiert markieren“ führt die DM-Liste nach SOP nach. Es wird nichts versendet."
              />
              {queue.length ? (
                <OutreachQueue rows={queue} today={today} />
              ) : (
                <p className="px-4 py-4 text-[13px] text-fg-subtle">
                  Gerade nichts offen. Neue Entwürfe entstehen, sobald der Radar ein passendes Signal findet.
                </p>
              )}
            </Panel>

            <div className="flex flex-wrap items-center gap-1.5">
              <Chip active={filter.signals === "ja"} href={href(filter, { signals: "ja" })}>
                Kaufsignale
              </Chip>
              <Chip active={filter.signals === "a"} href={href(filter, { signals: "a" })}>
                Nur Stufe A
              </Chip>
              <Chip active={filter.signals === "b"} href={href(filter, { signals: "b" })}>
                Nur Stufe B
              </Chip>
              <Chip active={filter.signals === "alle"} href={href(filter, { signals: "alle" })}>
                Alle Bewertungen
              </Chip>
              <span className="mx-1 h-4 w-px bg-line" />
              <Chip active={!filter.platform} href={href(filter, { platform: "" })}>
                Alle Kanäle
              </Chip>
              <Chip active={filter.platform === "linkedin"} href={href(filter, { platform: "linkedin" })}>
                LinkedIn
              </Chip>
              <Chip active={filter.platform === "instagram"} href={href(filter, { platform: "instagram" })}>
                Instagram
              </Chip>
              <span className="mx-1 h-4 w-px bg-line" />
              {DAYS.map((d) => (
                <Chip key={d} active={filter.days === d} href={href(filter, { days: d })}>
                  {d} Tage
                </Chip>
              ))}
              <Link href="/einstellungen#radar" className="ml-auto text-xs text-fg-muted hover:text-fg hover:underline">
                Prompts & Signal-Typen bearbeiten
              </Link>
            </div>

            <Panel className="overflow-hidden">
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    {filter.signals === "alle" ? "Alle Bewertungen" : filter.signals === "a" ? "Stufe A" : filter.signals === "b" ? "Stufe B" : "Kaufsignale"}
                    <span className="text-xs font-normal text-fg-subtle">{rows.length}</span>
                  </span>
                }
                description="Jedes Signal hat ein wörtliches Zitat als Beleg. Bei einem Signal, das ins DM-Fenster passt, wird die Wiedervorlage auf den Fälligkeitstag gesetzt."
              />
              {rows.length ? (
                <RadarFeed rows={rows} />
              ) : (
                <EmptyState
                  icon={<Radar />}
                  title={filter.signals === "alle" ? "Noch nichts bewertet" : "Keine Kaufsignale im Zeitraum"}
                  description="Der Radar prüft wöchentlich LinkedIn- und Instagram-Profile aller aktiven Leads. Mit „Jetzt scannen“ startest du sofort."
                />
              )}
            </Panel>
          </div>
        </div>
      </div>
    </EfferdShell>
  );
}
