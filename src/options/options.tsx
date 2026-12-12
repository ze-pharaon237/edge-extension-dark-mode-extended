// Page d'options : menu à gauche, une page par rubrique (Général, Filtres, un module par
// page, Sauvegarde, Log). La page courante est dans l'adresse (#general, #filters,
// #module-<id>, #backup, #log).
import { Fragment, render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { MODULES, getModule } from "../modules";
import type {
  CacheUse,
  FeatureAccess,
  FeatureDef,
  ModuleDef,
  OptionCondition,
  OptionDef,
  OptionValue,
  OptionValues,
} from "../modules/types";
import { onAccessChanged, removeAccess, requestAccess, requestAllSitesAccess } from "../shared/access";
import {
  BACKUP_MAX_BYTES,
  applyBackup,
  backupFileName,
  makeBackup,
  missingOrigins,
  readBackup,
  resetSettings,
  type Backup,
} from "../shared/backup";
import { cacheClear, cacheStats } from "../shared/cache";
import { normalizeDomain } from "../shared/domains";
import { comboKey, keyCombo, keyLabel } from "../shared/keys";
import { LOG_LEVELS, clock, type LogLevel, type LogLine } from "../shared/log";
import { LOG_KEY, relayLogs } from "../shared/logStore";
import { MSG_LOG_CLEAR } from "../shared/messages";
import {
  LIST_MAX_ITEMS,
  LIST_MAX_LENGTH,
  cleanList,
  readOrder,
  updateSettings,
  writeOrder,
  type OrderEntry,
  type Settings,
} from "../shared/settings";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

const set = (change: (s: Settings) => void) => void updateSettings(change);

/** Retire l'accès à un domaine s'il ne sert plus nulle part (modules, inclusion). */
function releaseAccess(settings: Settings, domain: string): void {
  const count =
    settings.filters.include.filter((d) => d === domain).length +
    MODULES.filter((m) => settings.modules[m.id]?.domains.includes(domain)).length;
  if (count <= 1) void removeAccess(domain);
}

// --- Liste de domaines (modules, inclusion, exclusion) ---

function DomainList(props: {
  domains: string[];
  needsAccess: boolean;
  empty: string;
  onAdd: (domain: string) => void;
  onRemove: (domain: string) => void;
}) {
  const access = useAccess(props.needsAccess ? props.domains : []);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const add = (e: Event) => {
    e.preventDefault();
    const domain = normalizeDomain(input);
    if (!domain) return setError("Nom de domaine invalide.");
    setError("");
    setInput("");
    // L'accès est demandé en premier : permissions.request exige le clic de l'utilisateur
    if (props.needsAccess) void requestAccess(domain).then(() => props.onAdd(domain));
    else props.onAdd(domain);
  };

  return (
    <>
      <ul class="list">
        {props.domains.map((d) => (
          <li class="row" key={d}>
            <span class="grow">{d}</span>
            {props.needsAccess &&
              (access[d] === false ? (
                <button class="primary" onClick={() => void requestAccess(d)}>
                  Autoriser l'accès
                </button>
              ) : (
                access[d] && <span class="dim">accès autorisé</span>
              ))}
            <button onClick={() => props.onRemove(d)}>Retirer</button>
          </li>
        ))}
        {!props.domains.length && <li class="dim">{props.empty}</li>}
      </ul>
      <form class="row" onSubmit={add}>
        <input
          class="grow"
          placeholder="domaine.com ou adresse complète"
          value={input}
          onInput={(e) => setInput(e.currentTarget.value)}
        />
        <button type="submit">Ajouter</button>
      </form>
      {error && <span class="error">{error}</span>}
    </>
  );
}

// --- Réglages d'une fonctionnalité ---

/** Condition d'un réglage remplie (ou pas de condition). */
function conditionMet(cond: OptionCondition | undefined, values: OptionValues): boolean {
  return !cond || cond.values.includes(String(values[cond.option]));
}

/** Accès à un site tiers dont la fonctionnalité a besoin : état et bouton pour l'autoriser. */
function FeatureAccessRow(props: { access: FeatureAccess; values: OptionValues; disabled: boolean }) {
  const { access } = props;
  const [granted, setGranted] = useState<boolean | null>(null);
  const key = access.origins.join(",");
  useEffect(() => {
    const check = () => void chrome.permissions.contains({ origins: access.origins }).then(setGranted);
    check();
    onAccessChanged(check);
  }, [key]);
  if (props.disabled || !conditionMet(access.requires, props.values) || granted === null) return null;
  return (
    <div class="row">
      <span class="grow">
        Accès à {access.site}
        <small class="block dim">{access.why}</small>
      </span>
      {granted ? (
        <>
          <span class="dim">accès autorisé</span>
          <button type="button" onClick={() => void chrome.permissions.remove({ origins: access.origins })}>
            Retirer
          </button>
        </>
      ) : (
        // permissions.request : directement depuis le clic
        <button type="button" class="primary" onClick={() => void chrome.permissions.request({ origins: access.origins })}>
          Autoriser {access.site}
        </button>
      )}
    </div>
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
    <div class="list-option">
      <span>
        {option.label}
        {option.hint && <small class="block dim">{option.hint}</small>}
      </span>
      <ol class="list">
        {items.map((item, i) => (
          <li class="row" key={item}>
            <span class="rank dim">{i + 1}</span>
            <span class="grow">{item}</span>
            <button type="button" aria-label={`Monter ${item}`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
              ↑
            </button>
            <button
              type="button"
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
          class="row"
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
    </div>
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
    <div class="list-option">
      <span>
        {option.label}
        {option.hint && <small class="block dim">{option.hint}</small>}
      </span>
      <ol class="list order-option">
        {entries.map((e, i) => {
          const item = label(e.id);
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
                  {item?.label ?? e.id}
                  {item?.hint && <small class="block dim">{item.hint}</small>}
                </span>
              </label>
              <button type="button" aria-label={`Monter ${item?.label ?? e.id}`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                ↑
              </button>
              <button
                type="button"
                aria-label={`Descendre ${item?.label ?? e.id}`}
                disabled={disabled || i === entries.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ol>
    </div>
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
    <div class="row key-option">
      <span class="grow">
        {option.label}
        {option.hint && <small class="block dim">{option.hint}</small>}
        {replaced && <small class="block warn">Remplace le raccourci du site : {replaced}.</small>}
        {error && <small class="block error">{error}</small>}
      </span>
      {value !== option.default && (
        <button type="button" disabled={disabled} onClick={() => (setError(""), onChange(option.default))}>
          Par défaut
        </button>
      )}
      {value && (
        <button type="button" disabled={disabled} onClick={() => (setError(""), onChange(""))}>
          Aucun
        </button>
      )}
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
    </div>
  );
}

/** Raccourcis propres au site, en lecture seule (coupés si leur case est décochée). */
function SiteKeys(props: { siteKeys: NonNullable<FeatureDef["siteKeys"]>; off: boolean }) {
  const { siteKeys, off } = props;
  return (
    <>
      <h4 class="option-section">{siteKeys.title}</h4>
      <ul class="list site-keys">
        {siteKeys.keys.map((k) => (
          <li class={`row${off ? " dim" : ""}`} key={k.combo}>
            <kbd>{keyLabel(k.combo)}</kbd>
            <span class="grow">
              {k.label}
              {off && " (coupé)"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function FeatureOptions(props: {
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
  return (
    <div class="feature-options">
      {siteKeys && <SiteKeys siteKeys={siteKeys} off={siteKeysCut && !props.disabled} />}
      {props.options.map((o) => {
        // Réglage grisé quand la fonctionnalité est coupée ou que sa condition n'est pas remplie
        const disabled = props.disabled || !conditionMet(o.requires, values);
        const section = o.section && <h4 class="option-section">{o.section}</h4>;
        if (o.type === "list")
          return (
            <Fragment key={o.id}>
              {section}
            <ListOption
              option={o}
              items={Array.isArray(values[o.id]) ? (values[o.id] as string[]) : []}
              disabled={disabled}
              onChange={(items) => onChange(o.id, items)}
            />
            </Fragment>
          );
        if (o.type === "order")
          return (
            <Fragment key={o.id}>
              {section}
              <OrderOption option={o} value={values[o.id]!} disabled={disabled} onChange={(v) => onChange(o.id, v)} />
            </Fragment>
          );
        if (o.type === "key")
          return (
            <Fragment key={o.id}>
              {section}
              <KeyOption
                option={o}
                value={String(values[o.id] ?? "")}
                disabled={disabled}
                takenBy={takenBy(o.id)}
                replaces={replaces}
                onChange={(v) => onChange(o.id, v)}
              />
            </Fragment>
          );
        if (o.type === "toggle")
          return (
            <Fragment key={o.id}>
              {section}
              <Switch
                label={o.label}
                hint={o.hint}
                checked={values[o.id] === true}
                disabled={disabled}
                onChange={(v) => onChange(o.id, v)}
              />
            </Fragment>
          );
        return (
          <Fragment key={o.id}>
            {section}
          <div class="row">
            <span class="grow">
              {o.label}
              {o.type === "choice" && o.hint && <small class="block dim">{o.hint}</small>}
            </span>
            {o.type === "color" ? (
              <>
                {values[o.id] !== o.default && (
                  <button type="button" disabled={disabled} onClick={() => onChange(o.id, o.default)}>
                    Par défaut
                  </button>
                )}
                <input
                  type="color"
                  aria-label={o.label}
                  value={String(values[o.id])}
                  disabled={disabled}
                  // onChange : à la fermeture du sélecteur, pas à chaque mouvement (quota de chrome.storage.sync)
                  onChange={(e) => onChange(o.id, e.currentTarget.value)}
                />
              </>
            ) : (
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
            )}
          </div>
          </Fragment>
        );
      })}
    </div>
  );
}

// --- Pages ---

function GeneralPage(props: { settings: Settings }) {
  const { settings } = props;
  const [error, setError] = useState("");
  // Appliquer partout demande l'accès à tous les sites (demandé ici, depuis le clic)
  const setApplyByDefault = (on: boolean) => {
    setError("");
    if (!on) return set((s) => (s.generic.applyByDefault = false));
    void requestAllSitesAccess().then((ok) => {
      if (ok) set((s) => (s.generic.applyByDefault = true));
      else setError("Accès à tous les sites refusé : le mode générique reste limité aux sites inclus.");
    });
  };

  return (
    <>
      <h2>Général</h2>
      <Switch label="Extension active" checked={settings.enabled} onChange={(v) => set((s) => (s.enabled = v))} />

      <h2>Mode sombre générique</h2>
      <p class="dim">
        Pour les sites sans module (hors exclusions, voir Filtres) : seuls les blocs trop clairs sont assombris et
        les textes trop sombres éclaircis, en gardant les teintes (moteur de Dark Reader).
      </p>
      <Switch
        label="Appliquer par défaut"
        hint={
          settings.generic.applyByDefault
            ? "Sur tous les sites sans module ; la liste d'inclusion n'est plus utile."
            : "Coché : sur tous les sites sans module. Décoché : seulement sur les sites inclus."
        }
        checked={settings.generic.applyByDefault}
        onChange={setApplyByDefault}
      />
      {error && <span class="error">{error}</span>}

      <h2>Caches</h2>
      <CachePanel />
    </>
  );
}

/** Cache local, module par module et catégorie par catégorie : taille, boutons pour vider. */
function CachePanel() {
  return (
    <>
      <p class="dim">Résultats de requêtes gardés en mémoire par les modules, purgés automatiquement.</p>
      {MODULES.filter((m) => m.caches?.length).map((m) => (
        <ModuleCache key={m.id} module={m} />
      ))}
    </>
  );
}

type Stats = { count: number; bytes: number };
const statsText = (s: Stats | undefined) => (s ? `${s.count} entrée(s), ${(s.bytes / 1024).toFixed(1)} Ko` : "…");

function ModuleCache(props: { module: ModuleDef }) {
  const { module } = props;
  const scope = `${module.id}:`;
  const caches: CacheUse[] = module.caches ?? [];
  const [stats, setStats] = useState<Record<string, Stats>>({});
  const refresh = () =>
    void Promise.all([cacheStats(scope), ...caches.map((c) => cacheStats(scope + c.prefix))]).then(([all, ...each]) =>
      setStats(Object.fromEntries([["", all!], ...caches.map((c, i) => [c.prefix, each[i]!])])),
    );
  useEffect(refresh, []);
  const clear = (prefix: string) => void cacheClear(scope + prefix).then(refresh);
  return (
    <div class="card">
      <div class="row">
        <h3 class="grow">
          Module {module.name}
          <small class="block dim">{statsText(stats[""])}</small>
        </h3>
        <button type="button" disabled={!stats[""]?.count} onClick={() => clear("")}>
          Tout vider
        </button>
      </div>
      {caches.map((c) => (
        <div class="row" key={c.prefix}>
          <span class="grow">
            {c.label}
            <small class="block dim">{statsText(stats[c.prefix])}</small>
          </span>
          <button type="button" disabled={!stats[c.prefix]?.count} onClick={() => clear(c.prefix)}>
            Vider
          </button>
        </div>
      ))}
    </div>
  );
}

function FiltersPage(props: { settings: Settings }) {
  const { settings } = props;
  return (
    <>
      <h2>Filtres</h2>
      <p class="dim">
        Chaque domaine couvre aussi ses sous-domaines. L'exclusion l'emporte sur tout, modules compris.
        {settings.generic.applyByDefault
          ? " Le mode générique est appliqué par défaut (Général) : l'inclusion n'a pas d'effet."
          : " Sans module, l'extension ne fait rien sauf sur les sites inclus."}
      </p>
      <div class="card">
        <h3>Inclusion — mode sombre générique</h3>
        <DomainList
          domains={settings.filters.include}
          needsAccess
          empty="Aucun site inclus."
          onAdd={(d) => set((s) => !s.filters.include.includes(d) && s.filters.include.push(d))}
          onRemove={(d) => {
            set((s) => (s.filters.include = s.filters.include.filter((x) => x !== d)));
            releaseAccess(settings, d);
          }}
        />
      </div>
      <div class="card">
        <h3>Exclusion — rien du tout</h3>
        <DomainList
          domains={settings.filters.exclude}
          needsAccess={false}
          empty="Aucun site exclu."
          onAdd={(d) => set((s) => !s.filters.exclude.includes(d) && s.filters.exclude.push(d))}
          onRemove={(d) => set((s) => (s.filters.exclude = s.filters.exclude.filter((x) => x !== d)))}
        />
      </div>
    </>
  );
}

function ModulePage(props: { module: ModuleDef; settings: Settings }) {
  const { module, settings } = props;
  const ms = settings.modules[module.id]!;
  return (
    <>
      <h2>{module.name}</h2>
      <Switch label="Module actif" checked={ms.enabled} onChange={(v) => set((s) => (s.modules[module.id]!.enabled = v))} />
      <div class="card">
        <h3>Domaines</h3>
        <p class="dim">Le site change d'adresse ? Ajoute la nouvelle ici.</p>
        <DomainList
          domains={ms.domains}
          needsAccess
          empty="Aucun domaine : le module ne s'applique nulle part."
          onAdd={(d) =>
            set((s) => {
              const list = s.modules[module.id]!.domains;
              if (!list.includes(d)) list.push(d);
            })
          }
          onRemove={(d) => {
            set((s) => {
              const m = s.modules[module.id]!;
              m.domains = m.domains.filter((x) => x !== d);
            });
            releaseAccess(settings, d);
          }}
        />
      </div>
      <div class="card">
        <h3>Fonctionnalités</h3>
        {module.features.filter((f) => !f.required).map((f) => (
          <Fragment key={f.id}>
            <Switch
              label={f.name}
              hint={f.description}
              checked={ms.features[f.id]?.enabled ?? false}
              disabled={!ms.enabled}
              onChange={(v) => set((s) => (s.modules[module.id]!.features[f.id]!.enabled = v))}
            />
            {f.options?.length || f.siteKeys ? (
              <FeatureOptions
                options={f.options ?? []}
                siteKeys={f.siteKeys}
                values={ms.features[f.id]!.values}
                disabled={!ms.enabled || !ms.features[f.id]!.enabled}
                onChange={(id, value) => set((s) => (s.modules[module.id]!.features[f.id]!.values[id] = value))}
              />
            ) : null}
            {f.access && (
              <FeatureAccessRow
                access={f.access}
                values={ms.features[f.id]!.values}
                disabled={!ms.enabled || !ms.features[f.id]!.enabled}
              />
            )}
          </Fragment>
        ))}
      </div>
    </>
  );
}

// --- Sauvegarde ---

const dateText = (iso: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "date inconnue");

/** Accès aux sites manquants pour ces réglages, et bouton pour les demander (depuis le clic). */
function MissingAccess(props: { settings: Settings }) {
  const [missing, setMissing] = useState<string[] | null>(null);
  // Réglages les plus récents, lus par l'écouteur des permissions (posé une seule fois)
  const latest = useRef(props.settings);
  latest.current = props.settings;
  const check = () => void missingOrigins(latest.current).then(setMissing);
  useEffect(check, [props.settings]);
  useEffect(() => onAccessChanged(check), []);
  if (!missing?.length) return null;
  return (
    <div class="row">
      <span class="grow warn">
        Accès aux sites à autoriser pour ces réglages.
        <small class="block dim">Sans eux, les modules et le mode générique ne s'appliquent pas sur ces sites.</small>
      </span>
      <button class="primary" onClick={() => void chrome.permissions.request({ origins: missing })}>
        Autoriser
      </button>
    </div>
  );
}

function BackupPage(props: { settings: Settings }) {
  const [withCache, setWithCache] = useState(false);
  const [pending, setPending] = useState<Backup | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const exportFile = async () => {
    const backup = await makeBackup(props.settings, withCache);
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(backup);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const pickFile = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    setError("");
    setDone("");
    setPending(null);
    if (!file) return;
    if (file.size > BACKUP_MAX_BYTES) return setError("Fichier trop lourd pour être une sauvegarde.");
    void file.text().then((text) => {
      const r = readBackup(text);
      if (r.ok) setPending(r.backup);
      else setError(r.error);
    });
  };

  const importNow = () => {
    if (!pending) return;
    void applyBackup(pending).then(() => {
      setPending(null);
      setDone("Configuration importée.");
    });
  };

  return (
    <>
      <h2>Sauvegarde</h2>
      <p class="dim">
        Toute la configuration dans un fichier, pour la retrouver après une réinstallation ou sur un autre navigateur :
        réglages, domaines, filtres, choix mémorisés (langue de la recherche, réponses à « Est-ce … ? »).
      </p>

      <div class="card">
        <h3>Exporter</h3>
        <Switch
          label="Inclure le cache"
          hint="Infos d'anime, personnages, génériques… : évite de tout relire après l'import. Fichier plus lourd."
          checked={withCache}
          onChange={setWithCache}
        />
        <div class="row">
          <button class="primary" onClick={() => void exportFile()}>
            Exporter dans un fichier
          </button>
        </div>
      </div>

      <div class="card">
        <h3>Importer</h3>
        <p class="dim">Remplace les réglages actuels ; le cache du fichier s'ajoute à celui déjà là.</p>
        <label class="row">
          <input type="file" accept=".json,application/json" onChange={pickFile} />
        </label>
        {error && <span class="error">{error}</span>}
        {pending && (
          <div class="backup-preview">
            <span>
              Sauvegarde du {dateText(pending.exported)}, version {pending.extension}
              <small class="block dim">
                Réglages, {Object.keys(pending.memory).length} choix mémorisé(s), {Object.keys(pending.cache).length} entrée(s) de
                cache.
              </small>
            </span>
            <div class="row">
              <button class="primary" onClick={importNow}>
                Importer et remplacer
              </button>
              <button onClick={() => setPending(null)}>Annuler</button>
            </div>
          </div>
        )}
        {done && <span class="dim">{done}</span>}
        <MissingAccess settings={props.settings} />
      </div>

      <div class="card">
        <h3>Réglages par défaut</h3>
        <p class="dim">
          Remet tous les réglages, domaines et filtres comme à l'installation. Les choix mémorisés, le cache et les accès aux
          sites ne changent pas.
        </p>
        <div class="row">
          {confirmReset ? (
            <>
              <span class="grow warn">Tous les réglages actuels seront perdus.</span>
              <button
                class="danger"
                onClick={() =>
                  void resetSettings().then(() => {
                    setConfirmReset(false);
                    setDone("Réglages par défaut rétablis.");
                  })
                }
              >
                Confirmer
              </button>
              <button onClick={() => setConfirmReset(false)}>Annuler</button>
            </>
          ) : (
            <button onClick={() => setConfirmReset(true)}>Revenir aux réglages par défaut</button>
          )}
        </div>
      </div>
    </>
  );
}

// --- Log ---

function useLogLines(): LogLine[] | null {
  const [lines, setLines] = useState<LogLine[] | null>(null);
  useEffect(() => {
    const read = () =>
      void chrome.storage.session.get(LOG_KEY).then((v) => setLines(Array.isArray(v[LOG_KEY]) ? (v[LOG_KEY] as LogLine[]) : []));
    read();
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && LOG_KEY in changes) read();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);
  return lines;
}

const lineText = (l: LogLine) => `${clock(l.t)} ${l.level.toUpperCase()} [${l.ctx}]${l.where ? ` (${l.where})` : ""} ${l.text}`;

function LogPage(props: { settings: Settings }) {
  const lines = useLogLines();
  const [copied, setCopied] = useState(false);
  // Plus récentes en haut
  const sorted = lines ? [...lines].sort((a, b) => b.t - a.t) : [];
  const copy = () =>
    void navigator.clipboard.writeText([...sorted].reverse().map(lineText).join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  return (
    <>
      <h2>Log</h2>
      <p class="dim">
        Dernières lignes ({sorted.length}), de tous les onglets et de l'extension, gardées jusqu'à la fermeture du navigateur.
      </p>
      <label class="row">
        <span class="grow">
          Niveau de log
          <small class="block dim">Lignes gardées ici et écrites dans la console : ce niveau et les plus graves.</small>
        </span>
        <select
          value={props.settings.logLevel}
          onChange={(e) => {
            // Valeur lue tout de suite : l'élément de l'événement n'est plus là après l'attente
            const level = e.currentTarget.value as LogLevel;
            set((s) => (s.logLevel = level));
          }}
        >
          {LOG_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <div class="row">
        <button disabled={!sorted.length} onClick={copy}>
          {copied ? "Copié" : "Copier"}
        </button>
        <button disabled={!sorted.length} onClick={() => void chrome.runtime.sendMessage({ type: MSG_LOG_CLEAR })}>
          Vider
        </button>
      </div>
      {lines && (
        <ol class="log-lines">
          {sorted.map((l, i) => (
            <li key={`${l.t}-${i}`} class={`log-${l.level}`}>
              <span class="log-time">{clock(l.t)}</span>
              <span class="log-level">{l.level}</span>
              <span class="log-ctx">
                {l.ctx}
                {l.where && <small class="block">{l.where}</small>}
              </span>
              <span class="log-text">{l.text}</span>
            </li>
          ))}
          {!sorted.length && <li class="dim">Aucune ligne.</li>}
        </ol>
      )}
    </>
  );
}

// --- Navigation ---

function usePage(): string {
  const read = () => location.hash.slice(1) || "general";
  const [page, setPage] = useState(read);
  useEffect(() => {
    const onHash = () => setPage(read());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  return page;
}

function Options() {
  const settings = useSettings();
  const page = usePage();
  if (!settings) return null;

  const link = (id: string, label: string) => (
    <a href={`#${id}`} class={page === id ? "active" : ""}>
      {label}
    </a>
  );
  const module = page.startsWith("module-") ? getModule(page.slice(7)) : undefined;

  return (
    <div class="layout">
      <nav class="sidebar">
        <Header />
        {link("general", "Général")}
        {link("filters", "Filtres")}
        <span class="nav-title">Modules</span>
        {MODULES.map((m) => link(`module-${m.id}`, m.name))}
        <span class="nav-title">Outils</span>
        {link("backup", "Sauvegarde")}
        {link("log", "Log")}
      </nav>
      <main class="page">
        {module ? (
          <ModulePage module={module} settings={settings} />
        ) : page === "filters" ? (
          <FiltersPage settings={settings} />
        ) : page === "backup" ? (
          <BackupPage settings={settings} />
        ) : page === "log" ? (
          <LogPage settings={settings} />
        ) : (
          <GeneralPage settings={settings} />
        )}
      </main>
    </div>
  );
}

relayLogs("options");
render(<Options />, document.getElementById("app")!);
