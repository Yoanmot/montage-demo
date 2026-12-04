// Paramètres : les comptes suivis par la veille (04/12/2026, contrat section 19). Le réglage « veille_comptes » du
// client dit où vit la liste ; l'outil du head of content (outils/comptes.py) fait le travail.
//
// Partie 1 : faux outil (arguments, variables passées, refus clairs, suivi d'une vérification, événement « comptes »).
// Partie 2 : client témoin, réglage coupé (ni bouton, ni page, ni outil lancé).
// Partie 3, quand STUDIO_HOC_OUTILS donne les vrais outils du head of content : ajouter (vérification rendue par un faux
// serveur d'études), doublon, retirer, de bout en bout par le serveur du studio.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
process.env.STUDIO_COMPTES_PAS_MS = "300";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue, depotGit, git } = await import("./aide.mjs");

const FAUX = `#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"argv": a, "envoi": os.environ.get("HOC_ENVOI"), "env": {k: v for k, v in os.environ.items() if k.startswith("VEILLE_COMPTES_")}}) + "\\n")
etat = os.path.join(os.path.dirname(os.environ["FAUX_OUTILS_LOG"]), "faux-etat.json")
e = json.load(open(etat)) if os.path.exists(etat) else {"attente": 0}
if a[0] == "lister":
    print("COMPTES " + json.dumps({"format": "selection", "comptes": [{"handle": "briankoegler", "nom": "Brian", "abonnes": 1945, "depuis": "2026-11-01"}],
        "en_verification": [{"id": "x-profil", "handle": "nouveau", "demande_le": "2026-12-04T09:00:00Z", "en_retard": False}] if e["attente"] else [], "refus": []}))
    print("OK comptes=1")
elif a[0] == "demander" and a[1] == "deja":
    print("BLOQUE DOUBLON @deja est déjà dans ta liste.")
    sys.exit(2)
elif a[0] == "demander":
    e["attente"] = 1; json.dump(e, open(etat, "w"))
    print("OK demande id=20261204-090000-nouveau-profil compte=nouveau")
elif a[0] == "terminer":
    e["tours"] = e.get("tours", 0) + 1
    fini = e["tours"] >= 2
    if fini: e["attente"] = 0
    json.dump(e, open(etat, "w"))
    print("OK ajoutes=%d refuses=0 en_attente=%d" % (1 if fini else 0, 0 if fini else 1))
elif a[0] == "retirer":
    print("OK retire compte=%s" % a[1])
elif a[0] == "oublier":
    print("OK oublie id=%s" % a[1])
elif a[:1] == ["envoyer"]:
    print("OK envoye=1")
else:
    print("OK fait")
`;

let m, s, cookie, sse;
const LOG = () => { try { return fs.readFileSync(process.env.FAUX_OUTILS_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

function requete(srv, ck, methode, chemin, corps) {
  const port = srv.config.port;
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(ck ? { Cookie: ck } : {}),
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
async function connecter(srv) {
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port: srv.config.port, path: `/?t=${srv.jeton}`, headers: { Host: `127.0.0.1:${srv.config.port}` } }, ok).on("error", ko));
  r.resume();
  return String(r.headers["set-cookie"]).split(";")[0];
}
function ecouterEvenements(srv, ck) {
  const recus = [];
  const req = http.get({ host: "127.0.0.1", port: srv.config.port, path: "/api/evenements", headers: { Host: `127.0.0.1:${srv.config.port}`, Cookie: ck } }, (res) => {
    res.setEncoding("utf8");
    res.on("data", (t) => { for (const m2 of t.matchAll(/event: (\w+)/g)) recus.push(m2[1]); });
  });
  req.on("error", () => {});
  return { recus, fermer: () => req.destroy() };
}

before(async () => {
  m = monde();
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  process.env.FAUX_OUTILS_LOG = path.join(m.racine, "outils.jsonl");
  for (const o of ["comptes.py", "commun.py"]) m.ecrire(`depot/outils/${o}`, FAUX);
  depotGit(m);
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "yoan" }, silencieux: true });
  cookie = await connecter(s);
  sse = ecouterEvenements(s, cookie);
});

after(async () => {
  sse?.fermer();
  await s?.arreter();
  m?.nettoyer();
});

test("Yoan : la page existe, la liste vient de l'outil, avec où vit la liste (autre dépôt, sa clé, sa copie)", async () => {
  const e = await requete(s, cookie, "GET", "/api/etat");
  assert.equal(e.json.config.parametres, true);
  const r = await requete(s, cookie, "GET", "/api/parametres/comptes");
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(r.json.comptes.map((x) => x.handle), ["briankoegler"]);
  const l = LOG().filter((x) => x.argv[0] === "lister").at(-1);
  assert.equal(l.env.VEILLE_COMPTES_DEPOT, "git@github.com:Yoanmot/head-of-content.git");
  assert.equal(l.env.VEILLE_COMPTES_FICHIER, "veille/selection.json");
  assert.equal(l.env.VEILLE_COMPTES_FORMAT, "selection");
  assert.match(l.env.VEILLE_COMPTES_CLE, /\/\.ssh\/studio_veille_yoan$/);
  assert.equal(l.env.VEILLE_COMPTES_COPIE, path.join(path.dirname(m.home), "veille-comptes"), "à côté de STUDIO_HOME, jamais la vraie racine pendant un test");
  assert.equal(l.env.VEILLE_COMPTES_EMAIL, "213199010+Yoanmot@users.noreply.github.com");
  // La page : le bouton est dans l'accueil, caché tant que le serveur ne dit pas « parametres ».
  const page = await requete(s, cookie, "GET", "/");
  assert.match(page.texte, /class="param-bouton" type="button" hidden/);
  assert.match(page.texte, /\/app\/parametres\.css/);
});

test("ajouter : demande enregistrée tout de suite, puis suivie jusqu'à la réponse ; la page est prévenue", async () => {
  const r = await requete(s, cookie, "POST", "/api/parametres/comptes", { compte: "https://www.instagram.com/nouveau/" });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(r.json, { compte: "nouveau", id: "20261204-090000-nouveau-profil" });
  const d = LOG().filter((x) => x.argv[0] === "demander").at(-1);
  assert.deepEqual([d.argv, d.envoi], [["demander", "https://www.instagram.com/nouveau/", "--pousser"], "differe"]);
  // Le suivi : terminer sans « differe » (il doit tirer pour voir la réponse), jusqu'à ce que plus rien n'attende.
  await attendreQue(() => LOG().filter((x) => x.argv[0] === "terminer").length >= 2, { delaiMs: 6000 });
  const t = LOG().filter((x) => x.argv[0] === "terminer");
  assert.ok(t.every((x) => x.envoi === null && x.argv.includes("--pousser")));
  await attendreQue(() => sse.recus.includes("comptes"), { delaiMs: 4000 });
  const n = LOG().filter((x) => x.argv[0] === "terminer").length;
  await new Promise((x) => setTimeout(x, 900));
  assert.equal(LOG().filter((x) => x.argv[0] === "terminer").length, n, "plus rien n'attend : le suivi s'arrête");
  // Un envoi en fond a suivi la demande (actions directes).
  await attendreQue(() => LOG().some((x) => x.argv[0] === "envoyer"));
});

test("doublon : la phrase de l'outil, telle quelle", async () => {
  const r = await requete(s, cookie, "POST", "/api/parametres/comptes", { compte: "deja" });
  assert.equal(r.statut, 409);
  assert.equal(r.json.erreur, "DOUBLON");
  assert.equal(r.json.message, "@deja est déjà dans ta liste.");
});

test("retirer et effacer une vérification", async () => {
  let r = await requete(s, cookie, "POST", "/api/parametres/comptes/retirer", { compte: "briankoegler" });
  assert.equal(r.statut, 200, r.texte);
  assert.equal(r.json.compte, "briankoegler");
  assert.deepEqual(LOG().filter((x) => x.argv[0] === "retirer").at(-1).argv, ["retirer", "briankoegler", "--pousser"]);
  r = await requete(s, cookie, "POST", "/api/parametres/comptes/oublier", { id: "x-profil" });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(LOG().filter((x) => x.argv[0] === "oublier").at(-1).argv, ["oublier", "x-profil", "--pousser"]);
});

test("l'interface écoute l'événement « comptes »", () => {
  const api = fs.readFileSync(new URL("../../interface/app/api.js", import.meta.url), "utf8");
  assert.match(api, /const TYPES = \[[^\]]*"comptes"/);
});

test("témoin : réglage coupé, ni page ni outil lancé", async () => {
  const t = monde();
  try {
    const log = path.join(t.racine, "outils.jsonl");
    t.ecrire("depot/outils/comptes.py", FAUX);
    const avant = process.env.FAUX_OUTILS_LOG; process.env.FAUX_OUTILS_LOG = log;   // les outils prennent l'environnement du processus
    t.retour = () => { process.env.FAUX_OUTILS_LOG = avant; };
    const srv = await demarrer({ env: { ...t.env, STUDIO_CLIENT: "temoin" }, silencieux: true });
    try {
      const ck = await connecter(srv);
      const e = await requete(srv, ck, "GET", "/api/etat");
      assert.equal(e.json.config.parametres, false);
      const r = await requete(srv, ck, "GET", "/api/parametres/comptes");
      assert.equal(r.statut, 404);
      const p = await requete(srv, ck, "POST", "/api/parametres/comptes", { compte: "x" });
      assert.equal(p.statut, 404);
      await new Promise((x) => setTimeout(x, 400));
      assert.equal(fs.existsSync(log), false, "aucun outil lancé");
    } finally { await srv.arreter(); }
  } finally { t.retour?.(); t.nettoyer(); }
});

test("Romain : la liste est dans son dépôt (aucun autre dépôt, aucune clé de plus)", async () => {
  const t = monde();
  try {
    const log = path.join(t.racine, "outils.jsonl");
    t.ecrire("depot/outils/comptes.py", FAUX);
    const avant = process.env.FAUX_OUTILS_LOG; process.env.FAUX_OUTILS_LOG = log;
    t.retour = () => { process.env.FAUX_OUTILS_LOG = avant; };
    const srv = await demarrer({ env: { ...t.env, STUDIO_CLIENT: "romain" }, silencieux: true });
    try {
      const ck = await connecter(srv);
      const r = await requete(srv, ck, "GET", "/api/parametres/comptes");
      assert.equal(r.statut, 200, r.texte);
      const l = fs.readFileSync(log, "utf8").trim().split("\n").map((x) => JSON.parse(x)).find((x) => x.argv[0] === "lister");
      assert.deepEqual(l.env, { VEILLE_COMPTES_FICHIER: "veille/comptes.json", VEILLE_COMPTES_FORMAT: "comptes" });
    } finally { await srv.arreter(); }
  } finally { t.retour?.(); t.nettoyer(); }
});

const HOC = process.env.STUDIO_HOC_OUTILS;
test("vrais outils (Romain) : ajouter un compte vérifié, doublon refusé, retirer ; tout en ligne", { skip: !HOC && "STUDIO_HOC_OUTILS absent" }, async () => {
  const t = monde();
  try {
    fs.mkdirSync(path.join(t.depot, "outils"), { recursive: true });
    for (const o of ["comptes.py", "commun.py"]) fs.copyFileSync(path.join(HOC, o), path.join(t.depot, "outils", o));
    t.json("depot/veille/comptes.json", { version: 1, comptes: [{ handle: "kswiss_fit", depuis: "2026-11-10", nom: null, abonnes: null, ajoute_par: "migration" }] });
    const distant = depotGit(t);
    const srvCopie = path.join(t.racine, "serveur-etudes");
    git(t.racine, "clone", "-q", distant, srvCopie);
    git(srvCopie, "config", "user.email", "s@test"); git(srvCopie, "config", "user.name", "s");
    const srv = await demarrer({ env: { ...t.env, STUDIO_CLIENT: "romain" }, silencieux: true });
    try {
      const ck = await connecter(srv);
      let r = await requete(srv, ck, "POST", "/api/parametres/comptes", { compte: "@Coach.Exemple" });
      assert.equal(r.statut, 200, r.texte);
      const id = r.json.id;
      await attendreQue(async () => (await requete(srv, ck, "GET", "/api/parametres/comptes")).json.en_verification.length === 1);
      r = await requete(srv, ck, "POST", "/api/parametres/comptes", { compte: "coach.exemple" });
      assert.equal(r.json.erreur, "EN_COURS");
      // Le faux serveur d'études répond quand la demande est en ligne (envoi en fond).
      await attendreQue(() => { git(srvCopie, "pull", "-q", "origin", "main"); return fs.existsSync(path.join(srvCopie, "veille/demandes", `${id}.json`)); }, { delaiMs: 15000, pasMs: 300 });
      fs.writeFileSync(path.join(srvCopie, "veille/demandes", `${id}.resultat.json`), JSON.stringify({ id, statut: "fait", type: "profil", compte: "coach.exemple", profil: { nom: "Coach Exemple", abonnes: 12400 } }));
      git(srvCopie, "add", "-A"); git(srvCopie, "commit", "-qm", "vérifié"); git(srvCopie, "push", "-q", "origin", "main");
      const enLigne = () => JSON.parse(execFileSync("git", ["--git-dir", distant, "show", "main:veille/comptes.json"], { encoding: "utf8" }));
      await attendreQue(() => enLigne().comptes.length === 2, { delaiMs: 20000, pasMs: 400 });
      assert.deepEqual(enLigne().comptes.map((x) => x.handle), ["kswiss_fit", "coach.exemple"]);
      assert.deepEqual([enLigne().comptes[1].nom, enLigne().comptes[1].abonnes], ["Coach Exemple", 12400]);
      const vue = (await requete(srv, ck, "GET", "/api/parametres/comptes")).json;
      assert.deepEqual([vue.comptes.map((x) => x.handle), vue.en_verification], [["kswiss_fit", "coach.exemple"], []]);
      r = await requete(srv, ck, "POST", "/api/parametres/comptes", { compte: "KSWISS_FIT" });
      assert.equal(r.json.erreur, "DOUBLON");
      assert.equal(r.json.message, "@kswiss_fit est déjà dans ta liste.");
      r = await requete(srv, ck, "POST", "/api/parametres/comptes/retirer", { compte: "kswiss_fit" });
      assert.equal(r.statut, 200, r.texte);
      await attendreQue(() => JSON.parse(execFileSync("git", ["--git-dir", distant, "show", "main:veille/comptes.json"], { encoding: "utf8" })).comptes.length === 1, { delaiMs: 15000, pasMs: 300 });
    } finally { await srv.arreter(); }
  } finally { t.nettoyer(); }
});
