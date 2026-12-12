// Partie script du thème VoirAnime :
//   - affiches en grande taille : le site déclare des miniatures de 110 px (attribut
//     sizes) alors que son srcset propose jusqu'à 460 px ; on déclare la taille réelle
//     des cartes pour que le navigateur choisisse la bonne image. Quand le srcset n'a
//     que des petites tailles, on essaie l'image d'origine (adresse sans -LxH) : elle
//     n'est ajoutée au srcset que si elle se charge (elle n'existe pas toujours) ;
//   - recherche : les deux champs du site (VF, VOSTFR) sont déplacés dans la barre
//     principale, avec un sélecteur VF | VOSTFR qui n'en affiche qu'un (le CSS masque
//     l'autre d'après l'attribut data-dme-va-search sur <html>) ;
//   - en-tête : attribut data-dme-va-scrolled sur <html> dès que la page défile (le CSS
//     passe alors les barres en fond plein).
// stop() remet tout comme le site l'avait construit.
import type { FeatureScript } from "../../types";
import { eachElement, whenReady } from "./dom";

const root = document.documentElement;

// --- Affiches ---

const POSTER_SIZES = "240px";
/** En dessous de cette largeur, le srcset n'a pas de version assez grande. */
const POSTER_MIN_WIDTH = 300;
const SIZES_BACKUP = "data-dme-sizes";
const SRCSET_BACKUP = "data-dme-srcset";
let stopPosters: (() => void) | null = null;

/** Adresse de l'image d'origine, à partir d'une version redimensionnée (…-110x150.jpg). */
function originalOf(url: string): string | null {
  const original = url.replace(/-\d+x\d+(\.\w+)$/, "$1");
  return original === url ? null : original;
}

function upgradePoster(img: HTMLImageElement): void {
  if (img.hasAttribute(SIZES_BACKUP)) return;
  img.setAttribute(SIZES_BACKUP, img.getAttribute("sizes") ?? "");
  const candidates = img.srcset.split(",").map((c) => c.trim().split(/\s+/));
  const widest = Math.max(...candidates.map(([, w]) => parseInt(w ?? "", 10) || 0));
  const original = candidates[0]?.[0] ? originalOf(candidates[0][0]) : null;
  img.setAttribute("sizes", POSTER_SIZES);
  if (widest < POSTER_MIN_WIDTH && original) {
    const probe = new Image();
    probe.onload = () => {
      // Plus grande que la meilleure version du srcset, et thème toujours actif
      if (probe.naturalWidth <= widest || !img.hasAttribute(SIZES_BACKUP)) return;
      img.setAttribute(SRCSET_BACKUP, img.srcset);
      img.srcset = `${img.srcset}, ${original} ${probe.naturalWidth}w`;
    };
    probe.src = original;
  }
}

function restorePosters(): void {
  document.querySelectorAll<HTMLImageElement>(`img[${SIZES_BACKUP}]`).forEach((img) => {
    const sizes = img.getAttribute(SIZES_BACKUP);
    if (sizes) img.setAttribute("sizes", sizes);
    else img.removeAttribute("sizes");
    img.removeAttribute(SIZES_BACKUP);
    const srcset = img.getAttribute(SRCSET_BACKUP);
    if (srcset !== null) {
      img.srcset = srcset;
      img.removeAttribute(SRCSET_BACKUP);
    }
  });
}

// --- Recherche VF | VOSTFR ---

type Lang = "vf" | "vostfr";
const LANG_ATTR = "data-dme-va-search";
const LANG_KEY = "voiranime.searchLang";
const SWITCH_CLASS = "dme-va-lang";
const SEARCH_CLASS = "dme-va-search";
/** Boîtes de recherche déplacées, et leur place d'origine. */
let moved: { el: Element; parent: Node; next: Node | null }[] = [];

function setLang(lang: Lang): void {
  root.setAttribute(LANG_ATTR, lang);
  document.querySelectorAll<HTMLButtonElement>(`.${SWITCH_CLASS} button`).forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });
}

/** Champ de recherche d'une langue (les deux boîtes du site ne diffèrent que par leur texte d'aide). */
function searchInput(scope: Element, lang: Lang): HTMLInputElement | null {
  const inputs = [...scope.querySelectorAll<HTMLInputElement>("input.orig")];
  return inputs.find((i) => /vostfr/i.test(i.placeholder) === (lang === "vostfr")) ?? null;
}

function switchLang(container: Element, lang: Lang): void {
  const from = searchInput(container, lang === "vf" ? "vostfr" : "vf");
  const to = searchInput(container, lang);
  setLang(lang);
  void chrome.storage.local.set({ [LANG_KEY]: lang });
  if (!to) return;
  // La saisie suit le changement de langue, et la recherche se relance
  if (from && from.value && !to.value) {
    to.value = from.value;
    from.value = "";
    to.dispatchEvent(new Event("input", { bubbles: true }));
    to.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
  }
  to.focus();
}

/** Barre de recherche dans la barre principale : sélecteur + boîtes du site. */
function addSearchBar(): void {
  const nav = document.querySelector(".main-navigation_wrap");
  const boxes = [...document.querySelectorAll(".search-main-menu .asp_w_container")];
  if (!nav || !boxes.length || nav.querySelector(`.${SEARCH_CLASS}`)) return;
  const bar = document.createElement("div");
  bar.className = SEARCH_CLASS;
  bar.append(langSwitch(bar));
  for (const el of boxes) {
    moved.push({ el, parent: el.parentNode!, next: el.nextSibling });
    bar.append(el);
  }
  const menu = nav.querySelector(".main-menu");
  if (menu) menu.after(bar);
  else nav.append(bar);
  setLang((root.getAttribute(LANG_ATTR) as Lang | null) ?? "vostfr");
}

function removeSearchBar(): void {
  for (const { el, parent, next } of moved) parent.insertBefore(el, next && next.parentNode === parent ? next : null);
  moved = [];
  document.querySelectorAll(`.${SEARCH_CLASS}`).forEach((el) => el.remove());
}

function langSwitch(container: Element): HTMLElement {
  const group = document.createElement("div");
  group.className = SWITCH_CLASS;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Langue de la recherche");
  for (const [lang, label] of [["vf", "VF"], ["vostfr", "VOSTFR"]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.lang = lang;
    b.textContent = label;
    b.addEventListener("click", () => switchLang(container, lang));
    group.append(b);
  }
  return group;
}

// --- En-tête au défilement ---

const SCROLLED_ATTR = "data-dme-va-scrolled";

function onScroll(): void {
  if (window.scrollY > 8) root.setAttribute(SCROLLED_ATTR, "");
  else root.removeAttribute(SCROLLED_ATTR);
}

// --- Fonctionnalité ---

let running = false;

export const theme: FeatureScript = {
  start() {
    if (running) return;
    running = true;
    stopPosters = eachElement<HTMLImageElement>(".item-thumb img[srcset]", upgradePoster);
    void chrome.storage.local.get(LANG_KEY).then((v) => {
      if (running) setLang(v[LANG_KEY] === "vf" ? "vf" : "vostfr");
    });
    whenReady(() => {
      if (running) addSearchBar();
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  },
  stop() {
    if (!running) return;
    running = false;
    stopPosters?.();
    stopPosters = null;
    restorePosters();
    removeSearchBar();
    root.removeAttribute(LANG_ATTR);
    window.removeEventListener("scroll", onScroll);
    root.removeAttribute(SCROLLED_ATTR);
  },
};
