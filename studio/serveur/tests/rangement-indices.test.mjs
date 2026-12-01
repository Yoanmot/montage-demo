// Rangement du 30/11/2026 (studio de Yoan), côté serveur :
//  - dix photos d'une voiture reçues par AirDrop le 29/11 étaient montrées dans « À ranger » comme les photos en retard
//    d'un plan fini de ranger le 19/11. Réglage « rangement.retard_h » (Yoan : 24 h) : passé ce délai après la fin du
//    rangement d'un plan, une arrivée n'est plus à lui. Romain (sans le réglage) : 14 jours, comme avant ;
//  - « C'est le même plan que la prise N » : une prise sautée parce qu'un autre plan du tournage la remplace, écrit dans
//    le suivi du plan (memes), vérifié, effacé quand la prise revient.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { demarrer } from "../studio.mjs";
import { monde } from "./aide.mjs";
import { lireSuivi, ecrireSuivi } from "../tournage.mjs";
import { isoZurich } from "../outils.mjs";
import { outil } from "../../rangement/lib/commun.mjs";

const MAC = process.platform === "darwin";
const SLUG = "je-classe-ce-que-les-coachs-confient", AUTRE = "ca-fait-des-mois";
const ID = "2026-11-19-1540";
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let json = null; try { json = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

// Un plan créé il y a 11 jours (une face caméra, deux plans filmés en plus), validé et fini de ranger il y a finiIlYA_h.
function preparer({ finiIlYA_h }) {
  const m = monde();
  const arrivees = path.join(m.racine, "Telechargements");
  fs.mkdirSync(arrivees, { recursive: true });
  const brut = JSON.parse(fs.readFileSync(m.config.fichier, "utf8"));
  brut.arrivees = arrivees;
  // Le rangement tel qu'il était avant la Galerie d'abord (30/11/2026) : réglage coupé pour ce studio, le code reste.
  brut.galerie_d_abord = false;
  fs.writeFileSync(m.config.fichier, JSON.stringify(brut, null, 2));
  m.contenu(SLUG, { titre: "Ta tier list" });
  m.contenu(AUTRE, { titre: "Ça fait des mois" });
  const cree = new Date(Date.now() - 11 * 86400e3);
  const broll = (n, slug, texte) => ({ n, type: "b-roll", contenus: [{ slug, usages: [] }], lieu: "ton bureau", materiel: [], ce_qu_on_voit: texte,
    mouvements: [texte], duree_s: 8, deja_en_bibliotheque: null });
  m.json(`depot/tournages/${ID}.json`, { version: 1, id: ID, cree_le: isoZurich(cree), contenus: [SLUG, AUTRE], duree_estimee_min: 10,
    prises: [{ n: 1, type: "face", contenus: [{ slug: SLUG, usages: [] }], lieu: "", materiel: [], ce_qu_on_voit: "toi", mouvements: [], duree_s: 30, deja_en_bibliotheque: null },
      broll(2, AUTRE, "tu parles à ton ordinateur, le texte s'écrit"), broll(3, SLUG, "tu dictes un message, le texte s'écrit"),
      { n: 4, type: "photo", contenus: [{ slug: SLUG, usages: [] }], lieu: "", materiel: [], ce_qu_on_voit: "une photo", mouvements: [], duree_s: 0, deja_en_bibliotheque: null }] });
  m.ecrire(`depot/tournages/${ID}.md`, "# Ton tournage\n");
  const face = path.join(m.media, SLUG, "face", "IMG_7878.MOV");
  fs.mkdirSync(path.dirname(face), { recursive: true });
  fs.writeFileSync(face, "face");
  if (finiIlYA_h != null) {
    const fini = isoZurich(new Date(Date.now() - finiIlYA_h * 3600e3));
    ecrireSuivi(m.config, ID, { coches: [1], sautees: [2, 3, 4], envoi: true, valide_le: fini,
      verification: { le: fini, complet: true, message: "Tout est arrivé." },
      rangement: { fini_le: fini, places: 1, a_ranger: 0, en_attente: 0, reste: { videos: 0, photos: 0 } } });
  }
  return { m, arrivees };
}

async function studio(prep, client) {
  const { m } = prep;
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client, ARRIVEES_CALME_S: "0" }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return { ...prep, api: (methode, chemin, corps) => requete(port, cookie, methode, chemin, corps) };
}

// Une photo reçue par AirDrop à l'instant (quarantaine sharingd), prise il y a quelques minutes.
function photoAirDrop(dest) {
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=64x64", "-frames:v", "1", dest], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  spawnSync("/usr/bin/xattr", ["-w", "com.apple.quarantine", `0081;${Math.floor(Date.now() / 1000).toString(16)};sharingd;`, dest]);
  return dest;
}
const enAttente = (e) => e.a_ranger.filter((x) => x.attente).map((x) => x.nom).sort();

test("Yoan : des photos reçues dix jours après la fin d'un plan ne sont plus montrées comme ses rushs", { skip: !MAC && "macOS seulement" }, async () => {
  const { arrivees, api } = await studio(preparer({ finiIlYA_h: 240 }), "yoan");
  photoAirDrop(path.join(arrivees, "IMG_7934.JPG"));
  assert.deepEqual(enAttente((await api("GET", "/api/etat")).json), []);
  // Le fichier n'est pas touché.
  assert.ok(fs.existsSync(path.join(arrivees, "IMG_7934.JPG")));
});

test("Yoan : une photo reçue quelques heures après la fin du plan reste à lui (envoi en deux fois)", { skip: !MAC && "macOS seulement" }, async () => {
  const { arrivees, api } = await studio(preparer({ finiIlYA_h: 3 }), "yoan");
  photoAirDrop(path.join(arrivees, "IMG_7935.JPG"));
  assert.deepEqual(enAttente((await api("GET", "/api/etat")).json), ["IMG_7935.JPG"]);
});

test("Romain (sans le réglage) : comme avant, montrée pendant 14 jours", { skip: !MAC && "macOS seulement" }, async () => {
  const { arrivees, api } = await studio(preparer({ finiIlYA_h: 240 }), "temoin");
  photoAirDrop(path.join(arrivees, "IMG_7934.JPG"));
  assert.deepEqual(enAttente((await api("GET", "/api/etat")).json), ["IMG_7934.JPG"]);
});

test("« C'est le même plan que la prise N » : écrit, vérifié, effacé quand la prise revient", async () => {
  const { m, api } = await studio(preparer({ finiIlYA_h: null }), "yoan");
  const sauter = (corps) => api("POST", `/api/tournages/${ID}/sauter`, corps);
  // La prise 2 (« Ça fait des mois ») : il garde le plan de la prise 3.
  const r = await sauter({ n: 2, sautee: true, meme: 3 });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.suivi.memes, { 2: 3 });
  assert.deepEqual(lireSuivi(m.config, ID).memes, { 2: 3 });
  // Refusé : lui-même, une face caméra, une photo, une prise qui n'existe pas, sans sauter.
  for (const corps of [{ n: 2, sautee: true, meme: 2 }, { n: 2, sautee: true, meme: 1 }, { n: 4, sautee: true, meme: 3 }, { n: 2, sautee: true, meme: 9 }, { n: 2, sautee: false, meme: 3 }]) {
    assert.equal((await sauter(corps)).statut, 400, JSON.stringify(corps));
  }
  assert.deepEqual(lireSuivi(m.config, ID).memes, { 2: 3 });
  // « Non, je ne la fais pas » : la marque part, la prise reste sautée.
  const non = await sauter({ n: 2, sautee: true });
  assert.deepEqual([non.json.suivi.memes, non.json.suivi.sautees], [{}, [2]]);
  await sauter({ n: 2, sautee: true, meme: 3 });
  // La prise qui la remplaçait est sautée à son tour : la marque part.
  const deux = await sauter({ n: 3, sautee: true });
  assert.deepEqual([deux.json.suivi.memes, deux.json.suivi.sautees], [{}, [2, 3]]);
  // Une prise refaite (« Je la fais finalement ») : plus de marque.
  await sauter({ n: 3, sautee: false });
  await sauter({ n: 2, sautee: true, meme: 3 });
  const refaite = await sauter({ n: 2, sautee: false });
  assert.deepEqual([refaite.json.suivi.memes, refaite.json.suivi.sautees], [{}, []]);
});
