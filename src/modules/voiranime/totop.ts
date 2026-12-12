// Bouton flottant « retour en haut » (script : scripts/totop.ts, style : css/totop.css).
// Le site n'en a pas : rien n'est remplacé.
import type { FeatureDef } from "../types";

export const totop: FeatureDef = {
  id: "totop",
  name: "Bouton retour en haut",
  description: "Un bouton discret en bas à droite, qui apparaît après un peu de défilement.",
  css: true,
  defaultEnabled: true,
};
