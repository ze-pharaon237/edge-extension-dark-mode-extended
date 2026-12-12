// Description d'un module de site et de ses fonctionnalités.

export interface FeatureDef {
  /** Identifiant stable (réglages, attributs, nom du fichier CSS). */
  id: string;
  name: string;
  description: string;
  /** La fonctionnalité a un CSS : src/modules/<module>/css/<id>.css */
  css: boolean;
  defaultEnabled: boolean;
}

/**
 * Comportement en page d'une fonctionnalité (DOM, événements), en plus de son CSS.
 * Démarré et arrêté en direct par le script commun : start() et stop() doivent pouvoir
 * être appelés plusieurs fois et stop() doit tout remettre en état.
 */
export interface FeatureScript {
  start(): void;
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
  features: FeatureDef[];
}
