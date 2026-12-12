import { describe, expect, it } from "vitest";
import { withDefaults } from "../src/shared/settings";
import { GENERIC_INVERT_CSS, cssFilesFor, jsFilesFor, siteState, wantsAdaptive } from "../src/shared/sites";

const THEME = "modules/voiranime/theme.css";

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
    expect(cssFilesFor(settings(), "voiranime.cx")).toEqual([THEME]);
    expect(jsFilesFor(settings(), "voiranime.cx")).toEqual([]);
  });
  it("site inclus, adaptatif (défaut) : script, pas de CSS", () => {
    expect(cssFilesFor(settings(), "example.com")).toEqual([]);
    expect(wantsAdaptive(settings(), "example.com")).toBe(true);
  });
  it("site inclus, inversion : CSS, pas de script", () => {
    const s = settings({ generic: { method: "invert" } });
    expect(cssFilesFor(s, "example.com")).toEqual([GENERIC_INVERT_CSS]);
    expect(jsFilesFor(s, "example.com")).toEqual([]);
  });
  it("site exclu, extension coupée ou site inconnu : rien", () => {
    expect(cssFilesFor(settings(), "exclu.voiranime.cx")).toEqual([]);
    expect(cssFilesFor(settings({ enabled: false }), "voiranime.cx")).toEqual([]);
    expect(wantsAdaptive(settings({ enabled: false }), "example.com")).toBe(false);
    expect(wantsAdaptive(settings(), "autre.org")).toBe(false);
  });
  it("ancien réglage « browser » : repasse en adaptatif", () =>
    expect(withDefaults({ generic: { method: "browser" } }).generic.method).toBe("adaptive"));
});
