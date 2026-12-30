// La Galerie d'abord (studio de Yoan, 30/11/2026, réglage « galerie_d_abord » du fichier du client). Le rangement
// automatique (deviner à quel contenu va chaque fichier) était lent et imprécis : chez Yoan, tout ce qui arrive entre dans
// la Galerie, et il choisit lui-même les fichiers de chaque vidéo.
//  1. arrivée (AirDrop, Téléchargements, enregistreur caméra + écran) : dans la Galerie tout de suite, rattachée au plan
//     en cours (sinon au jour), sans rien d'avant la mise en route ni téléchargement d'internet ; sortie principale laissée ;
//  2. analyse en fond sans Claude : vignette nette autour du milieu, type (visage + parole = face caméra), titre ;
//  3. Galerie : types du fichier client, tournages, « pas encore utilisés », paire caméra + écran, type corrigeable ;
//  4. onglet Montage : le choix pose les fichiers comme le rangement (face/, ecran/, b-roll/), l'état et le monteur suivent ;
//  5. fin de montage : garder ou supprimer (Corbeille), jamais un fichier d'un autre contenu pas encore posté ;
//  6. chez Romain : rien de tout ça.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { monde, attendreQue, ICI } from "./aide.mjs";
import { outil } from "../../rangement/lib/commun.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";
import { nettete, imagesDuMilieu, typeDeVideo, premierePhrase, typeParLeNom, titreProvisoire } from "../../rangement/lib/analyse.mjs";

const SKIP = process.platform !== "darwin" && "macOS seulement";
// Avant d'importer le serveur : relire le dossier d'arrivée souvent, faux regard et fausse écoute.
process.env.GALERIE_ARRIVEES_PAS_MS = "200";
process.env.ARRIVEES_CALME_S = "1";
process.env.GALERIE_VISAGE = path.join(ICI, "faux-visage.mjs");
process.env.RANGEMENT_COUPER = path.join(ICI, "faux-couper-galerie.mjs");
process.env.FAUX_VISAGES = JSON.stringify({ "IMG_7961.MOV": 0.35, "2026-11-30 15-10-00 cam.mov": 0.3 });
process.env.FAUX_COUPER_TEXTES = JSON.stringify({
  "IMG_7961.MOV": "C'est dommage que ça existe encore en 2026. Je vais te montrer pourquoi.",
  "2026-11-30 15-10-00 cam.mov": "Ton site de coach sans agence en quatre étapes. Première étape.",
});
const { demarrer } = await import("../studio.mjs");
const { messageAction } = await import("../file.mjs");

const A = "c-est-dommage", B = "ton-site", C = "ce-coach";
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json, brut } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? brut || null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": brut ? "application/octet-stream" : "application/json", "Content-Length": data.length } : {}),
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

// Une petite vidéo verticale (mire, 3 s). flou : nette seulement entre 1,4 et 1,7 s (le reste flou).
// duree : une durée différente par fichier (deux fichiers identiques seraient un doublon).
function video(chemin, { flou = false, l = 720, h = 1280, duree = 3, prise = null } = {}) {
  const args = flou
    ? ["-f", "lavfi", "-i", `testsrc2=size=${l}x${h}:rate=30:duration=3`, "-filter_complex",
      "[0]split=3[x][y][z];[x]trim=0:1.4,setpts=PTS-STARTPTS,boxblur=12[a];[y]trim=1.4:1.7,setpts=PTS-STARTPTS[b];[z]trim=1.7:3,setpts=PTS-STARTPTS,boxblur=12[c];[a][b][c]concat=n=3[v]",
      "-map", "[v]"]
    : ["-f", "lavfi", "-i", `testsrc2=size=${l}x${h}:rate=30:duration=${duree}`];
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", ...args, "-c:v", "libx264", "-pix_fmt", "yuv420p",
    ...(prise ? ["-metadata", `creation_time=${new Date(prise).toISOString()}`] : []), chemin], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return chemin;
}
// Comme un AirDrop : le fichier arrive fini, avec la quarantaine de sharingd à l'instant de réception.
function airdrop(source, dossier, nom) {
  const tmp = path.join(path.dirname(dossier), `.${nom}`);
  fs.copyFileSync(source, tmp);
  const hex = Math.floor(Date.now() / 1000).toString(16);
  spawnSync("/usr/bin/xattr", ["-w", "com.apple.quarantine", `0081;${hex};sharingd;`, tmp]);
  fs.renameSync(tmp, path.join(dossier, nom));
  return path.join(dossier, nom);
}

// fenetre : la fenêtre de tournage du plan 1417 déjà ouverte (une prise cochée il y a une heure) ; faux : pas encore.
async function studio(client = "yoan", { avant = null, fenetre = true } = {}) {
  const m0 = monde();
  const arrivees = path.join(m0.racine, "Telechargements");
  fs.mkdirSync(arrivees);
  if (avant) avant(arrivees, m0);
  const brut = JSON.parse(fs.readFileSync(m0.config.fichier, "utf8"));
  fs.writeFileSync(m0.config.fichier, JSON.stringify({ ...brut, arrivees, corbeille: path.join(m0.racine, "Corbeille") }, null, 2));
  const m = { ...m0, arrivees, corbeille: path.join(m0.racine, "Corbeille") };
  for (const [s, t] of [[A, "C'est dommage que ça existe"], [B, "Ton site de coach sans agence"], [C, "Ce coach bloqué en 2010"]]) {
    const texte = `# ${t}\n\n## Texte complet\nC'est dommage que ça existe encore.\n\n## Plans à tourner\n- Vidéo, 4 s : ton écran\n\n## Légende\nLégende\n`;
    m0.ecrire(`depot/contenus/${s}/script.md`, texte);
    // C : brief validé, pas encore de fichier (l'onglet Montage doit déjà être là chez Yoan pour choisir).
    m0.contenu(s, { titre: t, ...(s === C ? { valide: m0.valider(s, texte) } : {}) });
  }
  // Le plan de tournage en cours, créé avant les arrivées.
  m0.json("depot/tournages/2026-11-30-1417.json", { version: 1, id: "2026-11-30-1417", cree_le: new Date(Date.now() - 3600e3).toISOString(),
    contenus: [A, B], prises: [{ n: 1, type: "face", contenus: [{ slug: A, usages: [] }] }, { n: 2, type: "b-roll", contenus: [{ slug: A, usages: [{ phrase: "pourquoi", mouvement: 1 }] }], mouvements: ["ton écran"] },
      { n: 3, type: "face", genre: "ecran_partage", contenus: [{ slug: B, usages: [] }] },
      { n: 4, type: "b-roll", contenus: [{ slug: A, usages: [{ phrase: "encore", mouvement: 1 }] }], mouvements: ["ton micro"] }] });
  if (fenetre) m0.json("studio/tournages/2026-11-30-1417.json", { version: 1, coches: [1], sautees: [], envoi: false, fenetre: { ouverte_le: new Date(Date.now() - 3600e3).toISOString(), fermee_le: null } });
  // Les sessions de description (file des actions) notent leur message dans le journal de ce monde.
  process.env.FAUX_CLAUDE_JOURNAL = m0.journalClaude;
  // Avec la Galerie en ligne, Yoan ne lit plus son dossier d'arrivée : ces essais gardent le chemin d'avant (sans « stockage »).
  process.env.STUDIO_STOCKAGE = "aucun";
  const s = await demarrer({ env: { ...m0.env, STUDIO_CLIENT: client, STUDIO_STOCKAGE: "aucun" }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m0.nettoyer(); });
  const g = new Galerie(path.join(m0.racine, "Galerie"));
  return { m, s, g, api: (methode, chemin, o) => requete(port, cookie, methode, chemin, o) };
}

// ---------------------------------------------------------------- l'analyse, sans serveur

test("analyse : la netteté, le type (visage ET parole), la première phrase, le titre provisoire", () => {
  const l = 40, h = 40;
  const net = Buffer.alloc(l * h), flou = Buffer.alloc(l * h, 128);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) net[y * l + x] = (x + y) % 2 ? 255 : 0;
  assert.ok(nettete(net, l, h) > 1000 * Math.max(1, nettete(flou, l, h)));
  assert.equal(typeDeVideo({ nom: "IMG_1.MOV", visage: { vu: true }, mots: 12 }).type, "face");
  assert.deepEqual(typeDeVideo({ nom: "IMG_1.MOV", visage: { vu: true }, mots: 2 }), { type: "b-roll", raison: "visage_sans_parole", sur: true });
  assert.deepEqual(typeDeVideo({ nom: "IMG_1.MOV", visage: { vu: false }, mots: 40 }), { type: "b-roll", raison: "parole_sans_visage", sur: true });
  assert.equal(typeDeVideo({ nom: "2026-11-30 15-10-00 screen.mov", visage: null, mots: 0 }).type, "ecran");
  assert.equal(typeParLeNom("2026-11-30 15-10-00 cam.mov", "video").type, "face");
  assert.equal(typeParLeNom("Enregistrement de l’écran 2026-11-30 à 15.10.00.mov", "video").type, "ecran");
  assert.equal(typeParLeNom("IMG_7954.MOV", "video").sur, false);
  assert.equal(premierePhrase("c'est dommage que ça existe encore en 2026. Je vais te montrer"), "C'est dommage que ça existe encore en 2026");
  assert.equal(premierePhrase("ok. Ton site de coach sans agence en quatre étapes"), "Ok. Ton site de coach sans agence en quatre étapes");
  assert.ok(premierePhrase("mot ".repeat(60)).length <= 91);
  assert.match(titreProvisoire("b-roll", "2026-11-30T15:02:00+01:00"), /^Vidéo du 30 nov\. à 15:02$/);
  assert.match(titreProvisoire("ecran", "2026-11-30T15:02:00+01:00"), /^Écran du 30 nov\. à 15:02$/);
});

test("analyse : la vignette est l'image la plus nette autour du milieu, jamais la première", { skip: SKIP }, async () => {
  const d = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-nette-"));
  try {
    const v = video(path.join(d, "flou.mp4"), { flou: true, l: 360, h: 640 });
    const images = await imagesDuMilieu(v, 3, path.join(d, "images"));
    assert.equal(images.length, 7);
    assert.ok(images.every((x) => x.t >= 1.0 && x.t <= 2.0), "autour du milieu");
    assert.ok(images[0].t >= 1.4 && images[0].t <= 1.7, `la plus nette est dans la partie nette : ${images[0].t}`);
    assert.ok(images[0].score > 2 * images.at(-1).score);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- l'arrivée

test("Yoan : une vidéo AirDrop entre dans la Galerie en quelques secondes, rattachée au plan en cours ; rien d'avant, rien d'internet", { skip: SKIP }, async () => {
  const src = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-src-"));
  nettoyages.push(() => fs.rmSync(src, { recursive: true, force: true }));
  const face = video(path.join(src, "face.mov"));
  const broll = video(path.join(src, "broll.mov"), { flou: true });
  const { m, g, api } = await studio("yoan", {
    // Déjà là avant la mise en route : jamais pris.
    avant: (arr) => { fs.copyFileSync(face, path.join(arr, "IMG_0001.MOV")); fs.utimesSync(path.join(arr, "IMG_0001.MOV"), new Date(Date.now() - 86400e3), new Date(Date.now() - 86400e3)); },
  });
  await new Promise((r) => setTimeout(r, 400));
  // Un fichier téléchargé d'internet : jamais pris.
  const web = path.join(m.arrivees, "pub.mp4");
  fs.copyFileSync(face, web);
  spawnSync("/usr/bin/xattr", ["-w", "com.apple.metadata:kMDItemWhereFroms", "x", web]);
  const debut = Date.now();
  airdrop(face, m.arrivees, "IMG_7961.MOV");
  airdrop(broll, m.arrivees, "IMG_7954.MOV");
  await attendreQue(() => g.fiches().length === 2, { delaiMs: 15000 });
  const ms = Date.now() - debut;
  assert.ok(ms < 5000, `dans la Galerie en ${ms} ms`);
  assert.ok(!fs.existsSync(path.join(m.arrivees, "IMG_7961.MOV")) && !fs.existsSync(path.join(m.arrivees, "IMG_7954.MOV")), "déplacés, pas copiés");
  assert.ok(fs.existsSync(path.join(m.arrivees, "IMG_0001.MOV")) && fs.existsSync(web), "le reste ne bouge pas");
  const parNom = (n) => g.fiches().find((f) => f.nom_origine === n);
  assert.equal(parNom("IMG_7961.MOV").origine.tournage, "2026-11-30-1417");
  // L'analyse : visage et parole -> face caméra, titré par sa première phrase ; sans visage -> b-roll.
  await attendreQue(() => ["IMG_7961.MOV", "IMG_7954.MOV"].every((n) => parNom(n)?.analyse?.etat === "faite" && parNom(n)?.empreinte), { delaiMs: 30000 });
  const f1 = parNom("IMG_7961.MOV"), f2 = parNom("IMG_7954.MOV");
  assert.deepEqual([f1.type, f1.type_raison, f1.titre_auto], ["face", "visage_et_parole", "C'est dommage que ça existe encore en 2026"]);
  assert.deepEqual([f2.type, f2.type_raison], ["b-roll", "ni_visage_ni_parole"]);
  assert.ok(f2.vignette_t >= 1.4 && f2.vignette_t <= 1.7, `vignette nette : ${f2.vignette_t}`);
  for (const f of [f1, f2]) assert.ok(fs.existsSync(path.join(g.racine, f.vignettes[0])));
  // Seul le b-roll part en description ; la face caméra n'en a pas besoin.
  await attendreQue(() => parNom("IMG_7954.MOV")?.description, { delaiMs: 20000 });
  assert.equal(m.lancements().filter((x) => x.evenement === "message" && x.images).length, 1);
  assert.equal(parNom("IMG_7961.MOV").description, null);
  // La vue de la Galerie : types du fichier client, tournage, titres.
  const v = (await api("GET", "/api/galerie")).json;
  assert.equal(v.galerie_d_abord, true);
  assert.deepEqual(v.types, { face: 1, ecran: 0, "b-roll": 1, photo: 0, son: 0 });
  assert.deepEqual(v.tournages.map((t) => [t.cle, t.n]), [["plan:2026-11-30-1417", 2]]);
  assert.equal(v.fichiers.find((x) => x.id === f1.id).titre, "C'est dommage que ça existe encore en 2026");
  assert.equal(v.pas_utilises, 2);
});

test("Yoan : caméra et écran de l'enregistreur forment une paire ; la sortie principale reste où elle est", { skip: SKIP }, async () => {
  const src = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-src-"));
  nettoyages.push(() => fs.rmSync(src, { recursive: true, force: true }));
  const cam = video(path.join(src, "cam.mov"), { l: 1280, h: 720 });
  const ecran = video(path.join(src, "ecran.mov"), { l: 1280, h: 720, duree: 3.4 });
  const ensemble = video(path.join(src, "ensemble.mov"), { l: 640, h: 360, duree: 3.2 });
  const { m, g, api } = await studio("yoan");
  await new Promise((r) => setTimeout(r, 300));
  for (const [n, f] of [["2026-11-30 15-10-00 cam.mov", cam], ["2026-11-30 15-10-00 screen.mov", ecran], ["2026-11-30 15-10-00.mov", ensemble]]) {
    const tmp = path.join(m.racine, `.${n}`);
    fs.copyFileSync(f, tmp);
    fs.renameSync(tmp, path.join(m.arrivees, n));
  }
  await attendreQue(() => g.fiches().length === 2 && g.fiches().every((f) => f.analyse?.etat === "faite"), { delaiMs: 20000 });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(g.fiches().length, 2, "la sortie principale n'entre pas");
  assert.ok(fs.existsSync(path.join(m.arrivees, "2026-11-30 15-10-00.mov")));
  const camF = g.fiches().find((f) => /cam/.test(f.nom_origine)), ecranF = g.fiches().find((f) => /screen/.test(f.nom_origine));
  assert.deepEqual([camF.type, ecranF.type], ["face", "ecran"]);
  assert.equal(camF.origine.paire, ecranF.origine.paire);
  assert.equal(camF.origine.tournage, "2026-11-30-1417");
  const v = (await api("GET", "/api/galerie")).json;
  const vc = v.fichiers.find((x) => x.id === camF.id), ve = v.fichiers.find((x) => x.id === ecranF.id);
  assert.equal(vc.paire.id, ecranF.id);
  // 06/12/2026 : l'écran se décrit aussi chez Yoan (« galerie_decrire ») ; tant qu'il ne l'est pas, il porte le titre de sa
  // caméra, puis ce qu'on y voit. La face caméra, elle, ne se décrit pas (son titre vient de ce qu'il dit).
  assert.ok([`Écran de « ${camF.titre_auto} »`, g.fiche(ecranF.id).description?.titre].includes(ve.titre), ve.titre);
  await attendreQue(() => g.fiche(ecranF.id)?.description, { delaiMs: 20000 });
  const ve2 = (await api("GET", "/api/galerie")).json.fichiers.find((x) => x.id === ecranF.id);
  assert.deepEqual([ve2.titre, ve2.description], [g.fiche(ecranF.id).description.titre, "faite"]);
  assert.equal(g.fiche(camF.id).description, null);
  assert.equal(v.tournages[0].cle, "plan:2026-11-30-1417");
});

// ---------------------------------------------------------------- le choix, l'état, le monteur, la fin de montage

async function galerieRemplie(api, g, m) {
  const src = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-src-"));
  nettoyages.push(() => fs.rmSync(src, { recursive: true, force: true }));
  const cam = video(path.join(src, "cam.mov"), { l: 1280, h: 720 });
  const ecran = video(path.join(src, "ecran.mov"), { l: 1280, h: 720, duree: 3.4 });
  airdrop(video(path.join(src, "v1.mov")), m.arrivees, "IMG_7961.MOV");
  airdrop(video(path.join(src, "v2.mov"), { duree: 2.6 }), m.arrivees, "IMG_7954.MOV");
  // L'enregistreur : caméra et écran.
  for (const [n, f] of [["2026-11-30 15-10-00 cam.mov", cam], ["2026-11-30 15-10-00 screen.mov", ecran]]) {
    const tmp = path.join(m.racine, `.${n}`); fs.copyFileSync(f, tmp); fs.renameSync(tmp, path.join(m.arrivees, n));
  }
  await attendreQue(() => g.fiches().length === 4 && g.fiches().every((f) => f.analyse?.etat === "faite"), { delaiMs: 30000 });
  const par = (n) => g.fiches().find((f) => f.nom_origine === n).id;
  return { face: par("IMG_7961.MOV"), broll: par("IMG_7954.MOV"), cam: par("2026-11-30 15-10-00 cam.mov"), ecran: par("2026-11-30 15-10-00 screen.mov") };
}

test("Yoan : « Choisir dans la Galerie » pose face caméra, écran et b-roll comme le rangement ; l'état, le plan et le monteur suivent", { skip: SKIP }, async () => {
  const { m, s, g, api } = await studio("yoan");
  // Brief validé, rien de choisi : l'onglet Montage est là, pour choisir dans la Galerie.
  const carteC = (await api("GET", "/api/etat")).json.cartes.find((c) => c.slug === C);
  assert.deepEqual([carteC.stade, carteC.fichiers.includes("montage")], ["valide", true]);
  const id = await galerieRemplie(api, g, m);
  // Ouvert sur le dernier tournage, rien de coché d'avance (le serveur ne propose rien).
  const v = (await api("GET", `/api/galerie?pour=${A}`)).json;
  assert.ok(v.fichiers.every((x) => x.dans_ce_contenu === false));
  assert.equal(v.tournages[0].cle, "plan:2026-11-30-1417");
  let r = await api("POST", `/api/cartes/${A}/galerie/choisir`, { json: { ids: [id.face, id.broll] } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  r = await api("POST", `/api/cartes/${B}/galerie/choisir`, { json: { ids: [id.cam, id.ecran] } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  const lien = (slug, sous, x) => path.join(m.media, slug, sous, `${x}.mov`);
  for (const [slug, sous, x] of [[A, "face", id.face], [A, "b-roll", id.broll], [B, "face", id.cam], [B, "ecran", id.ecran]]) {
    assert.equal(fs.statSync(lien(slug, sous, x)).ino, fs.statSync(g.chemin(g.fiche(x))).ino, `${slug}/${sous} : lien physique`);
  }
  // L'état du contenu : rushs reçus, comme après un rangement.
  const dA = (await api("GET", `/api/cartes/${A}`)).json;
  assert.equal(dA.stade, "rushs_recus");
  assert.deepEqual(dA.montage.rushs.map((x) => [x.type, x.galerie === true, x.range_par_toi === true]), [["face", true, true], ["b-roll", true, true]]);
  assert.equal(dA.montage.rushs[0].detail, "« C'est dommage que ça existe encore en 2026 »");
  // Le plan attendait deux b-rolls, il en a choisi un : sa face caméra choisie, « Pas encore arrivé » ne redemande rien
  // (avant : une prise nommée au hasard restait affichée).
  assert.deepEqual(dA.montage.manquants, []);
  const dB = (await api("GET", `/api/cartes/${B}`)).json;
  assert.equal(dB.stade, "rushs_recus");
  assert.deepEqual(dB.montage.rushs.map((x) => x.type).sort(), ["ecran", "face"]);
  // Le monteur reçoit les bons chemins.
  const msgA = messageAction({ type: "montage", slug: A }, s.config);
  assert.ok(msgA.includes(lien(A, "face", id.face)), msgA);
  assert.ok(msgA.includes(`- ${lien(A, "b-roll", id.broll)}`), msgA);
  const msgB = messageAction({ type: "montage", slug: B }, s.config);
  assert.ok(msgB.includes(`Son enregistrement d'écran : ${lien(B, "ecran", id.ecran)}`), msgB);
  // Déjà dans cette vidéo : dit, et le reste dit où il est.
  const v2 = (await api("GET", `/api/galerie?pour=${A}`)).json;
  assert.equal(v2.fichiers.find((x) => x.id === id.face).dans_ce_contenu, true);
  assert.deepEqual(v2.fichiers.find((x) => x.id === id.cam).aussi_dans.map((x) => x.slug), [B]);
  // « Pas encore utilisés » : il n'en reste aucun.
  assert.equal(v2.pas_utilises, 0);
  // Fin du tournage : sans vérification ni rangement.
  const t = (await api("POST", "/api/tournages/2026-11-30-1417/valider", {})).json;
  assert.ok(t.suivi.valide_le);
  assert.equal(t.galerie.total, 4);
  assert.equal(m.lancements().filter((x) => x.evenement === "message" && /rang/i.test(JSON.stringify(x))).length, 0);
  // « C'est un plan en plus » sur la face caméra : le type change dans la Galerie, le lien passe dans b-roll/.
  r = await api("POST", `/api/cartes/${A}/rushs/type`, { json: { id: `face/${id.face}.mov`, type: "b-roll" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(!fs.existsSync(lien(A, "face", id.face)) && fs.existsSync(lien(A, "b-roll", id.face)));
  assert.deepEqual([g.fiche(id.face).type, g.fiche(id.face).type_par], ["b-roll", "toi"]);
  // Puis le type remis depuis la fiche : le lien revient.
  r = await api("POST", `/api/galerie/${id.face}/type`, { json: { type: "face" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(fs.existsSync(lien(A, "face", id.face)));
  // « Pas la bonne » : seul le lien part, le fichier reste dans la Galerie.
  r = await api("POST", `/api/cartes/${A}/rushs/retirer`, { json: { id: `face/${id.face}.mov` } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(!fs.existsSync(lien(A, "face", id.face)) && fs.existsSync(g.chemin(g.fiche(id.face))));
  assert.ok(!fs.existsSync(path.join(m.media, "_a-ranger")), "rien dans « À ranger »");
});

test("Yoan : fin de montage, face caméra et écran à la Corbeille, b-roll gardé ; un fichier d'un autre contenu pas posté reste", { skip: SKIP }, async () => {
  const { m, g, api } = await studio("yoan");
  const id = await galerieRemplie(api, g, m);
  await api("POST", `/api/cartes/${A}/galerie/choisir`, { json: { ids: [id.face, id.broll, id.ecran] } });
  // L'écran sert aussi au contenu C, pas encore posté.
  await api("POST", `/api/cartes/${C}/galerie/choisir`, { json: { ids: [id.ecran] } });
  let d = (await api("GET", `/api/cartes/${A}`)).json;
  assert.equal(d.fin_montage.ouvert, false, "pas avant la vidéo fabriquée");
  assert.equal((await api("POST", `/api/cartes/${A}/fin-montage`, { json: { choix: {} } })).statut, 409);
  // La vidéo fabriquée par le monteur.
  fs.writeFileSync(path.join(m.media, A, "face", `${id.face}-monte.mp4`), "vidéo");
  d = (await api("GET", `/api/cartes/${A}`)).json;
  assert.equal(d.fin_montage.ouvert, true);
  const p = Object.fromEntries(d.fin_montage.fichiers.map((x) => [x.id, [x.propose, x.supprimable, x.utilise_par?.slug || null]]));
  assert.deepEqual(p, { [id.face]: ["supprimer", true, null], [id.ecran]: ["garder", false, C], [id.broll]: ["garder", true, null] });
  // Même si on demande de supprimer l'écran, il reste.
  const r = await api("POST", `/api/cartes/${A}/fin-montage`, { json: { choix: { [id.face]: "supprimer", [id.ecran]: "supprimer", [id.broll]: "garder" } } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.fait.corbeille, r.json.fait.garde], [1, 2]);
  assert.ok(fs.existsSync(path.join(m.corbeille, "IMG_7961.MOV")), "dans la Corbeille, sous son nom");
  assert.equal(g.fiche(id.face), null);
  assert.ok(!fs.existsSync(path.join(m.media, A, "face", `${id.face}.mov`)));
  assert.ok(fs.existsSync(path.join(m.media, A, "face", `${id.face}-monte.mp4`)), "la vidéo montée reste");
  assert.ok(g.fiche(id.ecran) && g.fiche(id.broll));
  assert.ok(fs.existsSync(path.join(m.media, C, "ecran", `${id.ecran}.mov`)));
  const j = JSON.parse(fs.readFileSync(path.join(g.racine, "corbeille.json"), "utf8"));
  assert.deepEqual(j.fichiers.map((x) => [x.id, x.pour]), [[id.face, A]]);
  // Supprimer depuis la Galerie (Galerie d'abord) : dans la Corbeille aussi, jamais effacé.
  const sup = await api("POST", `/api/galerie/${id.cam}/supprimer`, {});
  assert.equal(sup.statut, 200, JSON.stringify(sup.json));
  assert.ok(fs.existsSync(path.join(m.corbeille, "2026-11-30 15-10-00 cam.mov")), "la caméra dans la Corbeille, sous son nom");
  assert.equal(g.fiche(id.cam), null);
  // Le bilan reste : la liste ne revient pas.
  d = (await api("GET", `/api/cartes/${A}`)).json;
  assert.equal(d.fin_montage.fait.corbeille, 1);
});

// ---------------------------------------------------------------- Romain : rien ne change

test("Romain : rien n'entre tout seul dans la Galerie, pas de choix multiple ni de fin de montage", { skip: SKIP }, async () => {
  const src = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-src-"));
  nettoyages.push(() => fs.rmSync(src, { recursive: true, force: true }));
  const v = video(path.join(src, "v.mov"));
  const { m, g, api } = await studio("temoin");
  airdrop(v, m.arrivees, "IMG_7961.MOV");
  await new Promise((r) => setTimeout(r, 2500));
  assert.ok(fs.existsSync(path.join(m.arrivees, "IMG_7961.MOV")));
  assert.equal(g.fiches().length, 0);
  assert.ok(!fs.existsSync(path.join(m.home, "galerie-arrivees.json")));
  const e = (await api("GET", "/api/etat")).json;
  assert.equal(e.config.galerie_d_abord, false);
  assert.deepEqual(e.config.galerie_types.map((t) => t.id), ["b-roll", "photo"]);
  assert.equal((await api("POST", `/api/cartes/${A}/galerie/choisir`, { json: { ids: ["20261130-150212-abcd"] } })).statut, 404);
  assert.equal((await api("GET", `/api/cartes/${A}`)).json.fin_montage, undefined);
  assert.equal((await api("GET", "/api/etat")).json.cartes.find((c) => c.slug === C).fichiers.includes("montage"), false, "Romain : pas d'onglet Montage sans vidéo");
  assert.equal((await api("GET", "/api/galerie")).json.galerie_d_abord, undefined);
});

// ---------------------------------------------------------------- la fenêtre de tournage

test("Yoan : rien n'entre hors tournage ; la première prise cochée ouvre la fenêtre, « Valider la fin » la ferme ; un AirDrop tardif filmé pendant entre", { skip: SKIP }, async () => {
  const src = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "galerie-src-"));
  nettoyages.push(() => fs.rmSync(src, { recursive: true, force: true }));
  const { m, g, api } = await studio("yoan", { fenetre: false });
  // Hors tournage : une vidéo et une photo perso, ignorées sans bruit (restent, rien « à ranger »).
  airdrop(video(path.join(src, "perso.mov"), { duree: 2.2 }), m.arrivees, "IMG_0100.MOV");
  const photo = path.join(src, "voiture.jpg");
  assert.equal(spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", photo]).status, 0);
  airdrop(photo, m.arrivees, "IMG_0101.JPG");
  await attendreQue(() => { try { return Object.keys(JSON.parse(fs.readFileSync(path.join(m.home, "galerie-arrivees.json"), "utf8")).vus).length === 2; } catch { return false; } }, { delaiMs: 8000 });
  assert.equal(g.fiches().length, 0);
  assert.ok(fs.existsSync(path.join(m.arrivees, "IMG_0100.MOV")) && fs.existsSync(path.join(m.arrivees, "IMG_0101.JPG")));
  assert.deepEqual((await api("GET", "/api/etat")).json.a_ranger, []);
  let t = (await api("GET", "/api/tournages/2026-11-30-1417")).json;
  assert.equal(t.suivi.fenetre, null);
  // Première prise cochée : la fenêtre s'ouvre ; ce qui arrive entre, rattaché à ce plan, et la page du plan le montre.
  t = (await api("POST", "/api/tournages/2026-11-30-1417/cocher", { json: { cle: 1, coche: true } })).json;
  assert.ok(t.suivi.fenetre.ouverte_le);
  const ouverte = Date.parse(t.suivi.fenetre.ouverte_le);
  airdrop(video(path.join(src, "face.mov"), { duree: 2.6 }), m.arrivees, "IMG_7961.MOV");
  await attendreQue(() => g.fiches().length === 1, { delaiMs: 8000 });
  assert.equal(g.fiches()[0].origine.tournage, "2026-11-30-1417");
  t = (await api("GET", "/api/tournages/2026-11-30-1417")).json;
  assert.deepEqual(t.galerie.fichiers.map((x) => x.id), [g.fiches()[0].id]);
  assert.ok(t.galerie.fichiers[0].arrive_le);
  // « Valider la fin du tournage » : la fenêtre se ferme.
  t = (await api("POST", "/api/tournages/2026-11-30-1417/valider", {})).json;
  assert.ok(t.suivi.fenetre.fermee_le);
  // (l'heure de réception d'un AirDrop est à la seconde : on laisse passer la seconde de la fermeture)
  await new Promise((r) => setTimeout(r, 2100));
  // Après : une vidéo filmée maintenant n'entre pas ; une filmée pendant la fenêtre (envoi en retard) entre.
  airdrop(video(path.join(src, "apres.mov"), { duree: 2.3, prise: Date.now() + 5000 }), m.arrivees, "IMG_0200.MOV");
  airdrop(video(path.join(src, "tard.mov"), { duree: 2.4, prise: ouverte }), m.arrivees, "IMG_7992.MOV");
  await attendreQue(() => g.fiches().length === 2, { delaiMs: 8000 });
  await new Promise((r) => setTimeout(r, 800));
  assert.deepEqual(g.fiches().map((f) => f.nom_origine).sort(), ["IMG_7961.MOV", "IMG_7992.MOV"]);
  assert.ok(fs.existsSync(path.join(m.arrivees, "IMG_0200.MOV")));
  assert.equal(g.fiches().find((f) => f.nom_origine === "IMG_7992.MOV").origine.tournage, "2026-11-30-1417");
  // « Ajouter » à la main marche toujours, et depuis la page du plan le fichier est rattaché à ce tournage.
  const corps = fs.readFileSync(video(path.join(src, "main.mov"), { duree: 2.7 }));
  const route = `/api/galerie/envoyer?${new URLSearchParams({ nom: "IMG_7999.MOV", tournage: "2026-11-30-1417" })}`;
  assert.equal((await api("POST", `${route}&verifier=1&taille=${corps.length}`)).statut, 200);
  const ajout = await api("POST", route, { brut: corps });
  assert.equal(ajout.statut, 200, JSON.stringify(ajout.json));
  assert.equal(g.fiche(ajout.json.id).origine.tournage, "2026-11-30-1417");
  // Retirer un fichier arrivé par erreur depuis la page du plan : Corbeille.
  assert.equal((await api("POST", `/api/galerie/${ajout.json.id}/supprimer`, {})).statut, 200);
  assert.ok(fs.existsSync(path.join(m.corbeille, "IMG_7999.MOV")));
});
