import { describe, expect, it } from "vitest";
import {
  canonicalProfileUrl,
  normalizeInstagram,
  normalizeLinkedin,
  profileChange,
  profileKey,
} from "./normalize";

describe("profileKey", () => {
  it("liest LinkedIn-Personen und -Firmen", () => {
    expect(profileKey("linkedin", "https://de.linkedin.com/in/Max-Muster/?trk=x")).toBe("in/max-muster");
    expect(profileKey("linkedin", "linkedin.com/company/acme-immo/about/")).toBe("company/acme-immo");
    expect(profileKey("linkedin", "https://www.linkedin.com/feed/")).toBeNull();
  });
  it("liest Instagram-Benutzernamen, aber keine Post-Links", () => {
    expect(profileKey("instagram", "https://www.instagram.com/acme_immo/")).toBe("acme_immo");
    expect(profileKey("instagram", "https://instagram.com/p/ABC123/")).toBeNull();
    expect(canonicalProfileUrl("instagram", "instagram.com/Acme_Immo?hl=de")).toBe(
      "https://www.instagram.com/acme_immo/",
    );
  });
});

describe("normalizeLinkedin", () => {
  const targets = [
    { companyId: "c1", url: "https://www.linkedin.com/in/max-muster/" },
    { companyId: "c2", url: "https://www.linkedin.com/company/acme/" },
  ];
  it("ordnet Posts über Autor oder Query dem Lead zu", () => {
    const { items, snapshots } = normalizeLinkedin(
      [
        {
          type: "post",
          id: "7001",
          content: "Wir suchen eine Assistenz im Backoffice!",
          linkedinUrl: "https://www.linkedin.com/posts/x",
          postedAt: { timestamp: 1764000000000 },
          author: { publicIdentifier: "max-muster", info: "GF bei Muster Immobilien" },
        },
        {
          id: "7002",
          content: "Neues Büro in Köln",
          query: { targetUrl: "https://www.linkedin.com/company/acme" },
          postedAt: "2026-11-20T10:00:00Z",
        },
        { id: "7003", content: "fremd", author: { publicIdentifier: "someone-else" } },
        { id: "7004", author: { publicIdentifier: "max-muster" } },
      ],
      targets,
    );
    expect(items.map((i) => [i.companyId, i.externalId])).toEqual([
      ["c1", "li:7001"],
      ["c2", "li:7002"],
    ]);
    expect(items[0].postedAt).toBe(new Date(1764000000000).toISOString());
    expect(snapshots.get("c1")).toEqual({ headline: "GF bei Muster Immobilien" });
  });
});

describe("normalizeInstagram", () => {
  it("zerlegt Profildetails in Snapshot und Posts", () => {
    const { items, snapshots } = normalizeInstagram(
      [
        {
          inputUrl: "https://www.instagram.com/acme_immo/",
          username: "acme_immo",
          biography: "Wir wachsen! Jetzt auch in Bonn.",
          followersCount: 1200,
          latestPosts: [
            { shortCode: "AAA", caption: "Wir stellen ein", timestamp: "2026-11-30T08:00:00.000Z" },
            { shortCode: "BBB", caption: null },
          ],
        },
        { username: "unbekannt", biography: "x" },
      ],
      [{ companyId: "c9", url: "instagram.com/acme_immo" }],
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      companyId: "c9",
      externalId: "ig:AAA",
      url: "https://www.instagram.com/p/AAA/",
    });
    expect(snapshots.get("c9")?.biography).toBe("Wir wachsen! Jetzt auch in Bonn.");
  });
});

describe("profileChange", () => {
  const now = new Date("2026-12-02T09:00:00Z");
  it("meldet Textänderungen, ignoriert Follower und den ersten Scan", () => {
    expect(profileChange("instagram", "c1", null, { biography: "a" }, now)).toBeNull();
    expect(
      profileChange("instagram", "c1", { biography: "a", followersCount: 1 }, { biography: "a", followersCount: 9 }, now),
    ).toBeNull();
    const change = profileChange("linkedin", "c1", { headline: "Makler" }, { headline: "GF, wir suchen Verstärkung" }, now);
    expect(change?.externalId).toBe("li:profile:c1:2026-12-02");
    expect(change?.text).toContain("Jetzt: GF, wir suchen Verstärkung");
  });
});
