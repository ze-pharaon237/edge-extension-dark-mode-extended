// Génériques d'ouverture et de fin (script : scripts/themes.ts), lus sur la page
// MyAnimeList de l'anime, déjà lue pour Infos anime et Personnages.
// Ici, la partie sans DOM ni réseau, partagée par le script en page et le service worker.
import type { FeatureDef } from "../types";
import { MAL_ORIGINS, anilistService } from "./animeinfo";
import { LOAD_CHOICES, LONG_TTL_CHOICES } from "./cast";
import { decodeHtml, textOf } from "./html";

export interface SongLink {
  site: string;
  url: string;
}

export interface Song {
  /** Numéro (1, 2…), absent quand il n'y en a qu'un */
  index: number | null;
  title: string;
  artist: string | null;
  /** « ép. 1-14 » */
  episodes: string | null;
  links: SongLink[];
}

export interface Themes {
  op: Song[];
  ed: Song[];
}

const isSong = (s: unknown): s is Song =>
  !!s && typeof s === "object" && typeof (s as Song).title === "string" && Array.isArray((s as Song).links);

export const isThemes = (t: unknown): t is Themes =>
  !!t &&
  typeof t === "object" &&
  Array.isArray((t as Themes).op) &&
  Array.isArray((t as Themes).ed) &&
  [...(t as Themes).op, ...(t as Themes).ed].every(isSong);

/** Liens d'écoute gardés : nom affiché et début d'adresse accepté. */
const LINK_SITES: { id: string; site: string; prefix: RegExp }[] = [
  { id: "spotify", site: "Spotify", prefix: /^https:\/\/open\.spotify\.com\// },
  { id: "apple", site: "Apple Music", prefix: /^https:\/\/music\.apple\.com\// },
  { id: "youtube", site: "YouTube", prefix: /^https:\/\/(?:(?:www|music)\.youtube\.com|youtu\.be)\// },
];

/** « (eps 1-8,10) » -> « ép. 1-8, 10 ». */
function episodesLabel(raw: string): string | null {
  const t = textOf(raw).replace(/^\(|\)$/g, "").trim();
  if (!t) return null;
  return t.replace(/^eps?\s+/i, "ép. ").replace(/,\s*/g, ", ");
}

function parseSong(cell: string): Song | null {
  const span = (cls: string) => new RegExp(`<span class="${cls}">([\\s\\S]*?)</span>`).exec(cell)?.[1] ?? null;
  const links: SongLink[] = [];
  for (const l of LINK_SITES) {
    const url = decodeHtml(new RegExp(`id="${l.id}_url_\\d+" value="([^"]*)"`).exec(cell)?.[1] ?? "");
    if (l.prefix.test(url)) links.push({ site: l.site, url });
  }
  const index = span("theme-song-index");
  const artist = span("theme-song-artist");
  const episodes = span("theme-song-episode");
  // Le titre : ce qui reste, sans les autres champs (il est parfois dans un lien, parfois non)
  const rest = cell
    .replace(/<input[^>]*>/g, "")
    .replace(/<span class="theme-song-(?:index|artist|episode)">[\s\S]*?<\/span>/g, "");
  const title = textOf(rest).replace(/^"([\s\S]*)"$/, "$1").trim();
  if (!title) return null;
  return {
    index: index ? Number(/\d+/.exec(index)?.[0]) || null : null,
    title,
    artist: artist ? textOf(artist).replace(/^by\s+/i, "") || null : null,
    episodes: episodes ? episodesLabel(episodes) : null,
    links,
  };
}

/** Génériques d'une section (« opnening », sic, ou « ending ») de la page de l'anime. */
function parseSection(html: string, cls: string): Song[] {
  const start = html.indexOf(`js-theme-songs ${cls}`);
  if (start < 0) return [];
  const end = html.indexOf("<h2", start);
  // Les scripts de la section (lecteur d'extraits) sont retirés avant la lecture
  const section = html.slice(start, end < 0 ? undefined : end).replace(/<script[\s\S]*?<\/script>/g, "");
  return section
    .split('<td width="84%">')
    .slice(1)
    .map((chunk) => {
      const end = chunk.indexOf("</td>");
      return parseSong(end < 0 ? chunk : chunk.slice(0, end));
    })
    .filter((s): s is Song => !!s);
}

export function parseMalThemes(html: string): Themes {
  return { op: parseSection(html, "opnening"), ed: parseSection(html, "ending") };
}

export const themes: FeatureDef = {
  id: "themes",
  name: "Génériques (MyAnimeList)",
  tab: "Génériques",
  description:
    "Fiche anime, après les personnages : génériques d'ouverture et de fin (titre, artiste, épisodes), lus sur la page MyAnimeList déjà lue pour Infos anime.",
  css: true,
  defaultEnabled: false,
  access: {
    origins: MAL_ORIGINS,
    site: "myanimelist.net",
    why: "Lire les génériques sur la page MyAnimeList de l'anime.",
  },
  services: [anilistService("Trouver l'anime d'après son titre (et son identifiant MyAnimeList).")],
  options: [
    {
      id: "load",
      type: "choice",
      label: "Chargement",
      hint: "L'anime est celui retrouvé par Infos anime. Une fiche déjà chargée s'affiche depuis le cache, sans requête.",
      default: "auto",
      choices: LOAD_CHOICES("les génériques"),
    },
    { id: "links", type: "toggle", label: "Liens d'écoute (Spotify, Apple Music, YouTube) quand MyAnimeList les donne", default: true },
    { id: "ttl", type: "choice", label: "Durée du cache des génériques", default: "7d", choices: LONG_TTL_CHOICES },
  ],
};
