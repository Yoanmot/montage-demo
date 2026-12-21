// La Galerie en ligne vue par le serveur (studio de Yoan, 19/12/2026, contrat 18.2 ter), client « temoin-cloud » et
// faux R2 : arrivée vue en moins de 10 s, Mac éteint pendant les envois (tout entre au démarrage, un envoi abandonné
// est effacé), choisir 3 fichiers dont 2 en ligne (récupérés, puis liens posés), hors ligne (503), lecture d'un fichier
// qui n'est plus sur le Mac, ménage jamais fait sans clic, code d'envoi, réponses au contrat. Et le garde : un envoi
// en fond n'est pas un enfant du serveur, il ne bloque pas une mise à jour et reprend après une coupure.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { monde, attendreQue, ICI } from "./aide.mjs";
import { demarrerFauxR2 } from "../../tests-communs/faux-r2.mjs";
import { video, sha } from "../../tests-communs/bac-cloud.mjs";
import { R2, MORCEAU } from "../../rangement/lib/r2.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";
import { envoyerFiche, enLigne, lireEtatNuage, nuageEnCours } from "../../rangement/lib/nuage.mjs";

const CODE = path.join(ICI, "..", "..");
const DEPOT_RACINE = path.join(CODE, "..");
process.env.GALERIE_CLOUD_PAS_MS = "300";
process.env.GALERIE_CLOUD_LENT_MS = "1000";
process.env.NUAGE_PAS_MS = "600000";
process.env.NUAGE_DEMARRAGE_MS = "600000";
process.env.GALERIE_VISAGE = path.join(ICI, "faux-visage.mjs");
process.env.FAUX_VISAGES = JSON.stringify({});
const { demarrer } = await import("../studio.mjs");

let faux, r2, cleR2, racineR2;
const nettoyages = [];
before(async () => {
  racineR2 = fs.realpathSync(fs.mkdtempSync(path.join("/tmp", "galerie-cloud-r2-")));
  faux = await demarrerFauxR2({ dossier: path.join(racineR2, "r2"), bucket: "essai" });
  cleR2 = path.join(racineR2, "r2.env");
  fs.writeFileSync(cleR2, "R2_COMPTE=essai\nR2_BUCKET=essai\nR2_ACCESS_KEY_ID=cle\nR2_SECRET_ACCESS_KEY=secret\nENVOI_CODE=code-essai-1234\n", { mode: 0o600 });
  // Les outils lancés par le serveur lisent process.env.
  Object.assign(process.env, { STUDIO_R2_ENV: cleR2, STUDIO_R2_ENDPOINT: faux.url, STUDIO_R2_BUCKET: "essai" });
  r2 = new R2({ endpoint: faux.url, bucket: "essai", cleId: "cle", secret: "secret" });
});
after(async () => {
  for (const f of nettoyages.reverse()) await f();
  await faux.arreter();
  fs.rmSync(racineR2, { recursive: true, force: true });
});

function requete(port, cookie, methode, chemin, { json } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j, entetes: res.headers, taille: Buffer.concat(m).length }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function studio(t, { m0 = null, client = "temoin-cloud" } = {}) {
  const m = m0 || monde();
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  let arrete = false;
  const arreter = async () => { if (!arrete) { arrete = true; await s.arreter("tests"); } };
  // Un seul serveur interroge le faux R2 à la fois : chaque studio s'arrête à la fin de son test.
  t.after(async () => { await arreter(); if (!m0) m.nettoyer(); });
  return { m, s, arreter, g: new Galerie(path.join(m.racine, "Galerie")), api: (methode, chemin, o) => requete(port, cookie, methode, chemin, o) };
}

// Une fiche de la Galerie dont l'original est en ligne (envoyé puis relu), et retiré du Mac si `local` est faux.
async function ficheEnLigne(g, id, { local = false, ajoute_le = "2026-12-01T10:00:00+01:00", source = null, utilisations = [] } = {}) {
  fs.mkdirSync(path.join(g.racine, "fichiers"), { recursive: true });
  fs.mkdirSync(path.join(g.racine, "fiches"), { recursive: true });
  const p = path.join(g.racine, "fichiers", `${id}.mov`);
  if (source) fs.copyFileSync(source, p); else fs.writeFileSync(p, Buffer.from(`contenu ${id} `.repeat(500)));
  g.ecrireFiche({ version: 1, id, type: "b-roll", type_par: "studio", fichier: `fichiers/${id}.mov`, nom_origine: `${id}.MOV`, taille: fs.statSync(p).size,
    empreinte: sha(fs.readFileSync(p)), duree_s: 2, orientation: "portrait", pris_le: ajoute_le, ajoute_le, origine: { genre: "ajout" },
    vignettes: [], analyse: { etat: "faite" }, description: null, description_erreur: null, utilisations });
  await envoyerFiche(r2, g, id);
  if (!local) fs.rmSync(p, { force: true });
  g.sousVerrou(() => {});
  return g.fiche(id);
}

async function billet(id, nom, source, { etat = "recu", cree_le = new Date().toISOString(), objet = true, taille = null } = {}) {
  const cle = `originaux/${id}/${nom}`;
  if (objet) await r2.ecrire(cle, fs.readFileSync(source), { type: "video/quicktime" });
  await r2.ecrire(`arrivees/${id}.json`, JSON.stringify({ version: 1, id, nom, taille: taille ?? fs.statSync(source).size, type: "video/quicktime", cle, etat, cree_le }));
  return cle;
}

test("/api/etat : stockage vrai, plus de dossier iCloud ; code d'envoi ; un fichier au contrat (local, en_ligne, envoi) et le bloc stockage", async (t) => {
  const { api, g } = await studio(t);
  const e = await api("GET", "/api/etat");
  assert.equal(e.json.config.stockage, true);
  assert.equal(e.json.config.arrivees_icloud, null);
  assert.deepEqual((await api("GET", "/api/stockage/code")).json, { code: "code-essai-1234" });
  await ficheEnLigne(g, "20261201-100000-loca", { local: true });
  await ficheEnLigne(g, "20261201-100100-dist", { local: false });
  const gal = await api("GET", "/api/galerie");
  const parId = Object.fromEntries(gal.json.fichiers.map((f) => [f.id, f]));
  assert.deepEqual([parId["20261201-100000-loca"].local, parId["20261201-100000-loca"].en_ligne, parId["20261201-100000-loca"].envoi], [true, true, null]);
  assert.deepEqual([parId["20261201-100100-dist"].local, parId["20261201-100100-dist"].en_ligne], [false, true]);
  const st = gal.json.stockage;
  assert.ok(st.en_ligne_octets > 0 && st.cache_octets > 0 && st.sur_mac_octets >= st.cache_octets);
  assert.equal(st.cout_mois_eur, 0, "sous les 10 Go gratuits");
  assert.equal(st.injoignable, false);
  for (const k of ["migration", "rapatriement", "menage"]) assert.ok(k in st, k);
  const fiche = await api("GET", "/api/galerie/20261201-100100-dist");
  assert.equal(fiche.json.local, false);
  assert.equal(fiche.json.en_ligne, true);
  // Lecture d'un fichier qui n'est plus sur le Mac : l'original en ligne (URL signée), puis la version légère quand elle existe.
  const lu = await api("GET", "/api/galerie/20261201-100100-dist/fichier");
  assert.equal(lu.statut, 302);
  assert.ok(String(lu.entetes.location).startsWith(faux.url) && /X-Amz-Expires=900/.test(lu.entetes.location));
  const legere = path.join(g.racine, "legeres", "20261201-100100-dist.mp4");
  fs.mkdirSync(path.dirname(legere), { recursive: true });
  fs.writeFileSync(legere, "legere");
  g.completer("20261201-100100-dist", (f) => { f.legere = "legeres/20261201-100100-dist.mp4"; });
  const lu2 = await api("GET", "/api/galerie/20261201-100100-dist/fichier");
  assert.equal(lu2.statut, 200);
  assert.equal(lu2.taille, 6);
});

test("arrivée de l'iPhone vue en moins de 10 s, réception pendant l'envoi (cloud: true), analyse jusqu'à l'original sur le Mac et confirmé en ligne", async (t) => {
  const { api, g, m } = await studio(t);
  const src = video(path.join(m.racine, "src", "IMG_2001.MOV"), { duree: 2 });
  await api("GET", "/api/galerie");   // la Galerie à l'écran : interrogation rapide
  await billet("20261219-120000-recp", "IMG_2000.MOV", src, { etat: "en_cours", objet: false });
  const rec = await attendreQue(async () => { const r = await api("GET", "/api/galerie"); return r.json.reception?.length ? r.json.reception : null; }, { delaiMs: 10000 });
  assert.deepEqual(rec, [{ type: "video", taille: fs.statSync(src).size, cloud: true }]);
  const t0 = Date.now();
  await billet("20261219-120100-vite", "IMG_2001.MOV", src);
  await attendreQue(async () => (await api("GET", "/api/galerie")).json.fichiers.some((f) => f.id === "20261219-120100-vite"), { delaiMs: 10000, pasMs: 100 });
  assert.ok(Date.now() - t0 < 10000, `vue en ${Date.now() - t0} ms`);
  const f = await attendreQue(() => { const x = g.fiche("20261219-120100-vite"); return x?.analyse?.etat === "faite" && x.legere ? x : null; }, { delaiMs: 60000, pasMs: 200 });
  assert.ok(enLigne(f));
  assert.equal(f.origine.genre, "iphone");
  const l = (await api("GET", "/api/galerie")).json.fichiers.find((x) => x.id === "20261219-120100-vite");
  assert.deepEqual([l.local, l.en_ligne, l.envoi], [true, true, null]);
  assert.ok(l.vignette_url);
  // Le billet en cours sans objet reste en réception (moins de 2 h) ; le billet reçu est effacé.
  const restants = faux.objets().map((o) => o.cle).filter((c) => c.startsWith("arrivees/"));
  assert.deepEqual(restants, ["arrivees/20261219-120000-recp.json"]);
  await r2.effacer("arrivees/20261219-120000-recp.json");
});

test("Mac éteint pendant les envois : au démarrage tout entre d'un coup, un envoi abandonné depuis plus de 2 h est effacé", async (t) => {
  const m = monde();
  const src1 = video(path.join(m.racine, "src", "a.mov"), { duree: 1, taille: "320x480" });
  const src2 = video(path.join(m.racine, "src", "b.mov"), { duree: 1, taille: "320x500" });
  const il_y_a_3h = new Date(Date.now() - 3 * 3600e3).toISOString();
  // Les envois ont eu lieu pendant que le Mac était éteint (l'horloge a avancé de 3 h) : objets là, billets jamais vus.
  await billet("20261219-080000-etea", "IMG_3001.MOV", src1, { etat: "en_cours", cree_le: il_y_a_3h });
  await billet("20261219-080100-eteb", "IMG_3002.MOV", src2, { cree_le: il_y_a_3h });
  await billet("20261219-080200-perd", "IMG_3003.MOV", src1, { etat: "en_cours", cree_le: il_y_a_3h, objet: false });
  const { g } = await studio(t, { m0: m });
  nettoyages.push(async () => m.nettoyer());
  await attendreQue(() => g.fiche("20261219-080000-etea") && g.fiche("20261219-080100-eteb"), { delaiMs: 15000, pasMs: 100 });
  await attendreQue(() => !faux.objets().some((o) => o.cle.startsWith("arrivees/")), { delaiMs: 10000 });
  assert.equal(g.fiche("20261219-080200-perd"), null);
  const log = fs.readFileSync(path.join(m.home, "serveur.log"), "utf8");
  assert.match(log, /galerie_cloud_abandon/);
});

test("taille annoncée par le raccourci différente de l'objet (arrondie, lue sur l'original de Photos) : la vidéo entre quand même, même après 2 h", async (t) => {
  const { g, m } = await studio(t);
  const src = video(path.join(m.racine, "src", "IMG_8189.mov"), { duree: 1, taille: "320x460" });
  const src2 = video(path.join(m.racine, "src", "IMG_8190.mov"), { duree: 1, taille: "320x440" });
  const il_y_a_3h = new Date(Date.now() - 3 * 3600e3).toISOString();
  // Cas du 21/12/2026 : billet « en_cours » (le raccourci n'appelle pas /fini), taille annoncée environ deux fois l'objet.
  await billet("20261221-153255-tail", "IMG_8189.mov", src, { etat: "en_cours", taille: 41700000 });
  await billet("20261221-153256-taiv", "IMG_8190.mov", src2, { etat: "en_cours", taille: 41700000, cree_le: il_y_a_3h });
  await attendreQue(() => g.fiche("20261221-153255-tail") && g.fiche("20261221-153256-taiv"), { delaiMs: 15000, pasMs: 100 });
});

test("choisir 3 fichiers dont 2 en ligne : récupérés d'abord (progression), puis les 3 liens posés ; hors ligne : 503 HORS_LIGNE, rien de posé", async (t) => {
  const { api, g, m } = await studio(t);
  m.contenu("trois-plans");
  const ids = ["20261202-100000-pla1", "20261202-100100-pla2", "20261202-100200-pla3"];
  await ficheEnLigne(g, ids[0], { local: true });
  await ficheEnLigne(g, ids[1]);
  await ficheEnLigne(g, ids[2]);
  const r = await api("POST", "/api/cartes/trois-plans/galerie/choisir", { json: { ids } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json, { poses: 3, rapatries: 2 });
  for (const id of ids) {
    const lien = path.join(m.media, "trois-plans", "b-roll", `${id}.mov`);
    assert.ok(fs.existsSync(lien), id);
    assert.equal(sha(fs.readFileSync(lien)), g.fiche(id).empreinte);
    assert.equal(fs.statSync(lien).ino, fs.statSync(path.join(g.racine, "fichiers", `${id}.mov`)).ino, "lien physique");
  }
  // Hors ligne.
  m.contenu("hors-ligne");
  await ficheEnLigne(g, "20261202-100300-hors");
  faux.pannes.horsLigne = true;
  try {
    const h = await api("POST", "/api/cartes/hors-ligne/galerie/choisir", { json: { ids: ["20261202-100300-hors"] } });
    assert.equal(h.statut, 503);
    assert.equal(h.json.erreur, "HORS_LIGNE");
    assert.match(h.json.message, /^Pas de connexion : je la récupère dès que tu es connecté\.$/);
    assert.ok(!fs.existsSync(path.join(m.media, "hors-ligne", "b-roll")), "rien de posé");
    const gal = await api("GET", "/api/galerie");
    assert.equal(gal.json.stockage.injoignable, true);
  } finally { faux.pannes.horsLigne = false; }
  // POST /api/galerie/rapatrier : en fond, progression par l'événement « galerie ».
  const rr = await api("POST", "/api/galerie/rapatrier", { json: { ids: ["20261202-100300-hors"] } });
  assert.deepEqual(rr.json, { en_cours: true });
  await attendreQue(() => fs.existsSync(path.join(g.racine, "fichiers", "20261202-100300-hors.mov")), { delaiMs: 15000 });
});

test("ménage : proposé dans GET /api/galerie, rien d'effacé sans clic ; au clic, vers la corbeille en ligne", async (t) => {
  const { api, g } = await studio(t);
  const vieux = await ficheEnLigne(g, "20250101-100000-mena", { ajoute_le: "2025-01-01T10:00:00+01:00" });
  await ficheEnLigne(g, "20250101-100100-menb", { ajoute_le: "2025-01-01T10:01:00+01:00", utilisations: [{ slug: "x", type: "b-roll", le: "2025-01-02T10:00:00+01:00", source: "toi" }] });
  const gal = await api("GET", "/api/galerie");
  assert.deepEqual(gal.json.stockage.menage, { ids: ["20250101-100000-mena"], octets: vieux.taille });
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(g.fiche("20250101-100000-mena"), "rien d'effacé sans clic");
  assert.ok(faux.objets().some((o) => o.cle === vieux.distant.cle));
  const refus = await api("POST", "/api/galerie/menage", { json: { ids: ["20250101-100100-menb"] } });
  assert.equal(refus.statut, 404, "un fichier qui n'est pas proposé ne s'efface pas par le ménage");
  const ok = await api("POST", "/api/galerie/menage", { json: { ids: ["20250101-100000-mena"] } });
  assert.deepEqual(ok.json, { effaces: 1, octets: vieux.taille });
  assert.equal(g.fiche("20250101-100000-mena"), null);
  assert.ok(faux.objets().some((o) => o.cle === `corbeille/20250101-100000-mena/20250101-100000-mena.MOV`));
  assert.ok(!faux.objets().some((o) => o.cle === vieux.distant.cle));
});

test("témoin sans stockage : ni code d'envoi, ni champ en plus", async (t) => {
  const { api } = await studio(t, { client: "temoin" });
  assert.equal((await api("GET", "/api/stockage/code")).statut, 404);
  const e = await api("GET", "/api/etat");
  assert.equal("stockage" in e.json.config, false);
  const gal = await api("GET", "/api/galerie");
  assert.equal("stockage" in gal.json, false);
});

// ---------------------------------------------------------------- le garde et l'envoi en fond

// La règle « au repos » du garde, prise telle quelle dans installation/garde.sh, appliquée au PID donné.
function auRepos(pid) {
  const garde = fs.readFileSync(path.join(DEPOT_RACINE, "installation", "garde.sh"), "utf8");
  const fn = /\n {2}au_repos\(\) \{\n[\s\S]*?\n {2}\}\n/.exec(garde)?.[0];
  assert.ok(fn, "au_repos introuvable dans garde.sh");
  const r = spawnSync("/bin/bash", ["-c", `svc() { echo ${pid}; }\nGARDE_STUDIO_HOME=/nulle-part\n${fn}\nau_repos && echo REPOS || echo OCCUPE`], { encoding: "utf8" });
  return r.stdout.trim();
}

test("le garde n'est pas bloqué par un envoi d'une heure : l'envoi n'est pas un enfant du serveur, survit à son redémarrage, et reprend après une coupure", async () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  const g = new Galerie(path.join(m.racine, "Galerie"));
  fs.mkdirSync(path.join(g.racine, "fiches"), { recursive: true });
  fs.mkdirSync(path.join(g.racine, "fichiers"), { recursive: true });
  for (let i = 0; i < 6; i++) {
    const id = `2026010${i}-100000-gar${i}`;
    const p = path.join(g.racine, "fichiers", `${id}.mov`);
    fs.writeFileSync(p, Buffer.alloc(i === 5 ? MORCEAU + 1000 : 2000, i));
    g.ecrireFiche({ version: 1, id, type: "b-roll", fichier: `fichiers/${id}.mov`, nom_origine: `${id}.MOV`, taille: fs.statSync(p).size, empreinte: null,
      ajoute_le: `2026-01-0${i + 1}T10:00:00+01:00`, origine: { genre: "ajout" }, vignettes: [], utilisations: [] });
  }
  // Un faux serveur : il lance l'envoi exactement comme le vrai (lancerNuage), puis reste en vie.
  const env = { ...process.env, ...m.env, STUDIO_CLIENT: "temoin-cloud" };
  const script = path.join(m.racine, "faux-serveur.mjs");
  fs.writeFileSync(script, `import { lancerNuage } from ${JSON.stringify(path.join(CODE, "serveur", "stockage.mjs"))};
import { chargerConfig } from ${JSON.stringify(path.join(CODE, "serveur", "config.mjs"))};
const config = chargerConfig({ home: process.env.STUDIO_HOME, env: process.env });
console.log(lancerNuage(config, ["migrer"]) ? "LANCE" : "RIEN");
setInterval(() => {}, 1000);
`);
  faux.pannes.lenteurMs = 400;
  const serveur = spawn(process.execPath, [script], { env, stdio: ["ignore", "pipe", "inherit"], detached: true });
  const sortie = [];
  serveur.stdout.on("data", (d) => sortie.push(String(d)));
  try {
    await attendreQue(() => sortie.join("").includes("LANCE"), { delaiMs: 10000 });
    const pidEnvoi = await attendreQue(() => nuageEnCours(g), { delaiMs: 10000 });
    // Pendant l'envoi : le serveur n'a aucun enfant, la règle du garde le voit au repos.
    assert.equal(auRepos(serveur.pid), "REPOS");
    assert.equal(spawnSync("/usr/bin/pgrep", ["-P", String(serveur.pid)], { encoding: "utf8" }).stdout.trim(), "");
    // La preuve que la règle voit un vrai enfant : un processus lancé directement par le serveur le rend occupé.
    const occupant = spawn("/bin/sleep", ["30"]);
    assert.equal(auRepos(process.pid), "OCCUPE", "un enfant du processus de test le rend occupé");
    occupant.kill("SIGKILL");
    // Le serveur redémarre (mise à jour) : l'envoi continue.
    process.kill(-serveur.pid, "SIGKILL");
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(nuageEnCours(g) === pidEnvoi, "l'envoi survit au redémarrage du serveur");
    // Coupure franche de l'envoi au milieu (Mac qui s'endort, processus tué) : relancé, il reprend.
    await attendreQue(() => (lireEtatNuage(g).migration?.faits || 0) >= 1, { delaiMs: 30000 });
    process.kill(pidEnvoi, "SIGKILL");
    await attendreQue(() => !nuageEnCours(g), { delaiMs: 5000 });
    const avant = lireEtatNuage(g).migration;
    assert.ok(avant.faits < avant.total, JSON.stringify(avant));
    faux.pannes.lenteurMs = 0;
    // Jamais spawnSync : le faux R2 tourne dans ce processus.
    const r = await new Promise((ok) => {
      const p = spawn(process.execPath, [path.join(CODE, "rangement", "nuage.mjs"), "migrer", "--config", m.config.fichier], { env });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.stderr.on("data", (d) => { out += d; });
      p.on("close", (code) => ok({ code, out }));
    });
    assert.equal(r.code, 0, r.out);
    const apres = lireEtatNuage(g).migration;
    assert.equal(apres.faits, apres.total, JSON.stringify(apres));
    assert.equal(apres.total, 6);
    assert.ok(apres.fini_le);
    for (const f of g.fiches()) assert.ok(enLigne(f), f.id);
  } finally {
    faux.pannes.lenteurMs = 0;
    try { process.kill(-serveur.pid, "SIGKILL"); } catch { /* déjà arrêté */ }
    const p = nuageEnCours(g);
    if (p) try { process.kill(p, "SIGKILL"); } catch { /* fini */ }
  }
});

test("aucun tiret long dans les fichiers du serveur touchés", () => {
  const tiret = String.fromCharCode(0x2014);
  for (const f of ["serveur/arrivees-cloud.mjs", "serveur/stockage.mjs", "serveur/galerie.mjs", "serveur/serveur.mjs", "tests-communs/bac-cloud.mjs", "tests-communs/faux-r2.mjs"]) {
    assert.ok(!fs.readFileSync(path.join(CODE, f), "utf8").includes(tiret), f);
  }
});
