// Cache local partagé par toute l'extension (chrome.storage.local), pour les résultats de
// requêtes (existence d'une version VF / VOSTFR, infos AniList et MyAnimeList…). Une clé de stockage
// par entrée (préfixe "cache:"), avec une date d'expiration ; la suite de la clé commence
// par l'identifiant du module (« voiranime:… »), pour l'afficher et le vider module par
// module. Purge automatique : à chaque écriture, de temps en temps, les entrées expirées
// partent, puis les plus anciennes si on dépasse CACHE_MAX_ENTRIES. Rien d'autre que le
// cache n'utilise ce préfixe.

const PREFIX = "cache:";
export const CACHE_MAX_ENTRIES = 1000;
/** Une purge au plus par intervalle (par page), elle lit tout le stockage local. */
const PURGE_EVERY = 10 * 60 * 1000;

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

interface Entry {
  /** Valeur */
  v: unknown;
  /** Écrite le (ms) */
  t: number;
  /** Expire le (ms) */
  e: number;
}

let lastPurge = 0;

const isEntry = (x: unknown): x is Entry =>
  !!x && typeof x === "object" && typeof (x as Entry).t === "number" && typeof (x as Entry).e === "number";

/** Valeur en cache, ou undefined si absente ou expirée. */
export async function cacheGet<T>(key: string): Promise<T | undefined> {
  const k = PREFIX + key;
  const entry = (await chrome.storage.local.get(k))[k];
  return isEntry(entry) && entry.e > Date.now() ? (entry.v as T) : undefined;
}

export async function cacheSet(key: string, value: unknown, ttl: number): Promise<void> {
  const now = Date.now();
  await chrome.storage.local.set({ [PREFIX + key]: { v: value, t: now, e: now + ttl } satisfies Entry });
  if (now - lastPurge > PURGE_EVERY) {
    lastPurge = now;
    await cachePurge();
  }
}

/** Entrées du cache ; scope : début de clé (ex. "voiranime:" pour un module). */
async function cacheEntries(scope = ""): Promise<[string, Entry | null][]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => k.startsWith(PREFIX + scope))
    .map(([k, v]) => [k, isEntry(v) ? v : null]);
}

/** Retire les entrées expirées ou illisibles, puis les plus anciennes au-delà du maximum. */
export async function cachePurge(): Promise<void> {
  const now = Date.now();
  const entries = await cacheEntries();
  const remove = entries.filter(([, e]) => !e || e.e <= now).map(([k]) => k);
  const alive = entries.filter(([, e]) => e && e.e > now) as [string, Entry][];
  if (alive.length > CACHE_MAX_ENTRIES) {
    alive.sort((a, b) => a[1].t - b[1].t);
    remove.push(...alive.slice(0, alive.length - CACHE_MAX_ENTRIES).map(([k]) => k));
  }
  if (remove.length) await chrome.storage.local.remove(remove);
}

/** Nombre d'entrées et taille approximative (octets), de tout le cache ou d'un module. */
export async function cacheStats(scope = ""): Promise<{ count: number; bytes: number }> {
  const entries = await cacheEntries(scope);
  const bytes = entries.reduce((n, [k, e]) => n + k.length + JSON.stringify(e).length, 0);
  return { count: entries.length, bytes };
}

/** Vide tout le cache, ou les entrées d'un module (scope : "voiranime:"). */
export async function cacheClear(scope = ""): Promise<void> {
  const keys = (await cacheEntries(scope)).map(([k]) => k);
  if (keys.length) await chrome.storage.local.remove(keys);
}
