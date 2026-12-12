// Raccourcis clavier : une combinaison s'écrit « Ctrl+Alt+Shift+Meta+<touche> »
// (modificateurs dans cet ordre, chacun facultatif), la touche étant `KeyboardEvent.key`
// en minuscules pour un caractère (« l », « / », « Ctrl++ »), telle quelle pour une
// touche nommée (« ArrowLeft », « F2 »). Chaîne vide : aucun raccourci.
//
// Maj ne compte que pour les lettres, l'espace et les touches nommées : pour les autres
// caractères, elle est déjà dans le caractère obtenu (« / » est Maj + « : » en AZERTY),
// la combinaison suit donc le caractère tapé, quelle que soit la disposition du clavier.

/** Ce qui est lu d'un événement clavier (testable sans DOM). */
export interface KeyInput {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Touches qui ne font pas un raccourci à elles seules. */
const NOT_A_KEY = new Set(["", "Control", "Alt", "AltGraph", "Shift", "Meta", "OS", "CapsLock", "NumLock", "Dead", "Unidentified", "Process"]);

const COMBO = /^(Ctrl\+)?(Alt\+)?(Shift\+)?(Meta\+)?(.|[A-Z][A-Za-z0-9]+)$/u;

/** Combinaison d'un appui, ou null pour un modificateur seul. */
export function keyCombo(e: KeyInput): string | null {
  if (NOT_A_KEY.has(e.key)) return null;
  const char = [...e.key].length === 1;
  const letter = /^\p{L}$/u.test(e.key);
  // AltGr (Windows) arrive comme Ctrl + Alt : pour un caractère autre qu'une lettre
  // (« @ », « # » en AZERTY), c'est le caractère qui compte
  const altGr = char && !letter && e.ctrlKey && e.altKey;
  const parts: string[] = [];
  if (e.ctrlKey && !altGr) parts.push("Ctrl");
  if (e.altKey && !altGr) parts.push("Alt");
  if (e.shiftKey && (!char || letter || e.key === " ")) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(char ? e.key.toLowerCase() : e.key);
  return parts.join("+");
}

/** Combinaison bien formée (ou vide : aucun raccourci). */
export function isKeyCombo(value: unknown): value is string {
  return typeof value === "string" && (value === "" || (value.length <= 40 && COMBO.test(value)));
}

/** Touche d'une combinaison, sans ses modificateurs. */
export function comboKey(combo: string): string {
  return COMBO.exec(combo)?.[5] ?? combo;
}

const KEY_NAMES: Record<string, string> = {
  " ": "Espace",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Escape: "Échap",
  Enter: "Entrée",
  Backspace: "Retour arrière",
  Delete: "Suppr",
  Insert: "Inser",
  Home: "Début",
  End: "Fin",
  PageUp: "Page préc.",
  PageDown: "Page suiv.",
  Tab: "Tab",
};

const MOD_NAMES: Record<string, string> = { Ctrl: "Ctrl", Alt: "Alt", Shift: "Maj", Meta: "Win" };

/** Combinaison lisible : « Ctrl + Maj + L », « ← », « Espace ». */
export function keyLabel(combo: string): string {
  const m = COMBO.exec(combo);
  if (!combo || !m) return "Aucun";
  const mods = m.slice(1, 5).filter(Boolean).map((p) => MOD_NAMES[p!.slice(0, -1)]!);
  const key = m[5]!;
  return [...mods, KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key)].join(" + ");
}

/** Champ de saisie (où les touches tapées sont du texte, pas des raccourcis). */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return target.matches("input, textarea, select");
}
