// Popup : réglages rapides pour le site de l'onglet courant.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { MODULES } from "../modules";
import { requestAccess } from "../shared/access";
import { normalizeDomain } from "../shared/domains";
import { createLogger } from "../shared/log";
import { moduleForHost, updateSettings, type Settings } from "../shared/settings";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

const log = createLogger("popup");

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
      <Switch
        label="Remplacer les styles du site"
        hint="Prototype : bloque les CSS d'origine du site."
        checked={ms.replaceSiteStyles}
        disabled={!settings.enabled || !ms.enabled}
        onChange={(v) => set((s) => (s.modules[module.id]!.replaceSiteStyles = v))}
      />
    </>
  );
}

function UnknownSite(props: { host: string }) {
  const domain = normalizeDomain(props.host);
  const [error, setError] = useState("");

  // L'accès est demandé en premier : permissions.request exige le clic de l'utilisateur
  const addTo = (moduleId: string) => {
    if (!domain) return;
    void requestAccess(domain)
      .then(async (granted) => {
        await updateSettings((s) => {
          const ms = s.modules[moduleId]!;
          if (!ms.domains.includes(domain)) ms.domains.push(domain);
        });
        if (!granted) setError("Site ajouté, mais accès refusé : à autoriser plus tard.");
        log.info(`${domain} ajouté au module ${moduleId} (accès : ${granted})`);
      })
      .catch((e) => setError(String(e)));
  };

  return (
    <>
      <div class="row">
        <h3 class="grow">Aucun module</h3>
        <span class="dim">{props.host}</span>
      </div>
      {domain &&
        MODULES.map((m) => (
          <div class="row" key={m.id}>
            <span class="grow dim">Ce site est une nouvelle adresse de {m.name} ?</span>
            <button onClick={() => addTo(m.id)}>Ajouter</button>
          </div>
        ))}
      {error && <span class="warn">{error}</span>}
    </>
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
