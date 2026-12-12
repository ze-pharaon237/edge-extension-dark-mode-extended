// Affiches en grande taille. Le site déclare des miniatures (attribut sizes : 110 px
// sur l'accueil, 193 px sur la fiche) alors que son srcset propose souvent bien plus
// grand ; on déclare la taille réelle d'affichage pour que le navigateur choisisse la
// bonne image. Quand le srcset n'a que des petites tailles, on essaie l'image d'origine
// (adresse sans -LxH) : elle n'est ajoutée au srcset que si elle se charge et qu'elle
// est plus grande (elle n'existe pas toujours).
import { eachElement } from "./dom";

/** Affiches du site -> taille d'affichage maximale (px CSS). */
const POSTERS: [selector: string, sizes: string][] = [
  [".item-thumb img[srcset]", "320px"],
  [".summary_image img[srcset]", "420px"],
  [".tab-thumb img[srcset]", "240px"],
];
/** En dessous de cette largeur, le srcset n'a pas de version assez grande. */
const MIN_WIDTH = 300;
const SIZES_BACKUP = "data-dme-sizes";
const SRCSET_BACKUP = "data-dme-srcset";

let stops: (() => void)[] = [];

/** Adresse de l'image d'origine, à partir d'une version redimensionnée (…-110x150.jpg). */
function originalOf(url: string): string | null {
  const original = url.replace(/-\d+x\d+(\.\w+)$/, "$1");
  return original === url ? null : original;
}

function upgrade(img: HTMLImageElement, sizes: string): void {
  if (img.hasAttribute(SIZES_BACKUP)) return;
  img.setAttribute(SIZES_BACKUP, img.getAttribute("sizes") ?? "");
  img.setAttribute("sizes", sizes);
  const candidates = img.srcset.split(",").map((c) => c.trim().split(/\s+/));
  const widest = Math.max(...candidates.map(([, w]) => parseInt(w ?? "", 10) || 0));
  const original = candidates[0]?.[0] ? originalOf(candidates[0][0]) : null;
  if (widest >= MIN_WIDTH || !original) return;
  const probe = new Image();
  probe.onload = () => {
    // Plus grande que la meilleure version du srcset, et thème toujours actif
    if (probe.naturalWidth <= widest || !img.hasAttribute(SIZES_BACKUP)) return;
    img.setAttribute(SRCSET_BACKUP, img.srcset);
    img.srcset = `${img.srcset}, ${original} ${probe.naturalWidth}w`;
  };
  probe.src = original;
}

export function startPosters(): void {
  stops = POSTERS.map(([selector, sizes]) => eachElement<HTMLImageElement>(selector, (img) => upgrade(img, sizes)));
}

export function stopPosters(): void {
  for (const stop of stops) stop();
  stops = [];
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
