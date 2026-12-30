// Posté depuis l'appli Instagram (29/12/2026, vocal de Romain). Côté studio : les contenus prêts donnés au rapprochement
// (stade et heure où ils sont prêts), « C'est lequel ? » lu dans le dernier rapprochement, « Je l'ai déjà posté » et « Pas
// encore posté » par la route du serveur (zernio.py est un faux qui écrit le registre comme le vrai), l'entrée « appli »
// lue par tous les lecteurs d'état (stade, prêts, calendrier, archivage), et le rapprochement lancé après les chiffres
// seulement pour de vrais chiffres. Aucun appel réseau : sous node --test, le rapprochement ne tourne qu'avec un faux.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

process.env.STUDIO_CLIENT = "romain";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const A = await import("../../publication/appli.mjs");
const C = await import("../../interface/app/calendrier.js");
const { Stats } = await import("../stats.mjs");
const { refusCommuns } = await import("../reglages.mjs");
const { stade } = await import("../stades.mjs");

// Le faux zernio.py : il note ses appels et écrit le registre du dépôt comme le ferait le vrai (copie du Mac poussée puis
// tirée : ici, directement dans DEPOT).
const FAUX = String.raw`#!/usr/bin/env python3
import json, os, sys
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"argv": sys.argv[1:]}, ensure_ascii=False) + "\n")
reg_f = os.path.join(os.environ["FAUX_DEPOT"], "publications", "registre.json")
def lire():
    try: return json.load(open(reg_f))
    except Exception: return {"version": 1, "publications": {}}
def ecrire(r):
    os.makedirs(os.path.dirname(reg_f), exist_ok=True); json.dump(r, open(reg_f, "w"))
if cmd == "deja-poste":
    slug = sys.argv[2]; r = lire(); e = r["publications"].get(slug)
    if "--annuler" in sys.argv:
        if not e or e.get("source") != "appli" or e.get("lien"):
            print("BLOQUE PAS_ANNULABLE son post est déjà retrouvé sur Instagram"); sys.exit(2)
        r["publications"].pop(slug); ecrire(r); print("OK annule %s" % slug); sys.exit(0)
    if e and e.get("statut") == "publié" and "--post" not in sys.argv:
        print("BLOQUE DEJA %s est déjà publié" % slug); sys.exit(2)
    post = sys.argv[sys.argv.index("--post") + 1] if "--post" in sys.argv else None
    lien = "https://www.instagram.com/reel/%s/" % post if post else None
    ig = {"statut": "publié", "zernio_post": None, "lien": lien, "id": None, "analytics_id": post, "prevu_le": None,
          "publie_le": "2026-12-29T16:45:39.000Z", "source": "appli"}
    r["publications"][slug] = {"type": "reel", "source": "appli", "plateformes": {"instagram": ig}, "statut": "publié",
                               "zernio_post": None, "lien": lien, "media_id": None, "prevu_le": None, "publie_le": ig["publie_le"]}
    ecrire(r); print("OK deja_poste %s%s" % (slug, " lien=" + lien if lien else ""))
elif cmd == "rapprocher":
    c = json.load(open(sys.argv[sys.argv.index("--candidats") + 1]))
    with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
        f.write(json.dumps({"candidats": c}) + "\n")
    print(json.dumps({"version": 1, "rapproches": [], "completes": [], "ambigus": []}))
    print("OK rapproches=0 completes=0 ambigus=0")
else:
    print("OK")
`;

let m, s, port, cookie;
const PRET = "ce-que-tu-paies", AUTRE = "le-suivi-bis", CARROUSEL = "janvier-salle";

function requete(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, agent: false, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}) } }, (res) => {
      const b = []; res.on("data", (x) => b.push(x));
      res.on("end", () => { const t = Buffer.concat(b).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* */ } resolve({ statut: res.statusCode, json: j, texte: t, entetes: res.headers }); });
    });
    req.on("error", reject); if (data) req.write(data); req.end();
  });
}
const cartes = async () => (await requete("GET", "/api/etat")).json.cartes;
const carte = async (slug) => (await cartes()).find((c) => c.slug === slug);
const detail = async (slug) => (await requete("GET", `/api/cartes/${slug}`)).json;
const appels = () => { try { return fs.readFileSync(path.join(m.racine, "outils.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

before(async () => {
  m = monde();
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: path.join(m.racine, "outils.jsonl"), FAUX_DEPOT: m.depot });
  for (const n of ["zernio.py", "ressource.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre] of [[PRET, "Ce que tu paies vraiment"], [AUTRE, "Le suivi, bis"]]) {
    m.contenu(slug, { titre });
    m.ecrire(`depot/contenus/${slug}/script.md`, `# ${titre}\n\n## Légende\nPas le programme. Le suivi.\n`);
    m.ecrire(`Contenu/${slug}/face/rush-monte.mp4`, "video");
  }
  fs.utimesSync(path.join(m.media, PRET, "face", "rush-monte.mp4"), new Date("2026-12-29T14:00:00Z"), new Date("2026-12-29T14:00:00Z"));
  m.contenu(CARROUSEL, { format: "carrousel", titre: "Janvier, salle pleine" });
  m.json("depot/publications/registre.json", { version: 1, publications: {} });
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
  port = s.config.port;
  const r = await requete("GET", `/?t=${s.jeton}`);
  cookie = r.entetes["set-cookie"][0].split(";")[0];
});
after(async () => { await s?.arreter("fin"); m?.nettoyer(); });

test("pur : les contenus prêts donnés au rapprochement, et l'heure où ils le sont", () => {
  const cfg = { depot_hoc: m.depot, media: m.media };
  m.json("depot/rendus/registre.json", { carrousels: { [CARROUSEL]: { rendu_le: "2026-12-28T10:00:00+01:00" } } });
  const liste = A.candidatsAppli(cfg, [
    { slug: PRET, format: "reel", stade: "monte" }, { slug: CARROUSEL, format: "carrousel", stade: "mis_en_page" },
    { slug: "yt", format: "youtube", stade: "monte" }, { slug: "x", format: "reel", stade: "planche" },
    { slug: "y", format: "reel", stade: "monte", envoi: { etat: "en_cours" } }, { slug: "z", format: "reel", stade: "publie" }]);
  assert.deepEqual(liste, [{ slug: PRET, type: "reel", pret_le: "2026-12-29T14:00:00.000Z" },
    { slug: CARROUSEL, type: "carrousel", pret_le: "2026-12-28T10:00:00+01:00" }]);
  fs.rmSync(path.join(m.depot, "rendus"), { recursive: true, force: true });
  // Le bouton n'existe que là où un post depuis l'appli a un sens.
  const D = { slug: "a", format: "reel", stade: "monte" };
  assert.equal(A.TYPES_APPLI.join(","), "reel,carrousel");
  assert.equal(C.estPret(D), true);
});

test("pur : le rapprochement ne tourne jamais sous node --test sans faux, ni en simulation", async () => {
  const home = path.join(m.racine, "home-pur");
  fs.mkdirSync(home, { recursive: true });
  assert.equal(await A.rapprocher({ publication: { simulation: false }, depot_hoc: m.depot, media: m.media }, [], { home }), null);
  let lance = 0;
  const executer = async () => { lance++; return { code: 0, sortie: "{}\nOK" }; };
  assert.equal(await A.rapprocher({ publication: { simulation: true }, depot_hoc: m.depot, media: m.media }, [], { home, executer }), null);
  assert.equal(lance, 0, "simulation : rien");
  const r = await A.rapprocher({ publication: { simulation: false }, depot_hoc: m.depot, media: m.media },
    [{ slug: PRET, format: "reel", stade: "monte" }], { home, executer: async (args) => {
      lance++;
      assert.deepEqual(args.filter((x) => !x.includes("/")), ["rapprocher", "--candidats", "--format", "json", "--pousser"]);
      return { code: 0, sortie: JSON.stringify({ rapproches: [{ slug: PRET }], completes: [], ambigus: [] }) + "\nOK rapproches=1" };
    } });
  assert.equal(lance, 1);
  assert.equal(r.ecrit, true);
  assert.equal(JSON.parse(fs.readFileSync(A.fichierRapprochement(home), "utf8")).rapproches[0].slug, PRET);
  assert.deepEqual(fs.readdirSync(path.join(home, "stats")).filter((n) => n.startsWith("candidats")), [], "fichier des candidats retiré");
});

test("stats : le rapprochement suit une lecture des vrais chiffres, jamais le fichier d'exemple ni la clé d'essai", async () => {
  const home = path.join(m.racine, "home-stats");
  fs.mkdirSync(home, { recursive: true });
  let n = 0;
  const lire = async () => ({ version: 1, le: new Date().toISOString(), abonnes: 10, publications: [] });
  const vrai = new Stats({ config: { home, simulation: false, stats: {} }, lire, apres: async () => { n++; } });
  await vrai.actualiser(); await vrai.dernierApres;
  assert.equal(n, 1);
  const exemple = new Stats({ config: { home, simulation: false, stats: { fichier: path.join(home, "x.json") } }, lire, apres: async () => { n++; } });
  await exemple.actualiser();
  assert.equal(n, 1, "fichier d'exemple : pas de rapprochement");
  const essai = path.join(home, "zernio-lecture.env");
  fs.writeFileSync(essai, "ZERNIO_API_KEY=abc\n");
  const lecture = new Stats({ config: { home, simulation: true, stats: { lecture: { cleFichier: essai, compte: "romain" } } }, lire, apres: async () => { n++; } });
  await lecture.actualiser();
  assert.equal(n, 1, "clé de lecture d'une installation d'essai : pas de rapprochement");
});

test("les sessions ne peuvent ni noter « déjà posté » ni rapprocher", () => {
  const refus = refusCommuns();
  assert.ok(refus.includes("Bash(*zernio.py deja-poste*)"));
  assert.ok(refus.includes("Bash(*zernio.py rapprocher*)"));
});

test("« Je l'ai déjà posté » : publié depuis l'appli partout, « Pas encore posté » le remet prêt", async () => {
  let c = await carte(PRET);
  assert.equal(c.stade, "monte");
  assert.equal(C.estPret(c), true);
  const r = await requete("POST", "/api/publication/deja-poste", { slug: PRET });
  assert.equal(r.statut, 200, r.texte);
  assert.match(r.json.message, /compte comme publié/);
  assert.deepEqual(appels().at(-1).argv, ["deja-poste", PRET, "--pousser"]);
  c = await carte(PRET);
  assert.equal(c.libelle, "publié");
  assert.equal(c.stade, "publie");
  assert.equal(c.publication_source, "appli");
  assert.equal(C.estPret(c), false, "plus dans « Prêts à poster »");
  // Le calendrier le montre publié, le jour réel du post.
  const g = [...C.elementsCalendrier({ cartes: [c], debut: "2026-12-28", fin: "2027-01-03" }).jours.values()].flat();
  assert.deepEqual(g.map((e) => [e.genre, e.jour]), [["publie", "2026-12-29"]]);
  const d = await detail(PRET);
  assert.equal(d.publication.source, "appli");
  assert.equal(d.publication.annulable, true);
  const encore = await requete("POST", "/api/publication/deja-poste", { slug: PRET });
  assert.equal(encore.statut, 409, encore.texte);
  const a = await requete("POST", "/api/publication/deja-poste/annuler", { slug: PRET });
  assert.equal(a.statut, 200, a.texte);
  assert.match(a.json.message, /prêt à poster/);
  assert.equal((await carte(PRET)).stade, "monte");
  const re = await requete("POST", "/api/publication/deja-poste/annuler", { slug: PRET });
  assert.equal(re.statut, 409, "rien à annuler");
  const mauvais = await requete("POST", "/api/publication/deja-poste", { slug: "../x" });
  assert.equal(mauvais.statut >= 400, true);
});

test("« C'est lequel ? » : la question sur les deux cartes, le choix rattache le post, l'autre carte ne la pose plus", async () => {
  m.json("studio/stats/rapprochement.json", { version: 1, rapproches: [], completes: [], ambigus: [{ post: "6b33e55baf5f747ae8a46826",
    lien: "https://www.instagram.com/reel/DhiiWlUOz2_/", le: "2026-12-29T16:45:39.000Z", type: "reel", extrait: "PAS QUE LE PROGRAMME MAIS AUSSI LE SUIVI.",
    candidats: [{ slug: PRET, ressemblance: 0.97 }, { slug: AUTRE, ressemblance: 0.97 }] }] });
  // Le studio relit l'état (un changement du dépôt) : on touche un fichier lu.
  m.ecrire(`depot/contenus/${PRET}/idee.md`, "# idée\n");
  let d = await detail(PRET);
  for (let i = 0; i < 40 && !d.deja_poste_question; i++) { await new Promise((r) => setTimeout(r, 100)); d = await detail(PRET); }
  assert.deepEqual(d.deja_poste_question.map((q) => [q.post, q.autres]), [["6b33e55baf5f747ae8a46826", [AUTRE]]]);
  assert.equal((await detail(AUTRE)).deja_poste_question[0].autres[0], PRET);
  const r = await requete("POST", "/api/publication/deja-poste", { slug: PRET, post: "6b33e55baf5f747ae8a46826" });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(appels().at(-1).argv, ["deja-poste", PRET, "--post", "6b33e55baf5f747ae8a46826", "--pousser"]);
  d = await detail(PRET);
  assert.equal(d.stade, "publie");
  assert.equal(d.publication.annulable, undefined, "lien rattaché : plus annulable");
  assert.equal(d.deja_poste_question, undefined);
  assert.equal((await detail(AUTRE)).deja_poste_question, undefined, "post pris : l'autre carte ne demande plus");
  assert.equal((await carte(AUTRE)).stade, "monte");
});

test("stade pur : une entrée « appli » est publiée, même sans lien", () => {
  const f = { face: ["rush-monte.mp4"], publication: { statut: "publié", source: "appli", lien: null } };
  assert.equal(stade({ slug: "a", format: "reel", etat: {} }, f, {}).stade, "publie");
  assert.equal(stade({ slug: "a", format: "carrousel", etat: {} }, { publication: f.publication }, {}).stade, "publie");
});
