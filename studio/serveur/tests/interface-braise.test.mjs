// L'interface « braise » (studio de Yoan, 19/12/2026) : seulement sous le réglage "interface": "2" du fichier client.
// Sans lui (Romain, témoins), la page servie est identique, caractère pour caractère, à celle d'avant ; avec lui, les deux
// feuilles du nouveau design se chargent après les autres, la page est sombre tout le temps, et ses fichiers ne disent
// ni tiret long ni référence au whisky.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const CODE = path.join(ICI, "..", "..");
const { pageAccueil } = await import("../serveur.mjs");
const { chargerClient } = await import("../client.mjs");
const INDEX = fs.readFileSync(path.join(CODE, "interface", "index.html"), "utf8");
const TIRET = String.fromCharCode(0x2014);

// La page telle que le serveur la servait avant le réglage (copie de la fonction du commit e8465e0, sans « braise »).
function pageAvant(html, config) {
  const echapper = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nom = echapper(config.appli?.nom || "Studio");
  const theme = /^[a-z0-9-]+$/.test(config.theme || "") ? config.theme : "romain";
  const f = config.client?.formats;
  const formats = Array.isArray(f) && f.length ? f : null;
  const liens = theme === "romain"
    ? '<link rel="preload" href="/app/polices/manrope.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="/app/themes/romain.css">'
    : `<link rel="stylesheet" href="/app/themes/${theme}.css">`;
  return html.replace(/<!-- theme :[^>]*-->[\s\S]*?<!-- \/theme -->/, liens)
    .replace("<title>Studio</title>", `<title>${nom}</title>`)
    .replace(/(<(span|p) class="mot">)Studio(<\/\2>)/g, `$1${nom}$3`)
    .replace('<html lang="fr">', `<html lang="fr" data-prenom="${echapper(config.prenom)}" data-contact="${echapper(config.contact)}" data-theme-client="${theme}"${formats ? ` data-formats="${formats.join(",")}"` : ""}>`);
}

test("braise : seul le fichier de Yoan porte le réglage", () => {
  assert.equal(chargerClient({ id: "yoan" }).interface, "2");
  for (const id of ["romain", "romain-test", "temoin", "temoin-accroches"]) assert.equal(chargerClient({ id }).interface, undefined, id);
});

test("braise : sans le réglage, la page servie est celle d'avant (Romain, témoin)", () => {
  for (const id of ["romain", "temoin"]) {
    const client = chargerClient({ id });
    const config = { prenom: client.prenom, contact: client.contact, theme: client.theme, appli: client.appli, client };
    const p = pageAccueil(INDEX, config);
    assert.equal(p, pageAvant(INDEX, config), id);
    assert.ok(!p.includes("braise.css") && !p.includes("data-interface") && p.includes('content="light dark"'), id);
  }
});

test("braise : avec le réglage, sombre tout le temps et les deux feuilles après les autres", () => {
  const client = chargerClient({ id: "yoan" });
  const p = pageAccueil(INDEX, { prenom: "Yoan", contact: "Yoan", theme: "yoan", appli: client.appli, client });
  assert.match(p, /<html lang="fr" [^>]*data-interface="2" data-theme="dark"/);
  assert.match(p, /<meta name="color-scheme" content="dark">/);
  const i = (x) => p.indexOf(x);
  assert.ok(i("/app/versions.css") < i("/app/braise.css") && i("/app/braise.css") < i("/app/pages.css") && i("/app/pages.css") < i("/app/app.js"));
  // Hors réglage, la même page sans ses ajouts.
  const sans = p.replace(' data-interface="2" data-theme="dark"', "").replace('content="dark"', 'content="light dark"')
    .replace('<link rel="stylesheet" href="/app/braise.css">\n  <link rel="stylesheet" href="/app/pages.css">\n  ', "");
  assert.equal(sans, pageAvant(INDEX, { prenom: "Yoan", contact: "Yoan", theme: "yoan", appli: client.appli, client }));
});

test("braise : les vues ne se branchent que sous le réglage, et leurs textes restent propres", () => {
  const app = path.join(CODE, "interface", "app");
  const NOUVEAUX = ["braise.js", "accueil.js", "tournages.js", "fiche.js", "fiche-formats.js", "galerie-vue.js", "ressources-vue.js", "calendrier-vue.js", "menu.js", "liste.js", "braise.css", "pages.css"];
  for (const f of NOUVEAUX) {
    const t = fs.readFileSync(path.join(app, f), "utf8");
    assert.ok(!t.includes(TIRET), `${f} : tiret long`);
    assert.ok(!/whisky|glaçon|maquette « /i.test(t), `${f} : référence interdite`);
    assert.ok(!/Instrument Serif|Playfair|DM Serif|Fraunces|Bodoni/i.test(t), `${f} : serif italique`);
  }
  // Chaque vue d'avant appelle la nouvelle seulement sous BRAISE.
  const vue = fs.readFileSync(path.join(app, "vue.js"), "utf8");
  for (const appel of ["cadreBraise(", "accueilBraise(", "tournagesBraise(", "planBraise(", "ressourcesBraise(", "pageBrief(", "pageYoutube(", "pageCarrousel("]) {
    const lignes = vue.split("\n").filter((l) => l.includes(appel) && !l.trim().startsWith("import"));
    assert.ok(lignes.length, appel);
    for (const l of lignes) assert.match(l, /BRAISE/, `${appel} hors réglage : ${l.trim()}`);
  }
  const appjs = fs.readFileSync(path.join(app, "app.js"), "utf8");
  assert.match(appjs, /if \(BRAISE\) \{ monterBraise\(\); brancherMenus\(this\); brancherListes\(\); \}/);
  // Les feuilles du nouveau design ne visent que la page qui porte le réglage (ou des classes à elles).
  const css = fs.readFileSync(path.join(app, "braise.css"), "utf8") + fs.readFileSync(path.join(app, "pages.css"), "utf8");
  assert.ok(!css.includes("data-theme-client]"), "une règle vise encore tous les clients à thème");
});
