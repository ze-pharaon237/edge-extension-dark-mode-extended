// Service worker : traduit les réglages en ce que le navigateur applique lui-même dès le
// début du chargement d'une page (donc sans flash) :
//   - content scripts enregistrés, sur les domaines autorisés et hors exclusions :
//       le script commun (content.js) sur les sites des modules et du mode générique ;
//       le CSS de chaque fonctionnalité active d'un module ;
//       replace.js pour un module qui remplace les styles du site ;
//       mode générique (sites inclus, ou tous les sites sans module si « appliquer par
//       défaut ») : generic.js et son fond de secours ;
//   - règles réseau dynamiques : blocage des feuilles de style chargées par un site
//     dont le module les remplace.
// Il fait aussi les téléchargements que les content scripts ne peuvent pas faire :
// ressources du mode adaptatif, page MyAnimeList d'un anime (Infos anime, Personnages,
// Génériques de VoirAnime).
// Sur les onglets déjà ouverts, le content script coupe en direct (attributs sur <html>)
// et ce worker injecte ce qui vient d'être activé.
// Il garde enfin le journal des dernières lignes de log (logStore.ts).
import { MODULES, featureCssFile } from "../modules";
import { matchPatterns, matchPatternsAll } from "../shared/domains";
import { createLogger, setLogLevel, setLogSink } from "../shared/log";
import { cleanLine, createLogStore } from "../shared/logStore";
import { ALL_SITES, hasAllSitesAccess } from "../shared/access";
import { MAL_ORIGINS, malUrl, parseMalPage } from "../modules/voiranime/animeinfo";
import { malCharactersUrl, parseMalCast, parseMalCharacters } from "../modules/voiranime/cast";
import { parseMalThemes } from "../modules/voiranime/themes";
import {
  MSG_FETCH,
  MSG_LOG,
  MSG_LOG_CLEAR,
  MSG_MAL,
  MSG_MAL_CAST,
  MSG_SYNC,
  type FetchReply,
  type MalCastReply,
  type MalReply,
  type Message,
} from "../shared/messages";
import { loadSettings, onSettingsChanged, type Settings } from "../shared/settings";
import {
  GENERIC_ADAPTIVE_JS,
  GENERIC_FALLBACK_CSS,
  cssFilesFor,
  jsFilesFor,
} from "../shared/sites";

const log = createLogger("bg");
const logStore = createLogStore();
setLogSink((line) => logStore.add([{ ...line, where: "service worker" }]));
const ID_PREFIX = "dme-";

async function granted(domains: string[]): Promise<string[]> {
  const ok = await Promise.all(domains.map((d) => chrome.permissions.contains({ origins: matchPatterns(d) })));
  return domains.filter((_, i) => ok[i]);
}

async function syncContentScripts(settings: Settings): Promise<void> {
  const scripts: chrome.scripting.RegisteredContentScript[] = [];
  const excluded = matchPatternsAll(settings.filters.exclude);
  type Files = { js: string[]; css?: string[] } | { css: string[]; js?: string[] };
  const add = (id: string, matches: string[], files: Files, exclude = excluded) => {
    if (!matches.length) return;
    scripts.push({
      id: ID_PREFIX + id,
      ...files,
      matches,
      ...(exclude.length ? { excludeMatches: exclude } : {}),
      runAt: "document_start",
    });
  };

  const moduleDomains: Record<string, string[]> = {};
  for (const m of MODULES) moduleDomains[m.id] = await granted(settings.modules[m.id]?.domains ?? []);
  const allModuleDomains = Object.values(moduleDomains).flat();
  // Mode générique : sites inclus, ou tous les sites si « appliquer par défaut »
  const generic =
    settings.generic.applyByDefault && (await hasAllSitesAccess())
      ? ALL_SITES
      : matchPatternsAll(await granted(settings.filters.include));
  // …sauf exclusions et sites des modules (le module prime), autorisés ou non
  const notGeneric = [...excluded, ...matchPatternsAll(MODULES.flatMap((m) => settings.modules[m.id]?.domains ?? []))];

  // Script commun : même extension ou module coupé (il gère le direct)
  add("core", [...matchPatternsAll(allModuleDomains), ...generic], { js: ["content.js"] });

  if (settings.enabled) {
    for (const m of MODULES) {
      const ms = settings.modules[m.id];
      if (!ms?.enabled) continue;
      const matches = matchPatternsAll(moduleDomains[m.id]!);
      if (m.replaceSiteStyles) add(`${m.id}-replace`, matches, { js: ["replace.js"] });
      for (const f of m.features) {
        if (f.css && ms.features[f.id]?.enabled) add(`${m.id}-${f.id}`, matches, { css: [featureCssFile(m.id, f.id)] });
      }
    }
    add("generic-adaptive", generic, { js: [GENERIC_ADAPTIVE_JS], css: [GENERIC_FALLBACK_CSS] }, notGeneric);
  }

  const old = await chrome.scripting.getRegisteredContentScripts();
  const ids = old.map((s) => s.id).filter((id) => id.startsWith(ID_PREFIX));
  if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
  if (scripts.length) await chrome.scripting.registerContentScripts(scripts);
  log.debug("content scripts :", scripts.map((s) => s.id).join(", ") || "aucun");
}

async function syncNetworkRules(settings: Settings): Promise<void> {
  const dnr = chrome.declarativeNetRequest;
  const rules: chrome.declarativeNetRequest.Rule[] = [];
  if (settings.enabled) {
    const exclude = settings.filters.exclude;
    for (const m of MODULES) {
      const ms = settings.modules[m.id];
      const domains = await granted(ms?.domains ?? []);
      if (!m.replaceSiteStyles || !ms?.enabled || !domains.length) continue;
      // Feuilles conservées (polices d'icônes…) : autorisées, priorité plus haute
      for (const part of m.keepStylesheets ?? []) {
        rules.push({
          id: rules.length + 1,
          priority: 2,
          action: { type: dnr.RuleActionType.ALLOW },
          condition: { resourceTypes: [dnr.ResourceType.STYLESHEET], urlFilter: part, initiatorDomains: domains },
        });
      }
      rules.push({
        id: rules.length + 1,
        priority: 1,
        action: { type: dnr.RuleActionType.BLOCK },
        // Toute feuille chargée par les pages du site, y compris d'autres domaines (polices…)
        condition: {
          resourceTypes: [dnr.ResourceType.STYLESHEET],
          initiatorDomains: domains,
          ...(exclude.length ? { excludedInitiatorDomains: exclude } : {}),
        },
      });
    }
  }
  const old = await dnr.getDynamicRules();
  await dnr.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules });
  log.debug("règles réseau :", rules.length);
}

// Une synchronisation à la fois, dans l'ordre des demandes
let syncing: Promise<void> = Promise.resolve();

function sync(reason: string): Promise<void> {
  syncing = syncing
    .then(async () => {
      const settings = await loadSettings();
      setLogLevel(settings.logLevel);
      await syncContentScripts(settings);
      await syncNetworkRules(settings);
      log.info(`synchronisé (${reason})`);
    })
    .catch((e) => log.error("synchronisation impossible :", e));
  return syncing;
}

function hostOf(tab: chrome.tabs.Tab): string | null {
  try {
    const url = new URL(tab.url ?? "");
    return url.protocol === "http:" || url.protocol === "https:" ? url.hostname : null;
  } catch {
    return null;
  }
}

/**
 * Onglets déjà ouverts : injecte ce qui devient actif (le CSS enregistré ne vaut que pour
 * les prochains chargements). Le script commun est injecté aussi : il se protège contre
 * un double chargement.
 */
async function applyToOpenTabs(next: Settings, prev: Settings | null): Promise<void> {
  for (const tab of await chrome.tabs.query({})) {
    const host = hostOf(tab);
    if (!host || tab.id === undefined) continue;
    const newer = (files: (s: Settings, h: string) => string[]) => {
      const before = new Set(prev ? files(prev, host) : []);
      return files(next, host).filter((f) => !before.has(f));
    };
    const css = newer(cssFilesFor);
    const js = newer(jsFilesFor);
    if (!css.length && !js.length) continue;
    const target = { tabId: tab.id };
    try {
      await chrome.scripting.executeScript({ target, files: ["content.js", ...js] });
      if (css.length) await chrome.scripting.insertCSS({ target, files: css });
      log.debug(`onglet ${tab.id} (${host}) :`, [...js, ...css].join(", "));
    } catch (e) {
      log.debug(`onglet ${tab.id} (${host}) non modifiable :`, e); // pas d'accès au site
    }
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  log.info(`installé (${details.reason}), version ${__VERSION__}`);
  void sync("installation");
});

chrome.runtime.onStartup.addListener(() => void sync("démarrage"));

onSettingsChanged((next, prev) => {
  void sync("réglages").then(() => applyToOpenTabs(next, prev));
});

chrome.permissions.onAdded.addListener(() => {
  // Un accès accordé : tout ce qui vaut pour ce site s'applique aux onglets ouverts
  void sync("accès accordé").then(async () => applyToOpenTabs(await loadSettings(), null));
});

chrome.permissions.onRemoved.addListener(() => void sync("accès retiré"));

const MAX_FETCH_BYTES = 8 * 1024 * 1024;

/** Téléchargement pour le mode adaptatif (feuilles de style, images d'autres domaines). */
async function fetchFor(url: string): Promise<FetchReply> {
  try {
    if (!/^https?:\/\//i.test(url)) throw new Error("adresse non web");
    const res = await fetch(url, { credentials: "omit" });
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > MAX_FETCH_BYTES) throw new Error("ressource trop lourde");
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { ok: res.ok, status: res.status, type: res.headers.get("Content-Type") ?? "", body: btoa(bin) };
  } catch (e) {
    log.debug(`téléchargement ${url} :`, e);
    return { ok: false, status: 0, type: "", body: "", error: String(e) };
  }
}

const MAL_TIMEOUT = 10_000;
/**
 * Une page MAL lue sert un moment à toutes les demandes (Infos anime, Personnages,
 * Génériques arrivent ensemble, d'un ou plusieurs onglets) : une seule requête.
 */
const MAL_MEMO_MS = 60_000;
/** Page « characters » : gardée plus longtemps, on y change de langue sur la fiche. */
const MAL_CAST_MEMO_MS = 5 * 60_000;

type Reason = "access" | "failed" | "parse";
type Memo<T> = Map<number, { at: number; reply: Promise<T> }>;

/** Lecture partagée : une requête en cours ou récente sert à toutes les demandes ; un échec n'est pas retenu. */
function memoized<T extends { ok: boolean }>(memo: Memo<T>, ttl: number, id: number, read: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [k, v] of memo) if (now - v.at > ttl) memo.delete(k);
  const hit = memo.get(id);
  if (hit) return hit.reply;
  const reply = read().then((r) => {
    if (!r.ok) memo.delete(id);
    return r;
  });
  memo.set(id, { at: now, reply });
  return reply;
}

/** Page MyAnimeList lue (accès vérifié) et analysée ; null si la page n'est pas la bonne. */
async function readMal<T>(url: string, parse: (html: string) => T | null): Promise<{ ok: true; value: T } | { ok: false; reason: Reason }> {
  if (!(await chrome.permissions.contains({ origins: MAL_ORIGINS }))) return { ok: false, reason: "access" };
  try {
    const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(MAL_TIMEOUT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const value = parse(await res.text());
    return value ? { ok: true, value } : { ok: false, reason: "parse" };
  } catch (e) {
    log.debug(`MyAnimeList ${url} :`, e);
    return { ok: false, reason: "failed" };
  }
}

const malMemo: Memo<MalReply> = new Map();
const malCastMemo: Memo<MalCastReply> = new Map();
const validId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0;

/** Page MyAnimeList d'un anime : chiffres, 10 personnages, génériques. */
function malPage(id: number): Promise<MalReply> {
  if (!validId(id)) return Promise.resolve({ ok: false, reason: "failed" });
  return memoized(malMemo, MAL_MEMO_MS, id, async () => {
    const r = await readMal(malUrl(id), (html) => {
      const stats = parseMalPage(html, id);
      return stats ? { stats, cast: parseMalCast(html), themes: parseMalThemes(html) } : null;
    });
    return r.ok ? { ok: true, ...r.value } : r;
  });
}

/** Page « characters » d'un anime : tous les personnages, toutes les langues. */
function malCharacters(id: number): Promise<MalCastReply> {
  if (!validId(id)) return Promise.resolve({ ok: false, reason: "failed" });
  return memoized(malCastMemo, MAL_CAST_MEMO_MS, id, async () => {
    const r = await readMal(malCharactersUrl(id), (html) => parseMalCharacters(html, id));
    return r.ok ? { ok: true, cast: r.value } : r;
  });
}

chrome.runtime.onMessage.addListener((msg: Message, sender, reply) => {
  // Seuls les content scripts de l'extension parlent au worker
  if (sender.id !== chrome.runtime.id) return false;
  if (msg?.type === MSG_SYNC) {
    // Le content script attend que les règles soient à jour avant de rétablir les styles du site
    sync("demande d'un onglet").then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === MSG_FETCH) {
    void fetchFor(msg.url).then(reply);
    return true;
  }
  if (msg?.type === MSG_MAL) {
    void malPage(msg.id).then(reply);
    return true;
  }
  if (msg?.type === MSG_MAL_CAST) {
    void malCharacters(msg.id).then(reply);
    return true;
  }
  if (msg?.type === MSG_LOG) {
    if (Array.isArray(msg.lines)) logStore.add(msg.lines.slice(0, 100).map(cleanLine).filter((l) => l !== null));
    return false;
  }
  if (msg?.type === MSG_LOG_CLEAR) {
    void logStore.clear().then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
