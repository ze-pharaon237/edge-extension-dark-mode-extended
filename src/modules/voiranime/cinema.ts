// Mode cinéma (script : scripts/cinema.ts, style : css/cinema.css). En plein écran du
// navigateur (F11), l'en-tête disparaît sur toutes les pages ; un raccourci (Raccourcis
// clavier) l'affiche ou le masque, et il peut apparaître quand la souris touche le haut
// de l'écran. Rien n'est gardé : chaque page, chaque passage en plein écran repart
// en-tête masqué.
import type { FeatureDef } from "../types";

export const cinema: FeatureDef = {
  id: "cinema",
  name: "Mode cinéma",
  description:
    "En plein écran (F11), l'en-tête disparaît sur toutes les pages. Raccourci pour l'afficher ou le masquer dans Raccourcis clavier (H par défaut) ; l'en-tête est de nouveau masqué à chaque page.",
  css: true,
  defaultEnabled: true,
  options: [
    {
      id: "peek",
      type: "toggle",
      label: "Afficher l'en-tête quand la souris touche le haut de l'écran",
      hint: "Il repart quand la souris le quitte.",
      default: true,
    },
  ],
};
