// Actions directes (studio de Yoan, 30/11/2026 : « supprimer une idée, c'est l'équivalent d'un clic droit supprimer
// sur un dossier »). Réglage « actions_directes » du client : un clic mécanique appelle le même outil du head of content
// que le chat, enregistré tout de suite (HOC_ENVOI=differe, sans tirer avant), réponse aussitôt, envoi en ligne en fond
// (`commun.py envoyer`). La suite d'une validation part au head of content en fond, sans rien montrer d'attente.
//
// Partie 1 : faux outils (arguments, variables, ordre, erreurs). Partie 2, quand STUDIO_HOC_OUTILS donne les vrais
// outils du head of content : ce qui part en ligne par le clic est strictement ce que le chemin du chat envoie.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue, depotGit, git } = await import("./aide.mjs");

const SLUG = "ton-site-sans-agence";
const FAUX_OUTIL = `#!/usr/bin/env python3
import json, os, sys, time
a = sys.argv[1:]
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": os.path.basename(sys.argv[0]), "argv": a, "envoi": os.environ.get("HOC_ENVOI"), "t": time.time()}) + "\\n")
if a[:1] == ["envoyer"]:
    print("OK envoye=1")
elif len(a) > 1 and a[1] == "bloque-1":
    print("BLOQUE STATUT cette idée a déjà changé de place")
    sys.exit(2)
elif a[0] == "garder":
    print("OK slug=${SLUG}")
elif a[0] in ("ecrire", "accroche"):
    print("OK brief slug=%s empreinte=sha256:%s" % (a[1], "b" * 64))
else:
    print("OK fait")
`;

let m, s, port, cookie;
const LOG = () => { try { return fs.readFileSync(process.env.FAUX_OUTILS_LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const journalServeur = () => fs.readFileSync(path.join(m.home, "serveur.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

function requete(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { const t = Buffer.concat(morceaux).toString("utf8"); let json = null; try { json = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json }); });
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

before(async () => {
  m = monde();
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  process.env.FAUX_OUTILS_LOG = path.join(m.racine, "outils.jsonl");
  // La suite d'une validation dure un moment (le vrai head of content : 11 à 17 s ; ici 1,5 s).
  process.env.FAUX_CLAUDE_SCENARIO = "lent";
  process.env.FAUX_CLAUDE_ATTENTE = "1500";
  for (const o of ["idees.py", "etat.py", "brief.py", "commun.py"]) m.ecrire(`depot/outils/${o}`, FAUX_OUTIL);
  depotGit(m);   // un dépôt avec un amont : un « tirer » avant l'outil se verrait dans le journal du serveur
  m.contenu(SLUG, { titre: "Ton site sans agence" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Ton site\n\n## Texte complet\nÉtape un.\n\n## Accroches\n1. Une\n2. Deux\n\n## Légende\nTa légende\n");
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "yoan" }, silencieux: true });
  port = s.config.port;
  cookie = await connecter(s);
});

after(async () => {
  await s?.arreter();
  delete process.env.FAUX_CLAUDE_SCENARIO;
  delete process.env.FAUX_CLAUDE_ATTENTE;
  m?.nettoyer();
});

test("réglage : vrai chez Yoan", () => {
  assert.equal(s.config.client.actions_directes, true);
});

test("clics mécaniques : même outil, enregistré tout de suite, sans tirer avant, envoyé en fond", async () => {
  const synchros = () => journalServeur().filter((e) => e.evenement === "synchro").length;
  await attendreQue(() => synchros() >= 1);   // la synchro du démarrage
  const avant = synchros();
  const n0 = LOG().length;
  const clics = [
    ["POST", "/api/propositions/2026-11-30-1000-01/supprimer", { raison: "trop technique" }, ["idees.py", ["refuser", "2026-11-30-1000-01", "--raison", "trop technique", "--pousser"]]],
    ["POST", "/api/propositions/2026-11-30-1000-02/mettre-de-cote", {}, ["idees.py", ["mettre-de-cote", "2026-11-30-1000-02", "--pousser"]]],
    ["POST", "/api/propositions/2026-11-30-1000-02/reprendre", {}, ["idees.py", ["reprendre", "2026-11-30-1000-02", "--pousser"]]],
    ["POST", "/api/propositions/2026-11-30-1000-03/garder", {}, ["idees.py", ["garder", "2026-11-30-1000-03", "--pousser"]]],
    ["POST", `/api/cartes/${SLUG}/jour`, { jour: "2026-12-02" }, ["etat.py", ["jour", SLUG, "2026-12-02", "--pousser"]]],
    ["POST", `/api/cartes/${SLUG}/accroche`, { n: 2 }, ["brief.py", ["accroche", SLUG, "2", "--pousser"]]],
    ["POST", `/api/cartes/${SLUG}/abandonner`, { raison: "pas maintenant" }, ["etat.py", ["abandonner", SLUG, "--raison", "pas maintenant", "--pousser"]]],
    ["POST", `/api/cartes/${SLUG}/reprendre`, {}, ["etat.py", ["reprendre", SLUG, "--pousser"]]],
  ];
  for (const [meth, chemin, corps, [outil, argv]] of clics) {
    const r = await requete(meth, chemin, corps);
    assert.equal(r.statut, 200, `${chemin} ${JSON.stringify(r.json)}`);
    const l = LOG().filter((x) => x.outil !== "commun.py").at(-1);
    assert.deepEqual([l.outil, l.argv, l.envoi], [outil, argv, "differe"], chemin);
  }
  assert.equal(synchros(), avant, "aucun tirer avant l'outil");
  // L'envoi en ligne suit en fond, par le même code que --pousser, sans jamais tourner pendant un clic.
  await attendreQue(() => LOG().slice(n0).some((x) => x.outil === "commun.py" && x.argv[0] === "envoyer"));
  await attendreQue(() => journalServeur().some((e) => e.evenement === "fond_fait" && e.quoi === "envoi"));
  const dc = journalServeur().filter((e) => e.evenement === "action_directe");
  assert.ok(dc.length >= clics.length);
});

test("un outil qui refuse : la phrase claire, rien d'envoyé pour ce clic", async () => {
  await new Promise((r) => setTimeout(r, 1500));   // les envois en fond des clics d'avant sont finis
  const n0 = LOG().length;
  const r = await requete("POST", "/api/propositions/bloque-1/supprimer", {});
  assert.equal(r.statut, 409);
  assert.equal(r.json.erreur, "STATUT");
  assert.match(r.json.message, /Cette idée a déjà changé de place/);
  await new Promise((x) => setTimeout(x, 300));
  assert.ok(!LOG().slice(n0).some((x) => x.outil === "commun.py"), "pas d'envoi après un refus");
});

test("valider : état tout de suite, suite du head of content en fond sans attente montrée, sa réponse dans le chat", async () => {
  const chat = `${SLUG}:hoc`;
  const r = await requete("POST", `/api/cartes/${SLUG}/valider`, {});
  assert.equal(r.statut, 200);
  const l = LOG().filter((x) => x.outil === "etat.py").at(-1);
  assert.deepEqual([l.argv, l.envoi], [["valider", SLUG, "--pousser"], "differe"]);
  await attendreQue(() => s.pont.actif(chat));
  // Pendant que le head of content travaille : ni le chat ni la carte ne disent « en cours » ; les retouches passent.
  const c = await requete("GET", `/api/chats/${encodeURIComponent(chat)}`);
  assert.notEqual(c.json.etat, "en_cours");
  assert.ok(!c.json.messages.some((x) => x.type === "etat" && x.etat === "en_cours"), JSON.stringify(c.json.messages));
  assert.equal((await requete("GET", `/api/cartes/${SLUG}`)).json.activite, null);
  assert.equal((await requete("POST", `/api/cartes/${SLUG}/accroche`, { n: 1 })).statut, 200);
  assert.equal((await requete("POST", `/api/cartes/${SLUG}/brief`, { legende: "Ta nouvelle légende" })).statut, 200);
  // Le message parti au modèle est celui d'avant ; sa réponse arrive dans le chat, comme d'habitude.
  await attendreQue(() => m.lancements().some((x) => x.evenement === "message" && /J'ai validé le contenu ton-site-sans-agence\./.test(x.texte)));
  await attendreQue(() => !s.pont.actif(chat), { delaiMs: 15000 });
  const fin = (await requete("GET", `/api/chats/${encodeURIComponent(chat)}`)).json;
  assert.ok(fin.messages.some((x) => x.role === "studio" && x.type === "texte"), "réponse dans le chat");
  assert.ok(fin.messages.some((x) => x.role === "romain" && x.texte === "J'ai validé ce contenu."));
  assert.ok(journalServeur().some((e) => e.evenement === "session_lancee" && e.discret === true));
});

test("un message pendant la suite discrète la rend visible", async () => {
  const chat = `${SLUG}:hoc`;
  assert.equal((await requete("POST", `/api/cartes/${SLUG}/valider`, {})).statut, 200);
  await attendreQue(() => s.pont.actif(chat));
  assert.equal((await requete("POST", `/api/chats/${encodeURIComponent(chat)}/messages`, { texte: "et la légende ?" })).statut, 200);
  const c = (await requete("GET", `/api/chats/${encodeURIComponent(chat)}`)).json;
  assert.equal(c.etat, "en_cours");
  assert.equal((await requete("GET", `/api/cartes/${SLUG}`)).json.activite, "en_cours");
  await attendreQue(() => !s.pont.actif(chat), { delaiMs: 15000 });
});

// ------------------------------------------------------------------ partie 2 : vrais outils, vrai git

const HOC = process.env.STUDIO_HOC_OUTILS;
test("vrais outils : un clic direct envoie en ligne exactement ce que le chat envoie", { skip: !HOC && "STUDIO_HOC_OUTILS absent" }, async () => {
  const sh = (cwd, ...a) => git(cwd, ...a).trim();
  const w = monde();
  try {
    const distant = depotGit(w);
    fs.cpSync(HOC, path.join(w.depot, "outils"), { recursive: true, filter: (f) => !f.includes("__pycache__") && !f.includes(`${path.sep}tests`) });
    const source = path.resolve(HOC, "..");
    for (const f of ["client.json", "idees.md", "semaines/_modele.md", "veille/outliers.md", "veille/statuts.json"]) {
      if (fs.existsSync(path.join(source, f))) { fs.mkdirSync(path.dirname(path.join(w.depot, f)), { recursive: true }); fs.copyFileSync(path.join(source, f), path.join(w.depot, f)); }
    }
    const reel = path.join(w.depot, "contenus", "mon-reel");
    fs.mkdirSync(reel, { recursive: true });
    fs.writeFileSync(path.join(reel, "script.md"), "# Mon reel\n\n- Format : face caméra\n\n## Texte complet\nUn texte.\n\n## Légende\nUne légende.\n");
    fs.writeFileSync(path.join(reel, "etat.json"), JSON.stringify({ version: 1, titre: "Mon reel", format: "reel", cree_le: "2026-11-30T10:00:00+01:00", proposition: null, declinaison_de: null, jour_prevu: null, valide: null, refuse: null }, null, 2) + "\n");
    sh(w.depot, "add", "-A"); sh(w.depot, "commit", "-q", "-m", "outils"); sh(w.depot, "push", "-q");
    const idees = [{ titre: "Pourquoi tu réponds à 23 h", format: "reel", angle: "le message qui attend", source: { type: "chat", ref: null }, pourquoi_maintenant: "il en a parlé" },
      { titre: "Le tableur de suivi", format: "carrousel", angle: "un outil simple", source: { type: "idee_yoan", ref: "30/11" }, pourquoi_maintenant: "lancée hier" }];
    const env = { ...process.env, HOC_DEPOT: w.depot, HOC_MAINTENANT: "2026-11-30T10:00:00" };
    const ligne = execFileSync("python3", [path.join(w.depot, "outils", "idees.py"), "proposer", "--pousser"], { cwd: w.depot, env, input: JSON.stringify({ demande: "des idées", idees }), encoding: "utf8" });
    assert.match(ligne, /OK/);
    const id = JSON.parse(fs.readFileSync(path.join(w.depot, "propositions", fs.readdirSync(path.join(w.depot, "propositions")).find((f) => f.endsWith(".json"))), "utf8")).idees[0].id;
    process.env.HOC_MAINTENANT = "2026-11-30T10:00:00";   // mêmes dates écrites par les deux chemins
    const srv = await demarrer({ env: { ...w.env, STUDIO_CLIENT: "yoan", HOC_MAINTENANT: "2026-11-30T10:00:00" }, silencieux: true });
    const [p0, c0] = [port, cookie];
    port = srv.config.port; cookie = await connecter(srv);
    try {
      const cas = [
        [`/api/propositions/${id}/supprimer`, { raison: "trop technique" }, ["idees.py", "refuser", id, "--raison", "trop technique"]],
        ["/api/cartes/mon-reel/valider", {}, ["etat.py", "valider", "mon-reel"]],
      ];
      for (const [k, [chemin, corps, [outil, ...args]]] of cas.entries()) {
        const avant = sh(distant, "rev-parse", "main");
        // Le chemin du chat (habituel) : sa copie et son dépôt en ligne à lui, au même point de départ que le studio.
        const chatDistant = path.join(w.racine, `chat-${k}.git`);
        const chat = path.join(w.racine, `chat-${k}`);
        sh(w.racine, "clone", "-q", "--bare", distant, chatDistant);
        sh(w.racine, "clone", "-q", chatDistant, chat);
        sh(chat, "config", "user.email", "test@exemple.invalid"); sh(chat, "config", "user.name", "Test");
        const r = await requete("POST", chemin, corps);
        assert.equal(r.statut, 200, JSON.stringify(r.json));
        // L'état local est écrit avant la réponse : enregistré, pas forcément encore en ligne.
        const direct = { msg: sh(w.depot, "log", "-1", "--format=%s"), chemins: sh(w.depot, "show", "--name-only", "--format=", "HEAD").split("\n").sort() };
        await attendreQue(() => sh(distant, "rev-parse", "main") !== avant, { delaiMs: 15000 });
        execFileSync("python3", [path.join(chat, "outils", outil), ...args, "--pousser"], { cwd: chat, env: { ...env, HOC_DEPOT: chat }, encoding: "utf8" });
        const parChat = { msg: sh(chat, "log", "-1", "--format=%s"), chemins: sh(chat, "show", "--name-only", "--format=", "HEAD").split("\n").sort() };
        assert.deepEqual(direct, parChat, chemin);
        // Ce qui est en ligne pour ces fichiers = ce que le chat a écrit.
        for (const f of direct.chemins) assert.equal(git(distant, "show", `main:${f}`), git(chatDistant, "show", `main:${f}`), f);
      }
      await attendreQue(() => !srv.pont.actif("mon-reel:hoc"), { delaiMs: 15000 });
    } finally {
      await srv.arreter();
      delete process.env.HOC_MAINTENANT;
      [port, cookie] = [p0, c0];
    }
  } finally {
    w.nettoyer();
  }
});
