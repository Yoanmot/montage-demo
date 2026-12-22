// Test d'accroches, lot C (19/12/2026) : le serveur chez le témoin des accroches (réglage allumé, outils qui suivent) et
// chez le témoin (éteint). Détail de la carte (versions, brief), parties vues dans l'aperçu, « Fabrique les essais »
// (faux versions.py qui note ses arguments, file en fond suivie par son PID), note de l'aperçu avec sa partie et sa
// portée dans le message du monteur, ligne des versions au lancement du montage. Témoin : détail identique à l'octet
// près avec ou sans les fichiers des versions, routes absentes, note et message inchangés.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { monde, attendreQue } from "./aide.mjs";
import { SLUG, MAITRE, FAUX_VERSIONS, fixture, outilsAccroches, contenuAVersions, maitre, toutVoir } from "./versions-faux.mjs";

const { demarrer } = await import("../studio.mjs");
const { messageAction } = await import("../file.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, chemin, { methode = "GET", corps } = {}) {
  return new Promise((resolve, reject) => {
    const brut = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: methode, agent: false, headers: {
      Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(methode !== "GET" ? { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => {
        const texte = Buffer.concat(morceaux).toString("utf8");
        let json = null; try { json = JSON.parse(texte); } catch { /* pas du JSON */ }
        resolve({ statut: res.statusCode, texte, json });
      });
    });
    req.on("error", reject);
    if (brut) req.write(brut);
    req.end();
  });
}

async function studio(m, client) {
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  nettoyages.push(() => s.arreter("fin"));
  const r = await new Promise((ok) => http.get({ host: "127.0.0.1", port: s.config.port, path: `/?t=${s.jeton}`, agent: false, headers: { Host: `127.0.0.1:${s.config.port}` } }, ok));
  const cookie = r.headers["set-cookie"][0].split(";")[0];
  r.resume();
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

function monVersions() {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  outilsAccroches(m);
  contenuAVersions(m);
  const journal = path.join(m.racine, "faux-versions.jsonl");
  // Les outils lancés par le serveur lisent process.env (leçon du 2026-12-04).
  process.env.STUDIO_VERSIONS_PY = FAUX_VERSIONS;
  process.env.FAUX_VERSIONS_JOURNAL = journal;
  process.env.FAUX_VERSIONS_DUREE = "0.15";
  process.env.STUDIO_VERSIONS_SUIVI_MS = "100";
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  const tous = () => { try { return fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).args); } catch { return []; } };
  // Le rattrapage des aperçus par version (lancé à l'affichage, 22/12/2026) est compté à part.
  const appels = () => tous().filter((a) => a[0] !== "apercus");
  return { m, appels, tous };
}

test("allumé : détail, parties vues, « Fabrique les essais » sans tout voir (file en fond), note avec sa portée, ligne du montage", async () => {
  const { m, appels, tous } = monVersions();
  const { dossier, vj } = maitre(m);
  const { s, api } = await studio(m, "temoin-accroches");
  let d = (await api(`/api/cartes/${SLUG}`)).json;
  assert.equal(d.versions.etape, "a_fabriquer");
  // Montage composé sans aperçu par version : aucune adresse (jamais le maître entier), rattrapage lancé une fois.
  assert.deepEqual(d.versions.apercus.map((x) => [x.id, x.accroche, x.fin, x.url]),
    [["v1", 1, "essai", null], ["v2", 2, "essai", null], ["v3", 3, "essai", null], ["v4", 4, "essai", null], ["v5", 5, "essai", null], ["n1", 1, "normale", null]]);
  assert.equal(d.versions.apercus_etat, "en_preparation");
  await attendreQue(() => tous().some((a) => a[0] === "apercus"));
  assert.deepEqual(tous().filter((a) => a[0] === "apercus"), [["apercus", dossier]]);
  assert.equal(d.brief.versions.liste.length, 5, "le brief montre ses versions (lecture de brief.py)");
  assert.equal(d.stade, "planche");

  // Une partie parcourue en partie seulement n'est pas vue ; parcourue jusqu'au bout, elle l'est.
  assert.deepEqual((await api(`/api/cartes/${SLUG}/apercu/vue`, { methode: "POST", corps: { partie: "a1", de: 10, a: 72 } })).json, { vue: false });
  assert.deepEqual((await api(`/api/cartes/${SLUG}/apercu/vue`, { methode: "POST", corps: { partie: "a1", de: 0, a: 71 } })).json, { vue: true });
  assert.equal((await api(`/api/cartes/${SLUG}/apercu/vue`, { methode: "POST", corps: { partie: "a9", de: 0, a: 71 } })).statut, 400);
  const vues = JSON.parse(fs.readFileSync(path.join(dossier, "versions", "vues-apercu.json"), "utf8"));
  assert.deepEqual(Object.keys(vues.parties), ["a1"]);
  assert.equal(vues.parties.a1.empreinte, vj.parties.a1.empreinte);
  d = (await api(`/api/cartes/${SLUG}`)).json;
  assert.equal(d.versions.accroches[0].vue, true);

  // Pas tout vu (seule l'accroche 1) : rien ne l'empêche (22/12/2026) ; ce qui n'est pas vu reste dit.
  assert.equal(d.versions.tout_vu, false);
  assert.deepEqual(d.versions.a_voir, ["accroche 2", "accroche 3", "accroche 4", "accroche 5", "le corps"]);
  assert.equal(d.versions.peut_fabriquer, true);

  // Un refus de la brique (élément à cheval) : sa phrase, rien de fabriqué.
  process.env.FAUX_VERSIONS_BLOQUE = "composer:CHEVAUCHE";
  let r = await api(`/api/cartes/${SLUG}/versions/fabriquer`, { methode: "POST", corps: {} });
  delete process.env.FAUX_VERSIONS_BLOQUE;
  assert.equal(r.statut, 409);
  assert.equal(r.json.erreur, "CHEVAUCHE");
  assert.match(r.json.message, /à cheval entre deux parties/);
  assert.deepEqual(appels().map((a) => a[0]), ["composer"]);

  // Toujours pas tout vu : composer puis fabriquer en fond ; la file tourne, un deuxième clic est refusé, puis tout est fait.
  r = await api(`/api/cartes/${SLUG}/versions/fabriquer`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(r.json.file, ["v1", "v2", "v3", "v4", "v5", "n1"]);
  assert.deepEqual(appels().slice(1, 3), [["composer", dossier], ["fabriquer", dossier, "--a-refaire", "--fond"]]);
  d = (await api(`/api/cartes/${SLUG}`)).json;
  assert.equal(d.versions.etape, "fabrication");
  r = await api(`/api/cartes/${SLUG}/versions/fabriquer`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 409);
  assert.equal(r.json.erreur, "OCCUPE");
  await attendreQue(() => { const j = JSON.parse(fs.readFileSync(path.join(dossier, "versions", "versions.json"), "utf8")); return j.fabrication === null; }, { delaiMs: 15000 });
  d = (await api(`/api/cartes/${SLUG}`)).json;
  assert.equal(d.versions.etape, "pret", "aucune vidéo ouverte : prêt quand même");
  assert.ok(d.versions.videos.every((x) => !x.ouverte));
  assert.equal(d.stade, "monte", "essais faits et à jour : prêt à poster");

  // Une note dans l'accroche 3 : sa partie, ses versions, la sélection jouée, et la portée dans le message du monteur.
  r = await api(`/api/cartes/${SLUG}/apercu/notes`, { methode: "POST", corps: { image: 600, texte: "Le zoom arrive trop tôt", selection: { accroche: 3, fin: "essai" } } });
  assert.equal(r.statut, 200, r.texte);
  const note = JSON.parse(fs.readFileSync(path.join(dossier, "notes-apercu.json"), "utf8")).notes[0];
  assert.equal(note.partie, "a3");
  assert.deepEqual(note.versions, ["v3"]);
  assert.deepEqual(note.selection, { accroche: 3, fin: "essai" });
  const msg = await attendreQue(() => m.lancements().find((x) => x.evenement === "message" && /Note de correction/.test(x.texte)));
  assert.match(msg.texte, /Note dans l'accroche 3 : ne change que cette accroche\./);
  await attendreQue(() => !s.pont.actif(`${SLUG}:monteur`));
  d = (await api(`/api/cartes/${SLUG}`)).json;
  assert.equal(d.medias.apercu.notes[0].partie, "a3");

  // Le lancement du montage : la copie de la lecture du brief, et la ligne qui la donne au monteur.
  const texte = messageAction({ type: "montage", slug: SLUG }, s.config);
  const copie = path.join(m.media, SLUG, "face", "versions-brief.json");
  assert.ok(texte.includes(`Versions d'essai : ${copie}.`), texte);
  assert.deepEqual(JSON.parse(fs.readFileSync(copie, "utf8")), fixture("versions-brief-face.json"));
});

test("témoin (éteint) : détail identique à l'octet près avec ou sans les fichiers des versions, routes absentes, note et message inchangés", async () => {
  const { m, appels } = monVersions();
  const avant = await studio(m, "temoin");
  m.json(`Contenu/${SLUG}/face/IMG_1-montage/apercu/apercu.json`, { version: 1, fps: 30, images: 988, couches: ["coupes"],
    camera: { fichier: "apercu/camera.mp4" }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
  const sans = (await avant.api(`/api/cartes/${SLUG}`)).texte;
  await avant.s.arreter("fin");
  // Les mêmes fichiers, plus tout ce que les versions écrivent.
  fs.rmSync(path.join(m.media, SLUG, "face", "IMG_1-montage"), { recursive: true });
  const { vj } = maitre(m);
  toutVoir(m, vj);
  fs.renameSync(path.join(m.media, SLUG, "face", MAITRE), path.join(m.media, SLUG, "face", "IMG_1-montage"));
  fs.rmSync(path.join(m.media, SLUG, "face", "rush.mov"));
  const ref = path.join(m.media, SLUG, "face", "IMG_1-montage", "versions");
  m.json(`Contenu/${SLUG}/face/rush.versions-tournees.json`, fixture("versions-tournees-5.json"));
  const { s, api } = await studio(m, "temoin");
  const avec = (await api(`/api/cartes/${SLUG}`)).texte;
  assert.equal(avec.replace(/\?v=\d+(\.\d+)?/g, ""), sans.replace(/\?v=\d+(\.\d+)?/g, ""));
  const d = JSON.parse(avec);
  assert.equal("versions" in d, false);
  assert.equal("versions" in d.brief, false);
  for (const [chemin, corps] of [["apercu/vue", { partie: "a1", de: 0, a: 72 }], ["versions/fabriquer", {}]]) {
    assert.equal((await api(`/api/cartes/${SLUG}/${chemin}`, { methode: "POST", corps })).statut, 404, chemin);
  }
  assert.deepEqual(appels(), []);
  const r = await api(`/api/cartes/${SLUG}/apercu/notes`, { methode: "POST", corps: { image: 600, texte: "Une note", selection: { accroche: 3, fin: "essai" } } });
  assert.equal(r.statut, 200, r.texte);
  const note = JSON.parse(fs.readFileSync(path.join(ref, "..", "notes-apercu.json"), "utf8")).notes[0];
  assert.deepEqual(Object.keys(note).sort(), ["image", "instant", "le", "n", "texte", "traits", "zone"]);
  const msg = await attendreQue(() => m.lancements().find((x) => x.evenement === "message" && /Note de correction/.test(x.texte)));
  assert.doesNotMatch(msg.texte, /Note dans|partie|versions/);
  await attendreQue(() => !s.pont.actif(`${SLUG}:monteur`));
  assert.doesNotMatch(messageAction({ type: "montage", slug: SLUG }, s.config), /Versions d'essai/);
  assert.equal(fs.existsSync(path.join(m.media, SLUG, "face", "versions-brief.json")), false);
});
