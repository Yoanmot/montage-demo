// Le format YouTube (Yoan, 04/12/2026) : actif par le fichier du client (`formats`), jamais chez le témoin ni chez
// Romain. Une vidéo YouTube suit le chemin du reel (rushs, montage, vidéo montée), son brief est facultatif (vlog tourné
// au fil de l'eau), le monteur la monte en 1920 x 1080, et rien ne la propose sur Instagram.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { monde } from "./aide.mjs";
import { construireCartes, briefDe, briefEcrit } from "../lecture.mjs";
import { messageAction } from "../file.mjs";
import { stade, libelle } from "../stades.mjs";
import { pageAccueil } from "../serveur.mjs";
import { chargerClient } from "../client.mjs";
import { recap } from "../../publication/publication.mjs";
import { formatsActifs, formatsDuClient, estVideo } from "../../interface/app/formats.js";
import { comptesParFormat, position } from "../../interface/app/etapes.js";
import { nomFormat } from "../../interface/app/genres.js";
// commun.js lit la largeur de la fenêtre au chargement : une fenêtre de test, avant de l'importer.
globalThis.window ??= { matchMedia: () => ({ matches: false, addEventListener() {} }) };
const { fichierParDefaut, ACTIONS_LOT } = await import("../../interface/app/commun.js");

const mondes = [];
after(() => mondes.forEach((m) => m.nettoyer()));
const LOCAL = { actions: [], actives: [], maintenant: new Date() };
const HTML = '<html lang="fr"><head><title>Studio</title></head><body></body></html>';

test("formats du client : Yoan a YouTube, le témoin et Romain gardent reel et carrousel", () => {
  assert.deepEqual(formatsActifs().map((f) => f.id), ["reel", "carrousel"], "sans page ni liste : le défaut");
  assert.deepEqual(formatsActifs(["youtube", "reel", "carrousel"]).map((f) => f.id), ["reel", "carrousel", "youtube"], "ordre de FORMATS");
  assert.deepEqual(formatsActifs("reel,carrousel,youtube").map((f) => f.id), ["reel", "carrousel", "youtube"], "attribut de la page");
  assert.equal(formatsDuClient(["inconnu"]), null, "rien de connu : le défaut");
  assert.equal(formatsDuClient(undefined), null);
  const yoan = chargerClient({ id: "yoan" });
  assert.deepEqual(formatsDuClient(yoan.formats), ["reel", "carrousel", "youtube"]);
  for (const id of ["romain", "temoin", "romain-test"]) assert.deepEqual(formatsDuClient(chargerClient({ id }).formats), ["reel", "carrousel"], `${id} : sans YouTube`);
  // La page porte les formats du client ; sans la clé, pas d'attribut (le défaut).
  const p = (client) => pageAccueil(HTML, { prenom: "X", contact: "X", theme: "yoan", appli: { nom: "Studio" }, client });
  assert.match(p(yoan), /data-formats="reel,carrousel,youtube"/);
  assert.match(p(chargerClient({ id: "romain" })), /data-formats="reel,carrousel"/);
  assert.match(p(chargerClient({ id: "temoin" })), /data-formats="reel,carrousel"/);
  assert.doesNotMatch(p({ id: "x" }), /data-formats/);
});

test("étapes : une vidéo YouTube suit le chemin du reel, « idée gardée » au départ, sa ligne dans « Tes contenus »", () => {
  const yt = (stadeYt) => ({ slug: "v", format: "youtube", stade: stadeYt });
  assert.equal(estVideo("youtube"), true);
  assert.equal(estVideo("carrousel"), false);
  assert.equal(nomFormat({ format: "youtube" }), "Vidéo YouTube");
  assert.equal(libelle("gardee", "youtube"), "idée gardée");
  assert.equal(libelle("gardee", "reel"), "brief à écrire", "reel inchangé");
  assert.equal(stade({ slug: "v", format: "youtube", etat: {} }, { dossier: true, face: ["IMG_1.mov"] }).stade, "rushs_recus", "rushs sans brief");
  assert.equal(stade({ slug: "v", format: "youtube", etat: {} }, { dossier: true, face: ["IMG_1.mov", "IMG_1-monte.mp4"] }).stade, "monte");
  assert.deepEqual(position(yt("monte")), position({ format: "reel", stade: "monte" }), "barre pleine à monté");
  assert.equal(fichierParDefaut({ ...yt("publie"), fichiers: ["idee", "montage", "video"] }), "video");
  assert.equal(ACTIONS_LOT.find((a) => a.type === "montage").ok(yt("rushs_recus")), true, "envoi au montage en lot");
  const cartes = [yt("gardee"), yt("monte"), { format: "reel", stade: "gardee" }, { format: "carrousel", stade: "valide" }];
  const sans = comptesParFormat(cartes.filter((c) => c.format !== "youtube"));
  assert.deepEqual(sans.map((f) => f.format), ["reel", "carrousel"], "sans YouTube : inchangé");
  const avec = comptesParFormat(cartes, ["reel", "carrousel", "youtube"]);
  assert.deepEqual(avec.map((f) => f.format), ["reel", "carrousel", "youtube"]);
  assert.equal(avec[0].total, 1, "les vidéos YouTube ne comptent pas dans les reels");
  assert.equal(avec[2].total, 2);
  assert.equal(avec[2].titre, "YouTube");
});

test("cartes : format lu dans etat.json (sinon dans l'idée), Montage dès l'idée gardée chez un client Galerie d'abord", () => {
  const m = monde();
  mondes.push(m);
  m.contenu("vlog", { format: "youtube", titre: "Mon vlog" });
  m.ecrire("depot/contenus/vieille/idee.md", "# Vieille\n\n- Format : youtube, vlog\n");
  m.contenu("reel-garde");
  m.ecrire("depot/contenus/reel-garde/idee.md", "# x\n\n- Format : reel\n");
  m.json("depot/propositions/2026-12-04-0900.json", { version: 1, cree_le: "2026-12-04T09:00:00+01:00", demande: "x", idees: [
    { id: "2026-12-04-0900-01", titre: "Proposée", format: "youtube", angle: "a", accroche: null, source: { type: "chat", ref: null },
      pourquoi_maintenant: "p", declinaison_de: null, statut: "proposee", date_statut: "2026-12-04", raison_refus: null, slug: null }] });
  const par = (cs, t) => cs.find((c) => c.titre === t);
  // Témoin (sans Galerie d'abord) : pas d'onglet Montage tant qu'aucun rush n'est là.
  let cartes = construireCartes(m.config, LOCAL);
  assert.equal(par(cartes, "Mon vlog").format, "youtube");
  assert.equal(par(cartes, "Mon vlog").libelle, "idée gardée");
  assert.deepEqual(par(cartes, "Mon vlog").fichiers, ["idee"]);
  assert.equal(par(cartes, "Vieille").format, "youtube", "ligne Format de l'idée");
  assert.equal(par(cartes, "Proposée").format, "youtube", "idée proposée");
  assert.equal("genre" in par(cartes, "Proposée"), false);
  // Galerie d'abord : Montage dès l'idée gardée pour la vidéo YouTube, et pour le reel aussi depuis le 13/12/2026
  // (reel sans brief, reel-sans-brief.test.mjs).
  m.config.galerieDAbord = true;
  cartes = construireCartes(m.config, LOCAL);
  assert.deepEqual(par(cartes, "Mon vlog").fichiers, ["idee", "montage"]);
  assert.deepEqual(par(cartes, "Titre reel-garde").fichiers, ["idee", "montage"]);
  // Des rushs choisis : « rushs reçus », sans brief.
  m.ecrire("Contenu/vlog/face/IMG_1.mov", "v");
  cartes = construireCartes(m.config, LOCAL);
  assert.equal(par(cartes, "Mon vlog").stade, "rushs_recus");
});

test("titre et description YouTube : lus dans le brief ; seuls (vidéo sans brief), la carte reste « idée gardée » avec un fichier Brief", () => {
  const m = monde();
  mondes.push(m);
  m.contenu("vlog", { format: "youtube", titre: "Mon vlog" });
  m.ecrire("depot/contenus/vlog/script.md", "# Mon vlog\n\n- Format : youtube\n- Brief : aucun\n\n## Titre YouTube\n\n  Mon   vlog de la semaine\n\n## Description YouTube\n\nLa vie.\n");
  const par = (cs, t) => cs.find((c) => c.titre === t);
  const c = par(construireCartes(m.config, LOCAL), "Mon vlog");
  assert.equal(c.stade, "gardee", "pas « brief à relire » : il n'y a rien à valider");
  assert.equal(c.libelle, "idée gardée");
  assert.deepEqual(c.fichiers, ["idee", "brief"]);
  const b = briefDe(m.config, "vlog", "youtube");
  assert.deepEqual([b.titre_youtube, b.description_youtube, b.description_repli, b.sans_brief], ["Mon vlog de la semaine", "La vie.", false, true]);
  // Un ancien brief complet, qui n'a qu'une légende : elle sert de description, et c'est un vrai brief.
  m.ecrire("depot/contenus/vlog/script.md", "# x\n\n## Texte complet\n\nBonjour.\n\n## Légende\n\nLa légende.\n");
  const b2 = briefDe(m.config, "vlog", "youtube");
  assert.deepEqual([b2.titre_youtube, b2.description_youtube, b2.description_repli, b2.sans_brief], [null, "La légende.", true, false]);
  assert.equal(par(construireCartes(m.config, LOCAL), "Mon vlog").stade, "script_ecrit");
  assert.equal(briefEcrit("## Texte à l'écran\nHAUT"), true);
  assert.equal(briefEcrit("## Titre YouTube\nx"), false);
  // Un reel ne gagne aucune clé YouTube.
  m.contenu("reel");
  m.ecrire("depot/contenus/reel/script.md", "# x\n\n## Texte complet\nBonjour.\n\n## Légende\n\nL.\n");
  assert.ok(!("titre_youtube" in briefDe(m.config, "reel", "reel")));
});

test("monteur : le premier message dit 1920 x 1080 pour une vidéo YouTube, et l'absence de brief ; le reel ne change pas", () => {
  const m = monde();
  mondes.push(m);
  m.contenu("vlog", { format: "youtube", titre: "Mon vlog" });
  m.ecrire("Contenu/vlog/face/IMG_1.mov", "v");
  m.contenu("reel");
  m.ecrire("depot/contenus/reel/script.md", "# x\n\n## Texte complet\nBonjour.\n");
  m.ecrire("Contenu/reel/face/IMG_2.mov", "v");
  const yt = messageAction({ type: "montage", slug: "vlog" }, m.config);
  assert.match(yt, /^Monte la vidéo du contenu vlog : « Mon vlog » \(mode studio\)\.\nCe contenu est une vidéo YouTube \(horizontale\) : monte-la en 1920 x 1080\. Suis « Vidéo YouTube » de tes consignes\.\n/);
  assert.match(yt, /Son script : aucun\. Pas de brief : vidéo tournée au fil de l'eau\./);
  const reel = messageAction({ type: "montage", slug: "reel" }, m.config);
  assert.doesNotMatch(reel, /YouTube|1920/);
  assert.match(reel, /^Monte la vidéo du contenu reel : « Titre reel » \(mode studio\)\.\n\nVidéo face caméra : /, "même début qu'avant");
  assert.match(reel, /Son script : \S+\/contenus\/reel\/script\.md/);
  // Titre et description seuls (vidéo sans brief, 11/12/2026) : toujours « aucun brief ».
  m.ecrire("depot/contenus/vlog/script.md", "# x\n\n- Format : youtube\n\n## Titre YouTube\n\nMon vlog\n\n## Description YouTube\n\nLa vie.\n");
  assert.match(messageAction({ type: "montage", slug: "vlog" }, m.config), /Son script : aucun\. Pas de brief/);
  // Avec un brief, la vidéo YouTube donne son script comme un reel.
  m.ecrire("depot/contenus/vlog/script.md", "# x\n\n## Texte complet\nBonjour.\n");
  assert.match(messageAction({ type: "montage", slug: "vlog" }, m.config), /Son script : \S+\/contenus\/vlog\/script\.md/);
  // Le brief demandé : les consignes YouTube de l'agent.
  assert.match(messageAction({ type: "script", slug: "vlog" }, m.config), /format youtube\.[\s\S]*C'est une vidéo YouTube, pas un reel/);
  assert.doesNotMatch(messageAction({ type: "script", slug: "reel" }, m.config), /YouTube/);
});

test("publication : une vidéo YouTube montée ne part ni sur Instagram ni sur TikTok, ni sur YouTube sans chaîne reliée", async () => {
  const m = monde();
  mondes.push(m);
  m.contenu("vlog", { format: "youtube", titre: "Mon vlog" });
  m.ecrire("Contenu/vlog/face/IMG_1.mov", "v");
  m.ecrire("Contenu/vlog/face/IMG_1-monte.mp4", "v");
  let appels = 0;
  const r = await recap([{ slug: "vlog", quand: "maintenant" }], { depot_hoc: m.depot, depot_mac: m.depot, media: m.media, publication: { simulation: true } },
    { executer: async () => { appels += 1; return { code: 0, sortie: "" }; } });
  const el = r.elements[0];
  assert.equal(el.type, "youtube");
  assert.equal(el.verdict, "BLOQUE");
  assert.equal(el.plateformes.instagram.possible, false);
  assert.equal(el.plateformes.tiktok.possible, false);
  assert.equal(el.plateformes.youtube.possible, false, "client sans chaîne YouTube reliée (11/12/2026)");
  assert.match(el.messages.join(" "), /chaîne YouTube n'est pas encore reliée/);
  assert.equal(appels, 0, "aucun appel à l'outil de publication");
});
