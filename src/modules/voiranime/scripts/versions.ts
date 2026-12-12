// Bouton VF / VOSTFR (voir ../versions.ts). Vérification légère, mise en cache :
//   - fiche : requête HEAD sur la fiche de l'autre version (404 si elle n'existe pas) ;
//   - épisode : début de la page de l'autre épisode, lu jusqu'à </title> puis coupé
//     (le titre est dans les premiers Ko).
// Placement : page épisode, dans la barre sous le lecteur, entre le choix de l'épisode et
// « Next » (CSS : order) ; fiche, à droite de « Dernier EP ».
import { DAY, HOUR, cacheGet, cacheSet } from "../../../shared/cache";
import { createLogger } from "../../../shared/log";
import { versionKey } from "../cacheKeys";
import type { FeatureScript } from "../../types";
import { LANG_LABEL, otherVersion, titleHasEpisode, type OtherVersion } from "../versions";
import { whenReady } from "./dom";

const log = createLogger("voiranime");
const BUTTON_CLASS = "dme-va-version";
/** Une version trouvée reste ; une version absente peut sortir plus tard. */
const TTL_FOUND = 30 * DAY;
const TTL_MISSING = 6 * HOUR;
/** Lecture maximale pour trouver le titre. */
const MAX_HEAD_CHARS = 64 * 1024;

let running = false;
let controller: AbortController | null = null;

const samePath = (res: Response, path: string) => new URL(res.url).pathname === path;
const absolute = (path: string) => new URL(path, location.origin).href;

/** Début d'une page jusqu'à </title>, puis le téléchargement est coupé. */
async function fetchTitle(path: string, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(absolute(path), { signal });
  if (!res.ok || !res.body || !samePath(res, path)) return null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  try {
    while (html.length < MAX_HEAD_CHARS && !/<\/title>/i.test(html)) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const m = /<title[^>]*>([^<]*)/i.exec(html);
  // Entités HTML (&#8211;…) décodées sans rien exécuter
  return m ? (new DOMParser().parseFromString(m[1]!, "text/html").documentElement.textContent ?? "") : null;
}

async function check(other: OtherVersion, signal: AbortSignal): Promise<boolean> {
  if (other.episode === null) {
    const res = await fetch(absolute(other.path), { method: "HEAD", signal });
    return res.ok && samePath(res, other.path);
  }
  const title = await fetchTitle(other.path, signal);
  return title !== null && titleHasEpisode(title, other.episode, other.lang);
}

/** L'autre version existe-t-elle ? Réponse en cache si possible. */
async function exists(other: OtherVersion, signal: AbortSignal): Promise<boolean> {
  const key = versionKey(other.path);
  const cached = await cacheGet<boolean>(key);
  if (cached !== undefined) return cached;
  const found = await check(other, signal);
  await cacheSet(key, found, found ? TTL_FOUND : TTL_MISSING);
  log.debug(`version ${LANG_LABEL[other.lang]} ${other.path} :`, found ? "trouvée" : "absente");
  return found;
}

function addButton(other: OtherVersion): void {
  const episode = other.episode !== null;
  const place = document.querySelector(episode ? "#manga-reading-nav-foot .wp-manga-nav" : "#init-links");
  if (!place || place.querySelector(`.${BUTTON_CLASS}`)) return;
  const a = document.createElement("a");
  // Classes du site en plus : un style correct même sans le thème
  a.className = `${episode ? "btn" : "c-btn c-btn_style-1"} ${BUTTON_CLASS}`;
  a.href = other.path;
  a.textContent = LANG_LABEL[other.lang];
  a.title = episode ? `Cet épisode en ${LANG_LABEL[other.lang]}` : `L'anime en ${LANG_LABEL[other.lang]}`;
  place.append(a);
}

async function run(signal: AbortSignal): Promise<void> {
  const other = otherVersion(location.pathname);
  if (!other) return;
  // Pas de requête si la page n'a pas d'endroit où mettre le bouton
  if (!document.querySelector(other.episode !== null ? "#manga-reading-nav-foot .wp-manga-nav" : "#init-links")) return;
  try {
    if ((await exists(other, signal)) && !signal.aborted) addButton(other);
  } catch (e) {
    if (!signal.aborted) log.debug("vérification VF / VOSTFR impossible :", e);
  }
}

export const versionsFeature: FeatureScript = {
  start() {
    if (running) return;
    running = true;
    const ctrl = new AbortController();
    controller = ctrl;
    whenReady(() => {
      if (!ctrl.signal.aborted) void run(ctrl.signal);
    });
  },
  stop() {
    if (!running) return;
    running = false;
    controller?.abort();
    controller = null;
    document.querySelectorAll(`.${BUTTON_CLASS}`).forEach((el) => el.remove());
  },
};
