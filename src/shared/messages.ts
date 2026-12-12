// Messages entre les pages de l'extension, les content scripts et le service worker.
import type { MalStats } from "../modules/voiranime/animeinfo";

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
 * Demande au service worker les chiffres de la page MyAnimeList d'un anime (le content
 * script ne peut pas la lire : MAL n'autorise pas les autres sites).
 */
export const MSG_MAL = "dme:mal";

export type MalReply =
  | { ok: true; stats: MalStats }
  /** access : myanimelist.net non autorisé ; failed : réseau, délai, code HTTP ; parse : page illisible */
  | { ok: false; reason: "access" | "failed" | "parse" };

export type Message =
  | { type: typeof MSG_SYNC }
  | { type: typeof MSG_FETCH; url: string }
  | { type: typeof MSG_MAL; id: number };
