// Domaines des modules : saisie libre dans les options ou la popup, normalisée ici.
// Un domaine couvre aussi ses sous-domaines (www.voiranime.cx pour voiranime.cx).

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * "https://www.Voiranime.cx/anime/x" -> "voiranime.cx". Retourne null si ce n'est pas un
 * nom de domaine valide (adresse IP, localhost, texte quelconque).
 */
export function normalizeDomain(input: string): string | null {
  let host = input.trim().toLowerCase();
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // schéma
  host = host.split(/[/?#]/, 1)[0] ?? ""; // chemin
  host = host.replace(/^[^@]*@/, ""); // identifiants
  host = host.replace(/:\d+$/, ""); // port
  host = host.replace(/\.$/, "").replace(/^www\./, "");
  if (!DOMAIN_RE.test(host) || /^[\d.]+$/.test(host)) return null;
  return host;
}

/** Le nom d'hôte appartient-il au domaine (ou à un de ses sous-domaines) ? */
export function hostMatches(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === domain || host.endsWith("." + domain);
}

/** Motifs d'URL (permissions, content scripts) couvrant le domaine et ses sous-domaines. */
export function matchPatterns(domain: string): string[] {
  return [`*://${domain}/*`, `*://*.${domain}/*`];
}

export function matchPatternsAll(domains: string[]): string[] {
  return domains.flatMap(matchPatterns);
}
