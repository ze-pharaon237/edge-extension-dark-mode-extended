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

/** Déplace des éléments du site en retenant leur place, pour pouvoir tout remettre. */
export class Mover {
  private moves: { el: Node; parent: Node; next: Node | null }[] = [];

  /** Ajoute el à la fin de target (ou avant `before`). */
  move(el: Node, target: Node, before: Node | null = null): void {
    if (!el.parentNode) return;
    this.moves.push({ el, parent: el.parentNode, next: el.nextSibling });
    target.insertBefore(el, before);
  }

  /** Remet les éléments à leur place, dans l'ordre inverse des déplacements. */
  restore(): void {
    for (const { el, parent, next } of this.moves.reverse()) {
      parent.insertBefore(el, next && next.parentNode === parent ? next : null);
    }
    this.moves = [];
  }
}

/**
 * Clic sur un élément du site sans suivre son lien : la loupe est un
 * <a href="javascript:;">, que la CSP des content scripts refuse d'exécuter (erreur en
 * console). Les gestionnaires du site reçoivent le clic comme d'habitude.
 */
export function clickWithoutFollowing(target: HTMLElement): void {
  target.addEventListener("click", (e) => e.preventDefault(), { once: true });
  target.click();
}

/** Élément avec sa classe et, au besoin, son texte. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Lien vers un autre site, dans un nouvel onglet. */
export function link(url: string, className: string, text: string): HTMLAnchorElement {
  const a = el("a", className, text);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
