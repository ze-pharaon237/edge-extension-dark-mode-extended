// Service worker : traduit les réglages en ce que le navigateur applique lui-même dès le
// début du chargement d'une page (donc sans flash) :
//   - content scripts enregistrés, sur les domaines autorisés et hors exclusions :
//       le script commun (content.js) sur les sites des modules et les sites inclus ;
//       le CSS de chaque fonctionnalité active d'un module ;
//       replace.js pour un module qui remplace les styles du site ;
//       le CSS d'inversion sur les sites inclus (mode générique « inversion ») ;
//   - règles réseau dynamiques : blocage des feuilles de style chargées par un site
//     dont le module les remplace.
// Sur les onglets déjà ouverts, le content script coupe en direct (attributs sur <html>)
// et ce worker injecte ce qui vient d'être activé.
import { MODULES, featureCssFile } from "../modules";
import { matchPatterns, matchPatternsAll } from "../shared/domains";
import { createLogger, setLogLevel } from "../shared/log";
import { MSG_SYNC, type Message } from "../shared/messages";
import { loadSettings, onSettingsChanged, type Settings } from "../shared/settings";
import { GENERIC_INVERT_CSS, cssFilesFor } from "../shared/sites";
import { forgetTab, updateAllTabs, updateTab } from "./browserDark";

const log = createLogger("bg");
const ID_PREFIX = "dme-";

async function granted(domains: string[]): Promise<string[]> {
  const ok = await Promise.all(domains.map((d) => chrome.permissions.contains({ origins: matchPatterns(d) })));
  return domains.filter((_, i) => ok[i]);
}

async function syncContentScripts(settings: Settings): Promise<void> {
  const scripts: chrome.scripting.RegisteredContentScript[] = [];
  const excluded = matchPatternsAll(settings.filters.exclude);
  const add = (id: string, domains: string[], files: { js: string[] } | { css: string[] }, exclude = excluded) => {
    if (!domains.length) return;
    scripts.push({
      id: ID_PREFIX + id,
      ...files,
      matches: matchPatternsAll(domains),
      ...(exclude.length ? { excludeMatches: exclude } : {}),
      runAt: "document_start",
    });
  };

  const moduleDomains: Record<string, string[]> = {};
  for (const m of MODULES) moduleDomains[m.id] = await granted(settings.modules[m.id]?.domains ?? []);
  const allModuleDomains = Object.values(moduleDomains).flat();
  const included = await granted(settings.filters.include);

  // Script commun : même extension ou module coupé (il gère le direct)
  add("core", [...allModuleDomains, ...included], { js: ["content.js"] });

  if (settings.enabled) {
    for (const m of MODULES) {
      const ms = settings.modules[m.id];
      if (!ms?.enabled) continue;
      if (m.replaceSiteStyles) add(`${m.id}-replace`, moduleDomains[m.id]!, { js: ["replace.js"] });
      for (const f of m.features) {
        if (f.css && ms.features[f.id]?.enabled) {
          add(`${m.id}-${f.id}`, moduleDomains[m.id]!, { css: [featureCssFile(m.id, f.id)] });
        }
      }
    }
    // Inversion : sites inclus, sauf exclusions et sites des modules (le module prime)
    if (settings.generic.method === "invert") {
      add("generic-invert", included, { css: [GENERIC_INVERT_CSS] }, [...excluded, ...matchPatternsAll(allModuleDomains)]);
    }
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
      await updateAllTabs(settings);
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
    const before = new Set(prev ? cssFilesFor(prev, host) : []);
    const added = cssFilesFor(next, host).filter((f) => !before.has(f));
    if (!added.length) continue;
    const target = { tabId: tab.id };
    try {
      await chrome.scripting.executeScript({ target, files: ["content.js"] });
      await chrome.scripting.insertCSS({ target, files: added });
      log.debug(`onglet ${tab.id} (${host}) :`, added.join(", "));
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

// Mode sombre du navigateur : suivre les navigations
chrome.tabs.onUpdated.addListener((_tabId, change, tab) => {
  if (change.url || change.status === "loading") void loadSettings().then((s) => updateTab(s, tab));
});
chrome.tabs.onRemoved.addListener((tabId) => forgetTab(tabId));

chrome.runtime.onMessage.addListener((msg: Message, _sender, reply) => {
  if (msg?.type === MSG_SYNC) {
    // Le content script attend que les règles soient à jour avant de rétablir les styles du site
    sync("demande d'un onglet").then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
