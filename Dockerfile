# Image de dev : Node seulement, le code du projet est monté (pas copié).
FROM node:26-alpine

# node_modules vit dans un volume nommé monté ici. Le dossier créé dans l'image,
# appartenant à "node" (uid 1000), donne le même propriétaire au volume.
RUN mkdir -p /app/node_modules && chown node:node /app/node_modules

USER node
WORKDIR /app
