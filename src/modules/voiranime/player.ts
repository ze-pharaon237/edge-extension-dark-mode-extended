// Lecteur préféré (page épisode) : le premier lecteur de la liste présent sur l'épisode
// est choisi au chargement (script : scripts/player.ts). Liste réglée à la main dans les
// options ; un choix fait sur la page n'est pas retenu.
import type { FeatureDef } from "../types";

/** Nom d'un lecteur, pour comparer « LECTEUR MOON » (valeur du site) et « Moon » (réglage). */
export function playerKey(name: string): string {
  return name
    .trim()
    .replace(/^lecteur\s+/i, "")
    .toLowerCase();
}

/** Premier lecteur de la liste parmi ceux de l'épisode (valeurs du site), ou null. */
export function pickPlayer(order: string[], available: string[]): string | null {
  for (const wanted of order) {
    const found = available.find((v) => playerKey(v) === playerKey(wanted));
    if (found) return found;
  }
  return null;
}

export const player: FeatureDef = {
  id: "player",
  name: "Lecteur préféré",
  description: "Page épisode : choisit le premier lecteur disponible de la liste. Liste vide : sans effet.",
  css: false,
  defaultEnabled: true,
  options: [
    {
      id: "order",
      type: "list",
      label: "Lecteurs, par ordre de préférence",
      hint: "Nom affiché dans le sélecteur du site, sans « LECTEUR ».",
      default: [],
      suggestions: ["myTV", "MOON", "VOE", "Stape"],
    },
  ],
};
