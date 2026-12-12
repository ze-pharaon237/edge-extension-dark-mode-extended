// Script commun, injecté dès le début du chargement sur les sites des modules et ceux
// du mode générique (le mode adaptatif a son propre script : generic.js). Le CSS est appliqué par le navigateur (voir background) ; ce script ne
// fait que le couper ou le rétablir en direct, avec des attributs sur <html> :
//   data-dme-off                      extension coupée, ou site exclu
//   data-dme-off-<module>             module coupé
//   data-dme-off-<module>-<fonction>  fonctionnalité coupée
// Il active ou rétablit aussi, en direct, les styles d'origine du site, démarre ou
// arrête les scripts des fonctionnalités (modules/scripts.ts) et pose leurs variables CSS
// (FeatureDef.cssVars) en style en ligne sur <html>, ainsi que leurs attributs
// (FeatureDef.htmlAttrs).
import { FEATURE_SCRIPTS } from "../modules/scripts";
import { createLogger, setLogLevel } from "../shared/log";
import { relayLogs } from "../shared/logStore";
import type { OptionValues } from "../modules/types";
import { MSG_SYNC } from "../shared/messages";
import { loadSettings, onSettingsChanged, type Settings } from "../shared/settings";
import { siteState } from "../shared/sites";
import { isReplacing, startReplacing, stopReplacing } from "../shared/siteStyles";

declare global {
  interface Window {
    __dmeLoaded?: boolean;
  }
}

const log = createLogger("page");
const root = document.documentElement;

function setFlag(name: string, on: boolean): void {
  if (on) root.setAttribute(name, "");
  else root.removeAttribute(name);
}

async function applySiteStyles(replace: boolean): Promise<void> {
  if (replace) {
    if (!isReplacing()) log.info("styles du site coupés");
    startReplacing();
  } else if (isReplacing()) {
    // Attendre que le blocage réseau soit levé avant de relancer les feuilles bloquées
    await chrome.runtime.sendMessage({ type: MSG_SYNC }).catch(() => {});
    stopReplacing();
    log.info("styles du site rétablis");
  }
}

let appliedVars: string[] = [];

/** Pose les variables CSS voulues sur <html> et retire celles qui ne le sont plus. */
function applyCssVars(vars: Record<string, string>): void {
  for (const name of appliedVars) if (!(name in vars)) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  appliedVars = Object.keys(vars);
}

let appliedAttrs: string[] = [];

/** Pose les attributs voulus sur <html> et retire ceux qui ne le sont plus. */
function applyHtmlAttrs(attrs: Record<string, string>): void {
  for (const name of appliedAttrs) if (!(name in attrs)) root.removeAttribute(name);
  for (const [name, value] of Object.entries(attrs)) root.setAttribute(name, value);
  appliedAttrs = Object.keys(attrs);
}

/** Démarre (ou met à jour) les scripts des fonctionnalités actives du module, arrête les autres. */
function applyFeatureScripts(moduleId: string | null, valuesIfActive: (featureId: string) => OptionValues | null): void {
  for (const [mId, scripts] of Object.entries(FEATURE_SCRIPTS))
    for (const [fId, script] of Object.entries(scripts)) {
      const values = mId === moduleId ? valuesIfActive(fId) : null;
      if (values) script.start(values);
      else script.stop();
    }
}

function apply(settings: Settings): void {
  setLogLevel(settings.logLevel);
  const state = siteState(settings, location.hostname);
  setFlag("data-dme-off", !settings.enabled || state.kind === "excluded");
  if (state.kind !== "module") {
    log.debug(`${location.hostname} :`, state.kind);
    void applySiteStyles(false);
    applyFeatureScripts(null, () => null);
    applyCssVars({});
    applyHtmlAttrs({});
    return;
  }
  const { module, domain } = state;
  const ms = settings.modules[module.id]!;
  setFlag(`data-dme-off-${module.id}`, !ms.enabled);
  for (const f of module.features) setFlag(`data-dme-off-${module.id}-${f.id}`, !ms.features[f.id]?.enabled);
  void applySiteStyles(settings.enabled && ms.enabled && module.replaceSiteStyles);
  const active = (f: string) => settings.enabled && ms.enabled && !!ms.features[f]?.enabled;
  applyFeatureScripts(module.id, (f) => (active(f) ? ms.features[f]!.values : null));
  const vars: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  for (const f of module.features) {
    if (!active(f.id)) continue;
    const values = ms.features[f.id]!.values;
    if (f.cssVars) Object.assign(vars, f.cssVars(values));
    if (f.htmlAttrs) Object.assign(attrs, f.htmlAttrs(values));
  }
  applyCssVars(vars);
  applyHtmlAttrs(attrs);
  log.debug(`module ${module.name} (${domain}) :`, ms.enabled ? "actif" : "coupé");
}

// Injecté à la fois par l'enregistrement et, après une autorisation, par executeScript
if (!window.__dmeLoaded) {
  window.__dmeLoaded = true;
  relayLogs(location.hostname);
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
