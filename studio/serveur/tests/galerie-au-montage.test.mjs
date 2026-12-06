// Ajouter un plan de la Galerie pendant le montage (Yoan, 2026-12-06) : une fois le montage lancé, l'onglet Montage
// n'offre plus « Choisir dans la Galerie » ; Yoan copiait le titre du plan dans la Galerie et le collait dans le chat du
// monteur. Depuis le chat du monteur : il coche un ou plusieurs plans et dit s'il veut où les mettre ; le studio pose le
// lien dans le contenu (b-roll/, utilisation notée dans la fiche), puis envoie au monteur le chemin posé, la description
// et la note ; Yoan voit sa bulle (« J'ai ajouté le plan « … » : … »). Pendant un tour, le message attend son tour sur
// la même session ; après l'aperçu, il lance une retouche. Avant le début du montage : refusé (l'onglet Montage).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { monde, attendreQue } from "./aide.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";

const { demarrer } = await import("../studio.mjs");
const { messagePlansAjoutes } = await import("../galerie.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j, texte: t }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function studio(m, client) {
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return { s, api: (methode, chemin, o) => requete(s.config.port, `studio=${s.jeton}`, methode, chemin, o) };
}

// Un reel face caméra, brief validé, sa vidéo rangée ; avec un aperçu prêt si demandé.
function reel(m, slug, { apercu = false } = {}) {
  const texte = `# ${slug}\n\n## Texte complet\nOuvre ton frigo et regarde.\n\n## Légende\nLégende\n`;
  m.ecrire(`depot/contenus/${slug}/script.md`, texte);
  m.contenu(slug, { titre: slug, valide: m.valider(slug, texte) });
  m.ecrire(`Contenu/${slug}/face/IMG_1.mov`, "video");
  if (apercu) {
    m.json(`Contenu/${slug}/face/IMG_1-montage/apercu/apercu.json`, { version: 1, fps: 30, images: 300, couches: ["coupes"],
      camera: { fichier: "apercu/camera.mp4", largeur: 720, hauteur: 1280 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
    m.ecrire(`Contenu/${slug}/face/IMG_1-montage/apercu/camera.mp4`, "0123");
  }
}

let n = 0;
function fiche(g, { type = "b-roll", titre = "Frigo ouvert" } = {}) {
  const id = `20261206-1${String(n).padStart(5, "0")}-fr${String(n++).padStart(2, "0")}`;
  fs.mkdirSync(g.fichiersD, { recursive: true });
  const ext = type === "photo" ? ".jpg" : ".mov";
  fs.writeFileSync(path.join(g.fichiersD, `${id}${ext}`), `media ${id}`);
  g.ecrireFiche({ id, type, type_par: "studio", fichier: `fichiers/${id}${ext}`, nom_origine: `IMG_${n}.MOV`, ajoute_le: new Date().toISOString(),
    duree_s: type === "photo" ? null : 7.2, orientation: "portrait", utilisations: [],
    description: { titre, ce_qu_on_voit: "Une main ouvre la porte d'un frigo plein.", action: "La porte s'ouvre lentement.",
      passages: [{ debut: 0.5, fin: 5, note: "net et stable" }], mots_cles: ["frigo"] } });
  g.reindexer();
  return id;
}

const journal = (m) => (fs.existsSync(m.journalClaude) ? fs.readFileSync(m.journalClaude, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const messagesRecus = (m) => journal(m).filter((e) => e.evenement === "message");
const derniereBulle = async (api, slug) => (await api("GET", `/api/chats/${slug}:monteur`)).json.messages.filter((x) => x.role === "romain").at(-1);

test("message : la bulle du client sans chemin ni nom de fichier, le message du monteur avec tout ce qu'il faut", () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const a = fiche(g), b = fiche(g, { titre: "Courses posées sur la table" });
  const config = { ...m.config, client: { prenom: "Yoan" } };
  let r = messagePlansAjoutes(config, "mon-reel", [{ id: a, dossier: "b-roll" }], "quand je parle du frigo");
  assert.equal(r.bulle, "J'ai ajouté le plan « Frigo ouvert » de ma Galerie : quand je parle du frigo");
  assert.match(r.envoi, /^Yoan vient d'ajouter depuis sa Galerie un plan pour cette vidéo\. Il l'a choisi lui-même : tu l'utilises, tu ne l'écartes pas/);
  assert.ok(r.envoi.includes(path.join(m.media, "mon-reel", "b-roll", `${a}.mov`)), r.envoi);
  assert.match(r.envoi, /vidéo de 7,2 s, portrait/);
  assert.match(r.envoi, /Ce qu'on voit : Une main ouvre la porte d'un frigo plein\./);
  assert.match(r.envoi, /Moments utilisables : 0,5 s à 5 s \(net et stable\)\./);
  assert.match(r.envoi, /Où le mettre, d'après lui : « quand je parle du frigo »\./);
  assert.match(r.envoi, /ne le repose pas avec galerie\.mjs/);
  r = messagePlansAjoutes(config, "mon-reel", [{ id: a, dossier: "b-roll" }, { id: b, dossier: "b-roll" }], "");
  assert.equal(r.bulle, "J'ai ajouté 2 plans de ma Galerie (« Frigo ouvert », « Courses posées sur la table »).");
  assert.match(r.envoi, /Il n'a pas dit où : pose-les sur la phrase qu'ils illustrent le mieux, et dis-lui où\./);
  for (const t of [r.bulle, r.envoi]) assert.ok(!t.includes("\u2014"));
  assert.doesNotMatch(r.bulle, /\/|\.mov|b-roll|2026/);
});

test("après l'aperçu (Yoan) : le plan est posé par lien, la bulle s'affiche, le monteur reçoit le chemin, la description et la note", async () => {
  const m = monde();
  const T = "ouvre-ton-frigo", AVANT = "pas-encore-monte";
  reel(m, T, { apercu: true });
  reel(m, AVANT);
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const id = fiche(g), face = fiche(g, { type: "face", titre: "Une face caméra" });
  const { api } = await studio(m, "yoan");
  assert.equal((await api("GET", `/api/cartes/${T}`)).json.stade, "planche");

  // Avant le début du montage : l'onglet Montage s'en charge.
  let r = await api("POST", `/api/cartes/${AVANT}/galerie/au-montage`, { json: { ids: [id] } });
  assert.deepEqual([r.statut, r.json.erreur], [409, "PAS_COMMENCE"]);
  assert.match(r.json.message, /onglet Montage/);
  // Une face caméra ne s'ajoute pas par là.
  r = await api("POST", `/api/cartes/${T}/galerie/au-montage`, { json: { ids: [face] } });
  assert.deepEqual([r.statut, r.json.erreur], [400, "TYPE"]);

  r = await api("POST", `/api/cartes/${T}/galerie/au-montage`, { json: { ids: [id], note: "quand je parle du frigo" } });
  assert.deepEqual([r.statut, r.json.poses], [200, 1], r.texte);
  const lien = path.join(m.media, T, "b-roll", `${id}.mov`);
  assert.equal(fs.statSync(lien).ino, fs.statSync(g.chemin(g.fiche(id))).ino, "le même fichier que dans la Galerie");
  assert.deepEqual(g.fiche(id).utilisations.map((u) => [u.slug, u.source]), [[T, "toi"]]);
  assert.equal((await derniereBulle(api, T)).texte, "J'ai ajouté le plan « Frigo ouvert » de ma Galerie : quand je parle du frigo");
  await attendreQue(() => messagesRecus(m).length >= 1, { delaiMs: 15000 });
  const recu = messagesRecus(m)[0].texte;
  assert.ok(recu.includes(lien), recu);
  assert.match(recu, /Yoan vient d'ajouter depuis sa Galerie un plan/);
  assert.match(recu, /Où le mettre, d'après lui : « quand je parle du frigo »/);
  assert.match(recu, /Moments utilisables/);
  // Déjà dans la vidéo : la Galerie le dit (il ne se reprend pas deux fois).
  assert.equal((await api("GET", `/api/galerie?pour=${T}`)).json.fichiers.find((x) => x.id === id).dans_ce_contenu, true);
});

test("pendant un tour du monteur : posé tout de suite, le message attend son tour sur la même session", async () => {
  const m = monde();
  const T = "ouvre-ton-frigo-pendant";
  reel(m, T);
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const id = fiche(g);
  const avant = { scenario: process.env.FAUX_CLAUDE_SCENARIO, attente: process.env.FAUX_CLAUDE_ATTENTE };
  // Le pont lit le scénario du faux claude dans process.env (leçon du 06/12).
  process.env.FAUX_CLAUDE_SCENARIO = "lent"; process.env.FAUX_CLAUDE_ATTENTE = "2500";
  nettoyages.push(() => {
    for (const [k, v] of [["FAUX_CLAUDE_SCENARIO", avant.scenario], ["FAUX_CLAUDE_ATTENTE", avant.attente]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });
  const { api } = await studio(m, "yoan");
  let r = await api("POST", `/api/chats/${T}:monteur/messages`, { json: { texte: "Monte-la avec un rythme rapide." } });
  assert.equal(r.statut, 200, r.texte);
  await attendreQue(() => messagesRecus(m).length >= 1, { delaiMs: 10000 });
  assert.equal((await api("GET", `/api/chats/${T}:monteur`)).json.etat, "en_cours");
  const t0 = Date.now();
  r = await api("POST", `/api/cartes/${T}/galerie/au-montage`, { json: { ids: [id] } });
  assert.deepEqual([r.statut, r.json.poses], [200, 1], r.texte);
  assert.ok(Date.now() - t0 < 2000, "la réponse n'attend pas la fin du tour");
  assert.ok(fs.existsSync(path.join(m.media, T, "b-roll", `${id}.mov`)));
  assert.equal((await derniereBulle(api, T)).texte, "J'ai ajouté le plan « Frigo ouvert » de ma Galerie.");
  // Le monteur ne l'a pas encore lu : il finit d'abord son étape, puis le reçoit sur la même session.
  assert.equal(messagesRecus(m).length, 1);
  await attendreQue(() => messagesRecus(m).length >= 2, { delaiMs: 20000 });
  const recus = messagesRecus(m);
  assert.match(recus[1].texte, /Yoan vient d'ajouter depuis sa Galerie un plan/);
  assert.match(recus[1].texte, /Il n'a pas dit où/);
  assert.equal(recus[0].pid, recus[1].pid, "même session, pas un second processus");
  assert.equal(journal(m).filter((e) => e.evenement === "lancement").length, 1);
});

test("Romain : la même chose dans son studio (Galerie d'abord), à son prénom ; un studio sans Galerie d'abord n'a pas la route", async () => {
  const m = monde();
  const T = "ouvre-ton-frigo-romain";
  reel(m, T, { apercu: true });
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const id = fiche(g);
  const { api } = await studio(m, "romain");
  const r = await api("POST", `/api/cartes/${T}/galerie/au-montage`, { json: { ids: [id], note: "au début" } });
  assert.equal(r.statut, 200, r.texte);
  await attendreQue(() => messagesRecus(m).length >= 1, { delaiMs: 15000 });
  assert.match(messagesRecus(m)[0].texte, /Romain vient d'ajouter depuis sa Galerie un plan/);

  const m2 = monde();
  reel(m2, T, { apercu: true });
  const id2 = fiche(new Galerie(path.join(m2.racine, "Galerie")));
  const t = await studio(m2, "temoin");
  const r2 = await t.api("POST", `/api/cartes/${T}/galerie/au-montage`, { json: { ids: [id2] } });
  assert.equal(r2.statut, 404);
});
