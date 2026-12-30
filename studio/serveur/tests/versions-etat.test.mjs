// Test d'accroches, lot C (19/12/2026) : l'état des versions d'un contenu, déduit des fichiers (versionsDe), sur chaque
// fixture d'état de la brique ; les vues de l'aperçu invalidées quand une partie change ; la portée d'une note aux
// frontières des parties ; la copie de la lecture du brief ; la règle des stades (essais faits = monté) ; rien chez un
// client sans le réglage.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { monde } from "./aide.mjs";
import { versionsDe, noteVersions, ecrireVersionsBrief, essaisFaits, aJour, rushUtileAuTest, fabricationVersions } from "../versions.mjs";
import { stade } from "../stades.mjs";
import { essaisDeLaPrise } from "../tournage.mjs";
import { SLUG, MAITRE, fixture, outilsAccroches, contenuAVersions, maitre, toutVoir } from "./versions-faux.mjs";

const nettoyages = [];
after(() => { for (const f of nettoyages.reverse()) f(); });

function preparer({ reglage = true } = {}) {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  outilsAccroches(m);
  contenuAVersions(m);
  const config = { ...m.config, client: { ...m.config.client, test_accroches: reglage ? true : undefined } };
  if (!reglage) delete config.client.test_accroches;
  return { m, config };
}

test("à tourner : le brief à versions, rien de tourné ; puis les prises repérées (accroches, fins, test possible)", () => {
  const { m, config } = preparer();
  let v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_tourner");
  assert.equal(v.levier, "accroche-dite");
  assert.deepEqual(v.accroches.map((a) => [a.id, a.partie, a.libelle, a.tournee]),
    [["v1", "a1", "Accroche 1", null], ["v2", "a2", "Accroche 2", null], ["v3", "a3", "Accroche 3", null], ["v4", "a4", "Accroche 4", null], ["v5", "a5", "Accroche 5", null]]);
  assert.equal(v.fins[0].texte, fixture("brief-lire-face.json").versions.fin_essai);
  assert.equal(v.prises, null);
  // Rien n'est créé dans le dossier média tant que le contenu n'y est pas.
  assert.equal(fs.existsSync(path.join(m.media, SLUG)), false);

  m.json(`Contenu/${SLUG}/face/rush-3.versions-tournees.json`, fixture("versions-tournees-3.json"));
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "tournees");
  assert.deepEqual(v.prises, { accroches: 3, total: 5, fins: 2, test_possible: true, normale_possible: true });
  assert.deepEqual(v.accroches.map((a) => a.tournee), [true, true, true, false, false]);
  // La copie de la lecture du brief est posée à côté du rush (seul écrivain : le serveur).
  const copie = JSON.parse(fs.readFileSync(path.join(m.media, SLUG, "face", "versions-brief.json"), "utf8"));
  assert.deepEqual(copie, fixture("versions-brief-face.json"));
  // Une deuxième prise (un autre rush) avec les 5 : l'union compte.
  m.json(`Contenu/${SLUG}/face/rush-5.versions-tournees.json`, { ...fixture("versions-tournees-5.json"), le: "2026-12-20T11:00:00+01:00" });
  assert.equal(versionsDe(config, SLUG).prises.accroches, 5);
});

test("moins de 3 accroches ou une fin manquante : pas de test possible, le reel normal reste possible", () => {
  const { m, config } = preparer();
  const t = fixture("versions-tournees-3.json");
  t.parties.a3 = { trouvee: false };
  t.parties["fin-essai"] = { trouvee: false };
  m.json(`Contenu/${SLUG}/face/rush.versions-tournees.json`, t);
  const v = versionsDe(config, SLUG);
  assert.equal(v.prises.test_possible, false);
  assert.equal(v.prises.normale_possible, true);
});

test("chaque fixture d'état : étape, vidéos à jour, avancement, adresses des vidéos", () => {
  const { m, config } = preparer();
  // Composé, rien de vu : à fabriquer quand même (22/12/2026, « ça me regarde si je n'ai pas tout regardé ») ; ce qui
  // n'est pas vu reste dit (tout_vu, a_voir), sans rien bloquer.
  let { vj } = maitre(m, "versions-etat-compose.json");
  let v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_fabriquer");
  assert.equal(v.peut_fabriquer, true);
  assert.equal(v.tout_vu, false);
  assert.deepEqual(v.corps.images, [73, 510]);
  assert.deepEqual(v.accroches.map((a) => a.images), [[0, 73], [510, 588], [588, 647], [647, 726], [726, 824]]);
  assert.deepEqual(v.a_voir, ["accroche 1", "accroche 2", "accroche 3", "accroche 4", "accroche 5", "le corps"]);
  assert.deepEqual(v.videos.map((x) => x.id), ["v1", "v2", "v3", "v4", "v5", "n1"]);
  assert.ok(v.videos.every((x) => !x.a_jour && x.url === null));
  // Tout vu : pareil, à fabriquer.
  toutVoir(m, vj);
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_fabriquer");
  assert.equal(v.peut_fabriquer, true);
  assert.equal(v.tout_vu, true);

  // En fabrication 2 sur 6 : le PID noté est vivant.
  ({ vj } = maitre(m, "versions-etat-fabrication-2-sur-6.json"));
  const dormeur = spawn("sleep", ["30"], { stdio: "ignore" });
  nettoyages.push(() => { try { dormeur.kill(); } catch { /* fini */ } });
  vj.fabrication.pid = dormeur.pid;
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/versions.json`, vj);
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "fabrication");
  assert.deepEqual(v.fabrication, { en_cours: true, faites: 2, total: 6, courante: "v3" });
  assert.equal(v.peut_fabriquer, false);
  // La carte du dossier passe « en cours » avec où en sont les vidéos (21/12/2026).
  assert.deepEqual(fabricationVersions(config, SLUG), { faites: 2, total: 6 });
  // Le PID mort (arrêt du Mac pendant la file) : plus « en fabrication », les versions pas faites restent à fabriquer.
  vj.fabrication.pid = 999999;
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/versions.json`, vj);
  assert.equal(versionsDe(config, SLUG).etape, "a_fabriquer");
  assert.equal(fabricationVersions(config, SLUG), null);

  // Tout fait : prêt, aucune vidéo ouverte ; leurs adresses sous le contenu, changées avec l'empreinte fabriquée.
  ({ vj } = maitre(m, "versions-etat-tout-fait.json"));
  for (const [k, x] of Object.entries(vj.versions)) m.ecrire(path.relative(m.racine, path.resolve(m.media, SLUG, "face", MAITRE, x.video)), `video ${k}`);
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "pret");
  assert.ok(v.videos.every((x) => !x.ouverte));
  assert.equal(v.videos[0].url, `/api/media/${SLUG}/face/${MAITRE}/versions/v1/rush-v1.mp4?v=${vj.versions.v1.empreinte.slice(7, 19)}`);
  assert.equal(v.videos[5].url.split("?")[0], `/api/media/${SLUG}/face/rush-monte.mp4`);
  assert.equal(essaisFaits(path.join(m.media, SLUG, "face")), true);
  // Les 5 essais ouverts (écrit par la route du lot D) : toujours prêt, l'information « ouverte » suit.
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/vues-videos.json`, { version: 1, videos: Object.fromEntries(
    ["v1", "v2", "v3", "v4", "v5"].map((k) => [k, { le: "2026-12-20T16:00:00+01:00", empreinte: vj.versions[k].fabrication.empreinte }])) });
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "pret");
  assert.deepEqual(v.videos.map((x) => x.ouverte), [true, true, true, true, true, false]);

  // V3 périmée (son accroche corrigée) : à fabriquer, et sa vidéo n'est plus montrée ni ouverte.
  ({ vj } = maitre(m, "versions-etat-v3-perimee.json"));
  assert.equal(aJour(vj.versions.v3), false);
  // L'accroche 3 corrigée n'est pas encore revue : dit (a_voir), mais à fabriquer tout de suite.
  assert.equal(versionsDe(config, SLUG).etape, "a_fabriquer");
  assert.deepEqual(versionsDe(config, SLUG).a_voir, ["accroche 3"]);
  toutVoir(m, vj);
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_fabriquer");
  assert.deepEqual(v.videos.find((x) => x.id === "v3"), { id: "v3", essai: true, numero: 3, etat: "faite", a_jour: false, url: null, ouverte: false, duree_s: 62, erreur: false });
  assert.equal(essaisFaits(path.join(m.media, SLUG, "face")), false);
});

test("vues de l'aperçu : une partie vue ne l'est plus quand son empreinte change ; le corps compte", () => {
  const { m, config } = preparer();
  const { vj } = maitre(m);
  toutVoir(m, vj, { sauf: ["corps"] });
  let v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_fabriquer");
  assert.equal(v.tout_vu, false);
  assert.deepEqual(v.a_voir, ["le corps"]);
  toutVoir(m, vj);
  assert.equal(versionsDe(config, SLUG).tout_vu, true);
  // Le monteur corrige l'accroche 3 et recompose : sa vue tombe, les autres restent.
  vj.parties.a3.empreinte = "sha256:" + "3".repeat(64);
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/versions.json`, vj);
  v = versionsDe(config, SLUG);
  assert.equal(v.etape, "a_fabriquer");
  assert.deepEqual(v.accroches.map((a) => a.vue), [true, true, false, true, true]);
  assert.deepEqual(v.a_voir, ["accroche 3"]);
  // Une accroche manquante (pas montée) ne compte pas dans « tout vu ».
  delete vj.parties.a5; vj.manquantes = ["a5"];
  vj.parties.a3.empreinte = fixture("versions-etat-compose.json").parties.a3.empreinte;
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/versions.json`, vj);
  v = versionsDe(config, SLUG);
  assert.equal(v.accroches[4].images, null);
  assert.equal(v.tout_vu, true);
});

test("notes : la partie se déduit de l'image (une image à la frontière appartient à la partie qui commence) et la portée suit", () => {
  const { m, config } = preparer();
  const { dossier } = maitre(m);
  const note = (image, selection) => noteVersions(config, SLUG, dossier, { n: 1, le: "x", image, instant: 0, texte: "t", zone: null, traits: [], selection });
  let r = note(72);
  assert.equal(r.note.partie, "a1");
  assert.deepEqual(r.note.versions, ["n1", "v1"]);
  assert.deepEqual(r.note.selection, { accroche: 1, fin: null });
  assert.match(r.portee, /^Note dans l'accroche 1 : ne change que cette accroche\./);
  r = note(73, { accroche: 4, fin: "essai" });
  assert.equal(r.note.partie, "corps");
  assert.deepEqual(r.note.versions, ["n1", "v1", "v2", "v3", "v4", "v5"]);
  assert.deepEqual(r.note.selection, { accroche: 4, fin: "essai" });
  assert.match(r.portee, /^Note dans le corps : vaut pour toutes les versions\./);
  r = note(510);
  assert.equal(r.note.partie, "a2");
  assert.deepEqual(r.note.versions, ["v2"]);
  r = note(824, { accroche: 2, fin: "essai" });
  assert.equal(r.note.partie, "fin-essai");
  assert.match(r.portee, /^Note dans la fin essai : vaut pour les 5 essais\./);
  assert.deepEqual(r.note.versions, ["v1", "v2", "v3", "v4", "v5"]);
  r = note(987);
  assert.equal(r.note.partie, "fin-normale");
  assert.deepEqual(r.note.versions, ["n1"]);
  // Une sélection illisible est remplacée par celle de la partie.
  assert.deepEqual(note(600, { accroche: "x", fin: "autre" }).note.selection, { accroche: 3, fin: null });
});

test("client sans le réglage, ou outils qui ne suivent pas : rien (note inchangée, sans sélection ; pas de copie du brief)", () => {
  const { m, config } = preparer({ reglage: false });
  const { dossier } = maitre(m);
  m.json(`Contenu/${SLUG}/face/rush.versions-tournees.json`, fixture("versions-tournees-5.json"));
  assert.equal(versionsDe(config, SLUG), null);
  const base = { n: 1, le: "x", image: 600, instant: 20, texte: "t", zone: null, traits: [] };
  assert.deepEqual(noteVersions(config, SLUG, dossier, { ...base, selection: { accroche: 3, fin: "essai" } }), { note: base, portee: null });
  assert.equal(ecrireVersionsBrief(config, SLUG, { creer: true }), null);
  assert.equal(fs.existsSync(path.join(m.media, SLUG, "face", "versions-brief.json")), false);
  // Réglage posé, mais l'outil du brief sans son mot : éteint aussi.
  const allume = { ...config, client: { ...config.client, test_accroches: true } };
  assert.ok(versionsDe(allume, SLUG));
  fs.writeFileSync(path.join(m.depot, "outils", "brief.py"), "\"\"\"Outil du brief.\"\"\"\n");
  assert.equal(versionsDe(allume, SLUG), null);
});

test("stades : les essais faits et à jour = monté, même sans la vidéo normale ; une retouche repasse à l'aperçu", () => {
  const c = { slug: SLUG, format: "reel", etat: { valide: null } };
  assert.equal(stade(c, { dossier: true, script: "sha256:x", face: ["rush.mov", "rush-montage"], planche: true }).stade, "planche");
  assert.equal(stade(c, { dossier: true, script: "sha256:x", face: ["rush.mov", "rush-montage"], planche: true, essais_faits: true }).stade, "monte");
  assert.equal(stade(c, { dossier: true, script: "sha256:x", face: ["rush.mov", "rush-monte.mp4"], planche: true, retouche: true, essais_faits: true }).stade, "planche");
});

test("plan de tournage : les essais de la prise face, avec le cadrage de chaque accroche lu dans le brief", () => {
  const { config } = preparer();
  const e = essaisDeLaPrise(config, SLUG, {
    accroches: [{ version: "v2", n: 3, texte: "Trois clients sur dix lâchent." }, { version: "v3", n: 2, texte: "Arrête." }, { version: "v9", texte: "" }],
    fins: [{ id: "fin-essai", texte: "Abonne-toi." }, { id: "fin-normale", texte: "Commente TABLEUR." }, { id: "autre", texte: "x" }] });
  assert.deepEqual(e, {
    accroches: [{ version: "v2", n: 3, texte: "Trois clients sur dix lâchent.", cadrage: "plan large" }, { version: "v3", n: 2, texte: "Arrête.", cadrage: "plan de côté" }],
    fins: [{ id: "fin-essai", texte: "Abonne-toi." }, { id: "fin-normale", texte: "Commente TABLEUR." }],
    cadrage_v1: "plan serré" });
});

test("le rush sert au test jusqu'à la gagnante programmée (ou au reel normal posté) ; rien chez le témoin éteint", () => {
  const { m, config } = preparer();
  assert.equal(rushUtileAuTest(config, SLUG), false, "pas encore de maître à versions");
  maitre(m, "versions-etat-tout-fait.json");
  assert.equal(rushUtileAuTest(config, SLUG), true, "essais faits, test pas fini");
  m.json(`depot/publications/essais/${SLUG}.json`, fixture("essais-verdict-net.json"));
  assert.equal(rushUtileAuTest(config, SLUG), true, "verdict posé, gagnante pas encore programmée");
  m.json(`depot/publications/essais/${SLUG}.json`, fixture("essais-normale-programmee.json"));
  assert.equal(rushUtileAuTest(config, SLUG), false, "gagnante programmée");
  fs.rmSync(path.join(m.racine, "depot", "publications", "essais", `${SLUG}.json`));
  assert.equal(rushUtileAuTest(config, SLUG), true);
  m.json("depot/publications/registre.json", { version: 1, publications: { [SLUG]: { type: "reel", statut: "programmé",
    plateformes: { instagram: { statut: "programmé", zernio_post: "x", prevu_le: "2026-12-23 18:30" } } } } });
  assert.equal(rushUtileAuTest(config, SLUG), false, "choisi en reel normal et programmé");
  const t = preparer({ reglage: false });
  maitre(t.m, "versions-etat-tout-fait.json");
  assert.equal(rushUtileAuTest(t.config, SLUG), false);
});

// Le corps commun d'un brief à versions (onglet Brief, 19/12) : le texte complet sans sa première ligne (l'accroche de V1),
// confirmé par corps_debut ; cherché plus loin sinon ; null en levier « tout » ou introuvable.
test("corpsDesVersions : le corps commun pour assembler le script d'une version", async () => {
  const { corpsDesVersions } = await import("../versions.mjs");
  for (const nom of ["brief-lire-face.json", "brief-lire-plans-texte.json"]) {
    const b = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "..", "tests-communs", "test-accroches", nom), "utf8"));
    const c = corpsDesVersions(b.texte, b.versions);
    assert.ok(c && c.replace(/\s+/g, " ").startsWith(b.versions.corps_debut.replace(/\s+/g, " ")), nom);
    assert.ok(!c.includes(b.versions.liste[0].texte), `${nom} : sans l'accroche de V1`);
  }
  const v = { levier: "accroche-dite", corps_debut: "Le corps commence ici" };
  assert.equal(corpsDesVersions("Accroche.\n\nLe corps commence ici, et continue.\nFin du corps.", v), "Le corps commence ici, et continue.\nFin du corps.");
  assert.equal(corpsDesVersions("Accroche.\nUne ligne en trop.\nLe corps commence ici.", v), "Le corps commence ici.", "cherché plus loin");
  assert.equal(corpsDesVersions("Accroche.\nAutre chose.", v), null);
  assert.equal(corpsDesVersions("Accroche.\nLe corps.", { ...v, levier: "tout" }), null);
});
