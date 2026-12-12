// Construit l'extension dans DIST_DIR (./dist par défaut) :
//   - un bundle esbuild autonome par point d'entrée ;
//   - les pages HTML et le CSS de l'interface ;
//   - le CSS des modules, enveloppé dans un sélecteur qui permet de le couper en direct
//     (voir scopeCss) ;
//   - public/ (icônes) et src/manifest.json tel quel (il porte la version).
import { build } from "esbuild";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, "src");
const outDir = path.resolve(root, process.env.DIST_DIR || "./dist");
const MARKER = ".dme-dist";

const log = (msg) => console.log(`[build] ${msg}`);

// Sécurité : DIST_DIR est vidé à chaque build. On refuse un dossier qui contient
// autre chose qu'un build précédent (pas de fichier MARKER).
async function prepareOutDir() {
  if (outDir === root || root.startsWith(outDir + path.sep) || outDir === path.parse(outDir).root) {
    throw new Error(`DIST_DIR=${outDir} viderait le projet`);
  }
  const entries = await readdir(outDir).catch(() => null);
  if (entries && entries.length && !entries.includes(MARKER)) {
    throw new Error(`DIST_DIR=${outDir} n'est pas vide et ne vient pas d'un build : refusé`);
  }
  // On vide le contenu, pas le dossier : il peut être un point de montage
  await mkdir(outDir, { recursive: true });
  for (const name of entries ?? []) await rm(path.join(outDir, name), { recursive: true, force: true });
  await writeFile(path.join(outDir, MARKER), "Dossier généré par build.mjs, vidé à chaque build.\n");
}

// Points d'entrée : source (relative à src/) -> sortie (relative à DIST_DIR)
const entries = {
  "background/index.ts": "background.js",
  "content/index.ts": "content.js",
  "content/replace.ts": "replace.js",
  "content/generic.ts": "generic.js",
  "popup/popup.tsx": "popup/popup.js",
  "options/options.tsx": "options/options.js",
};

// CSS du mode générique -> attribut qui le coupe (posé par les content scripts)
const GENERIC_CSS = {
  "fallback.css": "data-dme-ready", // le mode adaptatif a pris le relais
};

const statics = {
  "popup/popup.html": "popup/popup.html",
  "options/options.html": "options/options.html",
  "ui/ui.css": "ui/ui.css",
};

/**
 * Enveloppe un CSS pour pouvoir le couper sans recharger la page : le content script pose
 * l'un des attributs `off` sur <html> (data-dme-off, data-dme-off-<module>…). Grâce à
 * l'imbrication CSS, les sélecteurs du fichier s'écrivent normalement ; `&` désigne <html>.
 */
function scopeCss(css, off) {
  return `:root:not(${off.map((a) => `[${a}]`).join(", ")}) {\n${css}\n}\n`;
}

async function writeScoped(from, to, off) {
  const out = path.join(outDir, to);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, scopeCss(await readFile(from, "utf8"), off));
}

// CSS des modules -> modules/<module>/<fonctionnalité>.css, à partir de
//   src/modules/<module>/css/<fonctionnalité>.css, ou
//   src/modules/<module>/css/<fonctionnalité>/*.css (assemblés dans l'ordre des noms).
async function buildModuleCss() {
  let count = 0;
  const modulesDir = path.join(src, "modules");
  for (const moduleId of await readdir(modulesDir)) {
    const cssDir = path.join(modulesDir, moduleId, "css");
    if (!(await stat(cssDir).catch(() => null))?.isDirectory()) continue;
    for (const entry of await readdir(cssDir, { withFileTypes: true })) {
      const featureId = entry.isDirectory() ? entry.name : entry.name.replace(/\.css$/, "");
      if (!entry.isDirectory() && !entry.name.endsWith(".css")) continue;
      let css;
      if (entry.isDirectory()) {
        const dir = path.join(cssDir, entry.name);
        const files = (await readdir(dir)).filter((f) => f.endsWith(".css")).sort();
        const parts = await Promise.all(files.map(async (f) => `/* --- ${f} --- */\n${await readFile(path.join(dir, f), "utf8")}`));
        css = parts.join("\n");
      } else {
        css = await readFile(path.join(cssDir, entry.name), "utf8");
      }
      const off = ["data-dme-off", `data-dme-off-${moduleId}`, `data-dme-off-${moduleId}-${featureId}`];
      const out = path.join(outDir, "modules", moduleId, `${featureId}.css`);
      await mkdir(path.dirname(out), { recursive: true });
      await writeFile(out, scopeCss(css, off));
      count++;
    }
  }
  return count;
}

try {
  const started = Date.now();
  const manifest = JSON.parse(await readFile(path.join(src, "manifest.json"), "utf8"));
  log(`version ${manifest.version} -> ${outDir}`);
  await prepareOutDir();

  await build({
    entryPoints: Object.entries(entries).map(([input, output]) => ({
      in: path.join(src, input),
      out: output.replace(/\.js$/, ""),
    })),
    outdir: outDir,
    bundle: true,
    format: "iife",
    target: "chrome120",
    jsx: "automatic",
    jsxImportSource: "preact",
    sourcemap: "linked",
    logLevel: "warning",
    define: { __VERSION__: JSON.stringify(manifest.version) },
  });
  log(`${Object.keys(entries).length} bundles`);

  for (const [from, to] of Object.entries(statics)) {
    await mkdir(path.dirname(path.join(outDir, to)), { recursive: true });
    await cp(path.join(src, from), path.join(outDir, to));
  }
  log(`${await buildModuleCss()} fichier(s) CSS de module`);
  // Mode sombre générique : src/generic/css/<fichier>.css -> generic/<fichier>.css
  for (const [file, off] of Object.entries(GENERIC_CSS)) {
    await writeScoped(path.join(src, "generic", "css", file), `generic/${file}`, ["data-dme-off", off]);
  }

  await cp(path.join(root, "public"), outDir, { recursive: true });
  await cp(path.join(src, "manifest.json"), path.join(outDir, "manifest.json"));
  // Licences des bibliothèques embarquées (MIT : la notice accompagne toute copie)
  await mkdir(path.join(outDir, "licenses"), { recursive: true });
  await cp(path.join(root, "node_modules", "darkreader", "LICENSE"), path.join(outDir, "licenses", "darkreader.txt"));

  log(`terminé en ${Date.now() - started} ms`);
} catch (e) {
  console.error(`[build] ${e.message}`);
  process.exit(1);
}
