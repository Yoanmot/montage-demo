// Le dossier d'arrivée dans iCloud Drive (studio de Yoan, 03/12/2026). Plus d'AirDrop : à la fin d'un tournage, Yoan
// enregistre ses vidéos depuis l'iPhone dans Fichiers, dossier « Studio » d'iCloud Drive (réglage « arrivees » de son
// fichier client, et seulement ce dossier). Ce qu'on vérifie :
//  1. réglage : Yoan a ce dossier dans une config neuve, Romain et le témoin gardent les Téléchargements ;
//  2. un fichier pas encore sur le Mac (sans données, ou « .<nom>.icloud ») est en cours d'arrivée : ni prêt, ni lu, ni
//     déplacé, redemandé à iCloud ; il devient prêt une fois là ;
//  3. pendant un tournage : il entre dans la Galerie (déplacé hors du dossier) ; hors tournage : il attend dans
//     « Arrivés, à placer », et « Mettre dans ma Galerie » l'y fait entrer ;
//  4. les textes de la Galerie et du plan parlent du dossier Studio d'iCloud Drive (config arrivees_icloud).
// Les essais sur le vrai iCloud (fichier évincé puis redemandé) sont dans le rapport arrivees-icloud.md du studio de Yoan.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { monde, attendreQue, ICI } from "./aide.mjs";
import { outil, arriveesPertinentes, nomICloud, estICloud, nomDuSubstitut } from "../../rangement/lib/commun.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";
import { defautsDuClient, chargerConfig } from "../config.mjs";
import { chargerClient } from "../client.mjs";

const SKIP = process.platform !== "darwin" && "macOS seulement";
process.env.GALERIE_ARRIVEES_PAS_MS = "200";
process.env.ARRIVEES_CALME_S = "1";
process.env.GALERIE_VISAGE = path.join(ICI, "faux-visage.mjs");
process.env.RANGEMENT_COUPER = path.join(ICI, "faux-couper-galerie.mjs");
process.env.FAUX_VISAGES = JSON.stringify({});
process.env.FAUX_COUPER_TEXTES = JSON.stringify({});
const { demarrer } = await import("../studio.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); delete process.env.ICLOUD_SANS_DONNEES; });

function requete(port, cookie, methode, chemin, { json } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

function video(chemin, duree = 2) {
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=size=360x640:rate=30:duration=${duree}`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", chemin], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return chemin;
}
// Comme « Enregistrer dans Fichiers » depuis l'iPhone : dates de création et de modification de l'iPhone (la veille),
// pas de quarantaine d'AirDrop ; seule la date de changement dit qu'il vient d'arriver.
function depuisIPhone(source, dossier, nom) {
  const tmp = path.join(path.dirname(dossier), `.${nom}`);
  fs.copyFileSync(source, tmp);
  const veille = new Date(Date.now() - 86400e3);
  fs.utimesSync(tmp, veille, veille);
  fs.renameSync(tmp, path.join(dossier, nom));
  return path.join(dossier, nom);
}

async function studio(client = "yoan", { fenetre = false } = {}) {
  const m0 = monde();
  // Un iCloud Drive dans la maison du test (même forme de chemin que sur le Mac).
  const icloud = path.join(m0.maison, "Library", "Mobile Documents", "com~apple~CloudDocs", "Studio");
  fs.mkdirSync(icloud, { recursive: true });
  const brut = JSON.parse(fs.readFileSync(m0.config.fichier, "utf8"));
  fs.writeFileSync(m0.config.fichier, JSON.stringify({ ...brut, arrivees: icloud, corbeille: path.join(m0.racine, "Corbeille") }, null, 2));
  m0.json("depot/tournages/2026-12-03-1000.json", { version: 1, id: "2026-12-03-1000", cree_le: new Date(Date.now() - 3600e3).toISOString(),
    contenus: [], prises: [] });
  if (fenetre) m0.json("studio/tournages/2026-12-03-1000.json", { version: 1, coches: [], sautees: [], envoi: false, fenetre: { ouverte_le: new Date(Date.now() - 1800e3).toISOString(), fermee_le: null } });
  process.env.FAUX_CLAUDE_JOURNAL = m0.journalClaude;
  // La demande à iCloud : un faux qui note ce qu'on lui demande.
  const demandes = path.join(m0.racine, "demandes-icloud.txt");
  const faux = m0.ecrire("faux-icloud.mjs", `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(demandes)}, process.argv.slice(2).join(" | ") + "\\n"); console.log("DEMANDE");`);
  process.env.ICLOUD_TELECHARGER = faux;
  const s = await demarrer({ env: { ...m0.env, STUDIO_CLIENT: client }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m0.nettoyer(); });
  return { m: m0, s, icloud, demandes, g: new Galerie(path.join(m0.racine, "Galerie")), api: (methode, chemin, o) => requete(port, cookie, methode, chemin, o) };
}

// ---------------------------------------------------------------- le réglage

test("réglage : Yoan attend ses vidéos dans le dossier Studio d'iCloud Drive, Romain et le témoin dans Téléchargements", () => {
  assert.equal(defautsDuClient(chargerClient({ env: { STUDIO_CLIENT: "yoan" } })).arrivees, "~/Library/Mobile Documents/com~apple~CloudDocs/Studio");
  for (const c of ["romain", "temoin", "romain-test"]) assert.equal(defautsDuClient(chargerClient({ env: { STUDIO_CLIENT: c } })).arrivees, undefined, c);
  // Une config neuve (aucun fichier) prend celle du client, dépliée dans sa maison.
  const t = fs.realpathSync(fs.mkdtempSync(path.join("/tmp", "icloud-conf-")));
  try {
    const c = chargerConfig({ home: path.join(t, "studio"), env: { STUDIO_CLIENT: "yoan", HOME: t } });
    assert.equal(JSON.parse(fs.readFileSync(c.fichier, "utf8")).arrivees, "~/Library/Mobile Documents/com~apple~CloudDocs/Studio");
    assert.equal(c.arrivees, path.join(t, "Library/Mobile Documents/com~apple~CloudDocs/Studio"));
    const r = chargerConfig({ home: path.join(t, "romain"), env: { STUDIO_CLIENT: "temoin", HOME: t } });
    assert.equal(r.arrivees, path.join(t, "Downloads"));
  } finally { fs.rmSync(t, { recursive: true, force: true }); }
  assert.equal(nomICloud("/Users/x/Library/Mobile Documents/com~apple~CloudDocs/Studio"), "Studio");
  assert.equal(nomICloud("/Users/x/Library/Mobile Documents/com~apple~CloudDocs/Studio/"), "Studio");
  assert.equal(nomICloud("/Users/x/Downloads"), null);
  assert.equal(estICloud("/Users/x/Downloads"), false);
  assert.equal(nomDuSubstitut(".IMG_1.mov.icloud"), "IMG_1.mov");
  assert.equal(nomDuSubstitut("IMG_1.mov"), null);
});

// ---------------------------------------------------------------- pas encore sur le Mac

test("iCloud : un fichier sans données ou annoncé par « .<nom>.icloud » est en cours d'arrivée, jamais prêt ; une fois là, il l'est, quelle que soit sa date", { skip: SKIP }, () => {
  const t = fs.realpathSync(fs.mkdtempSync(path.join("/tmp", "icloud-")));
  try {
    const d = path.join(t, "Library", "Mobile Documents", "com~apple~CloudDocs", "Studio");
    fs.mkdirSync(d, { recursive: true });
    const src = video(path.join(t, "src.mov"));
    depuisIPhone(src, d, "IMG_1.mov");
    fs.writeFileSync(path.join(d, ".IMG_2.MOV.icloud"), "substitut");
    fs.writeFileSync(path.join(d, ".DS_Store"), "x");
    const avant = Date.now();
    // Le dossier d'iCloud n'a pas de date de départ : un fichier filmé la veille, arrivé maintenant, compte.
    process.env.ICLOUD_SANS_DONNEES = "IMG_1.mov";
    let r = arriveesPertinentes(d, new Date(Date.now() + 3600e3), { maintenant: Date.now() + 5000 });
    assert.deepEqual(r.fichiers, []);
    assert.deepEqual(r.en_cours.map((x) => [x.nom, x.icloud]).sort(), [["IMG_1.mov", "absent"], ["IMG_2.MOV", "absent"]]);
    process.env.ICLOUD_SANS_DONNEES = "";
    r = arriveesPertinentes(d, new Date(Date.now() + 3600e3), { maintenant: Date.now() + 5000 });
    assert.deepEqual(r.fichiers.map((x) => x.nom), ["IMG_1.mov"]);
    // Arrivé maintenant (date de changement), pas la veille (dates de l'iPhone).
    assert.ok(r.fichiers[0].quand >= avant - 2000, "arrivée = date de changement");
    // Les Téléchargements, eux, gardent leur date de départ et leurs dates.
    const tel = path.join(t, "Downloads");
    fs.mkdirSync(tel);
    depuisIPhone(src, tel, "IMG_3.mov");
    assert.deepEqual(arriveesPertinentes(tel, new Date(Date.now() - 60e3), { maintenant: Date.now() + 5000 }).fichiers, [], "filmé la veille, pas une arrivée");
  } finally { delete process.env.ICLOUD_SANS_DONNEES; fs.rmSync(t, { recursive: true, force: true }); }
});

test("iCloud : l'outil refuse de faire entrer un fichier pas encore sur le Mac (LAISSE ICLOUD), le laisse où il est", { skip: SKIP }, async () => {
  const x = await studio("yoan");
  const f = depuisIPhone(video(path.join(x.m.racine, "a.mov")), x.icloud, "IMG_9.mov");
  const r = spawnSync(process.execPath, [path.join(ICI, "..", "..", "rangement", "galerie.mjs"), "entrer", f, "--config", x.s.config.fichier],
    { env: { ...x.m.env, STUDIO_CLIENT: "yoan", STUDIO_CONFIG: x.s.config.fichier, ICLOUD_SANS_DONNEES: "IMG_9.mov" }, encoding: "utf8" });
  assert.match(r.stdout, /^LAISSE ICLOUD IMG_9\.mov$/m, r.stdout + r.stderr);
  assert.ok(fs.existsSync(f));
  assert.equal(x.g.index().fichiers.length, 0);
});

// ---------------------------------------------------------------- dans le studio

test("iCloud, pendant un tournage : pas encore là -> en cours d'arrivée et redemandé ; complet -> dans la Galerie, déplacé hors du dossier", { skip: SKIP }, async () => {
  process.env.ICLOUD_SANS_DONNEES = "IMG_8007.mov";
  const x = await studio("yoan", { fenetre: true });
  const f = depuisIPhone(video(path.join(x.m.racine, "a.mov")), x.icloud, "IMG_8007.mov");
  await attendreQue(async () => (await x.api("GET", "/api/galerie")).json?.reception?.length === 1, 10000);
  const g = (await x.api("GET", "/api/galerie")).json;
  assert.deepEqual(g.reception, [{ type: "video", taille: fs.statSync(f).size, icloud: true }]);
  assert.deepEqual(g.a_placer, []);
  assert.equal(g.total, 0);
  await attendreQue(() => fs.existsSync(x.demandes), 5000);
  assert.equal(fs.readFileSync(x.demandes, "utf8").trim(), `telecharger | ${f}`, "redemandé à iCloud");
  // Toujours pas là au passage suivant : rien ne bouge, pas de deuxième demande dans la minute.
  await new Promise((r) => setTimeout(r, 800));
  assert.ok(fs.existsSync(f));
  assert.equal(fs.readFileSync(x.demandes, "utf8").trim().split("\n").length, 1);
  // iCloud l'a descendu : il entre (rattaché au tournage ouvert), le dossier d'iCloud se vide.
  process.env.ICLOUD_SANS_DONNEES = "";
  await attendreQue(() => x.g.index().fichiers.length === 1, 15000);
  assert.ok(!fs.existsSync(f), "déplacé, pas copié");
  const fiche = x.g.index().fichiers[0];
  assert.equal(fiche.nom_origine, "IMG_8007.mov");
  assert.equal(fiche.origine.genre, "arrivee");
  assert.equal(fiche.origine.tournage, "2026-12-03-1000");
  const apres = (await x.api("GET", "/api/galerie")).json;
  assert.deepEqual(apres.reception, []);
  assert.deepEqual(apres.a_placer, []);
  delete process.env.ICLOUD_SANS_DONNEES;
});

test("iCloud, hors tournage : rien n'entre tout seul, le fichier attend dans « Arrivés, à placer » ; « Mettre dans ma Galerie » le fait entrer", { skip: SKIP }, async () => {
  const x = await studio("yoan");
  const etat = (await x.api("GET", "/api/etat")).json;
  assert.equal(etat.config.arrivees_icloud, "Studio");
  const src = path.join(x.m.racine, "a.mov");
  video(src);
  const f = depuisIPhone(src, x.icloud, "IMG_8007.mov");
  const p = depuisIPhone(video(path.join(x.m.racine, "b.mov"), 3), x.icloud, "IMG_8008.mov");
  await attendreQue(async () => (await x.api("GET", "/api/galerie")).json?.a_placer?.length === 2, 10000);
  let g = (await x.api("GET", "/api/galerie")).json;
  assert.deepEqual(g.a_placer.map((a) => [a.nom, a.type, a.taille]).sort(), [["IMG_8007.mov", "video", fs.statSync(f).size], ["IMG_8008.mov", "video", fs.statSync(p).size]]);
  assert.ok(g.a_placer.every((a) => Date.parse(a.arrive_le) > Date.now() - 600e3), "arrivé maintenant, pas la veille");
  // Rien n'a bougé, même après plusieurs passages.
  await new Promise((r) => setTimeout(r, 800));
  assert.ok(fs.existsSync(f) && fs.existsSync(p));
  assert.equal(x.g.index().fichiers.length, 0);
  // Un nom inconnu ou un chemin : refusé.
  assert.equal((await x.api("POST", "/api/galerie/arrivees", { json: { noms: ["../a.mov"] } })).statut, 404);
  const inconnu = (await x.api("POST", "/api/galerie/arrivees", { json: { noms: ["IMG_0000.mov"] } })).json;
  assert.deepEqual(inconnu, { entres: 0, laisses: [{ nom: "IMG_0000.mov", pourquoi: "FICHIER" }] });
  // Il le met dans sa Galerie : déplacé hors du dossier d'iCloud, analysé, plus à placer.
  const r = (await x.api("POST", "/api/galerie/arrivees", { json: { noms: ["IMG_8007.mov"] } })).json;
  assert.deepEqual(r, { entres: 1, laisses: [] });
  assert.ok(!fs.existsSync(f), "déplacé hors d'iCloud");
  assert.ok(fs.existsSync(p), "l'autre reste");
  assert.equal(x.g.index().fichiers.length, 1);
  assert.equal(x.g.index().fichiers[0].origine.genre, "arrivee");
  await attendreQue(async () => (await x.api("GET", "/api/galerie")).json?.a_placer?.length === 1, 5000);
  g = (await x.api("GET", "/api/galerie")).json;
  assert.deepEqual(g.a_placer.map((a) => a.nom), ["IMG_8008.mov"]);
});

test("Romain et le témoin : rien d'iCloud (Téléchargements, textes d'AirDrop)", { skip: SKIP }, async () => {
  for (const c of ["romain", "temoin"]) {
    const m = monde();
    const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: c }, silencieux: true });
    nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
    const port = s.config.port;
    const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
    r.resume();
    const cookie = String(r.headers["set-cookie"]).split(";")[0];
    const etat = (await requete(port, cookie, "GET", "/api/etat")).json;
    assert.equal(etat.config.arrivees_icloud, null, c);
    assert.equal((await requete(port, cookie, "POST", "/api/galerie/arrivees", { json: { noms: ["IMG_1.mov"] } })).statut, 404, c);
  }
});
