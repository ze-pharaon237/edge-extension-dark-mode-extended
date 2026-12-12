// Réglages, synchronisés entre navigateurs (chrome.storage.sync, clé "settings").
// Les valeurs manquantes (nouveau module, nouvelle fonctionnalité) prennent leur défaut.
import { MODULES, findModuleForHost } from "../modules";
import type { FeatureDef, ModuleDef, OptionDef, OptionValue, OptionValues } from "../modules/types";
import { normalizeDomain } from "./domains";
import { isKeyCombo } from "./keys";
import { LOG_LEVELS, type LogLevel } from "./log";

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
    case "order":
      return cleanOrder(o.items, saved, o.default);
    case "key":
      return isKeyCombo(saved) ? saved : o.default;
  }
}

/** Élément d'un réglage « order » : identifiant et coché ou non. */
export interface OrderEntry {
  id: string;
  on: boolean;
}

/** Valeur d'un réglage « order » lue : éléments dans l'ordre (valeur supposée valide). */
export function readOrder(value: unknown): OrderEntry[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string").map((v) => ({ id: v.replace(/^-/, ""), on: !v.startsWith("-") }))
    : [];
}

export const writeOrder = (entries: OrderEntry[]): string[] => entries.map((e) => (e.on ? e.id : `-${e.id}`));

/**
 * Valeur valide d'un réglage « order » : éléments connus, une fois chacun ; les éléments
 * absents (ajoutés depuis) prennent leur état par défaut, à leur place par défaut.
 */
export function cleanOrder(items: { id: string }[], saved: unknown, def: string[]): string[] {
  const known = new Set(items.map((i) => i.id));
  const seen = new Set<string>();
  const out: OrderEntry[] = [];
  for (const e of readOrder(saved)) {
    if (!known.has(e.id) || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  const defaults = readOrder(def);
  defaults.forEach((d, i) => {
    if (seen.has(d.id) || !known.has(d.id)) return;
    // Après l'élément qui le précède par défaut, s'il est là ; sinon en tête
    const before = defaults.slice(0, i).reverse().find((p) => seen.has(p.id));
    const at = before ? out.findIndex((e) => e.id === before.id) + 1 : 0;
    out.splice(at, 0, d);
    seen.add(d.id);
  });
  return writeOrder(out);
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
    enabled: f.required || (typeof saved?.enabled === "boolean" ? saved.enabled : f.defaultEnabled),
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

/** Domaines valides, normalisés, sans doublon. */
function domainList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = v.map((d) => (typeof d === "string" ? normalizeDomain(d) : null)).filter((d): d is string => !!d);
  return [...new Set(out)];
}

const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

/** Réglages complets et valides, à partir de n'importe quelle valeur (stockage, fichier importé). */
export function withDefaults(raw: unknown): Settings {
  const r = obj(raw) as Partial<Settings>;
  const modules: Record<string, ModuleSettings> = {};
  for (const m of MODULES) {
    const def = defaultModule(m);
    const saved = obj(obj(r.modules)[m.id]) as Partial<ModuleSettings>;
    const features = obj(saved.features) as Record<string, Partial<FeatureSettings>>;
    modules[m.id] = {
      enabled: bool(saved.enabled, def.enabled),
      domains: Array.isArray(saved.domains) ? domainList(saved.domains) : def.domains,
      features: Object.fromEntries(m.features.map((f) => [f.id, featureSettings(f, obj(features[f.id]))])),
    };
  }
  const filters = obj(r.filters);
  return {
    enabled: bool(r.enabled, true),
    logLevel: LOG_LEVELS.includes(r.logLevel!) ? r.logLevel! : "info",
    filters: { include: domainList(filters.include), exclude: domainList(filters.exclude) },
    generic: { applyByDefault: bool(obj(r.generic).applyByDefault, false) },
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
