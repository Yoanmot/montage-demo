// Le test d'accroches, lot 0 (19/12/2026) : le réglage « test_accroches » du fichier du client, lu par une seule
// fonction, et allumé seulement quand les outils du head of content suivent (VERSIONS_ESSAI dans brief.py, TEST_ACCROCHES
// dans zernio.py de la copie du Mac). Chez Yoan seul ; jamais chez Romain, son studio d'essai ni le témoin. Les stubs
// branchés ne changent rien : pas de clé dans le détail d'une carte, aucune route en plus.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

process.env.STUDIO_CLIENT ??= "temoin";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { testAccroches, testAccrochesActif, outilsTestAccroches, DEFAUTS_TEST_ACCROCHES } = await import("../test-accroches.mjs");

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
        resolve({ statut: res.statusCode, texte, json, entetes: res.headers });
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
  const r = await requete(s.config.port, null, `/?t=${s.jeton}`);
  const cookie = r.entetes["set-cookie"][0].split(";")[0];
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

// Les deux outils du head of content, avec ou sans leur mot.
function outils(m, { brief = true, zernio = true } = {}) {
  m.ecrire("depot/outils/brief.py", `"""Outil du brief.${brief ? " VERSIONS_ESSAI : section des versions d'essai." : ""}"""\n`);
  m.ecrire("copie-mac/outils/zernio.py", `"""Zernio.${zernio ? " TEST_ACCROCHES : essais, relevés, verdict." : ""}"""\n`);
}

test("fichiers de client : la clé chez Yoan seul ; absente chez Romain, son studio d'essai et le témoin ; allumée chez le témoin des accroches", () => {
  const brut = (id) => JSON.parse(fs.readFileSync(chargerClient({ id }).fichier, "utf8"));
  for (const id of ["romain", "romain-test", "temoin"]) assert.equal("test_accroches" in brut(id), false, id);
  assert.deepEqual(brut("yoan").test_accroches, {
    horaires: ["09:00", "11:00", "13:00", "15:00", "17:00"], verdict: "17:30", gagnante: "18:30", min_versions: 3, essai: "MANUAL",
    verdict_regle: { ecart_reste_points: 5, ecart_temps_pct: 10, vues_min: 150 } });
  assert.equal(brut("temoin-accroches").test_accroches, true);
  // Le témoin des accroches = le témoin + la clé, rien d'autre.
  const t = brut("temoin"); const ta = brut("temoin-accroches");
  delete ta.test_accroches; ta.id = "temoin";
  assert.deepEqual(ta, t);
});

test("testAccroches : absent ou faux = null ; vrai = défauts ; objet = ses valeurs, le reste par défaut", () => {
  const avec = (v) => ({ client: { test_accroches: v } });
  assert.equal(testAccroches({ client: {} }), null);
  assert.equal(testAccroches(avec(false)), null);
  assert.equal(testAccroches(avec(null)), null);
  assert.equal(testAccroches(null), null);
  assert.deepEqual(testAccroches(avec(true)), JSON.parse(JSON.stringify(DEFAUTS_TEST_ACCROCHES)));
  assert.deepEqual(testAccroches({ client: chargerClient({ id: "yoan" }) }), JSON.parse(JSON.stringify(DEFAUTS_TEST_ACCROCHES)));
  const r = testAccroches(avec({ horaires: ["13:00", "09:00", "11:00"], verdict_regle: { vues_min: 100 }, essai: "SS_PERFORMANCE" }));
  assert.deepEqual(r.horaires, ["09:00", "11:00", "13:00"]);
  assert.deepEqual(r.verdict_regle, { ecart_reste_points: 5, ecart_temps_pct: 10, vues_min: 100 });
  assert.equal(r.essai, "SS_PERFORMANCE");
  // Valeurs illisibles : le défaut, jamais une erreur.
  const f = testAccroches(avec({ horaires: ["9h"], verdict: "25:00", min_versions: 7, essai: "AUTRE", verdict_regle: "x" }));
  assert.deepEqual(f, JSON.parse(JSON.stringify(DEFAUTS_TEST_ACCROCHES)));
  // Le défaut n'est jamais modifié par un appel.
  testAccroches(avec(true)).horaires.push("19:00");
  assert.equal(DEFAUTS_TEST_ACCROCHES.horaires.length, 5);
});

test("allumage : le réglage ET les deux mots dans les outils (copie de travail et copie du Mac) ; sinon null", () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const config = { ...m.config, client: { test_accroches: true } };
  assert.equal(outilsTestAccroches(config), false, "aucun outil");
  outils(m, { brief: true, zernio: false });
  assert.equal(testAccrochesActif(config), null, "zernio.py sans son mot");
  outils(m, { brief: false, zernio: true });
  assert.equal(testAccrochesActif(config), null, "brief.py sans son mot");
  outils(m);
  assert.deepEqual(testAccrochesActif(config), testAccroches(config));
  // La config de la publication (depot_hoc, depot_mac) se lit pareil.
  assert.equal(outilsTestAccroches({ depot_hoc: m.config.depot, depot_mac: m.config.depotMac }), true);
  assert.equal(testAccrochesActif({ ...m.config, client: {} }), null, "outils là, réglage absent");
});

test("serveur : /api/etat dit le réglage chez le témoin des accroches outillé, null ailleurs ; rien de neuf dans une carte ni dans les routes", async () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.contenu("un-reel", { titre: "Un reel" });
  outils(m);
  const allume = await studio(m, "temoin-accroches");
  assert.deepEqual((await allume.api("/api/etat")).json.config.test_accroches, JSON.parse(JSON.stringify(DEFAUTS_TEST_ACCROCHES)));
  await allume.s.arreter("fin");
  const eteint = await studio(m, "temoin");
  assert.equal((await eteint.api("/api/etat")).json.config.test_accroches, null);
  const d = (await eteint.api("/api/cartes/un-reel")).json;
  assert.equal(d.slug, "un-reel");
  assert.equal("versions" in d, false);
  assert.equal("test_accroches" in d, false);
  // Les routes des lots C et D ne répondent pas encore : chemin habituel (introuvable).
  assert.equal((await eteint.api("/api/cartes/un-reel/versions/fabriquer", { methode: "POST", corps: {} })).statut, 404);
  assert.equal((await eteint.api("/api/cartes/un-reel/essais/vue", { methode: "POST", corps: { version: "v1" } })).statut, 404);
  await eteint.s.arreter("fin");
  // Sans les mots dans les outils, même le client réglé reste éteint.
  fs.writeFileSync(path.join(m.depot, "outils", "brief.py"), "\"\"\"Outil du brief.\"\"\"\n");
  const sans = await studio(m, "temoin-accroches");
  assert.equal((await sans.api("/api/etat")).json.config.test_accroches, null);
});
