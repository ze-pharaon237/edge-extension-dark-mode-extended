// Scripts en page des fonctionnalités : module -> fonctionnalité -> script.
// Séparé de index.ts pour que le service worker n'embarque pas de code DOM.
import type { FeatureScript } from "./types";
import { headerFeature as voiranimeHeader } from "./voiranime/scripts/headerFeature";
import { animeInfoFeature as voiranimeAnimeInfo } from "./voiranime/scripts/animeinfo";
import { castFeature as voiranimeCast } from "./voiranime/scripts/cast";
import { themesFeature as voiranimeThemes } from "./voiranime/scripts/themes";
import { playerFeature as voiranimePlayer } from "./voiranime/scripts/player";
import { theme as voiranimeTheme } from "./voiranime/scripts/theme";
import { versionsFeature as voiranimeVersions } from "./voiranime/scripts/versions";
import { keysFeature as voiranimeKeys } from "./voiranime/scripts/keys";
import { cinemaFeature as voiranimeCinema } from "./voiranime/scripts/cinema";

export const FEATURE_SCRIPTS: Record<string, Record<string, FeatureScript>> = {
  voiranime: {
    theme: voiranimeTheme,
    header: voiranimeHeader,
    player: voiranimePlayer,
    versions: voiranimeVersions,
    animeinfo: voiranimeAnimeInfo,
    characters: voiranimeCast,
    themes: voiranimeThemes,
    keys: voiranimeKeys,
    cinema: voiranimeCinema,
  },
};
