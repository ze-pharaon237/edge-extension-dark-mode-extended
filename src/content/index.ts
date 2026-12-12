// Script commun, injecté dès le début du chargement sur les domaines des modules.
// Le CSS des fonctionnalités est appliqué par le navigateur (voir background) ; ce
// script ne fait que le couper ou le rétablir en direct, avec des attributs sur <html> :
//   data-dme-off                      extension coupée
//   data-dme-off-<module>             module coupé
//   data-dme-off-<module>-<fonction>  fonctionnalité coupée
// Il gère aussi, en direct, le remplacement des styles du site (prototype).
import { hostMatches } from "../shared/domains";
import { createLogger, setLogLevel } from "../shared/log";
import { MSG_SYNC } from "../shared/messages";
import { loadSettings, moduleForHost, onSettingsChanged, type Settings } from "../shared/settings";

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

/** Feuilles de style <link> servies par le site lui-même. */
function siteStylesheets(domain: string): HTMLLinkElement[] {
  return [...document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')].filter((l) => {
    try {
      return hostMatches(new URL(l.href).hostname, domain);
    } catch {
      return false;
    }
  });
}

let replacing: boolean | null = null; // état appliqué ; null = pas encore appliqué

async function applySiteStyles(replace: boolean, domain: string): Promise<void> {
  const first = replacing === null;
  if (replacing === replace) return;
  replacing = replace;
  if (first && !replace) return; // rien à rétablir

  if (replace) {
    // Normalement déjà bloquées par les règles réseau ; celles qui seraient passées
    // (ou déjà chargées, si l'option vient d'être activée) sont désactivées.
    for (const l of siteStylesheets(domain)) l.disabled = true;
    if (!first) log.info("styles du site désactivés");
    return;
  }

  // Coupé en direct : attendre que le blocage réseau soit levé, puis rétablir
  await chrome.runtime.sendMessage({ type: MSG_SYNC }).catch(() => {});
  for (const l of siteStylesheets(domain)) {
    l.disabled = false;
    // Bloquée au chargement (pas de feuille) : un clone relance le téléchargement
    if (!l.sheet) l.replaceWith(l.cloneNode());
  }
  log.info("styles du site rétablis");
}

function apply(settings: Settings): void {
  setLogLevel(settings.logLevel);
  const found = moduleForHost(settings, location.hostname);
  setFlag("data-dme-off", !settings.enabled);
  if (!found) {
    log.debug("aucun module pour", location.hostname);
    return;
  }
  const { module, domain } = found;
  const ms = settings.modules[module.id]!;
  setFlag(`data-dme-off-${module.id}`, !ms.enabled);
  for (const f of module.features) setFlag(`data-dme-off-${module.id}-${f.id}`, !ms.features[f.id]?.enabled);

  const replace = settings.enabled && ms.enabled && ms.replaceSiteStyles;
  const run = () => void applySiteStyles(replace, domain);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
  else run();
  log.debug(`module ${module.name} (${domain}) :`, ms.enabled ? "actif" : "coupé");
}

// Injecté à la fois par l'enregistrement et, après une autorisation, par executeScript
if (!window.__dmeLoaded) {
  window.__dmeLoaded = true;
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
