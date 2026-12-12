// Personnalisation du thème VoirAnime : réécrit les variables du thème
// (css/theme/00-tokens.css) en style en ligne sur <html>. Pas de CSS ni de script propre.
// Largeur limitée : signalée aussi par un attribut, lu par l'en-tête (css/header.css).
import type { FeatureDef, OptionValues } from "../types";

export const DEFAULT_ACCENT = "#7289da";

/** Fonds en noir pur (écrans AMOLED), légèrement neutres plutôt que bleutés. */
const AMOLED: Record<string, string> = {
  "--va-bg": "#000",
  "--va-shade": "#000",
  "--va-surface": "#0b0b0d",
  "--va-surface-2": "#141417",
  "--va-hover": "#1d1e23",
  "--va-border": "#2a2c34",
};

/** Largeur minimale d'une affiche dans les grilles, en unités fluides (--va-u). */
const POSTER_SIZES: Record<string, number> = { small: 170, normal: 220, large: 280 };

const MAX_WIDTHS: Record<string, string> = { full: "none", "1400": "1400px", "1800": "1800px" };

/** Attribut posé sur <html> quand la largeur du contenu est limitée (valeur : la largeur). */
export const MAXWIDTH_ATTR = "data-dme-va-maxwidth";

/** Luminance relative (WCAG) d'une couleur #rrggbb. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Texte lisible sur l'accent : blanc tant que le contraste reste correct (3:1), sombre sinon. */
export function textOnAccent(accent: string): string {
  return 1.05 / (luminance(accent) + 0.05) >= 3 ? "#fff" : "#111";
}

export const custom: FeatureDef = {
  id: "custom",
  name: "Personnalisation",
  description: "Couleur d'accent, noir pur, taille des affiches, largeur du contenu.",
  css: false,
  defaultEnabled: true,
  options: [
    { id: "accent", type: "color", label: "Couleur d'accent", default: DEFAULT_ACCENT },
    {
      id: "amoled",
      type: "toggle",
      label: "Noir pur (AMOLED)",
      hint: "Fonds en noir pur au lieu du gris très sombre.",
      default: false,
    },
    {
      id: "posterSize",
      type: "choice",
      label: "Taille des affiches",
      default: "normal",
      choices: [
        { value: "small", label: "Petite" },
        { value: "normal", label: "Normale" },
        { value: "large", label: "Grande" },
      ],
    },
    {
      id: "maxWidth",
      type: "choice",
      label: "Largeur maximale du contenu",
      default: "full",
      choices: [
        { value: "full", label: "Pleine largeur" },
        { value: "1800", label: "1800 px" },
        { value: "1400", label: "1400 px" },
      ],
    },
  ],
  cssVars(v: OptionValues) {
    const vars: Record<string, string> = {};
    const accent = String(v.accent);
    if (accent.toLowerCase() !== DEFAULT_ACCENT) {
      vars["--va-accent"] = accent;
      vars["--va-on-accent"] = textOnAccent(accent);
    }
    if (v.amoled === true) Object.assign(vars, AMOLED);
    const size = POSTER_SIZES[String(v.posterSize)];
    if (size && v.posterSize !== "normal") vars["--va-card-min"] = `calc(${size} * var(--va-u))`;
    const width = MAX_WIDTHS[String(v.maxWidth)];
    if (width && v.maxWidth !== "full") vars["--va-container"] = width;
    return vars;
  },
  htmlAttrs(v: OptionValues): Record<string, string> {
    return MAX_WIDTHS[String(v.maxWidth)] && v.maxWidth !== "full" ? { [MAXWIDTH_ATTR]: String(v.maxWidth) } : {};
  },
};
