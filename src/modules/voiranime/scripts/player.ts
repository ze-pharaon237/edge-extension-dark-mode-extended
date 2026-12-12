// Lecteur préféré (page épisode). Le site change de lecteur sans recharger la page : son
// script remplace le contenu de .chapter-video-frame par la source du lecteur choisi,
// prise dans `thisChapterSources` (objet JSON écrit dans un <script> en ligne). On fait
// la même chose, sans dépendre du moment où son gestionnaire jQuery est branché : sinon
// un autre gestionnaire du thème Madara recharge la page avec ?host=….
// Appliqué au chargement, puis seulement si la liste change (pas à chaque réglage).
import { createLogger } from "../../../shared/log";
import type { FeatureScript, OptionValues } from "../../types";
import { pickPlayer } from "../player";
import { whenReady } from "./dom";

const log = createLogger("voiranime");

let running = false;
let ready = false;
let order: string[] = [];
/** Liste déjà appliquée sur cette page */
let applied = "";

/** Sources des lecteurs de l'épisode (valeur du sélecteur -> HTML du lecteur). */
function chapterSources(): Record<string, unknown> | null {
  for (const script of document.querySelectorAll("script:not([src])")) {
    const m = /thisChapterSources\s*=\s*(\{[\s\S]*?\});/.exec(script.textContent ?? "");
    if (!m) continue;
    try {
      const sources: unknown = JSON.parse(m[1]!);
      if (sources && typeof sources === "object") return sources as Record<string, unknown>;
    } catch (e) {
      log.debug("sources des lecteurs illisibles :", e);
    }
  }
  return null;
}

function applyOrder(): void {
  const key = JSON.stringify(order);
  if (!running || !ready || !order.length || key === applied) return;
  applied = key;
  const selects = [...document.querySelectorAll<HTMLSelectElement>("select.host-select")];
  const frame = document.querySelector(".chapter-video-frame");
  if (!selects[0] || !frame) return; // pas une page épisode
  const target = pickPlayer(order, [...selects[0].options].map((o) => o.value));
  if (!target || target === selects[0].value) return;
  const html = chapterSources()?.[target];
  if (typeof html !== "string") return log.debug(`lecteur ${target} : source introuvable`);
  for (const select of selects) select.value = target;
  frame.innerHTML = html;
  log.info(`lecteur préféré : ${target}`);
}

export const playerFeature: FeatureScript = {
  start(values: OptionValues) {
    order = Array.isArray(values.order) ? values.order : [];
    if (running) return applyOrder();
    running = true;
    whenReady(() => {
      ready = true;
      applyOrder();
    });
  },
  stop() {
    // Le lecteur affiché reste : rien à remettre. Réactivée, la fonctionnalité réapplique la liste.
    running = false;
    applied = "";
  },
};
