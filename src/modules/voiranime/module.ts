import type { ModuleDef } from "../types";
import { custom } from "./custom";
import { header } from "./header";
import { navbar } from "./navbar";
import { player } from "./player";
import { versions } from "./versions";

export const voiranime: ModuleDef = {
  id: "voiranime",
  name: "VoirAnime",
  // Le site change souvent de domaine : la liste se modifie dans les options.
  defaultDomains: ["voiranime.cx"],
  // Tout est réécrit : aucun style d'origine n'est conservé
  replaceSiteStyles: true,
  // …sauf les polices d'icônes du site (Font Awesome, Ionicons, ct-icon)
  keepStylesheets: ["/themes/madara/app/lib/fontawesome/", "/themes/madara/css/fonts/"],
  cacheUse: "versions VF / VOSTFR existantes",
  features: [
    {
      id: "theme",
      name: "Thème sombre",
      description: "Thème sombre complet du site, réécrit de zéro (couleurs de VoirAnime).",
      css: true,
      defaultEnabled: true,
    },
    header,
    player,
    versions,
    navbar,
    custom,
  ],
};
