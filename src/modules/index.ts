// Liste des modules de site. Ajouter un module : son dossier dans src/modules/<id>/
// (module.ts + css/), puis l'ajouter ici.
import { hostMatches } from "../shared/domains";
import type { ModuleDef } from "./types";
import { voiranime } from "./voiranime/module";

export const MODULES: ModuleDef[] = [voiranime];

export function getModule(id: string): ModuleDef | undefined {
  return MODULES.find((m) => m.id === id);
}

/** Module dont un des domaines couvre ce nom d'hôte, d'après les domaines des réglages. */
export function findModuleForHost(
  hostname: string,
  domainsOf: (moduleId: string) => string[],
): { module: ModuleDef; domain: string } | null {
  for (const module of MODULES) {
    const domain = domainsOf(module.id).find((d) => hostMatches(hostname, d));
    if (domain) return { module, domain };
  }
  return null;
}

/** Chemin (dans le build) du CSS d'une fonctionnalité. */
export function featureCssFile(moduleId: string, featureId: string): string {
  return `modules/${moduleId}/${featureId}.css`;
}
