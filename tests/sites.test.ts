import { describe, expect, it } from "vitest";
import { withDefaults } from "../src/shared/settings";
import { GENERIC_ADAPTIVE_JS, cssFilesFor, jsFilesFor, siteState, wantsAdaptive } from "../src/shared/sites";

const THEME = "modules/voiranime/theme.css";
const HEADER = "modules/voiranime/header.css";
const VERSIONS = "modules/voiranime/versions.css";
const NAVBAR = "modules/voiranime/navbar.css";
const ANIMEINFO = "modules/voiranime/animeinfo.css";
const CHARACTERS = "modules/voiranime/characters.css";
const CINEMA = "modules/voiranime/cinema.css";

const settings = (over: Record<string, unknown> = {}) =>
  withDefaults({ filters: { include: ["example.com"], exclude: ["exclu.voiranime.cx"] }, ...over });

describe("siteState", () => {
  it("par défaut : rien", () => expect(siteState(withDefaults({}), "example.com")).toEqual({ kind: "none" }));

  it("module", () =>
    expect(siteState(settings(), "www.voiranime.cx")).toMatchObject({ kind: "module", domain: "voiranime.cx" }));

  it("inclusion : mode générique, sous-domaines compris", () =>
    expect(siteState(settings(), "docs.example.com")).toEqual({ kind: "generic", domain: "example.com" }));

  it("appliquer par défaut : mode générique sur les autres sites", () =>
    expect(siteState(settings({ generic: { applyByDefault: true } }), "autre.org")).toEqual({
      kind: "generic",
      domain: null,
    }));

  it("l'exclusion l'emporte sur le module et sur « par défaut »", () => {
    const s = settings({ generic: { applyByDefault: true } });
    expect(siteState(s, "exclu.voiranime.cx")).toEqual({ kind: "excluded", domain: "exclu.voiranime.cx" });
  });

  it("le module l'emporte sur l'inclusion et sur « par défaut »", () => {
    const s = settings({ filters: { include: ["voiranime.cx"], exclude: [] }, generic: { applyByDefault: true } });
    expect(siteState(s, "voiranime.cx").kind).toBe("module");
  });
});

describe("fichiers par site", () => {
  it("module actif : CSS de ses fonctionnalités, pas de script générique", () => {
    expect(cssFilesFor(settings(), "voiranime.cx")).toEqual([THEME, HEADER, VERSIONS, NAVBAR, ANIMEINFO, CHARACTERS, CINEMA]);
    expect(jsFilesFor(settings(), "voiranime.cx")).toEqual([]);
  });
  it("site inclus : script du mode adaptatif, pas de CSS de module", () => {
    expect(cssFilesFor(settings(), "example.com")).toEqual([]);
    expect(jsFilesFor(settings(), "example.com")).toEqual([GENERIC_ADAPTIVE_JS]);
  });
  it("site exclu, extension coupée ou site inconnu : rien", () => {
    expect(cssFilesFor(settings(), "exclu.voiranime.cx")).toEqual([]);
    expect(cssFilesFor(settings({ enabled: false }), "voiranime.cx")).toEqual([]);
    expect(wantsAdaptive(settings({ enabled: false }), "example.com")).toBe(false);
    expect(wantsAdaptive(settings(), "autre.org")).toBe(false);
  });
});
