// En-tête :
//   - attribut data-dme-va-scrolled sur <html> dès que la page défile (le CSS passe
//     alors les barres en fond plein) ;
//   - menu ajusté à sa place : quand ses liens ne tiennent pas sur une ligne (largeur du
//     contenu limitée, écran moyen), texte et espacements réduits ensemble en redéfinissant
//     l'unité fluide (--va-u) sur le menu, jusqu'à MIN_SCALE ; au-delà, il passe sur deux
//     lignes, comme avant. Recalculé quand la place du menu change.
import { whenReady } from "./dom";

const root = document.documentElement;
const SCROLLED_ATTR = "data-dme-va-scrolled";
/** Réduction maximale du menu (texte encore lisible). */
const MIN_SCALE = 0.6;

let running = false;
let menuObserver: ResizeObserver | null = null;
let fitted: HTMLElement | null = null;

function onScroll(): void {
  if (window.scrollY > 8) root.setAttribute(SCROLLED_ATTR, "");
  else root.removeAttribute(SCROLLED_ATTR);
}

/**
 * Échelle du menu : largeur disponible / largeur voulue sur une ligne. La place du menu
 * ne dépend pas de son contenu (flex: 1, min-width: 0) : pas de boucle avec l'observateur.
 */
function fitMenu(menu: HTMLElement, navbar: HTMLElement): void {
  navbar.style.removeProperty("--va-u");
  const available = menu.clientWidth;
  if (!available) return; // menu masqué (écran étroit : menu latéral)
  navbar.style.flexWrap = "nowrap";
  const natural = navbar.scrollWidth;
  navbar.style.removeProperty("flex-wrap");
  if (natural <= available) return;
  const scale = Math.max(MIN_SCALE, Math.floor((available / natural) * 1000) / 1000);
  navbar.style.setProperty("--va-u", `calc(var(--va-u-base) * ${scale})`);
}

function startMenuFit(): void {
  const menu = document.querySelector<HTMLElement>(".main-navigation_wrap .main-menu");
  const navbar = menu?.querySelector<HTMLElement>(".main-navbar");
  if (!running || !menu || !navbar) return;
  fitted = navbar;
  menuObserver = new ResizeObserver(() => fitMenu(menu, navbar));
  menuObserver.observe(menu);
}

export function startHeader(): void {
  if (running) return;
  running = true;
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  whenReady(startMenuFit);
}

export function stopHeader(): void {
  if (!running) return;
  running = false;
  window.removeEventListener("scroll", onScroll);
  root.removeAttribute(SCROLLED_ATTR);
  menuObserver?.disconnect();
  menuObserver = null;
  fitted?.style.removeProperty("--va-u");
  fitted = null;
}
