// VF / VOSTFR : lien vers l'autre version de l'anime ou de l'épisode, affiché seulement
// si elle existe (script : scripts/versions.ts). Adresses du site :
//   VOSTFR  /anime/<nom>/      /anime/<nom>/<nom>-10-vostfr/
//   VF      /anime/<nom>-vf/   /anime/<nom>-vf/<nom>-10-vf/
// Un épisode inexistant renvoie la fiche de l'anime (code 200) : on reconnaît l'épisode
// à son titre (« … - 10 VF - 10 - Voiranime »). Une fiche inexistante renvoie 404.
import type { FeatureDef } from "../types";

export type Lang = "vf" | "vostfr";

export interface OtherVersion {
  /** Langue de l'autre version */
  lang: Lang;
  /** Chemin de l'autre version (fiche ou épisode) */
  path: string;
  /** Épisode : numéro tel qu'écrit dans l'adresse (sans zéros en tête) ; fiche : null */
  episode: string | null;
}

export const LANG_LABEL: Record<Lang, string> = { vf: "VF", vostfr: "VOSTFR" };

/** Autre version de la page (chemin d'adresse), ou null si ce n'est ni une fiche ni un épisode. */
export function otherVersion(pathname: string): OtherVersion | null {
  const m = /^\/anime\/([^/]+)\/(?:([^/]+)\/)?$/.exec(pathname);
  if (!m) return null;
  const [, anime, chapter] = m as unknown as [string, string, string | undefined];
  const isVf = anime.endsWith("-vf");
  const lang: Lang = isVf ? "vostfr" : "vf";
  const otherAnime = isVf ? anime.slice(0, -3) : `${anime}-vf`;
  if (!otherAnime) return null;
  if (!chapter) return { lang, path: `/anime/${otherAnime}/`, episode: null };
  const ep = /^(.+-(\d+(?:-\d+)?))-(vf|vostfr)$/.exec(chapter);
  if (!ep || (ep[3] === "vf") !== isVf) return null;
  return { lang, path: `/anime/${otherAnime}/${ep[1]}-${lang}/`, episode: ep[2]!.replace(/^0+(?=\d)/, "") };
}

/** Le titre de la page est-il celui de cet épisode dans cette langue ? (« … - 10 VF - … ») */
export function titleHasEpisode(title: string, episode: string, lang: Lang): boolean {
  const num = episode.replace(/-/g, "[.-]");
  return new RegExp(`(?:^|[^\\d])0*${num}\\s+${LANG_LABEL[lang]}\\b`, "i").test(title);
}

export const versions: FeatureDef = {
  id: "versions",
  name: "VF / VOSTFR",
  description:
    "Bouton vers l'autre version de l'anime ou de l'épisode, seulement si elle existe (une petite requête, mise en cache).",
  css: true,
  defaultEnabled: true,
};
