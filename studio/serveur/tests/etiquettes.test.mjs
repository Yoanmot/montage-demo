// Les étiquettes des contenus (studio de Yoan, 13/12/2026 ; réglage « etiquettes » du fichier du client). Une étiquette
// par contenu ou par idée, écrite par le serveur dans STUDIO_HOME/etiquettes.json ; celle d'une idée suit quand elle est
// gardée ; le filtre de l'arborescence (fonctions pures de interface/app/etiquettes.js). Le témoin (réglage coupé) ne voit rien.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const E = await import("../etiquettes.mjs");
const F = await import("../../interface/app/etiquettes.js");

const INTERFACE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "interface");
const lire = (rel) => fs.readFileSync(path.join(INTERFACE, rel), "utf8");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

// ---------------------------------------------------------------- fonctions pures

test("nettoyage : texte court et propre, 24 caractères au plus, vide = aucune", () => {
  assert.equal(F.nettoyerEtiquette("  trend  "), "trend");
  assert.equal(F.nettoyerEtiquette("b-roll\n  rapide\t"), "b-roll rapide");
  assert.equal(F.nettoyerEtiquette("a".repeat(40)).length, 24);
  assert.equal(F.nettoyerEtiquette(`valeur${String.fromCharCode(0)}${String.fromCharCode(0x200b)}`), "valeur");
  assert.equal(F.nettoyerEtiquette("   "), "");
  assert.equal(F.nettoyerEtiquette(null), "");
  assert.equal(F.nettoyerEtiquette(42), "");
  // Coupé au caractère, jamais au milieu d'un emoji ou d'une lettre accentuée composée.
  assert.equal([...F.nettoyerEtiquette("é".repeat(30))].length, 24);
});

test("filtre : les étiquettes des contenus en cours seulement, publié et mis de côté ne comptent pas", () => {
  const cartes = [
    { stade: "proposee", etiquette: "trend" }, { stade: "monte", etiquette: "valeur" }, { stade: "publie", etiquette: "ancienne" },
    { stade: "abandonne", etiquette: "oubliee" }, { stade: "de_cote", etiquette: "reserve" }, { stade: "gardee" },
    { stade: "programme", etiquette: "trend" },
  ];
  assert.deepEqual(F.etiquettesDuFiltre(cartes), ["trend", "valeur"]);
  assert.deepEqual(F.etiquettesDuFiltre([{ stade: "publie", etiquette: "x" }]), [], "rien d'en cours : pas de rangée");
});

test("filtre : mêmes clics que les formats, « tous » reste une étiquette comme une autre", () => {
  const toutes = ["trend", "valeur", "tous"];
  const l = (s) => [...s].sort().join(",");
  let s = new Set();
  s = F.basculerEtiquette(s, "valeur", toutes); assert.equal(l(s), "valeur", "depuis Tout, un clic isole");
  s = F.basculerEtiquette(s, "tous", toutes); assert.equal(l(s), "tous,valeur", "« tous » n'est pas le bouton Tout");
  s = F.basculerEtiquette(s, "valeur", toutes); assert.equal(l(s), "tous");
  s = F.basculerEtiquette(s, "tous", toutes); assert.equal(s.size, 0, "tout éteint : Tout");
  assert.equal(F.basculerEtiquette(new Set(["trend", "valeur"]), "tous", toutes).size, 0, "tout allumé : Tout");
  assert.equal(F.basculerEtiquette(new Set(["trend"]), null, toutes).size, 0, "Tout");
});

test("filtre : une étiquette qui disparaît sort du choix ; un contenu sans étiquette ne se voit qu'avec Tout", () => {
  const choisis = new Set(["valeur", "trend"]);
  assert.deepEqual([...F.filtreAJour(choisis, ["trend"])], ["trend"]);
  assert.equal(F.filtreAJour(choisis, ["trend", "valeur"]), choisis, "rien ne change : le même objet");
  assert.equal(F.filtreAJour(new Set(["valeur"]), []).size, 0, "plus rien : retour à Tout");
  assert.equal(F.visibleParEtiquette({ etiquette: "valeur" }, new Set(["valeur"])), true);
  assert.equal(F.visibleParEtiquette({ etiquette: "trend" }, new Set(["valeur"])), false);
  assert.equal(F.visibleParEtiquette({}, new Set(["valeur"])), false);
  assert.equal(F.visibleParEtiquette({}, new Set()), true);
});

// ---------------------------------------------------------------- état local

test("état local : l'étiquette d'une idée suit quand elle devient un contenu, la clé passe au slug", () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  fs.writeFileSync(path.join(m.home, "etiquettes.json"), JSON.stringify({ version: 1, etiquettes: { "p:2026-12-13-0900-01": "trend", autre: "valeur", vide: "   " } }));
  const cartes = [{ slug: "mon-reel", proposition_id: "2026-12-13-0900-01" }, { slug: "autre", proposition_id: null }, { slug: null, proposition_id: "x" }, { slug: "vide" }];
  E.appliquerEtiquettes(m.config, cartes);
  assert.deepEqual(cartes.map((c) => c.etiquette), ["trend", "valeur", undefined, undefined]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.home, "etiquettes.json"), "utf8")), { version: 1, etiquettes: { autre: "valeur", "mon-reel": "trend" } });
  // Majuscules : « Trend » reprend l'écriture de « trend » déjà utilisée.
  assert.equal(E.poserEtiquette(m.config, { slug: "autre" }, " Trend ", ["trend", "valeur"]), "trend");
  assert.equal(E.poserEtiquette(m.config, { slug: "autre" }, "", ["trend"]), null);
  assert.deepEqual(E.lireEtiquettes(m.config), { "mon-reel": "trend" });
  assert.deepEqual(E.etiquettesConnues([{ etiquette: "valeur" }, { etiquette: "trend" }, { etiquette: "trend" }, { etiquette: "Été" }, {}]), ["Été", "trend", "valeur"]);
});

// ---------------------------------------------------------------- serveur

function requete(port, cookie, methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => resolve({ statut: res.statusCode, json: JSON.parse(Buffer.concat(morceaux).toString("utf8") || "null") }));
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

const IDEE = (id, statut = "proposee", extra = {}) => ({ id, titre: `Idée ${id}`, format: "reel", angle: "un angle", accroche: null,
  source: { type: "demande" }, pourquoi_maintenant: "", statut, date_statut: "2026-12-13", raison_refus: null, slug: null, ...extra });

async function studio(client) {
  const m = monde();
  m.contenu("deja-la", { titre: "Déjà là" });
  m.json("depot/propositions/2026-12-13-0900.json", { version: 1, cree_le: "2026-12-13T09:00:00+01:00", demande: "x", idees: [IDEE("2026-12-13-0900-01")] });
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return { m, s, api: (methode, chemin, corps) => requete(port, cookie, methode, chemin, corps) };
}

test("réglage par client : chez Yoan seulement", () => {
  assert.equal(chargerClient({ id: "yoan" }).etiquettes, true);
  for (const id of ["romain", "romain-test", "temoin"]) assert.notEqual(chargerClient({ id }).etiquettes, true, id);
});

test("serveur de Yoan : poser sur une idée, la garder, l'étiquette suit ; retirer ; une clé inconnue est refusée", async () => {
  const { m, api } = await studio("yoan");
  const fichier = path.join(m.home, "etiquettes.json");
  let e = (await api("GET", "/api/etat")).json;
  assert.equal(e.config.etiquettes, true);
  assert.deepEqual(e.etiquettes, []);
  assert.ok(e.cartes.every((c) => !("etiquette" in c)));

  // Sur l'idée proposée (pas encore gardée) : clé « p:<id> ».
  let r = await api("POST", "/api/etiquette", { cle: "p:2026-12-13-0900-01", etiquette: "  trend " });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.json, { etiquette: "trend", etiquettes: ["trend"] });
  assert.deepEqual(JSON.parse(fs.readFileSync(fichier, "utf8")), { version: 1, etiquettes: { "p:2026-12-13-0900-01": "trend" } });
  e = (await api("GET", "/api/etat")).json;
  assert.equal(e.cartes.find((c) => c.proposition_id === "2026-12-13-0900-01" && !c.slug).etiquette, "trend");

  // Sur un contenu : clé = slug ; « Valeur » puis « valeur » ne font qu'une étiquette.
  r = await api("POST", "/api/etiquette", { cle: "deja-la", etiquette: "Valeur" });
  assert.equal(r.json.etiquette, "Valeur");
  r = await api("POST", "/api/etiquette", { cle: "deja-la", etiquette: "valeur" });
  assert.equal(r.json.etiquette, "Valeur");

  // L'idée est gardée (ce que fait idees.py) : le contenu porte son proposition_id, l'étiquette suit, la clé passe au slug.
  m.json("depot/propositions/2026-12-13-0900.json", { version: 1, cree_le: "2026-12-13T09:00:00+01:00", demande: "x", idees: [IDEE("2026-12-13-0900-01", "gardee", { slug: "idee-gardee" })] });
  m.json("depot/contenus/idee-gardee/etat.json", { version: 1, titre: "Idée gardée", format: "reel", cree_le: "2026-12-13T09:30:00+01:00",
    proposition: "2026-12-13-0900-01", declinaison_de: null, jour_prevu: null, valide: null, refuse: null });
  e = (await api("GET", "/api/etat")).json;
  assert.equal(e.cartes.find((c) => c.slug === "idee-gardee").etiquette, "trend");
  assert.ok(!e.cartes.some((c) => !c.slug && c.proposition_id === "2026-12-13-0900-01"), "l'idée n'a plus sa carte à part");
  assert.deepEqual(JSON.parse(fs.readFileSync(fichier, "utf8")).etiquettes, { "deja-la": "Valeur", "idee-gardee": "trend" });
  assert.deepEqual(e.etiquettes, ["trend", "Valeur"], "ordre alphabétique, sans tenir compte des majuscules");

  // Retirer : vide.
  r = await api("POST", "/api/etiquette", { cle: "idee-gardee", etiquette: "" });
  assert.deepEqual(r.json, { etiquette: null, etiquettes: ["Valeur"] });
  e = (await api("GET", "/api/etat")).json;
  assert.ok(!("etiquette" in e.cartes.find((c) => c.slug === "idee-gardee")));

  // Refus : clé inconnue, chemin, mauvais type.
  assert.equal((await api("POST", "/api/etiquette", { cle: "n-existe-pas", etiquette: "x" })).statut, 404);
  assert.equal((await api("POST", "/api/etiquette", { cle: "../etiquettes", etiquette: "x" })).statut, 404);
  assert.equal((await api("POST", "/api/etiquette", { cle: "deja-la", etiquette: { x: 1 } })).statut, 400);
  assert.deepEqual(JSON.parse(fs.readFileSync(fichier, "utf8")).etiquettes, { "deja-la": "Valeur" });
});

test("serveur du témoin (réglage coupé) : pas de réglage envoyé, route absente, aucune étiquette sur les cartes", async () => {
  const { m, api } = await studio("temoin");
  // Même un fichier laissé là ne change rien.
  fs.writeFileSync(path.join(m.home, "etiquettes.json"), JSON.stringify({ version: 1, etiquettes: { "deja-la": "trend" } }));
  const e = (await api("GET", "/api/etat")).json;
  assert.equal(e.config.etiquettes, false);
  assert.ok(!("etiquettes" in e));
  assert.ok(e.cartes.every((c) => !("etiquette" in c)));
  const r = await api("POST", "/api/etiquette", { cle: "deja-la", etiquette: "valeur" });
  assert.equal(r.statut, 404);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.home, "etiquettes.json"), "utf8")).etiquettes, { "deja-la": "trend" });
});

test("interface : la route, la rangée sous les formats, le choix dans la vue, les deux filtres combinés", () => {
  assert.match(lire("app/api.js"), /etiquette: \(cle, etiquette\) => appel\("POST", "\/api\/etiquette", \{ cle, etiquette \}\)/);
  assert.match(lire("index.html"), /<div class="filtre-format segment"[\s\S]*?<\/div>\s*<div class="filtre-etiquette segment" role="group" aria-label="Étiquette" hidden><\/div>/);
  assert.match(lire("app/arbre.js"), /\(!f\?\.size \|\| f\.has\(c\.format\)\) && \(!this\.studio\.config\?\.etiquettes \|\| visibleParEtiquette\(c, this\.studio\.filtres\.etiquettes\)\)/);
  assert.match(lire("app/vue.js"), /s\.config\?\.etiquettes \? this\.choixEtiquette\(c\) : null/);
  for (const f of ["app/etiquettes.js", "app/vue.js", "app/arbre.js", "app/app.js", "app/style.css", "themes/yoan.css"]) {
    assert.ok(!lire(f).includes(String.fromCharCode(0x2014)), `${f} : pas de tiret long`);
  }
});
