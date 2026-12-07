// La Galerie retrouvée par les agents (06/12/2026, rapport « autonomie des agents », partie Galerie) :
//  1. un enregistrement de l'écran du téléphone (un fil Instagram filmé : visages et voix d'autres coachs) n'est jamais
//     une face caméra : par son nom (« ScreenRecording_... », « RPReplay... ») ou par son image (pas d'appareil photo,
//     forme de l'écran) ; c'est un b-roll, décrit comme les autres ;
//  2. une vidéo ajoutée a son type et son analyse dès sa première écriture : plus de description lancée sur un b-roll
//     provisoire ; un écran ou une face caméra reçoit la consigne d'une vidéo, jamais celle d'une photo ;
//  3. les types décrits se règlent par client (« galerie_decrire » : Yoan ajoute l'écran ; Romain comme avant) et une
//     fiche sans fichier ne part jamais en description ;
//  4. chercher avec les mots du client (ce qu'il voit, ce qu'il entend, capitales, accents, pluriels, synonymes) ;
//  5. le rattrapage d'une Galerie d'avant : fiches sans fichier mises de côté, écrans de téléphone reclassés (lien du
//     contenu laissé où il est), échecs de description relancés ; simulation par défaut.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { monde, ICI } from "./aide.mjs";
import { outil } from "../../rangement/lib/commun.mjs";
import { Galerie, consigneDescription, validerDescription, chercherGalerie, seDecrit, typesDecrits } from "../../rangement/lib/galerie.mjs";
import { typeParLeNom, typeDeVideo, formatEcranDeTelephone } from "../../rangement/lib/analyse.mjs";
import { aDecrire } from "../galerie.mjs";
import { consigneStudio } from "../reglages.mjs";

const SKIP = process.platform !== "darwin" && "macOS seulement";
const CODE = path.resolve(ICI, "..", "..");
const nettoyages = [];
after(() => { for (const f of nettoyages.reverse()) f(); });

function video(chemin, { l = 360, h = 640, duree = 2, appareil = false } = {}) {
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=size=${l}x${h}:rate=30:duration=${duree}`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", ...(appareil ? ["-metadata", "com.apple.quicktime.make=Apple", "-metadata", "com.apple.quicktime.model=iPhone 14 Pro", "-movflags", "use_metadata_tags"] : []),
    chemin], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return chemin;
}

// Une Galerie de test avec des fiches écrites à la main (comme celles de la vraie Galerie de Yoan le 06/12/2026).
function galerieDeTest(m) {
  const g = new Galerie(path.join(m.racine, "Galerie"));
  fs.mkdirSync(g.fichesD, { recursive: true });
  fs.mkdirSync(g.fichiersD, { recursive: true });
  const fiche = (id, champs, { fichier = true, l = 360, h = 640 } = {}) => {
    const rel = `fichiers/${id}.mp4`;
    if (fichier) video(path.join(g.racine, rel), { l, h, duree: 2 + Object.keys(champs).length / 10 });
    const f = { version: 1, id, type: "b-roll", fichier: rel, nom_origine: `${id}.MP4`, taille: 1, duree_s: 2, orientation: "portrait",
      pris_le: "2026-12-06T11:02:12+01:00", ajoute_le: "2026-12-06T11:15:59+01:00", origine: { genre: "arrivee" }, vignettes: [],
      analyse: { etat: "faite", le: "2026-12-06T11:16:11+01:00" }, description: null, description_erreur: null, utilisations: [], ...champs };
    g.ecrireFiche(f);
    g.reindexer();
    return f;
  };
  return { g, fiche };
}

test("un enregistrement de l'écran du téléphone n'est jamais une face caméra (nom, puis image)", () => {
  // Les vrais noms de ses deux fichiers du 05 et du 06/12, classés « face » (visage et voix des coachs du fil).
  for (const nom of ["ScreenRecording_12-06-2026 11-02-11_1.MP4", "ScreenRecording_12-05-2026 19-42-21_1.MP4", "RPReplay_Final1700000000.MP4"]) {
    assert.deepEqual(typeParLeNom(nom, "video"), { type: "b-roll", raison: "ecran_telephone", sur: true }, nom);
    assert.equal(typeDeVideo({ nom, visage: { vu: true, part: 0.6 }, mots: 55 }).type, "b-roll", nom);
  }
  // L'écran de l'ordinateur reste un écran (écran partagé) ; une vidéo de l'iPhone reste regardée.
  assert.equal(typeParLeNom("Screen Recording 2026-12-06 at 11.02.11.mov", "video").type, "ecran");
  assert.equal(typeParLeNom("2026-12-04 14-19-59 screen.mov", "video").type, "ecran");
  assert.equal(typeParLeNom("IMG_8068.MOV", "video").sur, false);
  // Renommé : son image le dit (1180 x 2556 sans appareil photo) ; une vidéo de l'iPhone (Apple iPhone, 16:9) jamais.
  const tel = { largeur: 1180, hauteur: 2556, appareil: null };
  assert.equal(formatEcranDeTelephone(tel), true);
  assert.equal(formatEcranDeTelephone({ ...tel, appareil: "Apple iPhone 14 Pro" }), false);
  assert.equal(formatEcranDeTelephone({ largeur: 1080, hauteur: 1920, appareil: null }), false);
  assert.equal(formatEcranDeTelephone({ largeur: 2160, hauteur: 3840, appareil: "Apple iPhone 14 Pro" }), false);
  assert.deepEqual(typeDeVideo({ nom: "scroll.mp4", visage: { vu: true }, mots: 60, infos: tel }), { type: "b-roll", raison: "ecran_telephone", sur: true });
  assert.equal(typeDeVideo({ nom: "IMG_1.MOV", visage: { vu: true }, mots: 60, infos: { largeur: 2160, hauteur: 3840, appareil: "Apple iPhone" } }).type, "face");
});

test("l'analyse reconnaît un écran de téléphone renommé à son image, malgré les visages vus", { skip: SKIP }, () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const { g, fiche } = galerieDeTest(m);
  // 296 x 640 (rapport 2,16) sans appareil photo ; le faux Vision voit un visage, la fausse écoute entend des voix.
  const f = fiche("20261206-110212-fhcc", { nom_origine: "scroll-coachs.mp4", type_par: "studio", analyse: { etat: "a_faire" } }, { l: 296, h: 640 });
  const cam = fiche("20261205-170125-3k39", { nom_origine: "IMG_8068.MOV", type_par: "studio", analyse: { etat: "a_faire" } }, { l: 360, h: 640 });
  const env = { ...m.env, STUDIO_CLIENT: "yoan", GALERIE_VISAGE: path.join(ICI, "faux-visage.mjs"), RANGEMENT_COUPER: path.join(ICI, "faux-couper-galerie.mjs"),
    FAUX_VISAGES: JSON.stringify({ "scroll-coachs.mp4": 0.6, "IMG_8068.MOV": 0.45 }),
    FAUX_COUPER_TEXTES: JSON.stringify({ "scroll-coachs.mp4": "Army as your- Ok, donc comme- Hey, I'm Hamish. Here are the top five", "IMG_8068.MOV": "L'IA, elle monte pas mes vidéos parce que j'ai pas le temps" }) };
  const conf = { ...JSON.parse(fs.readFileSync(m.config.fichier, "utf8")), galerie: g.racine };
  fs.writeFileSync(m.config.fichier, JSON.stringify(conf));
  for (const x of [f, cam]) {
    const r = spawnSync(process.execPath, [path.join(CODE, "rangement", "analyser.mjs"), x.id, "--config", m.config.fichier], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  const a = g.fiche(f.id), b = g.fiche(cam.id);
  assert.deepEqual([a.type, a.type_raison], ["b-roll", "ecran_telephone"]);
  assert.equal(a.visage, undefined, "pas de regard : les visages sont ceux des autres");
  assert.match(a.parole.debut, /Hamish/, "écouté quand même : ce qu'on y entend sert à le retrouver");
  // Une vraie vidéo de la caméra, même verticale et sans appareil (forme 9:16) : visage et voix = face caméra.
  assert.deepEqual([b.type, b.type_raison], ["face", "visage_et_parole"]);
});

test("une vidéo ajoutée a son type et son analyse dès sa première écriture (plus de b-roll provisoire décrit)", () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const src = video(path.join(m.racine, "2026-12-04 15-06-11 cam.mov"));
  const ecrites = [];
  const ecrire = g.ecrireFiche.bind(g);
  g.ecrireFiche = (f) => { ecrites.push(structuredClone(f)); ecrire(f); };
  const f = g.ajouter(src, { type: "b-roll", nom_origine: path.basename(src), date: new Date(), duree_s: 2, orientation: "portrait" }, {
    copier: true, preparer: (x) => { x.type = "face"; x.type_par = "toi"; x.analyse = { etat: "a_faire" }; } });
  assert.equal(ecrites.length, 1);
  assert.deepEqual([ecrites[0].type, ecrites[0].analyse?.etat], ["face", "a_faire"]);
  assert.equal(f.type, "face");
  // Ce que voit le serveur à cet instant : rien à décrire (analyse pas finie, et une face caméra chez Yoan ne se décrit pas).
  assert.deepEqual(aDecrire({ galerie: g.racine, client: { galerie_decrire: ["b-roll", "photo", "ecran"] } }), []);
});

test("un écran ou une face caméra se décrit comme une vidéo (passages), jamais avec la consigne d'une photo", () => {
  for (const type of ["ecran", "face", "b-roll"]) {
    const c = consigneDescription({ type, duree_s: 230, parole: { debut: "OK, donc pour la suite, on se retrouve sur l'ordi" } }, { prenom: "Yoan" });
    assert.match(c, /un clip vidéo/, type);
    assert.match(c, /« passages » : les moments propres/, type);
    assert.doesNotMatch(c, /« Aucune : photo\. »/, type);
    assert.match(c, /on se retrouve sur l'ordi/, type);
  }
  assert.match(consigneDescription({ type: "ecran", duree_s: 20 }, { prenom: "Yoan" }), /écran de son ordinateur/);
  assert.match(consigneDescription({ type: "b-roll", type_raison: "ecran_telephone", duree_s: 20 }, { prenom: "Yoan" }), /écran de son téléphone/);
  assert.match(consigneDescription({ type: "photo" }, { prenom: "Yoan" }), /une photo/);
  // Un long enregistrement d'écran sans passage donné : le clip entier ; un b-roll reste exigeant.
  const d = { titre: "Mindmap ouverte dans le navigateur", ce_qu_on_voit: "x", action: "x", lieu: "x", cadrage: "x", personne_a_l_image: false, mots_cles: ["mindmap"] };
  assert.deepEqual(validerDescription({ ...d, passages: [] }, { type: "ecran", duree_s: 230 }).description.passages, [{ debut: 0, fin: 230 }]);
  assert.equal(validerDescription({ ...d, passages: [] }, { type: "b-roll", duree_s: 10 }).ok, false);
});

test("les types décrits se règlent par client ; une fiche sans fichier ne part jamais en description", { skip: SKIP }, () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const { g, fiche } = galerieDeTest(m);
  fiche("20261206-163409-ep44", { type: "ecran", nom_origine: "2026-12-06 16-13-58 screen.mov" });
  fiche("20261206-163408-h4f4", { type: "face", nom_origine: "2026-12-06 16-13-58 cam.mov" });
  fiche("20261204-151601-0l98", { type: "ecran", nom_origine: "2026-12-04 15-06-11 screen.mov", analyse: { etat: "a_faire" } }, { fichier: false });
  fiche("20261130-150657-0nt9", { type: "b-roll" });
  const yoan = { galerie: g.racine, client: { galerie_decrire: ["b-roll", "photo", "ecran"] } };
  const romain = { galerie: g.racine, client: { galerie_decrire: null } };
  assert.deepEqual(aDecrire(yoan).sort(), ["20261130-150657-0nt9", "20261206-163409-ep44"]);
  assert.deepEqual(aDecrire(romain), ["20261130-150657-0nt9"]);
  assert.deepEqual(typesDecrits(romain), ["b-roll", "photo"]);
  // « face » réglé : seulement tant qu'elle ne sert à aucun contenu.
  const avecFace = { client: { galerie_decrire: ["b-roll", "photo", "face"] } };
  assert.equal(seDecrit({ type: "face", utilisations: [] }, avecFace), true);
  assert.equal(seDecrit({ type: "face", utilisations: [{ slug: "x" }] }, avecFace), false);
});

test("chercher avec ses mots : une phrase entendue en capitales, ce qu'on voit, sans accents ni titre exact", () => {
  const fichiers = [
    { id: "20261206-110212-fhcc", type: "b-roll", type_raison: "ecran_telephone", nom_origine: "ScreenRecording_12-06-2026 11-02-11_1.MP4",
      titre_auto: "Army as your- Ok, donc comme- Hey, I'm Hamish", parole: { debut: "Army as your- Ok, donc comme- Hey, I'm Hamish. Here are the top five" },
      description: { titre: "Fil Instagram qui défile, reels de coachs sportifs", ce_qu_on_voit: "Des vidéos de coachs défilent sur l'écran du téléphone.", mots_cles: ["instagram", "reels", "coachs"] } },
    { id: "20261205-194221-kgye", type: "face", titre_auto: "La séance. Ça va là ? Ça, c'est les résultats que j'ai obtenus",
      parole: { debut: "La séance. Ça va là ? Ça, c'est les résultats que j'ai obtenus sur Instagram sur les 30 derniers jours" } },
    { id: "20261130-150657-0nt9", type: "b-roll", description: { titre: "Écran avec tableau de planning sur ton bureau, vue de dos", ce_qu_on_voit: "Un tableau bleu et gris.", mots_cles: ["bureau", "planning"] } },
    { id: "20261205-184619-h08b", type: "son", son: { nom: "PROUT SOUND EFFECT", genre: "bruitage" } },
  ];
  const premier = (q) => chercherGalerie(fichiers, q)[0]?.f.id || null;
  assert.equal(premier("le scroll insta avec que des coachs"), "20261206-110212-fhcc");
  assert.equal(premier("ARMY AS YOUR- OK, DONC COMME- HEY, I'M HAMISH"), "20261206-110212-fhcc");
  assert.equal(premier("ÇA, C'EST LES RÉSULTATS QUE J'AI OBTENUS SUR INSTAGRAM SUR LES 30"), "20261205-194221-kgye");
  assert.equal(premier("ECRAN AVEC TABLEAU DE PLANNING SUR TON BUREAU"), "20261130-150657-0nt9");
  assert.equal(premier("l'enregistrement de mon téléphone"), "20261206-110212-fhcc");
  assert.equal(premier("le bruit de prout"), "20261205-184619-h08b");
  assert.equal(premier("une plage au coucher du soleil"), null);
});

test("galerie.mjs chercher et lister --tout : les faces caméra et les écrans se retrouvent aussi", { skip: SKIP }, () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const { g, fiche } = galerieDeTest(m);
  fiche("20261205-194221-kgye", { type: "face", parole: { debut: "La séance. Ça va là ? Ça, c'est les résultats que j'ai obtenus sur Instagram" } });
  fiche("20261206-163409-ep44", { type: "ecran" });
  fiche("20261130-150657-0nt9", { type: "b-roll", description: { titre: "Planning sur ton bureau" } });
  const conf = { ...JSON.parse(fs.readFileSync(m.config.fichier, "utf8")), galerie: g.racine };
  fs.writeFileSync(m.config.fichier, JSON.stringify(conf));
  const outilG = (...a) => spawnSync(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), ...a, "--config", m.config.fichier], { env: { ...m.env, STUDIO_CLIENT: "yoan" }, encoding: "utf8" });
  const r = outilG("chercher", "les résultats que j'ai obtenus sur insta");
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.fichiers[0].id, "20261205-194221-kgye");
  assert.ok(j.fichiers[0].chemin.endsWith("fichiers/20261205-194221-kgye.mp4"));
  assert.deepEqual(JSON.parse(outilG("lister").stdout).fichiers.map((f) => f.id), ["20261130-150657-0nt9"]);
  assert.equal(JSON.parse(outilG("lister", "--tout").stdout).fichiers.length, 3);
});

test("rattraper : simulation d'abord, puis fiches sans fichier de côté, écran de téléphone reclassé (lien laissé), échecs relancés", { skip: SKIP }, () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const { g, fiche } = galerieDeTest(m);
  const slug = "les-coachs-qui-postent-le-plus-avec-l-ia";
  m.contenu(slug);
  fiche("20261206-110212-fhcc", { type: "face", type_raison: "visage_et_parole", type_par: "studio", nom_origine: "ScreenRecording_12-06-2026 11-02-11_1.MP4",
    utilisations: [{ slug, type: "face", le: "2026-12-06T11:21:43+01:00", source: "toi" }] });
  fs.mkdirSync(path.join(m.media, slug, "face"), { recursive: true });
  fs.linkSync(path.join(g.racine, "fichiers/20261206-110212-fhcc.mp4"), path.join(m.media, slug, "face", "20261206-110212-fhcc.mp4"));
  // Renommé (pas le nom de l'iPhone), forme d'écran : reconnu à l'image.
  fiche("20261205-194221-kgye", { type: "face", type_par: "studio", nom_origine: "resultats.mp4" }, { l: 296, h: 640 });
  fiche("20261206-163405-oom1", { type: "ecran", type_par: "toi", description_erreur: { le: "x", message: "Je n'ai pas réussi à décrire ce fichier." } });
  fiche("20261206-163533-n5yn", { type: "face", type_par: "toi", nom_origine: "2026-12-04 14-19-10 cam.mov", utilisations: [{ slug, type: "face" }] });
  fiche("20261204-151601-0l98", { type: "ecran", analyse: { etat: "a_faire" } }, { fichier: false });
  // Choisi par lui : jamais retouché, même au nom d'un enregistrement d'écran.
  fiche("20261205-120000-abcd", { type: "face", type_par: "toi", nom_origine: "ScreenRecording_12-05-2026 12-00-00_1.MP4" });
  const conf = { ...JSON.parse(fs.readFileSync(m.config.fichier, "utf8")), galerie: g.racine };
  fs.writeFileSync(m.config.fichier, JSON.stringify(conf));
  const avant = fs.readFileSync(path.join(g.fichesD, "20261206-110212-fhcc.json"), "utf8");
  const lancer = (...a) => spawnSync(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), "rattraper", ...a, "--config", m.config.fichier],
    { env: { ...m.env, STUDIO_CLIENT: "yoan" }, encoding: "utf8" });
  const sim = lancer();
  assert.equal(sim.status, 0, sim.stderr);
  const lignes = sim.stdout.trim().split("\n");
  assert.ok(lignes.includes("ORPHELINE 20261204-151601-0l98 ecran 20261204-151601-0l98.MP4"), sim.stdout);
  assert.ok(lignes.some((l) => l.startsWith("RECLASSE 20261206-110212-fhcc face -> b-roll") && l.includes(`lien laissé dans ${slug}/face`)), sim.stdout);
  assert.ok(lignes.some((l) => l.startsWith("RECLASSE 20261205-194221-kgye face -> b-roll")), sim.stdout);
  assert.ok(!lignes.some((l) => l.includes("20261205-120000-abcd")), "son choix reste le sien");
  assert.ok(lignes.includes("RELANCE 20261206-163405-oom1"), sim.stdout);
  assert.equal(lignes.at(-1), "OK orphelines=1 reclasses=2 relances=1 a_decrire=3 simulation=1");
  assert.equal(fs.readFileSync(path.join(g.fichesD, "20261206-110212-fhcc.json"), "utf8"), avant, "la simulation n'écrit rien");
  assert.ok(fs.existsSync(path.join(g.fichesD, "20261204-151601-0l98.json")));

  const r = lancer("--appliquer");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim().split("\n").at(-1), "OK orphelines=1 reclasses=2 relances=1 a_decrire=3");
  assert.ok(!fs.existsSync(path.join(g.fichesD, "20261204-151601-0l98.json")) && fs.existsSync(path.join(g.racine, ".orphelines", "20261204-151601-0l98.json")));
  const f = g.fiche("20261206-110212-fhcc");
  assert.deepEqual([f.type, f.type_raison, f.type_par], ["b-roll", "ecran_telephone", "studio"]);
  assert.equal(f.utilisations[0].type, "face", "son utilisation garde son dossier");
  assert.ok(fs.existsSync(path.join(m.media, slug, "face", "20261206-110212-fhcc.mp4")), "le lien du contenu n'a pas bougé");
  assert.equal(g.fiche("20261206-163405-oom1").description_erreur, null);
  assert.equal(g.fiche("20261205-120000-abcd").type, "face");
  assert.equal(g.index().fichiers.length, 5);
  // Ce que le serveur met en file ensuite : les deux écrans de téléphone (b-roll) et l'écran relancé.
  assert.deepEqual(aDecrire({ galerie: g.racine, client: { galerie_decrire: ["b-roll", "photo", "ecran"] } }).sort(),
    ["20261205-194221-kgye", "20261206-110212-fhcc", "20261206-163405-oom1"]);
  // Deuxième passage : plus rien à faire.
  assert.match(lancer("--appliquer").stdout, /OK orphelines=0 reclasses=0 relances=0 a_decrire=3/);
});

test("la consigne du studio dit aux agents de chercher avec ses mots (Yoan et Romain)", () => {
  for (const c of [consigneStudio("Yoan", "Yoan"), consigneStudio("Romain", "Yoan")]) {
    assert.match(c, /galerie\.mjs" chercher "<ses mots tels quels>"/);
    assert.match(c, /Ne lui redemande ni son titre exact/);
  }
});
