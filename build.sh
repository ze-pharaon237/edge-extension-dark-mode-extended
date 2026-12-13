#!/bin/sh
# Build de l'extension dans Docker (types, tests, puis esbuild).
#
# Dossier de sortie : DIST_DIR, ./dist par défaut. Pour le dev, le définir dans
# .env.local (non versionné), par exemple :
#   DIST_DIR=/mnt/c/Users/moi/edge-dev/dark-mode-extended
# Un chemin absolu est monté dans le conteneur ; un chemin relatif l'est déjà (projet).
#
# Build minifié par défaut ; BUILD_DEBUG=1 (ligne de commande ou .env.local) : code
# lisible et sourcemaps.
#
# Arguments : remplacent la commande du conteneur, ex. `./build.sh npm test`.
# Forcer la sortie : `DIST_DIR=./dist ./build.sh` (ignore .env.local).
set -eu
cd "$(dirname "$0")"

# Une valeur passée en ligne de commande (DIST_DIR=… ./build.sh) l'emporte sur .env.local
cli_dist="${DIST_DIR:-}"
if [ -f .env.local ]; then
  # shellcheck disable=SC1091
  . ./.env.local
fi
DIST_DIR="${cli_dist:-${DIST_DIR:-./dist}}"
BUILD_DEBUG="${BUILD_DEBUG:-}"

case "$DIST_DIR" in
  /*)
    mkdir -p "$DIST_DIR"
    echo "[build.sh] sortie : $DIST_DIR (monté sur /out)"
    exec docker compose run --rm --build -v "$DIST_DIR:/out" -e DIST_DIR=/out -e BUILD_DEBUG="$BUILD_DEBUG" build "$@"
    ;;
  *)
    echo "[build.sh] sortie : $DIST_DIR"
    exec docker compose run --rm --build -e DIST_DIR="$DIST_DIR" -e BUILD_DEBUG="$BUILD_DEBUG" build "$@"
    ;;
esac
