// Pages « Import / export », « Log » et « Permissions » des options.
import { useEffect, useState } from "preact/hooks";
import { MODULES } from "../modules";
import { ALL_SITES } from "../shared/access";
import { BACKUP_MAX_BYTES, applyBackup, backupFileName, makeBackup, readBackup, resetSettings, type Backup } from "../shared/backup";
import { matchPatterns } from "../shared/domains";
import { LOG_LEVELS, clock, type LogLevel, type LogLine } from "../shared/log";
import { LOG_KEY } from "../shared/logStore";
import { MSG_LOG_CLEAR } from "../shared/messages";
import type { Settings } from "../shared/settings";
import { Field, Switch } from "../ui/components";
import { MissingAccess, set, type SectionProps } from "./shared";

// --- Import / export ---

const dateText = (iso: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "date inconnue");

export function BackupSection(props: SectionProps) {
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
      <p class="dim">
        Toute la configuration dans un fichier, pour la retrouver après une réinstallation ou sur un autre navigateur :
        réglages, domaines, filtres, choix mémorisés (langue de la recherche, réponses à « Est-ce … ? »).
      </p>

      <Field label="Exporter" help="Fichier JSON, à garder ou à importer ailleurs.">
        <Switch
          label="Inclure le cache"
          hint="Infos d'anime, personnages, génériques… : évite de tout relire après l'import. Fichier plus lourd."
          checked={withCache}
          onChange={setWithCache}
        />
        <button class="primary" onClick={() => void exportFile()}>
          Exporter dans un fichier
        </button>
      </Field>

      <Field label="Importer" help="Remplace les réglages actuels ; le cache du fichier s'ajoute à celui déjà là.">
        <input type="file" accept=".json,application/json" onChange={pickFile} />
        {error && <span class="error">{error}</span>}
        {pending && (
          <div class="backup-preview">
            <span>
              Export du {dateText(pending.exported)}, version {pending.extension}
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
        {done && <span class="ok">{done}</span>}
        <MissingAccess settings={props.settings} />
      </Field>

      <Field
        label="Réglages par défaut"
        help="Remet tous les réglages, domaines et filtres comme à l'installation. Les choix mémorisés, le cache et les accès aux sites ne changent pas."
      >
        <div class="row">
          {confirmReset ? (
            <>
              <span class="warn">Tous les réglages actuels seront perdus.</span>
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
      </Field>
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

export function LogSection(props: SectionProps) {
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
      <p class="dim">
        Dernières lignes ({sorted.length}), de tous les onglets et de l'extension, gardées jusqu'à la fermeture du navigateur.
      </p>
      <Field label="Niveau de log" help="Lignes gardées ici et écrites dans la console : ce niveau et les plus graves.">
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
      </Field>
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

// --- Permissions ---

/** Permissions du manifeste, toujours accordées. */
const REQUIRED: { name: string; why: string }[] = [
  { name: "storage", why: "Réglages (synchronisés par le navigateur), cache, choix mémorisés et log." },
  { name: "scripting", why: "Appliquer le thème et les scripts des modules sur les sites autorisés." },
  {
    name: "declarativeNetRequest",
    why: "Bloquer les feuilles de style d'un site dont le module réécrit tout le thème (VoirAnime).",
  },
  { name: "activeTab", why: "Connaître le site de l'onglet courant, dans la popup." },
];

const ALL = ALL_SITES[0]!;
/** Clé d'une ligne : ses motifs */
const rowKey = (r: AccessRow) => r.origins.join(" ");

/**
 * Un accès à un site : demandé par les réglages (domaines, inclusion, fonctionnalités) ou
 * seulement accordé. Un domaine regroupe ses deux motifs (lui et ses sous-domaines).
 */
interface AccessRow {
  label: string;
  origins: string[];
  uses: string[];
  /** Sert à quelque chose d'actif en ce moment : son absence se voit. */
  active: boolean;
}

/** Usages par module, pour une ligne : « VoirAnime : Infos anime, Personnages (coupée) ». */
type FeatureUses = Map<string, string[]>;

const featureUsesText = (uses: FeatureUses) => [...uses].map(([mod, names]) => `${mod} : ${names.join(", ")}`);

/** *://domaine/* et *://*.domaine/* : un même domaine (voir shared/domains.ts) */
const domainOf = (origin: string) => /^\*:\/\/(?:\*\.)?([^/*]+)\/\*$/.exec(origin)?.[1];

function accessRows(granted: string[], s: Settings): AccessRow[] {
  const rows = new Map<string, AccessRow & { features: FeatureUses }>();
  const row = (key: string, label: string, origins: string[]) => {
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { label, origins: [], uses: [], active: false, features: new Map() }));
    for (const o of origins) if (!r.origins.includes(o)) r.origins.push(o);
    return r;
  };

  // Ce que les réglages demandent
  if (s.generic.applyByDefault) {
    const r = row(ALL, "Tous les sites", [ALL]);
    r.uses.push("Mode sombre générique, appliqué par défaut");
    r.active ||= s.enabled;
  }
  for (const d of s.filters.include) {
    const r = row(d, d, matchPatterns(d));
    r.uses.push("Filtres : inclusion");
    r.active ||= s.enabled;
  }
  for (const m of MODULES) {
    const ms = s.modules[m.id];
    for (const d of ms?.domains ?? []) {
      const r = row(d, d, matchPatterns(d));
      r.uses.push(`Module ${m.name}`);
      r.active ||= s.enabled && !!ms?.enabled;
    }
    for (const f of m.features) {
      if (!f.access) continue;
      const fs = ms?.features[f.id];
      const req = f.access.requires;
      const needed = !req || req.values.includes(String(fs?.values[req.option]));
      const on = s.enabled && !!ms?.enabled && !!fs?.enabled && needed;
      const r = row(f.access.origins.join(" "), f.access.site, f.access.origins);
      const names = r.features.get(m.name) ?? [];
      names.push(`${f.tab ?? f.name}${on ? "" : " (coupée)"}`);
      r.features.set(m.name, names);
      r.active ||= on;
    }
  }

  // Accès accordés que rien ne demande plus
  for (const o of granted) {
    const known = [...rows].find(([, r]) => r.origins.includes(o))?.[0];
    const domain = domainOf(o);
    row(known ?? domain ?? o, o === ALL ? "Tous les sites" : (domain ?? o), [o]);
  }

  return [...rows.values()]
    .map(({ features, ...r }) => ({ ...r, uses: [...r.uses, ...featureUsesText(features)] }))
    .sort((a, b) => Number(!a.uses.length) - Number(!b.uses.length) || a.label.localeCompare(b.label));
}

/** Sites appelés sans permission, d'après les fonctionnalités qui les déclarent : une ligne par fonctionnalité. */
function serviceRows(s: Settings): { site: string; url: string; uses: string[] }[] {
  const rows = new Map<string, { site: string; url: string; uses: string[] }>();
  for (const m of MODULES) {
    const ms = s.modules[m.id];
    for (const f of m.features)
      for (const sv of f.services ?? []) {
        let r = rows.get(sv.url);
        if (!r) rows.set(sv.url, (r = { site: sv.site, url: sv.url, uses: [] }));
        const on = s.enabled && !!ms?.enabled && !!ms.features[f.id]?.enabled;
        const who = `${MODULES.length > 1 ? `${m.name} · ` : ""}${f.tab ?? f.name}${on ? "" : " (coupée)"}`;
        r.uses.push(`${who} : ${sv.why}`);
      }
  }
  return [...rows.values()];
}

export function PermissionsSection({ settings }: SectionProps) {
  /** Motifs accordés explicitement */
  const [granted, setGranted] = useState<string[] | null>(null);
  /** Ligne -> accès effectif (un motif peut être couvert par « Tous les sites ») */
  const [has, setHas] = useState<Record<string, boolean>>({});
  const [incognito, setIncognito] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState("");

  const rows = granted && accessRows(granted, settings);
  const rowsKey = rows?.map(rowKey).join("|") ?? "";

  useEffect(() => {
    const load = () => void chrome.permissions.getAll().then((p) => setGranted(p.origins ?? []));
    load();
    void chrome.extension.isAllowedIncognitoAccess().then(setIncognito);
    chrome.permissions.onAdded.addListener(load);
    chrome.permissions.onRemoved.addListener(load);
    return () => {
      chrome.permissions.onAdded.removeListener(load);
      chrome.permissions.onRemoved.removeListener(load);
    };
  }, []);

  useEffect(() => {
    if (!rows) return;
    void Promise.all(rows.map((r) => chrome.permissions.contains({ origins: r.origins }))).then((ok) =>
      setHas(Object.fromEntries(rows.map((r, i) => [rowKey(r), ok[i]!]))),
    );
  }, [rowsKey, granted]);

  const remove = (row: AccessRow) => {
    setConfirm("");
    // Sans l'accès à tous les sites, le mode générique ne peut plus s'appliquer par défaut
    if (row.origins.includes(ALL)) set((s) => (s.generic.applyByDefault = false));
    void chrome.permissions.remove({ origins: row.origins.filter((o) => granted?.includes(o)) });
  };

  const status = (r: AccessRow) => {
    const ok = has[rowKey(r)];
    if (ok === undefined) return <span class="dim">…</span>;
    if (!ok)
      return (
        <div class="row">
          <span class={r.active ? "warn" : "dim"}>Non autorisé</span>
          {/* permissions.request : directement depuis le clic */}
          <button class={r.active ? "primary" : ""} onClick={() => void chrome.permissions.request({ origins: r.origins })}>
            Autoriser
          </button>
        </div>
      );
    // Accordé seulement par « Tous les sites » : rien à retirer ici
    if (!r.origins.some((o) => granted?.includes(o))) return <span class="ok">Autorisé (par « Tous les sites »)</span>;
    return (
      <div class="row">
        <span class="ok">Autorisé</span>
        {confirm === rowKey(r) ? (
          <>
            <button class="danger" onClick={() => remove(r)}>
              Confirmer
            </button>
            <button onClick={() => setConfirm("")}>Annuler</button>
          </>
        ) : (
          <button onClick={() => setConfirm(rowKey(r))}>Retirer</button>
        )}
      </div>
    );
  };

  const services = serviceRows(settings);

  return (
    <>
      <h3 class="field-section">Accès aux sites</h3>
      <p class="dim">
        Ceux que demandent les réglages (domaines des modules, inclusion, fonctionnalités) et ceux déjà accordés. Retirer un
        accès coupe ce qui s'en sert sur ce site.
      </p>
      <MissingAccess settings={settings} />
      {rows === null ? (
        <p class="dim">Chargement…</p>
      ) : rows.length ? (
        rows.map((r) => (
          <Field
            key={rowKey(r)}
            label={r.label}
            help={
              <>
                <span class="perm-origins">
                  {r.origins.map((o) => (
                    <code key={o}>{o}</code>
                  ))}
                </span>
                {r.uses.length ? (
                  r.uses.map((u) => <span class="block" key={u}>{u}</span>)
                ) : (
                  <span class="block warn">Ne sert plus</span>
                )}
              </>
            }
          >
            {status(r)}
          </Field>
        ))
      ) : (
        <p class="dim">Aucun site : l'extension ne s'applique nulle part.</p>
      )}

      {services.length > 0 && (
        <>
          <h3 class="field-section">Sites appelés sans permission</h3>
          <p class="dim">
            API publiques, appelées depuis la page du site : rien à autoriser. Elles reçoivent seulement le titre ou
            l'identifiant de l'anime cherché. Les images (affiches, personnages) viennent aussi des serveurs d'AniList et de
            MyAnimeList.
          </p>
          {services.map((sv) => (
            <Field
              key={sv.url}
              label={sv.site}
              help={sv.uses.map((u) => (
                <span class="block" key={u}>
                  {u}
                </span>
              ))}
            >
              <code>{sv.url}</code>
            </Field>
          ))}
        </>
      )}

      <h3 class="field-section">InPrivate</h3>
      <Field label="Fenêtres InPrivate" help="Se change dans les détails de l'extension (« Autoriser en mode InPrivate »).">
        <div class="row">
          {incognito === null ? (
            <span class="dim">…</span>
          ) : incognito ? (
            <span class="ok">Autorisée</span>
          ) : (
            <span class="dim">Non autorisée</span>
          )}
          <button onClick={() => void chrome.tabs.create({ url: `edge://extensions/?id=${chrome.runtime.id}` })}>
            Détails de l'extension
          </button>
        </div>
      </Field>

      <h3 class="field-section">Toujours accordées</h3>
      {REQUIRED.map((p) => (
        <Field key={p.name} label={<code>{p.name}</code>}>
          <span>{p.why}</span>
        </Field>
      ))}
    </>
  );
}
