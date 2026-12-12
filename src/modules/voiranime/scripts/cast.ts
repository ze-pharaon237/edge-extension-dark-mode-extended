// Personnages et doubleurs sur la fiche (voir ../cast.ts) :
//   - l'anime est celui d'Infos anime (lookup.ts : même cache, recherche partagée) ;
//     une simple proposition attend d'être confirmée dans Infos anime ;
//   - au chargement, la source et la langue des réglages ; dans l'en-tête du bloc, une
//     bascule MyAnimeList · AniList et un choix de langue (celles de l'anime) changent
//     l'affichage sans toucher aux réglages. Les deux sources restent en mémoire ;
//   - MyAnimeList : la page de l'anime (10 personnages, japonais) ; la page « characters »
//     (tous, toutes langues) n'est lue qu'à la demande : « Autres langues… », « Voir
//     plus », ou langue par défaut autre que le japonais. Le choix de langue se met
//     alors à jour. Sans identifiant MAL : AniList seulement ;
//   - AniList : 25 personnages par requête (toutes langues), « Voir plus » lit la suite ;
//   - cache par anime et source, allégé : doubleurs de la langue par défaut et du
//     japonais. Une autre langue choisie sur la fiche relit la source si besoin ;
//   - cartes : personnage devant, doubleur derrière ; retournées au survol (souris) ou au
//     clic / Entrée (retenu jusqu'au clic suivant). Squelette pendant le chargement ;
//   - chargement automatique, ou bouton ; ce qui est en cache s'affiche sans requête.
//     En automatique, un échec au premier chargement n'affiche rien ; après un clic (ou
//     dans le bloc), un message et « Réessayer » ;
//   - placement : après la liste des épisodes, avant les génériques.
import { cacheGet } from "../../../shared/cache";
import { createLogger } from "../../../shared/log";
import { castKey } from "../cacheKeys";
import type { FeatureScript, OptionValues } from "../../types";
import type { AniInfo } from "../animeinfo";
import {
  ANILIST_CAST,
  JAPANESE,
  LONG_TTL,
  MAL_CAST_MAX,
  castLangs,
  isCastData,
  lacksLang,
  langLabel,
  malCharactersUrl,
  parseAniCast,
  pruneCast,
  sortLangs,
  voiceFor,
  type CastData,
  type CastMember,
} from "../cast";
import { el, link, whenReady } from "./dom";
import { button, placeAfterEpisodes, sectionHeading } from "./extras";
import {
  DEFAULT_LOOKUP_TTL,
  animeEntry,
  anilist,
  cachedEntry,
  confirmedInfo,
  currentPage,
  malCharacters,
  malPage,
  onAnimeConfirmed,
  save,
  type PageData,
} from "./lookup";

const log = createLogger("voiranime");
const BLOCK = "dme-va-cast";
/** Pages AniList lues au plus pour un « Voir plus ». */
const MAX_PAGES_PER_CLICK = 3;
/** Valeur du choix de langue qui lit la page « characters » de MAL. */
const MORE_LANGS = "__more";

type Source = "mal" | "anilist";
const SOURCE_NAME: Record<Source, string> = { mal: "MyAnimeList", anilist: "AniList" };

type View =
  | { kind: "button"; busy: boolean }
  | { kind: "loading" }
  | { kind: "message"; text: string; retry: boolean }
  /** Personnages de `source` (dans `loaded`) ; error : message d'échec dans le bloc */
  | { kind: "cast"; busy: boolean; error: string | null };

let running = false;
let controller: AbortController | null = null;
let values: OptionValues = {};
let valuesKey = "";
let view: View | null = null;
let pending: PageData | null = null;
let section: HTMLElement | null = null;
let unsubscribe: (() => void) | null = null;

// Fiche affichée : anime, source et langue choisies sur la page, données lues
let info: AniInfo | null = null;
let source: Source = "mal";
let lang = JAPANESE;
const loaded = new Map<Source, CastData>();
/** Nombre de cartes affichées (« Voir plus » l'augmente). */
let limit = 0;

const count = () => Number(values.count) || 10;
const defaultLang = () => String(values.lang || JAPANESE);
const malOk = (i: AniInfo) => !!i.idMal;
// Clés : la catégorie du cache affichée dans les options (module.ts) en dépend
const cacheKey = (i: AniInfo, src: Source) => (src === "mal" ? castKey("mal", i.idMal!) : castKey("anilist", i.id));

class AccessError extends Error {}

// --- Lecture des sources ---

async function aniPage(i: AniInfo, page: number, signal: AbortSignal): Promise<{ cast: CastMember[]; more: boolean }> {
  return parseAniCast(await anilist(ANILIST_CAST, { id: i.id, page }, signal));
}

/** AniList, pages 1 à `pages` (relecture complète). */
async function aniPages(i: AniInfo, pages: number, signal: AbortSignal): Promise<CastData> {
  let data: CastData = { cast: [], langs: [], page: 0, more: true, kept: null };
  while (data.page < pages && data.more) data = await aniNext(i, data, signal);
  return data;
}

async function aniNext(i: AniInfo, data: CastData, signal: AbortSignal): Promise<CastData> {
  const next = await aniPage(i, data.page + 1, signal);
  const cast = [...data.cast, ...next.cast];
  return { cast, langs: castLangs(cast), page: data.page + 1, more: next.more, kept: null };
}

/** MAL, page de l'anime : 10 personnages, japonais. */
async function malFirst(i: AniInfo): Promise<CastData> {
  const reply = await malPage(i.idMal!);
  if (reply?.ok) return { cast: reply.cast, langs: sortLangs([JAPANESE, ...castLangs(reply.cast)]), page: 1, more: true, kept: null };
  if (reply?.reason === "access") throw new AccessError();
  throw new Error(`MyAnimeList : ${reply?.reason ?? "pas de réponse"}`);
}

/** MAL, page « characters » : tous les personnages, toutes les langues. */
async function malAll(i: AniInfo): Promise<CastData> {
  const reply = await malCharacters(i.idMal!);
  if (reply?.ok) return { cast: reply.cast, langs: castLangs(reply.cast), page: 2, more: false, kept: null };
  if (reply?.reason === "access") throw new AccessError();
  throw new Error(`MyAnimeList (personnages) : ${reply?.reason ?? "pas de réponse"}`);
}

/** Retient les données d'une source et les met en cache (allégées). */
async function keep(i: AniInfo, src: Source, data: CastData): Promise<void> {
  loaded.set(src, data);
  await save(cacheKey(i, src), pruneCast(data, [defaultLang(), JAPANESE]), LONG_TTL[String(values.ttl)] ?? 0);
}

/**
 * Données de `src` pour la langue `l` : mémoire, cache, sinon lecture (si permise).
 * Relit ce qu'il faut quand la langue manque (cache allégé, ou MAL limité au japonais).
 */
async function dataFor(i: AniInfo, src: Source, l: string, fetchIfMissing: boolean, signal: AbortSignal): Promise<CastData | null> {
  let data = loaded.get(src) ?? null;
  if (!data) {
    const cached = await cacheGet<unknown>(cacheKey(i, src));
    if (isCastData(cached)) loaded.set(src, (data = cached));
  }
  const malNeedsAll = (d: CastData | null) => src === "mal" && l !== JAPANESE && (!d || d.page < 2);
  if (data && !lacksLang(data, l) && !malNeedsAll(data)) return data;
  if (!fetchIfMissing) return null;
  if (src === "anilist") data = await aniPages(i, Math.max(1, data?.page ?? 1), signal);
  else data = malNeedsAll(data) || (data?.page ?? 1) >= 2 ? await malAll(i) : await malFirst(i);
  if (!signal.aborted) await keep(i, src, data);
  log.debug(`personnages ${src} :`, data.cast.length, data.langs.join(", "));
  return data;
}

// --- Déroulé ---

/** Anime trouvé : source et langue par défaut, puis ses personnages. */
async function openAnime(i: AniInfo, fetchIfMissing: boolean, signal: AbortSignal): Promise<View | null> {
  info = i;
  source = values.source === "anilist" || !malOk(i) ? "anilist" : "mal";
  lang = defaultLang();
  limit = count();
  try {
    const data = await dataFor(i, source, lang, fetchIfMissing, signal);
    if (!data) return null;
    return filtered(data).length ? { kind: "cast", busy: false, error: null } : null;
  } catch (e) {
    if (e instanceof AccessError) return { kind: "cast", busy: false, error: accessText() };
    throw e;
  }
}

const accessText = () => "Accès à myanimelist.net à autoriser dans les options de l'extension.";

async function load(data: PageData, signal: AbortSignal, clicked: boolean): Promise<void> {
  try {
    const { entry, choice } = await animeEntry(data, DEFAULT_LOOKUP_TTL);
    const i = confirmedInfo(entry, choice);
    if (signal.aborted) return;
    if (!i) {
      const text = entry.kind === "close" ? "Anime à confirmer dans les infos de la fiche (« Est-ce … ? »)." : "Introuvable sur AniList.";
      return show(clicked ? { kind: "message", text, retry: false } : null);
    }
    const next = await openAnime(i, true, signal);
    if (!signal.aborted) show(next ?? (clicked ? { kind: "message", text: "Aucun personnage.", retry: false } : null));
  } catch (e) {
    if (signal.aborted) return;
    log.debug("personnages indisponibles :", e);
    show(clicked ? { kind: "message", text: "Personnages indisponibles pour l'instant.", retry: true } : null);
  }
}

async function run(signal: AbortSignal): Promise<void> {
  const data = currentPage();
  if (!data) return show(null);
  pending = data;
  // Tout en cache : affiché tout de suite, sans requête
  const { entry, choice } = await cachedEntry(data.slug);
  const i = confirmedInfo(entry, choice);
  const fromCache = i ? await openAnime(i, false, signal).catch(() => null) : null;
  if (signal.aborted) return;
  if (fromCache) return show(fromCache);
  if (values.load === "button") return show({ kind: "button", busy: false });
  show({ kind: "loading" });
  return load(data, signal, false);
}

function onLoadClick(): void {
  if (!pending || !controller) return;
  show({ kind: "button", busy: true });
  void load(pending, controller.signal, true);
}

/** Change ce qui est affiché (source, langue, plus de personnages) en lisant ce qui manque. */
async function change(apply: () => void, fetch: (i: AniInfo, signal: AbortSignal) => Promise<unknown>): Promise<void> {
  if (view?.kind !== "cast" || view.busy || !info || !controller) return;
  const signal = controller.signal;
  apply();
  show({ kind: "cast", busy: true, error: null });
  let error: string | null = null;
  try {
    await fetch(info, signal);
  } catch (e) {
    log.debug("personnages indisponibles :", e);
    error = e instanceof AccessError ? accessText() : "Personnages indisponibles pour l'instant.";
  }
  if (!signal.aborted) show({ kind: "cast", busy: false, error });
}

function setSource(src: Source): void {
  if (src === source) return;
  void change(
    () => {
      source = src;
      limit = count();
    },
    (i, signal) => dataFor(i, src, lang, true, signal),
  );
}

function setLang(value: string): void {
  if (value === MORE_LANGS)
    return void change(
      () => {},
      async (i, signal) => {
        const d = await malAll(i);
        if (!signal.aborted) await keep(i, "mal", d);
      },
    );
  void change(
    () => (lang = value),
    (i, signal) => dataFor(i, source, value, true, signal),
  );
}

/** Reste-t-il des personnages à lire ? (triés : principaux d'abord) */
function moreToFetch(data: CastData): boolean {
  // MAL : la page de l'anime en montre 10 ; s'il y en a moins, il n'y en a pas d'autres
  if (source === "mal") return data.page < 2 && data.cast.length >= MAL_CAST_MAX;
  return data.more && (values.roles !== "main" || data.cast.at(-1)?.role === "main");
}

function onMore(): void {
  const data = loaded.get(source);
  if (!data) return;
  limit += count();
  if (filtered(data).length >= limit || !moreToFetch(data)) return render();
  void change(
    () => {},
    async (i, signal) => {
      let d = data;
      if (source === "mal") d = await malAll(i);
      else for (let n = 0; n < MAX_PAGES_PER_CLICK && filtered(d).length < limit && d.more; n++) d = await aniNext(i, d, signal);
      if (!signal.aborted) await keep(i, source, d);
    },
  );
}

// --- Affichage ---

/** Personnages retenus par le réglage « Personnages ». */
const filtered = (data: CastData) => (values.roles === "main" ? data.cast.filter((c) => c.role === "main") : data.cast);

function picture(image: string | null, name: string): HTMLElement {
  const pic = el("div", `${BLOCK}-pic`);
  pic.dataset.initial = name.charAt(0).toUpperCase();
  if (image) {
    const img = el("img", "");
    img.src = image;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove(), { once: true });
    pic.append(img);
  }
  return pic;
}

function card(c: CastMember): HTMLElement {
  const li = el("li", `${BLOCK}-card`);
  const inner = el("div", `${BLOCK}-in`);
  const front = el("div", `${BLOCK}-face ${BLOCK}-front`);
  const cap = el("div", `${BLOCK}-cap`);
  cap.append(el("span", `${BLOCK}-name`, c.name));
  front.append(picture(c.image, c.name), cap);
  if (c.role === "main") front.append(el("span", `${BLOCK}-role`, "Principal"));
  inner.append(front);
  const va = voiceFor(c, lang);
  if (va) {
    const back = el("div", `${BLOCK}-face ${BLOCK}-back`);
    const backCap = el("div", `${BLOCK}-cap`);
    backCap.append(
      va.url ? link(va.url, `${BLOCK}-name`, va.name) : el("span", `${BLOCK}-name`, va.name),
      el("span", `${BLOCK}-sub`, va.lang === lang ? langLabel(va.lang) : `${langLabel(va.lang)}, à défaut`),
    );
    back.append(picture(va.image, va.name), backCap);
    inner.append(back);
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.setAttribute("aria-pressed", "false");
    li.setAttribute("aria-label", `${c.name}, voix : ${va.name}`);
  } else {
    li.setAttribute("data-novoice", "");
  }
  li.append(inner);
  return li;
}

function flip(target: EventTarget | null): void {
  const t = target as Element | null;
  if (!t || t.closest("a")) return;
  const li = t.closest<HTMLElement>(`.${BLOCK}-card[role="button"]`);
  if (!li) return;
  const on = !li.hasAttribute("data-flipped");
  li.toggleAttribute("data-flipped", on);
  li.setAttribute("aria-pressed", String(on));
}

function onKey(e: KeyboardEvent): void {
  if ((e.key === "Enter" || e.key === " ") && (e.target as Element).matches?.(`.${BLOCK}-card`)) {
    e.preventDefault();
    flip(e.target);
  }
}

function skeleton(): HTMLElement {
  const ul = el("ul", `${BLOCK}-grid`);
  ul.setAttribute("aria-hidden", "true");
  for (let i = 0; i < Math.min(count(), 10); i++) ul.append(el("li", `${BLOCK}-card ${BLOCK}-skel`));
  // Pulsation (pas de @keyframes dans le CSS des modules)
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    ul.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 900, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
  return ul;
}

/** En-tête : bascule de source, choix de langue, lien vers tous les personnages. */
function tools(i: AniInfo, busy: boolean): HTMLElement {
  const box = el("div", `${BLOCK}-tools`);
  const switcher = el("div", `${BLOCK}-switch`);
  switcher.setAttribute("role", "group");
  switcher.setAttribute("aria-label", "Source des personnages");
  for (const src of ["mal", "anilist"] as const) {
    const b = el("button", `${BLOCK}-src`, SOURCE_NAME[src]);
    b.type = "button";
    b.setAttribute("aria-pressed", String(src === source));
    b.disabled = busy || (src === "mal" && !malOk(i));
    if (src === "mal" && !malOk(i)) b.title = "Pas d'identifiant MyAnimeList pour cet anime";
    b.addEventListener("click", () => setSource(src));
    switcher.append(b);
  }
  box.append(switcher);

  const data = loaded.get(source);
  const select = el("select", `${BLOCK}-lang`);
  select.setAttribute("aria-label", "Langue des doubleurs");
  select.disabled = busy;
  for (const l of sortLangs([...(data?.langs ?? []), lang])) {
    const o = el("option", "", langLabel(l));
    o.value = l;
    o.selected = l === lang;
    select.append(o);
  }
  if (source === "mal" && data && data.page < 2) {
    const o = el("option", "", "Autres langues…");
    o.value = MORE_LANGS;
    o.title = "Lit la page des personnages sur MyAnimeList";
    select.append(o);
  }
  select.addEventListener("change", () => setLang(select.value));
  box.append(select);

  const mal = source === "mal";
  const all = link(mal ? malCharactersUrl(i.idMal!) : `${i.url}/characters`, `${BLOCK}-all`, "↗");
  all.title = `Tous les personnages et doubleurs, sur ${SOURCE_NAME[source]}`;
  all.setAttribute("aria-label", all.title);
  box.append(all);
  return box;
}

function body(v: View): HTMLElement[] {
  switch (v.kind) {
    case "button":
      return [button(`${BLOCK}-load`, v.busy ? "Chargement…" : "Charger les personnages", onLoadClick, { primary: true, disabled: v.busy })];
    case "message": {
      const p = el("p", `${BLOCK}-note`, v.text);
      if (v.retry) p.append(" ", button(`${BLOCK}-retry`, "Réessayer", onLoadClick));
      return [p];
    }
    case "loading":
      return [skeleton()];
    case "cast": {
      const data = loaded.get(source);
      if (!data) return v.busy ? [skeleton()] : [el("p", `${BLOCK}-note`, v.error ?? "Aucun personnage.")];
      const list = filtered(data);
      const out: HTMLElement[] = [];
      if (v.error) out.push(el("p", `${BLOCK}-note`, v.error));
      if (!list.length) out.push(el("p", `${BLOCK}-note`, "Aucun personnage."));
      const ul = el("ul", `${BLOCK}-grid`);
      ul.toggleAttribute("data-busy", v.busy);
      ul.addEventListener("click", (e) => flip(e.target));
      ul.addEventListener("keydown", onKey);
      ul.append(...list.slice(0, limit).map(card));
      out.push(ul);
      if (list.length > limit || moreToFetch(data))
        out.push(button(`${BLOCK}-more`, v.busy ? "Chargement…" : "Voir plus", onMore, { disabled: v.busy }));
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
  if (!running || !v) {
    section?.remove();
    section = null;
    return;
  }
  if (!section) {
    section = el("section", BLOCK);
    section.setAttribute("aria-label", "Personnages et doubleurs");
  }
  section.replaceChildren(sectionHeading("Personnages", v.kind === "cast" && info ? tools(info, v.busy) : null), ...body(v));
  if (!section.isConnected && !placeAfterEpisodes(section, "cast")) section = null;
}

function restart(): void {
  controller?.abort();
  const ctrl = new AbortController();
  controller = ctrl;
  pending = null;
  view = null;
  info = null;
  loaded.clear();
  whenReady(() => {
    if (!ctrl.signal.aborted) void run(ctrl.signal);
  });
}

export const castFeature: FeatureScript = {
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
