// Page d'options : menu à gauche, une page par rubrique (Général, Filtres, un module par
// page). La page courante est dans l'adresse (#general, #filters, #module-<id>).
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { MODULES, getModule } from "../modules";
import type { ModuleDef } from "../modules/types";
import { removeAccess, requestAccess } from "../shared/access";
import { normalizeDomain } from "../shared/domains";
import { LOG_LEVELS, type LogLevel } from "../shared/log";
import { updateSettings, type GenericMethod, type Settings } from "../shared/settings";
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

// --- Pages ---

function GeneralPage(props: { settings: Settings }) {
  const { settings } = props;
  const [error, setError] = useState("");

  const setMethod = (method: GenericMethod) => {
    setError("");
    if (method === "invert") return set((s) => (s.generic.method = method));
    // Le mode du navigateur passe par l'API de débogage : permission demandée maintenant
    void chrome.permissions.request({ permissions: ["debugger"] }).then((ok) => {
      if (ok) set((s) => (s.generic.method = method));
      else setError("Permission refusée : l'inversion reste active.");
    });
  };

  return (
    <>
      <h2>Général</h2>
      <Switch label="Extension active" checked={settings.enabled} onChange={(v) => set((s) => (s.enabled = v))} />
      <label class="row">
        <span class="grow">Niveau de log (console)</span>
        <select value={settings.logLevel} onChange={(e) => set((s) => (s.logLevel = e.currentTarget.value as LogLevel))}>
          {LOG_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>

      <h2>Mode sombre générique</h2>
      <p class="dim">
        Appliqué aux sites de la liste d'inclusion (page Filtres) qui n'ont pas de module.
      </p>
      <label class="row">
        <input
          type="radio"
          name="method"
          checked={settings.generic.method === "invert"}
          onChange={() => setMethod("invert")}
        />
        <span class="grow">
          Inversion des couleurs
          <small class="block dim">Simple et sans contrepartie ; images et vidéos gardent leurs couleurs.</small>
        </span>
      </label>
      <label class="row">
        <input
          type="radio"
          name="method"
          checked={settings.generic.method === "browser"}
          onChange={() => setMethod("browser")}
        />
        <span class="grow">
          Mode sombre du navigateur
          <small class="block dim">
            Celui de l'inspecteur (meilleur rendu). Passe par l'API de débogage : Edge affiche un bandeau « a
            commencé le débogage de ce navigateur » tant qu'un site inclus est ouvert.
          </small>
        </span>
      </label>
      {error && <span class="error">{error}</span>}
    </>
  );
}

function FiltersPage(props: { settings: Settings }) {
  const { settings } = props;
  return (
    <>
      <h2>Filtres</h2>
      <p class="dim">
        Par défaut, l'extension ne fait rien sur un site sans module. Chaque domaine couvre aussi ses
        sous-domaines. L'exclusion l'emporte sur tout, modules compris.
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
        {module.features.map((f) => (
          <Switch
            key={f.id}
            label={f.name}
            hint={f.description}
            checked={ms.features[f.id]?.enabled ?? false}
            disabled={!ms.enabled}
            onChange={(v) => set((s) => (s.modules[module.id]!.features[f.id] = { enabled: v }))}
          />
        ))}
      </div>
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
      </nav>
      <main class="page">
        {module ? (
          <ModulePage module={module} settings={settings} />
        ) : page === "filters" ? (
          <FiltersPage settings={settings} />
        ) : (
          <GeneralPage settings={settings} />
        )}
      </main>
    </div>
  );
}

render(<Options />, document.getElementById("app")!);
