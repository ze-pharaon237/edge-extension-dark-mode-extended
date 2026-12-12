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

export interface ModuleDef {
  /** Identifiant stable (réglages, attributs, dossier). */
  id: string;
  name: string;
  /** Domaines par défaut ; modifiables dans les options. */
  defaultDomains: string[];
  features: FeatureDef[];
}
