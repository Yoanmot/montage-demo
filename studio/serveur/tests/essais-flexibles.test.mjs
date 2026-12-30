// Essais à leur propre jour et heure, et « Vidéo finale » à versions (studio de Yoan, 22/12/2026). Éprouvé ici, sans
// navigateur (les parcours cliqués sont dans essais-flexibles-clic.test.mjs) :
//   - le verdict tombe quand le dernier essai a ses 24 h (plus le lendemain du jour du test à 17 h 30), la gagnante est
//     proposée à 18 h 30 au moins une heure après ; aux horaires par défaut, rien ne change ;
//   - le travail périodique attend ce moment pour demander le verdict, et donne à zernio.py une heure qu'il accepte ;
//   - le calendrier montre chaque essai à son jour et à son heure ;
//   - « Télécharger » d'une version (« <titre> - essai 2.mp4 »), chez un client qui a le test seulement ; le témoin
//     télécharge comme avant ;
//   - le fichier « Vidéo finale » existe dès que les essais sont faits, même avant le reel normal.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.STUDIO_CLIENT ??= "temoin";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { testDe, carteTest, JobTestAccroches } = await import("../test-accroches.mjs");
const { construireCartes } = await import("../lecture.mjs");
const { elementsCalendrier } = await import("../../interface/app/calendrier.js");

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, "../../tests-communs/test-accroches");
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), "utf8"));
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function mondeTest({ client = "temoin-accroches" } = {}) {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.ecrire("depot/outils/brief.py", '"""Outil du brief. VERSIONS_ESSAI."""\n');
  m.ecrire("copie-mac/outils/zernio.py", '"""Faux zernio.py des tests : TEST_ACCROCHES."""\n');
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients" });
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const vj = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, vj);
  const config = { ...m.config, client: chargerClient({ id: client }) };
  // Le test programmé, chaque essai à l'heure donnée (« AAAA-MM-JJ HH:MM »).
  const essais = (nom, quands = null, change = {}) => {
    const d = fixture(nom);
    if (quands) d.versions = d.versions.map((v, i) => ({ ...v, quand: quands[i] }));
    m.json(`depot/publications/essais/${SLUG}.json`, { ...d, ...change });
  };
  return { m, config, essais, maitre: path.join(m.media, SLUG, "face", "rush-montage") };
}

// Trois jours : lundi 21 à 9 h, mardi 22 à 11 h, mercredi 23 à 20 h (et deux le lundi).
const ETALES = ["2026-12-21 09:00", "2026-12-21 13:00", "2026-12-22 11:00", "2026-12-21 15:00", "2026-12-23 20:00"];

test("heures du test : verdict 24 h 30 après le dernier essai, gagnante à 18 h 30 au moins une heure après ; horaires par défaut inchangés", async () => {
  const { heuresDuTest, ecartsReglage, erreurQuandEssai } = await import("../../interface/app/essais-heures.js");
  const e = ecartsReglage({ horaires: ["09:00", "11:00", "13:00", "15:00", "17:00"], verdict: "17:30", gagnante: "18:30" });
  assert.deepEqual(e, { verdict_apres_min: 24 * 60 + 30, gagnante_apres_min: 60, gagnante: "18:30" });
  const defaut = heuresDuTest(["2026-12-21 09:00", "2026-12-21 11:00", "2026-12-21 13:00", "2026-12-21 15:00", "2026-12-21 17:00"], e);
  assert.deepEqual(defaut, { premier: "2026-12-21 09:00", dernier: "2026-12-21 17:00", jour: "2026-12-21", verdict: "2026-12-22 17:30", gagnante: "2026-12-22 18:30" });
  // Étalés sur trois jours, le dernier à 20 h : verdict jeudi 20 h 30, gagnante vendredi 18 h 30 (jeudi 18 h 30 est avant).
  assert.deepEqual(heuresDuTest(ETALES, e), { premier: "2026-12-21 09:00", dernier: "2026-12-23 20:00", jour: "2026-12-21", verdict: "2026-12-24 20:30", gagnante: "2026-12-25 18:30" });
  // Trois essais aux horaires du réglage (9 h, 11 h, 13 h) : verdict le lendemain à 13 h 30.
  assert.equal(heuresDuTest(["2026-12-21 09:00", "2026-12-21 11:00", "2026-12-21 13:00"], e).verdict, "2026-12-22 13:30");
  // Changement d'heure (29 mars 2026) : 24 h de vraie durée.
  assert.equal(heuresDuTest(["2026-03-28 17:00"], e).verdict, "2026-03-29 18:30");
  assert.equal(erreurQuandEssai("2026-12-21 09:05", new Date("2026-12-21T09:00:00+01:00").getTime()), "Cette heure est passée, ou dans moins de 10 minutes : choisis plus tard.");
  assert.equal(erreurQuandEssai("2026-12-21 09:10", new Date("2026-12-21T09:00:00+01:00").getTime()), null);
  assert.equal(erreurQuandEssai("2026-12-21", Date.now()), "Choisis le jour et l'heure de cette version.");
});

test("état du test : verdict et gagnante à partir du dernier essai ; un essai refusé ne retarde rien", () => {
  const { config, essais } = mondeTest();
  essais("essais-programme.json", ETALES);
  let t = testDe(config, SLUG, new Date("2026-12-20T19:00:00+01:00"));
  assert.equal(t.etape, "programme");
  assert.equal(t.verdict_prevu, "2026-12-24 20:30");
  assert.equal(carteTest(config, SLUG, new Date("2026-12-20T19:00:00+01:00")).verdict_prevu, "2026-12-24 20:30");
  // Le dernier essai refusé par Instagram : le verdict suit le dernier qui part (mardi 11 h).
  const d = fixture("essais-programme.json");
  d.versions = d.versions.map((v, i) => ({ ...v, quand: ETALES[i], ...(i === 4 ? { statut: "failed" } : {}) }));
  essais("essais-programme.json", null, { versions: d.versions });
  assert.equal(testDe(config, SLUG, new Date("2026-12-20T19:00:00+01:00")).verdict_prevu, "2026-12-23 11:30");
  // Verdict posé : la gagnante est proposée au premier 18 h 30 à plus d'une heure du verdict.
  essais("essais-verdict-net.json", ETALES);
  t = testDe(config, SLUG, new Date("2026-12-24T21:00:00+01:00"));
  assert.equal(t.etape, "resultat");
  assert.equal(t.gagnante_quand, "2026-12-25 18:30");
});

test("travail périodique : pas de verdict avant les 24 h 30 du dernier essai ; à l'heure, zernio.py reçoit cette heure-là", async () => {
  const { config, essais } = mondeTest();
  essais("essais-releves-complets.json", ETALES);
  const appels = [];
  const job = (quand) => new JobTestAccroches({ config, journal: () => {}, maintenant: () => new Date(quand),
    zernio: async (args) => { appels.push(args); return { code: 0, sortie: "OK" }; }, versions: async () => ({ code: 0, sortie: "OK" }) });
  // L'ancien moment (lendemain du premier jour à 17 h 30), puis une minute avant le nouveau : relevés seulement.
  for (const q of ["2026-12-22T17:30:00+01:00", "2026-12-24T20:29:00+01:00"]) {
    appels.length = 0;
    await job(q).verifier();
    assert.deepEqual(appels.map((a) => a[0]), ["essais-releve"], q);
  }
  appels.length = 0;
  await job("2026-12-24T20:30:00+01:00").verifier();
  assert.deepEqual(appels.map((a) => a[0]), ["essais-releve", "essais-verdict"]);
  // zernio.py refuse avant « --heure » le lendemain du jour du test (21) : 20:30 le 22 est avant le 24 à 20 h 30, il accepte.
  assert.equal(appels[1][appels[1].indexOf("--heure") + 1], "20:30");
});

test("calendrier : chaque essai à son jour et à son heure, un bloc par jour (22/12/2026), un test compté une fois par semaine", () => {
  const { config, essais } = mondeTest();
  essais("essais-programme.json", ETALES);
  const c = { slug: SLUG, titre: "Ton tableur", format: "reel", stade: "monte", test_accroches: carteTest(config, SLUG, new Date("2026-12-20T19:00:00+01:00")) };
  const { jours, parSemaine } = elementsCalendrier({ cartes: [c], debut: "2026-12-21", fin: "2026-12-27" });
  assert.deepEqual([...jours.entries()].map(([j, l]) => [j, l.map((e) => `${e.heure}-${e.heure_fin} ${e.membres.map((m) => m.texte).join(", ")}`)]), [
    ["2026-12-21", ["09:00-15:00 version 1 sur 5, version 2 sur 5, version 4 sur 5"]],
    ["2026-12-22", ["11:00-11:00 version 3 sur 5"]],
    ["2026-12-23", ["20:00-20:00 version 5 sur 5"]]]);
  assert.equal(parSemaine.get("2026-12-21").tests, 1);
});

// ---------------------------------------------------------------- « Vidéo finale » (serveur)

function requete(port, cookie, chemin, { methode = "GET", corps } = {}) {
  return new Promise((resolve, reject) => {
    const brut = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: methode, agent: false, headers: {
      Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(methode !== "GET" ? { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { const t = Buffer.concat(morceaux).toString("utf8"); let json = null; try { json = JSON.parse(t); } catch { /* rien */ } resolve({ statut: res.statusCode, json, entetes: res.headers }); });
    });
    req.on("error", reject);
    if (brut) req.write(brut);
    req.end();
  });
}
async function studio(m, client) {
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client, STUDIO_SANS_FINDER: "1" }, silencieux: true });
  nettoyages.push(() => s.arreter("fin"));
  const r = await requete(s.config.port, null, `/?t=${s.jeton}`);
  const cookie = r.entetes["set-cookie"][0].split(";")[0];
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

test("Télécharger une version : « <titre> - essai 2.mp4 », la vidéo de cette version seule ; témoin : la vidéo montée, comme avant", async () => {
  const { m, maitre } = mondeTest();
  for (let i = 1; i <= 5; i++) m.ecrire(`Contenu/${SLUG}/face/rush-montage/versions/v${i}/rush-v${i}.mp4`, `video essai ${i}`);
  m.ecrire(`Contenu/${SLUG}/face/rush-monte.mp4`, "video normale");
  const dl = path.join(m.maison, "Downloads");
  const { api, s } = await studio(m, "temoin-accroches");
  let r = await api(`/api/cartes/${SLUG}/telecharger`, { methode: "POST", corps: { version: "v2" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.equal(r.json.nom, "Ton tableur te fait perdre des clients - essai 2.mp4");
  assert.equal(fs.readFileSync(path.join(dl, r.json.nom), "utf8"), "video essai 2");
  r = await api(`/api/cartes/${SLUG}/telecharger`, { methode: "POST", corps: { version: "n1" } });
  assert.equal(r.json.nom, "Ton tableur te fait perdre des clients - reel normal.mp4");
  assert.equal(fs.readFileSync(path.join(dl, r.json.nom), "utf8"), "video normale");
  // Une version pas à jour (refabriquée depuis) ne se télécharge pas ; une version inconnue non plus.
  const vj = JSON.parse(fs.readFileSync(path.join(maitre, "versions", "versions.json"), "utf8"));
  vj.versions.v3.empreinte = "sha256:changee";
  fs.writeFileSync(path.join(maitre, "versions", "versions.json"), JSON.stringify(vj));
  assert.equal((await api(`/api/cartes/${SLUG}/telecharger`, { methode: "POST", corps: { version: "v3" } })).statut, 404);
  assert.equal((await api(`/api/cartes/${SLUG}/telecharger`, { methode: "POST", corps: { version: "../x" } })).statut, 404);
  await s.arreter("fin");
  // Témoin (sans le test d'accroches) : la version demandée est ignorée, la vidéo montée part comme avant.
  const t = await studio(m, "temoin");
  r = await t.api(`/api/cartes/${SLUG}/telecharger`, { methode: "POST", corps: { version: "v2" } });
  assert.equal(r.statut, 200);
  assert.equal(r.json.nom, `${SLUG}.mp4`);
  assert.equal(fs.readFileSync(path.join(dl, r.json.nom), "utf8"), "video normale");
});

test("fichier « Vidéo finale » : présent dès que les essais sont faits, même sans reel normal ; jamais chez le témoin", () => {
  const { m, config } = mondeTest();
  const vj = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  vj.versions.n1.fabrication = { etat: "en_file", empreinte: null, le: null, duree_s: null, erreur: null };
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, vj);
  m.ecrire(`Contenu/${SLUG}/face/rush.mov`, "rush");
  const carte = (cfg) => construireCartes(cfg, {}).find((c) => c.slug === SLUG);
  assert.ok(carte(config).fichiers.includes("video"), JSON.stringify(carte(config).fichiers));
  const temoin = { ...m.config, client: chargerClient({ id: "temoin" }) };
  assert.ok(!carte(temoin).fichiers.includes("video"));
});
