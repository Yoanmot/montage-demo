#!/usr/bin/env node
// L'analyse en fond d'un fichier arrivé dans la Galerie (Galerie d'abord, studio de Yoan, 30/11/2026), sans Claude.
//
//   node analyser.mjs <id> [--config <studio.config.json>]
//
// 1. la vignette : l'image la plus nette autour du milieu (une photo : réduite) ; écrite tout de suite dans la fiche ;
// 2. le visage (Apple Vision) sur ces images, et le début transcrit (20 s) quand il faut savoir s'il parle ;
// 3. le type (face caméra = son visage et sa voix ; enregistreur : caméra ou écran ; sinon b-roll) et le titre (sa
//    première phrase pour une face caméra), sauf un type déjà choisi par le client ; puis l'empreinte du fichier.
// Sortie : « IMAGE <id> », « ANALYSE <id> <type> <raison> », puis « OK id=<id> » ; une erreur est notée dans la fiche
// (analyse.etat = « erreur ») et le type reste celui de l'arrivée.
//
// Galerie en ligne (réglage « stockage », contrat 18.2 ter) : une arrivée de l'iPhone n'est pas encore sur le Mac. La
// vignette et le visage se prennent d'abord sur une URL signée (ffmpeg ne lit que quelques Mo), « IMAGE » ; puis
// l'original est téléchargé (reprise, taille vérifiée, « TELECHARGE »), son empreinte est sa relecture en ligne (un
// doublon part à la corbeille en ligne : « DOUBLON <id> <autre> ») et la suite se fait comme avant sur le fichier local.
// Toute vidéo reçoit enfin sa version légère (legeres/<id>.mp4).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lireConfig, isoZurich, sha256, sonder } from './lib/commun.mjs';
import { Galerie, dossierGalerie } from './lib/galerie.mjs';
import { imagePhoto, transcrire } from './lib/sens.mjs';
import { imagesDuMilieu, visages, typeParLeNom, typeDeVideo, premierePhrase, compterMots, formatEcranDeTelephone } from './lib/analyse.mjs';
import { R2, stockageDe } from './lib/r2.mjs';
import { assurerLegere, journalNuage, versCorbeilleEnLigne } from './lib/nuage.mjs';

const say = (l) => process.stdout.write(l + '\n');
const argv = process.argv.slice(2);
const id = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--config');
const iConfig = argv.indexOf('--config');
const config = lireConfig(iConfig >= 0 ? argv[iConfig + 1] : undefined);
const g = new Galerie(dossierGalerie(config));
const ECOUTE_S = 20;

const stockage = stockageDe(config);

// Galerie en ligne : la première moitié de l'analyse sur l'original en ligne, puis son téléchargement. Rend les images et
// le visage déjà vus (la suite ne les refait pas), ou null quand l'analyse s'arrête là (doublon).
async function distante(f0, travail) {
  const r2 = R2.depuis(config);
  if (!r2) throw Object.assign(new Error('pas de clé du stockage en ligne'), { code: 'HORS_LIGNE' });
  let vu = null;
  if (f0.type !== 'photo' && !(f0.vignettes || []).length) {
    const url = await r2.urlLecture(f0.distant.cle, { expire: 3600 });
    const images = await imagesDuMilieu(url, f0.duree_s, travail);
    const vignette = path.join(g.vignettesD, `${id}.jpg`);
    fs.mkdirSync(g.vignettesD, { recursive: true });
    if (images[0]) { fs.copyFileSync(images[0].jpg, `${vignette}.tmp`); fs.renameSync(`${vignette}.tmp`, vignette); }
    const parNom = typeParLeNom(f0.nom_origine, 'video');
    const vis = parNom.sur ? null : await visages(f0.nom_origine, images.map((x) => x.jpg));
    g.completer(id, (f) => {
      f.vignettes = images[0] ? [path.relative(g.racine, vignette)] : [];
      f.vignette_t = images[0]?.t ?? null;
      if (vis) f.visage = vis.erreur ? { erreur: vis.erreur } : { vu: vis.vu, part: vis.part, images: vis.images, mesurees: vis.mesurees };
      f.analyse = { etat: 'image', le: isoZurich() };
    });
    say(`IMAGE ${id}`);
    vu = { images, vis };
  }
  g.completer(id, (f) => { f.analyse = { etat: 'telechargement', le: isoZurich() }; });
  await g.rapatrier(r2, [id]);
  say(`TELECHARGE ${id}`);
  const f1 = g.fiche(id);
  const e = f1.empreinte || `sha256:${await sha256(g.chemin(f1))}`;
  // Le même fichier déjà dans la Galerie (envoyé deux fois) : la fiche qui existe sert, celle-ci part.
  const autre = g.fiches().find((x) => x.id !== id && x.empreinte === e);
  if (autre) {
    const vers = await versCorbeilleEnLigne(r2, f1.distant.cle, id, f1.nom_origine);
    g.sousVerrou(() => {
      fs.rmSync(g.chemin(f1), { force: true });
      for (const v of f1.vignettes || []) fs.rmSync(path.join(g.racine, v), { force: true });
      fs.rmSync(path.join(g.fichesD, `${id}.json`), { force: true });
    });
    journalNuage(g, 'arrivee_doublon', { id, autre: autre.id, vers });
    say(`DOUBLON ${id} ${autre.id}`);
    return null;
  }
  g.completer(id, (f) => { f.empreinte = e; f.taille = fs.statSync(g.chemin(f)).size; f.distant = { ...f.distant, verifie: e, verifie_le: isoZurich() }; });
  return vu || { images: null, vis: undefined };
}

async function analyser() {
  const f0 = g.fiche(id);
  if (!f0) { say(`ABSENT ${id}`); return 0; }
  const chemin = g.chemin(f0);
  const enLigneSeulement = !fs.existsSync(chemin);
  if (enLigneSeulement && !(stockage && f0.distant?.cle)) { say(`ABSENT ${id}`); return 0; }
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), 'galerie-analyse-'));
  let deja = null;
  try {
    if (enLigneSeulement) {
      deja = await distante(f0, travail);
      if (!deja) return 0;
    } else g.completer(id, (f) => { f.analyse = { etat: 'en_cours', le: isoZurich() }; });
    fs.mkdirSync(g.vignettesD, { recursive: true });
    const vignette = path.join(g.vignettesD, `${id}.jpg`);
    if (f0.type === 'photo') {
      const [img] = imagePhoto(chemin, path.join(travail, 'photo.jpg'));
      if (img) { fs.copyFileSync(img, `${vignette}.tmp`); fs.renameSync(`${vignette}.tmp`, vignette); }
      g.completer(id, (f) => { f.vignettes = img ? [path.relative(g.racine, vignette)] : []; f.analyse = { etat: 'faite', le: isoZurich() }; });
      say(`ANALYSE ${id} photo photo`);
    } else {
      const images = deja?.images || await imagesDuMilieu(chemin, f0.duree_s, travail);
      if (images[0] && !deja?.images) { fs.copyFileSync(images[0].jpg, `${vignette}.tmp`); fs.renameSync(`${vignette}.tmp`, vignette); }
      let parNom = typeParLeNom(f0.nom_origine, 'video');
      // Un écran de téléphone renommé se reconnaît à son image (pas d'appareil photo, forme de l'écran) : pas de regard,
      // les visages qu'on y voit sont ceux des autres (06/12/2026).
      const infos = parNom.sur ? null : sonder(chemin);
      if (!parNom.sur && formatEcranDeTelephone(infos)) parNom = { type: 'b-roll', raison: 'ecran_telephone', sur: true };
      const vis = deja?.images ? (deja.vis ?? null) : parNom.sur ? null : await visages(chemin, images.map((x) => x.jpg));
      if (!deja?.images) {
        g.completer(id, (f) => {
          f.vignettes = images[0] ? [path.relative(g.racine, vignette)] : [];
          f.vignette_t = images[0]?.t ?? null;
          if (vis) f.visage = vis.erreur ? { erreur: vis.erreur } : { vu: vis.vu, part: vis.part, images: vis.images, mesurees: vis.mesurees };
          f.analyse = { etat: 'image', le: isoZurich() };
        });
        say(`IMAGE ${id}`);
      }
      // Le début transcrit : pour le titre d'une face caméra, et pour savoir s'il parle quand on voit son visage (ou
      // quand Vision n'a pas pu regarder). Un plan sans visage ni un écran de l'enregistreur ne s'écoute pas.
      const muette = !config.ecouteAjout && f0.origine?.genre === 'ajout' && !f0.origine?.tournage && f0.type_par !== 'toi';
      // Un écran de téléphone s'écoute aussi : ce qu'on y entend sert à le retrouver avec les mots du client.
      const ecouter = parNom.type === 'face' || (parNom.raison === 'ecran_telephone' && !muette)
        || (!parNom.sur && !muette && (vis?.vu || vis?.erreur));
      let texte = '', mots = 0, ecoute = null;
      if (ecouter) {
        const r = await transcrire(chemin, config, { duree: f0.duree_s, ecouteS: ECOUTE_S });
        if (r.ok) { texte = r.texte; mots = compterMots(texte); ecoute = 'faite'; } else ecoute = 'impossible';
      }
      let t = parNom.sur ? parNom : typeDeVideo({ nom: f0.nom_origine, visage: vis, mots, infos });
      if (vis?.erreur && !parNom.sur) t = { type: mots >= 5 ? 'face' : 'b-roll', raison: 'sans_vision', sur: false };
      // Son visage, mais pas pu l'écouter (transcription indisponible) : face caméra plutôt qu'un plan, à vérifier.
      else if (ecoute === 'impossible' && vis?.vu && !parNom.sur) t = { type: 'face', raison: 'visage_sans_ecoute', sur: false };
      if (muette && vis?.vu && !parNom.sur) t = { type: 'b-roll', raison: 'pas_ecoute', sur: false };
      const fin = g.completer(id, (f) => {
        if (f.type_par !== 'toi') { f.type = t.type; f.type_raison = t.raison; }
        if (ecoute) f.parole = { mots, debut: texte.slice(0, 400), ecoute, ecoute_s: ECOUTE_S };
        f.titre_auto = (f.type === 'face' || f.type === 'ecran') && mots >= 3 ? premierePhrase(texte) : null;
        f.analyse = { etat: 'faite', le: isoZurich() };
      });
      say(`ANALYSE ${id} ${fin?.type || t.type} ${t.raison}`);
    }
    // L'empreinte (doublons) : tout le fichier est lu, en dernier (déjà faite pour un original téléchargé).
    if (!deja) {
      const e = `sha256:${await sha256(chemin)}`;
      g.completer(id, (f) => { f.empreinte = e; });
    }
    // Galerie en ligne : la version légère, pour regarder et décrire quand l'original n'est plus sur le Mac.
    if (stockage && f0.type !== 'photo' && f0.type !== 'son') {
      if (await assurerLegere(g, id)) say(`LEGERE ${id}`);
    }
    say(`OK id=${id}`);
    return 0;
  } catch (e) {
    process.stderr.write(`erreur : ${e.stack || e.message}\n`);
    try { g.completer(id, (f) => { f.analyse = { etat: 'erreur', le: isoZurich(), message: "Je n'ai pas pu regarder ce fichier." }; }); } catch { /* fiche partie */ }
    say(`ERREUR ${id}`);
    return 1;
  } finally {
    fs.rmSync(travail, { recursive: true, force: true });
  }
}

if (!id || !/^\d{8}-\d{6}-[a-z0-9]{4}$/.test(id)) { say('USAGE analyser.mjs <id> [--config C]'); process.exitCode = 2; }
else process.exitCode = await analyser();
