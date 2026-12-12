// Recherche : les deux boîtes du site (VF, VOSTFR) sont déplacées dans la barre
// principale, avec un sélecteur VF | VOSTFR qui n'en affiche qu'une (le CSS masque
// l'autre d'après l'attribut data-dme-va-search sur <html>). Le choix est mémorisé.
import { Mover } from "./dom";

type Lang = "vf" | "vostfr";
const root = document.documentElement;
const LANG_ATTR = "data-dme-va-search";
const LANG_KEY = "voiranime.searchLang";
const SWITCH_CLASS = "dme-va-lang";
const SEARCH_CLASS = "dme-va-search";
const mover = new Mover();

function setLang(lang: Lang): void {
  root.setAttribute(LANG_ATTR, lang);
  document.querySelectorAll<HTMLButtonElement>(`.${SWITCH_CLASS} button`).forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });
}

/** Champ de recherche d'une langue (les deux boîtes ne diffèrent que par leur texte d'aide). */
function searchInput(scope: Element, lang: Lang): HTMLInputElement | null {
  const inputs = [...scope.querySelectorAll<HTMLInputElement>("input.orig")];
  return inputs.find((i) => /vostfr/i.test(i.placeholder) === (lang === "vostfr")) ?? null;
}

function switchLang(bar: Element, lang: Lang): void {
  const from = searchInput(bar, lang === "vf" ? "vostfr" : "vf");
  const to = searchInput(bar, lang);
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

function langSwitch(bar: Element): HTMLElement {
  const group = document.createElement("div");
  group.className = SWITCH_CLASS;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Langue de la recherche");
  for (const [lang, label] of [["vf", "VF"], ["vostfr", "VOSTFR"]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.lang = lang;
    b.textContent = label;
    b.addEventListener("click", () => switchLang(bar, lang));
    group.append(b);
  }
  return group;
}

/** À appeler dès le démarrage : langue mémorisée (VOSTFR par défaut). */
export function loadSearchLang(isRunning: () => boolean): void {
  void chrome.storage.local.get(LANG_KEY).then((v) => {
    if (isRunning()) setLang(v[LANG_KEY] === "vf" ? "vf" : "vostfr");
  });
}

/** À appeler quand le DOM est prêt. */
export function addSearchBar(): void {
  const nav = document.querySelector(".main-navigation_wrap");
  const boxes = [...document.querySelectorAll(".search-main-menu .asp_w_container")];
  if (!nav || !boxes.length || nav.querySelector(`.${SEARCH_CLASS}`)) return;
  const bar = document.createElement("div");
  bar.className = SEARCH_CLASS;
  bar.append(langSwitch(bar));
  for (const el of boxes) mover.move(el, bar);
  const menu = nav.querySelector(".main-menu");
  if (menu) menu.after(bar);
  else nav.append(bar);
  setLang((root.getAttribute(LANG_ATTR) as Lang | null) ?? "vostfr");
}

export function removeSearchBar(): void {
  mover.restore();
  document.querySelectorAll(`.${SEARCH_CLASS}`).forEach((el) => el.remove());
  root.removeAttribute(LANG_ATTR);
}
