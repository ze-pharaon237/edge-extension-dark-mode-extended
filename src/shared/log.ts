// Logs console avec niveaux, heure et contexte : 14:03:27.512 [DME:bg] …
// Le niveau vient des réglages ; tant qu'ils ne sont pas chargés, il est à "info".
// Chaque ligne écrite part aussi, en texte, vers un récepteur (setLogSink) : le journal
// des dernières lignes affiché dans les options (voir logStore.ts).

export type LogLevel = "error" | "warn" | "info" | "debug";

export const LOG_LEVELS: LogLevel[] = ["error", "warn", "info", "debug"];

const ORDER: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, debug: 3 };

let current: LogLevel = "info";

/** Une ligne de log, en texte. */
export interface LogLine {
  /** Heure (ms) */
  t: number;
  level: LogLevel;
  /** Contexte du logger (bg, page, voiranime…) */
  ctx: string;
  text: string;
  /** Où : site de l'onglet, service worker, options… */
  where?: string;
}

/** Longueur maximale du texte d'une ligne. */
export const LOG_TEXT_MAX = 1000;

let sink: ((line: LogLine) => void) | null = null;

/** Reçoit chaque ligne écrite (une seule fois par contexte d'exécution). */
export function setLogSink(fn: ((line: LogLine) => void) | null): void {
  sink = fn;
}

function argText(a: unknown): string {
  if (typeof a === "string") return a;
  if (a instanceof Error) return `${a.name}: ${a.message}`;
  try {
    return JSON.stringify(a) ?? String(a);
  } catch {
    return String(a);
  }
}

/** Arguments d'un log en une ligne de texte. */
export function logText(args: unknown[]): string {
  const text = args.map(argText).join(" ");
  return text.length > LOG_TEXT_MAX ? `${text.slice(0, LOG_TEXT_MAX - 1)}…` : text;
}

export function setLogLevel(level: LogLevel): void {
  current = level;
}

export interface Logger {
  error(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  info(...args: unknown[]): void;
  debug(...args: unknown[]): void;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function clock(t: number): string {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function createLogger(context: string): Logger {
  const prefix = `[DME:${context}]`;
  const at =
    (level: LogLevel, write: (...args: unknown[]) => void) =>
    (...args: unknown[]) => {
      if (ORDER[level] > ORDER[current]) return;
      const t = Date.now();
      write(`${clock(t)} ${prefix}`, ...args);
      sink?.({ t, level, ctx: context, text: logText(args) });
    };
  return {
    error: at("error", console.error),
    warn: at("warn", console.warn),
    info: at("info", console.info),
    debug: at("debug", console.debug),
  };
}
