// Chez Romain (02/12/2026) : le lien en clair (plus de bouton dans le message privé du mot, la ligne « Le lien :
// ...?d=1 » le finit) et ses réponses sous le commentaire, retouchables dans le dossier du contenu et au moment de
// poster. Son vrai client (romain.json, message_lien_en_clair et reponses_modifiables vrais) avec les VRAIS outils de
// son head of content (zernio.py relier --attendre, ressource.py lister) ; ce que lit son serveur
// (publications/a-brancher.json) n'a plus de bouton. Rien chez Zernio. Le site est un petit serveur local.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.STUDIO_CLIENT = "romain";
const { demarrer } = await import("../studio.mjs");
const { monde, depotGit, git } = await import("./aide.mjs");

const ICI = path.dirname(fileURLToPath(import.meta.url));
// Les outils de son head of content qui savent le lien en clair et les réponses (02/12/2026) : HOC_ROMAIN_OUTILS_CLAIR,
// sinon la copie de travail de la livraison, sinon ceux d'à côté ; sautés si ce sont encore ceux d'avant (avec un bouton).
const CANDIDATS = [process.env.HOC_ROMAIN_OUTILS_CLAIR, path.resolve(ICI, "../../../../../../../../execution/romain/bascule-studio/hoc/outils"),
  path.resolve(ICI, "../../../../../agents/head-of-content/depot/outils")].filter(Boolean);
const OUTILS = CANDIDATS.find((d) => { try { return /def message_final\(/.test(fs.readFileSync(path.join(d, "zernio.py"), "utf8")); } catch { return false; } }) || CANDIDATS[0];
const PRESENTS = ["zernio.py", "ressource.py", "liaison.py", "commun.py"].every((n) => fs.existsSync(path.join(OUTILS, n)))
  && /def message_final\(/.test(fs.readFileSync(path.join(OUTILS, "zernio.py"), "utf8"));
const SITE = "https://ressources.fitavecromain.com";
const R = "routine-du-soir";
const LIEN = `${SITE}/${R}/`;
const VERIF = String.raw`#!/usr/bin/env python3
import json, os, sys
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": "zernio.py (Mac)", "argv": sys.argv[1:]}) + "\n")
slug = sys.argv[2]
print("CONTENU %s (reel) sur @fitavecromain" % slug)
print("LEGENDE (contenus/%s/script.md, 10 caractères) :" % slug)
print("Commente !")
print("MOT aucun")
print("OK prêt")
`;
const SCRIPT_A = `# Ta routine du soir\n\n## Légende\nCommente SOIREE et je t'envoie ma routine.\n\n## Message automatique\n- Mot : SOIREE\n- Lien : ${LIEN}\n- Bouton : Ouvrir ma routine\n- Message :\n  > Salut {{first_name}}, voilà ta routine du soir.\n- Validé par Romain : 20/11/2026\n`;
const SCRIPT_C = `# Le téléphone au lit\n\n## Message automatique\n- Mot : ECRAN\n- Lien : ${LIEN}\n- Bouton : Ma routine\n- Message :\n  > Salut {{first_name}}, pose le téléphone.\n- Validé par Romain : 21/11/2026\n`;

let m, s, port, cookie, journal, site, distant;

function requete(chemin, { methode = "GET", corps } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: methode, headers: { Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(methode !== "GET" ? { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } : {}) } }, (res) => {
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
    if (corps !== undefined) req.write(JSON.stringify(corps));
    req.end();
  });
}

// Le fichier tel qu'il est en ligne (le dépôt distant), ou null.
const enLigne = (rel) => { try { return git(m.depot, "show", `origin/main:${rel}`); } catch { return null; } };
const motsEnLigne = () => JSON.parse(enLigne("publications/a-brancher.json")).mots;
const carte = async (slug) => (await requete(`/api/cartes/${slug}`)).json;
const ressource = async () => (await requete("/api/ressources")).json.ressources.find((x) => x.slug === R);
const DANS_3_JOURS = new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10);

before(async () => {
  if (!PRESENTS) return;
  m = monde();
  journal = path.join(m.racine, "outils.jsonl");
  distant = depotGit(m);
  for (const n of ["zernio.py", "ressource.py", "liaison.py", "commun.py"]) m.ecrire(`depot/outils/${n}`, fs.readFileSync(path.join(OUTILS, n), "utf8"));
  m.ecrire("copie-mac/outils/zernio.py", VERIF);
  m.ecrire("depot/CLAUDE.md", "- **État : en ligne, https://ressources.fitavecromain.com**\n- **Message automatique (mot en commentaire) : en service**\n");
  m.ecrire(`depot/contenus/${R}/ressource.md`, `# Ressource gratuite : Ta routine du soir\n\n- Mot en commentaire : SOIREE\n- Statut : validée par Romain le 20/11/2026\n`);
  m.ecrire(`depot/site/${R}/index.html`, "<!doctype html><title>Ta routine du soir</title>\n");
  m.contenu(R, { titre: "Ta routine du soir (reel)" });
  m.ecrire(`depot/contenus/${R}/script.md`, SCRIPT_A);
  m.contenu("dormir-apres-la-salle", { titre: "Dormir après la salle" });
  m.ecrire("depot/contenus/dormir-apres-la-salle/script.md", "# Dormir après la salle\n\n## Légende\nCommente DORMIR.\n");
  m.contenu("le-telephone-au-lit", { titre: "Le téléphone au lit" });
  m.ecrire("depot/contenus/le-telephone-au-lit/script.md", SCRIPT_C);
  m.contenu("deja-poste", { titre: "Déjà posté" });
  m.ecrire("depot/contenus/deja-poste/script.md", "# Déjà posté\n");
  m.contenu("sans-ressource", { titre: "Sans ressource" });
  for (const slug of ["dormir-apres-la-salle", "deja-poste"]) m.ecrire(`Contenu/${slug}/face/rush-monte.mp4`, "video");
  // Déjà offerte avant ce lot : le mot du 1er reel attend sa vidéo, celui de « Déjà posté » est branché.
  m.json("depot/publications/a-brancher.json", { version: 1, mots: {
    [R]: { mot: "SOIREE", lien: LIEN, bouton: "Ouvrir ma routine", message: "Salut {{first_name}}, voilà ta routine du soir.", reponses: [],
      valide: "20/11/2026", source: `contenus/${R}/script.md`, prevu_le: "2026-11-24", cree_le: "2026-11-21T10:00:00Z", statut: "en attente" },
    "deja-poste": { mot: "NUITEE", lien: LIEN, bouton: "Ouvrir", message: "Salut {{first_name}}, la voilà.", reponses: [], valide: "19/11/2026",
      source: "contenus/deja-poste/script.md", cree_le: "2026-11-19T10:00:00Z", statut: "branché", video: "https://www.instagram.com/reel/AAA/", automatisation: "a1" },
  } });
  git(m.depot, "add", "-A");
  git(m.depot, "commit", "-q", "-m", "contenus");
  git(m.depot, "push", "-q", "origin", "main");
  // Le site, servi en local tel quel.
  site = http.createServer((req, res) => {
    const f = path.join(m.depot, "site", decodeURIComponent(req.url.split("?")[0]), "index.html");
    if (fs.existsSync(f)) { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fs.readFileSync(f)); } else { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { FAUX_OUTILS_LOG: journal, HOC_SITE_TEST: `http://127.0.0.1:${site.address().port}`, HOC_GH: "" });
  s = await demarrer({ env: { ...m.env, FAUX_OUTILS_LOG: journal }, silencieux: true });
  port = s.config.port;
  const r = await requete(`/?t=${s.jeton}`);
  cookie = r.entetes["set-cookie"][0].split(";")[0];
});

after(async () => {
  await s?.arreter("fin");
  site?.close();
  m?.nettoyer();
});

const t = (nom, f) => test(nom, { skip: !PRESENTS && "outils du head of content de Romain (lien en clair) absents" }, f);
const DEFAUT = ["C'est envoyé !", "Check tes DMs !", "Regarde tes messages !", "Envoyé en message !", "C'est dans tes DMs !"];
const LIGNE = `Le lien : ${LIEN}?d=1`;

t("l'état du studio : lien en clair et réponses retouchables chez Romain", async () => {
  const e = (await requete("/api/etat")).json;
  assert.equal(e.config.lien_en_clair, true);
  assert.equal(e.config.reponses_modifiables, true);
  assert.equal(e.config.ressources_mot, "serveur");
});

t("la ressource : la ligne du lien, la place du texte, ses réponses (celles par défaut sans réponses écrites), pas de bouton", async () => {
  const r = await ressource();
  assert.equal(r.ligne_lien, LIGNE);
  assert.equal(r.message_max_texte, 900 - LIGNE.length - 2);
  const a = r.contenus.find((x) => x.slug === R);
  assert.deepEqual(a.reponses, DEFAUT);
  assert.equal(a.bouton, null, "l'ancienne ligne Bouton du script est ignorée");
  assert.equal(a.message_final, `Salut [son prénom], voilà ta routine du soir.\n\n${LIGNE}`);
  assert.equal(a.mot_serveur.etat, "a_remettre", "son entrée d'avant (avec un bouton) est à remettre en attente sans bouton");
});

t("Enregistrer depuis le dossier : réponses retouchées, bouton ignoré ; l'entrée du serveur finit par le lien en clair", async () => {
  const r = await requete("/api/ressources/relier", { methode: "POST", corps: { contenu: "dormir-apres-la-salle", ressource: R, mot: "DORMIR",
    message: "Salut [son prénom], la routine pour bien dormir après la salle.", bouton: "Dormir mieux", reponses: "C'est envoyé !\n\n  Check   tes DMs ! " } });
  assert.equal(r.statut, 200, r.texte);
  // Chez Romain l'envoi part en fond (actions directes) : on attend qu'il soit en ligne, 15 s au plus.
  for (let i = 0; i < 150 && !motsEnLigne()["dormir-apres-la-salle"]; i++) await new Promise((x) => setTimeout(x, 100));
  const b = motsEnLigne()["dormir-apres-la-salle"];
  assert.ok(b, "l'entrée du serveur n'est pas arrivée en ligne");
  assert.equal(b.bouton, undefined);
  assert.deepEqual([b.mot, b.lien, b.statut], ["DORMIR", LIEN, "en attente"]);
  assert.equal(b.message_final, `Salut {{first_name}}, la routine pour bien dormir après la salle.\n\n${LIGNE}`);
  assert.deepEqual(b.reponses, ["C'est envoyé !", "Check tes DMs !"]);
  const l = JSON.parse(enLigne("contenus/dormir-apres-la-salle/ressource-liee.json"));
  assert.deepEqual(l.reponses, ["C'est envoyé !", "Check tes DMs !"]);
  const x = (await ressource()).contenus.find((y) => y.slug === "dormir-apres-la-salle");
  assert.deepEqual([x.mot, x.mot_serveur.etat, x.valide], ["DORMIR", "en_attente", true]);
  assert.deepEqual(x.reponses, ["C'est envoyé !", "Check tes DMs !"]);
});

t("des réponses vides ou trop nombreuses : refusées avec une phrase claire, rien d'écrit", async () => {
  const tete = git(m.depot, "rev-parse", "HEAD").trim();
  for (const reponses of ["  \n ", Array.from({ length: 7 }, (_, i) => `Envoyé ${i} !`).join("\n")]) {
    const r = await requete("/api/ressources/relier", { methode: "POST", corps: { contenu: "le-telephone-au-lit", ressource: R, mot: "ECRAN",
      message: "Salut [son prénom], pose le téléphone.", reponses } });
    assert.equal(r.statut, 400, r.texte);
    assert.match(r.json.message, /réponse/);
  }
  assert.equal(git(m.depot, "rev-parse", "HEAD").trim(), tete);
});

t("au moment de poster : pas de bouton, la ligne du lien et la place du texte, les réponses du contenu", async () => {
  const r = await requete("/api/publication/recap", { methode: "POST", corps: { elements: [{ slug: "dormir-apres-la-salle", quand: `${DANS_3_JOURS} 18:30` }] } });
  assert.equal(r.statut, 200, r.texte);
  const e = r.json.elements[0].mot_serveur;
  assert.deepEqual([e.ressource, e.mot, e.bouton, e.etat], [R, "DORMIR", null, "en_attente"]);
  assert.equal(e.ligne_lien, LIGNE);
  assert.equal(e.max, 900 - LIGNE.length - 2);
  assert.deepEqual(e.reponses, ["C'est envoyé !", "Check tes DMs !"]);
});
