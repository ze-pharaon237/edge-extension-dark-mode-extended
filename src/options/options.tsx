// Page d'options : réglages généraux, puis chaque module (domaines, fonctionnalités).
import { render } from "preact";
import { useState } from "preact/hooks";
import { MODULES } from "../modules";
import type { ModuleDef } from "../modules/types";
import { removeAccess, requestAccess } from "../shared/access";
import { normalizeDomain } from "../shared/domains";
import { LOG_LEVELS, type LogLevel } from "../shared/log";
import { updateSettings, type Settings } from "../shared/settings";
import { Header, Switch, useAccess, useSettings } from "../ui/components";

const set = (change: (s: Settings) => void) => void updateSettings(change);

function Domains(props: { module: ModuleDef; settings: Settings }) {
  const { module, settings } = props;
  const domains = settings.modules[module.id]!.domains;
  const access = useAccess(domains);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const add = (e: Event) => {
    e.preventDefault();
    const domain = normalizeDomain(input);
    if (!domain) return setError("Nom de domaine invalide.");
    setError("");
    setInput("");
    // L'accès est demandé en premier : permissions.request exige le clic de l'utilisateur
    void requestAccess(domain).then(() =>
      set((s) => {
        const list = s.modules[module.id]!.domains;
        if (!list.includes(domain)) list.push(domain);
      }),
    );
  };

  const remove = (domain: string) => {
    set((s) => {
      const ms = s.modules[module.id]!;
      ms.domains = ms.domains.filter((d) => d !== domain);
    });
    // L'accès n'est retiré que si aucun autre module n'utilise ce domaine
    const used = MODULES.some((m) => m.id !== module.id && settings.modules[m.id]?.domains.includes(domain));
    if (!used) void removeAccess(domain);
  };

  return (
    <>
      <h3>Domaines</h3>
      <ul class="list">
        {domains.map((d) => (
          <li class="row" key={d}>
            <span class="grow">{d}</span>
            {access[d] === false ? (
              <button class="primary" onClick={() => void requestAccess(d)}>
                Autoriser l'accès
              </button>
            ) : (
              access[d] && <span class="dim">accès autorisé</span>
            )}
            <button onClick={() => remove(d)}>Retirer</button>
          </li>
        ))}
        {!domains.length && <li class="dim">Aucun domaine : le module ne s'applique nulle part.</li>}
      </ul>
      <form class="row" onSubmit={add}>
        <input
          class="grow"
          placeholder="nouveau-domaine.com ou adresse complète"
          value={input}
          onInput={(e) => setInput(e.currentTarget.value)}
        />
        <button type="submit">Ajouter</button>
      </form>
      {error && <span class="error">{error}</span>}
    </>
  );
}

function ModuleCard(props: { module: ModuleDef; settings: Settings }) {
  const { module, settings } = props;
  const ms = settings.modules[module.id]!;
  return (
    <div class="card">
      <Switch
        label={<h3>{module.name}</h3>}
        checked={ms.enabled}
        onChange={(v) => set((s) => (s.modules[module.id]!.enabled = v))}
      />
      <Domains module={module} settings={settings} />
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
      <Switch
        label="Remplacer les styles du site"
        hint="Prototype : bloque les feuilles de style d'origine du site au lieu de s'y superposer."
        checked={ms.replaceSiteStyles}
        disabled={!ms.enabled}
        onChange={(v) => set((s) => (s.modules[module.id]!.replaceSiteStyles = v))}
      />
    </div>
  );
}

function Options() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <>
      <Header />
      <main>
        <section>
          <h2>Général</h2>
          <Switch
            label="Extension active"
            checked={settings.enabled}
            onChange={(v) => set((s) => (s.enabled = v))}
          />
          <label class="row">
            <span class="grow">Niveau de log (console)</span>
            <select
              value={settings.logLevel}
              onChange={(e) => set((s) => (s.logLevel = e.currentTarget.value as LogLevel))}
            >
              {LOG_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </section>
        <section>
          <h2>Modules</h2>
          {MODULES.map((m) => (
            <ModuleCard key={m.id} module={m} settings={settings} />
          ))}
        </section>
      </main>
    </>
  );
}

render(<Options />, document.getElementById("app")!);
