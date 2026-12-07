// Reel sans face caméra et Galerie (2026-12-05, vu chez Yoan sur « pov-ta-video-s-est-montee-pendant ») : la vidéo d'un
// reel « texte à l'écran » choisie dans la Galerie (fiche b-roll, ni visage ni parole) était posée en plan en plus
// (b-roll/) ; le monteur a monté à côté d'elle et l'aperçu, cherché seulement dans face/, restait invisible.
// 1. Cause : la première vidéo posée dans un reel sans face caméra qui n'a pas encore de vidéo principale va dans face/
//    (utilisation « face », la fiche reste un b-roll) ; la suivante reste un plan en plus. plans-voix : une voix seulement.
// 2. Filet : un dossier de montage à côté d'un plan dans b-roll/ est lu quand face/ n'en a pas (aperçu, notes, vidéo
//    fabriquée, retouche, adresses des médias).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { monde } from "./aide.mjs";
import { Galerie, sousDossierPour } from "../../rangement/lib/galerie.mjs";

const { demarrer } = await import("../studio.mjs");
const { messageAction } = await import("../file.mjs");
const { videoMontee } = await import("../../publication/publication.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json, entetes = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}), ...entetes,
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j, texte: t }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function studio(m, client) {
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  const s = await demarrer({ env: { ...m.env, ...(client ? { STUDIO_CLIENT: client } : {}) }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  const port = s.config.port;
  return { s, api: (methode, chemin, o) => requete(port, `studio=${s.jeton}`, methode, chemin, o) };
}

// Un contenu d'un genre donné, brief validé.
function contenu(m, slug, genre) {
  const texte = genre === "face-camera"
    ? `# ${slug}\n\n## Texte complet\nSalut à toi.\n\n## Légende\nLégende\n`
    : `# ${slug}\n\n## Texte à l'écran\nPOV : ta vidéo s'est montée pendant que tu dormais\n\n## Légende\nLégende\n`;
  m.ecrire(`depot/contenus/${slug}/script.md`, texte);
  const f = m.contenu(slug, { titre: slug, valide: m.valider(slug, texte) });
  const etat = JSON.parse(fs.readFileSync(f, "utf8"));
  fs.writeFileSync(f, JSON.stringify({ ...etat, genre }, null, 2));
}

// Une fiche de Galerie faite à la main (pas d'analyse ni de vidéo réelle) : b-roll, avec sa raison.
let n = 0;
function fiche(g, raison = "ni_visage_ni_parole", type = "b-roll") {
  const id = `20261205-1${String(n).padStart(5, "0")}-ab${String(n++).padStart(2, "0")}`;
  fs.mkdirSync(g.fichiersD, { recursive: true });
  fs.writeFileSync(path.join(g.fichiersD, `${id}.mov`), `video ${id}`);
  g.ecrireFiche({ id, type, type_raison: raison, type_par: "studio", fichier: `fichiers/${id}.mov`, nom_origine: `IMG_${n}.MOV`,
    ajoute_le: new Date().toISOString(), utilisations: [] });
  g.reindexer();
  return id;
}

const existe = (p) => fs.existsSync(p);

test("sousDossierPour : la vidéo principale d'un reel sans face caméra, jamais celle d'un face caméra ni une deuxième", () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const g = new Galerie(path.join(m.racine, "Galerie"));
  contenu(m, "texte", "plans-texte");
  contenu(m, "voix", "plans-voix");
  contenu(m, "face", "face-camera");
  const config = { depot: m.depot, media: m.media };
  const muet = g.fiche(fiche(g)), voix = g.fiche(fiche(g, "parole_sans_visage")), photo = { type: "photo" };
  assert.equal(sousDossierPour(config, "texte", muet), "face");
  assert.equal(sousDossierPour(config, "voix", voix), "face");
  assert.equal(sousDossierPour(config, "voix", muet), "b-roll", "un plan muet n'est pas la voix d'un reel plans-voix");
  assert.equal(sousDossierPour(config, "face", muet), "b-roll", "face caméra : rien ne change");
  assert.equal(sousDossierPour(config, "texte", photo), "photos");
  // Une vidéo fabriquée par le montage ou un dossier de montage ne comptent pas comme vidéo principale ; une vidéo, oui.
  m.ecrire("Contenu/texte/face/IMG_1-monte.mp4", "x");
  m.ecrire("Contenu/texte/face/IMG_1-montage/plan.json", "{}");
  assert.equal(sousDossierPour(config, "texte", muet), "face");
  m.ecrire("Contenu/texte/face/IMG_1.mov", "x");
  assert.equal(sousDossierPour(config, "texte", muet), "b-roll");
});

test("Yoan, reel texte à l'écran : « Choisir dans la Galerie » pose la première vidéo en vidéo du reel, la suivante en plan en plus", async () => {
  const m = monde();
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const T = "pov-ta-video", F = "face-camera", V = "avec-ta-voix";
  contenu(m, T, "plans-texte");
  contenu(m, F, "face-camera");
  contenu(m, V, "plans-voix");
  const principal = fiche(g), autre = fiche(g), troisieme = fiche(g), muet = fiche(g), voix = fiche(g, "parole_sans_visage");
  const { s, api } = await studio(m, "yoan");
  const lien = (slug, sous, id) => path.join(m.media, slug, sous, `${id}.mov`);

  let r = await api("POST", `/api/cartes/${T}/galerie/choisir`, { json: { ids: [principal, autre] } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(existe(lien(T, "face", principal)) && !existe(lien(T, "b-roll", principal)), "la première : vidéo du reel (face/)");
  assert.ok(existe(lien(T, "b-roll", autre)) && !existe(lien(T, "face", autre)), "la deuxième : plan en plus");
  // La fiche reste un b-roll (rien ne la fait passer pour une face caméra ailleurs) ; seule son utilisation ici est « face ».
  assert.equal(g.fiche(principal).type, "b-roll");
  assert.deepEqual(g.fiche(principal).utilisations.map((u) => [u.slug, u.type]), [[T, "face"]]);
  assert.deepEqual(g.fiche(autre).utilisations.map((u) => [u.slug, u.type]), [[T, "b-roll"]]);
  // La carte : « Ta vidéo du reel », rushs reçus, et le monteur reçoit cette vidéo comme vidéo principale.
  const d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.equal(d.stade, "rushs_recus");
  assert.deepEqual(d.montage.rushs.map((x) => [x.type, x.titre]), [["face", "Ta vidéo du reel"], ["b-roll", "Ton plan filmé en plus"]]);
  const msg = messageAction({ type: "montage", slug: T }, s.config);
  assert.ok(msg.includes(lien(T, "face", principal)) && msg.includes(`- ${lien(T, "b-roll", autre)}`), msg);

  // Une vidéo de plus, la principale posée : plan en plus. Choisie à nouveau : son lien reste où il est (pas de doublon).
  r = await api("POST", `/api/cartes/${T}/galerie/choisir`, { json: { ids: [troisieme, principal] } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(existe(lien(T, "b-roll", troisieme)) && !existe(lien(T, "b-roll", principal)));

  // « Pas la bonne » sur la vidéo du reel venue de la Galerie : seul le lien de face/ part, l'utilisation aussi.
  r = await api("POST", `/api/cartes/${T}/rushs/retirer`, { json: { id: `face/${principal}.mov` } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(!existe(lien(T, "face", principal)) && existe(g.chemin(g.fiche(principal))));
  assert.deepEqual(g.fiche(principal).utilisations, []);
  // Choisie à nouveau, face/ vide : elle redevient la vidéo du reel.
  r = await api("POST", `/api/cartes/${T}/galerie/choisir`, { json: { ids: [principal] } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(existe(lien(T, "face", principal)));
  // « C'est un plan en plus » sur la vidéo du reel : son lien passe dans b-roll/, la fiche reste un b-roll.
  r = await api("POST", `/api/cartes/${T}/rushs/type`, { json: { id: `face/${principal}.mov`, type: "b-roll" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(!existe(lien(T, "face", principal)) && existe(lien(T, "b-roll", principal)));
  assert.deepEqual([g.fiche(principal).type, g.fiche(principal).utilisations[0].type], ["b-roll", "b-roll"]);

  // Face caméra : un b-roll choisi reste un plan en plus, comme avant.
  r = await api("POST", `/api/cartes/${F}/galerie/choisir`, { json: { ids: [muet] } });
  assert.equal(r.statut, 200);
  assert.ok(existe(lien(F, "b-roll", muet)) && !existe(path.join(m.media, F, "face")));
  // Reel avec sa voix : un plan muet reste un plan en plus, la voix (parole sans visage) devient « Ta voix ».
  r = await api("POST", `/api/cartes/${V}/galerie/choisir`, { json: { ids: [autre, voix] } });
  assert.equal(r.statut, 200);
  assert.ok(existe(lien(V, "b-roll", autre)) && existe(lien(V, "face", voix)));
  assert.equal((await api("GET", `/api/cartes/${V}`)).json.montage.rushs.find((x) => x.type === "face").titre, "Ta voix");
});

test("filet : un montage parti d'un plan dans b-roll/ montre son aperçu, ses notes, sa vidéo fabriquée et sa retouche", async () => {
  const m = monde();
  const T = "pov-monte-dans-broll";
  contenu(m, T, "plans-texte");
  const MONTAGE = `Contenu/${T}/b-roll/IMG_1-montage`;
  m.ecrire(`Contenu/${T}/b-roll/IMG_1.mov`, "video");
  m.json(`${MONTAGE}/apercu/apercu.json`, { version: 1, fps: 30, images: 300, couches: ["coupes"],
    camera: { fichier: "apercu/camera-abc.mp4", largeur: 720, hauteur: 1280 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
  m.ecrire(`${MONTAGE}/apercu/camera-abc.mp4`, "0123456789abcdef");
  const { s, api } = await studio(m, null);

  let d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.deepEqual([d.stade, d.libelle], ["planche", "aperçu à valider"]);
  assert.match(d.medias.apercu.url, new RegExp(`^/api/media/${T}/b-roll/IMG_1-montage/apercu/apercu\\.json\\?v=\\d+$`));
  assert.equal(d.medias.apercu.base, `/api/media/${T}/b-roll/IMG_1-montage/`);
  assert.ok(d.fichiers.includes("montage"));
  // Les médias de l'aperçu sont servis à ces adresses.
  assert.equal((await api("GET", d.medias.apercu.url.replace(/\?.*$/, ""))).statut, 200);
  assert.equal((await api("GET", `${d.medias.apercu.base}apercu/camera-abc.mp4`)).texte, "0123456789abcdef");
  // Une note de correction s'écrit dans ce dossier de montage et part au monteur avec son chemin.
  let r = await api("POST", `/api/cartes/${T}/apercu/notes`, { json: { image: 30, texte: "Le texte arrive trop tôt" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  const notes = path.join(m.racine, MONTAGE, "notes-apercu.json");
  assert.equal(JSON.parse(fs.readFileSync(notes, "utf8")).notes[0].texte, "Le texte arrive trop tôt");
  d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.deepEqual(d.medias.apercu.notes.map((x) => x.texte), ["Le texte arrive trop tôt"]);

  // La vidéo fabriquée à côté : « monté », lue et publiable depuis b-roll/.
  const video = m.ecrire(`Contenu/${T}/b-roll/IMG_1-monte.mp4`, "mp4");
  const ap = path.join(m.racine, MONTAGE, "apercu", "apercu.json");
  fs.utimesSync(ap, new Date(Date.now() - 60e3), new Date(Date.now() - 60e3));
  d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.equal(d.stade, "monte");
  assert.equal(d.medias.video_montee, `/api/media/${T}/b-roll/IMG_1-monte.mp4`);
  assert.ok(d.fichiers.includes("video"));
  assert.deepEqual(d.montage.rushs.map((x) => x.id), ["b-roll/IMG_1.mov"], "la vidéo fabriquée n'est pas un plan en plus");
  assert.equal(fs.realpathSync(videoMontee(T, { depot_hoc: m.depot, depot_mac: m.depot, media: m.media }).chemin), fs.realpathSync(video));
  // Une retouche après la vidéo : l'aperçu redevient à valider, « Garder » marche sur ce dossier.
  fs.utimesSync(ap, new Date(Date.now() + 5e3), new Date(Date.now() + 5e3));
  d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.deepEqual([d.stade, d.medias.apercu.retouche], ["planche", true]);
  // (la note envoyée plus haut a ouvert le chat du monteur : « Garder » attend qu'il ait fini.)
  for (let i = 0; i < 100; i++) {
    r = await api("POST", `/api/cartes/${T}/apercu/garder`, { json: {} });
    if (r.json?.erreur !== "OCCUPE") break;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(existe(path.join(m.racine, MONTAGE, "apercu-ecarte.json")));
  d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.equal(d.stade, "monte");

  // Une trace de montage dans face/ passe devant : rien ne change pour un montage parti de la vidéo principale.
  m.ecrire(`Contenu/${T}/face/IMG_2.mov`, "video");
  m.json(`Contenu/${T}/face/IMG_2-montage/apercu/apercu.json`, { version: 1, fps: 30, images: 10, couches: [], camera: null });
  d = (await api("GET", `/api/cartes/${T}`)).json;
  assert.equal(d.medias.apercu.base, `/api/media/${T}/face/IMG_2-montage/`);
});
