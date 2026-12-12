// Popup : état du site de l'onglet courant et réglages rapides.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ModuleDef } from "../modules/types";
import { hasAllSitesAccess, requestAccess, requestAllSitesAccess } from "../shared/access";
import { cacheRemove } from "../shared/cache";
import { normalizeDomain } from "../shared/domains";
import { updateSettings, type Settings } from "../shared/settings";
import { siteState } from "../shared/sites";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

const set = (change: (s: Settings) => void) => void updateSettings(change);

const without = (list: string[], domain: string) => list.filter((d) => d !== domain);
const withDomain = (list: string[], domain: string) => (list.includes(domain) ? list : [...list, domain]);

interface CurrentTab {
  id: number | undefined;
  url: URL;
  host: string;
}

function useCurrentTab(): CurrentTab | null | undefined {
  // undefined : en cours ; null : page non prise en charge (edge://, fichier…)
  const [current, setCurrent] = useState<CurrentTab | null | undefined>(undefined);
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      try {
        const url = new URL(tab?.url ?? "");
        setCurrent(url.protocol === "http:" || url.protocol === "https:" ? { id: tab?.id, url, host: url.hostname } : null);
      } catch {
        setCurrent(null);
      }
    });
  }, []);
  return current;
}

function exclude(host: string) {
  const domain = normalizeDomain(host);
  if (domain) set((s) => (s.filters.exclude = withDomain(s.filters.exclude, domain)));
}

function AccessWarning(props: { domain: string }) {
  const access = useAccess([props.domain]);
  if (access[props.domain] !== false) return null;
  return (
    <div class="row">
      <span class="grow warn">Accès au site non accordé.</span>
      <button class="primary" onClick={() => void requestAccess(props.domain)}>
        Autoriser
      </button>
    </div>
  );
}

/** Cache de la page courante : nombre d'entrées, bouton pour les vider puis recharger. */
function PageCache(props: { module: ModuleDef; tab: CurrentTab }) {
  const { module, tab } = props;
  const [keys, setKeys] = useState<string[] | null>(null);
  const [cleared, setCleared] = useState(false);
  const href = tab.url.href;
  useEffect(() => void module.pageCache?.(tab.url).then(setKeys), [href]);
  if (!module.pageCache || keys === null || (!keys.length && !cleared)) return null;
  const clear = () => void cacheRemove(keys).then(() => (setKeys([]), setCleared(true)));
  return (
    <div class="row">
      {cleared ? (
        <>
          <span class="grow dim">Cache de la page vidé.</span>
          {tab.id !== undefined && <button onClick={() => void chrome.tabs.reload(tab.id!).then(() => window.close())}>Recharger</button>}
        </>
      ) : (
        <>
          <span class="grow dim">Cache de cette page : {keys.length} entrée(s)</span>
          <button onClick={clear}>Vider</button>
        </>
      )}
    </div>
  );
}

function ModuleSite(props: { settings: Settings; module: ModuleDef; domain: string; tab: CurrentTab }) {
  const { settings, module, domain } = props;
  const ms = settings.modules[module.id]!;
  return (
    <>
      <div class="row">
        <h3 class="grow">{module.name}</h3>
        <span class="dim">{domain}</span>
      </div>
      <AccessWarning domain={domain} />
      <Switch
        label="Module actif"
        checked={ms.enabled}
        disabled={!settings.enabled}
        onChange={(v) => set((s) => (s.modules[module.id]!.enabled = v))}
      />
      {module.features.filter((f) => !f.required).map((f) => (
        <Switch
          key={f.id}
          label={f.name}
          checked={ms.features[f.id]?.enabled ?? false}
          disabled={!settings.enabled || !ms.enabled}
          onChange={(v) => set((s) => (s.modules[module.id]!.features[f.id]!.enabled = v))}
        />
      ))}
      <PageCache module={module} tab={props.tab} />
      <div class="row">
        <button onClick={() => exclude(props.tab.host)}>Exclure ce site</button>
      </div>
    </>
  );
}

function AllSitesWarning() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => void hasAllSitesAccess().then(setOk), []);
  if (ok !== false) return null;
  return (
    <div class="row">
      <span class="grow warn">Accès à tous les sites non accordé.</span>
      <button class="primary" onClick={() => void requestAllSitesAccess().then(setOk)}>
        Autoriser
      </button>
    </div>
  );
}

function GenericSite(props: { settings: Settings; domain: string | null; host: string }) {
  const { settings, domain } = props;
  return (
    <>
      <div class="row">
        <h3 class="grow">Mode sombre générique</h3>
        <span class="dim">{domain ?? props.host}</span>
      </div>
      <span class="dim">
        {domain ? "Site inclus." : "Appliqué par défaut."}
      </span>
      {domain ? <AccessWarning domain={domain} /> : <AllSitesWarning />}
      <div class="row">
        {domain && !settings.generic.applyByDefault && (
          <button onClick={() => set((s) => (s.filters.include = without(s.filters.include, domain)))}>
            Ne plus inclure
          </button>
        )}
        <button onClick={() => exclude(props.host)}>Exclure</button>
      </div>
    </>
  );
}

function OtherSite(props: { host: string }) {
  const domain = normalizeDomain(props.host);
  // L'accès est demandé en premier : permissions.request exige le clic de l'utilisateur
  const include = () => {
    if (!domain) return;
    void requestAccess(domain).then(() => set((s) => (s.filters.include = withDomain(s.filters.include, domain))));
  };
  return (
    <>
      <div class="row">
        <h3 class="grow">Aucun module</h3>
        <span class="dim">{props.host}</span>
      </div>
      <span class="dim">L'extension ne fait rien sur ce site.</span>
      {domain && (
        <div class="row">
          <button class="primary" onClick={include}>
            Inclure (mode sombre)
          </button>
        </div>
      )}
    </>
  );
}

function SiteSection(props: { settings: Settings; tab: CurrentTab }) {
  const { settings, tab } = props;
  const host = tab.host;
  const state = siteState(settings, host);
  switch (state.kind) {
    case "excluded":
      return (
        <>
          <div class="row">
            <h3 class="grow">Site exclu</h3>
            <span class="dim">{state.domain}</span>
          </div>
          <span class="dim">L'extension ne fait rien sur ce site.</span>
          <div class="row">
            <button onClick={() => set((s) => (s.filters.exclude = without(s.filters.exclude, state.domain)))}>
              Ne plus exclure
            </button>
          </div>
        </>
      );
    case "module":
      return <ModuleSite settings={settings} module={state.module} domain={state.domain} tab={tab} />;
    case "generic":
      return <GenericSite settings={settings} domain={state.domain} host={host} />;
    case "none":
      return <OtherSite host={host} />;
  }
}

function Popup() {
  const settings = useSettings();
  const tab = useCurrentTab();
  if (!settings || tab === undefined) return null;

  return (
    <>
      <Header />
      <div class="section">
        <Switch
          label="Extension active"
          checked={settings.enabled}
          onChange={(v) => set((s) => (s.enabled = v))}
        />
      </div>
      <div class="section">
        {tab === null ? <span class="dim">Page non prise en charge.</span> : <SiteSection settings={settings} tab={tab} />}
      </div>
      <div class="section">
        <button class="link" onClick={() => void chrome.runtime.openOptionsPage()}>
          Options
        </button>
      </div>
    </>
  );
}

render(<Popup />, document.getElementById("app")!);
