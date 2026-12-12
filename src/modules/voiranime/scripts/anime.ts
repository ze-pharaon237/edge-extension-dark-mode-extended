// Fiche anime :
//   - champs d'information repérés par leur intitulé (attribut data-dme-va-field) pour
//     que le CSS les place : note, type, statut, studios, date, genres, titres
//     alternatifs ;
//   - synopsis (et son titre) déplacés à côté de l'affiche ; un clic le déplie
//     (attribut data-dme-open) ;
//   - fond de l'en-tête de fiche : l'affiche (variable CSS --dme-va-backdrop) ;
//   - fenêtre de la bande-annonce déplacée dans <body> (elle est dans le lien de
//     l'affiche : un clic dedans ouvrait la fiche, et elle passait sous l'en-tête) ;
//   - épisodes du premier au dernier (le site les liste du plus récent au plus ancien) :
//     les éléments de la liste sont remis dans l'autre sens ; le bouton ⇅ du site
//     inverse toujours l'ordre ;
//   - épisodes : le numéro, en fin de texte (« Titre - 10 VOSTFR - 10 »), est isolé dans
//     un <span class="dme-va-ep"> pour être affiché en grand. Le texte reste identique.
import { eachElement, Mover } from "./dom";

const FIELD_ATTR = "data-dme-va-field";
const OPEN_ATTR = "data-dme-open";
const BACKDROP_VAR = "--dme-va-backdrop";
const EP_CLASS = "dme-va-ep";
const REVERSED_ATTR = "data-dme-reversed";

/** Intitulé du site (en minuscules) -> champ. */
const FIELDS: Record<string, string> = {
  native: "native",
  romaji: "romaji",
  english: "english",
  note: "rating",
  type: "type",
  status: "status",
  studios: "studios",
  "start date": "start",
  "genre(s)": "genres",
};

const mover = new Mover();
let stopEpisodes: (() => void) | null = null;
let stopOrder: (() => void) | null = null;
let backdrop: { profile: HTMLElement; img: HTMLImageElement; set: () => void } | null = null;

function tagFields(): void {
  document.querySelectorAll(".summary_content .post-content_item").forEach((item) => {
    const label = item.querySelector(".summary-heading")?.textContent?.trim().toLowerCase() ?? "";
    item.setAttribute(FIELD_ATTR, FIELDS[label] ?? "other");
  });
}

function toggleSynopsis(e: Event): void {
  const desc = e.currentTarget as HTMLElement;
  if ((e.target as Element).closest("a")) return;
  desc.toggleAttribute(OPEN_ATTR);
}

function moveSynopsis(): void {
  const wrap = document.querySelector(".summary_content_wrap");
  const desc = document.querySelector<HTMLElement>(".c-page__content .description-summary");
  if (!wrap || !desc) return;
  const heading = desc.previousElementSibling;
  if (heading?.matches(".c-blog__heading")) mover.move(heading, wrap);
  mover.move(desc, wrap);
  desc.addEventListener("click", toggleSynopsis);
}

function startBackdrop(): void {
  const profile = document.querySelector<HTMLElement>(".profile-manga");
  const img = document.querySelector<HTMLImageElement>(".summary_image img");
  if (!profile || !img) return;
  const set = () => {
    const src = img.currentSrc || img.src;
    if (src) profile.style.setProperty(BACKDROP_VAR, `url("${src.replace(/"/g, "%22")}")`);
  };
  img.addEventListener("load", set);
  if (img.complete) set();
  backdrop = { profile, img, set };
}

function wrapEpisode(a: HTMLAnchorElement): void {
  if (a.querySelector(`.${EP_CLASS}`)) return;
  const text = [...a.childNodes].reverse().find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  const m = text && /^([\s\S]*\s-\s)(\S+)(\s*)$/.exec(text.textContent ?? "");
  if (!text || !m) return;
  text.textContent = m[1]!;
  const span = document.createElement("span");
  span.className = EP_CLASS;
  span.textContent = m[2]!;
  (text as ChildNode).after(span);
  if (m[3]) span.after(m[3]);
}

/** Inverse l'ordre des éléments d'une liste (sert aussi à rétablir l'ordre du site). */
function reverseList(list: Element): void {
  for (const li of [...list.children].reverse()) list.append(li);
}

function ascending(list: Element): void {
  if (list.hasAttribute(REVERSED_ATTR)) return;
  list.setAttribute(REVERSED_ATTR, "");
  reverseList(list);
}

function unwrapEpisodes(): void {
  document.querySelectorAll(`.${EP_CLASS}`).forEach((span) => {
    const parent = span.parentNode;
    span.replaceWith(span.textContent ?? "");
    parent?.normalize();
  });
}

/** À appeler quand le DOM est prêt. */
export function startAnimePage(): void {
  if (!document.querySelector(".profile-manga")) return;
  tagFields();
  moveSynopsis();
  startBackdrop();
  const trailer = document.querySelector("#trailer.modal");
  if (trailer) mover.move(trailer, document.body);
  stopOrder = eachElement("ul.main.version-chap", ascending);
  stopEpisodes = eachElement<HTMLAnchorElement>("li.wp-manga-chapter > a", wrapEpisode);
}

export function stopAnimePage(): void {
  stopEpisodes?.();
  stopEpisodes = null;
  stopOrder?.();
  stopOrder = null;
  document.querySelectorAll(`[${REVERSED_ATTR}]`).forEach((list) => {
    list.removeAttribute(REVERSED_ATTR);
    reverseList(list);
  });
  unwrapEpisodes();
  document.querySelectorAll(".description-summary").forEach((el) => {
    el.removeEventListener("click", toggleSynopsis);
    el.removeAttribute(OPEN_ATTR);
  });
  mover.restore();
  document.querySelectorAll(`[${FIELD_ATTR}]`).forEach((el) => el.removeAttribute(FIELD_ATTR));
  if (backdrop) {
    backdrop.img.removeEventListener("load", backdrop.set);
    backdrop.profile.style.removeProperty(BACKDROP_VAR);
    backdrop = null;
  }
}
