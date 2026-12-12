import { beforeEach, describe, expect, it, vi } from "vitest";
import { otherVersion, titleHasEpisode } from "../src/modules/voiranime/versions";
import { CACHE_MAX_ENTRIES, DAY, cacheClear, cacheGet, cachePurge, cacheSet, cacheStats } from "../src/shared/cache";

describe("autre version d'une page", () => {
  it("fiche VOSTFR -> VF, et inversement", () => {
    expect(otherVersion("/anime/the-vermilion-mask/")).toEqual({ lang: "vf", path: "/anime/the-vermilion-mask-vf/", episode: null });
    expect(otherVersion("/anime/the-vermilion-mask-vf/")).toEqual({ lang: "vostfr", path: "/anime/the-vermilion-mask/", episode: null });
  });

  it("épisode VOSTFR -> VF, numéro sans zéro en tête", () =>
    expect(otherVersion("/anime/the-vermilion-mask/the-vermilion-mask-09-vostfr/")).toEqual({
      lang: "vf",
      path: "/anime/the-vermilion-mask-vf/the-vermilion-mask-09-vf/",
      episode: "9",
    }));

  it("épisode VF -> VOSTFR, nom avec un chiffre", () =>
    expect(otherVersion("/anime/the-apothecary-diaries-3-vf/the-apothecary-diaries-3-07-vf/")).toEqual({
      lang: "vostfr",
      path: "/anime/the-apothecary-diaries-3/the-apothecary-diaries-3-07-vostfr/",
      episode: "7",
    }));

  it("autres pages, ou langue de l'épisode incohérente : rien", () => {
    expect(otherVersion("/")).toBeNull();
    expect(otherVersion("/liste-danimes/")).toBeNull();
    expect(otherVersion("/anime/the-vermilion-mask/the-vermilion-mask-09-vf/")).toBeNull();
    expect(otherVersion("/anime/x/y/z/")).toBeNull();
  });
});

describe("titre d'un épisode", () => {
  const ep = "The Vermilion Mask (VF) - The Vermilion Mask - 05 VF - 05 - Voiranime";
  it("reconnu", () => {
    expect(titleHasEpisode(ep, "5", "vf")).toBe(true);
    expect(titleHasEpisode("The Vermilion Mask - The Vermilion Mask - 10 VOSTFR - 10 - Voiranime", "10", "vostfr")).toBe(true);
  });

  it("fiche de l'anime (épisode inexistant), autre numéro, autre langue : non", () => {
    expect(titleHasEpisode("Regarder gratuitement The Vermilion Mask (VF) en HD- Voiranime", "99", "vf")).toBe(false);
    expect(titleHasEpisode(ep, "15", "vf")).toBe(false);
    expect(titleHasEpisode(ep, "5", "vostfr")).toBe(false);
  });
});

describe("cache", () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    store = { "voiranime.searchLang": "vf" };
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: async (k: string | null) => (k === null ? { ...store } : k in store ? { [k]: store[k] } : {}),
          set: async (items: Record<string, unknown>) => void Object.assign(store, items),
          remove: async (keys: string[]) => keys.forEach((k) => delete store[k]),
        },
      },
    });
  });

  it("valeur lue tant qu'elle n'a pas expiré", async () => {
    await cacheSet("a", true, DAY);
    expect(await cacheGet("a")).toBe(true);
    await cacheSet("b", 1, -1);
    expect(await cacheGet("b")).toBeUndefined();
  });

  it("purge : expirés, illisibles, puis les plus anciens ; le reste du stockage intact", async () => {
    const now = Date.now();
    for (let i = 0; i < CACHE_MAX_ENTRIES + 5; i++) store[`cache:k${i}`] = { v: i, t: now + i, e: now + DAY };
    store["cache:vieux"] = { v: 0, t: 0, e: 1 };
    store["cache:casse"] = "?";
    await cachePurge();
    expect((await cacheStats()).count).toBe(CACHE_MAX_ENTRIES);
    expect(store["cache:k0"]).toBeUndefined();
    expect(store[`cache:k${CACHE_MAX_ENTRIES + 4}`]).toBeDefined();
    expect(store["voiranime.searchLang"]).toBe("vf");
  });

  it("par module : compté et vidé séparément", async () => {
    await cacheSet("voiranime:a", true, DAY);
    await cacheSet("autre:b", true, DAY);
    expect((await cacheStats("voiranime:")).count).toBe(1);
    await cacheClear("voiranime:");
    expect(await cacheGet("voiranime:a")).toBeUndefined();
    expect(await cacheGet("autre:b")).toBe(true);
  });

  it("vidé sans toucher au reste", async () => {
    await cacheSet("a", true, DAY);
    await cacheClear();
    expect(store).toEqual({ "voiranime.searchLang": "vf" });
  });
});
