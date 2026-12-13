// Personnages et doubleurs sur la fiche (script : scripts/cast.ts), de deux sources,
// choisie par défaut dans les options et changeable sur la fiche :
//   - MyAnimeList : d'abord les 10 personnages de la page de l'anime, déjà lue pour Infos
//     anime (doubleurs japonais seulement). La page « characters » (tous les personnages,
//     toutes les langues, plus lourde) n'est lue qu'à la demande : autre langue, « Voir
//     plus », ou langue par défaut autre que le japonais ;
//   - AniList : 25 personnages par requête, doubleurs de toutes les langues.
// Langue des doubleurs : par défaut dans les options, changeable sur la fiche parmi celles
// de l'anime ; sans doubleur dans cette langue, le japonais.
// L'anime est celui retrouvé par Infos anime (même recherche AniList, même cache).
// Ici, la partie sans DOM ni réseau, partagée par le script en page et le service worker.
import { DAY } from "../../shared/cache";
import type { FeatureDef } from "../types";
import { MAL_ORIGINS, anilistService } from "./animeinfo";
import { textOf } from "./html";

export type Role = "main" | "supporting" | "background";

export interface Person {
  name: string;
  /** Image en grand, ou null (pas d'image) */
  image: string | null;
  url: string | null;
}

/** Doubleur ; lang : langue de doublage, nom anglais des sources (« Japanese »…) */
export interface Voice extends Person {
  lang: string;
}

export interface CastMember extends Person {
  role: Role;
  /** Un doubleur par langue */
  vas: Voice[];
}

/** Personnages d'un anime pour une source. */
export interface CastData {
  cast: CastMember[];
  /** Langues de doublage de l'anime (connues à ce stade) */
  langs: string[];
  /** AniList : pages lues ; MyAnimeList : 1 = page de l'anime, 2 = page « characters » */
  page: number;
  /** Reste-t-il à lire ? (AniList : page suivante ; MAL : page « characters ») */
  more: boolean;
  /** Langues gardées pour les doubleurs (cache allégé), null : toutes */
  kept: string[] | null;
}

export const JAPANESE = "Japanese";

const isPerson = (p: unknown): p is Person =>
  !!p && typeof p === "object" && typeof (p as Person).name === "string" && "image" in p && "url" in p;

const isStrings = (a: unknown): a is string[] => Array.isArray(a) && a.every((x) => typeof x === "string");

export const isCastData = (d: unknown): d is CastData =>
  !!d &&
  typeof d === "object" &&
  Array.isArray((d as CastData).cast) &&
  isStrings((d as CastData).langs) &&
  typeof (d as CastData).page === "number" &&
  typeof (d as CastData).more === "boolean" &&
  ((d as CastData).kept === null || isStrings((d as CastData).kept)) &&
  (d as CastData).cast.every(
    (c) => isPerson(c) && Array.isArray(c.vas) && c.vas.every((v) => isPerson(v) && typeof (v as Voice).lang === "string"),
  );

/** Doubleur dans la langue voulue, sinon japonais, sinon aucun. */
export function voiceFor(c: CastMember, lang: string): Voice | null {
  return c.vas.find((v) => v.lang === lang) ?? c.vas.find((v) => v.lang === JAPANESE) ?? null;
}

/** Version allégée pour le cache : doubleurs des seules langues `keep`. */
export function pruneCast(data: CastData, keep: string[]): CastData {
  const kept = [...new Set(data.kept ? keep.filter((l) => data.kept!.includes(l)) : keep)];
  return { ...data, kept, cast: data.cast.map((c) => ({ ...c, vas: c.vas.filter((v) => kept.includes(v.lang)) })) };
}

/** Les doubleurs de `lang` manquent-ils (cache allégé) alors que l'anime en a ? */
export const lacksLang = (data: CastData, lang: string): boolean =>
  !!data.kept && !data.kept.includes(lang) && data.langs.includes(lang);

/** Langues : japonais d'abord, puis par nom français. */
export function sortLangs(langs: Iterable<string>): string[] {
  return [...new Set(langs)].sort((a, b) => (a === JAPANESE ? -1 : b === JAPANESE ? 1 : langLabel(a).localeCompare(langLabel(b), "fr")));
}

const LANG_LABEL: Record<string, string> = {
  Japanese: "Japonais",
  French: "Français",
  English: "Anglais",
  Spanish: "Espagnol",
  Portuguese: "Portugais",
  German: "Allemand",
  Italian: "Italien",
  Korean: "Coréen",
  Mandarin: "Mandarin",
  Chinese: "Chinois",
  Cantonese: "Cantonais",
  Hungarian: "Hongrois",
  Hebrew: "Hébreu",
  Arabic: "Arabe",
  Filipino: "Filipino",
  Tagalog: "Tagalog",
  Catalan: "Catalan",
  Finnish: "Finnois",
  Turkish: "Turc",
  Dutch: "Néerlandais",
  Swedish: "Suédois",
  Norwegian: "Norvégien",
  Danish: "Danois",
  Polish: "Polonais",
  Russian: "Russe",
  Thai: "Thaï",
  Indonesian: "Indonésien",
  Vietnamese: "Vietnamien",
  Greek: "Grec",
  Czech: "Tchèque",
};

export const langLabel = (lang: string): string => LANG_LABEL[lang] ?? lang;

/** « Portuguese (BR) » (MAL) -> « Portuguese » (comme AniList). */
export const normalizeLang = (raw: string): string => textOf(raw).replace(/\s*\(.*\)$/, "");

/** MAL écrit « Nom, Prénom » : remis dans l'ordre « Prénom Nom ». */
export function personName(raw: string): string {
  const name = textOf(raw);
  const parts = name.split(", ");
  return parts.length === 2 && parts[0] && parts[1] ? `${parts[1]} ${parts[0]}` : name;
}

/** Image MAL en grand (sans la réduction /r/42x62/ ni la signature) ; null pour l'image « ? ». */
export function malImage(src: string | undefined): string | null {
  const m = src && /^https:\/\/cdn\.myanimelist\.net\/(?:r\/\d+x\d+\/)?(images\/(?:characters|voiceactors)\/\d+\/\d+\.(?:jpe?g|png|webp))/i.exec(src);
  return m ? `https://cdn.myanimelist.net/${m[1]}` : null;
}

const MAL_ROLES: Record<string, Role> = { Main: "main", Supporting: "supporting", Background: "background" };

/** Doubleurs d'une ligne (un par langue) : une ligne de tableau par doubleur. */
function malVoices(vaPart: string, langOf: (tr: string) => string | undefined): Voice[] {
  const byLang = new Map<string, Voice>();
  for (const tr of vaPart.split("<tr").slice(1)) {
    const who = /<a href="(https:\/\/myanimelist\.net\/people\/[^"]+)">([^<]+)<\/a>/.exec(tr);
    const raw = langOf(tr);
    if (!who || !raw) continue;
    const lang = normalizeLang(raw);
    if (lang && !byLang.has(lang)) byLang.set(lang, { name: personName(who[2]!), image: malImage(/data-src="([^"]+)"/.exec(tr)?.[1]), url: who[1]!, lang });
  }
  return [...byLang.values()];
}

/** Partie personnage et partie doubleurs d'une ligne. */
function splitRow(row: string): [string, string] {
  const at = row.indexOf('<td align="right"');
  return at < 0 ? [row, ""] : [row.slice(0, at), row.slice(at)];
}

/** Lignes d'une section (de `startMark` au titre suivant), une par personnage. */
function rows(html: string, startMark: string, endMark: string): string[] {
  const start = html.indexOf(startMark);
  if (start < 0) return [];
  const end = html.indexOf(endMark, start + startMark.length);
  return html.slice(start, end < 0 ? undefined : end).split(/width="27" class="ac borderClass/).slice(1);
}

/** Nombre de personnages donnés par la page de l'anime sur MAL. */
export const MAL_CAST_MAX = 10;

/** Personnages de la page MAL de l'anime (10 au plus, doubleurs japonais). */
export function parseMalCast(html: string): CastMember[] {
  return rows(html, '<h2 id="characters">', "<h2")
    .map((row): CastMember | null => {
      const [charPart, vaPart] = splitRow(row);
      const link = /<h3 class="h3_characters_voice_actors"><a href="(https:\/\/myanimelist\.net\/character\/[^"]+)">([\s\S]*?)<\/a>/.exec(charPart);
      if (!link) return null;
      return {
        name: personName(link[2]!),
        image: malImage(/data-src="([^"]+)"/.exec(charPart)?.[1]),
        url: link[1]!,
        role: MAL_ROLES[/<small>\s*(\w+)\s*<\/small>/.exec(charPart)?.[1] ?? ""] ?? "supporting",
        vas: malVoices(vaPart, (tr) => /<small>\s*([^<]+?)\s*<\/small>/.exec(tr)?.[1]),
      };
    })
    .filter((c): c is CastMember => !!c)
    .slice(0, MAL_CAST_MAX);
}

export const malCharactersUrl = (id: number) => `https://myanimelist.net/anime/${id}/_/characters`;

/** Tous les personnages de la page MAL « characters » de l'anime `id` (toutes langues), ou null. */
export function parseMalCharacters(html: string, id: number): CastMember[] | null {
  const canonical = /<link rel="canonical" href="https:\/\/myanimelist\.net\/anime\/(\d+)\/[^"]*\/characters"/.exec(html);
  if (!canonical || Number(canonical[1]) !== id) return null;
  return rows(html, 'class="h2_overwrite">Characters', 'class="h2_overwrite">Staff')
    .map((row): CastMember | null => {
      const [charPart, vaPart] = splitRow(row);
      const link = /<a href="(https:\/\/myanimelist\.net\/character\/[^"]+)"><h3 class="h3_character_name">([\s\S]*?)<\/h3>/.exec(charPart);
      if (!link) return null;
      return {
        name: personName(link[2]!),
        image: malImage(/data-src="([^"]+)"/.exec(charPart)?.[1]),
        url: link[1]!,
        role: MAL_ROLES[/<div class="spaceit_pad">\s*(Main|Supporting|Background)(?:&nbsp;|\s)/.exec(charPart)?.[1] ?? ""] ?? "supporting",
        vas: malVoices(vaPart, (tr) => /js-anime-character-language"[^>]*>\s*([^<]+?)\s*</.exec(tr)?.[1]),
      };
    })
    .filter((c): c is CastMember => !!c);
}

/** Langues présentes dans une liste de personnages. */
export const castLangs = (cast: CastMember[]): string[] => sortLangs(cast.flatMap((c) => c.vas.map((v) => v.lang)));

// --- AniList ---

const PERSON_FIELDS = "name { full } image { large } siteUrl";
/** 25 personnages par page (maximum d'AniList), doubleurs de toutes les langues. */
export const ANILIST_CAST = `query ($id: Int, $page: Int) { Media(id: $id, type: ANIME) {
  characters(page: $page, perPage: 25, sort: [ROLE, RELEVANCE, ID]) { pageInfo { hasNextPage }
  edges { role node { ${PERSON_FIELDS} } voiceActors(sort: [RELEVANCE, ID]) { ${PERSON_FIELDS} languageV2 } } } } }`;

type AniPerson = { name?: { full?: string | null } | null; image?: { large?: string | null } | null; siteUrl?: string | null; languageV2?: string | null };

/** Image AniList, sans l'image par défaut. */
const aniImage = (url: string | null | undefined) =>
  url && /^https:\/\/[^/]*anilist\.co\//.test(url) && !/\/default\.(?:jpg|png)$/.test(url) ? url : null;

function aniPerson(p: AniPerson | null | undefined): Person | null {
  const name = p?.name?.full?.trim();
  return name ? { name, image: aniImage(p?.image?.large), url: p?.siteUrl && /^https:\/\/anilist\.co\//.test(p.siteUrl) ? p.siteUrl : null } : null;
}

/** Une page de personnages AniList. */
export function parseAniCast(data: unknown): { cast: CastMember[]; more: boolean } {
  type Edge = { role?: string; node?: AniPerson; voiceActors?: AniPerson[] | null };
  const chars = (data as { Media?: { characters?: { pageInfo?: { hasNextPage?: boolean }; edges?: Edge[] } } } | null)?.Media?.characters;
  const cast: CastMember[] = [];
  for (const e of chars?.edges ?? []) {
    const who = aniPerson(e?.node);
    if (!who) continue;
    const byLang = new Map<string, Voice>();
    for (const va of e.voiceActors ?? []) {
      const p = aniPerson(va);
      const lang = va?.languageV2?.trim();
      if (p && lang && !byLang.has(lang)) byLang.set(lang, { ...p, lang });
    }
    const role: Role = e.role === "MAIN" ? "main" : e.role === "BACKGROUND" ? "background" : "supporting";
    cast.push({ ...who, role, vas: [...byLang.values()] });
  }
  return { cast, more: !!chars?.pageInfo?.hasNextPage };
}

// --- Fonctionnalité ---

/** Durées du cache des personnages et des génériques (valeur du réglage -> ms). */
export const LONG_TTL: Record<string, number> = { "1d": DAY, "3d": 3 * DAY, "7d": 7 * DAY, "30d": 30 * DAY };

export const LONG_TTL_CHOICES = [
  { value: "1d", label: "1 jour" },
  { value: "3d", label: "3 jours" },
  { value: "7d", label: "7 jours" },
  { value: "30d", label: "30 jours" },
];

export const LOAD_CHOICES = (what: string) => [
  { value: "auto", label: "Automatique sur chaque fiche" },
  { value: "button", label: `Bouton « Charger ${what} » sur la fiche` },
];

/** Langues proposées comme défaut dans les options. */
const DEFAULT_LANGS = ["Japanese", "French", "English", "Spanish", "Portuguese", "German", "Italian", "Korean"];

export const characters: FeatureDef = {
  id: "characters",
  name: "Personnages et doubleurs",
  tab: "Personnages",
  description:
    "Fiche anime, après la liste des épisodes : personnages en cartes qui se retournent (survol ou clic) pour montrer le doubleur. Source et langue changeables sur la fiche, sans toucher aux réglages.",
  css: true,
  defaultEnabled: true,
  access: {
    origins: MAL_ORIGINS,
    site: "myanimelist.net",
    why: "Lire les personnages sur MyAnimeList (source par défaut, ou choisie sur la fiche).",
  },
  services: [anilistService("Trouver l'anime d'après son titre ; lire les personnages quand la source est AniList.")],
  options: [
    {
      id: "source",
      section: "Source et chargement",
      type: "choice",
      label: "Source par défaut",
      hint: "Changeable sur la fiche. L'anime est celui retrouvé par Infos anime : proposé sans certitude, il s'affiche une fois confirmé. Sans identifiant MyAnimeList : AniList.",
      default: "mal",
      choices: [
        { value: "mal", label: "MyAnimeList (10 personnages de la page de l'anime, déjà lue pour Infos anime)" },
        { value: "anilist", label: "AniList (25 personnages par requête)" },
      ],
    },
    { id: "load", type: "choice", label: "Chargement", hint: "Une fiche déjà chargée s'affiche depuis le cache, sans requête.", default: "auto", choices: LOAD_CHOICES("les personnages") },
    {
      id: "lang",
      type: "choice",
      label: "Langue des doubleurs par défaut",
      hint: "Changeable sur la fiche, parmi les langues de l'anime. Sans doubleur dans cette langue : le japonais. Avec MyAnimeList, une autre langue que le japonais lit la page des personnages (plus lourde).",
      default: JAPANESE,
      choices: DEFAULT_LANGS.map((l) => ({ value: l, label: langLabel(l) })),
    },
    {
      id: "roles",
      section: "Affichage",
      type: "choice",
      label: "Personnages",
      default: "all",
      choices: [
        { value: "all", label: "Tous" },
        { value: "main", label: "Principaux seulement" },
      ],
    },
    {
      id: "count",
      type: "choice",
      label: "Cartes affichées d'abord",
      hint: "« Voir plus » affiche les suivants (avec MyAnimeList, lit alors la page des personnages).",
      default: "10",
      choices: ["6", "8", "10", "12", "16", "20", "24"].map((n) => ({ value: n, label: n })),
    },
    { id: "ttl", section: "Cache", type: "choice", label: "Durée du cache des personnages", default: "7d", choices: LONG_TTL_CHOICES },
  ],
};
