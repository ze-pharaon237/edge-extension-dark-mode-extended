// Messages entre les pages de l'extension, les content scripts et le service worker.

/** Demande au service worker de synchroniser ; il répond une fois les règles à jour. */
export const MSG_SYNC = "dme:sync";

export type Message = { type: typeof MSG_SYNC };
