// Page d'options : menu à gauche, une page à la fois, choisie par l'adresse (#general,
// #cache, #module-<id>…). Ce qui suit un « / » est passé à la page (onglet d'un module :
// #module-voiranime/animeinfo).
import { Fragment, render } from "preact";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { MODULES } from "../modules";
import { relayLogs } from "../shared/logStore";
import { Header, useSettings } from "../ui/components";
import { ModuleSection } from "./modules";
import { AboutSection, CacheSection, FiltersSection, GeneralSection } from "./sections";
import type { SectionProps } from "./shared";
import { BackupSection, LogSection, PermissionsSection } from "./tools";

interface Section {
  id: string;
  title: string;
  /** Intertitre du menu affiché avant cette page (début d'un groupe). */
  group?: string;
  render: (p: SectionProps) => ComponentChildren;
}

const SECTIONS: Section[] = [
  { id: "general", title: "Général", render: (p) => <GeneralSection {...p} /> },
  { id: "filters", title: "Filtres", render: (p) => <FiltersSection {...p} /> },
  { id: "cache", title: "Cache", render: () => <CacheSection /> },
  ...MODULES.map(
    (m, i): Section => ({
      id: `module-${m.id}`,
      title: m.name,
      group: i === 0 ? "Modules" : undefined,
      render: (p) => <ModuleSection {...p} module={m} />,
    }),
  ),
  { id: "log", title: "Log", group: "Outils", render: (p) => <LogSection {...p} /> },
  // « backup » : adresse d'avant le changement de nom, gardée
  { id: "backup", title: "Import / export", render: (p) => <BackupSection {...p} /> },
  { id: "permissions", title: "Permissions", render: (p) => <PermissionsSection {...p} /> },
  { id: "about", title: "À propos", render: () => <AboutSection /> },
];

function readHash(): { id: string; sub: string } {
  const [id = "", ...rest] = location.hash.slice(1).split("/");
  return SECTIONS.some((s) => s.id === id) ? { id, sub: rest.join("/") } : { id: "general", sub: "" };
}

function Options() {
  const settings = useSettings();
  const [{ id, sub }, setPage] = useState(readHash);

  useEffect(() => {
    const onHash = () => {
      setPage(readHash());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const active = SECTIONS.find((s) => s.id === id)!;

  return (
    <div class="layout">
      <nav class="sidebar">
        <Header />
        {SECTIONS.map((s) => (
          <Fragment key={s.id}>
            {s.group && <span class="nav-title">{s.group}</span>}
            <a href={`#${s.id}`} class={s.id === id ? "active" : ""} aria-current={s.id === id ? "page" : undefined}>
              {s.title}
            </a>
          </Fragment>
        ))}
      </nav>
      <main class="page">
        <h2 class="page-title">{active.title}</h2>
        {settings ? active.render({ settings, sub }) : <p class="dim">Chargement…</p>}
      </main>
    </div>
  );
}

relayLogs("options");
render(<Options />, document.getElementById("app")!);
