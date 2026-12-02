import { describe, expect, it } from "vitest";
import { buildMessages, parseVerdicts, type ItemForAnalysis } from "./analyze";
import { DEFAULT_RADAR_SETTINGS } from "./settings";

const items: ItemForAnalysis[] = [
  { id: "i1", platform: "linkedin", kind: "post", postedAt: "2026-11-30T08:00:00Z", text: "Wir suchen Backoffice-Verstärkung" },
  { id: "i2", platform: "instagram", kind: "post", postedAt: null, text: "Frohe Weihnachten" },
];

describe("buildMessages", () => {
  it("setzt editierbare Signal-Typen und Items in den Prompt", () => {
    const settings = {
      ...DEFAULT_RADAR_SETTINGS,
      signalTypes: [
        { name: "Teamausbau", beschreibung: "stellt ein", aktiv: true, gewicht: 30 },
        { name: "Ausgeblendet", beschreibung: "", aktiv: false, gewicht: 5 },
      ],
    };
    const [system, user] = buildMessages(settings, { firma: "Acme", stadt: "Köln", entscheider: "Max Muster" }, items);
    expect(system.content).toContain("- Teamausbau: stellt ein");
    expect(system.content).not.toContain("Ausgeblendet");
    expect(system.content).toContain("- Sonstiges:");
    expect(user.content).toContain("Vorname Max");
    expect(user.content).toContain("### Item i1");
  });
});

describe("parseVerdicts", () => {
  it("prüft Typ, Sicherheit und Gewicht", () => {
    const out = parseVerdicts(
      JSON.stringify({
        urteile: [
          { id: "i1", kaufsignal: true, typ: "mitarbeitersuche", sicherheit: 85, zusammenfassung: "Sucht Backoffice.", dm_opener: "Hi Max, ..." },
          { id: "i2", kaufsignal: true, typ: "Quatsch", sicherheit: 40, zusammenfassung: "schwach", dm_opener: "x" },
        ],
      }),
      items,
      DEFAULT_RADAR_SETTINGS,
    );
    expect(out[0]).toMatchObject({ isBuyingSignal: true, signalType: "Mitarbeitersuche", gewicht: 30, confidence: 85 });
    expect(out[1]).toMatchObject({ isBuyingSignal: false, signalType: "Sonstiges", gewicht: 0, dmOpener: null });
  });

  it("füllt fehlende Items neutral und wirft bei unlesbarer Antwort", () => {
    const out = parseVerdicts('```json\n{"urteile":[]}\n```', items, DEFAULT_RADAR_SETTINGS);
    expect(out.every((v) => !v.isBuyingSignal)).toBe(true);
    expect(() => parseVerdicts("kein json", items, DEFAULT_RADAR_SETTINGS)).toThrow();
  });
});
