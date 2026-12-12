// Service worker : traduit les réglages en ce que le navigateur applique lui-même dès le
// début du chargement d'une page (donc sans flash) :
//   - content scripts enregistrés : le script commun (content.js), le CSS de chaque
//     fonctionnalité active et, pour un module qui remplace les styles du site,
//     replace.js, sur les domaines autorisés de chaque module ;
//   - règles réseau dynamiques : blocage des feuilles de style chargées par le site
//     quand son module les remplace.
// Sur les onglets déjà ouverts, le content script coupe en direct (attributs sur <html>)
// et ce worker injecte le CSS de ce qui vient d'être activé.
import { MODULES, featureCssFile } from "../modules";
import { hostMatches, matchPatterns, matchPatternsAll } from "../shared/domains";
import { createLogger, setLogLevel } from "../shared/log";
import { MSG_SYNC, type Message } from "../shared/messages";
import { activeCssFeatures, loadSettings, onSettingsChanged, type Settings } from "../shared/settings";

const log = createLogger("bg");
const ID_PREFIX = "dme-";

async function isGranted(domain: string): Promise<boolean> {
  return chrome.permissions.contains({ origins: matchPatterns(domain) });
}

/** Domaines autorisés de chaque module (réglages ∩ permissions accordées). */
async function grantedDomains(settings: Settings): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const m of MODULES) {
    const domains = settings.modules[m.id]?.domains ?? [];
    const ok = await Promise.all(domains.map(isGranted));
    out[m.id] = domains.filter((_, i) => ok[i]);
  }
  return out;
}

async function syncContentScripts(settings: Settings, granted: Record<string, string[]>): Promise<void> {
  const scripts: chrome.scripting.RegisteredContentScript[] = [];

  // Script commun : sur tous les domaines autorisés, même module coupé (il gère le direct)
  const all = Object.values(granted).flat();
  if (all.length) {
    scripts.push({ id: `${ID_PREFIX}core`, js: ["content.js"], matches: matchPatternsAll(all), runAt: "document_start" });
  }

  if (settings.enabled) {
    for (const m of MODULES) {
      const domains = granted[m.id] ?? [];
      if (!m.replaceSiteStyles || !settings.modules[m.id]?.enabled || !domains.length) continue;
      scripts.push({ id: `${ID_PREFIX}${m.id}-replace`, js: ["replace.js"], matches: matchPatternsAll(domains), runAt: "document_start" });
    }
  }

  for (const key of activeCssFeatures(settings)) {
    const [moduleId, featureId] = key.split("/") as [string, string];
    const domains = granted[moduleId] ?? [];
    if (!domains.length) continue;
    scripts.push({
      id: `${ID_PREFIX}${moduleId}-${featureId}`,
      css: [featureCssFile(moduleId, featureId)],
      matches: matchPatternsAll(domains),
      runAt: "document_start",
    });
  }

  const old = await chrome.scripting.getRegisteredContentScripts();
  const ids = old.map((s) => s.id).filter((id) => id.startsWith(ID_PREFIX));
  if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
  if (scripts.length) await chrome.scripting.registerContentScripts(scripts);
  log.debug("content scripts :", scripts.map((s) => s.id).join(", ") || "aucun");
}

async function syncNetworkRules(settings: Settings, granted: Record<string, string[]>): Promise<void> {
  const dnr = chrome.declarativeNetRequest;
  const rules: chrome.declarativeNetRequest.Rule[] = [];
  if (settings.enabled) {
    for (const m of MODULES) {
      const ms = settings.modules[m.id];
      const domains = granted[m.id] ?? [];
      if (!m.replaceSiteStyles || !ms?.enabled || !domains.length) continue;
      rules.push({
        id: rules.length + 1,
        priority: 1,
        action: { type: dnr.RuleActionType.BLOCK },
        // Toute feuille chargée par les pages du site, y compris d'autres domaines (polices…)
        condition: { resourceTypes: [dnr.ResourceType.STYLESHEET], initiatorDomains: domains },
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
      const granted = await grantedDomains(settings);
      await syncContentScripts(settings, granted);
      await syncNetworkRules(settings, granted);
      log.info(`synchronisé (${reason})`);
    })
    .catch((e) => log.error("synchronisation impossible :", e));
  return syncing;
}

async function tabsOn(domains: string[]): Promise<chrome.tabs.Tab[]> {
  if (!domains.length) return [];
  return chrome.tabs.query({ url: matchPatternsAll(domains) });
}

/** Injecte le CSS des fonctionnalités (clés "module/fonctionnalité") dans les onglets ouverts. */
async function insertCss(keys: Iterable<string>): Promise<void> {
  const settings = await loadSettings();
  const granted = await grantedDomains(settings);
  for (const key of keys) {
    const [moduleId, featureId] = key.split("/") as [string, string];
    for (const tab of await tabsOn(granted[moduleId] ?? [])) {
      if (tab.id === undefined) continue;
      await chrome.scripting
        .insertCSS({ target: { tabId: tab.id }, files: [featureCssFile(moduleId, featureId)] })
        .catch((e) => log.debug(`insertCSS ${key} onglet ${tab.id} :`, e));
    }
  }
}

/** Domaine nouvellement autorisé : applique tout de suite aux onglets déjà ouverts dessus. */
async function applyToOpenTabs(origins: string[]): Promise<void> {
  const settings = await loadSettings();
  const active = activeCssFeatures(settings);
  for (const tab of await chrome.tabs.query({ url: origins })) {
    if (tab.id === undefined) continue;
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({ target, files: ["content.js"] }).catch(() => {});
    for (const key of active) {
      const [moduleId, featureId] = key.split("/") as [string, string];
      const host = tab.url ? new URL(tab.url).hostname : "";
      if (!(settings.modules[moduleId]?.domains ?? []).some((d) => hostMatches(host, d))) continue;
      await chrome.scripting.insertCSS({ target, files: [featureCssFile(moduleId, featureId)] }).catch(() => {});
    }
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  log.info(`installé (${details.reason}), version ${__VERSION__}`);
  void sync("installation");
});

chrome.runtime.onStartup.addListener(() => void sync("démarrage"));

onSettingsChanged((next, prev) => {
  void sync("réglages").then(() => {
    const before = activeCssFeatures(prev);
    const added = [...activeCssFeatures(next)].filter((k) => !before.has(k));
    if (added.length) void insertCss(added);
  });
});

chrome.permissions.onAdded.addListener((p) => {
  void sync("accès accordé").then(() => applyToOpenTabs(p.origins ?? []));
});

chrome.permissions.onRemoved.addListener(() => void sync("accès retiré"));

chrome.runtime.onMessage.addListener((msg: Message, _sender, reply) => {
  if (msg?.type === MSG_SYNC) {
    // Le content script attend que les règles soient à jour avant de recharger les styles du site
    sync("demande d'un onglet").then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
