// Pages « Général », « Filtres », « Cache » et « À propos » des options.
import { useEffect, useState } from "preact/hooks";
import { MODULES } from "../modules";
import type { CacheUse, ModuleDef } from "../modules/types";
import { requestAllSitesAccess } from "../shared/access";
import { cacheClear, cacheStats } from "../shared/cache";
import { Field, Switch } from "../ui/components";
import { DomainList, releaseAccess, set, type SectionProps } from "./shared";

// --- Général ---

export function GeneralSection({ settings }: SectionProps) {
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
      <Field label="Extension" help="Coupée : plus rien n'est appliqué, sur aucun site.">
        <Switch label="Active" checked={settings.enabled} onChange={(v) => set((s) => (s.enabled = v))} />
      </Field>

      <h3 class="field-section">Mode sombre générique</h3>
      <p class="dim">
        Pour les sites sans module (hors exclusions, voir Filtres) : seuls les blocs trop clairs sont assombris et
        les textes trop sombres éclaircis, en gardant les teintes (moteur de Dark Reader).
      </p>
      <Field
        label="Appliquer par défaut"
        help={
          settings.generic.applyByDefault
            ? "Sur tous les sites sans module ; la liste d'inclusion n'est plus utile."
            : "Activé : sur tous les sites sans module. Désactivé : seulement sur les sites inclus (Filtres)."
        }
      >
        <Switch ariaLabel="Appliquer par défaut" checked={settings.generic.applyByDefault} onChange={setApplyByDefault} />
        {error && <span class="error">{error}</span>}
      </Field>
    </>
  );
}

// --- Filtres ---

export function FiltersSection({ settings }: SectionProps) {
  return (
    <>
      <p class="dim">
        Chaque domaine couvre aussi ses sous-domaines. L'exclusion l'emporte sur tout, modules compris.
        {settings.generic.applyByDefault
          ? " Le mode générique est appliqué par défaut (Général) : l'inclusion n'a pas d'effet."
          : " Sans module, l'extension ne fait rien sauf sur les sites inclus."}
      </p>
      <Field label="Inclusion" help="Mode sombre générique sur ces sites.">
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
      </Field>
      <Field label="Exclusion" help="Rien du tout sur ces sites, modules compris.">
        <DomainList
          domains={settings.filters.exclude}
          needsAccess={false}
          empty="Aucun site exclu."
          onAdd={(d) => set((s) => !s.filters.exclude.includes(d) && s.filters.exclude.push(d))}
          onRemove={(d) => set((s) => (s.filters.exclude = s.filters.exclude.filter((x) => x !== d)))}
        />
      </Field>
    </>
  );
}

// --- Cache ---

/** Cache local, module par module et catégorie par catégorie : taille, boutons pour vider. */
export function CacheSection() {
  const modules = MODULES.filter((m) => m.caches?.length);
  return (
    <>
      <p class="dim">
        Résultats de requêtes gardés en mémoire par les modules, purgés automatiquement. Les durées se règlent dans la page
        de chaque module, avec la fonctionnalité qui s'en sert.
      </p>
      {modules.map((m) => (
        <ModuleCache key={m.id} module={m} />
      ))}
      {!modules.length && <p class="dim">Aucun module n'utilise de cache.</p>}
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
  const line = (prefix: string, label: string) => (
    <Field key={prefix} label={label}>
      <div class="row">
        <span class="cache-stats dim">{statsText(stats[prefix])}</span>
        <button type="button" disabled={!stats[prefix]?.count} onClick={() => clear(prefix)}>
          {prefix ? "Vider" : "Tout vider"}
        </button>
      </div>
    </Field>
  );
  return (
    <>
      <h3 class="field-section">Module {module.name}</h3>
      {line("", "Tout le module")}
      {caches.map((c) => line(c.prefix, c.label))}
    </>
  );
}

// --- À propos ---

const REPO = "https://github.com/ze-pharaon237/edge-extension-dark-mode-extended";
const CATALOGUE = "https://ze-pharaon237.github.io/edge-catalogue/";

export function AboutSection() {
  const manifest = chrome.runtime.getManifest();
  return (
    <>
      <div class="about-head">
        <img src="../icons/icon-128.png" alt="" />
        <div>
          <h3>{manifest.name}</h3>
          <span class="dim">Version {__VERSION__}</span>
        </div>
      </div>
      <p>{manifest.description}</p>

      <h2>Modules</h2>
      <ul class="list">
        {MODULES.map((m) => (
          <li key={m.id} class="row">
            <a class="grow" href={`#module-${m.id}`}>
              {m.name}
            </a>
            <span class="dim">{m.features.filter((f) => !f.required).length} fonctionnalités</span>
          </li>
        ))}
      </ul>

      <h2>Liens</h2>
      <ul class="list">
        <li>
          <a href={REPO} target="_blank" rel="noreferrer">
            Code source (GitHub)
          </a>
        </li>
        <li>
          <a href={CATALOGUE} target="_blank" rel="noreferrer">
            Catalogue des extensions
          </a>
          <small class="block dim">Installation et mises à jour automatiques.</small>
        </li>
      </ul>

      <h2>Vie privée</h2>
      <p class="dim">
        L'extension ne suit pas ce que tu regardes et n'envoie rien à un service tiers, hormis les API publiques qu'une
        fonctionnalité utilise (AniList, MyAnimeList), indiquées dans ses réglages. Les réglages sont synchronisés par le
        navigateur ; le cache et le log restent sur cet ordinateur.
      </p>
      <p class="dim">Licence MIT.</p>
    </>
  );
}
