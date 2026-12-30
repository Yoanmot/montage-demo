// Le test d'accroches, lot D (19/12/2026) : l'état d'un test lu dans les fichiers (CarteDetail.test_accroches et résumé
// de la carte) à chaque étape, depuis les fixtures communes ; les routes « vue » et « annuler » ; le travail périodique
// (relevés, verdict à 17 h 30 le lendemain, fabrication de la normale gagnante) aux bornes avec STUDIO_MAINTENANT ; le
// calendrier à un seul bloc. Le témoin éteint ne voit rien de tout ça. zernio.py et versions.py sont joués par des faux.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.STUDIO_CLIENT ??= "temoin";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { testDe, carteTest, JobTestAccroches } = await import("../test-accroches.mjs");
const { construireCartes } = await import("../lecture.mjs");
const { elementsCalendrier, estPret, texteTest } = await import("../../interface/app/calendrier.js");

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, "../../tests-communs/test-accroches");
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), "utf8"));
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

// Un monde avec un reel à versions : outils qui suivent, maître fabriqué (fixture « tout fait »), brief des versions.
function mondeTest({ client = "temoin-accroches" } = {}) {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.ecrire("depot/outils/brief.py", '"""Outil du brief. VERSIONS_ESSAI."""\n');
  const log = path.join(m.racine, "zernio.jsonl");
  m.ecrire("copie-mac/outils/zernio.py", `"""Faux zernio.py des tests : TEST_ACCROCHES."""
import json, sys
open(${JSON.stringify(log)}, "a").write(json.dumps(sys.argv[1:]) + "\\n")
if sys.argv[1] == "essais-annuler":
    print("SIMULATION_OK annules=2 deja_partis=3" if "--envoyer" not in sys.argv else "OK annules=2 deja_partis=3")
`);
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients" });
  const face = path.join(m.media, SLUG, "face");
  const maitre = path.join(face, "rush-montage");
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const vj = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  vj.versions.n3 = { parties: ["a3", "corps", "fin-normale"], images: 100, empreinte: "sha256:n3", video: "../rush-monte-2.mp4",
    fabrication: { etat: "a_faire", empreinte: null, le: null, duree_s: null, erreur: null } };
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, vj);
  const config = { ...m.config, client: chargerClient({ id: client }) };
  const vues = (ids) => m.json(`Contenu/${SLUG}/face/rush-montage/versions/vues-videos.json`, { version: 1,
    videos: Object.fromEntries(ids.map((k) => [k, { le: "2026-12-20T18:00:00Z", empreinte: JSON.parse(fs.readFileSync(path.join(maitre, "versions", "versions.json"), "utf8")).versions[k].fabrication.empreinte }])) });
  const essais = (nom) => m.json(`depot/publications/essais/${SLUG}.json`, fixture(nom));
  const zernio = () => { try { return fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  return { m, config, maitre, vues, essais, zernio };
}

const LE_20 = new Date("2026-12-20T19:00:00+01:00");

test("étapes déduites des fichiers : prêt sans rien ouvrir, programmé, en test, résultat, gagnante postée ; annulé : de nouveau prêt", () => {
  const { config, vues, essais, maitre } = mondeTest();
  // Aucune vidéo ouverte : prêt quand même (22/12/2026, « ça me regarde si je n'ai pas tout regardé ») ; « ouverte »
  // reste une information par version.
  let t = testDe(config, SLUG, LE_20);
  assert.equal(t.etape, "pret");
  assert.equal(t.versions.length, 5);
  assert.ok(t.versions.every((v) => v.a_jour && !v.ouverte && /^\/api\/media\/ton-tableur-te-fait-perdre-des-clients\/face\/rush-montage\/versions\/v\d\/rush-v\d\.mp4\?v=/.test(v.video_url)));
  assert.ok(t.versions.every((v) => !("video" in v)), "aucun chemin vers la page");
  vues(["v1", "v2", "v3", "v4"]);
  t = testDe(config, SLUG, LE_20);
  assert.equal(t.etape, "pret");
  assert.deepEqual(t.versions.map((v) => v.ouverte), [true, true, true, true, false]);
  vues(["v1", "v2", "v3", "v4", "v5"]);
  assert.equal(testDe(config, SLUG, LE_20).etape, "pret");
  // Une version refabriquée (empreinte changée) n'est plus « vue », et le test reste prêt.
  const vj = JSON.parse(fs.readFileSync(path.join(maitre, "versions", "versions.json"), "utf8"));
  vj.versions.v2.fabrication.empreinte = vj.versions.v2.empreinte = "sha256:autre";
  fs.writeFileSync(path.join(maitre, "versions", "versions.json"), JSON.stringify(vj));
  t = testDe(config, SLUG, LE_20);
  assert.equal(t.etape, "pret");
  assert.equal(t.versions.find((v) => v.id === "v2").ouverte, false);
  vues(["v1", "v2", "v3", "v4", "v5"]);

  essais("essais-programme.json");
  t = testDe(config, SLUG, LE_20);
  assert.equal(t.etape, "programme");
  assert.equal(t.peut_annuler, true);
  assert.equal(t.verdict_prevu, "2026-12-22 17:30");
  essais("essais-en-test-3-sur-5.json");
  t = testDe(config, SLUG, new Date("2026-12-21T14:00:00+01:00"));
  assert.deepEqual([t.etape, t.partis, t.vivants], ["en_test", 3, 5]);
  essais("essais-verdict-net.json");
  t = testDe(config, SLUG, new Date("2026-12-22T17:31:00+01:00"));
  assert.equal(t.etape, "resultat");
  assert.deepEqual([t.verdict.gagnante, t.verdict.net, t.normale.version, t.normale.a_jour, t.gagnante_prete], ["v3", true, "n3", false, false]);
  assert.equal(t.versions.find((v) => v.id === "v3").reste, 61);
  assert.equal(t.gagnante_quand, "2026-12-22 18:30");
  // La normale gagnante faite et à jour, jamais ouverte : « Programmer la V3 en reel normal » s'allume quand même.
  const vjn = JSON.parse(fs.readFileSync(path.join(maitre, "versions", "versions.json"), "utf8"));
  vjn.versions.n3.fabrication = { etat: "faite", empreinte: "sha256:n3", le: "2026-12-22T17:40:00+01:00", duree_s: 60, erreur: null };
  fs.writeFileSync(path.join(maitre, "versions", "versions.json"), JSON.stringify(vjn));
  t = testDe(config, SLUG, new Date("2026-12-22T17:41:00+01:00"));
  assert.deepEqual([t.normale.a_jour, t.normale.ouverte, t.gagnante_prete], [true, false, true]);
  essais("essais-normale-programmee.json");
  assert.equal(testDe(config, SLUG).etape, "gagnante_postee");
  essais("essais-annule.json");
  t = testDe(config, SLUG);
  assert.equal(t.etape, "pret");
  assert.deepEqual(t.precedent, { statut: "annule", jour: "2026-12-21" });
});

test("témoin éteint : aucun état, aucune clé dans la carte ; le même monde allumé a son résumé", () => {
  const { config, m, vues } = mondeTest({ client: "temoin" });
  vues(["v1", "v2", "v3", "v4", "v5"]);
  assert.equal(testDe(config, SLUG), null);
  assert.equal(carteTest(config, SLUG), null);
  const carte = construireCartes(config, {}).find((c) => c.slug === SLUG);
  assert.equal("test_accroches" in carte, false);
  const allume = { ...m.config, client: chargerClient({ id: "temoin-accroches" }) };
  const c2 = construireCartes(allume, {}).find((c) => c.slug === SLUG);
  assert.equal(c2.test_accroches.etape, "pret");
});

test("calendrier : les essais d'un même jour en un seul bloc (22/12/2026), un test compté une fois par semaine ; pas prêt pendant le test", () => {
  const { config, essais } = mondeTest();
  essais("essais-en-test-3-sur-5.json");
  const c = { slug: SLUG, titre: "Ton tableur", format: "reel", stade: "monte", test_accroches: carteTest(config, SLUG, new Date("2026-12-21T14:00:00+01:00")) };
  assert.equal(estPret(c), false);
  const { jours, parSemaine } = elementsCalendrier({ cartes: [c], debut: "2026-12-14", fin: "2026-12-27" });
  const tout = [...jours.values()].flat();
  assert.deepEqual(tout.map((e) => [e.genre, e.cle, e.jour, e.heure, e.heure_fin, e.partis, e.parti]), [["test", `t:${SLUG}:2026-12-21`, "2026-12-21", "09:00", "17:00", 3, false]]);
  assert.deepEqual(tout[0].membres.map((m) => [m.essai, m.heure, m.texte, m.parti]), [
    ["v1", "09:00", "version 1 sur 5", true], ["v2", "11:00", "version 2 sur 5", true], ["v3", "13:00", "version 3 sur 5", true],
    ["v4", "15:00", "version 4 sur 5", false], ["v5", "17:00", "version 5 sur 5", false]]);
  assert.deepEqual(tout[0].cles, ["v1", "v2", "v3", "v4", "v5"].map((v) => `t:${SLUG}:${v}`));
  assert.equal(parSemaine.get("2026-12-21").tests, 1);
  // Un test d'avant sans heure par essai garde son bloc unique.
  const vieux = { ...c, test_accroches: { ...c.test_accroches, versions: c.test_accroches.versions.map(({ quand, ...v }) => v) } };
  const v = [...elementsCalendrier({ cartes: [vieux], debut: "2026-12-14", fin: "2026-12-27" }).jours.values()].flat();
  assert.deepEqual(v.map((e) => [e.jour, e.heure, e.texte]), [["2026-12-21", "09:00", "5 versions, 9 h à 17 h"]]);
  assert.equal(texteTest({ horaires: ["09:00", "11:00", "13:00"], n: 3 }), "3 versions, 9 h à 13 h");
  // Résultat prêt : prêt seulement quand la gagnante en reel normal est faite (ouverte ou pas).
  essais("essais-verdict-net.json");
  const r = { ...c, test_accroches: carteTest(config, SLUG) };
  assert.equal(estPret(r), false);
  assert.equal(estPret({ ...r, test_accroches: { ...r.test_accroches, gagnante_prete: true } }), true);
});

test("travail périodique : relevés avant 17 h 30, verdict à 17 h 30 le lendemain ; puis la normale gagnante se fabrique", async () => {
  const { config, essais } = mondeTest();
  essais("essais-releves-complets.json");
  const appels = [];
  const versions = [];
  const job = (quand) => new JobTestAccroches({ config, journal: () => {}, maintenant: () => new Date(quand),
    zernio: async (args) => { appels.push(args); return { code: 0, sortie: "OK" }; },
    versions: async (c, args) => { versions.push(args); return { code: 0, sortie: "OK" }; } });
  await job("2026-12-22T17:29:00+01:00").verifier();
  assert.deepEqual(appels.map((a) => a[0]), ["essais-releve"]);
  assert.ok(appels[0].includes("--pousser"));
  appels.length = 0;
  await job("2026-12-22T17:30:00+01:00").verifier();
  assert.deepEqual(appels.map((a) => a[0]), ["essais-releve", "essais-verdict"]);
  const v = appels[1];
  for (const [k, x] of [["--heure", "17:30"], ["--ecart-reste", "5"], ["--ecart-temps", "10"], ["--vues-min", "150"]]) assert.equal(v[v.indexOf(k) + 1], x, k);
  assert.equal(versions.length, 0, "pas de verdict posé dans le fichier : rien à fabriquer");
  // Verdict posé par zernio.py : la normale n3 n'est pas à jour, elle se compose puis se fabrique en fond. Rien n'est publié.
  essais("essais-verdict-net.json");
  appels.length = 0;
  await job("2026-12-22T17:40:00+01:00").verifier();
  assert.deepEqual(appels, [], "verdict posé : plus de lecture");
  assert.deepEqual(versions.map((a) => [a[0], a.slice(2).join(" ")]), [["composer", "--versions n3"], ["fabriquer", "--versions n3 --fond"]]);
  assert.ok(versions.every((a) => !a.includes("publier")));
});

// ---------------------------------------------------------------- routes (serveur)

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

async function studio(m, client, maintenant) {
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client, ...(maintenant ? { STUDIO_MAINTENANT: maintenant } : {}) }, silencieux: true });
  nettoyages.push(() => s.arreter("fin"));
  const r = await requete(s.config.port, null, `/?t=${s.jeton}`);
  const cookie = r.entetes["set-cookie"][0].split(";")[0];
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

test("routes : la lecture d'une vidéo la coche « vue » ; « Annuler le test » passe par zernio.py (simulation) ; témoin : introuvable", async () => {
  const { m, maitre, essais, zernio } = mondeTest();
  const { api, s } = await studio(m, "temoin-accroches", "2026-12-21T14:00:00+01:00");
  assert.equal((await api(`/api/cartes/${SLUG}`)).json.test_accroches.etape, "pret", "prêt sans aucune vidéo ouverte");
  for (const v of ["v1", "v2", "v3", "v4", "v5"]) assert.equal((await api(`/api/cartes/${SLUG}/essais/vue`, { methode: "POST", corps: { version: v } })).statut, 200);
  const vues = JSON.parse(fs.readFileSync(path.join(maitre, "versions", "vues-videos.json"), "utf8"));
  assert.deepEqual(Object.keys(vues.videos).sort(), ["v1", "v2", "v3", "v4", "v5"]);
  assert.equal((await api(`/api/cartes/${SLUG}`)).json.test_accroches.etape, "pret");
  assert.equal((await api(`/api/cartes/${SLUG}/essais/vue`, { methode: "POST", corps: { version: "v9" } })).statut, 404);
  assert.equal((await api(`/api/cartes/${SLUG}/essais/annuler`, { methode: "POST", corps: {} })).statut, 409, "rien à annuler");
  essais("essais-en-test-3-sur-5.json");
  const r = await api(`/api/cartes/${SLUG}/essais/annuler`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.match(r.json.message, /Simulation : en vrai, 2 versions pas encore parties seraient retirées\./);
  const a = await attendreQue(() => zernio().find((x) => x[0] === "essais-annuler"));
  assert.ok(!a.includes("--envoyer"), "simulation : rien n'est retiré");
  await s.arreter("fin");
  const eteint = await studio(m, "temoin");
  assert.equal((await eteint.api(`/api/cartes/${SLUG}/essais/vue`, { methode: "POST", corps: { version: "v1" } })).statut, 404);
  assert.equal("test_accroches" in (await eteint.api(`/api/cartes/${SLUG}`)).json, false);
});

test("suivi des reposts : rien avant 3, puis la médiane comparée à la normale des reels (les essais n'y entrent pas)", async () => {
  const { reposts } = await import("../stats.mjs");
  assert.equal(reposts({}), null);
  const d = { normale_vues: { reel: 1000 }, normale_portee: { reel: 800 }, apres_test: [{ vues: 1200, portee: 900 }, { vues: 1500, portee: 1100 }] };
  assert.equal(reposts(d).phrase, null);
  d.apres_test.push({ vues: 1800, portee: 1300 });
  const r = reposts(d);
  assert.deepEqual([r.n, r.mediane_vues, r.mediane_portee, r.normale_vues], [3, 1500, 1100, 1000]);
  assert.equal(r.phrase, `Tes 3 gagnantes reposées après un reel d'essai font 1${String.fromCharCode(0xa0)}500 vues en médiane, contre 1${String.fromCharCode(0xa0)}000 pour tes reels habituels (x1,5).`);
});
