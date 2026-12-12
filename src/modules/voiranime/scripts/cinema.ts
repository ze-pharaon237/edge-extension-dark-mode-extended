// Mode cinéma (voir ../cinema.ts). Plein écran : seulement le mode d'affichage du
// navigateur (display-mode: fullscreen, F11), jamais la taille de la fenêtre.
// Attributs sur <html>, lus par css/cinema.css :
//   data-dme-va-cinema="hidden" | "shown"  en plein écran, en-tête masqué ou affiché ;
//   data-dme-va-cinema-peek                 en-tête apparu (souris en haut de l'écran).
// L'en-tête affiché au raccourci ne l'est que pour cette page et ce plein écran.
import type { FeatureScript, OptionValues } from "../../types";
import { whenReady } from "./dom";

const root = document.documentElement;
export const CINEMA_ATTR = "data-dme-va-cinema";
const PEEK_ATTR = "data-dme-va-cinema-peek";
const ZONE_CLASS = "dme-va-cinema-zone";
/** Délai avant de remasquer l'en-tête quand la souris quitte la bande du haut sans y entrer. */
const LEAVE_DELAY = 300;

const fullscreen = matchMedia("(display-mode: fullscreen)");

let running = false;
let peekEnabled = true;
let shown = false;
let zone: HTMLElement | null = null;
let header: HTMLElement | null = null;
let leaveTimer: ReturnType<typeof setTimeout> | undefined;

const active = () => running && fullscreen.matches;

function setPeek(on: boolean): void {
  clearTimeout(leaveTimer);
  if (on) root.setAttribute(PEEK_ATTR, "");
  else root.removeAttribute(PEEK_ATTR);
}

function onZoneEnter(): void {
  setPeek(true);
}

function onZoneLeave(): void {
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(() => {
    if (!header?.matches(":hover")) setPeek(false);
  }, LEAVE_DELAY);
}

function onHeaderLeave(): void {
  if (root.hasAttribute(PEEK_ATTR)) setPeek(false);
}

/** Bande invisible en haut de l'écran : la souris y fait apparaître l'en-tête. */
function setZone(on: boolean): void {
  if (on && !zone && document.body) {
    zone = document.createElement("div");
    zone.className = ZONE_CLASS;
    zone.setAttribute("aria-hidden", "true");
    zone.addEventListener("mouseenter", onZoneEnter);
    zone.addEventListener("mouseleave", onZoneLeave);
    document.body.append(zone);
  } else if (!on && zone) {
    zone.remove();
    zone = null;
  }
}

function render(): void {
  if (!active()) {
    root.removeAttribute(CINEMA_ATTR);
    setPeek(false);
    setZone(false);
    return;
  }
  root.setAttribute(CINEMA_ATTR, shown ? "shown" : "hidden");
  if (shown) setPeek(false);
  setZone(peekEnabled && !shown);
}

function onFullscreenChange(): void {
  // Chaque passage en plein écran repart en-tête masqué
  shown = false;
  render();
}

/** Raccourci : affiche ou masque l'en-tête. Faux hors plein écran (la touche reste au site). */
export function toggleCinemaHeader(): boolean {
  if (!active()) return false;
  shown = !shown;
  render();
  return true;
}

export const cinemaFeature: FeatureScript = {
  start(values: OptionValues) {
    peekEnabled = values.peek !== false;
    if (!running) {
      running = true;
      shown = false;
      fullscreen.addEventListener("change", onFullscreenChange);
      whenReady(() => {
        if (!running) return;
        header = document.querySelector<HTMLElement>(".site-header");
        header?.addEventListener("mouseleave", onHeaderLeave);
        render();
      });
    }
    render();
  },
  stop() {
    if (!running) return;
    running = false;
    fullscreen.removeEventListener("change", onFullscreenChange);
    header?.removeEventListener("mouseleave", onHeaderLeave);
    header = null;
    render();
  },
};
