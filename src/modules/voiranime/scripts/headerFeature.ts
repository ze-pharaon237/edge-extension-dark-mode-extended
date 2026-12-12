// Script de la fonctionnalité En-tête (le reste est en CSS, d'après les attributs posés
// par le script commun) :
//   - loupe : le site ouvre et ferme la recherche (.search-open sur son bouton) ; on
//     place le curseur dans le champ à l'ouverture, Échap ou un clic ailleurs la ferme ;
//   - « caché en descendant » : attribut data-dme-va-header-hidden sur <html> selon le
//     sens du défilement, et hauteur de l'en-tête dans --va-header-h pour le CSS.
import type { FeatureScript, OptionValues } from "../../types";
import { clickWithoutFollowing, whenReady } from "./dom";

const root = document.documentElement;
const HIDDEN_ATTR = "data-dme-va-header-hidden";
const HEIGHT_VAR = "--va-header-h";
/** Défilement minimal (px) avant de cacher ou réafficher : évite les à-coups. */
const SCROLL_STEP = 8;

let running = false;
let hideOnScroll = false;
let lastY = 0;
let resize: ResizeObserver | null = null;

const headerEl = () => document.querySelector<HTMLElement>(".site-header");
const loupeButton = () => document.querySelector<HTMLElement>(".open-search-main-menu");
const isSearchOpen = () => !!loupeButton()?.classList.contains("search-open");

function setHidden(on: boolean): void {
  if (on) root.setAttribute(HIDDEN_ATTR, "");
  else root.removeAttribute(HIDDEN_ATTR);
}

function onScroll(): void {
  if (!hideOnScroll) return;
  const y = window.scrollY;
  if (y <= (headerEl()?.offsetHeight ?? 0)) {
    setHidden(false);
    lastY = y;
    return;
  }
  if (Math.abs(y - lastY) < SCROLL_STEP) return;
  setHidden(y > lastY);
  lastY = y;
}

/** Champ de recherche visible (une seule langue l'est à la fois). */
function visibleInput(): HTMLInputElement | undefined {
  return [...document.querySelectorAll<HTMLInputElement>(".dme-va-search input.orig")].find((i) => i.offsetParent);
}

function onClick(e: MouseEvent): void {
  const target = e.target as Element | null;
  if (target?.closest(".open-search-main-menu")) {
    // Le site bascule l'état pendant ce même clic : on regarde juste après
    setTimeout(() => isSearchOpen() && visibleInput()?.focus());
    return;
  }
  // Clic ailleurs que dans la barre ou les résultats du plugin : on referme
  const loupe = loupeButton();
  if (loupe && isSearchOpen() && target && !target.closest(".main-navigation_wrap, .asp_w.asp_r")) clickWithoutFollowing(loupe);
}

function onKey(e: KeyboardEvent): void {
  const loupe = loupeButton();
  if (e.key !== "Escape" || !loupe || !isSearchOpen()) return;
  clickWithoutFollowing(loupe);
  loupe.focus();
}

function watchHeight(): void {
  const header = headerEl();
  if (!running || !header) return;
  resize = new ResizeObserver(() => root.style.setProperty(HEIGHT_VAR, `${header.offsetHeight}px`));
  resize.observe(header);
}

export const headerFeature: FeatureScript = {
  start(values: OptionValues) {
    hideOnScroll = values.scroll === "hide";
    if (!hideOnScroll) setHidden(false);
    lastY = window.scrollY;
    if (running) return;
    running = true;
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    whenReady(watchHeight);
  },
  stop() {
    if (!running) return;
    running = false;
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey);
    resize?.disconnect();
    resize = null;
    setHidden(false);
    root.style.removeProperty(HEIGHT_VAR);
  },
};
