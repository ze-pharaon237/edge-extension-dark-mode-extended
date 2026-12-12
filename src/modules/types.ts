// Description d'un module de site et de ses fonctionnalités.

/** Réglage d'une fonctionnalité, en plus de son interrupteur. */
export type OptionDef =
  /** Couleur #rrggbb */
  | { id: string; type: "color"; label: string; default: string }
  | { id: string; type: "toggle"; label: string; hint?: string; default: boolean }
  | { id: string; type: "choice"; label: string; default: string; choices: { value: string; label: string }[] }
  /** Liste ordonnée de noms ; suggestions : noms proposés à l'ajout */
  | { id: string; type: "list"; label: string; hint?: string; default: string[]; suggestions?: string[] };

export type OptionValue = string | boolean | string[];
export type OptionValues = Record<string, OptionValue>;

export interface FeatureDef {
  /** Identifiant stable (réglages, attributs, nom du fichier CSS). */
  id: string;
  name: string;
  description: string;
  /** La fonctionnalité a un CSS : src/modules/<module>/css/<id>.css */
  css: boolean;
  defaultEnabled: boolean;
  /** Réglages de la fonctionnalité (valeurs validées au chargement, défaut sinon). */
  options?: OptionDef[];
  /**
   * Variables CSS posées en style en ligne sur <html> tant que la fonctionnalité est
   * active (mises à jour en direct, retirées à l'arrêt).
   */
  cssVars?: (values: OptionValues) => Record<string, string>;
  /**
   * Attributs posés sur <html> tant que la fonctionnalité est active (lus par son CSS),
   * mis à jour en direct, retirés à l'arrêt.
   */
  htmlAttrs?: (values: OptionValues) => Record<string, string>;
}

/**
 * Comportement en page d'une fonctionnalité (DOM, événements), en plus de son CSS.
 * Démarré et arrêté en direct par le script commun : start() est rappelé à chaque
 * changement des réglages (avec les valeurs de la fonctionnalité), stop() peut être
 * appelé plusieurs fois et doit tout remettre en état.
 */
export interface FeatureScript {
  start(values: OptionValues): void;
  stop(): void;
}

export interface ModuleDef {
  /** Identifiant stable (réglages, attributs, dossier). */
  id: string;
  name: string;
  /** Domaines par défaut ; modifiables dans les options. */
  defaultDomains: string[];
  /**
   * Le module remplace entièrement les styles du site (feuilles bloquées à la source,
   * <style> en ligne coupés) au lieu de s'y superposer : son CSS n'a pas besoin de
   * !important.
   */
  replaceSiteStyles: boolean;
  /**
   * Feuilles du site conservées malgré le remplacement (ex. polices d'icônes) : fragments
   * d'adresse, cherchés tels quels dans l'URL de la feuille.
   */
  keepStylesheets?: string[];
  /** Ce que le module garde en cache (clés « <id>:… »), affiché dans les options. */
  cacheUse?: string;
  features: FeatureDef[];
}
