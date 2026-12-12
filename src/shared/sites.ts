// Ce que l'extension fait sur un site, d'après les réglages. Priorité :
//   1. exclusion : rien du tout, même si un module ou l'inclusion s'y appliquerait ;
//   2. module : le site a un module dédié ;
//   3. inclusion : mode sombre générique ;
//   4. sinon : mode générique si « appliquer par défaut » est coché, rien sinon.
import { featureCssFile } from "../modules";
import type { ModuleDef } from "../modules/types";
import { hostMatches } from "./domains";
import { moduleForHost, type Settings } from "./settings";

export type SiteState =
  | { kind: "excluded"; domain: string }
  | { kind: "module"; module: ModuleDef; domain: string }
  /** domain : entrée de la liste d'inclusion, ou null si appliqué par défaut */
  | { kind: "generic"; domain: string | null }
  | { kind: "none" };

export const GENERIC_INVERT_CSS = "generic/invert.css";
/** Fond sombre posé dès le début du chargement, le temps que le mode adaptatif s'applique. */
export const GENERIC_FALLBACK_CSS = "generic/fallback.css";
export const GENERIC_ADAPTIVE_JS = "generic.js";

/** Premier domaine de la liste qui couvre ce nom d'hôte. */
export function matchingDomain(hostname: string, list: string[]): string | undefined {
  return list.find((d) => hostMatches(hostname, d));
}

export function siteState(settings: Settings, hostname: string): SiteState {
  const excluded = matchingDomain(hostname, settings.filters.exclude);
  if (excluded) return { kind: "excluded", domain: excluded };
  const found = moduleForHost(settings, hostname);
  if (found) return { kind: "module", ...found };
  const included = matchingDomain(hostname, settings.filters.include);
  if (included) return { kind: "generic", domain: included };
  if (settings.generic.applyByDefault) return { kind: "generic", domain: null };
  return { kind: "none" };
}

/** Mode générique actif sur ce site (extension active) ? */
function genericHere(settings: Settings, hostname: string): boolean {
  return settings.enabled && siteState(settings, hostname).kind === "generic";
}

/** Fichiers CSS qui doivent être actifs sur ce site (hors fond de secours). */
export function cssFilesFor(settings: Settings, hostname: string): string[] {
  if (!settings.enabled) return [];
  const state = siteState(settings, hostname);
  if (state.kind === "generic") return settings.generic.method === "invert" ? [GENERIC_INVERT_CSS] : [];
  if (state.kind !== "module") return [];
  const ms = settings.modules[state.module.id];
  if (!ms?.enabled) return [];
  return state.module.features
    .filter((f) => f.css && ms.features[f.id]?.enabled)
    .map((f) => featureCssFile(state.module.id, f.id));
}

/** Scripts propres au site (en plus du script commun). */
export function jsFilesFor(settings: Settings, hostname: string): string[] {
  return genericHere(settings, hostname) && settings.generic.method === "adaptive" ? [GENERIC_ADAPTIVE_JS] : [];
}

/** Mode adaptatif voulu sur ce site ? */
export function wantsAdaptive(settings: Settings, hostname: string): boolean {
  return jsFilesFor(settings, hostname).length > 0;
}
