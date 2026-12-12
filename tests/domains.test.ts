import { describe, expect, it } from "vitest";
import { findModuleForHost } from "../src/modules";
import { hostMatches, matchPatterns, normalizeDomain } from "../src/shared/domains";
import { activeCssFeatures, withDefaults } from "../src/shared/settings";

describe("normalizeDomain", () => {
  it.each([
    ["voiranime.cx", "voiranime.cx"],
    ["  VoirAnime.CX ", "voiranime.cx"],
    ["https://www.voiranime.cx/anime/x/?a=1#b", "voiranime.cx"],
    ["http://user@sub.voiranime.cx:8080/", "sub.voiranime.cx"],
    ["voiranime.cx.", "voiranime.cx"],
  ])("%s -> %s", (input, out) => expect(normalizeDomain(input)).toBe(out));

  it.each(["", "localhost", "192.168.1.1", "pas un domaine", "-x.com", "a..com"])("refuse %j", (input) =>
    expect(normalizeDomain(input)).toBeNull(),
  );
});

describe("hostMatches", () => {
  it("couvre le domaine et ses sous-domaines", () => {
    expect(hostMatches("voiranime.cx", "voiranime.cx")).toBe(true);
    expect(hostMatches("www.voiranime.cx", "voiranime.cx")).toBe(true);
    expect(hostMatches("WWW.VoirAnime.cx", "voiranime.cx")).toBe(true);
  });
  it("ne couvre pas un autre domaine qui finit pareil", () => {
    expect(hostMatches("fauxvoiranime.cx", "voiranime.cx")).toBe(false);
    expect(hostMatches("voiranime.cx.evil.com", "voiranime.cx")).toBe(false);
  });
});

describe("matchPatterns", () => {
  it("domaine et sous-domaines, http et https", () =>
    expect(matchPatterns("voiranime.cx")).toEqual(["*://voiranime.cx/*", "*://*.voiranime.cx/*"]));
});

describe("findModuleForHost", () => {
  const domains: Record<string, string[]> = { voiranime: ["voiranime.cx", "voir-anime.to"] };
  it("trouve le module par l'un de ses domaines", () =>
    expect(findModuleForHost("www.voir-anime.to", (id) => domains[id] ?? [])).toMatchObject({
      module: { id: "voiranime" },
      domain: "voir-anime.to",
    }));
  it("aucun module pour un autre site", () =>
    expect(findModuleForHost("example.com", (id) => domains[id] ?? [])).toBeNull());
});

describe("réglages", () => {
  it("défauts complets à partir de rien", () => {
    const s = withDefaults(undefined);
    expect(s.enabled).toBe(true);
    expect(s.modules.voiranime).toMatchObject({ enabled: true, domains: ["voiranime.cx"], replaceSiteStyles: false });
    expect(s.modules.voiranime?.features.theme?.enabled).toBe(true);
  });

  it("garde les valeurs enregistrées et complète le reste", () => {
    const s = withDefaults({ modules: { voiranime: { domains: ["autre.site"], features: {} } } });
    expect(s.modules.voiranime?.domains).toEqual(["autre.site"]);
    expect(s.modules.voiranime?.features.theme?.enabled).toBe(true);
  });

  it("CSS actif : coupé avec l'extension, le module ou la fonctionnalité", () => {
    expect(activeCssFeatures(withDefaults({}))).toEqual(new Set(["voiranime/theme"]));
    expect(activeCssFeatures(withDefaults({ enabled: false })).size).toBe(0);
    expect(activeCssFeatures(withDefaults({ modules: { voiranime: { enabled: false } } })).size).toBe(0);
    expect(
      activeCssFeatures(withDefaults({ modules: { voiranime: { features: { theme: { enabled: false } } } } })).size,
    ).toBe(0);
  });
});
