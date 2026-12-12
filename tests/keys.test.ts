import { describe, expect, it } from "vitest";
import { comboKey, isKeyCombo, keyCombo, keyLabel } from "../src/shared/keys";
import { withDefaults } from "../src/shared/settings";

const press = (key: string, mods: Partial<{ ctrl: boolean; alt: boolean; shift: boolean; meta: boolean }> = {}) =>
  keyCombo({ key, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, shiftKey: !!mods.shift, metaKey: !!mods.meta });

describe("combinaison d'un appui", () => {
  it("lettre en minuscules, Maj comptée pour les lettres", () => {
    expect(press("l")).toBe("l");
    expect(press("L", { shift: true })).toBe("Shift+l");
    expect(press("k", { ctrl: true })).toBe("Ctrl+k");
  });

  it("autre caractère : Maj déjà dans le caractère (« / » en AZERTY)", () => {
    expect(press("/", { shift: true })).toBe("/");
    expect(press("+", { ctrl: true })).toBe("Ctrl++");
  });

  it("AltGr (Ctrl + Alt) ignoré pour un caractère, gardé pour une lettre", () => {
    expect(press("@", { ctrl: true, alt: true })).toBe("@");
    expect(press("e", { ctrl: true, alt: true })).toBe("Ctrl+Alt+e");
  });

  it("touches nommées et modificateurs dans l'ordre", () => {
    expect(press("ArrowLeft")).toBe("ArrowLeft");
    expect(press("ArrowLeft", { meta: true, shift: true, ctrl: true, alt: true })).toBe("Ctrl+Alt+Shift+Meta+ArrowLeft");
    expect(press(" ", { shift: true })).toBe("Shift+ ");
  });

  it("modificateur seul : pas de combinaison", () => {
    expect(press("Shift", { shift: true })).toBeNull();
    expect(press("Control", { ctrl: true })).toBeNull();
    expect(press("Dead")).toBeNull();
  });
});

describe("combinaison enregistrée", () => {
  it("bien formée ou vide", () => {
    for (const c of ["", "l", "/", "Ctrl++", "Shift+ArrowLeft", "F2", "Ctrl+Alt+Shift+Meta+x"]) expect(isKeyCombo(c)).toBe(true);
    for (const c of ["Alt+Ctrl+x", "ctrl+x", "Ctrl+", "xy", 3, null]) expect(isKeyCombo(c)).toBe(false);
  });

  it("touche sans modificateurs", () => {
    expect(comboKey("Ctrl+Shift+ArrowLeft")).toBe("ArrowLeft");
    expect(comboKey("Ctrl++")).toBe("+");
  });

  it("libellé lisible", () => {
    expect(keyLabel("Ctrl+Shift+l")).toBe("Ctrl + Maj + L");
    expect(keyLabel("ArrowRight")).toBe("→");
    expect(keyLabel("Shift+ ")).toBe("Maj + Espace");
    expect(keyLabel("")).toBe("Aucun");
  });

  it("réglage : défaut, valeur gardée, invalide remplacée, vide permis", () => {
    const values = (v: unknown) =>
      withDefaults({ modules: { voiranime: { features: { keys: { values: v } } } } }).modules.voiranime!.features.keys!.values;
    expect(values(undefined)).toEqual({ siteArrows: true, versions: "l", search: "/", cinema: "h" });
    expect(values({ versions: "Ctrl+Shift+v", search: "" })).toMatchObject({ versions: "Ctrl+Shift+v", search: "" });
    expect(values({ versions: "n'importe quoi" }).versions).toBe("l");
  });
});
