import type { ModuleDef } from "../types";

export const voiranime: ModuleDef = {
  id: "voiranime",
  name: "VoirAnime",
  // Le site change souvent de domaine : la liste se modifie dans les options ou la popup.
  defaultDomains: ["voiranime.cx"],
  features: [
    {
      id: "theme",
      name: "Thème sombre",
      description: "Style de test (0.1.0) : fond sombre, pour valider l'absence de flash.",
      css: true,
      defaultEnabled: true,
    },
  ],
};
