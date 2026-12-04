import { describe, expect, it } from "vitest";
import { buildMessages, cleanDmText, parseVerdicts, quoteInText, type ItemForAnalysis } from "./analyze";
import { DEFAULT_RADAR_SETTINGS, passesPrefilter } from "./settings";

// Ausschnitte aus echten Beiträgen des Testlaufs vom 03.12.2026.
const items: ItemForAnalysis[] = [
  {
    id: "sawert",
    platform: "linkedin",
    kind: "post",
    postedAt: "2026-11-30T18:00:00Z",
    text: "Also arbeiten wir an vielen Stellen gleichzeitig: – Unsere Website haben wir komplett neu aufgesetzt. – Unser Instagram wird Schritt für Schritt professioneller. – Unser CRM wird immer hochwertiger.",
  },
  {
    id: "kunz",
    platform: "linkedin",
    kind: "post",
    postedAt: "2026-11-25T08:00:00Z",
    text: "Dir fehlt in deinem CRM seit Jahren eine Funktion? Heute baust du sie dir mit KI selbst. Webinar am 2. Dezember, Link im ersten Kommentar.",
  },
  {
    id: "meyer",
    platform: "linkedin",
    kind: "post",
    postedAt: "2026-11-16T08:00:00Z",
    text: "Auch für das kommende Ausbildungsjahr suchen wir dort wieder für unser Büro in Lingen Verstärkung.",
  },
];

describe("buildMessages", () => {
  it("setzt Katalog, Ausschlüsse und Wettbewerber-Regel in den Prompt", () => {
    const [system, user] = buildMessages(DEFAULT_RADAR_SETTINGS, { firma: "Hansestadt Immobilien", stadt: "Lüneburg", entscheider: "Patrick Sawert" }, items);
    expect(system.content).toContain("- A3_SYSTEM_UMBAU:");
    expect(system.content).toContain("- B4_KOMMENTAR:");
    expect(system.content).toContain("KEIN SIGNAL");
    expect(system.content).toContain("Justus Vogelsang");
    expect(user.content).toContain("### Item sawert");
  });
});

describe("quoteInText", () => {
  it("akzeptiert nur wörtliche Zitate", () => {
    expect(quoteInText("Unser CRM wird immer hochwertiger.", items[0].text)).toBe(true);
    expect(quoteInText("„Unser  CRM wird immer hochwertiger“", items[0].text)).toBe(true);
    expect(quoteInText("Unser CRM ist neu", items[0].text)).toBe(false);
  });
});

describe("parseVerdicts", () => {
  const answer = (urteile: unknown[]) => JSON.stringify({ urteile });

  it("übernimmt belegte Signale, stuft unsichere A-Treffer auf B herab und erkennt Wettbewerber", () => {
    const out = parseVerdicts(
      answer([
        { id: "sawert", signal: true, stufe: "A", code: "A3_SYSTEM_UMBAU", beleg_zitat: "Unser CRM wird immer hochwertiger.", beschreibung: "Baut CRM aus.", hook: "Ich habe gelesen: Sie bauen Ihr CRM aus – stark.", wettbewerber: false, sicher: 0.9 },
        { id: "kunz", signal: false, wettbewerber: true, sicher: 0.95 },
        { id: "meyer", signal: true, stufe: "A", code: "B1_WACHSTUM", beleg_zitat: "suchen wir dort wieder für unser Büro in Lingen Verstärkung", beschreibung: "Sucht Verstärkung.", hook: "x", sicher: 0.5 },
      ]),
      items,
      DEFAULT_RADAR_SETTINGS,
    );
    expect(out[0]).toMatchObject({ isBuyingSignal: true, stufe: "A", code: "A3_SYSTEM_UMBAU", gewicht: 30, confidence: 90 });
    expect(out[0].hook).toBe("Ich habe gelesen. Sie bauen Ihr CRM aus, stark.");
    expect(out[1]).toMatchObject({ isBuyingSignal: false, wettbewerber: true });
    // Code B1 ist Stufe B, egal was die KI als Stufe nennt.
    expect(out[2]).toMatchObject({ isBuyingSignal: true, stufe: "B", gewicht: 15 });
  });

  it("verwirft Signale ohne wörtliches Zitat oder mit unbekanntem Code", () => {
    const out = parseVerdicts(
      answer([
        { id: "sawert", signal: true, code: "A3_SYSTEM_UMBAU", beleg_zitat: "Wir haben ein neues CRM gekauft", sicher: 0.9 },
        { id: "meyer", signal: true, code: "X9_QUATSCH", beleg_zitat: "suchen wir dort wieder", sicher: 0.9 },
      ]),
      items,
      DEFAULT_RADAR_SETTINGS,
    );
    expect(out[0]).toMatchObject({ isBuyingSignal: false, note: "Beleg-Zitat nicht wörtlich im Text" });
    expect(out[1]).toMatchObject({ isBuyingSignal: false, note: "Keine Bewertung erhalten." });
    expect(out[2]).toMatchObject({ isBuyingSignal: false, note: "Unbekannter Code X9_QUATSCH" });
  });

  it("stuft A unter der Mindest-Sicherheit auf B herab", () => {
    const out = parseVerdicts(
      answer([{ id: "sawert", signal: true, code: "A3_SYSTEM_UMBAU", beleg_zitat: "Unser CRM wird immer hochwertiger.", sicher: 0.55 }]),
      items.slice(0, 1),
      DEFAULT_RADAR_SETTINGS,
    );
    expect(out[0]).toMatchObject({ stufe: "B", gewicht: 15 });
  });

  it("wirft bei unlesbarer Antwort", () => {
    expect(() => parseVerdicts("kein json", items, DEFAULT_RADAR_SETTINGS)).toThrow();
  });
});

describe("Vorfilter und Textregeln", () => {
  it("lässt nur Texte mit Stichwort durch, ki nur als ganzes Wort", () => {
    const kw = DEFAULT_RADAR_SETTINGS.vorfilter;
    expect(passesPrefilter("Wir setzen KI im Büro ein.", kw)).toBe(true);
    expect(passesPrefilter("Schöne Grüße vom Skiurlaub", kw)).toBe(false);
    expect(passesPrefilter("Frohe Weihnachten!", kw)).toBe(false);
    expect(passesPrefilter("Neues CRM im Einsatz", kw)).toBe(true);
  });

  it("entfernt Gedankenstriche und Doppelpunkte aus DM-Texten", () => {
    expect(cleanDmText("Hallo Herr Meyer – kurze Frage: passt das?")).toBe("Hallo Herr Meyer, kurze Frage. passt das?");
  });
});
