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
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lireConfig, isoZurich, sha256, sonder } from './lib/commun.mjs';
import { Galerie, dossierGalerie } from './lib/galerie.mjs';
import { imagePhoto, transcrire } from './lib/sens.mjs';
import { imagesDuMilieu, visages, typeParLeNom, typeDeVideo, premierePhrase, compterMots, formatEcranDeTelephone } from './lib/analyse.mjs';

const say = (l) => process.stdout.write(l + '\n');
const argv = process.argv.slice(2);
const id = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--config');
const iConfig = argv.indexOf('--config');
const config = lireConfig(iConfig >= 0 ? argv[iConfig + 1] : undefined);
const g = new Galerie(dossierGalerie(config));
const ECOUTE_S = 20;

async function analyser() {
  const f0 = g.fiche(id);
  if (!f0) { say(`ABSENT ${id}`); return 0; }
  const chemin = g.chemin(f0);
  if (!fs.existsSync(chemin)) { say(`ABSENT ${id}`); return 0; }
  g.completer(id, (f) => { f.analyse = { etat: 'en_cours', le: isoZurich() }; });
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), 'galerie-analyse-'));
  try {
    fs.mkdirSync(g.vignettesD, { recursive: true });
    const vignette = path.join(g.vignettesD, `${id}.jpg`);
    if (f0.type === 'photo') {
      const [img] = imagePhoto(chemin, path.join(travail, 'photo.jpg'));
      if (img) { fs.copyFileSync(img, `${vignette}.tmp`); fs.renameSync(`${vignette}.tmp`, vignette); }
      g.completer(id, (f) => { f.vignettes = img ? [path.relative(g.racine, vignette)] : []; f.analyse = { etat: 'faite', le: isoZurich() }; });
      say(`ANALYSE ${id} photo photo`);
    } else {
      const images = await imagesDuMilieu(chemin, f0.duree_s, travail);
      if (images[0]) { fs.copyFileSync(images[0].jpg, `${vignette}.tmp`); fs.renameSync(`${vignette}.tmp`, vignette); }
      let parNom = typeParLeNom(f0.nom_origine, 'video');
      // Un écran de téléphone renommé se reconnaît à son image (pas d'appareil photo, forme de l'écran) : pas de regard,
      // les visages qu'on y voit sont ceux des autres (06/12/2026).
      const infos = parNom.sur ? null : sonder(chemin);
      if (!parNom.sur && formatEcranDeTelephone(infos)) parNom = { type: 'b-roll', raison: 'ecran_telephone', sur: true };
      const vis = parNom.sur ? null : await visages(chemin, images.map((x) => x.jpg));
      g.completer(id, (f) => {
        f.vignettes = images[0] ? [path.relative(g.racine, vignette)] : [];
        f.vignette_t = images[0]?.t ?? null;
        if (vis) f.visage = vis.erreur ? { erreur: vis.erreur } : { vu: vis.vu, part: vis.part, images: vis.images, mesurees: vis.mesurees };
        f.analyse = { etat: 'image', le: isoZurich() };
      });
      say(`IMAGE ${id}`);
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
    // L'empreinte (doublons) : tout le fichier est lu, en dernier.
    const e = `sha256:${await sha256(chemin)}`;
    g.completer(id, (f) => { f.empreinte = e; });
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
