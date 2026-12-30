// Le brief retouché par partie (studio de Yoan, 28/12/2026 : « séparer le hook du corps et du CTA », « les plans à
// tourner, c'est un texte bizarre ») : une ligne de plan lue en champs et réécrite au même format (plan-ligne.js), la
// route du brief qui passe accroche, corps et fins à l'outil du head of content, et `parties` posé seulement quand
// l'outil le sait (un dépôt sans PARTIES, comme celui de Romain : réponse inchangée).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { demarrer } from "../studio.mjs";
import { monde } from "./aide.mjs";
import { briefDe } from "../lecture.mjs";
import { plansDuScript } from "../../rangement/lib/galerie.mjs";
import { lirePlan, ecrirePlan, remplacerPlan } from "../../interface/app/plan-ligne.js";

// ---------------------------------------------------------------- une ligne de plan en champs

const FORMES = [
  "Vidéo, 9 s : ton écran, un mail vide ; serré sur l'écran, à la verticale. Pour « Ta phrase d'ouverture ».",
  "Vidéo, 6 s : tes mains sur le clavier ; à la verticale. Pour « Seules limites pour l'instant » et la fin.",
  "Vidéo, ≈75 s : toi à gauche du cadre, tu dis toutes les lignes [à gauche] ; plan taille. Pour toutes les lignes « [à gauche] ».",
  "Vidéo, 45 s, en une seule prise sans couper : ton écran filmé au téléphone. Pour tout le texte, de « Le style » à la fin.",
  "Vidéo, 11 s : toi à ton bureau, sans parler ; plan large. Pour tout le texte à l'écran.",
  "Photo : la page d'un outil, la « zone sûre » au milieu. Pour « Il repère d'abord le choix le plus moyen ».",
  "Photo : une capture de ton site.",
  "Vidéo, 4,5 s : ton bol. Pour « Pour commencer, tu verses »",
];

test("plan : chaque forme du brief se lit en champs et se réécrit à l'identique", () => {
  for (const l of FORMES) {
    const p = lirePlan(l);
    assert.ok(p, l);
    assert.equal(ecrirePlan(p, { type: p.type, duree: p.duree, voit: p.voit, pour: p.pour ?? "" }), l);
  }
  const p = lirePlan(FORMES[0]);
  assert.deepEqual([p.type, p.duree, p.voit, p.pour], ["video", 9, "ton écran, un mail vide ; serré sur l'écran, à la verticale", "Ta phrase d'ouverture"]);
  assert.deepEqual([lirePlan(FORMES[5]).type, lirePlan(FORMES[5]).duree], ["photo", null]);
  assert.equal(lirePlan(FORMES[7]).pour, "Pour commencer, tu verses", "un « Pour » dans la phrase reste dans la phrase");
  // Ce que ces champs ne savent pas réécrire tel quel : retouché en entier (null).
  assert.equal(lirePlan("Vidéo, 8 à 10 s : toi chez toi. Pour « x »."), null);
  assert.equal(lirePlan("Une note qui n'est pas un plan"), null);
});

test("plan : champs changés, la ligne garde le format que lisent l'outil, le tournage et la Galerie", () => {
  const p = lirePlan(FORMES[0]);
  let l = ecrirePlan(p, { type: "video", duree: "12", voit: "ton écran, un mail qui s'écrit seul ; serré", pour: "Une autre phrase" });
  assert.equal(l, "Vidéo, 12 s : ton écran, un mail qui s'écrit seul ; serré. Pour « Une autre phrase ».");
  const lu = plansDuScript(`## Plans à tourner\n- ${l}\n`)[0];
  assert.deepEqual([lu.type, lu.duree_s, lu.phrase], ["b-roll", 12, "Une autre phrase"]);
  // Durée avec virgule, en photo (plus de durée), guillemets tapés par Yoan pas doublés.
  assert.equal(ecrirePlan(p, { type: "video", duree: "7,5", voit: p.voit, pour: p.pour }).split(" : ")[0], "Vidéo, 7,5 s");
  l = ecrirePlan(p, { type: "photo", duree: "9", voit: "une capture du mail", pour: "« Ta phrase »" });
  assert.equal(l, "Photo : une capture du mail. Pour « Ta phrase ».");
  assert.equal(plansDuScript(`## Plans à tourner\n- ${l}\n`)[0].type, "photo");
  // « ≈ » et « en une seule prise » : gardés tant que la durée ne change pas ; le reste après la durée reste.
  const q = lirePlan(FORMES[3]);
  assert.equal(ecrirePlan(q, { type: "video", duree: "50", voit: q.voit, pour: q.pour }).split(" : ")[0], "Vidéo, 50 s, en une seule prise sans couper");
  const r = lirePlan(FORMES[2]);
  assert.equal(ecrirePlan(r, { type: "video", duree: "60", voit: r.voit, pour: r.pour }).split(" : ")[0], "Vidéo, 60 s");
  assert.equal(ecrirePlan(r, { type: "video", duree: "75", voit: r.voit, pour: r.pour }), FORMES[2]);
  // Une phrase retirée : plus de « Pour ».
  assert.equal(ecrirePlan(p, { type: "video", duree: "9", voit: "toi", pour: "  " }), "Vidéo, 9 s : toi.");
  // Refus, avec une phrase pour Yoan.
  assert.match(ecrirePlan(p, { type: "video", duree: "", voit: "toi", pour: "" }).erreur, /durée/);
  assert.match(ecrirePlan(p, { type: "video", duree: "0", voit: "toi", pour: "" }).erreur, /durée/);
  assert.match(ecrirePlan(p, { type: "video", duree: "9", voit: " ", pour: "" }).erreur, /ce qu'on voit/);
  assert.match(ecrirePlan(lirePlan(FORMES[6]), { type: "video", duree: "", voit: "toi", pour: "" }).erreur, /durée/, "une photo passée en vidéo demande sa durée");
});

test("plan : remplacé dans la section, tiret et autres lignes gardés ; null s'il n'y est plus", () => {
  const corps = `- ${FORMES[0]}\n\n* ${FORMES[5]}\nUne note`;
  assert.equal(remplacerPlan(corps, FORMES[5], "Photo : autre."), `- ${FORMES[0]}\n\n* Photo : autre.\nUne note`);
  assert.equal(remplacerPlan(corps, "Vidéo, 1 s : absent.", "x"), null);
});

// ---------------------------------------------------------------- la route du brief

const SLUG = "ton-tableur";
let m, s, port, cookie;
const FAUX = (marque) => `#!/usr/bin/env python3
"""Faux brief.py. ${marque}"""
import json, os, sys
entree = None
if "--depuis" in sys.argv:
    entree = json.load(open(sys.argv[sys.argv.index("--depuis") + 1]))
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"argv": sys.argv[1:], "entree": entree}, ensure_ascii=False) + "\\n")
print("OK brief slug=x empreinte=sha256:%s" % ("e" * 64))
`;
const LOG = () => { try { return fs.readFileSync(process.env.FAUX_OUTILS_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const SCRIPT = "# Ton tableur\n\n- Format : face caméra\n\n## Accroches proposées\n1. (question) Combien de clients ?\n2. (contre-pied) Arrête le tableur.\n\n## Texte complet\nCombien de clients ?\nLe corps.\n\n## Plans à tourner\n- Vidéo, 4 s : ton écran. Pour « Le corps ».\n\n## Légende\nTa légende\n";

function requete(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { const t = Buffer.concat(morceaux).toString("utf8"); let json = null; try { json = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json, texte: t }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

before(async () => {
  m = monde();
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  process.env.FAUX_OUTILS_LOG = path.join(m.racine, "outils.jsonl");
  m.ecrire("depot/outils/brief.py", FAUX("PARTIES"));
  m.contenu(SLUG, { titre: "Ton tableur" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, SCRIPT);
  s = await demarrer({ env: m.env, silencieux: true });
  port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  cookie = String(r.headers["set-cookie"]).split(";")[0];
});
after(async () => { await s?.arreter("tests"); m?.nettoyer(); });

test("route du brief : accroche, corps et fins passés tels quels à l'outil ; entrée illisible refusée avant lui", async () => {
  const e = briefDe(m.config, SLUG, "reel").empreinte;
  let r = await requete("POST", `/api/cartes/${SLUG}/brief`, { empreinte: e, accroches: { 2: "Lâche ton tableur." } });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(LOG().at(-1).entree, { accroches: { 2: "Lâche ton tableur." } });
  assert.deepEqual(LOG().at(-1).argv.slice(0, 2), ["ecrire", SLUG]);
  assert.ok(LOG().at(-1).argv.includes(e));
  r = await requete("POST", `/api/cartes/${SLUG}/brief`, { corps: "Un corps.", fin_essai: "Abonne-toi.", fin_normale: "Commente." });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(LOG().at(-1).entree, { corps: "Un corps.", fin_essai: "Abonne-toi.", fin_normale: "Commente." });
  const n = LOG().length;
  for (const corps of [{ accroches: "x" }, { accroches: [] }, { accroches: { un: "x" } }, { accroches: { 1: 3 } }, { corps: 4 }, { fin_essai: null }]) {
    r = await requete("POST", `/api/cartes/${SLUG}/brief`, corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  assert.equal(LOG().length, n, "rien n'est lancé pour une entrée illisible");
});

test("lecture : `parties` seulement quand l'outil du dépôt le sait (Romain : réponse inchangée)", () => {
  assert.equal(briefDe(m.config, SLUG, "reel").parties, true);
  m.ecrire("depot/outils/brief.py", FAUX("retirer-plan"));
  const b = briefDe(m.config, SLUG, "reel");
  assert.ok(!("parties" in b), "pas de clé `parties`");
  m.ecrire("depot/outils/brief.py", FAUX("PARTIES"));
});
