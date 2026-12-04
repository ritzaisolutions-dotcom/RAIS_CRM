"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Checkbox } from "@/components/ui/tabs";
import { saveRadarSettings } from "@/lib/radar/actions";
import {
  DEFAULT_AUSSCHLUSS,
  DEFAULT_DM_REGELN,
  DEFAULT_HOOK_REGELN,
  DEFAULT_ICP,
  DEFAULT_SIGNAL_PROMPT,
  DEFAULT_SIGNAL_TYPES,
  DEFAULT_VORFILTER,
  DEFAULT_WETTBEWERBER,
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

function TextBlock({
  label,
  hint,
  value,
  rows = 3,
  onChange,
  onReset,
}: {
  label: string;
  hint?: string;
  value: string;
  rows?: number;
  onChange: (v: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-fg-muted">{label}</span>
        <ResetLink onClick={onReset} />
      </div>
      <Textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint ? <p className="text-xs text-fg-subtle">{hint}</p> : null}
    </div>
  );
}

const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Number(v) || min));

export function RadarSettingsPanel({
  initial,
  status,
}: {
  initial: RadarSettings;
  status: { apify: boolean; mistral: boolean };
}) {
  const router = useRouter();
  const [s, setS] = useState<RadarSettings>(initial);
  const [vorfilterText, setVorfilterText] = useState(initial.vorfilter.join(", "));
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
      const vorfilter = vorfilterText
        .split(/[,\n]/)
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k.length >= 2);
      const res = await saveRadarSettings({
        ...s,
        vorfilter,
        signalTypes: s.signalTypes.map((t) => ({
          ...t,
          code: t.code.trim().toUpperCase(),
          name: t.name.trim(),
          beschreibung: t.beschreibung.trim(),
        })),
      });
      if (res.error) return setMsg({ tone: "error", text: res.error });
      setMsg({ tone: "ok", text: "Gespeichert. Gilt ab der nächsten Bewertung." });
      router.refresh();
    });

  return (
    <Panel id="radar" className="scroll-mt-4">
      <PanelHeader
        title="Radar (Signal-Monitor)"
        description="LinkedIn-Beiträge und -Kommentare der Geschäftsführung und Instagram-Beiträge der Firmen werden wöchentlich gescannt (Apify) und von Mistral nach dem Signal-Katalog bewertet."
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex items-center gap-2 text-[13px]">
            <Checkbox checked={s.weeklyEnabled} onCheckedChange={(v) => set("weeklyEnabled", v === true)} />
            Wochenscan (montags früh)
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <Checkbox checked={s.scanComments} onCheckedChange={(v) => set("scanComments", v === true)} />
            LinkedIn-Kommentare der GF mit scannen
          </label>
          <Field label="Max. Profile pro Lauf" hint="Kostenbremse; älteste Scans zuerst.">
            <Input type="number" min={1} max={1000} value={s.maxProfiles} onChange={(e) => set("maxProfiles", num(e.target.value, 1, 1000))} />
          </Field>
          <Field label="Wochenlauf: Tage zurück">
            <Input type="number" min={1} max={60} value={s.weeklyDays} onChange={(e) => set("weeklyDays", num(e.target.value, 1, 60))} />
          </Field>
          <Field label="Handstart / erster Scan: Tage zurück">
            <Input type="number" min={1} max={180} value={s.firstScanDays} onChange={(e) => set("firstScanDays", num(e.target.value, 1, 180))} />
          </Field>
          <Field label="Mindest-Sicherheit für Stufe A (%)" hint="Darunter höchstens Stufe B.">
            <Input type="number" min={0} max={100} value={s.minConfidenceA} onChange={(e) => set("minConfidenceA", num(e.target.value, 0, 100))} />
          </Field>
        </div>

        <TextBlock label="ICP und Angebot" rows={4} value={s.icp} onChange={(v) => set("icp", v)} onReset={() => set("icp", DEFAULT_ICP)} />
        <TextBlock
          label="Grundregel der Bewertung"
          value={s.signalPrompt}
          onChange={(v) => set("signalPrompt", v)}
          onReset={() => set("signalPrompt", DEFAULT_SIGNAL_PROMPT)}
        />

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-fg-muted">Signal-Katalog</span>
              <p className="text-xs text-fg-subtle">
                Stufe A heißt DM schreiben, Stufe B ist ein Aufhänger. Code und Beschreibung gehen in den Prompt, Punkte in den Heat Score.
              </p>
            </div>
            <ResetLink onClick={() => set("signalTypes", DEFAULT_SIGNAL_TYPES)} />
          </div>
          <ul className="grid gap-2">
            {s.signalTypes.map((t, i) => (
              <li
                key={i}
                className="grid grid-cols-[auto_4.5rem_minmax(0,1fr)] gap-2 rounded-md border border-line p-2.5 md:grid-cols-[auto_4.5rem_minmax(0,1.5fr)_minmax(0,1fr)_4.5rem_auto] md:items-center"
              >
                <div>
                  <Checkbox checked={t.aktiv} onCheckedChange={(v) => setType(i, { aktiv: v === true })} aria-label={`${t.code} aktiv`} />
                </div>
                <NativeSelect value={t.stufe} onChange={(e) => setType(i, { stufe: e.target.value as "A" | "B" })} aria-label="Stufe">
                  <option value="A">A</option>
                  <option value="B">B</option>
                </NativeSelect>
                <Input value={t.code} maxLength={60} placeholder="CODE" onChange={(e) => setType(i, { code: e.target.value })} aria-label="Code" />
                <Input value={t.name} maxLength={80} placeholder="Name" onChange={(e) => setType(i, { name: e.target.value })} aria-label="Name" />
                <Textarea
                  rows={2}
                  className="col-span-full min-h-12 md:order-last"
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
                  onChange={(e) => setType(i, { gewicht: num(e.target.value, 0, 50) })}
                  aria-label="Punkte im Heat Score"
                  title="Punkte im Heat Score (0–50)"
                />
                <div className="flex gap-0.5">
                  <Button variant="ghost" size="icon-sm" onClick={() => moveType(i, -1)} aria-label="Nach oben" disabled={i === 0}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => moveType(i, 1)} aria-label="Nach unten" disabled={i === s.signalTypes.length - 1}>
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Entfernen"
                    disabled={s.signalTypes.length <= 1}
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
                set("signalTypes", [...s.signalTypes, { code: "", name: "", stufe: "B", beschreibung: "", aktiv: true, gewicht: 15 }])
              }
            >
              <Plus />
              Signal-Typ hinzufügen
            </Button>
          </div>
        </div>

        <TextBlock
          label="Kein Signal (hart ausschließen)"
          value={s.ausschluss}
          onChange={(v) => set("ausschluss", v)}
          onReset={() => set("ausschluss", DEFAULT_AUSSCHLUSS)}
        />
        <TextBlock
          label="Wettbewerber-Regel"
          hint="Wettbewerber werden markiert und künftig nicht mehr gescannt."
          value={s.wettbewerberRegel}
          onChange={(v) => set("wettbewerberRegel", v)}
          onReset={() => set("wettbewerberRegel", DEFAULT_WETTBEWERBER)}
        />
        <TextBlock label="Hook-Regeln" value={s.hookRegeln} onChange={(v) => set("hookRegeln", v)} onReset={() => set("hookRegeln", DEFAULT_HOOK_REGELN)} />
        <TextBlock
          label="DM-Text-Regeln (je Aktion)"
          rows={4}
          value={s.dmRegeln}
          onChange={(v) => set("dmRegeln", v)}
          onReset={() => set("dmRegeln", DEFAULT_DM_REGELN)}
        />
        <TextBlock
          label="Vorfilter-Stichwörter (Komma-getrennt)"
          hint="Nur Texte mit mindestens einem Stichwort gehen an die KI. Kurze Wörter wie „ki“ zählen nur als ganzes Wort."
          rows={3}
          value={vorfilterText}
          onChange={(v) => {
            setVorfilterText(v);
            setMsg(null);
          }}
          onReset={() => setVorfilterText(DEFAULT_VORFILTER.join(", "))}
        />

        <details className="text-[13px]">
          <summary className="cursor-pointer text-xs font-medium text-fg-muted">Technik (Modell, Apify-Actors)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Mistral-Modell">
              <Input value={s.model} onChange={(e) => set("model", e.target.value)} />
            </Field>
            <Field label="Actor LinkedIn-Beiträge">
              <Input value={s.linkedinActor} onChange={(e) => set("linkedinActor", e.target.value)} />
            </Field>
            <Field label="Actor LinkedIn-Kommentare">
              <Input value={s.linkedinCommentsActor} onChange={(e) => set("linkedinCommentsActor", e.target.value)} />
            </Field>
            <Field label="Actor Instagram">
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
