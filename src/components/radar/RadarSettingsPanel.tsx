"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Checkbox } from "@/components/ui/tabs";
import { saveRadarSettings } from "@/lib/radar/actions";
import {
  DEFAULT_DM_PROMPT,
  DEFAULT_ICP,
  DEFAULT_SIGNAL_PROMPT,
  DEFAULT_SIGNAL_TYPES,
  FALLBACK_SIGNAL_TYPE,
  type RadarSettings,
  type SignalType,
} from "@/lib/radar/settings";

function ResetLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg">
      <RotateCcw className="size-3" />
      Standard
    </button>
  );
}

export function RadarSettingsPanel({
  initial,
  status,
}: {
  initial: RadarSettings;
  status: { apify: boolean; mistral: boolean };
}) {
  const router = useRouter();
  const [s, setS] = useState<RadarSettings>(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const set = <K extends keyof RadarSettings>(key: K, value: RadarSettings[K]) => {
    setS((prev) => ({ ...prev, [key]: value }));
    setMsg(null);
  };
  const setType = (i: number, patch: Partial<SignalType>) =>
    set(
      "signalTypes",
      s.signalTypes.map((t, j) => (j === i ? { ...t, ...patch } : t)),
    );
  const moveType = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= s.signalTypes.length) return;
    const next = [...s.signalTypes];
    [next[i], next[j]] = [next[j], next[i]];
    set("signalTypes", next);
  };

  const save = () =>
    start(async () => {
      const res = await saveRadarSettings({
        ...s,
        signalTypes: s.signalTypes.map((t) => ({ ...t, name: t.name.trim(), beschreibung: t.beschreibung.trim() })),
      });
      if (res.error) return setMsg({ tone: "error", text: res.error });
      setMsg({ tone: "ok", text: "Gespeichert. Gilt ab der nächsten Bewertung." });
      router.refresh();
    });

  return (
    <Panel id="radar" className="scroll-mt-4">
      <PanelHeader
        title="Radar"
        description="LinkedIn- und Instagram-Profile der Leads werden wöchentlich gescannt (Apify) und von Mistral auf Kaufsignale geprüft."
        actions={
          <>
            <Badge tone={status.apify ? "green" : "yellow"} dot>
              Apify {status.apify ? "verbunden" : "fehlt"}
            </Badge>
            <Badge tone={status.mistral ? "green" : "yellow"} dot>
              Mistral {status.mistral ? "verbunden" : "fehlt"}
            </Badge>
          </>
        }
      />
      <div className="grid gap-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 text-[13px]">
            <Checkbox checked={s.weeklyEnabled} onCheckedChange={(v) => set("weeklyEnabled", v === true)} />
            Wochenscan (montags früh)
          </label>
          <Field label="Max. Profile pro Lauf" hint="Kostenbremse; älteste Scans zuerst.">
            <Input
              type="number"
              min={1}
              max={1000}
              value={s.maxProfiles}
              onChange={(e) => set("maxProfiles", Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
          <Field label="Erster Scan: Tage zurück">
            <Input
              type="number"
              min={1}
              max={180}
              value={s.firstScanDays}
              onChange={(e) => set("firstScanDays", Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
          <Field label="Mindest-Sicherheit (%)" hint="Darunter gilt es nicht als Kaufsignal.">
            <Input
              type="number"
              min={0}
              max={100}
              value={s.minConfidence}
              onChange={(e) => set("minConfidence", Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
            />
          </Field>
        </div>

        <div className="grid gap-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-fg-muted">ICP und Angebot</span>
            <ResetLink onClick={() => set("icp", DEFAULT_ICP)} />
          </div>
          <Textarea rows={4} value={s.icp} onChange={(e) => set("icp", e.target.value)} />
        </div>

        <div className="grid gap-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-fg-muted">Prompt: Was ist ein Kaufsignal?</span>
            <ResetLink onClick={() => set("signalPrompt", DEFAULT_SIGNAL_PROMPT)} />
          </div>
          <Textarea rows={4} value={s.signalPrompt} onChange={(e) => set("signalPrompt", e.target.value)} />
        </div>

        <div className="grid gap-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-fg-muted">Prompt: DM-Opener / Personalisierung</span>
            <ResetLink onClick={() => set("dmPrompt", DEFAULT_DM_PROMPT)} />
          </div>
          <Textarea rows={5} value={s.dmPrompt} onChange={(e) => set("dmPrompt", e.target.value)} />
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-fg-muted">Signal-Typen</span>
              <p className="text-xs text-fg-subtle">
                Name und Beschreibung gehen in den Prompt. Punkte zählen in den Heat Score. „{FALLBACK_SIGNAL_TYPE}“ fängt
                alles andere auf.
              </p>
            </div>
            <ResetLink onClick={() => set("signalTypes", DEFAULT_SIGNAL_TYPES)} />
          </div>
          <ul className="grid gap-2">
            {s.signalTypes.map((t, i) => (
              <li
                key={i}
                className="grid gap-2 rounded-md border border-line p-2.5 md:grid-cols-[auto_12rem_minmax(0,1fr)_6rem_auto] md:items-start"
              >
                <div className="flex items-center gap-2 pt-1.5">
                  <Checkbox
                    checked={t.aktiv}
                    onCheckedChange={(v) => setType(i, { aktiv: v === true })}
                    aria-label={`${t.name} aktiv`}
                  />
                </div>
                <Input
                  value={t.name}
                  maxLength={80}
                  placeholder="Name"
                  onChange={(e) => setType(i, { name: e.target.value })}
                  aria-label="Name des Signal-Typs"
                />
                <Textarea
                  rows={2}
                  className="min-h-8"
                  value={t.beschreibung}
                  maxLength={600}
                  placeholder="Woran erkennt man es? Beispiele …"
                  onChange={(e) => setType(i, { beschreibung: e.target.value })}
                  aria-label="Beschreibung"
                />
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={t.gewicht}
                  onChange={(e) => setType(i, { gewicht: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })}
                  aria-label="Punkte im Heat Score"
                  title="Punkte im Heat Score (0–50)"
                />
                <div className="flex gap-0.5">
                  <Button variant="ghost" size="icon-sm" onClick={() => moveType(i, -1)} aria-label="Nach oben" disabled={i === 0}>
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => moveType(i, 1)}
                    aria-label="Nach unten"
                    disabled={i === s.signalTypes.length - 1}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Entfernen"
                    disabled={t.name === FALLBACK_SIGNAL_TYPE || s.signalTypes.length <= 1}
                    onClick={() => set("signalTypes", s.signalTypes.filter((_, j) => j !== i))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={s.signalTypes.length >= 30}
              onClick={() =>
                set("signalTypes", [...s.signalTypes, { name: "", beschreibung: "", aktiv: true, gewicht: 20 }])
              }
            >
              <Plus />
              Signal-Typ hinzufügen
            </Button>
          </div>
        </div>

        <details className="text-[13px]">
          <summary className="cursor-pointer text-xs font-medium text-fg-muted">Technik (Modell, Apify-Actors)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Mistral-Modell">
              <Input value={s.model} onChange={(e) => set("model", e.target.value)} />
            </Field>
            <Field label="Apify-Actor LinkedIn" hint="Personen- und Firmenprofile">
              <Input value={s.linkedinActor} onChange={(e) => set("linkedinActor", e.target.value)} />
            </Field>
            <Field label="Apify-Actor Instagram">
              <Input value={s.instagramActor} onChange={(e) => set("instagramActor", e.target.value)} />
            </Field>
          </div>
        </details>

        <div className="flex items-center justify-end gap-3">
          {msg ? (
            <span role="status" className={msg.tone === "error" ? "text-xs text-[var(--tone-red-fg)]" : "text-xs text-fg-muted"}>
              {msg.text}
            </span>
          ) : null}
          <Button onClick={save} disabled={pending}>
            Speichern
          </Button>
        </div>
      </div>
    </Panel>
  );
}
