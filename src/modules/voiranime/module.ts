import type { ModuleDef } from "../types";

export const voiranime: ModuleDef = {
  id: "voiranime",
  name: "VoirAnime",
  // Le site change souvent de domaine : la liste se modifie dans les options.
  defaultDomains: ["voiranime.cx"],
  // Tout est réécrit : aucun style d'origine n'est conservé
  replaceSiteStyles: true,
  features: [
    {
      id: "theme",
      name: "Thème sombre",
      description: "Style de test (0.1.x) : fond sombre, pour valider le chargement sans flash.",
      css: true,
      defaultEnabled: true,
    },
  ],
};
