// Remplacement des styles d'un site par ceux du module.
// Les feuilles <link> sont bloquées à la source par les règles réseau (background) ; ce
// fichier coupe en plus les <style> en ligne et toute feuille qui passerait, au fur et à
// mesure que la page les ajoute. Il sert à deux endroits :
//   - replace.js, enregistré au début du chargement quand le remplacement est actif ;
//   - le script commun, pour activer ou rétablir en direct.
// L'état est partagé par window (même monde isolé pour tous les scripts de l'extension).
// Les feuilles conservées par un module (polices d'icônes…) ne sont pas touchées.
import { KEPT_STYLESHEETS } from "../modules";

declare global {
  interface Window {
    __dmeReplacing?: MutationObserver;
  }
}

const MARK = "data-dme-disabled";
const MEDIA = "data-dme-media"; // media d'origine d'un <style> coupé

function isSiteStyle(node: Node): node is HTMLStyleElement | HTMLLinkElement {
  if (node instanceof HTMLStyleElement) return !node.hasAttribute("data-dme");
  return (
    node instanceof HTMLLinkElement &&
    node.relList.contains("stylesheet") &&
    !KEPT_STYLESHEETS.some((part) => node.href.includes(part))
  );
}

// <link> : `disabled` est un attribut, il tient. <style> : sa feuille peut ne pas encore
// exister (parseur) ou être recréée ; media="not all" tient dans tous les cas.
function disable(el: HTMLStyleElement | HTMLLinkElement): void {
  if (el.hasAttribute(MARK)) return;
  el.setAttribute(MARK, "");
  if (el instanceof HTMLLinkElement) {
    el.disabled = true;
  } else {
    el.setAttribute(MEDIA, el.getAttribute("media") ?? "");
    el.media = "not all";
  }
}

function sweep(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style, link[rel~="stylesheet"]')) {
    if (isSiteStyle(el)) disable(el);
  }
}

export function isReplacing(): boolean {
  return !!window.__dmeReplacing;
}

/** Coupe les styles du site, présents et à venir. Sans effet si c'est déjà le cas. */
export function startReplacing(): void {
  if (window.__dmeReplacing) return;
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      for (const node of r.addedNodes) {
        if (isSiteStyle(node)) disable(node);
        else if (node instanceof Element && node.firstElementChild) sweep(node);
      }
    }
  });
  observer.observe(document, { childList: true, subtree: true });
  window.__dmeReplacing = observer;
  sweep(document);
}

/** Rétablit les styles du site. Les règles réseau doivent déjà être levées. */
export function stopReplacing(): void {
  window.__dmeReplacing?.disconnect();
  delete window.__dmeReplacing;
  for (const el of document.querySelectorAll<HTMLStyleElement | HTMLLinkElement>(`[${MARK}]`)) {
    el.removeAttribute(MARK);
    if (el instanceof HTMLLinkElement) {
      el.disabled = false;
      // Feuille bloquée au chargement (aucune feuille) : un clone relance le téléchargement
      if (!el.sheet) el.replaceWith(el.cloneNode());
    } else {
      const media = el.getAttribute(MEDIA);
      el.removeAttribute(MEDIA);
      if (media) el.media = media;
      else el.removeAttribute("media");
    }
  }
}
