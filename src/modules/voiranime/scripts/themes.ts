// Génériques d'ouverture et de fin sur la fiche (voir ../themes.ts) :
//   - l'anime est celui d'Infos anime (lookup.ts) ; il lui faut un identifiant MAL ;
//   - page MyAnimeList lue par le service worker (une lecture pour toutes les
//     fonctionnalités), génériques mis en cache par identifiant MAL ;
//   - deux colonnes, Ouverture et Fin : numéro, titre, artiste, épisodes, liens d'écoute.
//     Trois par colonne, textes longs coupés (deux lignes, en entier au survol) ;
//     « Afficher tout » déplie le reste et les textes ;
//   - chargement automatique, ou bouton ; ce qui est en cache s'affiche sans requête ;
//   - placement : après la liste des épisodes et les personnages.
import { cacheGet } from "../../../shared/cache";
import { createLogger } from "../../../shared/log";
import type { FeatureScript, OptionValues } from "../../types";
import type { AniInfo } from "../animeinfo";
import { LONG_TTL } from "../cast";
import { isThemes, type Song, type Themes } from "../themes";
import { el, link, whenReady } from "./dom";
import { button, placeAfterEpisodes, sectionHeading } from "./extras";
import {
  DEFAULT_LOOKUP_TTL,
  animeEntry,
  cachedEntry,
  confirmedInfo,
  currentPage,
  malPage,
  onAnimeConfirmed,
  save,
  type PageData,
} from "./lookup";

const log = createLogger("voiranime");
const BLOCK = "dme-va-themes";
/** Génériques visibles par colonne avant « Afficher tout ». */
const FOLDED = 3;

type View =
  | { kind: "button"; busy: boolean }
  | { kind: "message"; text: string; retry: boolean }
  | { kind: "themes"; idMal: number; themes: Themes };

let running = false;
let controller: AbortController | null = null;
let values: OptionValues = {};
let valuesKey = "";
let view: View | null = null;
let pending: PageData | null = null;
let open = false;
let section: HTMLElement | null = null;
let unsubscribe: (() => void) | null = null;

// Clé : la catégorie du cache affichée dans les options (module.ts) en dépend
const themesKey = (idMal: number) => `voiranime:themes:${idMal}`;

/** Génériques d'un anime : cache, sinon page MAL (si permis). */
async function themesView(info: AniInfo, fetchIfMissing: boolean): Promise<View | null> {
  const idMal = info.idMal;
  if (!idMal) return null;
  const cached = await cacheGet<unknown>(themesKey(idMal));
  if (isThemes(cached)) return { kind: "themes", idMal, themes: cached };
  if (!fetchIfMissing) return null;
  const reply = await malPage(idMal);
  if (reply?.ok) {
    await save(themesKey(idMal), reply.themes, LONG_TTL[String(values.ttl)] ?? 0);
    return { kind: "themes", idMal, themes: reply.themes };
  }
  if (reply?.reason === "access") return { kind: "message", text: "Accès à myanimelist.net à autoriser dans les options de l'extension.", retry: false };
  throw new Error(`MyAnimeList : ${reply?.reason ?? "pas de réponse"}`);
}

async function load(data: PageData, signal: AbortSignal, clicked: boolean): Promise<void> {
  try {
    const { entry, choice } = await animeEntry(data, DEFAULT_LOOKUP_TTL);
    const info = confirmedInfo(entry, choice);
    if (signal.aborted) return;
    if (!info?.idMal) {
      const text =
        entry.kind === "close" && !info ? "Anime à confirmer dans les infos de la fiche (« Est-ce … ? »)." : "Introuvable sur MyAnimeList.";
      return show(clicked ? { kind: "message", text, retry: false } : null);
    }
    const next = await themesView(info, true);
    if (!signal.aborted) show(next);
  } catch (e) {
    if (signal.aborted) return;
    log.debug("génériques indisponibles :", e);
    show(clicked ? { kind: "message", text: "Génériques indisponibles pour l'instant.", retry: true } : null);
  }
}

async function run(signal: AbortSignal): Promise<void> {
  const data = currentPage();
  if (!data) return show(null);
  pending = data;
  const { entry, choice } = await cachedEntry(data.slug);
  const info = confirmedInfo(entry, choice);
  const fromCache = info ? await themesView(info, false) : null;
  if (signal.aborted) return;
  if (fromCache) return show(fromCache);
  if (values.load === "button") return show({ kind: "button", busy: false });
  return load(data, signal, false);
}

function onLoadClick(): void {
  if (!pending || !controller) return;
  show({ kind: "button", busy: true });
  void load(pending, controller.signal, true);
}

// --- Affichage ---

function song(s: Song): HTMLElement {
  const li = el("li", `${BLOCK}-song`);
  if (s.index) li.append(el("span", `${BLOCK}-num`, String(s.index)));
  const text = el("span", `${BLOCK}-text`);
  text.append(el("span", `${BLOCK}-title`, s.title));
  if (s.artist) text.append(el("span", `${BLOCK}-artist`, s.artist));
  text.title = [s.title, s.artist].filter(Boolean).join(" — ");
  li.append(text);
  if (s.episodes) li.append(el("span", `${BLOCK}-eps`, s.episodes));
  if (values.links === true && s.links.length) {
    const links = el("span", `${BLOCK}-links`);
    for (const l of s.links) links.append(link(l.url, `${BLOCK}-link`, l.site));
    li.append(links);
  }
  return li;
}

function column(label: string, songs: Song[]): HTMLElement | null {
  if (!songs.length) return null;
  const col = el("div", `${BLOCK}-col`);
  const ol = el("ol", `${BLOCK}-list`);
  ol.append(...(open ? songs : songs.slice(0, FOLDED)).map(song));
  col.append(el("h3", `${BLOCK}-label`, label), ol);
  return col;
}

function body(v: View): HTMLElement[] {
  switch (v.kind) {
    case "button":
      return [button(`${BLOCK}-load`, v.busy ? "Chargement…" : "Charger les génériques", onLoadClick, { primary: true, disabled: v.busy })];
    case "message": {
      const p = el("p", `${BLOCK}-note`, v.text);
      if (v.retry) p.append(" ", button(`${BLOCK}-retry`, "Réessayer", onLoadClick));
      return [p];
    }
    case "themes": {
      const { op, ed } = v.themes;
      const cols = el("div", `${BLOCK}-cols`);
      cols.toggleAttribute("data-open", open);
      cols.append(...[column("Ouverture", op), column("Fin", ed)].filter((c): c is HTMLElement => !!c));
      const out: HTMLElement[] = [cols];
      if (op.length > FOLDED || ed.length > FOLDED) {
        const total = op.length + ed.length;
        const label = open ? "Réduire" : `Afficher tout (${total})`;
        out.push(
          button(`${BLOCK}-toggle`, label, () => {
            open = !open;
            render();
          }),
        );
      }
      return out;
    }
  }
}

function show(next: View | null): void {
  view = next;
  render();
}

function render(): void {
  const v = view;
  if (!running || !v || (v.kind === "themes" && !v.themes.op.length && !v.themes.ed.length)) {
    section?.remove();
    section = null;
    return;
  }
  if (!section) {
    section = el("section", BLOCK);
    section.setAttribute("aria-label", "Génériques");
  }
  const mal = v.kind === "themes" ? link(`https://myanimelist.net/anime/${v.idMal}`, `${BLOCK}-src`, "MyAnimeList ↗") : null;
  section.replaceChildren(sectionHeading("Génériques", mal), ...body(v));
  if (!section.isConnected && !placeAfterEpisodes(section, "themes")) section = null;
}

function restart(): void {
  controller?.abort();
  const ctrl = new AbortController();
  controller = ctrl;
  pending = null;
  open = false;
  whenReady(() => {
    if (!ctrl.signal.aborted) void run(ctrl.signal);
  });
}

export const themesFeature: FeatureScript = {
  start(next) {
    const key = JSON.stringify(next);
    if (running && key === valuesKey) return;
    values = next;
    valuesKey = key;
    running = true;
    unsubscribe ??= onAnimeConfirmed(() => {
      if (running) restart();
    });
    restart();
  },
  stop() {
    if (!running) return;
    running = false;
    controller?.abort();
    controller = null;
    pending = null;
    valuesKey = "";
    unsubscribe?.();
    unsubscribe = null;
    show(null);
  },
};
