// Partie script du thème VoirAnime : chaque morceau est dans son fichier.
//   - posters.ts : affiches en grande taille ;
//   - search.ts  : recherche VF | VOSTFR dans la barre principale ;
//   - header.ts  : état « défilé » de l'en-tête ;
//   - anime.ts   : fiche anime (champs, synopsis, fond, numéros d'épisodes) ;
//   - archive.ts : pages de liste (bandeau des genres, recherche avancée).
// stop() remet tout comme le site l'avait construit.
import type { FeatureScript } from "../../types";
import { startAnimePage, stopAnimePage } from "./anime";
import { startListPages, stopListPages } from "./archive";
import { whenReady } from "./dom";
import { startHeader, stopHeader } from "./header";
import { startPosters, stopPosters } from "./posters";
import { addSearchBar, loadSearchLang, removeSearchBar } from "./search";

let running = false;

export const theme: FeatureScript = {
  start() {
    if (running) return;
    running = true;
    startPosters();
    loadSearchLang(() => running);
    startHeader();
    whenReady(() => {
      if (!running) return;
      addSearchBar();
      startAnimePage();
      startListPages();
    });
  },
  stop() {
    if (!running) return;
    running = false;
    stopPosters();
    stopHeader();
    removeSearchBar();
    stopAnimePage();
    stopListPages();
  },
};
