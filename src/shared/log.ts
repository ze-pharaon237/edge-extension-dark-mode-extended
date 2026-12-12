// Logs console avec niveaux, heure et contexte : 14:03:27.512 [DME:bg] …
// Le niveau vient des réglages ; tant qu'ils ne sont pas chargés, il est à "info".

export type LogLevel = "error" | "warn" | "info" | "debug";

export const LOG_LEVELS: LogLevel[] = ["error", "warn", "info", "debug"];

const ORDER: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, debug: 3 };

let current: LogLevel = "info";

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

function clock(t: number): string {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function createLogger(context: string): Logger {
  const prefix = `[DME:${context}]`;
  const at =
    (level: LogLevel, write: (...args: unknown[]) => void) =>
    (...args: unknown[]) => {
      if (ORDER[level] <= ORDER[current]) write(`${clock(Date.now())} ${prefix}`, ...args);
    };
  return {
    error: at("error", console.error),
    warn: at("warn", console.warn),
    info: at("info", console.info),
    debug: at("debug", console.debug),
  };
}
