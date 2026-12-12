// En-tête VoirAnime : variantes de l'en-tête du thème. Les réglages deviennent des
// attributs sur <html>, lus par css/header.css ; le script (scripts/headerFeature.ts)
// gère la loupe et l'en-tête caché au défilement. Sans le thème sombre, rien ne change.
import type { FeatureDef, OptionValues } from "../types";

export const HEADER_ATTR = {
  search: "data-dme-va-header-search",
  lang: "data-dme-va-header-lang",
  genres: "data-dme-va-header-genres",
  scroll: "data-dme-va-header-scroll",
  narrow: "data-dme-va-header-narrow",
} as const;

export const header: FeatureDef = {
  id: "header",
  name: "En-tête",
  description: "Recherche, barre des genres, comportement au défilement (avec le thème sombre).",
  css: true,
  defaultEnabled: true,
  options: [
    {
      id: "search",
      type: "choice",
      label: "Recherche",
      default: "bar",
      choices: [
        { value: "bar", label: "Dans la barre" },
        { value: "loupe", label: "Derrière une loupe" },
      ],
    },
    {
      id: "searchLang",
      type: "choice",
      label: "Langue de la recherche",
      default: "selector",
      choices: [
        { value: "selector", label: "Sélecteur VF | VOSTFR" },
        { value: "vf", label: "VF seule" },
        { value: "vostfr", label: "VOSTFR seule" },
      ],
    },
    { id: "genres", type: "toggle", label: "Barre des genres", default: true },
    {
      id: "scroll",
      type: "choice",
      label: "Au défilement",
      default: "fixed",
      choices: [
        { value: "fixed", label: "Toujours visible" },
        { value: "hide", label: "Caché en descendant, réaffiché en remontant" },
      ],
    },
    {
      id: "narrow",
      type: "choice",
      label: "Largeur du contenu limitée",
      hint: "Quand Personnalisation → Largeur maximale est à 1800 ou 1400 px. Dans tous les cas, le menu rétrécit s'il manque de place.",
      default: "shrink",
      choices: [
        { value: "shrink", label: "Menu qui rétrécit" },
        { value: "full", label: "En-tête en pleine largeur" },
        { value: "adapt", label: "Contenu qui s'adapte : logo plus petit, recherche derrière la loupe" },
      ],
    },
  ],
  htmlAttrs(v: OptionValues) {
    const attrs: Record<string, string> = {};
    if (v.search === "loupe") attrs[HEADER_ATTR.search] = "loupe";
    if (v.searchLang === "vf" || v.searchLang === "vostfr") attrs[HEADER_ATTR.lang] = v.searchLang;
    if (v.genres === false) attrs[HEADER_ATTR.genres] = "hidden";
    if (v.scroll === "hide") attrs[HEADER_ATTR.scroll] = "hide";
    if (v.narrow === "full" || v.narrow === "adapt") attrs[HEADER_ATTR.narrow] = v.narrow;
    return attrs;
  },
};
