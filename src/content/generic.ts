// Mode sombre générique « adaptatif » : le moteur de Dark Reader (MIT) réécrit les
// couleurs de la page bloc par bloc (fonds clairs assombris, textes sombres éclaircis,
// teintes conservées ; ce qui est déjà sombre reste sombre).
// Enregistré au début du chargement sur les sites concernés, avec un fond sombre de
// secours (generic/fallback.css) retiré dès que le moteur a pris le relais
// (data-dme-ready). Suit les réglages en direct.
import { disable, enable, isEnabled, setFetchMethod } from "darkreader";
import { createLogger, setLogLevel } from "../shared/log";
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

// Le content script ne peut pas lire les ressources d'autres domaines (CORS) : le
// service worker les télécharge pour lui.
setFetchMethod(async (url: string) => {
  const reply = (await chrome.runtime.sendMessage({ type: MSG_FETCH, url })) as FetchReply | undefined;
  if (!reply?.ok) throw new Error(reply?.error ?? `téléchargement impossible : ${url}`);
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
      enable({ brightness: 100, contrast: 100, sepia: 0 });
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
  void loadSettings().then(apply);
  onSettingsChanged((next) => apply(next));
}
