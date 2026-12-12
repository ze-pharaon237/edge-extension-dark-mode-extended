// Petits outils DOM partagés par les scripts du module.

/** Lance fn quand le DOM est prêt (le script commun tourne dès document_start). */
export function whenReady(fn: () => void): void {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true });
  else fn();
}

/**
 * Applique fn aux éléments qui correspondent au sélecteur, présents et à venir (pages
 * chargées en Ajax). Renvoie la fonction qui arrête l'observation.
 */
export function eachElement<E extends Element>(selector: string, fn: (el: E) => void): () => void {
  const scan = (node: ParentNode) => node.querySelectorAll<E>(selector).forEach(fn);
  const observer = new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        if (n.matches(selector)) fn(n as E);
        scan(n);
      }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan(document);
  return () => observer.disconnect();
}
