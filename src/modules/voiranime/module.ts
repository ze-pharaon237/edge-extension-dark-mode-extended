import type { ModuleDef } from "../types";
import { pageCacheKeys } from "./cacheKeys";
import { custom } from "./custom";
import { header } from "./header";
import { animeInfo } from "./animeinfo";
import { characters } from "./cast";
import { themes } from "./themes";
import { navbar } from "./navbar";
import { player } from "./player";
import { versions } from "./versions";
import { keys } from "./keys";
import { cinema } from "./cinema";

export const voiranime: ModuleDef = {
  id: "voiranime",
  name: "VoirAnime",
  // Le site change souvent de domaine : la liste se modifie dans les options.
  defaultDomains: ["voiranime.cx"],
  // Tout est réécrit : aucun style d'origine n'est conservé
  replaceSiteStyles: true,
  // …sauf les polices d'icônes du site (Font Awesome, Ionicons, ct-icon)
  keepStylesheets: ["/themes/madara/app/lib/fontawesome/", "/themes/madara/css/fonts/"],
  caches: [
    { prefix: "version:", label: "Versions VF / VOSTFR existantes" },
    { prefix: "anilist:", label: "Infos AniList (anime trouvé, proposé ou introuvable)" },
    { prefix: "mal:", label: "Chiffres MyAnimeList" },
    { prefix: "anime-choice:", label: "Réponses à « Est-ce … ? »", keep: true },
    { prefix: "cast:", label: "Personnages et doubleurs" },
    { prefix: "themes:", label: "Génériques" },
  ],
  pageCache: pageCacheKeys,
  memory: [{ key: "voiranime.searchLang", label: "Langue de la recherche (VF ou VOSTFR)" }],
  features: [
    {
      id: "theme",
      name: "Thème sombre",
      description: "Thème sombre complet du site, réécrit de zéro (couleurs de VoirAnime).",
      css: true,
      defaultEnabled: true,
      // Couper le module suffit : pas d'interrupteur à part
      required: true,
    },
    header,
    player,
    versions,
    navbar,
    animeInfo,
    characters,
    themes,
    keys,
    cinema,
    custom,
  ],
};
