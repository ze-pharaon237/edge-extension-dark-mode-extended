import { describe, expect, it } from "vitest";
import { pickPlayer, playerKey } from "../src/modules/voiranime/player";
import { LIST_MAX_ITEMS, cleanList, withDefaults } from "../src/shared/settings";

const SITE = ["LECTEUR myTV", "LECTEUR MOON", "LECTEUR VOE", "LECTEUR Stape"];

describe("lecteur préféré", () => {
  it("nom comparé sans « LECTEUR » ni casse", () => {
    expect(playerKey("LECTEUR MOON")).toBe("moon");
    expect(playerKey(" Moon ")).toBe("moon");
  });

  it("premier lecteur de la liste présent sur l'épisode", () => {
    expect(pickPlayer(["Vidmoly", "voe", "MOON"], SITE)).toBe("LECTEUR VOE");
    expect(pickPlayer(["LECTEUR Stape"], SITE)).toBe("LECTEUR Stape");
  });

  it("aucun présent, ou liste vide : rien", () => {
    expect(pickPlayer(["Vidmoly"], SITE)).toBeNull();
    expect(pickPlayer([], SITE)).toBeNull();
  });
});

describe("réglage en liste", () => {
  it("nettoyée : vide, doublons (casse ignorée), non-textes retirés", () =>
    expect(cleanList([" VOE ", "", "voe", 3, "MOON"])).toEqual(["VOE", "MOON"]));

  it("nombre d'éléments borné", () =>
    expect(cleanList(Array.from({ length: 30 }, (_, i) => `L${i}`))).toHaveLength(LIST_MAX_ITEMS));

  it("défaut vide ; valeur invalide remplacée par le défaut", () => {
    const order = (values: unknown) =>
      withDefaults({ modules: { voiranime: { features: { player: { values } } } } }).modules.voiranime!.features.player!
        .values.order;
    expect(order(undefined)).toEqual([]);
    expect(order({ order: "VOE" })).toEqual([]);
    expect(order({ order: ["VOE", "MOON"] })).toEqual(["VOE", "MOON"]);
  });
});
