// Sauvegarde de la configuration dans un fichier JSON, pour la réimporter (autre
// navigateur, réinstallation) :
//   - réglages (domaines et filtres compris) ;
//   - choix mémorisés hors réglages (ModuleDef.memory : langue de la recherche…) ;
//   - entrées du cache qui sont des choix (CacheUse.keep : réponses à « Est-ce … ? ») ;
//   - au choix, tout le cache (infos d'anime, personnages…).
// À l'import, tout est vérifié : réglages validés comme au chargement, choix mémorisés
// limités aux clés connues, entrées de cache bien formées, non expirées, d'un module connu.
import { MODULES } from "../modules";
import { cacheDump, cacheRestore, cacheValid } from "./cache";
import { matchPatternsAll } from "./domains";
import { ALL_SITES } from "./access";
import { saveSettings, withDefaults, type Settings } from "./settings";

export const BACKUP_FORMAT = "ngblays-dark-mode-extended";
const BACKUP_VERSION = 1;
/** Taille maximale d'un fichier importé. */
export const BACKUP_MAX_BYTES = 5 * 1024 * 1024;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** Version de l'extension qui a exporté */
  extension: string;
  /** Date d'export (ISO) */
  exported: string;
  settings: Settings;
  memory: Record<string, unknown>;
  cache: Record<string, unknown>;
}

const MEMORY_KEYS = MODULES.flatMap((m) => (m.memory ?? []).map((u) => u.key));
const CACHE_SCOPES = MODULES.map((m) => `${m.id}:`);
const KEPT_SCOPES = MODULES.flatMap((m) => (m.caches ?? []).filter((c) => c.keep).map((c) => `${m.id}:${c.prefix}`));

/** Configuration courante, prête à écrire dans un fichier. */
export async function makeBackup(settings: Settings, withCache: boolean): Promise<Backup> {
  const memory = await chrome.storage.local.get(MEMORY_KEYS);
  const cache = withCache
    ? await cacheDump()
    : Object.assign({}, ...(await Promise.all(KEPT_SCOPES.map((s) => cacheDump(s)))));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    extension: __VERSION__,
    exported: new Date().toISOString(),
    settings,
    memory,
    cache: cacheValid(cache, CACHE_SCOPES),
  };
}

export const backupFileName = (b: Backup) => `dark-mode-extended-${b.exported.slice(0, 10)}.json`;

/** Choix mémorisé gardé : clé connue, valeur simple et courte. */
const memoryValue = (v: unknown) =>
  (typeof v === "string" && v.length <= 200) || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

export type ReadResult = { ok: true; backup: Backup } | { ok: false; error: string };

/** Contenu d'un fichier de sauvegarde, vérifié. */
export function readBackup(text: string): ReadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "Ce fichier n'est pas du JSON." };
  }
  const b = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Backup, unknown>>;
  if (b.format !== BACKUP_FORMAT) return { ok: false, error: "Ce fichier n'est pas une sauvegarde de Dark Mode Extended." };
  if (typeof b.version !== "number" || b.version > BACKUP_VERSION)
    return { ok: false, error: "Sauvegarde faite par une version plus récente de l'extension : mets-la à jour d'abord." };
  if (!b.settings || typeof b.settings !== "object") return { ok: false, error: "La sauvegarde ne contient pas de réglages." };
  const memory = b.memory && typeof b.memory === "object" ? (b.memory as Record<string, unknown>) : {};
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: b.version,
      extension: typeof b.extension === "string" ? b.extension.slice(0, 20) : "?",
      exported: typeof b.exported === "string" && !Number.isNaN(Date.parse(b.exported)) ? b.exported : "",
      settings: withDefaults(b.settings),
      memory: Object.fromEntries(MEMORY_KEYS.filter((k) => memoryValue(memory[k])).map((k) => [k, memory[k]])),
      cache: cacheValid(b.cache, CACHE_SCOPES),
    },
  };
}

/** Remplace les réglages et choix mémorisés par ceux de la sauvegarde ; ajoute son cache. */
export async function applyBackup(b: Backup): Promise<void> {
  await saveSettings(b.settings);
  if (Object.keys(b.memory).length) await chrome.storage.local.set(b.memory);
  await cacheRestore(b.cache);
}

/** Réglages par défaut (choix mémorisés et cache gardés). */
export async function resetSettings(): Promise<void> {
  await saveSettings(withDefaults({}));
}

/** Accès aux sites dont ces réglages ont besoin et qui ne sont pas encore accordés. */
export async function missingOrigins(s: Settings): Promise<string[]> {
  const domains = [...new Set([...MODULES.flatMap((m) => s.modules[m.id]?.domains ?? []), ...s.filters.include])];
  const wanted = s.generic.applyByDefault ? [...ALL_SITES, ...matchPatternsAll(domains)] : matchPatternsAll(domains);
  const ok = await Promise.all(wanted.map((o) => chrome.permissions.contains({ origins: [o] })));
  return wanted.filter((_, i) => !ok[i]);
}
