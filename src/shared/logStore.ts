// Journal des dernières lignes de log, affiché dans les options (rubrique Log).
//   - pages de l'extension et onglets : les lignes sont regroupées puis envoyées au service
//     worker (relayLogs) ;
//   - service worker : seul à écrire le journal (pas d'écritures concurrentes), dans
//     chrome.storage.session (effacé à la fermeture du navigateur), LOG_MAX lignes au plus.
// Seules les lignes qui passent le niveau de log réglé sont gardées.
import { LOG_LEVELS, LOG_TEXT_MAX, setLogSink, type LogLine } from "./log";
import { MSG_LOG } from "./messages";

export const LOG_KEY = "log";
export const LOG_MAX = 500;
/** Regroupement des lignes avant envoi ou écriture (ms). */
const FLUSH_DELAY = 400;

/** Pages et onglets : chaque ligne part au service worker, par paquets. */
export function relayLogs(where: string): void {
  let pending: LogLine[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    const lines = pending;
    pending = [];
    // Extension rechargée ou worker indisponible : les lignes restent dans la console
    void chrome.runtime.sendMessage({ type: MSG_LOG, lines }).catch(() => {});
  };
  setLogSink((line) => {
    pending.push({ ...line, where });
    if (pending.length >= 50) flush();
    else timer ??= setTimeout(flush, FLUSH_DELAY);
  });
}

/** Ligne reçue d'un message : bien formée, textes bornés ; sinon null. */
export function cleanLine(x: unknown): LogLine | null {
  const l = x as Partial<LogLine> | null;
  if (!l || typeof l !== "object" || typeof l.t !== "number" || !LOG_LEVELS.includes(l.level!)) return null;
  if (typeof l.ctx !== "string" || typeof l.text !== "string") return null;
  return {
    t: l.t,
    level: l.level!,
    ctx: l.ctx.slice(0, 40),
    text: l.text.slice(0, LOG_TEXT_MAX),
    ...(typeof l.where === "string" ? { where: l.where.slice(0, 120) } : {}),
  };
}

/** Service worker : journal en mémoire, relu au réveil, écrit par paquets. */
export function createLogStore() {
  let lines: LogLine[] | null = null;
  let loading: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const load = () =>
    (loading ??= chrome.storage.session.get(LOG_KEY).then((v) => {
      const saved = Array.isArray(v[LOG_KEY]) ? (v[LOG_KEY] as unknown[]).map(cleanLine).filter((l) => l !== null) : [];
      // Lignes arrivées pendant la lecture : après celles déjà gardées
      lines = [...saved, ...(lines ?? [])];
    }));
  const save = () => {
    timer = null;
    if (lines) void chrome.storage.session.set({ [LOG_KEY]: lines });
  };

  return {
    add(added: LogLine[]): void {
      (lines ??= []).push(...added);
      if (lines.length > LOG_MAX) lines.splice(0, lines.length - LOG_MAX);
      void load().then(() => {
        if (lines!.length > LOG_MAX) lines!.splice(0, lines!.length - LOG_MAX);
        timer ??= setTimeout(save, FLUSH_DELAY);
      });
    },
    async clear(): Promise<void> {
      await load();
      lines = [];
      if (timer) clearTimeout(timer);
      timer = null;
      await chrome.storage.session.remove(LOG_KEY);
    },
  };
}
