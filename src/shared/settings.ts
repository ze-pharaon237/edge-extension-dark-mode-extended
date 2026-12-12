// Réglages, synchronisés entre navigateurs (chrome.storage.sync, clé "settings").
// Les valeurs manquantes (nouveau module, nouvelle fonctionnalité) prennent leur défaut.
import { MODULES, findModuleForHost } from "../modules";
import type { FeatureDef, ModuleDef, OptionDef, OptionValue, OptionValues } from "../modules/types";
import type { LogLevel } from "./log";

export interface FeatureSettings {
  enabled: boolean;
  /** Réglages de la fonctionnalité (voir FeatureDef.options), toujours complets et valides. */
  values: OptionValues;
}

export interface ModuleSettings {
  enabled: boolean;
  domains: string[];
  features: Record<string, FeatureSettings>;
}

export interface Settings {
  enabled: boolean;
  logLevel: LogLevel;
  /** Domaines (sous-domaines compris). Inclusion : mode générique ; exclusion : rien du tout. */
  filters: { include: string[]; exclude: string[] };
  /**
   * Mode sombre générique (adaptatif, moteur de Dark Reader). applyByDefault : sur tous
   * les sites sans module ; sinon, seulement sur les sites inclus.
   */
  generic: { applyByDefault: boolean };
  modules: Record<string, ModuleSettings>;
}

export const SETTINGS_KEY = "settings";

/** Valeur enregistrée si elle convient au réglage, sinon sa valeur par défaut. */
function optionValue(o: OptionDef, saved: unknown): OptionValue {
  switch (o.type) {
    case "color":
      return typeof saved === "string" && /^#[0-9a-f]{6}$/i.test(saved) ? saved.toLowerCase() : o.default;
    case "toggle":
      return typeof saved === "boolean" ? saved : o.default;
    case "choice":
      return o.choices.some((c) => c.value === saved) ? (saved as string) : o.default;
    case "list":
      return Array.isArray(saved) ? cleanList(saved) : [...o.default];
  }
}

export const LIST_MAX_ITEMS = 20;
export const LIST_MAX_LENGTH = 40;

/** Noms d'une liste : texte non vide, sans doublon (casse ignorée), longueur et nombre bornés. */
export function cleanList(items: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const name = item.trim().slice(0, LIST_MAX_LENGTH);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= LIST_MAX_ITEMS) break;
  }
  return out;
}

function featureSettings(f: FeatureDef, saved: Partial<FeatureSettings> | undefined): FeatureSettings {
  const values = (saved?.values && typeof saved.values === "object" ? saved.values : {}) as Record<string, unknown>;
  return {
    enabled: typeof saved?.enabled === "boolean" ? saved.enabled : f.defaultEnabled,
    values: Object.fromEntries((f.options ?? []).map((o) => [o.id, optionValue(o, values[o.id])])),
  };
}

function defaultModule(m: ModuleDef): ModuleSettings {
  return {
    enabled: true,
    domains: [...m.defaultDomains],
    features: Object.fromEntries(m.features.map((f) => [f.id, featureSettings(f, undefined)])),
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
      features: Object.fromEntries(m.features.map((f) => [f.id, featureSettings(f, saved.features?.[f.id])])),
    };
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string") : []);
  return {
    enabled: r.enabled ?? true,
    logLevel: r.logLevel ?? "info",
    filters: { include: list(r.filters?.include), exclude: list(r.filters?.exclude) },
    generic: { applyByDefault: r.generic?.applyByDefault ?? false },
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
