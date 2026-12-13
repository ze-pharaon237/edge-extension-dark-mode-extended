import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { hasAccess, onAccessChanged } from "../shared/access";
import { loadSettings, onSettingsChanged, type Settings } from "../shared/settings";

/** Réglages courants, mis à jour à chaque changement (depuis n'importe quelle page). */
export function useSettings(): Settings | null {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void loadSettings().then(setSettings);
    onSettingsChanged((next) => setSettings(next));
  }, []);
  return settings;
}

/** Accès accordé ou non, par domaine ; mis à jour quand les permissions changent. */
export function useAccess(domains: string[]): Record<string, boolean> {
  const [access, setAccess] = useState<Record<string, boolean>>({});
  const key = domains.join(",");
  useEffect(() => {
    const check = () =>
      void Promise.all(domains.map(hasAccess)).then((ok) =>
        setAccess(Object.fromEntries(domains.map((d, i) => [d, ok[i] ?? false]))),
      );
    check();
    onAccessChanged(check);
  }, [key]);
  return access;
}

export function Switch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Texte à côté de l'interrupteur ; sans texte, `ariaLabel` le nomme. */
  label?: ComponentChildren;
  ariaLabel?: string;
  hint?: ComponentChildren;
  disabled?: boolean;
}) {
  return (
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        aria-label={props.ariaLabel}
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      {(props.label || props.hint) && (
        <span class="text">
          {props.label}
          {props.hint && <small>{props.hint}</small>}
        </span>
      )}
    </label>
  );
}

/** Une ligne de réglage (options) : libellé à gauche, contrôle et aide à droite. */
export function Field(props: {
  label: ComponentChildren;
  help?: ComponentChildren;
  /** Réglage sans effet pour l'instant : libellé grisé. */
  disabled?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div class={props.disabled ? "field disabled" : "field"}>
      <div class="field-label">{props.label}</div>
      <div class="field-control">
        {props.children}
        {props.help && <div class="field-help">{props.help}</div>}
      </div>
    </div>
  );
}

export function Header(props: { children?: ComponentChildren }) {
  return (
    <div class="header">
      <img src="../icons/icon-48.png" alt="" />
      <h1>Dark Mode Extended</h1>
      <span class="version dim">v{__VERSION__}</span>
      {props.children}
    </div>
  );
}
