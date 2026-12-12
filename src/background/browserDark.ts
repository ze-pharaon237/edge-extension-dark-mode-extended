// Mode sombre générique « navigateur » : le mode sombre automatique de Chromium (celui de
// l'inspecteur, Rendering → Auto dark mode), activé onglet par onglet via l'API de
// débogage. Contrepartie : tant qu'un onglet est concerné, Edge affiche le bandeau
// « … a commencé le débogage de ce navigateur ». Permission "debugger" optionnelle,
// demandée quand ce mode est choisi.
import { createLogger } from "../shared/log";
import type { Settings } from "../shared/settings";
import { wantsBrowserDark } from "../shared/sites";

const log = createLogger("bg:dark");
const PROTOCOL = "1.3";

// Onglets auxquels l'extension est attachée (reconstruit au besoin après un redémarrage)
const attached = new Set<number>();
let listening = false;

function api(): typeof chrome.debugger | undefined {
  // Absente tant que la permission optionnelle n'est pas accordée
  return (chrome as { debugger?: typeof chrome.debugger }).debugger;
}

function listen(dbg: typeof chrome.debugger): void {
  if (listening) return;
  listening = true;
  dbg.onDetach.addListener((source, reason) => {
    if (source.tabId === undefined) return;
    attached.delete(source.tabId);
    if (reason === "canceled_by_user") log.warn(`débogage annulé dans l'onglet ${source.tabId} (bandeau)`);
  });
}

async function refreshAttached(dbg: typeof chrome.debugger): Promise<void> {
  if (attached.size) return;
  for (const t of await dbg.getTargets()) {
    if (t.attached && t.tabId !== undefined && t.extensionId === chrome.runtime.id) attached.add(t.tabId);
  }
}

/** Applique ou retire le mode sombre du navigateur sur un onglet, selon son URL. */
export async function updateTab(settings: Settings, tab: chrome.tabs.Tab): Promise<void> {
  const dbg = api();
  if (!dbg || tab.id === undefined) return;
  listen(dbg);
  await refreshAttached(dbg);
  let host = "";
  try {
    const url = new URL(tab.url ?? "");
    if (url.protocol === "http:" || url.protocol === "https:") host = url.hostname;
  } catch {
    /* page non web */
  }
  const target = { tabId: tab.id };
  try {
    if (host && wantsBrowserDark(settings, host)) {
      if (!attached.has(tab.id)) {
        await dbg.attach(target, PROTOCOL);
        attached.add(tab.id);
        log.info(`onglet ${tab.id} (${host}) : mode sombre du navigateur`);
      }
      // Renvoyé à chaque chargement : sans effet s'il est déjà actif
      await dbg.sendCommand(target, "Emulation.setAutoDarkModeOverride", { enabled: true });
    } else if (attached.has(tab.id)) {
      attached.delete(tab.id);
      await dbg.detach(target);
      log.info(`onglet ${tab.id} : mode sombre du navigateur retiré`);
    }
  } catch (e) {
    log.debug(`onglet ${tab.id} :`, e);
  }
}

export async function updateAllTabs(settings: Settings): Promise<void> {
  if (!api()) return;
  for (const tab of await chrome.tabs.query({})) await updateTab(settings, tab);
}

export function forgetTab(tabId: number): void {
  attached.delete(tabId);
}
