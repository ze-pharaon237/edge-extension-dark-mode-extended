// Réglages, synchronisés entre navigateurs (chrome.storage.sync, clé "settings").
// Les valeurs manquantes (nouveau module, nouvelle fonctionnalité) prennent leur défaut.
import { MODULES, findModuleForHost } from "../modules";
import type { ModuleDef } from "../modules/types";
import type { LogLevel } from "./log";

export interface FeatureSettings {
  enabled: boolean;
}

export interface ModuleSettings {
  enabled: boolean;
  domains: string[];
  features: Record<string, FeatureSettings>;
}

/**
 * Mode sombre générique : adaptatif (couleurs réécrites bloc par bloc, moteur de Dark
 * Reader) ou inversion de toute la page.
 */
export type GenericMethod = "adaptive" | "invert";

export interface Settings {
  enabled: boolean;
  logLevel: LogLevel;
  /** Domaines (sous-domaines compris). Inclusion : mode générique ; exclusion : rien du tout. */
  filters: { include: string[]; exclude: string[] };
  /** applyByDefault : mode générique sur tous les sites sans module (sinon, inclus seulement). */
  generic: { method: GenericMethod; applyByDefault: boolean };
  modules: Record<string, ModuleSettings>;
}

export const SETTINGS_KEY = "settings";

function defaultModule(m: ModuleDef): ModuleSettings {
  return {
    enabled: true,
    domains: [...m.defaultDomains],
    features: Object.fromEntries(m.features.map((f) => [f.id, { enabled: f.defaultEnabled }])),
  };
}

export function withDefaults(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Settings>;
  const modules: Record<string, ModuleSettings> = {};
  for (const m of MODULES) {
    const def = defaultModule(m);
    const saved = (r.modules?.[m.id] ?? {}) as Partial<ModuleSettings>;
    modules[m.id] = {
      enabled: saved.enabled ?? def.enabled,
      domains: Array.isArray(saved.domains) ? saved.domains : def.domains,
      features: Object.fromEntries(
        m.features.map((f) => [f.id, { enabled: saved.features?.[f.id]?.enabled ?? f.defaultEnabled }]),
      ),
    };
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string") : []);
  return {
    enabled: r.enabled ?? true,
    logLevel: r.logLevel ?? "info",
    filters: { include: list(r.filters?.include), exclude: list(r.filters?.exclude) },
    generic: {
      method: r.generic?.method === "invert" ? "invert" : "adaptive",
      applyByDefault: r.generic?.applyByDefault ?? false,
    },
    modules,
  };
}

export async function loadSettings(): Promise<Settings> {
  const data = await chrome.storage.sync.get(SETTINGS_KEY);
  return withDefaults(data[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
}

/** Lit, modifie puis enregistre les réglages. */
export async function updateSettings(change: (s: Settings) => void): Promise<Settings> {
  const s = await loadSettings();
  change(s);
  await saveSettings(s);
  return s;
}

/** Appelle `cb` à chaque changement des réglages, avec l'ancienne et la nouvelle valeur. */
export function onSettingsChanged(cb: (next: Settings, prev: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const c = changes[SETTINGS_KEY];
    if (area === "sync" && c) cb(withDefaults(c.newValue), withDefaults(c.oldValue));
  });
}

export function moduleForHost(settings: Settings, hostname: string) {
  return findModuleForHost(hostname, (id) => settings.modules[id]?.domains ?? []);
}
