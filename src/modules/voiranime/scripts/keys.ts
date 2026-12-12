// Raccourcis clavier (voir ../keys.ts). Écoute en phase de capture sur window, donc avant
// le site (jQuery, sur document) :
//   - un raccourci de l'extension passe avant celui du site (même ← ou →) ;
//   - flèches du site coupées : ← et → ne lui parviennent plus (le défilement horizontal
//     du navigateur reste, rien n'est annulé).
// Rien dans un champ de saisie. Touches tapées dans le lecteur (iframe d'un autre domaine) :
// jamais reçues par la page.
import { createLogger } from "../../../shared/log";
import { isTyping, keyCombo } from "../../../shared/keys";
import type { FeatureScript, OptionValues } from "../../types";
import { toggleCinemaHeader } from "./cinema";
import { clickWithoutFollowing } from "./dom";

const log = createLogger("voiranime");
const SITE_ARROWS = new Set(["ArrowLeft", "ArrowRight"]);

let running = false;
let blockSiteArrows = false;
let bindings: { combo: string; name: string; run: () => boolean }[] = [];

function searchField(): HTMLInputElement | undefined {
  // Champs du plugin de recherche (Ajax Search Pro) : une boîte par langue, une seule visible
  return [...document.querySelectorAll<HTMLInputElement>("input.orig")].find((i) => i.checkVisibility());
}

/** Curseur dans la recherche ; ouvre la loupe d'abord si elle est fermée. */
function focusSearch(): boolean {
  const field = searchField();
  if (field) {
    field.focus();
    field.select();
    return true;
  }
  const loupe = document.querySelector<HTMLElement>(".open-search-main-menu");
  if (!loupe) return false;
  clickWithoutFollowing(loupe);
  // Le site affiche la boîte pendant ce clic ; le champ est visible juste après
  setTimeout(() => searchField()?.focus());
  return true;
}

/** Autre version (bouton ajouté par la fonctionnalité VF / VOSTFR, s'il est là). */
function openOtherVersion(): boolean {
  const a = document.querySelector<HTMLAnchorElement>("a.dme-va-version");
  a?.click();
  return !!a;
}

function onKey(e: KeyboardEvent): void {
  if (e.isComposing || isTyping(e.target)) return;
  const combo = keyCombo(e);
  const binding = combo ? bindings.find((b) => b.combo === combo) : undefined;
  if (binding) {
    // Le site ne voit pas un raccourci de l'extension, même sans effet ici
    e.stopImmediatePropagation();
    if (e.type === "keydown" && !e.repeat && binding.run()) {
      e.preventDefault();
      log.debug(`raccourci ${combo} :`, binding.name);
    }
    return;
  }
  if (blockSiteArrows && SITE_ARROWS.has(e.key)) e.stopImmediatePropagation();
}

const EVENTS = ["keydown", "keyup"] as const;

export const keysFeature: FeatureScript = {
  start(values: OptionValues) {
    blockSiteArrows = values.siteArrows === false;
    bindings = [
      { combo: String(values.versions), name: "VF / VOSTFR", run: openOtherVersion },
      { combo: String(values.search), name: "recherche", run: focusSearch },
      { combo: String(values.cinema), name: "en-tête (mode cinéma)", run: toggleCinemaHeader },
    ].filter((b) => b.combo);
    if (running) return;
    running = true;
    for (const type of EVENTS) window.addEventListener(type, onKey, true);
  },
  stop() {
    if (!running) return;
    running = false;
    for (const type of EVENTS) window.removeEventListener(type, onKey, true);
    bindings = [];
    blockSiteArrows = false;
  },
};
