// Script commun, injecté dès le début du chargement sur les sites des modules et ceux
// du mode générique (le mode adaptatif a son propre script : generic.js). Le CSS est appliqué par le navigateur (voir background) ; ce script ne
// fait que le couper ou le rétablir en direct, avec des attributs sur <html> :
//   data-dme-off                      extension coupée, ou site exclu
//   data-dme-off-<module>             module coupé
//   data-dme-off-<module>-<fonction>  fonctionnalité coupée
// Il active ou rétablit aussi, en direct, les styles d'origine du site, et démarre ou
// arrête les scripts des fonctionnalités (modules/scripts.ts).
import { FEATURE_SCRIPTS } from "../modules/scripts";
import { createLogger, setLogLevel } from "../shared/log";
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

/** Démarre les scripts des fonctionnalités actives du module, arrête les autres. */
function applyFeatureScripts(moduleId: string | null, active: (featureId: string) => boolean): void {
  for (const [mId, scripts] of Object.entries(FEATURE_SCRIPTS))
    for (const [fId, script] of Object.entries(scripts)) {
      if (mId === moduleId && active(fId)) script.start();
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
    applyFeatureScripts(null, () => false);
    return;
  }
  const { module, domain } = state;
  const ms = settings.modules[module.id]!;
  setFlag(`data-dme-off-${module.id}`, !ms.enabled);
  for (const f of module.features) setFlag(`data-dme-off-${module.id}-${f.id}`, !ms.features[f.id]?.enabled);
  void applySiteStyles(settings.enabled && ms.enabled && module.replaceSiteStyles);
  applyFeatureScripts(module.id, (f) => settings.enabled && ms.enabled && !!ms.features[f]?.enabled);
  log.debug(`module ${module.name} (${domain}) :`, ms.enabled ? "actif" : "coupé");
}

// Injecté à la fois par l'enregistrement et, après une autorisation, par executeScript
if (!window.__dmeLoaded) {
  window.__dmeLoaded = true;
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
