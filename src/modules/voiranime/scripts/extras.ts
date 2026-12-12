// Blocs ajoutés après la liste des épisodes de la fiche (Personnages, Génériques) :
// placement dans un ordre fixe quel que soit l'ordre d'arrivée, titre de section comme
// celui de la liste des épisodes, bouton.
import { el } from "./dom";

/** Ordre des blocs sous la liste des épisodes. */
const SLOTS = ["cast", "themes"];
const SLOT_ATTR = "data-dme-va-slot";

/** Place `node` après la liste des épisodes, à son rang parmi les autres blocs. Faux sans liste. */
export function placeAfterEpisodes(node: HTMLElement, slot: string): boolean {
  const listing = document.querySelector(".c-page__content .page-content-listing.single-page");
  if (!listing) return false;
  node.setAttribute(SLOT_ATTR, slot);
  const rank = SLOTS.indexOf(slot);
  let after: Element = listing;
  for (let n = listing.nextElementSibling; n && n.hasAttribute(SLOT_ATTR); n = n.nextElementSibling) {
    if (SLOTS.indexOf(n.getAttribute(SLOT_ATTR)!) > rank) break;
    if (n !== node) after = n;
  }
  after.after(node);
  return true;
}

/** Titre de section, comme « Liste d'épisodes » (mêmes classes, même icône). */
export function sectionHeading(text: string, extra?: HTMLElement | null): HTMLElement {
  const head = el("div", "c-blog__heading style-2 font-heading dme-va-heading");
  const h2 = el("h2", "h4");
  h2.append(el("i", "icon ion-ios-star"), text);
  head.append(h2);
  if (extra) head.append(extra);
  return head;
}

export function button(className: string, text: string, onClick: () => void, opts: { primary?: boolean; disabled?: boolean } = {}): HTMLButtonElement {
  const b = el("button", `dme-va-btn ${className}${opts.primary ? " dme-va-btn-primary" : ""}`, text);
  b.type = "button";
  b.disabled = !!opts.disabled;
  b.addEventListener("click", onClick);
  return b;
}
