// Un refus du serveur n'est jamais muet dans son journal (30/12/2026 : deux bandeaux « Ça n'a pas marché » chez Yoan
// après un choix de plan, rien dans le journal). Une écriture refusée, une panne d'outil (avec ce qu'il a écrit en
// erreur) ou un message générique : une ligne « refus ». Une lecture refusée avec une phrase claire : rien (bruit).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");

const SLUG = "ton-site-sans-agence";
let m, s, port, cookie;
const journal = () => fs.readFileSync(path.join(m.home, "serveur.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.evenement === "refus");

function requete(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { let json = null; try { json = JSON.parse(Buffer.concat(morceaux).toString("utf8")); } catch { /* texte */ } resolve({ statut: res.statusCode, json }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

before(async () => {
  m = monde();
  // Un outil qui plante sans verdict (trace Python en erreur).
  m.ecrire("depot/outils/etat.py", "#!/usr/bin/env python3\nimport sys\nsys.stderr.write('Traceback: boum dans etat.py\\n')\nsys.exit(1)\n");
  m.contenu(SLUG, { titre: "Ton site sans agence" });
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "temoin" }, silencieux: true });
  port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  cookie = String(r.headers["set-cookie"]).split(";")[0];
});

after(async () => { await s?.arreter(); m?.nettoyer(); });

test("panne d'outil : message générique au client, trace de l'outil dans le journal", async () => {
  const r = await requete("POST", `/api/cartes/${SLUG}/jour`, { jour: "2026-12-02" });
  assert.equal(r.statut, 500);
  assert.doesNotMatch(r.json.message, /boum|Traceback/);
  const l = journal().find((e) => e.route === `/api/cartes/${SLUG}/jour`);
  assert.ok(l, "une ligne refus");
  assert.equal(l.methode, "POST");
  assert.equal(l.statut, 500);
  assert.equal(l.code, "ECHEC");
  assert.match(l.detail, /etat\.py code 1 Traceback: boum/);
});

test("écriture refusée avec une phrase claire : notée aussi", async () => {
  const r = await requete("POST", `/api/cartes/${SLUG}/plans/99`, { choix: "stock", id: "x" });
  assert.ok(r.statut >= 400);
  assert.ok(journal().some((e) => e.route === `/api/cartes/${SLUG}/plans/99` && e.statut === r.statut && e.code === r.json.erreur));
});

test("lecture refusée avec une phrase claire : pas de ligne (bruit)", async () => {
  const avant = journal().length;
  const r = await requete("GET", "/api/cartes/contenu-qui-n-existe-pas");
  assert.equal(r.statut, 404);
  assert.equal(journal().length, avant);
});
