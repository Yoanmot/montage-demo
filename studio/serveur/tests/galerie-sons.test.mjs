// Les sons dans la Galerie (studio de Yoan, 30/11/2026) : « une partie sound design, comme ça je peux les mettre dans le
// montage ». Réglage « galerie_sons » du fichier du client (Yoan vrai, Romain faux) :
//  - chez Yoan, un fichier audio (MP3, WAV, M4A, AIFF) entre dans la Galerie comme une vidéo : rangé, listé avec son nom
//    (tiré du nom du fichier), son genre (bruitage ou musique, proposé d'après la durée) et sa durée, sans description
//    par une session ; renommable ; un autre format est refusé proprement ;
//  - le monteur les trouve (index Galerie/sons.json, recherche souple par nom, liste dans son premier message) et les pose
//    dans le contenu comme un plan de la Galerie (lien physique, usage noté, suppression bloquée tant que pas posté) ;
//  - chez Romain : un fichier audio est refusé comme avant, rien ne parle de sons.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { demarrer } from "../studio.mjs";
import { monde, attendreQue } from "./aide.mjs";
import { outil } from "../../rangement/lib/commun.mjs";
import { Galerie, chercherSons, nomDeSon, genreSonPropose } from "../../rangement/lib/galerie.mjs";
import { messageAction } from "../file.mjs";
import { CODE } from "../config.mjs";

const SKIP = process.platform !== "darwin" && "macOS seulement";
const REEL = "mes-sons-au-montage";
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json, brut } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const corps = data || brut || null;
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json" } : {}), ...(corps ? { "Content-Length": corps.length } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j, type: res.headers["content-type"] }); });
    });
    req.on("error", reject);
    if (corps) req.write(corps);
    req.end();
  });
}

async function studio(client) {
  delete process.env.FAUX_CLAUDE_DESCRIPTION;
  const m = monde();
  m.contenu(REEL, { titre: "Mes sons au montage" });
  m.ecrire(`depot/contenus/${REEL}/script.md`, "# Reel\n\n## Texte complet\nUn essai.\n\n## Légende\nLégende\n");
  const env = { ...m.env, STUDIO_CLIENT: client };
  const s = await demarrer({ env, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const api = (methode, chemin, o) => requete(port, cookie, methode, chemin, o);
  const cli = (...args) => {
    const x = spawnSync(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), ...args, "--config", path.join(m.home, "studio.config.json")],
      { env, encoding: "utf8" });
    return { code: x.status, sortie: x.stdout, erreur: x.stderr };
  };
  return { m, s, g, api, cli };
}

// Un son court ou long, fabriqué par ffmpeg (jamais un vrai fichier lourd dans le dépôt).
function son(dest, secondes, frequence = 880) {
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `sine=f=${frequence}:d=${secondes}`, dest], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return dest;
}
async function envoyer(api, fichier) {
  const corps = fs.readFileSync(fichier);
  const route = `/api/galerie/envoyer?${new URLSearchParams({ nom: path.basename(fichier) })}`;
  const v = await api("POST", `${route}&verifier=1&taille=${corps.length}`);
  if (v.statut !== 200) return v;
  return api("POST", route, { brut: corps });
}

// ---------------------------------------------------------------- fonctions pures

test("sons : nom tiré du fichier, genre proposé d'après la durée, recherche souple par le nom", () => {
  assert.equal(nomDeSon("whoosh_grave-02 (1).wav"), "Whoosh grave 02");
  assert.equal(nomDeSon("lofi.chill.mp3"), "Lofi chill");
  assert.deepEqual([genreSonPropose(0.8), genreSonPropose(9.9), genreSonPropose(10), genreSonPropose(null)], ["bruitage", "bruitage", "musique", "musique"]);
  const sons = [
    { id: "a", nom: "Whoosh grave", genre: "bruitage", nom_origine: "whoosh_grave.wav", ajoute_le: "2026-11-30T10:00:00+01:00" },
    { id: "b", nom: "Lofi chill", genre: "musique", nom_origine: "lofi.mp3", ajoute_le: "2026-11-30T11:00:00+01:00" },
    { id: "c", nom: "Pop bulle", genre: "bruitage", nom_origine: "pop.wav", ajoute_le: "2026-11-30T12:00:00+01:00" },
  ];
  assert.deepEqual(chercherSons(sons, "mets le whoosh").map((x) => x.id), ["a"]);
  assert.deepEqual(chercherSons(sons, "prends ma musique lofi").map((x) => x.id)[0], "b");
  assert.deepEqual(chercherSons(sons, "le Whoo").map((x) => x.id), ["a"], "un début de mot suffit");
  assert.deepEqual(chercherSons(sons, "ma musique").map((x) => x.id), ["b"], "le genre se cherche aussi");
  assert.deepEqual(chercherSons(sons, "bruitages").map((x) => x.id).sort(), ["a", "c"]);
  assert.deepEqual(chercherSons(sons, "tambour"), []);
});

// ---------------------------------------------------------------- chez Yoan

test("Yoan : un son importé est rangé, listé avec son nom, son genre et sa durée, sans description ; l'index du monteur suit", { skip: SKIP }, async () => {
  const { m, g, api } = await studio("yoan");
  const court = son(path.join(m.racine, "whoosh_grave-02.mp3"), 0.8);
  let r = await envoyer(api, court);
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.equal(r.json.type, "son");
  const id = r.json.id;
  const f = g.fiche(id);
  assert.deepEqual([f.type, f.son.nom, f.son.genre, f.vignettes.length, f.description], ["son", "Whoosh grave 02", "bruitage", 0, null]);
  assert.ok(Math.abs(f.duree_s - 0.8) < 0.15, `durée ${f.duree_s}`);
  assert.equal(path.extname(f.fichier), ".mp3");
  assert.ok(fs.existsSync(g.chemin(f)) && fs.existsSync(court), "rangé dans la Galerie, le fichier du Mac pas touché");
  // Une musique (plus de 10 s) ; un AIFF devient un WAV que le navigateur lit.
  const longue = son(path.join(m.racine, "Lofi chill.wav"), 12, 220);
  const aiff = son(path.join(m.racine, "clap sec.aiff"), 0.3, 2000);
  const idMusique = (await envoyer(api, longue)).json.id;
  r = await envoyer(api, aiff);
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  const fa = g.fiche(r.json.id);
  assert.deepEqual([g.fiche(idMusique).son.genre, fa.son.nom, path.extname(fa.fichier), fa.nom_origine], ["musique", "Clap sec", ".wav", "clap sec.aiff"]);
  // Aucune session de description pour un son.
  await new Promise((ok) => setTimeout(ok, 600));
  assert.equal(m.lancements().filter((x) => x.evenement === "message" && x.images).length, 0);
  // La vue : catégorie Sons avec son compteur, nom en titre, rien « en cours de description ».
  const v = (await api("GET", "/api/galerie")).json;
  assert.deepEqual([v.total, v.sons, v.brolls, v.photos, v.en_description], [3, 3, 0, 0, 0]);
  const vf = v.fichiers.find((x) => x.id === id);
  assert.deepEqual([vf.type, vf.titre, vf.son.genre, vf.description], ["son", "Whoosh grave 02", "bruitage", "sans"]);
  assert.match(vf.recherche, /whoosh/i);
  // Écoutable dans la page : le fichier est servi avec un type audio (l'AIFF, devenu WAV, aussi).
  const lu = await api("GET", vf.url);
  assert.deepEqual([lu.statut, lu.type], [200, "audio/mpeg"]);
  assert.equal((await api("GET", v.fichiers.find((x) => x.id === fa.id).url)).type, "audio/wav");
  const fiche = (await api("GET", `/api/galerie/${id}`)).json;
  assert.deepEqual([fiche.type, fiche.titre, fiche.supprimable.ok], ["son", "Whoosh grave 02", true]);
  // L'index des sons du monteur (Galerie/sons.json) : nom, genre, durée et chemin du fichier.
  const idx = JSON.parse(fs.readFileSync(path.join(g.racine, "sons.json"), "utf8"));
  assert.equal(idx.sons.length, 3);
  const e = idx.sons.find((x) => x.id === id);
  assert.deepEqual([e.nom, e.genre, e.fichier], ["Whoosh grave 02", "bruitage", g.chemin(f)]);
  // Pas dans la copie du head of content (ses plans et ses photos seulement).
  await attendreQue(() => fs.existsSync(path.join(m.depot, "galerie", "index.json")), { delaiMs: 8000 });
  const copie = JSON.parse(fs.readFileSync(path.join(m.depot, "galerie", "index.json"), "utf8"));
  assert.deepEqual(copie.fichiers, []);
});

test("Yoan : un format qui n'est pas un son est refusé proprement, un faux son aussi, et rien n'est gardé", { skip: SKIP }, async () => {
  const { m, g, api } = await studio("yoan");
  const ogg = path.join(m.racine, "ambiance.ogg"); fs.writeFileSync(ogg, "x");
  let r = await envoyer(api, ogg);
  assert.equal(r.statut, 415);
  assert.equal(r.json.message, "Je ne sais garder que des vidéos (MOV, MP4), des photos (JPG, HEIC, PNG) et des sons (MP3, WAV, M4A, AIFF).");
  const faux = path.join(m.racine, "pas-un-son.mp3"); fs.writeFileSync(faux, "ceci n'est pas un son");
  r = await envoyer(api, faux);
  assert.equal(r.statut, 409, JSON.stringify(r.json));
  assert.match(r.json.message, /Je n'arrive pas à lire ce son/);
  assert.equal(g.fiches().length, 0);
  assert.equal(fs.readdirSync(path.join(m.home, "envois")).length, 0, "rien ne traîne dans les envois");
  // Un son ne se pose pas directement dans un contenu depuis l'envoi.
  const wav = son(path.join(m.racine, "pop.wav"), 0.2);
  const corps = fs.readFileSync(wav);
  r = await api("POST", `/api/galerie/envoyer?${new URLSearchParams({ nom: "pop.wav", slug: REEL })}&verifier=1&taille=${corps.length}`);
  assert.equal(r.statut, 400);
});

test("Yoan : renommer un son et changer son genre ; la recherche du monteur le retrouve par son nouveau nom", { skip: SKIP }, async () => {
  const { m, g, api, cli } = await studio("yoan");
  const id = (await envoyer(api, son(path.join(m.racine, "IMG_0042.m4a"), 1.2))).json.id;
  assert.equal(g.fiche(id).son.nom, "IMG 0042");
  let r = await api("POST", `/api/galerie/${id}/son`, { json: { nom: "  Whoosh   transition  ", genre: "musique" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.titre, r.json.son.genre, r.json.son.par], ["Whoosh transition", "musique", "toi"]);
  assert.deepEqual([g.fiche(id).son.nom, g.fiche(id).son.genre], ["Whoosh transition", "musique"]);
  r = await api("POST", `/api/galerie/${id}/son`, { json: { nom: "x" } });
  assert.equal(r.statut, 409);
  assert.equal(r.json.message, "Donne-lui un nom de deux lettres au moins.");
  r = await api("POST", `/api/galerie/${id}/son`, { json: { genre: "bruit" } });
  assert.equal(r.statut, 409);
  assert.equal(g.fiche(id).son.nom, "Whoosh transition", "un refus ne change rien");
  // La recherche du monteur (outil de la Galerie) : par le nom qu'il dit, souple.
  const x = cli("sons", "--cherche", "mets le whoosh sur la coupe");
  assert.equal(x.code, 0, x.sortie + x.erreur);
  const j = JSON.parse(x.sortie);
  assert.deepEqual(j.sons.map((s) => s.id), [id]);
  assert.equal(j.sons[0].fichier, g.chemin(g.fiche(id)));
  // Un b-roll ne se renomme pas par ici.
  const v = (await api("POST", "/api/galerie/pas-un-id/son", { json: { nom: "abc" } }));
  assert.equal(v.statut, 404);
});

test("Yoan : le monteur pose un son de la Galerie dans le contenu (lien, usage, chemin) ; son premier message liste les sons", { skip: SKIP }, async () => {
  const { m, s, g, api, cli } = await studio("yoan");
  const id = (await envoyer(api, son(path.join(m.racine, "whoosh.wav"), 0.5))).json.id;
  const x = cli("poser", REEL, id);
  assert.equal(x.code, 0, x.sortie + x.erreur);
  const lien = path.join(m.media, REEL, "sons", `${id}.wav`);
  assert.match(x.sortie, new RegExp(`POSE ${id} -> ${REEL}/sons`));
  assert.ok(x.sortie.includes(`CHEMIN ${lien}`), x.sortie);
  assert.equal(fs.statSync(lien).ino, fs.statSync(g.chemin(g.fiche(id))).ino, "lien physique, pas une copie");
  assert.deepEqual(g.fiche(id).utilisations.map((u) => u.slug), [REEL]);
  // Pas encore posté : on ne peut pas le supprimer.
  const sup = await api("POST", `/api/galerie/${id}/supprimer`, {});
  assert.equal(sup.statut, 409);
  // Le premier message du monteur : l'index et le nom de chaque son.
  const msg = messageAction({ type: "montage", slug: REEL }, s.config);
  assert.match(msg, /Sons de sa Galerie/);
  assert.ok(msg.includes(`« Whoosh » (bruitage, 0,5 s, id ${id})`), msg);
  assert.ok(msg.includes(path.join(g.racine, "sons.json")));
  // Retirer le son du contenu : le lien part, le fichier reste dans la Galerie.
  const y = cli("retirer", REEL, id);
  assert.equal(y.code, 0, y.sortie + y.erreur);
  assert.ok(!fs.existsSync(lien) && fs.existsSync(g.chemin(g.fiche(id))));
});

// ---------------------------------------------------------------- chez Romain

test("Romain : un fichier audio est refusé comme avant, aucune catégorie Sons, l'outil ne connaît pas les sons", { skip: SKIP }, async () => {
  const { m, s, g, api, cli } = await studio("temoin");
  const r = await envoyer(api, son(path.join(m.racine, "whoosh.mp3"), 0.5));
  assert.equal(r.statut, 415);
  assert.equal(r.json.message, "Je ne sais garder que des vidéos (MOV, MP4) et des photos (JPG, HEIC, PNG).");
  assert.equal(g.fiches().length, 0);
  const v = (await api("GET", "/api/galerie")).json;
  assert.equal("sons" in v, false);
  assert.equal(cli("sons").code, 2);
  assert.equal(fs.existsSync(path.join(g.racine, "sons.json")), false);
  const msg = messageAction({ type: "montage", slug: REEL }, s.config);
  assert.doesNotMatch(msg, /Sons de sa Galerie/);
});
