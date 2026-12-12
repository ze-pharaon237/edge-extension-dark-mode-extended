# Dark Mode Extended

Extension Microsoft Edge (Manifest V3) qui applique un thème sombre aux sites, avec un
**module par site** pour aller plus loin que les couleurs : mise en page, petites
fonctionnalités propres au site, correctifs.

> **En développement.** Aucune version utilisable n'est encore publiée.

## Principe

- Un module ne s'active que sur son site. Le premier prévu : **VoirAnime**.
- Chaque module regroupe des fonctionnalités, toutes activables et réglables une par une
  depuis la page d'options.
- Les réglages s'appliquent directement, sans recharger la page.
- L'extension ne suit pas ce que tu regardes et n'envoie rien à un service tiers, hormis
  les API publiques qu'une fonctionnalité utilise (indiquées dans ses réglages).

## Installation

Depuis le catalogue : https://ze-pharaon237.github.io/edge-catalogue/ (mises à jour
automatiques), dès qu'une première version y est publiée.

## Utilisation

- **Popup** : interrupteur général et, pour le site courant, le module et ses
  fonctionnalités. Sur un site inconnu, bouton « Ajouter » pour le rattacher à un module
  (utile quand un site change d'adresse).
- **Options** : réglages généraux et, par module, ses domaines (ajout, retrait, accès) et
  ses fonctionnalités.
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
- **Version** : uniquement dans `src/manifest.json`.
- **Branches** : `develop` pour le travail ; `main` publie une release (signée, ajoutée au
  catalogue) quand la version du manifest augmente.

```
src/
  manifest.json         permissions, version
  background/           enregistre le CSS des modules et les règles réseau
  content/              coupe ou rétablit le CSS en direct, sur la page
  modules/<site>/       module.ts (domaines, fonctionnalités) + css/<fonctionnalité>.css
  popup/ options/ ui/   interface (Preact)
  shared/               réglages, domaines, accès, logs
tests/                  vitest
build.mjs               esbuild + copie ; enveloppe le CSS des modules
```

**CSS d'un module** : chaque fichier `css/<fonctionnalité>.css` est enveloppé au build
pour pouvoir être coupé sans recharger la page. Les sélecteurs s'écrivent normalement ;
`&` désigne `<html>`.

## Licence

[MIT](LICENSE).
