// Clés du cache VoirAnime (voir shared/cache.ts), en un seul endroit : les scripts de page
// s'en servent, la popup aussi pour vider le cache de la page courante. Les catégories
// affichées dans les options (module.ts) dépendent de leurs préfixes.
import { cacheGet, cacheKeys } from "../../shared/cache";

export const aniKey = (slug: string) => `voiranime:anilist:${slug}`;
export const choiceKey = (slug: string) => `voiranime:anime-choice:${slug}`;
export const malKey = (idMal: number) => `voiranime:mal:${idMal}`;
export const castKey = (src: "mal" | "anilist", id: number) => `voiranime:cast:${src}:${id}`;
export const themesKey = (idMal: number) => `voiranime:themes:${idMal}`;
export const versionKey = (path: string) => `voiranime:version:${path}`;

/**
 * Entrées en cache de l'anime d'une page (fiche ou épisode, VF et VOSTFR) : recherche
 * AniList, chiffres MAL, personnages, génériques, versions VF / VOSTFR. Les réponses à
 * « Est-ce … ? » restent : ce sont des choix, pas des données à relire.
 */
export async function pageCacheKeys(url: URL): Promise<string[]> {
  const m = /^\/anime\/([^/]+)\//.exec(url.pathname);
  const slug = m?.[1]!.replace(/-vf$/, "");
  if (!slug) return [];
  const wanted = new Set([aniKey(slug)]);
  const entry = await cacheGet<{ kind?: string; info?: { id?: unknown; idMal?: unknown } }>(aniKey(slug));
  const { id, idMal } = entry?.info ?? {};
  if (typeof id === "number") wanted.add(castKey("anilist", id));
  if (typeof idMal === "number") for (const k of [malKey(idMal), castKey("mal", idMal), themesKey(idMal)]) wanted.add(k);
  const present = await cacheKeys("voiranime:");
  const versions = [versionKey(`/anime/${slug}/`), versionKey(`/anime/${slug}-vf/`)];
  return present.filter((k) => wanted.has(k) || versions.some((v) => k.startsWith(v)));
}
