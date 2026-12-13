// Réglages d'une fonctionnalité de module, une ligne par réglage (libellé à gauche,
// contrôle et aide à droite) : couleurs, choix, listes, ordre, raccourcis clavier, accès
// à un site tiers.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { FeatureAccess, FeatureDef, OptionCondition, OptionDef, OptionValue, OptionValues } from "../modules/types";
import { onAccessChanged } from "../shared/access";
import { comboKey, keyCombo, keyLabel } from "../shared/keys";
import { LIST_MAX_ITEMS, LIST_MAX_LENGTH, cleanList, readOrder, writeOrder, type OrderEntry } from "../shared/settings";
import { Field, Switch } from "../ui/components";

/** Condition d'un réglage remplie (ou pas de condition). */
function conditionMet(cond: OptionCondition | undefined, values: OptionValues): boolean {
  return !cond || cond.values.includes(String(values[cond.option]));
}

/** Accès à un site tiers dont la fonctionnalité a besoin : état et bouton pour l'autoriser. */
export function FeatureAccessRow(props: { access: FeatureAccess; values: OptionValues; disabled: boolean }) {
  const { access } = props;
  const [granted, setGranted] = useState<boolean | null>(null);
  const key = access.origins.join(",");
  useEffect(() => {
    const check = () => void chrome.permissions.contains({ origins: access.origins }).then(setGranted);
    check();
    onAccessChanged(check);
  }, [key]);
  if (!conditionMet(access.requires, props.values) || granted === null) return null;
  return (
    <Field label={`Accès à ${access.site}`} help={access.why} disabled={props.disabled}>
      {granted ? (
        <div class="row">
          <span class="ok">Autorisé</span>
          <button type="button" onClick={() => void chrome.permissions.remove({ origins: access.origins })}>
            Retirer
          </button>
        </div>
      ) : (
        // permissions.request : directement depuis le clic
        <button type="button" class="primary" onClick={() => void chrome.permissions.request({ origins: access.origins })}>
          Autoriser {access.site}
        </button>
      )}
    </Field>
  );
}

/** Liste ordonnée : flèches pour déplacer, retrait, ajout libre ou depuis les suggestions. */
function ListOption(props: {
  option: Extract<OptionDef, { type: "list" }>;
  items: string[];
  disabled: boolean;
  onChange: (items: string[]) => void;
}) {
  const { option, items, disabled, onChange } = props;
  const [input, setInput] = useState("");
  const has = (name: string) => items.some((i) => i.toLowerCase() === name.trim().toLowerCase());
  const add = (name: string) => {
    if (name.trim() && !has(name)) onChange(cleanList([...items, name]));
  };
  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const suggestions = (option.suggestions ?? []).filter((s) => !has(s));

  return (
    <Field label={option.label} help={option.hint} disabled={disabled}>
      <ol class="list boxed">
        {items.map((item, i) => (
          <li class="row" key={item}>
            <span class="rank dim">{i + 1}</span>
            <span class="grow">{item}</span>
            <button type="button" class="icon" aria-label={`Monter ${item}`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
              ↑
            </button>
            <button
              type="button"
              class="icon"
              aria-label={`Descendre ${item}`}
              disabled={disabled || i === items.length - 1}
              onClick={() => move(i, i + 1)}
            >
              ↓
            </button>
            <button type="button" disabled={disabled} onClick={() => onChange(items.filter((x) => x !== item))}>
              Retirer
            </button>
          </li>
        ))}
        {!items.length && <li class="dim">Liste vide : sans effet.</li>}
      </ol>
      {suggestions.length > 0 && (
        <div class="row wrap">
          {suggestions.map((s) => (
            <button type="button" key={s} disabled={disabled} onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
      {items.length < LIST_MAX_ITEMS && (
        <form
          class="row boxed"
          onSubmit={(e) => {
            e.preventDefault();
            add(input);
            setInput("");
          }}
        >
          <input
            class="grow"
            placeholder="Autre nom"
            maxLength={LIST_MAX_LENGTH}
            value={input}
            disabled={disabled}
            onInput={(e) => setInput(e.currentTarget.value)}
          />
          <button type="submit" disabled={disabled || !input.trim() || has(input)}>
            Ajouter
          </button>
        </form>
      )}
    </Field>
  );
}

/** Éléments fixes : une case pour chacun, flèches pour l'ordre d'affichage. */
function OrderOption(props: {
  option: Extract<OptionDef, { type: "order" }>;
  value: OptionValue;
  disabled: boolean;
  onChange: (value: string[]) => void;
}) {
  const { option, disabled } = props;
  const entries = readOrder(props.value);
  const label = (id: string) => option.items.find((i) => i.id === id);
  const change = (next: OrderEntry[]) => props.onChange(writeOrder(next));
  const move = (from: number, to: number) => {
    const next = [...entries];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  return (
    <Field label={option.label} help={option.hint} disabled={disabled}>
      <ol class="list boxed order-option">
        {entries.map((e, i) => {
          const item = label(e.id);
          const name = item?.label ?? e.id;
          return (
            <li class="row" key={e.id}>
              <label class="grow order-item">
                <input
                  type="checkbox"
                  checked={e.on}
                  disabled={disabled}
                  onChange={(ev) => change(entries.map((x) => (x.id === e.id ? { ...x, on: ev.currentTarget.checked } : x)))}
                />
                <span class={e.on ? "" : "dim"}>
                  {name}
                  {item?.hint && <small class="block dim">{item.hint}</small>}
                </span>
              </label>
              <button type="button" class="icon" aria-label={`Monter ${name}`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                ↑
              </button>
              <button
                type="button"
                class="icon"
                aria-label={`Descendre ${name}`}
                disabled={disabled || i === entries.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ol>
    </Field>
  );
}

/** Raccourci clavier : clic, puis appui sur la touche voulue (Échap annule). */
function KeyOption(props: {
  option: Extract<OptionDef, { type: "key" }>;
  value: string;
  disabled: boolean;
  /** Réglage qui utilise déjà cette combinaison, s'il y en a un. */
  takenBy: (combo: string) => string | null;
  /** Raccourci du site que cette combinaison remplace, s'il y en a un. */
  replaces: (combo: string) => string | null;
  onChange: (combo: string) => void;
}) {
  const { option, value, disabled, onChange } = props;
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");

  const onKeyDown = (e: KeyboardEvent) => {
    if (!recording) return;
    // Tab : on quitte le champ, comme d'habitude
    if (e.key === "Tab") return setRecording(false);
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") return setRecording(false);
    const combo = keyCombo(e);
    if (!combo) return; // modificateur seul : on attend la touche
    const other = props.takenBy(combo);
    setRecording(false);
    if (other) return setError(`${keyLabel(combo)} est déjà utilisé par « ${other} ».`);
    setError("");
    onChange(combo);
  };

  const replaced = value ? props.replaces(value) : null;
  return (
    <Field label={option.label} help={option.hint} disabled={disabled}>
      <div class="row">
        <button
          type="button"
          class={`key-input${recording ? " recording" : ""}`}
          aria-label={`${option.label} : ${keyLabel(value)}. Cliquer puis appuyer sur la touche voulue.`}
          disabled={disabled}
          onClick={() => (setError(""), setRecording(true))}
          onKeyDown={onKeyDown}
          onBlur={() => setRecording(false)}
        >
          {recording ? "Appuie sur une touche…" : <kbd class={value ? "" : "dim"}>{keyLabel(value)}</kbd>}
        </button>
        {value && (
          <button type="button" disabled={disabled} onClick={() => (setError(""), onChange(""))}>
            Aucun
          </button>
        )}
        {value !== option.default && (
          <button type="button" disabled={disabled} onClick={() => (setError(""), onChange(option.default))}>
            Par défaut
          </button>
        )}
      </div>
      {replaced && <div class="field-help warn">Remplace le raccourci du site : {replaced}.</div>}
      {error && <div class="field-help error">{error}</div>}
    </Field>
  );
}

/** Raccourcis propres au site, en lecture seule (coupés si leur case est décochée). */
function SiteKeys(props: { siteKeys: NonNullable<FeatureDef["siteKeys"]>; off: boolean }) {
  const { siteKeys, off } = props;
  return (
    <>
      <h3 class="field-section">{siteKeys.title}</h3>
      {siteKeys.keys.map((k) => (
        <Field key={k.combo} label={<kbd>{keyLabel(k.combo)}</kbd>} disabled={off}>
          <span class={off ? "dim" : ""}>
            {k.label}
            {off && " (coupé)"}
          </span>
        </Field>
      ))}
    </>
  );
}

export function FeatureOptions(props: {
  options: OptionDef[];
  siteKeys?: FeatureDef["siteKeys"];
  values: OptionValues;
  disabled: boolean;
  onChange: (id: string, value: OptionValue) => void;
}) {
  const { values, onChange, siteKeys } = props;
  // Raccourcis du site coupés par leur case (sans effet quand la fonctionnalité est coupée)
  const siteKeysCut = !!siteKeys?.toggle && values[siteKeys.toggle] === false;
  const takenBy = (id: string) => (combo: string) =>
    props.options.find((o) => o.type === "key" && o.id !== id && values[o.id] === combo)?.label ?? null;
  const replaces = (combo: string) => {
    if (!siteKeys || siteKeysCut) return null;
    const k = siteKeys.keys.find((k) => k.combo === combo || (k.anyModifier && comboKey(k.combo) === comboKey(combo)));
    return k ? `${keyLabel(k.combo)} (${k.label.toLowerCase()})` : null;
  };

  const control = (o: OptionDef, disabled: boolean) => {
    switch (o.type) {
      case "list":
        return (
          <ListOption
            option={o}
            items={Array.isArray(values[o.id]) ? (values[o.id] as string[]) : []}
            disabled={disabled}
            onChange={(items) => onChange(o.id, items)}
          />
        );
      case "order":
        return <OrderOption option={o} value={values[o.id]!} disabled={disabled} onChange={(v) => onChange(o.id, v)} />;
      case "key":
        return (
          <KeyOption
            option={o}
            value={String(values[o.id] ?? "")}
            disabled={disabled}
            takenBy={takenBy(o.id)}
            replaces={replaces}
            onChange={(v) => onChange(o.id, v)}
          />
        );
      case "toggle":
        return (
          <Field label={o.label} help={o.hint} disabled={disabled}>
            <Switch ariaLabel={o.label} checked={values[o.id] === true} disabled={disabled} onChange={(v) => onChange(o.id, v)} />
          </Field>
        );
      case "color":
        return (
          <Field label={o.label} disabled={disabled}>
            <div class="row">
              <input
                type="color"
                aria-label={o.label}
                value={String(values[o.id])}
                disabled={disabled}
                // onChange : à la fermeture du sélecteur, pas à chaque mouvement (quota de chrome.storage.sync)
                onChange={(e) => onChange(o.id, e.currentTarget.value)}
              />
              {values[o.id] !== o.default && (
                <button type="button" disabled={disabled} onClick={() => onChange(o.id, o.default)}>
                  Par défaut
                </button>
              )}
            </div>
          </Field>
        );
      case "choice":
        return (
          <Field label={o.label} help={o.hint} disabled={disabled}>
            <select
              aria-label={o.label}
              value={String(values[o.id])}
              disabled={disabled}
              onChange={(e) => onChange(o.id, e.currentTarget.value)}
            >
              {o.choices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
        );
    }
  };

  return (
    <>
      {siteKeys && <SiteKeys siteKeys={siteKeys} off={siteKeysCut && !props.disabled} />}
      {props.options.map((o) => (
        <Fragment key={o.id}>
          {o.section && <h3 class="field-section">{o.section}</h3>}
          {/* Réglage grisé quand la fonctionnalité est coupée ou que sa condition n'est pas remplie */}
          {control(o, props.disabled || !conditionMet(o.requires, values))}
        </Fragment>
      ))}
    </>
  );
}
