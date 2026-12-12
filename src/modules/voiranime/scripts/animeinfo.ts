// Infos anime sur la fiche (voir ../animeinfo.ts) :
//   - AniList : recherche sur le titre Romaji de la fiche, puis, sans correspondance sûre,
//     sur le titre anglais (une requête, deux au pire). Un anime confirmé sur la page est
//     ensuite relu directement par son identifiant ;
//   - MyAnimeList : la page de l'anime n'est lue (par le service worker) que si une
//     donnée MAL est cochée ; le lien MAL vient d'AniList, sans requête ;
//   - correspondance proche : la ligne propose le nom trouvé (lien AniList) avec
//     « Charger » et « Non » ; la réponse est retenue pour cet anime ;
//   - chargement automatique, ou bouton « Charger les infos » ; une fiche dont tout ce
//     qu'il faut est en cache s'affiche directement, sans requête ;
//   - délai maximal de 10 s par requête. En automatique, un échec n'affiche rien ; après
//     un clic, un message et « Réessayer ». Un échec n'est jamais mis en cache ;
//   - cache (durées réglables) : infos AniList par fiche (VF et VOSTFR partagées),
//     chiffres MAL par identifiant MAL, réponses à « Est-ce … ? » par fiche ;
//   - placement : un bloc à la fin des infos de la fiche, une ligne par source (nom de
//     la source, données dans l'ordre choisi, lien ↗ en bout de ligne). Les réglages
//     s'appliquent en direct ; les requêtes manquantes sont faites à ce moment-là.
import { cacheGet, cacheSet } from "../../../shared/cache";
import { createLogger } from "../../../shared/log";
import { MSG_MAL, type MalReply } from "../../../shared/messages";
import type { FeatureScript, OptionValues } from "../../types";
import { readOrder } from "../../../shared/settings";
import {
  ANILIST_BY_ID,
  ANILIST_SEARCH,
  FORMAT_LABEL,
  STATUS_LABEL,
  TTL,
  airedLabel,
  findMatch,
  isAniInfo,
  isAniMedia,
  isMalStats,
  malUrl,
  parseMalAired,
  parseStartDate,
  seasonLabel,
  toAniInfo,
  upcomingEpisode,
  type AniInfo,
  type AniMedia,
  type MalStats,
  type PageAnime,
} from "../animeinfo";
import { whenReady } from "./dom";

const log = createLogger("voiranime");
const ANILIST = "https://graphql.anilist.co";
const TIMEOUT = 10_000;
const BLOCK = "dme-va-info";

type Entry = { kind: "found" | "close"; info: AniInfo } | { kind: "none" };
/** Réponse à « Est-ce … ? » (identifiant AniList). */
interface Choice {
  id: number;
  ok: boolean;
}
type View =
  | { kind: "button"; busy: boolean }
  | { kind: "message"; text: string; retry: boolean }
  | { kind: "ask"; info: AniInfo }
  | { kind: "info"; info: AniInfo; mal: MalStats | null; malAccess: boolean };

interface PageData {
  slug: string;
  page: PageAnime;
  queries: string[];
}

let running = false;
let controller: AbortController | null = null;
let values: OptionValues = {};
let valuesKey = "";
let view: View | null = null;
/** Fiche en attente d'un clic (mode bouton, « Réessayer »). */
let pending: PageData | null = null;

// Clés : les catégories du cache affichées dans les options (module.ts) en dépendent
const aniKey = (slug: string) => `voiranime:anilist:${slug}`;
const malKey = (id: number) => `voiranime:mal:${id}`;
const choiceKey = (slug: string) => `voiranime:anime-choice:${slug}`;

const ttl = (option: string) => TTL[String(values[option])] ?? 0;
/** Données cochées d'une ligne, dans l'ordre choisi. */
const shown = (option: string) => readOrder(values[option]).filter((e) => e.on).map((e) => e.id);
const malWanted = () => values.source === "both" && shown("malItems").length > 0;

async function save(key: string, value: unknown, option: string): Promise<void> {
  const ms = ttl(option);
  if (ms > 0) await cacheSet(key, value, ms);
}

/** Nom de l'anime d'une fiche (sans « -vf » : VF et VOSTFR partagent le cache), ou null. */
function animeSlug(pathname: string): string | null {
  const m = /^\/anime\/([^/]+)\/$/.exec(pathname);
  return m ? m[1]!.replace(/-vf$/, "") || null : null;
}

/** Titres, type et date de début de la fiche ; recherches : Romaji (à défaut un autre), puis anglais. */
function readPage(slug: string): PageData {
  const fields = new Map<string, string>();
  document.querySelectorAll(".summary_content .post-content_item").forEach((item) => {
    const label = item.querySelector(".summary-heading")?.textContent?.trim().toLowerCase();
    const value = item.querySelector(".summary-content")?.textContent?.replace(/\s+/g, " ").trim();
    if (label && value) fields.set(label, value);
  });
  const titles = ["romaji", "english", "native", "french"].map((k) => fields.get(k)).filter((t): t is string => !!t);
  const start = fields.get("start date");
  const queries = [...new Set([titles[0], fields.get("english")].filter((t): t is string => !!t))];
  return { slug, page: { titles, type: fields.get("type") ?? null, start: start ? parseStartDate(start) : null }, queries };
}

// --- Requêtes ---

async function anilist(query: string, variables: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(ANILIST, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    credentials: "omit",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
  });
  // Lecture par identifiant d'un anime disparu : 404 avec data.Media à null
  if (!res.ok && res.status !== 404) throw new Error(`AniList : HTTP ${res.status}`);
  return ((await res.json()) as { data?: unknown }).data;
}

async function search(q: string, signal: AbortSignal): Promise<AniMedia[]> {
  const data = (await anilist(ANILIST_SEARCH, { q }, signal)) as { Page?: { media?: unknown } } | null;
  const media = data?.Page?.media;
  return Array.isArray(media) ? media.filter(isAniMedia) : [];
}

/** Anime de la fiche sur AniList, mis en cache. Une erreur remonte (rien en cache). */
async function lookupAniList(data: PageData, choice: Choice | undefined, signal: AbortSignal): Promise<Entry> {
  let entry: Entry;
  if (choice?.ok) {
    const res = (await anilist(ANILIST_BY_ID, { id: choice.id }, signal)) as { Media?: unknown } | null;
    entry = isAniMedia(res?.Media) ? { kind: "found", info: toAniInfo(res.Media) } : { kind: "none" };
  } else {
    const results: AniMedia[] = [];
    let match = findMatch(data.page, results);
    for (const q of data.queries) {
      results.push(...(await search(q, signal)));
      match = findMatch(data.page, results);
      if (match.kind === "sure") break;
    }
    entry = match.kind === "none" ? { kind: "none" } : { kind: match.kind === "sure" ? "found" : "close", info: toAniInfo(match.media) };
  }
  await save(aniKey(data.slug), entry, entry.kind === "none" ? "ttlNone" : "ttlFound");
  log.debug(`AniList ${data.slug} :`, entry.kind, entry.kind === "none" ? "" : entry.info.url);
  return entry;
}

/** Chiffres MAL (cache, sinon page lue par le service worker). */
async function lookupMal(id: number, fetchIfMissing: boolean): Promise<{ stats: MalStats | null; access: boolean }> {
  const cached = await cacheGet<unknown>(malKey(id));
  if (isMalStats(cached)) return { stats: cached, access: true };
  if (!fetchIfMissing) return { stats: null, access: true };
  const reply = (await chrome.runtime.sendMessage({ type: MSG_MAL, id }).catch(() => null)) as MalReply | null;
  if (!reply?.ok) {
    log.debug(`MyAnimeList ${id} : indisponible`, reply?.reason ?? "");
    return { stats: null, access: reply?.reason !== "access" };
  }
  await save(malKey(id), reply.stats, "ttlFound");
  return { stats: reply.stats, access: true };
}

const isEntry = (e: unknown): e is Entry =>
  !!e &&
  typeof e === "object" &&
  ((e as Entry).kind === "none" ||
    (((e as Entry).kind === "found" || (e as Entry).kind === "close") && isAniInfo((e as { info?: unknown }).info)));

// --- Déroulé ---

/** Vue d'un anime trouvé : chiffres MAL ajoutés si besoin (requête seulement si permise). */
async function infoView(info: AniInfo, fetchMal: boolean): Promise<View | null> {
  if (!malWanted() || !info.idMal) return { kind: "info", info, mal: null, malAccess: true };
  const { stats, access } = await lookupMal(info.idMal, fetchMal);
  if (!stats && !fetchMal) return null; // mode bouton : il manque les chiffres MAL
  return { kind: "info", info, mal: stats, malAccess: access };
}

/** Vue à partir d'une entrée AniList ; null : rien à afficher. */
async function entryView(entry: Entry, choice: Choice | undefined, fetchMal: boolean, clicked: boolean): Promise<View | null> {
  const nothing: View | null = clicked ? { kind: "message", text: "Introuvable sur AniList.", retry: false } : null;
  if (entry.kind === "none") return nothing;
  if (entry.kind === "close") return choice && !choice.ok && choice.id === entry.info.id ? nothing : { kind: "ask", info: entry.info };
  return infoView(entry.info, fetchMal);
}

/** Charge ce qui manque (après un clic, ou en automatique). */
async function load(data: PageData, signal: AbortSignal, clicked: boolean): Promise<void> {
  try {
    const [cached, choice] = await Promise.all([cacheGet<unknown>(aniKey(data.slug)), cacheGet<Choice>(choiceKey(data.slug))]);
    const entry = isEntry(cached) ? cached : await lookupAniList(data, choice, signal);
    const next = await entryView(entry, choice, true, clicked);
    if (!signal.aborted) show(next);
  } catch (e) {
    if (signal.aborted) return;
    log.debug("infos anime indisponibles :", e);
    show(clicked ? { kind: "message", text: "Infos indisponibles pour l'instant.", retry: true } : null);
  }
}

async function run(signal: AbortSignal): Promise<void> {
  const slug = animeSlug(location.pathname);
  if (!slug || values.source === "none" || !document.querySelector(".summary_content .post-content")) return show(null);
  const data = readPage(slug);
  if (!data.queries.length) return show(null);
  if (values.load !== "button") return load(data, signal, false);
  // Mode bouton : affiché directement si tout est en cache, sinon le bouton
  const [cached, choice] = await Promise.all([cacheGet<unknown>(aniKey(slug)), cacheGet<Choice>(choiceKey(slug))]);
  const fromCache = isEntry(cached) ? await entryView(cached, choice, false, false) : null;
  if (signal.aborted) return;
  pending = data;
  show(fromCache ?? { kind: "button", busy: false });
}

function onLoadClick(): void {
  if (!pending || !controller) return;
  show({ kind: "button", busy: true });
  void load(pending, controller.signal, true);
}

/** Réponse à « Est-ce … ? » : retenue pour cet anime. */
async function decide(info: AniInfo, ok: boolean): Promise<void> {
  const slug = animeSlug(location.pathname);
  if (!slug || !controller) return;
  const signal = controller.signal;
  await save(choiceKey(slug), { id: info.id, ok } satisfies Choice, "ttlChoice");
  if (!ok) return show(null);
  await save(aniKey(slug), { kind: "found", info } satisfies Entry, "ttlFound");
  show({ kind: "button", busy: true });
  const next = await infoView(info, true).catch(() => null);
  if (!signal.aborted) show(next);
}

// --- Affichage ---

const fr = (n: number, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat("fr-FR", opts).format(n);
const compact = (n: number) => fr(n, { notation: "compact", maximumFractionDigits: 1 });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Donnée : intitulé discret, valeur claire, complément éventuel. */
function item(key: string, value: string, extra?: string | null, title?: string): HTMLElement {
  const p = el("span", `${BLOCK}-item`);
  p.append(el("span", `${BLOCK}-k`, key), el("span", `${BLOCK}-v`, value));
  if (extra) p.append(el("span", `${BLOCK}-x`, extra));
  if (title) p.title = title;
  return p;
}

function link(url: string, className: string, text: string): HTMLAnchorElement {
  const a = el("a", className, text);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function button(text: string, onClick: () => void, opts: { primary?: boolean; title?: string; disabled?: boolean } = {}): HTMLButtonElement {
  const b = el("button", `${BLOCK}-btn${opts.primary ? ` ${BLOCK}-btn-yes` : ""}`, text);
  b.type = "button";
  if (opts.title) b.title = opts.title;
  b.disabled = !!opts.disabled;
  b.addEventListener("click", onClick);
  return b;
}

const STATUS_TITLE = "Diffusion au Japon, différent du statut de VoirAnime";
const score100 = (n: number) => fr(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rankOf = (n: number | null) => (n ? `#${fr(n)}` : null);

function nextItem(info: AniInfo): HTMLElement | null {
  const next = upcomingEpisode(info, Date.now());
  if (!next) return null;
  const at = new Date(next.at);
  const soon = next.at - Date.now() < 6 * 24 * 60 * 60 * 1000;
  const when = new Intl.DateTimeFormat(
    "fr-FR",
    soon ? { weekday: "long", hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  ).format(at);
  return item(`Épisode ${next.episode}`, when, null, at.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }));
}

/** Logos des liens (plateformes, site officiel, X), le nom au survol. */
function linksItem(info: AniInfo): HTMLElement | null {
  if (!info.links.length) return null;
  const box = el("span", `${BLOCK}-links`);
  for (const l of info.links) {
    const a = link(l.url, `${BLOCK}-logo`, "");
    a.title = l.site;
    a.setAttribute("aria-label", l.site);
    if (l.color) a.style.setProperty("--logo-bg", l.color);
    if (l.icon) {
      const img = el("img", "");
      img.src = l.icon;
      img.alt = "";
      img.loading = "lazy";
      a.append(img);
    } else {
      a.textContent = l.site.charAt(0).toUpperCase();
    }
    box.append(a);
  }
  return box;
}

function aniItem(id: string, info: AniInfo): HTMLElement | null {
  switch (id) {
    case "score":
      return info.score ? item("Note", `${info.score} %`) : null;
    case "rank": {
      const r = info.rank;
      if (!r) return null;
      const scope = r.season ? seasonLabel(r.season, r.year) : r.year ? (info.format === "MOVIE" ? `films ${r.year}` : String(r.year)) : null;
      return item("Rang", `#${fr(r.rank)}`, scope);
    }
    case "popularity":
      return info.members ? item("Popularité", compact(info.members), "membres") : null;
    case "status":
      return info.status ? item("Statut", STATUS_LABEL[info.status] ?? info.status, null, STATUS_TITLE) : null;
    case "episodes":
      return info.episodes ? item("Épisodes", fr(info.episodes)) : null;
    case "next":
      return nextItem(info);
    case "links":
      return linksItem(info);
    case "season": {
      const s = seasonLabel(info.season, info.seasonYear);
      return s ? item("Saison", s) : null;
    }
    case "aired": {
      const a = airedLabel(info.start, info.end, info.status === "RELEASING" || info.status === "HIATUS");
      return a ? item("Diffusion", a) : null;
    }
    case "studios":
      return info.studios.length ? item(info.studios.length > 1 ? "Studios" : "Studio", info.studios.join(", ")) : null;
  }
  return null;
}

function malItem(id: string, mal: MalStats): HTMLElement | null {
  switch (id) {
    case "score":
      return mal.score !== null ? item("Note", score100(mal.score), mal.scoredBy ? `${compact(mal.scoredBy)} votants` : null) : null;
    case "rank":
      return mal.rank ? item("Rang", rankOf(mal.rank)!) : null;
    case "popularity":
      return mal.popularity ? item("Popularité", rankOf(mal.popularity)!, mal.members ? `${compact(mal.members)} membres` : null) : null;
    case "season": {
      const s = seasonLabel(mal.season);
      return s ? item("Saison", s) : null;
    }
    case "aired": {
      const { start, end } = parseMalAired(mal.aired);
      const a = airedLabel(start, end, mal.status === "Currently Airing");
      return a ? item("Diffusion", a) : null;
    }
    case "status":
      return mal.status ? item("Statut", STATUS_LABEL[mal.status] ?? mal.status, null, STATUS_TITLE) : null;
    case "episodes":
      return mal.episodes ? item("Épisodes", fr(mal.episodes)) : null;
  }
  return null;
}

/** Une ligne : nom de la source, contenu, lien ↗ éventuel. Null si elle serait vide. */
function row(source: string, content: HTMLElement[], open?: { url: string; title: string }): HTMLElement | null {
  if (!content.length && !open) return null;
  const r = el("div", `${BLOCK}-row`);
  const body = el("div", `${BLOCK}-items`);
  body.append(...content);
  r.append(el("span", `${BLOCK}-src`, source), body);
  if (open) {
    const a = link(open.url, `${BLOCK}-open`, "↗");
    a.title = open.title;
    a.setAttribute("aria-label", open.title);
    r.append(a);
  }
  return r;
}

function infoRows(info: AniInfo, mal: MalStats | null, malAccess: boolean): HTMLElement[] {
  let malRow: HTMLElement | null = null;
  const malOpen = values.malLink === true && info.idMal ? { url: malUrl(info.idMal), title: "Ouvrir sur MyAnimeList" } : undefined;
  if (malWanted()) {
    const content = mal ? shown("malItems").map((id) => malItem(id, mal)) : [];
    if (!malAccess) content.push(el("span", `${BLOCK}-note`, "Accès à autoriser dans les options de l'extension"));
    malRow = row("MyAnimeList", content.filter((x): x is HTMLElement => !!x), malOpen);
  } else if (malOpen) {
    malRow = row("MyAnimeList", [], malOpen);
  }
  const aniContent = shown("alItems")
    .map((id) => aniItem(id, info))
    .filter((x): x is HTMLElement => !!x);
  const aniRow = row("AniList", aniContent, values.alLink === true ? { url: info.url, title: "Ouvrir sur AniList" } : undefined);
  const ordered = values.rowOrder === "anilist" ? [aniRow, malRow] : [malRow, aniRow];
  return ordered.filter((x): x is HTMLElement => !!x);
}

function askRow(info: AniInfo): HTMLElement | null {
  const q = el("span", `${BLOCK}-ask`);
  const details = [info.format ? (FORMAT_LABEL[info.format] ?? info.format) : null, info.year].filter(Boolean).join(", ");
  q.append("Est-ce ", link(info.url, `${BLOCK}-name`, info.title), details ? ` (${details})` : "", " ?");
  return row("AniList", [
    q,
    button("Charger", () => void decide(info, true), { primary: true, title: "Afficher les infos de cet anime" }),
    button("Non", () => void decide(info, false), { title: "Ce n'est pas cet anime : ne plus le proposer" }),
  ]);
}

function rows(v: View): HTMLElement[] {
  const label = values.source === "both" ? "AniList · MyAnimeList" : "AniList";
  switch (v.kind) {
    case "button":
      return [row(label, [button(v.busy ? "Chargement…" : "Charger les infos", onLoadClick, { primary: true, disabled: v.busy })])!];
    case "message":
      return [row(label, [el("span", `${BLOCK}-note`, v.text), ...(v.retry ? [button("Réessayer", onLoadClick)] : [])])!];
    case "ask":
      return [askRow(v.info)!];
    case "info":
      return infoRows(v.info, v.mal, v.malAccess);
  }
}

function show(next: View | null): void {
  view = next;
  render();
}

function render(): void {
  document.querySelectorAll(`.${BLOCK}`).forEach((n) => n.remove());
  const target = document.querySelector(".summary_content .post-content");
  if (!running || !view || !target) return;
  const list = rows(view);
  if (!list.length) return;
  const block = el("div", BLOCK);
  block.setAttribute("role", "group");
  block.setAttribute("aria-label", "Infos AniList et MyAnimeList");
  block.append(...list);
  target.append(block);
}

function restart(): void {
  controller?.abort();
  const ctrl = new AbortController();
  controller = ctrl;
  pending = null;
  whenReady(() => {
    if (!ctrl.signal.aborted) void run(ctrl.signal);
  });
}

export const animeInfoFeature: FeatureScript = {
  start(next) {
    const key = JSON.stringify(next);
    if (running && key === valuesKey) return;
    values = next;
    valuesKey = key;
    running = true;
    // Premier démarrage ou réglages changés : tout est relu (cache d'abord)
    restart();
  },
  stop() {
    if (!running) return;
    running = false;
    controller?.abort();
    controller = null;
    pending = null;
    valuesKey = "";
    show(null);
  },
};
