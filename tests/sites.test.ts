import { describe, expect, it } from "vitest";
import { withDefaults } from "../src/shared/settings";
import { GENERIC_INVERT_CSS, cssFilesFor, siteState, wantsBrowserDark } from "../src/shared/sites";

const THEME = "modules/voiranime/theme.css";

const settings = (over: Record<string, unknown> = {}) =>
  withDefaults({ filters: { include: ["example.com"], exclude: ["exclu.voiranime.cx"] }, ...over });

describe("siteState", () => {
  it("par défaut : rien", () => expect(siteState(withDefaults({}), "example.com")).toEqual({ kind: "none" }));

  it("module", () =>
    expect(siteState(settings(), "www.voiranime.cx")).toMatchObject({ kind: "module", domain: "voiranime.cx" }));

  it("inclusion : mode générique, sous-domaines compris", () =>
    expect(siteState(settings(), "docs.example.com")).toEqual({ kind: "generic", domain: "example.com" }));

  it("l'exclusion l'emporte sur le module", () =>
    expect(siteState(settings(), "exclu.voiranime.cx")).toEqual({ kind: "excluded", domain: "exclu.voiranime.cx" }));

  it("le module l'emporte sur l'inclusion", () =>
    expect(siteState(settings({ filters: { include: ["voiranime.cx"], exclude: [] } }), "voiranime.cx").kind).toBe(
      "module",
    ));
});

describe("cssFilesFor", () => {
  it("module actif : CSS de ses fonctionnalités", () => expect(cssFilesFor(settings(), "voiranime.cx")).toEqual([THEME]));
  it("site inclus, inversion", () => expect(cssFilesFor(settings(), "example.com")).toEqual([GENERIC_INVERT_CSS]));
  it("site inclus, mode du navigateur : pas de CSS", () =>
    expect(cssFilesFor(settings({ generic: { method: "browser" } }), "example.com")).toEqual([]));
  it("site exclu, extension coupée ou site inconnu : rien", () => {
    expect(cssFilesFor(settings(), "exclu.voiranime.cx")).toEqual([]);
    expect(cssFilesFor(settings({ enabled: false }), "voiranime.cx")).toEqual([]);
    expect(cssFilesFor(settings(), "autre.org")).toEqual([]);
  });
});

describe("wantsBrowserDark", () => {
  const browser = settings({ generic: { method: "browser" } });
  it("seulement sur un site inclus, en mode navigateur", () => {
    expect(wantsBrowserDark(browser, "example.com")).toBe(true);
    expect(wantsBrowserDark(browser, "voiranime.cx")).toBe(false);
    expect(wantsBrowserDark(settings(), "example.com")).toBe(false);
    expect(wantsBrowserDark(withDefaults({ ...browser, enabled: false }), "example.com")).toBe(false);
  });
});
