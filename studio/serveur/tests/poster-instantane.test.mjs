// La programmation en arrière-plan de « Poster » (Yoan, 22/12/2026 : « l'animation dès qu'on programme, la programmation
// en fond, une alerte s'il y a une erreur »). Côté serveur : la réponse revient tout de suite (202) pendant que zernio.py
// tourne ; la carte dit « en cours d'envoi » et sort des prêts ; un second récapitulatif du même contenu et un second
// envoi du même récapitulatif sont refusés (rien ne part deux fois) ; fini : ce qui n'est pas parti reste sur la carte
// (« pas programmé », avec le message) jusqu'à « Fermer » ; un redémarrage pendant l'envoi est relu dans la file. Le
// chemin d'avant (sans « fond ») ne change pas. Simulation seulement : zernio.py est un faux qui note ses appels.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue } = await import("./aide.mjs");
const { placements, envoiDeCarte, genreResultat } = await import("../envois.mjs");
const C = await import("../../interface/app/calendrier.js");

const FAUX = String.raw`#!/usr/bin/env python3
"""Faux zernio.py des tests. TEST_ACCROCHES."""
import json, os, sys, time
outil = os.path.basename(sys.argv[0])
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": outil, "argv": sys.argv[1:]}, ensure_ascii=False) + "\n")
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd in ("verifier", "publier"):
    slug = sys.argv[2]
    if cmd == "publier":
        lent = os.path.join(os.environ["FAUX_DOSSIER"], "lent")
        if os.path.exists(lent):
            time.sleep(float(open(lent).read()))
        if os.path.exists(os.path.join(os.environ["FAUX_DOSSIER"], "bloque-" + slug)):
            print("BLOQUE la vidéo montée est introuvable")
            sys.exit(1)
    print("CONTENU %s (reel) sur @ia.yoan" % slug)
    leg = "La légende de %s." % slug
    print("LEGENDE (contenus/%s/script.md, %d caractères) :" % (slug, len(leg)))
    print(leg)
    print("MOT aucun")
    print("OK prêt" if cmd == "verifier" else "SIMULATION_OK")
else:
    print("OK")
`;

let m, s, port, cookie, dossier;
const SLUG = "tes-retours-clients";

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
const carte = async (slug = SLUG) => (await requete("GET", "/api/etat")).json.cartes.find((c) => c.slug === slug);
const recap = (slug = SLUG) => requete("POST", "/api/publication/recap", { elements: [{ slug, quand: "2099-06-02 18:30" }] });
const confirmer = (id, slug = SLUG, fond = true) => requete("POST", "/api/publication/confirmer", { recap_id: id, quands: { [slug]: "2099-06-02 18:30" },
  plateformes: { [slug]: ["instagram"] }, ...(fond ? { fond: true } : {}) });

before(async () => {
  m = monde();
  dossier = path.join(m.racine, "faux");
  fs.mkdirSync(dossier, { recursive: true });
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: path.join(m.racine, "outils.jsonl"), FAUX_DOSSIER: dossier });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre] of [[SLUG, "Tes retours clients"], ["autre-reel", "Un autre reel"]]) {
    m.contenu(slug, { titre });
    m.ecrire(`depot/contenus/${slug}/script.md`, `# ${titre}\n\n## Légende\nLa légende de ${slug}.\n`);
    m.ecrire(`Contenu/${slug}/face/rush-monte.mp4`, "video");
  }
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
  port = s.config.port;
  const r = await requete("GET", `/?t=${s.jeton}`);
  cookie = r.entetes["set-cookie"][0].split(";")[0];
});
after(async () => { await s?.arreter("fin"); m?.nettoyer(); });

test("pur : où part chaque contenu (post, ou chaque essai d'un test), et ce que la carte en dit", () => {
  const r = { elements: [{ slug: "a", titre: "A", type: "reel", quand: "2099-01-01 18:30" },
    { slug: "b", titre: "B", type: "reel", quand: "2099-01-02 18:30", test: { possible: true, jour: "2099-01-05", horaires: ["09:00", "11:00"], versions: [{ id: "v1" }, { id: "v2" }] } }] };
  assert.deepEqual(placements(r, { a: "2099-01-03 12:00" }, { b: { choix: "test", jour: "2099-01-05", quands: { v1: "2099-01-05 10:00" } } }), {
    a: { titre: "A", format: "reel", quand: "2099-01-03 12:00" },
    b: { titre: "B", format: "reel", essais: [{ id: "v1", quand: "2099-01-05 10:00" }, { id: "v2", quand: "2099-01-05 11:00" }] } });
  assert.equal(placements(r, {}, { b: { choix: "normal" } }).b.quand, "2099-01-02 18:30", "choix « reel normal » : son quand");
  const a = { id: "a-1", type: "publication", statut: "en_cours", envoi: { x: { titre: "X", format: "reel", quand: "2099-01-01 18:30" } } };
  assert.deepEqual(envoiDeCarte("x", [a]), { etat: "en_cours", id: "a-1", quand: "2099-01-01 18:30" });
  assert.equal(envoiDeCarte("y", [a]), null);
  assert.equal(envoiDeCarte("x", [{ ...a, statut: "fini", resultats: [{ slug: "x", statut: "programmé" }] }]), null, "parti : rien à dire");
  const rate = envoiDeCarte("x", [{ ...a, statut: "fini", resultats: [{ slug: "x", statut: "erreur", message: "Pas programmé : non." }] }]);
  assert.equal(rate.etat, "echec"); assert.equal(rate.resultat.message, "Pas programmé : non.");
  assert.equal(envoiDeCarte("x", [{ ...a, statut: "fini", vus: ["x"], resultats: [{ slug: "x", statut: "erreur" }] }]), null, "lu : plus rien");
  assert.equal(envoiDeCarte("x", [{ ...a, statut: "fini", resultats: [{ slug: "x", statut: "simulation" }] }]).etat, "a_voir");
  const coupe = { ...a, statut: "erreur", interrompu: true, erreur: "Le studio s'est fermé pendant l'envoi." };
  assert.match(envoiDeCarte("x", [coupe], "monte").resultat.message, /fermé pendant l'envoi/);
  assert.equal(envoiDeCarte("x", [coupe], "programme"), null, "coupé mais programmé dans les fichiers : parti");
  assert.deepEqual(["programmé", "publié", "bloque", "partiel"].map((x) => genreResultat({ statut: x })), ["bon", "bon", "echec", "a_voir"]);
  // Un contenu en train de partir n'est plus prêt ; il est déjà à sa place dans la grille, avec l'état « envoi ».
  const c = { slug: "x", titre: "X", format: "reel", stade: "monte", envoi: { etat: "en_cours" } };
  assert.equal(C.estPret(c), false);
  assert.equal(C.estPret({ ...c, envoi: { etat: "echec" } }), true, "pas parti : de nouveau prêt");
  const g = [...C.elementsCalendrier({ cartes: [c], envois: new Map([["x", { quand: "2099-01-01 18:30" }]]), debut: "2098-12-28", fin: "2099-01-10" }).jours.values()].flat();
  assert.deepEqual(g.map((e) => [e.genre, e.cle, e.jour, e.heure, e.envoi]), [["programme", "x", "2099-01-01", "18:30", true]]);
  const t = [...C.elementsCalendrier({ cartes: [{ ...c, slug: "b" }], envois: new Map([["b", { essais: [{ id: "v1", quand: "2099-01-05 10:00" }, { id: "v2", quand: "2099-01-06 11:00" }] }]]), debut: "2098-12-28", fin: "2099-01-10" }).jours.values()].flat();
  assert.deepEqual(t.map((e) => [e.genre, e.cle, e.jour, e.cles, e.envoi]), [["test", "t:b:2099-01-05", "2099-01-05", ["t:b:v1"], true], ["test", "t:b:2099-01-06", "2099-01-06", ["t:b:v2"], true]]);
  assert.deepEqual(t.flatMap((e) => e.membres.map((m) => m.texte)), ["version 1 sur 2", "version 2 sur 2"]);
  // Déjà programmé (le registre l'a) : montré une fois, comme programmé.
  const p = [...C.elementsCalendrier({ cartes: [{ ...c, stade: "programme", publication_quand: "2099-01-01 18:30" }], envois: new Map([["x", { quand: "2099-01-01 18:30" }]]), debut: "2098-12-28", fin: "2099-01-10" }).jours.values()].flat();
  assert.deepEqual(p.map((e) => [e.genre, Boolean(e.envoi)]), [["programme", false]]);
});

test("fond : 202 tout de suite pendant l'envoi ; la carte « en cours d'envoi », hors des prêts ; rien ne part deux fois", async () => {
  fs.writeFileSync(path.join(dossier, "lent"), "2.5");
  try {
    const r = await recap();
    assert.equal(r.statut, 200, r.texte);
    const t0 = Date.now();
    const c = await confirmer(r.json.recap_id);
    const duree = Date.now() - t0;
    assert.equal(c.statut, 202, c.texte);
    assert.ok(duree < 1500, `réponse en ${duree} ms, sans attendre l'envoi`);
    assert.deepEqual(c.json.slugs, [SLUG]);
    assert.match(c.json.envoi, /^a/);
    const k = await carte();
    assert.deepEqual(k.envoi, { etat: "en_cours", id: c.json.envoi, quand: "2099-06-02 18:30" });
    assert.equal(k.libelle, "en cours d'envoi");
    assert.equal(C.estPret(k), false);
    // Le même récapitulatif renvoyé (double clic) : refusé. Un nouveau récapitulatif du même contenu : refusé aussi.
    const deux = await confirmer(r.json.recap_id);
    assert.equal(deux.statut, 409); assert.equal(deux.json.erreur, "RECAP_INCONNU", "un récapitulatif ne sert qu'une fois");
    const r2 = await recap();
    assert.equal(r2.statut, 409); assert.equal(r2.json.erreur, "EN_ENVOI");
    // Fini (simulation) : ce qui partirait est à lire sur la carte, puis « Compris » l'efface.
    const fin = await attendreQue(async () => { const x = await carte(); return x.envoi?.etat !== "en_cours" ? x : null; }, { delaiMs: 15000 });
    assert.equal(fin.envoi.etat, "a_voir");
    assert.equal(fin.envoi.resultat.statut, "simulation");
    assert.match(fin.envoi.resultat.message, /^Simulation, rien n'est parti/);
    const publier = fs.readFileSync(process.env.FAUX_OUTILS_LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((a) => a.argv[0] === "publier");
    assert.equal(publier.length, 1, "un seul envoi");
    assert.ok(!publier[0].argv.includes("--envoyer"), "simulation");
    assert.equal((await requete("POST", "/api/publication/envoi/vu", { id: fin.envoi.id, slug: SLUG })).statut, 200);
    assert.equal((await carte()).envoi, undefined);
    assert.equal(C.estPret(await carte()), true);
  } finally { fs.rmSync(path.join(dossier, "lent"), { force: true }); }
});

test("fond, refusé à l'envoi : « pas programmé » avec le message, de nouveau prêt ; « Fermer » l'efface", async () => {
  fs.writeFileSync(path.join(dossier, `bloque-${SLUG}`), "");
  try {
    const r = await recap();
    const c = await confirmer(r.json.recap_id);
    assert.equal(c.statut, 202, c.texte);
    const k = await attendreQue(async () => { const x = await carte(); return x.envoi?.etat === "echec" ? x : null; }, { delaiMs: 15000 });
    assert.equal(k.libelle, "pas programmé");
    assert.equal(k.stade, "monte");
    assert.equal(C.estPret(k), true);
    assert.match(k.envoi.resultat.message, /ne peut pas partir/);
    assert.match(k.envoi.resultat.detail, /introuvable/, "le détail, que l'alerte montre");
    assert.equal(k.envoi.quand, "2099-06-02 18:30", "la place qu'il visait, pour « Réessayer »");
    // Fichier de la file : l'état se relit de là.
    const fichier = JSON.parse(fs.readFileSync(path.join(m.home, "file.json"), "utf8")).actions.find((a) => a.id === c.json.envoi);
    assert.equal(fichier.statut, "fini");
    assert.equal(fichier.resultats[0].statut, "erreur");
    assert.equal((await requete("POST", "/api/publication/envoi/vu", { id: "a-inconnu", slug: SLUG })).statut, 404);
    assert.equal((await requete("POST", "/api/publication/envoi/vu", { id: k.envoi.id, slug: SLUG })).statut, 200);
    assert.equal((await carte()).envoi, undefined);
  } finally { fs.rmSync(path.join(dossier, `bloque-${SLUG}`), { force: true }); }
});

test("sans « fond » (Romain, ancienne page) : la réponse attend l'envoi et porte les résultats, comme avant ; aucune trace sur la carte", async () => {
  const r = await recap("autre-reel");
  const c = await confirmer(r.json.recap_id, "autre-reel", false);
  assert.equal(c.statut, 200, c.texte);
  assert.equal(c.json.resultats[0].statut, "simulation");
  assert.equal((await carte("autre-reel")).envoi, undefined);
});

test("redémarrage pendant l'envoi : relu dans la file ; pas programmé dans les fichiers = « pas programmé » ; programmé = rien à dire", async () => {
  await s.arreter("fin");
  const f = path.join(m.home, "file.json");
  const d = JSON.parse(fs.readFileSync(f, "utf8"));
  const coupe = (id, slug) => ({ id, type: "publication", envoi: { [slug]: { titre: slug, format: "reel", quand: "2099-06-02 18:30" } }, lot: `l-${id}`,
    statut: "en_cours", cree_le: "2026-12-22T10:00:00+01:00", debut: "2026-12-22T10:00:00+01:00", fin: null, session: null, erreur: null });
  d.actions.push(coupe("a-coupe-1", SLUG), coupe("a-coupe-2", "autre-reel"));
  fs.writeFileSync(f, JSON.stringify(d));
  // « autre-reel » est parti avant la coupure : le registre le dit.
  m.json("depot/publications/registre.json", { version: 1, publications: { "autre-reel": { statut: "programmé", prevu_le: "2099-06-02 18:30", zernio_post: "p1" } } });
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
  port = s.config.port;
  cookie = (await requete("GET", `/?t=${s.jeton}`)).entetes["set-cookie"][0].split(";")[0];
  const k = await carte();
  assert.equal(k.envoi.etat, "echec");
  assert.match(k.envoi.resultat.message, /^Le studio s'est fermé pendant l'envoi, et ce post n'est pas dans ta programmation\. Réessaie\.$/);
  assert.equal(C.estPret(k), true);
  const autre = await carte("autre-reel");
  assert.equal(autre.stade, "programme");
  assert.equal(autre.envoi, undefined);
});
