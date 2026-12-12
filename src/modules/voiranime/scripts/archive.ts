// Pages de liste :
//   - archives (genre, année…) : le titre de la page et le nombre de résultats sont
//     déplacés dans le bandeau du haut (fil d'Ariane du site) ; en fond du bandeau, un
//     mur d'affiches (<div class="dme-va-wall">, copies décoratives des affiches de la
//     liste) ; le genre courant est repéré dans le bloc des genres (data-dme-current) ;
//   - recherche : le formulaire avancé est ouvert d'office quand la recherche est vide
//     (lien « RECHERCHE AV » du menu). Le bouton « Advanced » du site le replie.
import { Mover } from "./dom";

const WALL_CLASS = "dme-va-wall";
const CURRENT_ATTR = "data-dme-current";
/** Nombre d'affiches du mur (la liste en compte 10 par page). */
const WALL_SIZE = 10;

const mover = new Mover();
let openedAdvanced: { panel: Element; button: Element | null } | null = null;

/** Chemin sans la pagination : /anime-genre/action/page/2/ -> /anime-genre/action/ */
function basePath(path: string): string {
  return path.replace(/page\/\d+\/?$/, "");
}

function buildWall(hero: Element): void {
  const posters = [...document.querySelectorAll<HTMLImageElement>(".page-content-listing .item-thumb img")];
  if (!posters.length) return;
  const wall = document.createElement("div");
  wall.className = WALL_CLASS;
  wall.setAttribute("aria-hidden", "true");
  for (const poster of posters.slice(0, WALL_SIZE)) {
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    if (poster.srcset) {
      img.srcset = poster.srcset;
      img.sizes = "240px";
    }
    img.src = poster.src;
    wall.append(img);
  }
  hero.prepend(wall);
}

function markCurrentGenre(hero: Element): void {
  const here = basePath(location.pathname);
  hero.querySelectorAll<HTMLAnchorElement>(".c-genres-block a[href]").forEach((a) => {
    if (basePath(new URL(a.href).pathname) === here) a.setAttribute(CURRENT_ATTR, "");
  });
}

function startArchiveHero(): void {
  const hero = document.querySelector(".site-content > .c-breadcrumb-wrapper");
  const slot = hero?.querySelector(".c-breadcrumb");
  if (!hero || !slot?.parentNode) return;
  const title = document.querySelector(".c-page > .entry-header");
  const count = document.querySelector(".c-page__content .tab-wrap .c-blog__heading > .h4");
  // Ordre dans le bandeau : fil d'Ariane, titre, nombre de résultats, genres
  const after = slot.nextSibling;
  if (title) mover.move(title, slot.parentNode, after);
  if (count) mover.move(count, slot.parentNode, after);
  buildWall(hero);
  markCurrentGenre(hero);
}

function openAdvancedSearch(): void {
  if (!document.body.classList.contains("search")) return;
  if (new URLSearchParams(location.search).get("s")) return;
  const panel = document.querySelector("#search-advanced.collapse:not(.show)");
  if (!panel) return;
  const button = document.querySelector('[data-target="#search-advanced"]');
  panel.classList.add("show");
  button?.classList.remove("collapsed");
  button?.setAttribute("aria-expanded", "true");
  openedAdvanced = { panel, button };
}

/** À appeler quand le DOM est prêt. */
export function startListPages(): void {
  startArchiveHero();
  openAdvancedSearch();
}

export function stopListPages(): void {
  document.querySelectorAll(`.${WALL_CLASS}`).forEach((el) => el.remove());
  document.querySelectorAll(`[${CURRENT_ATTR}]`).forEach((el) => el.removeAttribute(CURRENT_ATTR));
  mover.restore();
  // Rendu comme le site l'avait construit, sauf si l'utilisateur l'a replié entre-temps
  if (openedAdvanced?.panel.classList.contains("show")) {
    openedAdvanced.panel.classList.remove("show");
    openedAdvanced.button?.classList.add("collapsed");
    openedAdvanced.button?.setAttribute("aria-expanded", "false");
  }
  openedAdvanced = null;
}
