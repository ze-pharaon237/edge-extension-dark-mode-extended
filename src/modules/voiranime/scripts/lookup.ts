// Anime de la fiche, partagé par Infos anime, Personnages et Génériques :
//   - AniList retrouve l'anime (recherche sur le Romaji, puis l'anglais ; un anime
//     confirmé est relu par son identifiant) ; le résultat est mis en cache par fiche ;
//   - une recherche en cours sert à toutes les fonctionnalités qui la demandent ;
//   - page MyAnimeList lue par le service worker (une lecture pour toutes) ;
//   - « Est-ce … ? » : la réponse est donnée dans Infos anime ; les autres
//     fonctionnalités sont prévenues quand un anime est confirmé.
import { DAY, cacheGet, cacheSet } from "../../../shared/cache";
import { createLogger } from "../../../shared/log";
import { MSG_MAL, MSG_MAL_CAST, type MalCastReply, type MalReply } from "../../../shared/messages";
import {
  ANILIST_BY_ID,
  ANILIST_SEARCH,
  findMatch,
  isAniInfo,
  isAniMedia,
  parseStartDate,
  toAniInfo,
  type AniInfo,
  type AniMedia,
  type PageAnime,
} from "../animeinfo";

const log = createLogger("voiranime");
const ANILIST = "https://graphql.anilist.co";
const TIMEOUT = 10_000;

export type Entry = { kind: "found" | "close"; info: AniInfo } | { kind: "none" };
/** Réponse à « Est-ce … ? » (identifiant AniList). */
export interface Choice {
  id: number;
  ok: boolean;
}

export interface PageData {
  slug: string;
  page: PageAnime;
  queries: string[];
}

/** Durées du cache de la recherche (ms ; 0 : pas de cache). */
export interface LookupTtl {
  found: number;
  none: number;
}

/** Durées par défaut, pour les fonctionnalités autres qu'Infos anime (mêmes défauts qu'elle). */
export const DEFAULT_LOOKUP_TTL: LookupTtl = { found: DAY, none: 3 * DAY };

// Clés : les catégories du cache affichées dans les options (module.ts) en dépendent
export const aniKey = (slug: string) => `voiranime:anilist:${slug}`;
export const choiceKey = (slug: string) => `voiranime:anime-choice:${slug}`;

export async function save(key: string, value: unknown, ttl: number): Promise<void> {
  if (ttl > 0) await cacheSet(key, value, ttl);
}

/** Nom de l'anime d'une fiche (sans « -vf » : VF et VOSTFR partagent le cache), ou null. */
export function animeSlug(pathname: string): string | null {
  const m = /^\/anime\/([^/]+)\/$/.exec(pathname);
  return m ? m[1]!.replace(/-vf$/, "") || null : null;
}

/** Titres, type et date de début de la fiche ; recherches : Romaji (à défaut un autre), puis anglais. */
export function readPage(slug: string): PageData {
  const fields = new Map<string, string>();
  document.querySelectorAll(".summary_content .post-content_item").forEach((item) => {
    const label = item.querySelector(".summary-heading")?.textContent?.trim().toLowerCase();
    const value = item.querySelector(".summary-content")?.textContent?.replace(/\s+/g, " ").trim();
    if (label && value) fields.set(label, value);
  });
  const titles = ["romaji", "english", "native", "french"].map((k) => fields.get(k)).filter((t): t is string => !!t);
  const start = fields.get("start date");
  const queries = [...new Set([titles[0], fields.get("english")].filter((t): t is string => !!t))];
  return { slug, page: { titles, type: fields.get("type") ?? null, start: start ? parseStartDate(start) : null }, queries };
}

/** Fiche courante, si c'est une fiche anime avec de quoi chercher. */
export function currentPage(): PageData | null {
  const slug = animeSlug(location.pathname);
  if (!slug || !document.querySelector(".summary_content .post-content")) return null;
  const data = readPage(slug);
  return data.queries.length ? data : null;
}

// --- Requêtes ---

export async function anilist(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(TIMEOUT);
  const res = await fetch(ANILIST, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    credentials: "omit",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  // Lecture par identifiant d'un anime disparu : 404 avec data.Media à null
  if (!res.ok && res.status !== 404) throw new Error(`AniList : HTTP ${res.status}`);
  return ((await res.json()) as { data?: unknown }).data;
}

async function search(q: string): Promise<AniMedia[]> {
  const data = (await anilist(ANILIST_SEARCH, { q })) as { Page?: { media?: unknown } } | null;
  const media = data?.Page?.media;
  return Array.isArray(media) ? media.filter(isAniMedia) : [];
}

/** Anime de la fiche sur AniList, mis en cache. Une erreur remonte (rien en cache). */
async function lookupAniList(data: PageData, choice: Choice | undefined, ttl: LookupTtl): Promise<Entry> {
  let entry: Entry;
  if (choice?.ok) {
    const res = (await anilist(ANILIST_BY_ID, { id: choice.id })) as { Media?: unknown } | null;
    entry = isAniMedia(res?.Media) ? { kind: "found", info: toAniInfo(res.Media) } : { kind: "none" };
  } else {
    const results: AniMedia[] = [];
    let match = findMatch(data.page, results);
    for (const q of data.queries) {
      results.push(...(await search(q)));
      match = findMatch(data.page, results);
      if (match.kind === "sure") break;
    }
    entry = match.kind === "none" ? { kind: "none" } : { kind: match.kind === "sure" ? "found" : "close", info: toAniInfo(match.media) };
  }
  await save(aniKey(data.slug), entry, entry.kind === "none" ? ttl.none : ttl.found);
  log.debug(`AniList ${data.slug} :`, entry.kind, entry.kind === "none" ? "" : entry.info.url);
  return entry;
}

export const isEntry = (e: unknown): e is Entry =>
  !!e &&
  typeof e === "object" &&
  ((e as Entry).kind === "none" ||
    (((e as Entry).kind === "found" || (e as Entry).kind === "close") && isAniInfo((e as { info?: unknown }).info)));

/** Recherches en cours, par fiche : une seule requête pour toutes les fonctionnalités. */
const inFlight = new Map<string, Promise<Entry>>();

/** Entrée en cache et réponse à « Est-ce … ? », sans requête. */
export async function cachedEntry(slug: string): Promise<{ entry: Entry | null; choice: Choice | undefined }> {
  const [cached, choice] = await Promise.all([cacheGet<unknown>(aniKey(slug)), cacheGet<Choice>(choiceKey(slug))]);
  return { entry: isEntry(cached) ? cached : null, choice };
}

/**
 * Anime de la fiche : cache, sinon recherche AniList (partagée si déjà en cours). La
 * requête n'est pas annulée par une fonctionnalité qui s'arrête : une autre peut l'attendre.
 */
export async function animeEntry(data: PageData, ttl: LookupTtl): Promise<{ entry: Entry; choice: Choice | undefined }> {
  const { entry, choice } = await cachedEntry(data.slug);
  if (entry) return { entry, choice };
  let pending = inFlight.get(data.slug);
  if (!pending) {
    pending = lookupAniList(data, choice, ttl).finally(() => inFlight.delete(data.slug));
    inFlight.set(data.slug, pending);
  }
  return { entry: await pending, choice };
}

/** Anime sûr ou confirmé (pas une simple proposition), ou null. */
export function confirmedInfo(entry: Entry | null, choice: Choice | undefined): AniInfo | null {
  if (!entry || entry.kind === "none") return null;
  if (entry.kind === "found") return entry.info;
  return choice?.ok && choice.id === entry.info.id ? entry.info : null;
}

/** Page MyAnimeList d'un anime, lue par le service worker ; null si le worker ne répond pas. */
export async function malPage(id: number): Promise<MalReply | null> {
  return ((await chrome.runtime.sendMessage({ type: MSG_MAL, id }).catch(() => null)) as MalReply | null) ?? null;
}

/** Page « characters » MyAnimeList d'un anime (tous les personnages, toutes les langues). */
export async function malCharacters(id: number): Promise<MalCastReply | null> {
  return ((await chrome.runtime.sendMessage({ type: MSG_MAL_CAST, id }).catch(() => null)) as MalCastReply | null) ?? null;
}

// --- Anime confirmé dans Infos anime ---

const confirmedListeners = new Set<() => void>();

/** Appelé quand un anime proposé est confirmé ; renvoie de quoi se désabonner. */
export function onAnimeConfirmed(fn: () => void): () => void {
  confirmedListeners.add(fn);
  return () => confirmedListeners.delete(fn);
}

export function notifyAnimeConfirmed(): void {
  for (const fn of confirmedListeners) fn();
}
