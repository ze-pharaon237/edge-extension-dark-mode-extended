import { describe, expect, it } from "vitest";
import { BACKUP_FORMAT, readBackup } from "../src/shared/backup";
import { DAY, cacheValid } from "../src/shared/cache";
import { logText } from "../src/shared/log";
import { cleanLine } from "../src/shared/logStore";
import { withDefaults } from "../src/shared/settings";

const now = Date.now();
const entry = (ttl = DAY) => ({ v: 1, t: now, e: now + ttl });
const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: BACKUP_FORMAT, version: 1, extension: "0.6.0", exported: "2026-12-12T10:00:00.000Z", settings: {}, ...over });

describe("réglages validés (stockage ou fichier importé)", () => {
  it("valeurs de mauvais type remplacées par le défaut", () => {
    const s = withDefaults({ enabled: "oui", logLevel: "tout", generic: { applyByDefault: 1 }, modules: { voiranime: { enabled: null } } });
    expect(s.enabled).toBe(true);
    expect(s.logLevel).toBe("info");
    expect(s.generic.applyByDefault).toBe(false);
    expect(s.modules.voiranime!.enabled).toBe(true);
  });

  it("thème toujours actif avec le module, même coupé dans les réglages enregistrés", () => {
    const s = withDefaults({ modules: { voiranime: { features: { theme: { enabled: false } } } } });
    expect(s.modules.voiranime!.features.theme!.enabled).toBe(true);
  });

  it("domaines normalisés, invalides et doublons retirés", () => {
    const s = withDefaults({ filters: { include: ["https://www.Exemple.fr/x", "exemple.fr", 3, "pas un domaine"] }, modules: { voiranime: { domains: ["voiranime.cx", "localhost"] } } });
    expect(s.filters.include).toEqual(["exemple.fr"]);
    expect(s.modules.voiranime!.domains).toEqual(["voiranime.cx"]);
  });
});

describe("lecture d'une sauvegarde", () => {
  it("refusée : pas du JSON, autre format, version future, sans réglages", () => {
    expect(readBackup("{").ok).toBe(false);
    expect(readBackup(JSON.stringify({ format: "autre", settings: {} })).ok).toBe(false);
    expect(readBackup(file({ version: 99 })).ok).toBe(false);
    expect(readBackup(file({ settings: null })).ok).toBe(false);
  });

  it("choix mémorisés : clés connues seulement", () => {
    const r = readBackup(file({ memory: { "voiranime.searchLang": "vf", "autre.cle": "x", "voiranime.x": "y" } }));
    expect(r.ok && r.backup.memory).toEqual({ "voiranime.searchLang": "vf" });
  });

  it("cache : entrées d'un module connu, bien formées, non expirées", () => {
    const r = readBackup(
      file({
        cache: {
          "voiranime:anilist:x": entry(),
          "voiranime:mal:1": entry(-1),
          "voiranime:cast:mal:1": { v: 1 },
          "autre:cle": entry(),
        },
      }),
    );
    expect(r.ok && Object.keys(r.backup.cache)).toEqual(["voiranime:anilist:x"]);
  });

  it("réglages complétés par les défauts", () => {
    const r = readBackup(file({ settings: { modules: { voiranime: { features: { keys: { values: { versions: "v" } } } } } } }));
    expect(r.ok && r.backup.settings.modules.voiranime!.features.keys!.values).toEqual({ siteArrows: true, versions: "v", search: "/", cinema: "h" });
  });

  it("cacheValid : rien hors des débuts de clé permis", () => {
    expect(cacheValid({ "voiranime:a": entry() }, ["autre:"])).toEqual({});
    expect(cacheValid("pas un objet", ["voiranime:"])).toEqual({});
  });
});

describe("journal", () => {
  it("arguments en texte : erreurs, objets, longueur bornée", () => {
    expect(logText(["a", 1, { b: 2 }, new TypeError("non")])).toBe('a 1 {"b":2} TypeError: non');
    expect(logText(["x".repeat(5000)])).toHaveLength(1000);
  });

  it("ligne reçue vérifiée", () => {
    expect(cleanLine({ t: 1, level: "info", ctx: "bg", text: "ok", where: "site" })).toEqual({ t: 1, level: "info", ctx: "bg", text: "ok", where: "site" });
    expect(cleanLine({ t: 1, level: "trace", ctx: "bg", text: "ok" })).toBeNull();
    expect(cleanLine(null)).toBeNull();
  });
});
