// Script commun, injecté dès le début du chargement sur les domaines des modules.
// Le CSS des fonctionnalités est appliqué par le navigateur (voir background) ; ce
// script ne fait que le couper ou le rétablir en direct, avec des attributs sur <html> :
//   data-dme-off                      extension coupée
//   data-dme-off-<module>             module coupé
//   data-dme-off-<module>-<fonction>  fonctionnalité coupée
// Il active ou rétablit aussi, en direct, les styles d'origine du site.
import { createLogger, setLogLevel } from "../shared/log";
import { MSG_SYNC } from "../shared/messages";
import { loadSettings, moduleForHost, onSettingsChanged, type Settings } from "../shared/settings";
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

function apply(settings: Settings): void {
  setLogLevel(settings.logLevel);
  setFlag("data-dme-off", !settings.enabled);
  const found = moduleForHost(settings, location.hostname);
  if (!found) {
    log.debug("aucun module pour", location.hostname);
    void applySiteStyles(false);
    return;
  }
  const { module, domain } = found;
  const ms = settings.modules[module.id]!;
  setFlag(`data-dme-off-${module.id}`, !ms.enabled);
  for (const f of module.features) setFlag(`data-dme-off-${module.id}-${f.id}`, !ms.features[f.id]?.enabled);
  void applySiteStyles(settings.enabled && ms.enabled && module.replaceSiteStyles);
  log.debug(`module ${module.name} (${domain}) :`, ms.enabled ? "actif" : "coupé");
}

// Injecté à la fois par l'enregistrement et, après une autorisation, par executeScript
if (!window.__dmeLoaded) {
  window.__dmeLoaded = true;
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
