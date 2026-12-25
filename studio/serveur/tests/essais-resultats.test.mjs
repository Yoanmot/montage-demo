// Résultats des reels d'essai à la demande (Yoan, 24/12/2026 : « dès qu'ils sont tous postés, pouvoir choisir quand on
// regarde les résultats pour poster le meilleur directement ; c'est moi qui gère le timing »).
//  - l'état : `resultats_possibles` dès que toutes les versions vivantes sont parties, puis tant que la normale n'est pas
//    programmée ; `gagnante_maintenant` quand le verdict a été demandé avant l'heure prévue ;
//  - le travail périodique : la lecture à la demande prend son verrou (jamais deux lectures en même temps) ;
//  - la route POST /api/cartes/:slug/essais/resultats de bout en bout, avec le VRAI zernio.py de Yoan derrière le faux
//    (publication/tests/faux_zernio.py : réseau, git et --envoyer coupés, chiffres donnés par FAUX_ZERNIO_ANALYTICS) ;
//  - le témoin éteint ne voit rien.
// Le vrai zernio.py : ZERNIO_REEL_YOAN, sinon le premier worktree du head of content de Yoan qui a « --tout-de-suite ».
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

const ICI = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(ICI, "../../tests-communs/test-accroches");
const PERSO = path.resolve(ICI, "../../../../../../../perso/studio-yoan");
const lire = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const REEL = process.env.ZERNIO_REEL_YOAN
  || ["hoc-depot-resultats", "hoc-depot"].map((d) => path.join(PERSO, d, "outils", "zernio.py")).find((f) => /--tout-de-suite/.test(lire(f)));
const SAUTER = REEL ? false : "zernio.py avec les résultats à la demande introuvable";
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n), "utf8"));
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

// Un monde avec un reel d'essai en cours : 3 versions sur 5 parties (9 h, 11 h, 13 h), la V4 à 15 h et la V5 à 17 h.
function mondeTest({ client = "temoin-accroches" } = {}) {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.ecrire("depot/outils/brief.py", '"""Outil du brief. VERSIONS_ESSAI."""\n');
  const mac = path.join(m.racine, "copie-mac");
  fs.mkdirSync(path.join(mac, "outils"), { recursive: true });
  fs.copyFileSync(path.resolve(ICI, "../../publication/tests/faux_zernio.py"), path.join(mac, "outils", "zernio.py"));
  if (REEL) {
    const hoc = path.dirname(path.dirname(REEL));
    for (const f of ["commun.py", "liaison.py"]) fs.copyFileSync(path.join(hoc, "outils", f), path.join(mac, "outils", f));
    fs.copyFileSync(path.join(hoc, "client.json"), path.join(mac, "client.json"));
    // Le mot du faux (TEST_ACCROCHES) : le vrai le porte, le faux le dit aussi pour que la fonction s'allume.
    fs.appendFileSync(path.join(mac, "outils", "zernio.py"), "\n# TEST_ACCROCHES (faux des tests du studio)\n");
  }
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients" });
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const vj = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(vj.versions)) delete v.a_jour;
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, vj);
  const config = { ...m.config, client: chargerClient({ id: client }) };
  const essais = (d) => { for (const b of ["depot", "copie-mac"]) m.json(`${b}/publications/essais/${SLUG}.json`, d); };
  const fichier = () => {
    const ds = ["depot", "copie-mac"].map((b) => JSON.parse(lire(path.join(m.racine, b, "publications", "essais", `${SLUG}.json`)) || "null")).filter(Boolean);
    return ds.sort((a, b) => String(b.maj_le || "").localeCompare(String(a.maj_le || "")))[0];
  };
  const registre = (pub) => { for (const b of ["depot", "copie-mac"]) m.json(`${b}/publications/registre.json`, { version: 1, publications: pub }); };
  return { m, config, essais, fichier, registre, mac };
}

const ids = Object.fromEntries(fixture("essais-en-test-3-sur-5.json").versions.map((v) => [v.id, v.zernio_post]));
// Les chiffres d'une version (réponse de GET /v1/analytics?postId=), publiée à `pub` (UTC).
const chiffres = (pub, last, vues, skip, temps = 9000) => ({ _id: "x", platform: "instagram", publishedAt: pub,
  platformPostUrl: "https://www.instagram.com/reel/x/",
  analytics: { views: vues, reach: vues - 50, likes: 3, comments: 0, shares: 1, saves: 2, reelsSkipRate: skip, igReelsAvgWatchTime: temps,
    videoDurationSeconds: 31, lastUpdated: last } });
const PUB = { v1: "2026-12-21T08:00:00.000Z", v2: "2026-12-21T10:00:00.000Z", v3: "2026-12-21T12:00:00.000Z", v4: "2026-12-21T14:00:00.000Z", v5: "2026-12-21T16:00:00.000Z" };
function analytics(m, par) {
  const f = path.join(m.racine, "analytics.json");
  fs.writeFileSync(f, JSON.stringify(Object.fromEntries(Object.entries(par).map(([k, v]) => [ids[k], chiffres(PUB[k], ...v)]))));
  return f;
}
const TOT = { v1: ["2026-12-21T16:05:00Z", 900, 50], v2: ["2026-12-21T16:05:00Z", 700, 52], v3: ["2026-12-21T16:05:00Z", 650, 40],
  v4: ["2026-12-21T16:05:00Z", 300, 55], v5: ["2026-12-21T16:05:00Z", 200, 58] };

test("état : les résultats se demandent dès que tout est parti, puis se relisent tant que la normale n'est pas programmée", () => {
  const { config, essais, registre } = mondeTest();
  const d = fixture("essais-en-test-3-sur-5.json");
  essais(d);
  let t = testDe(config, SLUG, new Date("2026-12-21T14:00:00+01:00"));
  assert.deepEqual([t.etape, t.resultats_possibles], ["en_test", false]);
  assert.equal("resultats_possibles" in carteTest(config, SLUG, new Date("2026-12-21T14:00:00+01:00")), false, "posé seulement quand il sert");
  // 17 h 10 : la V5 (17 h) a son heure passée, même si sa sortie n'est pas encore relue.
  t = testDe(config, SLUG, new Date("2026-12-21T17:10:00+01:00"));
  assert.deepEqual([t.etape, t.resultats_possibles], ["en_test", true]);
  assert.equal(carteTest(config, SLUG, new Date("2026-12-21T17:10:00+01:00")).resultats_possibles, true);
  // Une version annulée ne retient rien.
  essais({ ...d, versions: d.versions.map((v) => (v.id === "v5" ? { ...v, statut: "annulé" } : v)) });
  assert.equal(testDe(config, SLUG, new Date("2026-12-21T15:10:00+01:00")).resultats_possibles, true);
  // Verdict demandé tôt : la gagnante se poste tout de suite.
  const v = fixture("essais-verdict-net.json");
  essais({ ...v, verdict: { ...v.verdict, a_la_demande: true, tot: true, ages_h: [0.2, 8.1], sans_chiffres: [] } });
  t = testDe(config, SLUG, new Date("2026-12-21T17:12:00+01:00"));
  assert.deepEqual([t.etape, t.resultats_possibles, t.gagnante_maintenant, t.verdict.a_la_demande, t.verdict.tot], ["resultat", true, true, true, true]);
  const c = carteTest(config, SLUG, new Date("2026-12-21T17:12:00+01:00"));
  assert.deepEqual([c.gagnante_maintenant, c.verdict.a_la_demande, c.verdict.ages_h], [true, true, [0.2, 8.1]]);
  // Verdict automatique (à 24 h) : rien de neuf dans le résumé de la carte, sauf la relecture possible.
  essais(v);
  t = testDe(config, SLUG, new Date("2026-12-22T17:40:00+01:00"));
  assert.deepEqual([t.resultats_possibles, t.gagnante_maintenant, "a_la_demande" in t.verdict], [true, false, false]);
  // La normale au registre (programmée) : plus de relecture.
  registre({ [SLUG]: { type: "reel", plateformes: { instagram: { statut: "programmé", zernio_post: "6aa000000000000000000001" } } } });
  t = testDe(config, SLUG, new Date("2026-12-22T17:40:00+01:00"));
  assert.deepEqual([t.etape, t.resultats_possibles, t.normale.programmee], ["gagnante_postee", undefined, true], "la gagnante postée quitte « Résultat prêt » (25/12/2026)");
  // Une entrée du registre enregistrée AVANT le verdict (post d'avant le test) ne compte pas.
  registre({ [SLUG]: { type: "reel", enregistre_le: "2026-12-01T10:00:00+01:00", plateformes: { instagram: { statut: "publié" } } } });
  t = testDe(config, SLUG, new Date("2026-12-22T17:40:00+01:00"));
  assert.equal(t.etape, "resultat");
  // Enregistrée après le verdict, avec son heure prévue.
  registre({ [SLUG]: { type: "reel", enregistre_le: "2099-01-01T10:00:00+01:00", prevu_le: "2099-01-02 18:30", plateformes: { instagram: { statut: "programmé" } } } });
  t = testDe(config, SLUG, new Date("2026-12-22T17:40:00+01:00"));
  assert.deepEqual([t.etape, t.normale.quand], ["gagnante_postee", "2099-01-02 18:30"]);
});

test("job : la lecture à la demande attend le passage en cours (même verrou), puis relevé et verdict tout de suite", async () => {
  const { config, essais } = mondeTest();
  essais(fixture("essais-en-test-3-sur-5.json"));
  const appels = [];
  let enVol = 0, maxEnVol = 0;
  const job = new JobTestAccroches({ config, journal: () => {}, maintenant: () => new Date("2026-12-21T17:10:00+01:00"),
    zernio: async (args) => {
      enVol++; maxEnVol = Math.max(maxEnVol, enVol); appels.push(args);
      await new Promise((r) => setTimeout(r, 30));
      enVol--;
      if (args[0] === "essais-verdict") return { code: 0, sortie: "VERDICT La V3 garde 60 % des gens.\nOK gagnante=v3 net=oui tout_de_suite tot=oui" };
      return { code: 0, sortie: "OK releves=5/5" };
    },
    versions: async () => ({ code: 0, sortie: "OK" }) });
  const periodique = job.verifier();
  const r = await job.resultats(SLUG);
  await periodique;
  assert.equal(maxEnVol, 1, "jamais deux lectures en même temps");
  assert.deepEqual(appels.map((a) => [a[0], a.includes("--tout-de-suite")]), [["essais-releve", false], ["essais-releve", true], ["essais-verdict", true]]);
  const v = appels[2];
  for (const [k, x] of [["--prevu", "2026-12-22 17:30"], ["--heure", "17:30"], ["--ecart-reste", "5"], ["--vues-min", "150"]]) assert.equal(v[v.indexOf(k) + 1], x, k);
  assert.deepEqual([r.ok, r.gagnante, r.phrase], [true, "v3", "La V3 garde 60 % des gens."]);
  // Refus de l'outil : un message clair, rien n'est dit prêt.
  const refus = new JobTestAccroches({ config, journal: () => {}, maintenant: () => new Date(),
    zernio: async () => ({ code: 2, sortie: "ESSAI v5 programmé\nBLOQUE PAS_TOUS_PARTIS v4,v5" }), versions: async () => ({ code: 0 }) });
  const x = await refus.resultats(SLUG);
  assert.deepEqual([x.ok, x.erreur], [false, "PAS_TOUS_PARTIS"]);
  assert.equal(x.message, "Les versions V4 et V5 ne sont pas encore sorties sur Instagram : réessaie dans quelques minutes. Rien n'a changé.");
});

// ---------------------------------------------------------------- route (serveur), vrai zernio.py derrière le faux

function requete(port, cookie, chemin, { methode = "GET", corps } = {}) {
  return new Promise((resolve, reject) => {
    const brut = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: methode, agent: false, headers: {
      Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(methode !== "GET" ? { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { const t = Buffer.concat(morceaux).toString("utf8"); let json = null; try { json = JSON.parse(t); } catch { /* rien */ } resolve({ statut: res.statusCode, json }); });
    });
    req.on("error", reject);
    if (brut) req.write(brut);
    req.end();
  });
}

async function studio(m, client, maintenant) {
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client, ...(maintenant ? { STUDIO_MAINTENANT: maintenant } : {}) }, silencieux: true });
  nettoyages.push(() => s.arreter("fin"));
  const r = await new Promise((resolve) => http.get({ host: "127.0.0.1", port: s.config.port, path: `/?t=${s.jeton}`, agent: false }, resolve));
  r.resume();
  const cookie = r.headers["set-cookie"][0].split(";")[0];
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

test("route : refusée avant la dernière sortie ; 10 min après, verdict avec l'âge des chiffres ; relecture qui change la gagnante ; puis plus rien", { skip: SAUTER }, async () => {
  const { m, essais, fichier, registre } = mondeTest();
  essais(fixture("essais-en-test-3-sur-5.json"));
  const log = path.join(m.racine, "zernio.jsonl");
  Object.assign(process.env, { FAUX_ZERNIO_LOG: log, FAUX_ZERNIO_REEL: REEL, STUDIO_RACINE: path.join(m.racine, "racine-mac"),
    FAUX_ZERNIO_ANALYTICS: analytics(m, TOT) });
  const appels = () => lire(log).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).argv);

  let st = await studio(m, "temoin-accroches", "2026-12-21T14:00:00+01:00");
  let r = await st.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 409);
  assert.deepEqual(r.json, { erreur: "PAS_ENCORE", message: "Les résultats se lisent dès que toutes les versions sont parties. La dernière part lundi 21 décembre à 17 h." });
  assert.deepEqual(appels(), [], "rien de lu");
  await st.s.arreter("fin");

  // 17 h 10 : la V5 est partie il y a 10 min.
  st = await studio(m, "temoin-accroches", "2026-12-21T17:10:00+01:00");
  assert.equal((await st.api(`/api/cartes/${SLUG}`)).json.test_accroches.resultats_possibles, true);
  r = await st.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.equal(r.json.gagnante, "v3");
  assert.match(r.json.message, /^Résultat prêt\. .*Chiffres relevés de 6 min à 8 h après la sortie de chaque version : c'est tôt, ils peuvent encore bouger\.$/);
  const lus = appels().filter((a) => a[0].startsWith("essais"));
  assert.deepEqual(lus.map((a) => [a[0], a.includes("--tout-de-suite"), a.includes("--envoyer")]), [["essais-releve", true, false], ["essais-verdict", true, false]]);
  let f = fichier();
  assert.deepEqual([f.statut, f.normale.version, f.verdict.tot, f.verdict.ages_h, Object.keys(f.releves)], ["verdict", "n3", true, [0.1, 8.1], []]);
  let t = (await st.api(`/api/cartes/${SLUG}`)).json.test_accroches;
  assert.deepEqual([t.etape, t.resultats_possibles, t.gagnante_maintenant, t.verdict.a_la_demande], ["resultat", true, true, true]);

  // Relire les chiffres : la V2 a pris la tête, la normale suit.
  process.env.FAUX_ZERNIO_ANALYTICS = analytics(m, { ...TOT, v2: ["2026-12-21T16:08:00Z", 1400, 30] });
  r = await st.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.equal(r.json.gagnante, "v2");
  f = fichier();
  assert.deepEqual([f.verdict.gagnante, f.normale.version], ["v2", "n2"]);

  // Instagram sans aucun chiffre lisible : message clair, rien d'écrit.
  const avant = JSON.stringify(fichier());
  process.env.FAUX_ZERNIO_ANALYTICS = analytics(m, Object.fromEntries(Object.keys(TOT).map((k) => [k, ["2026-12-20T10:00:00Z", 0, 50]])));
  r = await st.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 409);
  assert.deepEqual(r.json, { ok: false, erreur: "AUCUN_CHIFFRE", message: "Instagram n'a encore aucun chiffre pour ces versions : réessaie dans un moment. Rien n'a changé." });
  assert.equal(JSON.stringify(fichier()), avant);

  // La gagnante programmée en reel normal : plus de relecture.
  registre({ [SLUG]: { type: "reel", plateformes: { instagram: { statut: "programmé", zernio_post: "6aa000000000000000000001" } } } });
  r = await st.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} });
  assert.equal(r.statut, 409);
  assert.equal(r.json.message, "Ta version gagnante est déjà programmée en reel normal : les chiffres ne se relisent plus.");
  t = (await st.api(`/api/cartes/${SLUG}`)).json.test_accroches;
  assert.deepEqual([t.etape, Boolean(t.resultats_possibles)], ["gagnante_postee", false]);
  await st.s.arreter("fin");

  // Témoin éteint : la route n'existe pas.
  const eteint = await studio(m, "temoin", "2026-12-21T17:10:00+01:00");
  assert.equal((await eteint.api(`/api/cartes/${SLUG}/essais/resultats`, { methode: "POST", corps: {} })).statut, 404);
});
