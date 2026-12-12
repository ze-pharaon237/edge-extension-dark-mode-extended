// Popup : état du site de l'onglet courant et réglages rapides.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ModuleDef } from "../modules/types";
import { hasAllSitesAccess, requestAccess, requestAllSitesAccess } from "../shared/access";
import { normalizeDomain } from "../shared/domains";
import { updateSettings, type Settings } from "../shared/settings";
import { siteState } from "../shared/sites";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

const set = (change: (s: Settings) => void) => void updateSettings(change);

const without = (list: string[], domain: string) => list.filter((d) => d !== domain);
const withDomain = (list: string[], domain: string) => (list.includes(domain) ? list : [...list, domain]);

function useCurrentHost(): string | null | undefined {
  // undefined : en cours ; null : page non prise en charge (edge://, fichier…)
  const [host, setHost] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      try {
        const url = new URL(tab?.url ?? "");
        setHost(url.protocol === "http:" || url.protocol === "https:" ? url.hostname : null);
      } catch {
        setHost(null);
      }
    });
  }, []);
  return host;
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

function ModuleSite(props: { settings: Settings; module: ModuleDef; domain: string; host: string }) {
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
      {module.features.map((f) => (
        <Switch
          key={f.id}
          label={f.name}
          checked={ms.features[f.id]?.enabled ?? false}
          disabled={!settings.enabled || !ms.enabled}
          onChange={(v) => set((s) => (s.modules[module.id]!.features[f.id] = { enabled: v }))}
        />
      ))}
      <div class="row">
        <button onClick={() => exclude(props.host)}>Exclure ce site</button>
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
  const method = settings.generic.method === "invert" ? "inversion des couleurs" : "adaptatif";
  return (
    <>
      <div class="row">
        <h3 class="grow">Mode sombre générique</h3>
        <span class="dim">{domain ?? props.host}</span>
      </div>
      <span class="dim">
        {domain ? "Site inclus" : "Appliqué par défaut"} : {method}.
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

function SiteSection(props: { settings: Settings; host: string }) {
  const { settings, host } = props;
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
      return <ModuleSite settings={settings} module={state.module} domain={state.domain} host={host} />;
    case "generic":
      return <GenericSite settings={settings} domain={state.domain} host={host} />;
    case "none":
      return <OtherSite host={host} />;
  }
}

function Popup() {
  const settings = useSettings();
  const host = useCurrentHost();
  if (!settings || host === undefined) return null;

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
        {host === null ? <span class="dim">Page non prise en charge.</span> : <SiteSection settings={settings} host={host} />}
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
