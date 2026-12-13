// Infos anime sur la fiche (script : scripts/animeinfo.ts), de deux sources :
//   - AniList (API GraphQL publique, sans clé) : retrouve l'anime, donne ses infos (note,
//     rang de la saison, popularité, diffusion, prochain épisode, liens…) et son
//     identifiant MyAnimeList ;
//   - MyAnimeList : la page de l'anime est lue par le service worker (accès à
//     myanimelist.net à autoriser) : note, votants, rang, popularité, diffusion.
// Affichage : une ligne par source ; chaque ligne a ses données, cochées et ordonnées
// dans les options (réglage « order »).
// Ici, la partie sans DOM ni réseau, partagée par le script en page et le service worker.
//
// Correspondance (résultats d'une recherche AniList) :
//   - sûre : un titre du résultat (romaji, anglais, natif, synonymes) est exactement un
//     titre de la fiche (Native, Romaji, English, French), à la casse et à la ponctuation
//     près, et l'année de début colle (±1). Plusieurs résultats possibles : on départage
//     par le type, puis l'année exacte, puis la date exacte ;
//   - proche : sinon, le résultat le plus ressemblant, s'il ressemble assez et que son
//     année colle. La page propose son nom et demande avant de charger ;
//   - aucune : rien n'est affiché.
import { DAY, HOUR } from "../../shared/cache";
import type { FeatureDef, FeatureService, OptionCondition } from "../types";

// --- Dates et saisons ---

export interface DateParts {
  year: number;
  month: number | null;
  day: number | null;
}

const SEASONS: Record<string, string> = { WINTER: "Hiver", SPRING: "Printemps", SUMMER: "Été", FALL: "Automne" };
const SEASON_EN: Record<string, string> = { winter: "WINTER", spring: "SPRING", summer: "SUMMER", fall: "FALL" };

/** « FALL » + 2026 (AniList) ou « Fall 2026 » (MAL) -> « Automne 2026 ». */
export function seasonLabel(season: string | null | undefined, year?: number | null): string | null {
  if (!season) return null;
  const m = /^(\w+)\s+(\d{4})$/.exec(season.trim());
  const key = m ? SEASON_EN[m[1]!.toLowerCase()] : season.toUpperCase();
  const name = key ? SEASONS[key] : undefined;
  const y = m ? Number(m[2]) : year;
  return name ? (y ? `${name} ${y}` : name) : null;
}

/** 10 oct. 2026 ; oct. 2026 ; 2026. */
export function formatDay(d: DateParts): string {
  if (!d.month) return String(d.year);
  const date = new Date(Date.UTC(d.year, d.month - 1, d.day ?? 1));
  return new Intl.DateTimeFormat("fr-FR", { day: d.day ? "numeric" : undefined, month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

/** Période de diffusion : « depuis le … » (en cours), « … – … », une date (film). */
export function airedLabel(start: DateParts | null, end: DateParts | null, ongoing: boolean): string | null {
  if (!start) return null;
  if (!end) return ongoing ? `depuis le ${formatDay(start)}` : formatDay(start);
  const a = formatDay(start);
  const b = formatDay(end);
  return a === b ? a : `${a} – ${b}`;
}

/** « Oct 10, 2026 to ? », « Aug 25, 2017 » (Aired sur MAL). */
export function parseMalAired(text: string | null): { start: DateParts | null; end: DateParts | null } {
  if (!text) return { start: null, end: null };
  const [from, to] = text.split(/\s+to\s+/);
  return { start: parseStartDate(from ?? ""), end: to ? parseStartDate(to) : null };
}

const dateParts = (d: { year?: number | null; month?: number | null; day?: number | null } | null | undefined): DateParts | null =>
  d?.year ? { year: d.year, month: d.month ?? null, day: d.day ?? null } : null;

// --- AniList ---

/** Champs demandés à AniList pour chaque anime (recherche et lecture par identifiant). */
const MEDIA_FIELDS = `id idMal siteUrl title { romaji english native } synonyms format status episodes
  startDate { year month day } endDate { year month day } season seasonYear averageScore popularity
  rankings { rank type allTime year season } studios(isMain: true) { nodes { name } }
  nextAiringEpisode { airingAt episode } externalLinks { site url type icon color language }`;

export const ANILIST_SEARCH = `query ($q: String) { Page(perPage: 10) { media(search: $q, type: ANIME) { ${MEDIA_FIELDS} } } }`;
export const ANILIST_BY_ID = `query ($id: Int) { Media(id: $id, type: ANIME) { ${MEDIA_FIELDS} } }`;

type DateField = { year?: number | null; month?: number | null; day?: number | null } | null;

/** Anime renvoyé par AniList : champs utilisés seulement. */
export interface AniMedia {
  id: number;
  idMal?: number | null;
  siteUrl: string;
  title?: { romaji?: string | null; english?: string | null; native?: string | null } | null;
  synonyms?: string[] | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  startDate?: DateField;
  endDate?: DateField;
  season?: string | null;
  seasonYear?: number | null;
  averageScore?: number | null;
  popularity?: number | null;
  rankings?: { rank: number; type: string; allTime?: boolean | null; year?: number | null; season?: string | null }[] | null;
  studios?: { nodes?: { name: string }[] | null } | null;
  nextAiringEpisode?: { airingAt: number; episode: number } | null;
  externalLinks?: { site: string; url: string; type?: string | null; icon?: string | null; color?: string | null; language?: string | null }[] | null;
}

export const isAniMedia = (m: unknown): m is AniMedia =>
  !!m && typeof m === "object" && typeof (m as AniMedia).id === "number" && typeof (m as AniMedia).siteUrl === "string";

export interface AniLink {
  site: string;
  url: string;
  icon: string | null;
  color: string | null;
}

/** Infos AniList gardées en cache et affichées. */
export interface AniInfo {
  id: number;
  idMal: number | null;
  url: string;
  title: string;
  format: string | null;
  year: number | null;
  start: DateParts | null;
  end: DateParts | null;
  /** Saison de diffusion (« FALL ») et son année */
  season: string | null;
  seasonYear: number | null;
  /** Note moyenne sur 100 */
  score: number | null;
  /** Rang (note) de la saison ; pour un film, de l'année ; à défaut, toutes périodes */
  rank: { rank: number; season: string | null; year: number | null } | null;
  /** Nombre de membres qui l'ont dans leur liste */
  members: number | null;
  studios: string[];
  episodes: number | null;
  status: string | null;
  /** Prochain épisode : instant (ms) et numéro */
  next: { at: number; episode: number } | null;
  /** Plateformes, site officiel, X */
  links: AniLink[];
}

/** Infos en cache d'une version précédente (champs manquants) : à relire. */
export const isAniInfo = (i: unknown): i is AniInfo =>
  !!i && typeof i === "object" && typeof (i as AniInfo).id === "number" && Array.isArray((i as AniInfo).links);

/** Rang (note) le plus parlant : saison de l'anime, sinon année (films), sinon toutes périodes. */
function pickRank(m: AniMedia): AniInfo["rank"] {
  const rated = (m.rankings ?? []).filter((r) => r.type === "RATED");
  const r =
    rated.find((x) => x.season && x.season === m.season && x.year === m.seasonYear) ??
    rated.find((x) => !x.season && x.year && !x.allTime) ??
    rated.find((x) => x.allTime);
  return r ? { rank: r.rank, season: r.season ?? null, year: r.allTime ? null : (r.year ?? null) } : null;
}

const SOCIAL_SITES = new Set(["twitter", "x"]);

/** Liens utiles : plateformes, site officiel, X (un par site, l'anglais plutôt que le japonais). */
function pickLinks(m: AniMedia): AniLink[] {
  const bySite = new Map<string, NonNullable<AniMedia["externalLinks"]>[number]>();
  for (const l of m.externalLinks ?? []) {
    if (!l?.url || !/^https:\/\//.test(l.url)) continue;
    const site = l.site.toLowerCase();
    const keep = l.type === "STREAMING" || site === "official site" || (l.type === "SOCIAL" && SOCIAL_SITES.has(site));
    if (!keep) continue;
    const prev = bySite.get(site);
    if (!prev || (prev.language === "Japanese" && l.language !== "Japanese")) bySite.set(site, l);
  }
  return [...bySite.values()].map((l) => ({
    site: l.site === "Official Site" ? "Site officiel" : l.site === "Twitter" ? "X" : l.site,
    url: l.url,
    icon: l.icon && /^https:\/\/[^/]*anilist\.co\//.test(l.icon) ? l.icon : null,
    color: l.color && /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : null,
  }));
}

export function toAniInfo(m: AniMedia): AniInfo {
  const t = m.title ?? {};
  return {
    id: m.id,
    idMal: m.idMal ?? null,
    url: m.siteUrl,
    title: t.romaji || t.english || t.native || `#${m.id}`,
    format: m.format ?? null,
    year: m.startDate?.year ?? null,
    start: dateParts(m.startDate),
    end: dateParts(m.endDate),
    season: m.season ?? null,
    seasonYear: m.seasonYear ?? null,
    score: m.averageScore ?? null,
    rank: pickRank(m),
    members: m.popularity ?? null,
    studios: (m.studios?.nodes ?? []).map((s) => s.name).filter(Boolean),
    episodes: m.episodes ?? null,
    status: m.status ?? null,
    next: m.nextAiringEpisode ? { at: m.nextAiringEpisode.airingAt * 1000, episode: m.nextAiringEpisode.episode } : null,
    links: pickLinks(m),
  };
}

const WEEK = 7 * DAY;

/**
 * Prochain épisode à partir de maintenant. L'info en cache peut être dépassée : on avance
 * alors d'une semaine par épisode, sans dépasser le nombre d'épisodes connu.
 */
export function upcomingEpisode(info: Pick<AniInfo, "next" | "episodes">, now: number): AniInfo["next"] {
  if (!info.next) return null;
  let { at, episode } = info.next;
  if (at <= now) {
    const weeks = Math.ceil((now - at) / WEEK) || 1;
    at += weeks * WEEK;
    episode += weeks;
  }
  return info.episodes && episode > info.episodes ? null : { at, episode };
}

export const FORMAT_LABEL: Record<string, string> = {
  TV: "TV",
  TV_SHORT: "TV court",
  MOVIE: "Film",
  SPECIAL: "Spécial",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Clip",
};

/** Statuts AniList et MyAnimeList, en français. */
export const STATUS_LABEL: Record<string, string> = {
  RELEASING: "En cours de diffusion",
  FINISHED: "Terminé",
  NOT_YET_RELEASED: "Pas encore diffusé",
  CANCELLED: "Annulé",
  HIATUS: "En pause",
  "Currently Airing": "En cours de diffusion",
  "Finished Airing": "Terminé",
  "Not yet aired": "Pas encore diffusé",
};

// --- MyAnimeList (page de l'anime) ---

export const MAL_ORIGINS = ["https://myanimelist.net/*"];
/** API d'AniList : publique, appelée depuis la page sans permission. */
export const anilistService = (why: string): FeatureService => ({ site: "AniList", url: "https://graphql.anilist.co", why });
export const malUrl = (id: number) => `https://myanimelist.net/anime/${id}`;

/** Chiffres et infos MyAnimeList lus sur la page de l'anime. */
export interface MalStats {
  score: number | null;
  scoredBy: number | null;
  rank: number | null;
  popularity: number | null;
  members: number | null;
  /** « Fall 2026 » (absent pour un film) */
  season: string | null;
  /** « Oct 10, 2026 to ? » */
  aired: string | null;
  /** « Currently Airing » */
  status: string | null;
  episodes: number | null;
}

const MAL_FIELDS: (keyof MalStats)[] = ["score", "scoredBy", "rank", "popularity", "members", "season", "aired", "status", "episodes"];

export const isMalStats = (s: unknown): s is MalStats => !!s && typeof s === "object" && MAL_FIELDS.every((k) => k in s);

const num = (s: string | null | undefined) => {
  const n = s ? Number(s.replace(/^#/, "").replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Chiffres et infos de la page MAL de l'anime `id`, ou null si ce n'est pas sa page. */
export function parseMalPage(html: string, id: number): MalStats | null {
  const canonical = /<link rel="canonical" href="https:\/\/myanimelist\.net\/anime\/(\d+)/.exec(html);
  if (!canonical || Number(canonical[1]) !== id) return null;
  /** Texte d'un champ « Libellé: valeur » de la colonne d'infos (balises retirées). */
  const field = (label: string): string | null => {
    const m = new RegExp(`<span class="dark_text">${label}:</span>([\\s\\S]*?)</div>`).exec(html);
    const text = m?.[1]!.replace(/<sup>[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return text && text !== "N/A" && text !== "?" ? text : null;
  };
  const firstToken = (s: string | null) => s?.split(" ")[0] ?? null;
  return {
    score: num(/itemprop="ratingValue"[^>]*>\s*([\d.]+)/.exec(html)?.[1]),
    scoredBy: num(/itemprop="ratingCount"[^>]*>\s*([\d,]+)/.exec(html)?.[1]),
    rank: num(firstToken(field("Ranked"))),
    popularity: num(firstToken(field("Popularity"))),
    members: num(field("Members")),
    season: field("Premiered"),
    aired: field("Aired"),
    status: field("Status"),
    episodes: num(field("Episodes")),
  };
}

// --- Correspondance ---

/** Ce que la fiche du site dit de l'anime. */
export interface PageAnime {
  titles: string[];
  type: string | null;
  start: { year: number; month: number | null; day: number | null } | null;
}

export type Match = { kind: "sure"; media: AniMedia } | { kind: "close"; media: AniMedia } | { kind: "none" };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** Ressemblance minimale d'une correspondance proche (0 à 1). */
const CLOSE_MIN = 0.6;

/** « Sep 26, 2026 », « Sep 2026 », « 2026 » (Start date du site). */
export function parseStartDate(text: string): PageAnime["start"] {
  const full = /\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (full) {
    const month = MONTHS.indexOf(full[1]!.toLowerCase());
    if (month >= 0) return { year: Number(full[3]), month: month + 1, day: Number(full[2]) };
  }
  const monthYear = /\b([A-Za-z]{3})[a-z]*\.?\s+(\d{4})\b/.exec(text);
  if (monthYear) {
    const month = MONTHS.indexOf(monthYear[1]!.toLowerCase());
    if (month >= 0) return { year: Number(monthYear[2]), month: month + 1, day: null };
  }
  const year = /\b(19|20)\d{2}\b/.exec(text);
  return year ? { year: Number(year[0]), month: null, day: null } : null;
}

/** Titre comparable : forme Unicode unique, minuscules, ponctuation et espaces réduits. */
export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Type comparable : « TV Short » (site) = « TV_SHORT » (AniList) = « TV ». */
export function typeKey(type: string | null | undefined): string | null {
  const t = type?.trim().toLowerCase().replace(/_/g, " ");
  if (!t) return null;
  return t === "tv short" ? "tv" : t;
}

function mediaTitles(m: AniMedia): string[] {
  return [m.title?.romaji, m.title?.english, m.title?.native, ...(m.synonyms ?? [])]
    .filter((t): t is string => !!t)
    .map(normalizeTitle)
    .filter(Boolean);
}

/** Paires de lettres d'un titre normalisé (espaces retirés). */
function bigrams(s: string): Map<string, number> {
  const compact = s.replace(/ /g, "");
  const out = new Map<string, number>();
  for (let i = 0; i < compact.length - 1; i++) {
    const b = compact.slice(i, i + 2);
    out.set(b, (out.get(b) ?? 0) + 1);
  }
  return out;
}

/** Ressemblance de deux titres normalisés, de 0 à 1 (coefficient de Dice sur les paires). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let total = 0;
  let common = 0;
  for (const n of A.values()) total += n;
  for (const [k, n] of B) {
    total += n;
    common += Math.min(n, A.get(k) ?? 0);
  }
  return total ? (2 * common) / total : 0;
}

/** Garde les éléments qui passent le filtre, sauf s'il n'en reste aucun. */
function narrow<T>(list: T[], keep: (x: T) => boolean): T[] {
  const kept = list.filter(keep);
  return kept.length ? kept : list;
}

/** L'anime de la fiche parmi les résultats AniList (dans leur ordre de pertinence). */
export function findMatch(page: PageAnime, results: AniMedia[]): Match {
  const wanted = new Set(page.titles.map(normalizeTitle).filter(Boolean));
  const seen = new Set<number>();
  const unique = results.filter((m) => !seen.has(m.id) && seen.add(m.id));
  const pageType = typeKey(page.type);
  const year = page.start?.year ?? null;
  const startOf = (m: AniMedia) => m.startDate ?? {};
  const yearOk = (m: AniMedia) => {
    const y = startOf(m).year ?? null;
    return year === null || y === null || Math.abs(y - year) <= 1;
  };

  let exact = unique.filter((m) => yearOk(m) && mediaTitles(m).some((t) => wanted.has(t)));
  if (exact.length > 1) {
    if (pageType) exact = narrow(exact, (m) => typeKey(m.format) === pageType);
    if (year !== null) exact = narrow(exact, (m) => startOf(m).year === year);
    const { month, day } = page.start ?? {};
    if (month && day) exact = narrow(exact, (m) => startOf(m).month === month && startOf(m).day === day);
  }
  if (exact.length === 1) return { kind: "sure", media: exact[0]! };

  let best: { media: AniMedia; score: number } | null = null;
  for (const m of unique) {
    if (!yearOk(m)) continue;
    let sim = 0;
    for (const t of mediaTitles(m)) for (const w of wanted) sim = Math.max(sim, similarity(t, w));
    if (sim < CLOSE_MIN) continue;
    const score =
      sim + (year !== null && startOf(m).year === year ? 0.1 : 0) + (pageType && typeKey(m.format) === pageType ? 0.05 : 0);
    if (!best || score > best.score) best = { media: m, score };
  }
  return best ? { kind: "close", media: best.media } : { kind: "none" };
}

// --- Fonctionnalité ---

/** Durées du cache proposées (valeur du réglage -> ms ; 0 : pas de cache). */
export const TTL: Record<string, number> = {
  "0": 0,
  "1h": HOUR,
  "6h": 6 * HOUR,
  "1d": DAY,
  "3d": 3 * DAY,
  "7d": 7 * DAY,
  "30d": 30 * DAY,
  "1y": 365 * DAY,
  always: 10 * 365 * DAY,
};

const STATUS_HINT = "Diffusion au Japon, différent du statut de VoirAnime.";

/** Données de la ligne MyAnimeList, dans l'ordre par défaut (« - » : décochée). */
export const MAL_ITEMS = [
  { id: "score", label: "Note et votants" },
  { id: "rank", label: "Rang" },
  { id: "popularity", label: "Popularité et membres" },
  { id: "season", label: "Saison" },
  { id: "aired", label: "Dates de diffusion" },
  { id: "status", label: "Statut de diffusion", hint: STATUS_HINT },
  { id: "episodes", label: "Nombre d'épisodes" },
];

/** Données de la ligne AniList. */
export const ANILIST_ITEMS = [
  { id: "score", label: "Note" },
  { id: "rank", label: "Rang de la saison (de l'année pour un film)" },
  { id: "popularity", label: "Popularité (membres)" },
  { id: "status", label: "Statut de diffusion", hint: STATUS_HINT },
  { id: "episodes", label: "Nombre d'épisodes" },
  { id: "next", label: "Prochain épisode (heure locale)" },
  { id: "links", label: "Liens : plateformes, site officiel, X (logos)" },
  { id: "season", label: "Saison" },
  { id: "aired", label: "Dates de diffusion" },
  { id: "studios", label: "Studio", hint: "Déjà affiché par le site." },
];

const ANILIST_ON: OptionCondition = { option: "source", values: ["anilist", "both"] };
const MAL_ON: OptionCondition = { option: "source", values: ["both"] };

export const animeInfo: FeatureDef = {
  id: "animeinfo",
  name: "Infos anime (AniList, MyAnimeList)",
  tab: "Infos anime",
  description:
    "Fiche anime : une ligne par source (note, rang, popularité, diffusion, liens…). Sans correspondance sûre, propose l'anime le plus proche avant de charger.",
  css: true,
  defaultEnabled: true,
  access: {
    origins: MAL_ORIGINS,
    site: "myanimelist.net",
    why: "Lire les infos de la page MyAnimeList de l'anime.",
    requires: MAL_ON,
  },
  services: [anilistService("Trouver l'anime d'après son titre, puis lire ses infos.")],
  options: [
    {
      id: "source",
      section: "Sources et chargement",
      type: "choice",
      label: "Sources",
      default: "both",
      choices: [
        { value: "none", label: "Aucune (pas de requête)" },
        { value: "anilist", label: "AniList" },
        { value: "both", label: "AniList + MyAnimeList" },
      ],
    },
    {
      id: "load",
      type: "choice",
      label: "Chargement",
      hint: "Une fiche déjà chargée s'affiche depuis le cache, sans requête.",
      default: "auto",
      requires: ANILIST_ON,
      choices: [
        { value: "auto", label: "Automatique sur chaque fiche" },
        { value: "button", label: "Bouton « Charger les infos » sur la fiche" },
      ],
    },
    {
      id: "rowOrder",
      type: "choice",
      label: "Ordre des lignes",
      default: "mal",
      requires: ANILIST_ON,
      choices: [
        { value: "mal", label: "MyAnimeList, puis AniList" },
        { value: "anilist", label: "AniList, puis MyAnimeList" },
      ],
    },
    {
      id: "malItems",
      section: "Ligne MyAnimeList",
      type: "order",
      label: "Données affichées, dans l'ordre",
      items: MAL_ITEMS,
      default: ["score", "rank", "popularity", "-season", "-aired", "-status", "-episodes"],
      requires: MAL_ON,
    },
    {
      id: "malLink",
      type: "toggle",
      label: "Lien ↗ vers la page MyAnimeList, en fin de ligne",
      hint: "Sans requête vers MyAnimeList : l'adresse vient d'AniList.",
      default: true,
      requires: ANILIST_ON,
    },
    {
      id: "alItems",
      section: "Ligne AniList",
      type: "order",
      label: "Données affichées, dans l'ordre",
      items: ANILIST_ITEMS,
      default: ["score", "rank", "popularity", "status", "episodes", "next", "links", "-season", "-aired", "-studios"],
      requires: ANILIST_ON,
    },
    { id: "alLink", type: "toggle", label: "Lien ↗ vers la page AniList, en fin de ligne", default: true, requires: ANILIST_ON },
    {
      id: "ttlFound",
      section: "Durée du cache",
      type: "choice",
      label: "Anime trouvé ou proposé",
      default: "1d",
      requires: ANILIST_ON,
      choices: [
        { value: "0", label: "Pas de cache" },
        { value: "1h", label: "1 heure" },
        { value: "6h", label: "6 heures" },
        { value: "1d", label: "1 jour" },
        { value: "3d", label: "3 jours" },
        { value: "7d", label: "7 jours" },
      ],
    },
    {
      id: "ttlNone",
      type: "choice",
      label: "Anime introuvable",
      default: "3d",
      requires: ANILIST_ON,
      choices: [
        { value: "0", label: "Pas de cache" },
        { value: "1d", label: "1 jour" },
        { value: "3d", label: "3 jours" },
        { value: "7d", label: "7 jours" },
        { value: "30d", label: "30 jours" },
      ],
    },
    {
      id: "ttlChoice",
      type: "choice",
      label: "Réponse à « Est-ce … ? » (Charger / Non)",
      default: "1y",
      requires: ANILIST_ON,
      choices: [
        { value: "30d", label: "30 jours" },
        { value: "1y", label: "1 an" },
        { value: "always", label: "Toujours" },
      ],
    },
  ],
};
