// Bouton « retour en haut » (voir ../totop.ts) : ajouté à la page, visible (attribut
// data-visible) une fois la page défilée d'environ un écran. Défilement doux, sauf en
// mouvement réduit.
import type { FeatureScript } from "../../types";
import { whenReady } from "./dom";

const BUTTON_CLASS = "dme-va-totop";
/** Part de la hauteur de la fenêtre à défiler avant d'afficher le bouton. */
const SHOW_AFTER = 0.8;

let running = false;
let button: HTMLButtonElement | null = null;
let frame = 0;

function update(): void {
  frame = 0;
  button?.toggleAttribute("data-visible", window.scrollY > window.innerHeight * SHOW_AFTER);
}

function onScroll(): void {
  if (!frame) frame = requestAnimationFrame(update);
}

function create(): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = BUTTON_CLASS;
  b.title = "Retour en haut";
  b.setAttribute("aria-label", "Retour en haut");
  // Chevron vers le haut (dessiné ici : pas de ressource externe)
  b.innerHTML =
    '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.addEventListener("click", () => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    b.blur();
  });
  return b;
}

export const totopFeature: FeatureScript = {
  start() {
    if (running) return;
    running = true;
    whenReady(() => {
      if (!running || button) return;
      button = create();
      document.body.append(button);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
      update();
    });
  },
  stop() {
    if (!running) return;
    running = false;
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    button?.remove();
    button = null;
  },
};
