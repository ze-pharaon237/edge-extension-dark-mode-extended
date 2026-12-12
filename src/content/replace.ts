// Enregistré au début du chargement, seulement quand le module remplace les styles du
// site : coupe les <style> du site dès leur ajout, sans attendre les réglages.
import { startReplacing } from "../shared/siteStyles";

startReplacing();
