// Remise au propre (bascule du studio de Romain, 01/12/2026) : essai sans rien écrire, puis appliquer ; montages commencés,
// carrousels et contenus programmés intouchés ; liste relançable sans effet ; types lus dans les vraies descriptions.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
process.env.STUDIO_CLIENT = "romain";
const { monde, attendreQue } = await import("./aide.mjs");
const { Galerie, typeVu } = await import("../../rangement/lib/galerie.mjs");
const { typeParDescription } = await import("../../rangement/lib/type-description.mjs");
const { remise } = await import("../../rangement/remise-au-propre.mjs");
const nettoyer = [];
after(async () => { for (const f of nettoyer.reverse()) await f(); });
const D = (titre, action, mots_cles = [], personne = true) => ({ titre, action, mots_cles, personne_a_l_image: personne });

test("types : de vraies descriptions de sa Galerie", () => {
  for (const [t, d] of [
    ["face", D("Toi face caméra dans ta salle, en train de parler", "Au début, la caméra montre la salle vide, puis tu parles à la caméra.", ["face caméra"])],
    ["face", D("Tu parles face caméra, torse nu, dans un jardin", "Tu parles en continu face caméra : tu pointes le doigt.")],
    ["face", D("Toi face caméra dans ta salle, conseil pour s'entraîner sans temps", "Tu t'exprimes avec beaucoup de gestes : tu pointes du doigt.", ["face caméra"])],
    ["exercice", D("Tractions lestées à la barre, vue de dos", "Tu enchaînes les tractions.", ["tractions"])],
    ["exercice", D("Squat sur une jambe sur plateau d'équilibre, face caméra", "Tu descends en fente sur une jambe.")],
    ["exercice", D("Échauffement et mobilité en salle, face caméra puis au sol", "Tu expliques en parlant à la caméra, puis tu t'étires.")],
    [null, D("Machine Nespresso qui coule un café", "Le café coule dans la tasse.", ["café"], false)],
    [null, D("Balade en quad dans le désert, casque et lunettes en selfie", "Les quads montent et descendent les dunes.", ["désert"])],
    [null, D("Disques Rogue jaune et bleu rangés sur le mur", "La caméra reste fixe sur le mur.", ["musculation", "disques"], false)], [null, null]]) assert.equal(typeParDescription(d), t, d?.titre);
});

function video(p, s) { fs.mkdirSync(path.dirname(p), { recursive: true });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=90x160:d=${s}:r=10`, "-pix_fmt", "yuv420p", p]); return p; }

test("essai puis appliquer", async () => {
  const m = monde(); nettoyer.push(() => m.nettoyer());
  process.env.HOME = m.maison;
  const { lireConfig } = await import("../../rangement/lib/commun.mjs");
  const config = { ...lireConfig(path.join(m.home, "studio.config.json")), galerieDAbord: true, typesGalerie: [{ id: "exercice" }] };
  const M = (x) => path.join(m.media, x);
  const g = new Galerie(config.galerie);
  for (const s of ["idee-a", "monte-b", "encours-c", "programme-d"]) m.contenu(s, { titre: `Titre ${s}` });
  m.contenu("carr-e", { titre: "Carr", format: "carrousel" });
  m.json("depot/publications/registre.json", { version: 1, publications: { "programme-d": { statut: "programmé", plateformes: { instagram: { statut: "programmé", zernio_post: "p" } } } } });
  // La Galerie d'avant : un b-roll lié au contenu à l'idée et au contenu monté, une face caméra décrite, un exercice, un double.
  const ajouter = (nom, s, description) => { const f = g.ajouter(video(path.join(m.racine, "src", nom), s), { type: "b-roll", date: new Date(), duree_s: s, nom_origine: nom }); return g.completer(f.id, (x) => { x.description = description; }); };
  const lie = ajouter("lie.mov", 1, D("Café", "Le café coule."));
  const face = ajouter("face.mov", 1.1, D("Tu parles face caméra, torse nu", "Tu parles à la caméra."));
  const exo = ajouter("exo.mov", 1.2, D("Pompes vues de dos", "Tu enchaînes les pompes."));
  const double = ajouter("double.mov", 1.3, D("Rue", "Tu marches."));
  g.lier(m.media, "idee-a", lie.id); g.lier(m.media, "monte-b", lie.id);
  video(M("idee-a/face/IMG_1.MOV"), 1.4); fs.copyFileSync(g.chemin(double), M("idee-a/b-roll/IMG_2.MOV"));
  video(M("monte-b/face/IMG_3.MOV"), 1.5); fs.writeFileSync(M("monte-b/face/IMG_3-monte.mp4"), "x");
  video(M("encours-c/face/IMG_4.MOV"), 1.6); fs.mkdirSync(M("encours-c/face/IMG_4-montage"));
  video(M("programme-d/face/IMG_5.MOV"), 1.7);
  fs.mkdirSync(M("carr-e/photos"), { recursive: true }); fs.writeFileSync(M("carr-e/photos/slide-01.jpg"), "x");
  video(M("_a-ranger/IMG_6.MOV"), 1.8); fs.writeFileSync(M("_a-ranger/memo.m4a"), "x"); m.json("Contenu/_a-ranger/a-ranger.json", { version: 1, fichiers: [{ nom: "IMG_6.MOV" }] });
  video(M("_bibliotheque/b-roll/clip-1.mov"), 1.9); video(M("_bibliotheque/b-roll/clip-2.mov"), 2);
  m.json("Contenu/_bibliotheque/index.json", { version: 1, clips: { "clip-1": { contenus: ["idee-a"] }, "clip-2": { contenus: ["monte-b"] } } });
  fs.symlinkSync("../../_bibliotheque/b-roll/clip-1.mov", M("idee-a/b-roll/clip-1.mov"));
  fs.mkdirSync(M("monte-b/b-roll"), { recursive: true }); fs.symlinkSync("../../_bibliotheque/b-roll/clip-2.mov", M("monte-b/b-roll/clip-2.mov"));
  const photo = () => execFileSync("find", [m.media, config.galerie, "-type", "f", "-o", "-type", "l"], { encoding: "utf8" }).split("\n").filter((x) => !/index\.json|vignettes/.test(x)).sort().join("\n");
  const avant = photo();
  const e = remise(config, {});
  assert.equal(photo(), avant, "essai : rien n'a bougé");
  assert.equal(e.applique, false);
  assert.deepEqual(e.totaux, { galerie: 4, contenus_vides: 1, contenus_gardes: 4, vers_galerie: 4, liens_retires: 2, laisses: 2, erreurs: 0 });
  assert.deepEqual(Object.fromEntries(e.contenus.filter((c) => c.garde).map((c) => [c.slug, c.garde])), { "carr-e": "carrousel", "encours-c": "montage commencé", "monte-b": "vidéo montée", "programme-d": "publication : programmé" });
  assert.deepEqual(e.types, { face: 1, exercice: 1, "b-roll": 2, photo: 0 });
  const r = remise(config, { appliquer: true });
  assert.equal(r.erreurs.length, 0, JSON.stringify(r.erreurs));
  // Le contenu à l'idée est vide, sa face caméra est dans la Galerie, le double est dans la sauvegarde.
  for (const s of ["face", "b-roll"]) assert.deepEqual(fs.readdirSync(M(`idee-a/${s}`)), []);
  const noms = new Galerie(config.galerie).index().fichiers.map((f) => f.nom_origine);
  for (const n of ["IMG_1.MOV", "IMG_6.MOV", "clip-1.mov"]) assert.ok(noms.includes(n), n);
  assert.equal(noms.filter((n) => n === "IMG_2.MOV").length, 0);
  assert.ok(fs.existsSync(path.join(r.sauvegarde, "doublons/idee-a/b-roll/IMG_2.MOV")) && fs.existsSync(path.join(r.sauvegarde, "fiches")));
  assert.equal(new Galerie(config.galerie).index().fichiers.find((f) => f.nom_origine === "IMG_1.MOV").type, "face");
  // Rien d'autre n'a bougé : montage commencé, monté, programmé, carrousel, clip d'un contenu gardé, mémo vocal.
  for (const x of ["monte-b/face/IMG_3.MOV", "monte-b/face/IMG_3-monte.mp4", "encours-c/face/IMG_4.MOV", "programme-d/face/IMG_5.MOV", "carr-e/photos/slide-01.jpg", "_a-ranger/memo.m4a", "monte-b/b-roll/clip-2.mov", `monte-b/b-roll/${path.basename(lie.fichier)}`]) assert.ok(fs.existsSync(M(x)), x);
  const fl = g.fiche(lie.id);
  assert.deepEqual(fl.utilisations.map((u) => u.slug), ["monte-b"]);
  assert.equal(g.fiche(face.id).type, "face"); assert.equal(g.fiche(exo.id).type, "b-roll"); assert.equal(typeVu(g.fiche(exo.id), config), "exercice");
  assert.deepEqual(JSON.parse(fs.readFileSync(M("_a-ranger/a-ranger.json"))).fichiers, []);
  // Relancée : plus rien à faire.
  const r2 = remise(config, { appliquer: true });
  assert.deepEqual([r2.totaux.contenus_vides, r2.totaux.vers_galerie, r2.totaux.liens_retires], [0, 0, 0]);
});

test("le serveur lance la remise au propre tout seul, une fois, et l'enregistre dans le dépôt", async () => {
  const m = monde(); nettoyer.push(() => m.nettoyer());
  m.contenu("idee-a", { titre: "Titre A" });
  video(path.join(m.media, "idee-a/face/IMG_1.MOV"), 1);
  const { demarrer } = await import("../studio.mjs");
  const s = await demarrer({ env: { ...process.env, STUDIO_HOME: m.home, HOME: m.maison }, silencieux: true });
  nettoyer.push(() => s.arreter("tests"));
  assert.equal(s.config.client.galerie_analyse.remise, "appliquer");
  const f = path.join(m.depot, "rapports/remise-appliquer.json");
  await attendreQue(() => fs.existsSync(f), 20000);
  const r = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(r.applique, true);
  assert.deepEqual(r.contenus.map((c) => [c.slug, c.vers_galerie.length]), [["idee-a", 1]]);
  assert.ok(fs.existsSync(path.join(m.home, "remise-appliquer.json")));
  assert.ok(!fs.existsSync(path.join(m.media, "idee-a/face/IMG_1.MOV")), "passée dans la Galerie");
});

test("une vidéo ajoutée à la main n'est pas écoutée ; sa description en fait une face caméra ; envoyée pendant un tournage, elle l'est", () => {
  const m = monde(); nettoyer.push(() => m.nettoyer());
  const R = path.resolve(import.meta.dirname, "../../rangement"), conf = path.join(m.home, "studio.config.json");
  const env = { ...process.env, HOME: m.maison, STUDIO_HOME: m.home, STUDIO_CLIENT: "romain", GALERIE_VISAGE: path.join(import.meta.dirname, "faux-visage.mjs"), FAUX_VISAGES: JSON.stringify({ "IMG_1.MOV": 0.35, "IMG_2.MOV": 0.35 }),
    RANGEMENT_COUPER: path.join(import.meta.dirname, "faux-couper-galerie.mjs"), FAUX_COUPER_TEXTES: JSON.stringify({ "IMG_2.MOV": "Je vais te montrer comment faire tes tractions ce matin." }) };
  const node = (...a) => execFileSync(process.execPath, a, { encoding: "utf8", env });
  const ajouter = (nom, s) => { const p = video(path.join(m.home, "envois", nom), s); return /AJOUTE (\S+)/.exec(node(path.join(R, "galerie.mjs"), "ajouter", p, "--envoi", "--config", conf, ...(nom === "IMG_2.MOV" ? ["--plan", "plan-1"] : [])))[1]; };
  const g = new Galerie(m.config.galerie), a = ajouter("IMG_1.MOV", 25), b = ajouter("IMG_2.MOV", 26);
  for (const id of [a, b]) node(path.join(R, "analyser.mjs"), id, "--config", conf);
  assert.deepEqual([g.fiche(a).type, g.fiche(a).type_raison, g.fiche(a).parole], ["b-roll", "pas_ecoute", undefined]);
  assert.equal(g.fiche(b).parole?.ecoute, "faite"); assert.equal(g.fiche(b).type, "face");
  const d = m.json("d.json", { titre: "Tu parles face caméra dans ta salle", ce_qu_on_voit: "Toi.", action: "Tu parles à la caméra.", lieu: "Ta salle.", cadrage: "Vertical.", personne_a_l_image: true, passages: [{ debut: 1, fin: 4, note: "net" }], mots_cles: ["face caméra", "salle", "parle", "torse nu", "conseils"] });
  node(path.join(R, "galerie.mjs"), "decrire", a, "--depuis", d, "--config", conf);
  assert.deepEqual([g.fiche(a).type, g.fiche(a).type_raison], ["face", "description"]);
});
