// Messages entre les pages de l'extension, les content scripts et le service worker.
import type { MalStats } from "../modules/voiranime/animeinfo";
import type { CastMember } from "../modules/voiranime/cast";
import type { Themes } from "../modules/voiranime/themes";
import type { LogLine } from "./log";

/** Demande au service worker de synchroniser ; il répond une fois les règles à jour. */
export const MSG_SYNC = "dme:sync";

/**
 * Demande au service worker de télécharger une ressource pour le mode adaptatif (feuilles
 * de style et images d'autres domaines, que le content script ne peut pas lire).
 */
export const MSG_FETCH = "dme:fetch";

export interface FetchReply {
  ok: boolean;
  status: number;
  type: string;
  /** Contenu en base64 (les messages ne transportent que du JSON). */
  body: string;
  error?: string;
}

/**
 * Demande au service worker ce que donne la page MyAnimeList d'un anime : chiffres,
 * personnages, génériques (le content script ne peut pas la lire : MAL n'autorise pas les
 * autres sites). Une seule lecture sert à toutes les fonctionnalités qui la demandent.
 */
export const MSG_MAL = "dme:mal";

export type MalReply =
  | { ok: true; stats: MalStats; cast: CastMember[]; themes: Themes }
  /** access : myanimelist.net non autorisé ; failed : réseau, délai, code HTTP ; parse : page illisible */
  | { ok: false; reason: "access" | "failed" | "parse" };

/**
 * Demande au service worker la page « characters » MyAnimeList d'un anime : tous les
 * personnages, doubleurs de toutes les langues. Plus lourde : lue seulement à la demande.
 */
export const MSG_MAL_CAST = "dme:mal-cast";

export type MalCastReply = { ok: true; cast: CastMember[] } | { ok: false; reason: "access" | "failed" | "parse" };

/** Lignes de log d'une page ou d'un onglet, gardées par le service worker (logStore.ts). */
export const MSG_LOG = "dme:log";

/** Vide le journal (options). */
export const MSG_LOG_CLEAR = "dme:log-clear";

export type Message =
  | { type: typeof MSG_SYNC }
  | { type: typeof MSG_FETCH; url: string }
  | { type: typeof MSG_MAL; id: number }
  | { type: typeof MSG_MAL_CAST; id: number }
  | { type: typeof MSG_LOG; lines: LogLine[] }
  | { type: typeof MSG_LOG_CLEAR };
