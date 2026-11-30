// Actions directes chez Romain (réglage « actions_directes » faux, 30/11/2026) : rien ne change. Chaque clic tire
// d'abord, l'outil tire et pousse lui-même (sans HOC_ENVOI), aucun envoi en fond, et la suite d'une validation se
// montre dans le chat comme avant.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

process.env.STUDIO_CLIENT = "romain";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue, depotGit } = await import("./aide.mjs");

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
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "romain" }, silencieux: true });
  port = s.config.port;
  cookie = await connecter(s);
});

after(async () => {
  await s?.arreter();
  delete process.env.FAUX_CLAUDE_SCENARIO;
  delete process.env.FAUX_CLAUDE_ATTENTE;
  m?.nettoyer();
});

test("réglage : faux chez Romain", () => {
  assert.equal(s.config.client.actions_directes, false);
});

test("Romain : chaque clic tire d'abord, l'outil pousse lui-même, rien en fond, la suite d'une validation se voit", async () => {
  const synchros = () => journalServeur().filter((e) => e.evenement === "synchro").length;
  await attendreQue(() => synchros() >= 1);
  const avant = synchros();
  for (const [chemin, corps] of [["/api/propositions/2026-11-30-1000-01/supprimer", {}], [`/api/cartes/${SLUG}/jour`, { jour: "2026-12-02" }], [`/api/cartes/${SLUG}/valider`, {}]]) {
    assert.equal((await requete("POST", chemin, corps)).statut, 200, chemin);
  }
  assert.equal(synchros(), avant + 3, "un tirer avant chaque clic, comme avant");
  assert.ok(LOG().every((x) => x.envoi === null && x.argv.at(-1) === "--pousser"), JSON.stringify(LOG()));
  assert.ok(!LOG().some((x) => x.outil === "commun.py"));
  const chat = `${SLUG}:hoc`;
  await attendreQue(() => s.pont.actif(chat));
  const c = (await requete("GET", `/api/chats/${encodeURIComponent(chat)}`)).json;
  assert.equal(c.etat, "en_cours");
  assert.equal((await requete("GET", `/api/cartes/${SLUG}`)).json.activite, "en_cours");
  assert.equal((await requete("POST", `/api/cartes/${SLUG}/accroche`, { n: 1 })).statut, 409, "retouche bloquée pendant que le head of content travaille, comme avant");
  await attendreQue(() => !s.pont.actif(chat), { delaiMs: 15000 });
  assert.ok(!journalServeur().some((e) => e.evenement === "action_directe" || e.discret));
});
