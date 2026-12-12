// Accès aux sites (permissions d'hôte optionnelles), par domaine.
// permissions.request doit être appelé directement depuis un clic de l'utilisateur.
import { matchPatterns } from "./domains";

export function hasAccess(domain: string): Promise<boolean> {
  return chrome.permissions.contains({ origins: matchPatterns(domain) });
}

export function requestAccess(domain: string): Promise<boolean> {
  return chrome.permissions.request({ origins: matchPatterns(domain) });
}

export function removeAccess(domain: string): Promise<boolean> {
  return chrome.permissions.remove({ origins: matchPatterns(domain) });
}

/** Appelle `cb` quand un accès est accordé ou retiré. */
export function onAccessChanged(cb: () => void): void {
  chrome.permissions.onAdded.addListener(cb);
  chrome.permissions.onRemoved.addListener(cb);
}
