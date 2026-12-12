import { describe, expect, it } from "vitest";
import { custom, textOnAccent } from "../src/modules/voiranime/custom";
import { header } from "../src/modules/voiranime/header";
import { navbar } from "../src/modules/voiranime/navbar";
import { withDefaults } from "../src/shared/settings";

const featureOf = (raw: unknown) => withDefaults({ modules: { voiranime: { features: { custom: raw } } } }).modules.voiranime!.features.custom!;

describe("réglages des fonctionnalités", () => {
  it("défauts quand rien n'est enregistré", () =>
    expect(featureOf(undefined)).toEqual({
      enabled: true,
      values: { accent: "#7289da", amoled: false, posterSize: "normal", maxWidth: "full" },
    }));

  it("valeurs valides conservées, couleur en minuscules", () =>
    expect(featureOf({ enabled: false, values: { accent: "#FF0000", amoled: true, posterSize: "large", maxWidth: "1400" } })).toEqual({
      enabled: false,
      values: { accent: "#ff0000", amoled: true, posterSize: "large", maxWidth: "1400" },
    }));

  it("valeurs invalides remplacées par le défaut, inconnues ignorées", () =>
    expect(featureOf({ values: { accent: "red", amoled: "oui", posterSize: "huge", inconnu: 1 } }).values).toEqual({
      accent: "#7289da",
      amoled: false,
      posterSize: "normal",
      maxWidth: "full",
    }));

  it("fonctionnalité sans réglages : valeurs vides", () =>
    expect(withDefaults({}).modules.voiranime!.features.theme).toEqual({ enabled: true, values: {} }));
});

describe("variables de la personnalisation", () => {
  const vars = (values: Record<string, unknown>) => custom.cssVars!(featureOf({ values }).values);

  it("réglages par défaut : aucune variable réécrite", () => expect(vars({})).toEqual({}));

  it("accent et texte posé dessus", () => {
    expect(vars({ accent: "#e0457b" })).toEqual({ "--va-accent": "#e0457b", "--va-on-accent": "#fff" });
    expect(vars({ accent: "#f5d742" })["--va-on-accent"]).toBe("#111");
  });

  it("AMOLED, affiches, largeur", () => {
    const v = vars({ amoled: true, posterSize: "small", maxWidth: "1800" });
    expect(v["--va-bg"]).toBe("#000");
    expect(v["--va-card-min"]).toBe("calc(170 * var(--va-u))");
    expect(v["--va-container"]).toBe("1800px");
  });
});

describe("texte sur l'accent", () => {
  it("blanc sur l'accent d'origine et les couleurs foncées, sombre sur les claires", () => {
    expect(textOnAccent("#7289da")).toBe("#fff");
    expect(textOnAccent("#940000")).toBe("#fff");
    expect(textOnAccent("#ffffff")).toBe("#111");
    expect(textOnAccent("#7cf0a0")).toBe("#111");
  });
});

describe("attributs de l'en-tête", () => {
  const attrs = (values: Record<string, unknown>) =>
    header.htmlAttrs!(
      withDefaults({ modules: { voiranime: { features: { header: { values } } } } }).modules.voiranime!.features.header!.values,
    );

  it("réglages par défaut : aucun attribut", () => expect(attrs({})).toEqual({}));

  it("loupe, VF seule, genres masqués, caché au défilement", () =>
    expect(attrs({ search: "loupe", searchLang: "vf", genres: false, scroll: "hide" })).toEqual({
      "data-dme-va-header-search": "loupe",
      "data-dme-va-header-lang": "vf",
      "data-dme-va-header-genres": "hidden",
      "data-dme-va-header-scroll": "hide",
    }));
});

describe("attributs de la barre de navigation", () => {
  const attrs = (values: Record<string, unknown>) =>
    navbar.htmlAttrs!(
      withDefaults({ modules: { voiranime: { features: { navbar: { values } } } } }).modules.voiranime!.features.navbar!.values,
    );

  it("toujours posés, défauts : sous la vidéo, au centre, normale", () =>
    expect(attrs({})).toEqual({
      "data-dme-va-navbar-position": "below",
      "data-dme-va-navbar-layout": "center",
      "data-dme-va-navbar-size": "normal",
    }));

  it("valeur inconnue remplacée par le défaut", () =>
    expect(attrs({ layout: "diagonale", position: "above" })["data-dme-va-navbar-layout"]).toBe("center"));
});
