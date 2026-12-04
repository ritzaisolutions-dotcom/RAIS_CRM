import { describe, expect, it } from "vitest";
import { dmWindow, type DmWindowInput } from "./window";

const base: DmWindowInput = {
  stufe: "A",
  loStatus: null,
  tag0: null,
  statusSeit: null,
  nextTouch: null,
  today: "2026-12-07",
};

describe("dmWindow", () => {
  it("connected → Tag 0 heute, für A und B", () => {
    expect(dmWindow({ ...base, loStatus: "connected" })).toMatchObject({ aktion: "tag0", faelligAm: "2026-12-07" });
    expect(dmWindow({ ...base, stufe: "B", loStatus: "connected" })).toMatchObject({ aktion: "tag0" });
  });

  it("erstkontakt: ab 7 Tagen Pitch heute, sonst A nach 3 und B nach 7 Tagen", () => {
    expect(dmWindow({ ...base, loStatus: "erstkontakt", tag0: "2026-11-27" })).toMatchObject({ aktion: "pitch", faelligAm: "2026-12-07" });
    expect(dmWindow({ ...base, loStatus: "erstkontakt", tag0: "2026-12-05" })).toMatchObject({ aktion: "pitch", faelligAm: "2026-12-08" });
    expect(dmWindow({ ...base, stufe: "B", loStatus: "erstkontakt", tag0: "2026-12-05" })).toMatchObject({ faelligAm: "2026-12-12" });
    // Tag 0 + 3 liegt schon zurück → heute.
    expect(dmWindow({ ...base, loStatus: "erstkontakt", tag0: "2026-12-02" })).toMatchObject({ faelligAm: "2026-12-07" });
  });

  it("Follow-ups: A heute, B zum nächsten Touch", () => {
    expect(dmWindow({ ...base, loStatus: "follow_up_1" })).toMatchObject({ aktion: "fu", faelligAm: "2026-12-07" });
    expect(dmWindow({ ...base, stufe: "B", loStatus: "follow_up_2", nextTouch: "2026-12-10" })).toMatchObject({ aktion: "fu", faelligAm: "2026-12-10" });
  });

  it("Ghost nur bei A, kein Interesse erst nach 6 Monaten", () => {
    expect(dmWindow({ ...base, loStatus: "ghost_2" })).toMatchObject({ aktion: "pitch", hinweis: "Todesliste, Wiederaufnahme" });
    expect(dmWindow({ ...base, stufe: "B", loStatus: "ghost_2" })).toBeNull();
    expect(dmWindow({ ...base, loStatus: "kein_interesse", statusSeit: "2026-10-01" })).toBeNull();
    expect(dmWindow({ ...base, loStatus: "kein_interesse", statusSeit: "2026-05-01" })).toMatchObject({ aktion: "pitch" });
  });

  it("nicht in der DM-Liste: A vernetzen, B nur Radar; disqualifiziert nie", () => {
    expect(dmWindow(base)).toMatchObject({ aktion: "vernetzen" });
    expect(dmWindow({ ...base, stufe: "B" })).toBeNull();
    expect(dmWindow({ ...base, loStatus: "disqualified" })).toBeNull();
  });
});
