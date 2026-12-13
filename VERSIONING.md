# Versions

La version n'est que dans `src/manifest.json` (champ `version`).

- **Publier une version** : dans la PR vers `main`, augmenter la version (modifier `src/manifest.json`). Elle doit dépasser celle de `main` ; au merge, la release `vX.Y.Z` est publiée.
- **PR sans release** (README, CI…) : ne pas toucher à la version et mettre le label `sans-release` sur la PR. Le merge ne publie rien.

Le contrôle « version » de la PR bloque le merge si l'une de ces règles n'est pas suivie.
