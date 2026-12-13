# Dark Mode Extended

Extension Microsoft Edge (Manifest V3) qui applique un thème sombre aux sites, avec un
**module par site** pour aller plus loin que les couleurs : mise en page, petites
fonctionnalités propres au site, correctifs.

## Principe

- Un module ne s'active que sur son site. Le premier : **VoirAnime**.
- Chaque module regroupe des fonctionnalités, toutes activables et réglables une par une
  depuis la page d'options.
- Les réglages s'appliquent directement, sans recharger la page.
- L'extension ne suit pas ce que tu regardes et n'envoie rien à un service tiers, hormis
  les API publiques qu'une fonctionnalité utilise (indiquées dans ses réglages).

## Module VoirAnime

- **Thème sombre** réécrit de zéro, ambiance plateforme de streaming : accueil, listes,
  genres, recherche avancée, fiche anime, page épisode.
- **Personnalisation** : couleur d'accent, noir pur (AMOLED), taille des affiches,
  largeur maximale du contenu.
- **En-tête** : recherche dans la barre ou derrière une loupe, langue de recherche,
  résultats avec affiche, barre des genres, en-tête caché au défilement.
- **Mode cinéma** : en plein écran (F11), en-tête masqué sur toutes les pages ; une
  touche (`H`) ou la souris en haut de l'écran le fait revenir.
- **Page épisode** : bouton VF / VOSTFR (seulement si l'autre version existe), barre
  de navigation réglable, raccourcis clavier.
- **Fiche anime** : infos AniList et MyAnimeList (note, rang, popularité, diffusion,
  liens), personnages et doubleurs, génériques.
- **Raccourcis clavier** : VF / VOSTFR et recherche, touches au choix ; flèches du site
  (épisode précédent / suivant) désactivables.

## Installation

Depuis le catalogue : https://ze-pharaon237.github.io/edge-catalogue/ (mises à jour
automatiques).

## Utilisation

- **Sites sans module** : rien par défaut, ou mode sombre générique partout si
  « Appliquer par défaut » est coché (Options → Général).
- **Filtres** (chaque domaine couvre ses sous-domaines) :
  - **inclusion** : mode sombre générique sur le site ;
  - **exclusion** : l'extension ne fait rien, modules compris. L'exclusion l'emporte.
- **Mode sombre générique** (adaptatif) : seuls les blocs trop clairs sont assombris et
  les textes trop sombres éclaircis, teintes conservées (moteur de Dark Reader).
- **Popup** : interrupteur général et état du site courant (module, inclus, exclu ou rien),
  avec ses réglages rapides, les boutons Inclure, Exclure, Ne plus inclure / exclure, et
  le cache de la page courante à vider.
- **Options** : menu à gauche — Général, Filtres, Cache, une page par module, puis Log,
  Import / export (fichier de configuration, réglages par défaut), Permissions (chaque
  site dont l'extension a besoin, autorisé ou non, à quoi il sert, bouton pour l'autoriser
  ou le retirer ; sites appelés sans permission, comme AniList) et À propos. La page
  d'un module a des onglets : Général (module actif, domaines, aperçu des
  fonctionnalités) puis un onglet par fonctionnalité. Un site qui change d'adresse se
  met à jour dans l'onglet Général de son module.
- L'extension ne lit un site qu'après ton autorisation (bouton « Autoriser »).

## Développement

Tout passe par Docker (Node 26) : rien à installer sur la machine.

```bash
./build.sh            # types, tests, puis build dans DIST_DIR
./build.sh npm test   # une autre commande dans le conteneur
```

- **Dossier de sortie** : `DIST_DIR`, `./dist` par défaut. Pour le dev, le mettre dans un
  fichier `.env.local` (non versionné), par exemple
  `DIST_DIR=/mnt/c/Users/moi/edge-dev/dark-mode-extended`, puis le charger dans Edge
  (`edge://extensions` → mode développeur → **Charger l'extension non empaquetée**).
  Le dossier est vidé à chaque build ; par sécurité, un dossier non vide qui ne vient pas
  d'un build est refusé.
- **Build minifié** : JS, CSS, HTML et manifest minifiés, sans sourcemaps (le plus petit
  CRX possible). Pour déboguer : `BUILD_DEBUG=1 ./build.sh` (ou `BUILD_DEBUG=1` dans
  `.env.local`) garde le code lisible avec ses sourcemaps.
- **Version** : uniquement dans `src/manifest.json`.
- **Branches** : `develop` pour le travail ; `main` publie une release (signée, ajoutée au
  catalogue) quand la version du manifest augmente.

```
src/
  manifest.json         permissions, version
  background/           enregistre CSS et scripts, règles réseau, téléchargements
  content/              coupe ou rétablit le CSS en direct, sur la page
  modules/<site>/       module.ts (domaines, fonctionnalités) + css/<fonctionnalité>.css
  generic/css/          mode sombre générique : fond de secours au chargement
  popup/ options/ ui/   interface (Preact)
  shared/               réglages, domaines, filtres (sites.ts), accès, logs
tests/                  vitest
build.mjs               esbuild + minification ; enveloppe le CSS des modules
```

**CSS d'un module** : chaque fichier `css/<fonctionnalité>.css` est enveloppé au build
pour pouvoir être coupé sans recharger la page. Les sélecteurs s'écrivent normalement ;
`&` désigne `<html>`.

## Licence

[MIT](LICENSE).

Le mode adaptatif embarque le moteur de [Dark Reader](https://github.com/darkreader/darkreader)
(licence MIT, © Dark Reader Ltd.) ; sa licence est jointe à l'extension
(`licenses/darkreader.txt`).
