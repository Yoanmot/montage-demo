// Le témoin de la Galerie en ligne (leçon du 19/12/2026) : sans le réglage « stockage » (témoin, Romain), les réponses de
// GET /api/galerie, /api/galerie?pour=, /api/galerie/:id et /api/etat sont identiques à celles du code d'avant
// (`git archive galerie-cloud`), sur les MÊMES données (une Galerie remplie : photo, b-roll utilisé, face caméra, fiche
// sans fichier, contenus, registre). Les deux serveurs tournent dans des processus à part, chacun sur sa copie.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { ICI, FAUX_CLAUDE } from "./aide.mjs";

const CODE = path.join(ICI, "..", "..");
const DEPOT = path.join(CODE, "..");
const BRANCHE = process.env.TEMOIN_BRANCHE || "galerie-cloud";
const aBranche = spawnSync("git", ["rev-parse", "--verify", "--quiet", BRANCHE], { cwd: DEPOT }).status === 0;
const SKIP = !aBranche && `branche ${BRANCHE} absente`;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "temoin-gc-")));
const enfants = [];
after(() => {
  for (const p of enfants) { try { process.kill(-p.pid, "SIGKILL"); } catch { /* fini */ } }
  fs.rmSync(tmp, { recursive: true, force: true });
});

// Les mêmes données, à l'octet près, dans `racine`.
function fabriquer(racine, port) {
  const home = path.join(racine, "studio"), depot = path.join(racine, "depot"), media = path.join(racine, "Contenu"), maison = path.join(racine, "maison");
  const G = path.join(racine, "Galerie");
  for (const d of [home, depot, media, maison, path.join(depot, "contenus"), path.join(depot, "publications"), path.join(G, "fiches"), path.join(G, "fichiers"), path.join(G, "vignettes")]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(home, "studio.config.json"), JSON.stringify({
    version: 1, prenom: "Test", port, depot_hoc: depot, depot_mac: path.join(racine, "copie-mac"), media, arrivees: null, disque_externe: null,
    skills: path.join(maison, "skills"), agents: { idees: "head-of-content", montage: "monteur" }, sessions_en_parallele: 1, synchro_minutes: 0,
    publication: { simulation: true }, claude: { binaire: FAUX_CLAUDE, modele: null },
  }, null, 2));
  const contenu = (slug, titre) => {
    fs.mkdirSync(path.join(depot, "contenus", slug), { recursive: true });
    fs.writeFileSync(path.join(depot, "contenus", slug, "etat.json"), JSON.stringify({ version: 1, titre, format: "reel", cree_le: "2026-11-15T17:41:00+01:00" }));
  };
  contenu("reel-poste", "Le reel posté");
  contenu("reel-en-cours", "Le reel en cours");
  fs.writeFileSync(path.join(depot, "publications", "registre.json"), JSON.stringify({ version: 1, publications: {
    "reel-poste": { statut: "publié", publie_le: "2026-12-01T18:30:00+01:00" } } }));
  const fiche = (id, type, { utilisations = [], fichier = true, description = null, ext = ".mov" } = {}) => {
    if (fichier) fs.writeFileSync(path.join(G, "fichiers", `${id}${ext}`), `contenu ${id}`);
    fs.writeFileSync(path.join(G, "vignettes", `${id}.jpg`), "jpg");
    fs.writeFileSync(path.join(G, "fiches", `${id}.json`), JSON.stringify({
      version: 1, id, type, type_par: "studio", fichier: `fichiers/${id}${ext}`, nom_origine: `IMG_${id.slice(-4)}${ext}`, taille: 15 + id.length,
      empreinte: null, duree_s: type === "photo" ? null : 4.2, orientation: "portrait", pris_le: "2026-11-12T14:03:12+01:00",
      ajoute_le: `2026-11-12T16:${id.slice(-2)}:00+01:00`, arrive_le: "2026-11-12T16:40:00+01:00",
      origine: { genre: "arrivee", tournage: null, jour: "2026-11-12" }, vignettes: [`vignettes/${id}.jpg`], analyse: { etat: "faite", le: "2026-11-12T16:41:00+01:00" },
      titre_auto: type === "face" ? "Bonjour à tous" : null, description, description_erreur: null, utilisations,
    }));
  };
  const desc = { titre: "Barre chargée", ce_qu_on_voit: "Une barre.", action: "Rien.", lieu: "Salle.", cadrage: "Vertical.", personne_a_l_image: false,
    passages: [{ debut: 0, fin: 2 }], mots_cles: ["barre"], ecrite_le: "2026-11-12T17:00:00+01:00", par: "studio" };
  fiche("20261112-140312-aa01", "b-roll", { description: desc, utilisations: [{ slug: "reel-poste", type: "b-roll", le: "2026-11-20T10:00:00+01:00", source: "toi" }] });
  fiche("20261112-140312-aa02", "photo", { ext: ".jpg" });
  fiche("20261112-140312-aa03", "face", { utilisations: [{ slug: "reel-en-cours", type: "face", le: "2026-11-21T10:00:00+01:00", source: "toi" }] });
  fiche("20261112-140312-aa04", "b-roll", { fichier: false });
  const fiches = fs.readdirSync(path.join(G, "fiches")).sort().map((n) => JSON.parse(fs.readFileSync(path.join(G, "fiches", n), "utf8")))
    .sort((a, b) => b.ajoute_le.localeCompare(a.ajoute_le));
  fs.writeFileSync(path.join(G, "index.json"), JSON.stringify({ version: 1, maj: "2026-11-12T17:00:00+01:00", fichiers: fiches }));
  return { racine, home, maison };
}

function lancerServeur(code, monde, client, port) {
  const script = path.join(tmp, `lancer-${port}.mjs`);
  fs.writeFileSync(script, `const { demarrer } = await import(${JSON.stringify(path.join(code, "serveur", "studio.mjs"))});
const s = await demarrer({ silencieux: true });
console.log("PRET " + s.jeton);
`);
  const p = spawn(process.execPath, [script], { detached: true, stdio: ["ignore", "pipe", "inherit"], env: {
    ...process.env, HOME: monde.maison, STUDIO_HOME: monde.home, STUDIO_CLIENT: client, STUDIO_PORT: String(port), GALERIE_ENVOI_PAS_MS: "0",
    FAUX_CLAUDE_JOURNAL: path.join(monde.racine, "faux-claude.jsonl"), STUDIO_R2_ENV: "", STUDIO_R2_ENDPOINT: "",
  } });
  enfants.push(p);
  return new Promise((ok, ko) => {
    let out = "";
    const t = setTimeout(() => ko(new Error(`serveur muet : ${out}`)), 30000);
    p.stdout.on("data", (d) => { out += d; const m = /^PRET (\S+)$/m.exec(out); if (m) { clearTimeout(t); ok({ p, jeton: m[1], port }); } });
  });
}

function lire(port, cookie, chemin) {
  return new Promise((ok, ko) => {
    http.get({ host: "127.0.0.1", port, path: chemin, headers: { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}) } }, (r) => {
      const m = [];
      r.on("data", (x) => m.push(x));
      r.on("end", () => ok({ statut: r.statusCode, corps: Buffer.concat(m).toString("utf8"), cookie: r.headers["set-cookie"] }));
    }).on("error", ko);
  });
}

// Ce qui dépend de l'horloge ou de l'emplacement (pas du code) : neutralisé des deux côtés.
function normaliser(texte, racine) {
  return texte.split(racine).join("<RACINE>")
    .replace(/"(maj|maintenant|heure|demarre_le|depuis|le)":"[^"]*"/g, '"$1":"<HEURE>"');
}

async function reponses(code, client, nom, port) {
  const monde = fabriquer(path.join(tmp, nom), port);
  const s = await lancerServeur(code, monde, client, port);
  const accueil = await lire(port, null, `/?t=${s.jeton}`);
  const cookie = String(accueil.cookie).split(";")[0];
  const r = {};
  for (const chemin of ["/api/etat", "/api/galerie", "/api/galerie?pour=reel-en-cours", "/api/galerie/20261112-140312-aa01", "/api/galerie/20261112-140312-aa02",
    "/api/galerie/20261112-140312-aa03", "/api/galerie/20261112-140312-aa04", "/api/galerie/20261112-140312-aa01/fichier"]) {
    const x = await lire(port, cookie, chemin);
    r[chemin] = `${x.statut} ${normaliser(x.corps, monde.racine)}`;
  }
  process.kill(-s.p.pid, "SIGTERM");
  return r;
}

for (const client of ["temoin", "romain"]) {
  test(`témoin ${client} : mêmes réponses que le code d'avant (${BRANCHE}) sur les mêmes données`, { skip: SKIP }, async () => {
    const ancien = path.join(tmp, "ancien");
    if (!fs.existsSync(ancien)) {
      fs.mkdirSync(ancien, { recursive: true });
      const a = spawnSync("/bin/sh", ["-c", `git archive ${BRANCHE} studio | tar -x -C "${ancien}"`], { cwd: DEPOT, encoding: "utf8" });
      assert.equal(a.status, 0, a.stderr);
    }
    const base = 41000 + Math.floor(Math.random() * 8000);
    const [avant, apres] = await Promise.all([
      reponses(path.join(ancien, "studio"), client, `avant-${client}`, base),
      reponses(CODE, client, `apres-${client}`, base + 1),
    ]);
    // Des réponses pleines (pas deux erreurs identiques) : la Galerie et ses 4 fiches, la fiche détaillée, le fichier.
    assert.match(avant["/api/galerie"], /^200 /);
    for (const id of ["aa01", "aa02", "aa03", "aa04"]) assert.ok(avant["/api/galerie"].includes(`20261112-140312-${id}`), id);
    assert.match(avant["/api/galerie/20261112-140312-aa01"], /^200 .*"description_detail"/);
    assert.match(avant["/api/galerie/20261112-140312-aa01/fichier"], /^200 contenu 20261112-140312-aa01$/);
    assert.match(avant["/api/etat"], /^200 .*"arrivees_icloud":null/);
    for (const chemin of Object.keys(avant)) {
      if (chemin === "/api/etat") {
        // La version du code (empreinte du dépôt) diffère par nature : tout le reste doit être identique.
        const sans = (t) => t.replace(/"version":"[^"]*"/g, '"version":"<CODE>"');
        assert.equal(sans(apres[chemin]), sans(avant[chemin]), `${client} ${chemin}`);
      } else assert.equal(apres[chemin], avant[chemin], `${client} ${chemin}`);
    }
  });
}
