// Raccourcis clavier VoirAnime (script : scripts/keys.ts).
//
// Le site a déjà les siens, sur la page épisode (madara-core, script.js) : ← et → cliquent
// Prev et Next, quels que soient les modificateurs, sauf dans un champ de saisie. Ils sont
// montrés en lecture seule dans les options et ne sont pas modifiables ; une case les coupe.
import type { FeatureDef } from "../types";

export const keys: FeatureDef = {
  id: "keys",
  name: "Raccourcis clavier",
  tab: "Raccourcis",
  description:
    "Raccourcis de l'extension (VF / VOSTFR, recherche, en-tête du mode cinéma) ; flèches du site désactivables. Sans effet quand le lecteur vidéo a le focus.",
  css: false,
  defaultEnabled: true,
  siteKeys: {
    title: "Raccourcis de VoirAnime (page épisode)",
    keys: [
      { combo: "ArrowLeft", label: "Épisode précédent", anyModifier: true },
      { combo: "ArrowRight", label: "Épisode suivant", anyModifier: true },
    ],
    toggle: "siteArrows",
  },
  options: [
    {
      id: "siteArrows",
      type: "toggle",
      label: "Flèches du site actives",
      hint: "Décoché : ← et → ne changent plus d'épisode.",
      default: true,
    },
    {
      id: "versions",
      type: "key",
      section: "Raccourcis de l'extension",
      label: "VF / VOSTFR",
      hint: "Ouvre l'autre version (fiche ou épisode), si le bouton VF / VOSTFR est affiché.",
      default: "l",
    },
    {
      id: "search",
      type: "key",
      label: "Aller dans la recherche",
      hint: "Ouvre la recherche si elle est derrière la loupe.",
      default: "/",
    },
    {
      id: "cinema",
      type: "key",
      label: "Afficher / masquer l'en-tête",
      hint: "En plein écran (F11), avec le mode cinéma. L'en-tête est de nouveau masqué à la page suivante.",
      default: "h",
    },
  ],
};
