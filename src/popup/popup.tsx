// Popup : réglages rapides pour le site de l'onglet courant.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { requestAccess } from "../shared/access";
import { moduleForHost, updateSettings, type Settings } from "../shared/settings";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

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

function KnownSite(props: { settings: Settings; host: string }) {
  const { settings, host } = props;
  const found = moduleForHost(settings, host)!;
  const { module, domain } = found;
  const ms = settings.modules[module.id]!;
  const access = useAccess([domain]);
  const set = (change: (s: Settings) => void) => void updateSettings(change);

  return (
    <>
      <div class="row">
        <h3 class="grow">{module.name}</h3>
        <span class="dim">{domain}</span>
      </div>
      {access[domain] === false && (
        <div class="row">
          <span class="grow warn">Accès au site non accordé.</span>
          <button class="primary" onClick={() => void requestAccess(domain)}>
            Autoriser
          </button>
        </div>
      )}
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
    </>
  );
}

function UnknownSite(props: { host: string }) {
  return (
    <div class="row">
      <h3 class="grow">Aucun module</h3>
      <span class="dim">{props.host}</span>
    </div>
  );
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
          onChange={(v) => void updateSettings((s) => (s.enabled = v))}
        />
      </div>
      <div class="section">
        {host === null ? (
          <span class="dim">Page non prise en charge.</span>
        ) : moduleForHost(settings, host) ? (
          <KnownSite settings={settings} host={host} />
        ) : (
          <UnknownSite host={host} />
        )}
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
