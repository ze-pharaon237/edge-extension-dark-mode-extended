// En-tête : attribut data-dme-va-scrolled sur <html> dès que la page défile (le CSS
// passe alors les barres en fond plein).
const root = document.documentElement;
const SCROLLED_ATTR = "data-dme-va-scrolled";

function onScroll(): void {
  if (window.scrollY > 8) root.setAttribute(SCROLLED_ATTR, "");
  else root.removeAttribute(SCROLLED_ATTR);
}

export function startHeader(): void {
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

export function stopHeader(): void {
  window.removeEventListener("scroll", onScroll);
  root.removeAttribute(SCROLLED_ATTR);
}
