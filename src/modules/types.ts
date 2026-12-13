// Description d'un module de site et de ses fonctionnalités.

/** Condition sur un réglage « choice » de la même fonctionnalité : sa valeur est l'une de `values`. */
export interface OptionCondition {
  option: string;
  values: string[];
}

/** Commun à tous les réglages. */
interface OptionBase {
  id: string;
  label: string;
  /** Intertitre affiché avant ce réglage dans les options (début d'un groupe). */
  section?: string;
  /** Réglage grisé (sans effet) quand la condition n'est pas remplie. */
  requires?: OptionCondition;
}

/** Réglage d'une fonctionnalité, en plus de son interrupteur. */
export type OptionDef =
  /** Couleur #rrggbb */
  | (OptionBase & { type: "color"; default: string })
  | (OptionBase & { type: "toggle"; hint?: string; default: boolean })
  | (OptionBase & { type: "choice"; hint?: string; default: string; choices: { value: string; label: string }[] })
  /** Liste ordonnée de noms ; suggestions : noms proposés à l'ajout */
  | (OptionBase & { type: "list"; hint?: string; default: string[]; suggestions?: string[] })
  /**
   * Éléments fixes, chacun coché ou non, dans un ordre réglable. Valeur : tous les
   * identifiants dans l'ordre, précédés de « - » quand l'élément est décoché.
   */
  | (OptionBase & { type: "order"; hint?: string; items: OrderItem[]; default: string[] })
  /** Raccourci clavier (voir shared/keys.ts) ; "" : aucun. */
  | (OptionBase & { type: "key"; hint?: string; default: string });

/** Raccourci propre au site, affiché en lecture seule dans les options. */
export interface SiteKey {
  /** Combinaison (voir shared/keys.ts) */
  combo: string;
  label: string;
  /** Le site réagit à cette touche quels que soient les modificateurs (Ctrl, Maj…). */
  anyModifier?: boolean;
}

export interface OrderItem {
  id: string;
  label: string;
  hint?: string;
}

/** Accès à un site tiers dont une fonctionnalité a besoin (permission optionnelle). */
export interface FeatureAccess {
  /** Motifs d'adresse demandés (ex. "https://myanimelist.net/*") */
  origins: string[];
  /** Nom du site, affiché dans les options */
  site: string;
  /** À quoi sert l'accès */
  why: string;
  /** Accès utile seulement si la condition est remplie */
  requires?: OptionCondition;
}

/** Site tiers appelé sans permission (API publique), montré dans la page Permissions. */
export interface FeatureService {
  /** Nom du site */
  site: string;
  /** Adresse appelée */
  url: string;
  /** Ce qui lui est demandé */
  why: string;
}

export type OptionValue = string | boolean | string[];
export type OptionValues = Record<string, OptionValue>;

export interface FeatureDef {
  /** Identifiant stable (réglages, attributs, nom du fichier CSS). */
  id: string;
  name: string;
  /** Nom court, pour son onglet dans les options (sinon `name`). */
  tab?: string;
  description: string;
  /** La fonctionnalité a un CSS : src/modules/<module>/css/<id>.css */
  css: boolean;
  defaultEnabled: boolean;
  /** Toujours active avec le module (le thème) : pas d'interrupteur, ni dans la popup ni dans les options. */
  required?: boolean;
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
  /** Accès à un site tiers, demandé depuis les options. */
  access?: FeatureAccess;
  /** Sites tiers appelés sans permission. */
  services?: FeatureService[];
  /**
   * Raccourcis clavier du site lui-même, montrés en lecture seule avant les réglages.
   * `toggle` : réglage (case) qui les garde actifs ou les coupe.
   */
  siteKeys?: { title: string; keys: SiteKey[]; toggle?: string };
}

/** Une catégorie du cache d'un module (clés « <module>:<prefix>… »). */
export interface CacheUse {
  prefix: string;
  label: string;
  /** Ce sont des choix de l'utilisateur, pas des données à relire : toujours sauvegardés. */
  keep?: boolean;
}

/** Choix mémorisé hors réglages (stockage local), sauvegardé avec la configuration. */
export interface MemoryUse {
  key: string;
  label: string;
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
  /** Ce que le module garde en cache, par catégorie : affiché et vidable dans les options. */
  caches?: CacheUse[];
  /**
   * Entrées du cache qui concernent une page (clés sans le préfixe du stockage) : la popup
   * propose de les vider, pour relire ses données.
   */
  pageCache?: (url: URL) => Promise<string[]>;
  /** Choix mémorisés hors réglages (stockage local). */
  memory?: MemoryUse[];
  features: FeatureDef[];
}
