// La mindmap d'un reel en écran partagé dans le dossier du contenu (studio de Yoan, 14/12/2026) : entrée « Mindmap »
// dès que contenus/<slug>/mindmap.md existe (sortie des autres fichiers), page servie autonome et isolée (style, script
// et police posés dedans, CSP à nonce, bac à sable), version qui suit la source, phrase claire quand elle ne se lit pas.
// L'outil du dépôt est remplacé par un faux qui écrit une page au format de outils/mindmap.py (apercu).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { demarrer } from "../studio.mjs";
import { monde, attendreQue } from "./aide.mjs";

// Le faux mindmap.py : « apercu <slug> --sortie F » écrit la page (titre = 1re ligne de la source) ; la source peut
// demander un avertissement (« ATTENTION ») ou un refus (« REFUS »). Note chaque appel.
const FAUX = String.raw`#!/usr/bin/env python3
import os, sys
with open(os.path.join(os.environ["HOC_DEPOT"], "..", "appels.log"), "a") as f:
    f.write(" ".join(sys.argv[1:]) + "\n")
cmd, slug = sys.argv[1], sys.argv[2]
sortie = sys.argv[sys.argv.index("--sortie") + 1]
src = open(os.path.join(os.environ["HOC_DEPOT"], "contenus", slug, "mindmap.md"), encoding="utf-8").read()
if "REFUS" in src:
    print("BLOQUE FORMAT ligne 4 : une tabulation en début de ligne, mets deux espaces par niveau (contenus/%s/mindmap.md)" % slug)
    sys.exit(2)
if "ATTENTION" in src:
    print("ATTENTION REPERE ligne 9 : étape 2, « un mot » n'est pas dans le texte complet du brief")
titre = src.split("\n")[0].lstrip("# ").strip()
page = """<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Mindmap : %s</title>
<link rel="icon" href="/assets/icone.png">
<link rel="preload" href="/assets/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/mindmap.css">
<script src="/assets/mindmap.js" defer></script>
</head>
<body class="mm">
<main class="mm-scene" id="scene"><h1 class="mm-titre-tableau">%s</h1></main>
</body>
</html>
""" % (titre, titre)
open(sortie, "w", encoding="utf-8").write(page)
print("OK apercu %s : 2 étapes, 3 cartes" % slug)
`;

let m, s, port, cookie;

function requete(chemin, { avecCookie = true } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method: "GET", path: chemin,
      headers: { Host: `127.0.0.1:${port}`, ...(cookie && avecCookie ? { Cookie: cookie } : {}) } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => {
        const texte = Buffer.concat(morceaux).toString("utf8");
        let json = null;
        try { json = JSON.parse(texte); } catch { /* pas du JSON */ }
        resolve({ statut: res.statusCode, entetes: res.headers, texte, json });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

const carte = async (slug) => (await requete("/api/etat")).json.cartes.find((c) => c.slug === slug);

// Le flux d'événements du studio : les cartes reçues (ce que l'interface ouverte reçoit, sans rien demander).
function ecouterCartes() {
  const recues = [];
  let reste = "";
  const req = http.get({ host: "127.0.0.1", port, path: "/api/evenements", headers: { Host: `127.0.0.1:${port}`, Cookie: cookie } }, (res) => {
    res.setEncoding("utf8");
    res.on("data", (x) => {
      reste += x;
      const blocs = reste.split("\n\n"); reste = blocs.pop();
      for (const b of blocs) {
        const ev = /^event: (\w+)/m.exec(b)?.[1]; const data = /^data: (.*)$/m.exec(b)?.[1];
        if (ev === "carte" && data) { try { recues.push(JSON.parse(data)); } catch { /* rien */ } }
      }
    });
  });
  req.on("error", () => {});
  return { recues, fermer: () => req.destroy() };
}
const appels = () => { try { return fs.readFileSync(path.join(m.racine, "appels.log"), "utf8").trim().split("\n").filter(Boolean); } catch { return []; } };

before(async () => {
  m = monde();
  m.ecrire("depot/outils/mindmap.py", FAUX);
  m.ecrire("depot/site/assets/mindmap.css", '@font-face { font-family: "Instrument Sans"; src: url("/assets/fonts/instrument-sans.woff2") format("woff2"); }\n.mm { background: #fafaf7; }\n');
  m.ecrire("depot/site/assets/mindmap.js", '(function () { document.documentElement.classList.add("mm-js"); })();\n');
  m.ecrire("depot/site/assets/fonts/instrument-sans.woff2", "POLICE");
  // Un reel en écran partagé, brief validé, avec sa mindmap et un autre fichier.
  m.contenu("ecran-partage", { titre: "De l'idée au post", valide: m.valider("ecran-partage", "x") });
  m.ecrire("depot/contenus/ecran-partage/idee.md", "# De l'idée au post\n");
  m.ecrire("depot/contenus/ecran-partage/script.md", "# De l'idée au post\n\n## Texte complet\nBonjour\n");
  m.ecrire("depot/contenus/ecran-partage/mindmap.md", "# De l'idée au post\n\n## Cartes\n");
  // La même chose, plus une note : « Autres fichiers » reste pour elle seule.
  m.contenu("avec-note");
  m.ecrire("depot/contenus/avec-note/idee.md", "# Avec note\n");
  m.ecrire("depot/contenus/avec-note/mindmap.md", "# Avec note\n");
  m.ecrire("depot/contenus/avec-note/notes.md", "# Notes\n");
  // Un contenu sans mindmap (chez Romain, tous) ; et deux mindmaps à problème.
  m.contenu("sans-mindmap");
  m.ecrire("depot/contenus/sans-mindmap/idee.md", "# Sans\n");
  m.ecrire("depot/contenus/sans-mindmap/script.md", "# Sans\n\n## Texte complet\nSalut\n");
  m.contenu("illisible");
  m.ecrire("depot/contenus/illisible/mindmap.md", "# Illisible\nREFUS\n");
  m.contenu("decalee");
  m.ecrire("depot/contenus/decalee/mindmap.md", "# Décalée\nATTENTION\n");
  s = await demarrer({ env: { ...process.env, STUDIO_HOME: m.home, HOME: m.maison }, silencieux: true });
  port = s.config.port;
  const bon = await requete(`/?t=${s.jeton}`);
  cookie = bon.entetes["set-cookie"][0].split(";")[0];
});

after(async () => {
  await s?.arreter("tests");
  m?.nettoyer();
});

test("l'entrée « Mindmap » suit le brief, mindmap.md sort des autres fichiers", async () => {
  const c = await carte("ecran-partage");
  assert.deepEqual(c.fichiers.slice(0, 3), ["idee", "brief", "mindmap"]);
  assert.ok(!c.fichiers.includes("autres"), "mindmap.md seul n'est pas un autre fichier");
  assert.match(c.mindmap_v, /^[0-9a-f]{12}$/);
  const n = await carte("avec-note");
  assert.deepEqual(n.fichiers, ["idee", "mindmap", "autres"]);
  const d = (await requete("/api/cartes/avec-note")).json;
  assert.deepEqual(d.autres.map((f) => f.nom), ["notes"]);
  assert.equal(d.mindmap.url, `/api/cartes/avec-note/mindmap?v=${n.mindmap_v}`);
  // mindmap.md ne se sert plus en texte brut par les autres fichiers.
  assert.equal((await requete("/api/cartes/avec-note/fichiers/mindmap.md")).statut, 404);
});

test("sans mindmap (Romain) : rien ne change", async () => {
  const c = await carte("sans-mindmap");
  assert.ok(!c.fichiers.includes("mindmap"));
  assert.equal(c.mindmap_v, undefined);
  const d = (await requete("/api/cartes/sans-mindmap")).json;
  assert.equal(d.mindmap, undefined);
  const r = await requete("/api/cartes/sans-mindmap/mindmap");
  assert.equal(r.statut, 404);
});

test("la page : autonome, isolée, nonce neuf à chaque fois", async () => {
  const { mindmap } = (await requete("/api/cartes/ecran-partage")).json;
  const r = await requete(mindmap.url);
  assert.equal(r.statut, 200);
  assert.match(r.entetes["content-type"], /^text\/html/);
  assert.equal(r.entetes["x-frame-options"], "SAMEORIGIN");
  assert.equal(r.entetes["cache-control"], "no-store");
  const csp = r.entetes["content-security-policy"];
  const nonce = /'nonce-([^']+)'/.exec(csp)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, new RegExp(`script-src 'nonce-${nonce.replace(/[+/=]/g, "\\$&")}'`));
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /sandbox allow-scripts(;|$)/);
  assert.ok(!/allow-same-origin/.test(csp));
  // Style, script et police posés dans la page : plus aucune adresse du site, ni lien, ni script externe.
  assert.ok(r.texte.includes(`<style nonce="${nonce}">`));
  assert.ok(r.texte.includes(".mm { background: #fafaf7; }"));
  assert.ok(r.texte.includes(`url("data:font/woff2;base64,${Buffer.from("POLICE").toString("base64")}")`));
  assert.ok(r.texte.includes(`<script nonce="${nonce}">\n(function () {`));
  assert.ok(r.texte.indexOf("<script nonce") > r.texte.indexOf('<main class="mm-scene"'), "script après le tableau");
  assert.ok(!r.texte.includes("/assets/"));
  assert.ok(!/<link\b/.test(r.texte));
  assert.ok(!/<script src=/.test(r.texte));
  assert.ok(!r.texte.includes("NONCE_STUDIO_MINDMAP"));
  assert.ok(r.texte.includes("<h1 class=\"mm-titre-tableau\">De l'idée au post</h1>"));
  // Nonce neuf, page pas reconstruite (même version).
  const avant = appels().length;
  const r2 = await requete(mindmap.url);
  assert.notEqual(/'nonce-([^']+)'/.exec(r2.entetes["content-security-policy"])[1], nonce);
  assert.equal(appels().length, avant);
  assert.ok(appels().every((a) => a.startsWith("apercu ")));
  // Rien n'est écrit dans le dépôt.
  assert.ok(!fs.existsSync(path.join(m.depot, "site", "m")));
  // Sans le cookie du studio : refusé.
  assert.equal((await requete(mindmap.url, { avecCookie: false })).statut, 401);
});

test("la mindmap change : nouvelle version sur la carte, nouvelle page", async () => {
  const v = (await carte("ecran-partage")).mindmap_v;
  // Sans rien demander : le flux d'événements apporte la carte à sa nouvelle version (la vue ouverte se relit).
  const flux = ecouterCartes();
  await new Promise((r) => setTimeout(r, 200));
  m.ecrire("depot/contenus/ecran-partage/mindmap.md", "# Où je mets l'IA\n\n## Cartes\n- une de plus\n");
  const c = await attendreQue(() => flux.recues.find((x) => x.slug === "ecran-partage" && x.mindmap_v && x.mindmap_v !== v), { delaiMs: 15000 });
  flux.fermer();
  const r = await requete(`/api/cartes/ecran-partage/mindmap?v=${c.mindmap_v}`);
  assert.equal(r.statut, 200);
  assert.ok(r.texte.includes("<h1 class=\"mm-titre-tableau\">Où je mets l'IA</h1>"));
  // Le brief change aussi la version (les étapes suivent le texte).
  m.ecrire("depot/contenus/ecran-partage/script.md", "# De l'idée au post\n\n## Texte complet\nBonjour, autre texte\n");
  await attendreQue(async () => (await carte("ecran-partage")).mindmap_v !== c.mindmap_v);
});

test("une mindmap qui ne se lit pas : une phrase claire, pas une page blanche", async () => {
  const r = await requete("/api/cartes/illisible/mindmap");
  assert.equal(r.statut, 409);
  assert.match(r.entetes["content-type"], /^text\/html/);
  assert.match(r.entetes["content-security-policy"], /sandbox allow-scripts/);
  assert.ok(r.texte.includes("<h1>Ta mindmap ne se lit pas.</h1>"));
  assert.ok(r.texte.includes("Demande à ton head of content de la corriger dans le chat de ce contenu."));
  assert.ok(r.texte.includes("ligne 4 : une tabulation en début de ligne"));
  assert.ok(!r.texte.includes("contenus/"), "aucun chemin");
  assert.ok(!r.texte.includes(String.fromCharCode(0x2014)));
  // Corrigée : la page revient.
  m.ecrire("depot/contenus/illisible/mindmap.md", "# Lisible\n");
  await attendreQue(async () => (await requete("/api/cartes/illisible/mindmap")).statut === 200);
});

test("une étape qui ne suit plus le texte : la mindmap s'affiche, avec un bandeau", async () => {
  const r = await requete("/api/cartes/decalee/mindmap");
  assert.equal(r.statut, 200);
  assert.ok(r.texte.includes('<p class="studio-attention" role="status">Une étape de ta mindmap ne suit plus ton texte'));
  assert.ok(r.texte.includes("mm-titre-tableau"));
});

test("l'outil absent : la phrase le dit", async () => {
  fs.renameSync(path.join(m.depot, "outils", "mindmap.py"), path.join(m.depot, "outils", "mindmap.py.x"));
  try {
    const r = await requete("/api/cartes/avec-note/mindmap");
    assert.equal(r.statut, 409);
    assert.ok(r.texte.includes("L&#39;affichage des mindmaps n&#39;est pas encore installé sur ton Mac."));
    // L'entrée reste : mindmap.md ne disparaît pas en silence.
    assert.ok((await carte("avec-note")).fichiers.includes("mindmap"));
  } finally {
    fs.renameSync(path.join(m.depot, "outils", "mindmap.py.x"), path.join(m.depot, "outils", "mindmap.py"));
  }
});
