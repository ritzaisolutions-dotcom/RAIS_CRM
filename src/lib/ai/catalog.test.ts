import { describe, expect, it } from "vitest";
import { dropSnapshots, isChatModel, modelKey, parseModelKey, refineMistral } from "./catalog";

describe("Modell-Schlüssel", () => {
  it("hin und zurück", () => {
    const key = modelKey({ provider: "anthropic", id: "claude-opus-5-5" });
    expect(key).toBe("anthropic:claude-opus-5-5");
    expect(parseModelKey(key)).toEqual({ provider: "anthropic", id: "claude-opus-5-5" });
  });

  it("Modell-IDs mit Doppelpunkt bleiben ganz", () => {
    expect(parseModelKey("openai:ft:gpt-4o:rais")).toEqual({ provider: "openai", id: "ft:gpt-4o:rais" });
  });

  it("unbekannter Anbieter oder leere ID → null", () => {
    expect(parseModelKey("foo:bar")).toBeNull();
    expect(parseModelKey("openai:")).toBeNull();
    expect(parseModelKey("gpt-5")).toBeNull();
  });
});

describe("Chat-Modelle filtern", () => {
  it("wirft Embeddings, Audio und Bilder raus", () => {
    expect(isChatModel("openai", "gpt-5")).toBe(true);
    expect(isChatModel("openai", "text-embedding-3-large")).toBe(false);
    expect(isChatModel("openai", "gpt-4o-mini-tts")).toBe(false);
    expect(isChatModel("openai", "dall-e-3")).toBe(false);
    expect(isChatModel("google", "gemini-2.5-pro")).toBe(true);
    expect(isChatModel("google", "text-embedding-004")).toBe(false);
    expect(isChatModel("mistral", "mistral-embed")).toBe(false);
    expect(isChatModel("xai", "grok-4")).toBe(true);
  });

  it("Datums-Snapshots weg, wenn es die Kurzform gibt", () => {
    expect(dropSnapshots(["gpt-4o", "gpt-4o-2024-08-06", "gpt-x-2025-01-01"])).toEqual([
      "gpt-4o",
      "gpt-x-2025-01-01",
    ]);
  });
});

describe("Mistral-Liste", () => {
  // So kam die Liste am 28.11.2026 live von Mistral.
  const live = [
    "zai-glm-latest", "zai-glm-5-3-flash", "zai-glm-5-3", "zai-glm-5-2", "zai-glm-5",
    "voxtral-small-latest", "voxtral-small-2507", "voxtral-mini-latest", "voxtral-mini-2602",
    "mistral-vibe-cli-with-tools", "mistral-vibe-cli-latest", "mistral-vibe-cli-fast",
    "mistral-small-latest", "mistral-small-2603", "mistral-medium-latest", "mistral-medium-3.5",
    "mistral-medium-3-5", "mistral-medium-3", "mistral-medium", "mistral-large-latest",
    "mistral-large-4-0", "mistral-large-4", "mistral-large-2512", "mistral-code-latest",
    "mistral-code-fim-latest", "ministral-8b-latest", "ministral-8b-2512", "ministral-3b-latest",
    "ministral-3b-2512", "ministral-14b-latest", "ministral-14b-2512", "magistral-small-latest",
    "magistral-medium-latest", "glm-5-latest", "glm-5-2", "deepseek-v4-1-flash-1017",
    "codestral-latest", "codestral-2508",
  ];

  it("nur Chat-Modelle, je Familie das -latest, stärkste zuerst", () => {
    const chat = dropSnapshots(live.filter((id) => isChatModel("mistral", id)));
    expect(refineMistral(chat)).toEqual([
      "mistral-large-latest",
      "mistral-medium-latest",
      "magistral-medium-latest",
      "mistral-small-latest",
      "magistral-small-latest",
      "codestral-latest",
      "ministral-3b-latest",
      "ministral-8b-latest",
      "ministral-14b-latest",
    ]);
  });
});
