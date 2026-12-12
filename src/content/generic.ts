// Mode sombre générique « adaptatif » : le moteur de Dark Reader (MIT) réécrit les
// couleurs de la page bloc par bloc (fonds clairs assombris, textes sombres éclaircis,
// teintes conservées ; ce qui est déjà sombre reste sombre).
// Enregistré au début du chargement sur les sites concernés, avec un fond sombre de
// secours (generic/fallback.css) retiré dès que le moteur a pris le relais
// (data-dme-ready). Suit les réglages en direct.
import { disable, enable, isEnabled, setFetchMethod } from "darkreader";
import { createLogger, setLogLevel } from "../shared/log";
import { relayLogs } from "../shared/logStore";
import { MSG_FETCH, type FetchReply } from "../shared/messages";
import { loadSettings, onSettingsChanged, type Settings } from "../shared/settings";
import { wantsAdaptive } from "../shared/sites";

declare global {
  interface Window {
    __dmeGenericLoaded?: boolean;
  }
}

const log = createLogger("adaptatif");
const root = document.documentElement;

/**
 * Réglages du moteur pour notre usage :
 *  - feuilles de polices (Google Fonts…) ignorées : aucune couleur à adapter ;
 *  - « proxy » désactivé : le moteur l'insère dans la page sous forme de <script>, que la
 *    CSP des content scripts bloque (erreur à chaque page). Sans lui, les styles ajoutés
 *    en JavaScript via l'API CSSOM ne sont pas suivis ; les <style> et <link> le restent.
 */
const FIXES = {
  ignoreCSSUrl: ["fonts.googleapis.com", "use.typekit.net", "fonts.bunny.net"],
  disableStyleSheetsProxy: true,
  disableCustomElementRegistryProxy: true,
};

// Le moteur insère son script de proxy même désactivé : on l'écarte ici (le prototype
// modifié est celui du monde isolé de l'extension, la page n'est pas concernée).
const insertBefore = Node.prototype.insertBefore;
Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
  if (node instanceof HTMLScriptElement && node.classList.contains("darkreader--proxy")) return node;
  return insertBefore.call(this, node, child) as T;
};

// Le content script ne peut pas lire les ressources d'autres domaines (CORS) : le
// service worker les télécharge pour lui.
setFetchMethod(async (url: string) => {
  const reply = (await chrome.runtime.sendMessage({ type: MSG_FETCH, url })) as FetchReply | undefined;
  if (!reply) throw new Error(`téléchargement sans réponse du service worker : ${url}`);
  if (!reply.ok) throw new Error(`téléchargement impossible (${reply.error ?? `HTTP ${reply.status}`}) : ${url}`);
  const bytes = Uint8Array.from(atob(reply.body), (c) => c.charCodeAt(0));
  return new Response(bytes, { status: reply.status, headers: { "Content-Type": reply.type } });
});

/** Le moteur insère ses styles dans <head> : attendre qu'il existe. */
function whenHead(run: () => void): void {
  if (document.head) return run();
  const observer = new MutationObserver(() => {
    if (!document.head) return;
    observer.disconnect();
    run();
  });
  observer.observe(root, { childList: true });
}

function ready(): void {
  // Une image plus tard : les styles du moteur sont en place avant de retirer le secours
  requestAnimationFrame(() => root.setAttribute("data-dme-ready", ""));
}

function apply(settings: Settings): void {
  setLogLevel(settings.logLevel);
  const want = wantsAdaptive(settings, location.hostname);
  if (want && !isEnabled()) {
    whenHead(() => {
      enable({ brightness: 100, contrast: 100, sepia: 0 }, FIXES);
      log.info("mode adaptatif actif");
      ready();
    });
  } else if (!want) {
    if (isEnabled()) {
      disable();
      log.info("mode adaptatif retiré");
    }
    ready();
  }
}

// Enregistré au chargement, ou injecté en direct par le service worker
if (!window.__dmeGenericLoaded) {
  window.__dmeGenericLoaded = true;
  relayLogs(location.hostname);
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
