// Barre de navigation d'épisode (la barre sous le lecteur, construite par le thème) :
// position, disposition et taille, traduites en attributs sur <html> lus par
// css/navbar.css. Places fixes : un Prev ou Next absent (premier, dernier épisode) garde
// sa place vide, pour que rien ne se décale d'un épisode à l'autre.
import type { FeatureDef, OptionValues } from "../types";

export const NAVBAR_ATTR = {
  position: "data-dme-va-navbar-position",
  layout: "data-dme-va-navbar-layout",
  size: "data-dme-va-navbar-size",
} as const;

export const navbar: FeatureDef = {
  id: "navbar",
  name: "Barre de navigation d'épisode",
  description: "Position, disposition et taille de la barre Prev / lecteur / épisode / Next (avec le thème sombre).",
  css: true,
  defaultEnabled: true,
  options: [
    {
      id: "position",
      type: "choice",
      label: "Position",
      default: "below",
      choices: [
        { value: "below", label: "Sous la vidéo" },
        { value: "above", label: "Au-dessus de la vidéo" },
      ],
    },
    {
      id: "layout",
      type: "choice",
      label: "Disposition",
      default: "center",
      choices: [
        { value: "center", label: "Tout au centre" },
        { value: "left", label: "Tout à gauche" },
        { value: "right", label: "Tout à droite" },
        { value: "ends", label: "Prev et Next aux extrémités, le reste au centre" },
        { value: "site", label: "Comme le site : lecteur, épisode, VF à gauche ; Prev, Next à droite" },
      ],
    },
    {
      id: "size",
      type: "choice",
      label: "Taille des boutons",
      default: "normal",
      choices: [
        { value: "xsmall", label: "Très petite" },
        { value: "small", label: "Petite" },
        { value: "normal", label: "Normale" },
        { value: "large", label: "Grande" },
      ],
    },
  ],
  htmlAttrs(v: OptionValues) {
    // Toujours posés : le CSS des places fixes s'applique dans toutes les dispositions
    return {
      [NAVBAR_ATTR.position]: String(v.position),
      [NAVBAR_ATTR.layout]: String(v.layout),
      [NAVBAR_ATTR.size]: String(v.size),
    };
  },
};
