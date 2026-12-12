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

## Développement

- `develop` : travail en cours, testé en local (extension non empaquetée).
- `main` : chaque merge dont la version du manifest augmente publie une release, signée
  et ajoutée au catalogue automatiquement.

Les instructions de build arriveront avec le code.
