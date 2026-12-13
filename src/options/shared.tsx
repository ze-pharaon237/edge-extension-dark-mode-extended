// Éléments communs aux pages des options : écriture des réglages, liste de domaines,
// accès aux sites manquants.
import { useEffect, useRef, useState } from "preact/hooks";
import { MODULES } from "../modules";
import { onAccessChanged, removeAccess, requestAccess } from "../shared/access";
import { missingOrigins } from "../shared/backup";
import { normalizeDomain } from "../shared/domains";
import { updateSettings, type Settings } from "../shared/settings";
import { useAccess } from "../ui/components";

/** Ce que reçoit chaque page : les réglages courants, et la suite de l'adresse (#page/suite). */
export interface SectionProps {
  settings: Settings;
  sub: string;
}

export const set = (change: (s: Settings) => void) => void updateSettings(change);

/** Retire l'accès à un domaine s'il ne sert plus nulle part (modules, inclusion). */
export function releaseAccess(settings: Settings, domain: string): void {
  const count =
    settings.filters.include.filter((d) => d === domain).length +
    MODULES.filter((m) => settings.modules[m.id]?.domains.includes(domain)).length;
  if (count <= 1) void removeAccess(domain);
}

/** Liste de domaines (modules, inclusion, exclusion). */
export function DomainList(props: {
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

/** Accès aux sites manquants pour ces réglages, et bouton pour les demander (depuis le clic). */
export function MissingAccess(props: { settings: Settings }) {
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
