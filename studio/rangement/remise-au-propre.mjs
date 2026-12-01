#!/usr/bin/env node
// Remise au propre d'un studio qui passe à la Galerie d'abord (studio de Romain, 01/12/2026).
//
//   node remise-au-propre.mjs [--config C] [--appliquer] [--rapport <fichier.json>]
//
// Sans --appliquer : rien n'est écrit hors du rapport, tout est dit (liste à blanc). Avec :
//  1. sauvegarde (<home>/sauvegardes/remise-<date>/) : fiches et index de la Galerie, index de la bibliothèque, « À ranger »,
//     journal, file du studio ;
//  2. chaque reel sans montage commencé : ses vidéos, photos et plans rangés passent dans la Galerie (déplacés), ses liens
//     vers la Galerie ou la bibliothèque sont retirés (le fichier reste) ; le contenu redevient à remplir par son choix ;
//  3. « À ranger » et les clips de la bibliothèque entrent dans la Galerie ;
//  4. ses anciennes vidéos dont la description dit qu'il parle à la caméra deviennent « Face caméra » (sans Claude ni
//     transcription) ; les exercices se lisent dans la description (aucune écriture).
// Jamais touchés : un reel dont le montage est commencé (dossier *-montage, vidéo *-monte.mp4, montage en cours), programmé,
// envoyé ou publié ; les carrousels ; un fichier qu'un de ces contenus utilise ; un mémo vocal ; ce qui n'est ni vidéo ni
// photo. Jamais de suppression de fichier : un doublon octet pour octet de la Galerie va dans la sauvegarde (doublons/).
// Un fichier qui
// échoue est dit et laissé, la suite continue ; relancer reprend ce qui reste.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { lireConfig, lireJson, ecrireJson, isoZurich, prendreVerrou, typeFichier, estLien } from './lib/commun.mjs';
import { Galerie, dossierGalerie, lienVersId, infosEntree, jourDe, galerieDAbord, typeVu } from './lib/galerie.mjs';
import { typeParDescription } from './lib/type-description.mjs';
import { Media } from './lib/media.mjs';
import { plateformesDe } from '../publication/plateformes.mjs';

const SOUS = { face: 'face', ecran: 'ecran', 'b-roll': 'b-roll', photos: 'photo' };
const entrees = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')); } catch { return []; } };
const estFichier = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
const MONTE = /-monte(-\d+)?\.mp4$|-coupe/i;

// Pourquoi ce contenu ne se touche pas, ou null.
export function pourquoiGarder(config, slug, { registre, actions }) {
  const etat = lireJson(path.join(config.depot, 'contenus', slug, 'etat.json'), null);
  if (!etat) return 'contenu inconnu du head of content';
  if (etat.format === 'carrousel') return 'carrousel';
  const pub = Object.values(plateformesDe(registre[slug])).find((x) => x.statut && !['annulé', 'failed'].includes(x.statut));
  if (pub) return `publication : ${pub.statut}`;
  if (actions.some((a) => a.slug === slug && a.type === 'montage' && ['en_cours', 'en_file'].includes(a.statut))) return 'montage en cours';
  for (const s of Object.keys(SOUS)) {
    for (const e of entrees(path.join(config.media, slug, s))) {
      if (e.isDirectory() && e.name.endsWith('-montage')) return 'montage commencé';
      if (!e.isDirectory() && MONTE.test(e.name)) return 'vidéo montée';
    }
  }
  return null;
}

export function remise(config, { appliquer = false, maintenant = new Date(), dire = () => {} } = {}) {
  const g = new Galerie(dossierGalerie(config));
  const media = new Media(config.media);
  media.galerie = g;
  const registre = lireJson(path.join(config.depot, 'publications', 'registre.json'), {})?.publications || {};
  const file = config.home ? lireJson(path.join(config.home, 'file.json'), null) : null;
  const actions = Array.isArray(file?.actions) ? file.actions : [];
  const r = { version: 1, le: isoZurich(maintenant), applique: appliquer, contenus: [], a_ranger: [], bibliotheque: [], laisses: [], types: { face: 0, exercice: 0, 'b-roll': 0, photo: 0 }, erreurs: [], totaux: {} };
  const liberer = appliquer ? prendreVerrou(config.media) : () => {};
  if (!liberer) throw Object.assign(new Error('un rangement est en cours'), { code: 'OCCUPE' });
  const gardes = new Set();
  try {
    if (appliquer) {
      const s = path.join(config.home, 'sauvegardes', `remise-${r.le.replace(/[^0-9]/g, '').slice(0, 14)}`);
      fs.mkdirSync(s, { recursive: true });
      for (const [de, vers] of [[path.join(g.racine, 'fiches'), 'fiches'], [g.indexP, 'index.json'], [media.indexP, 'bibliotheque.json'], [media.arangerP, 'a-ranger.json'],
        [media.journalP, 'journal.json'], [path.join(config.home, 'file.json'), 'file.json'], [path.join(config.home, 'tournages'), 'tournages']]) {
        if (fs.existsSync(de)) fs.cpSync(de, path.join(s, vers), { recursive: true });
      }
      r.sauvegarde = s;
      media.ouvrir('remise-au-propre', null);
    }
    // Un fichier à lui entre dans la Galerie : déplacé, regardé en fond comme une arrivée (vignette nette, type, titre).
    const entrer = (chemin, type, origine, raison) => {
      const nom = path.basename(chemin);
      if (!appliquer) return { nom, type };
      const infos = infosEntree(chemin, nom);
      if (!infos) throw new Error('illisible');
      const f = g.entrer(chemin, { ...infos, type: infos.type === 'photo' ? 'photo' : type, type_raison: raison, nom_origine: nom, origine: { genre: 'ajout', jour: jourDe(infos.date instanceof Date ? infos.date : new Date(infos.date || Date.now())), ...origine } }, { media });
      // Déjà dans la Galerie, octet pour octet (il a importé ses rushs) : le double quitte le contenu, il va dans la sauvegarde.
      if (f.doublon) {
        const vers = path.join(r.sauvegarde, 'doublons', path.relative(config.media, chemin));
        fs.mkdirSync(path.dirname(vers), { recursive: true });
        media.deplacer(chemin, vers, 'remise_doublon');
        return { nom, type: f.type, id: f.id, doublon: true };
      }
      return { nom, type: f.type, id: f.id };
    };
    const essayer = (liste, quoi, fn) => {
      try { const x = fn(); if (x) liste.push(x); return x; } catch (e) { r.erreurs.push({ quoi, pourquoi: String(e.message || e) }); return null; }
    };

    for (const e of entrees(config.media)) {
      if (!e.isDirectory() || e.name.startsWith('_')) continue;
      const slug = e.name;
      const garder = pourquoiGarder(config, slug, { registre, actions });
      const titre = lireJson(path.join(config.depot, 'contenus', slug, 'etat.json'), {})?.titre || slug;
      const c = { slug, titre, ...(garder ? { garde: garder } : { vers_galerie: [], liens_retires: [] }) };
      if (garder) {
        // Ce qu'un contenu gardé utilise dans la bibliothèque ne bouge pas.
        for (const s of Object.keys(SOUS)) for (const x of entrees(path.join(config.media, slug, s))) {
          const p = path.join(config.media, slug, s, x.name);
          if (estLien(p)) { try { gardes.add(fs.realpathSync(p)); } catch { /* lien cassé */ } }
        }
        c.fichiers = Object.keys(SOUS).reduce((n, s) => n + entrees(path.join(config.media, slug, s)).filter((x) => !x.isDirectory()).length, 0);
        if (c.fichiers || garder !== 'contenu inconnu du head of content') r.contenus.push(c);
        continue;
      }
      for (const [s, type] of Object.entries(SOUS)) {
        for (const x of entrees(path.join(config.media, slug, s))) {
          const p = path.join(config.media, slug, s, x.name);
          if (x.isDirectory()) continue;               // vignettes d'un outil : sans effet sur l'état
          const l = lienVersId(x.name);
          if (estLien(p)) { essayer(c.liens_retires, p, () => { if (appliquer) media.delier(p, 'remise_au_propre'); return x.name; }); continue; }
          if (l && g.fiche(l.id)) { essayer(c.liens_retires, p, () => { if (appliquer) g.delier(config.media, slug, l.id, { slide: l.slide, media }); return g.fiche(l.id)?.description?.titre || x.name; }); continue; }
          const genre = typeFichier(x.name);
          if (genre !== 'video' && genre !== 'photo') { r.laisses.push({ quoi: `${slug}/${s}/${x.name}`, pourquoi: 'ni vidéo ni photo' }); continue; }
          essayer(c.vers_galerie, p, () => entrer(p, type === 'face' ? 'face' : 'b-roll', {}, 'range_avant'));
        }
      }
      // Une fiche qui se dit encore utilisée par ce contenu sans lien (contenu vidé à la main).
      if (appliquer) for (const f of g.index().fichiers) if ((f.utilisations || []).some((u) => u.slug === slug)) g.delier(config.media, slug, f.id, { media });
      if (c.vers_galerie.length || c.liens_retires.length) r.contenus.push(c);
    }

    // « À ranger »
    const ar = path.join(config.media, '_a-ranger');
    for (const x of entrees(ar)) {
      if (x.isDirectory() || x.name === 'a-ranger.json') continue;
      const p = path.join(ar, x.name), genre = typeFichier(x.name);
      if (genre !== 'video' && genre !== 'photo') { r.laisses.push({ quoi: `À ranger/${x.name}`, pourquoi: 'ni vidéo ni photo (mémo vocal)' }); continue; }
      const n = essayer(r.a_ranger, p, () => entrer(p, 'b-roll', {}, 'a_ranger'));
      if (appliquer && n) media.retirerDeARanger(x.name);
    }

    // Les clips de l'ancienne bibliothèque
    const bi = path.join(config.media, '_bibliotheque', 'b-roll');
    const clips = media.index().clips || {};
    for (const x of entrees(bi)) {
      const p = path.join(bi, x.name);
      if (!estFichier(p) || typeFichier(x.name) !== 'video') continue;
      if (gardes.has(fs.realpathSync(p))) { r.laisses.push({ quoi: `Bibliothèque/${x.name}`, pourquoi: 'sert à un contenu déjà au montage ou sorti' }); continue; }
      const id = x.name.replace(/\.[^.]+$/, '');
      const n = essayer(r.bibliotheque, p, () => entrer(p, 'b-roll', {}, 'bibliotheque'));
      if (appliquer && n && clips[id]) media.retirerClip(id);
    }

    // Les types, lus dans les descriptions déjà écrites
    const prets = g.index().fichiers;
    const faces = prets.filter((f) => f.type === 'b-roll' && f.type_par !== 'toi' && !(f.utilisations || []).length && typeParDescription(f.description) === 'face');
    if (appliquer && faces.length) g.sousVerrou(() => {
      for (const f0 of faces) {
        const f = g.fiche(f0.id);
        if (!f || f.type !== 'b-roll') continue;
        f.type = 'face'; f.type_raison = 'description'; f.type_par = 'studio'; f.type_le = isoZurich(); f.titre_auto = f.titre_auto || f.description?.titre || null;
        g.ecrireFiche(f);
      }
      media.noter({ op: 'galerie_types', ids: faces.map((f) => f.id), vers: 'face' });
    });
    const face = new Set(faces.map((f) => f.id));
    for (const f of prets) { const t = face.has(f.id) ? 'face' : typeVu(f, config); r.types[t] = (r.types[t] || 0) + 1; }
    r.totaux = { galerie: prets.length, contenus_vides: r.contenus.filter((c) => !c.garde).length, contenus_gardes: r.contenus.filter((c) => c.garde).length,
      vers_galerie: r.contenus.reduce((n, c) => n + (c.vers_galerie?.length || 0), 0) + r.a_ranger.length + r.bibliotheque.length,
      liens_retires: r.contenus.reduce((n, c) => n + (c.liens_retires?.length || 0), 0), laisses: r.laisses.length, erreurs: r.erreurs.length };
  } finally {
    if (appliquer) { try { media.fermer(); } catch { /* journal */ } liberer(); }
  }
  for (const c of r.contenus) dire(c.garde ? `GARDE « ${c.titre} » (${c.garde}, ${c.fichiers} fichiers)` : `VIDE « ${c.titre} » : ${c.vers_galerie.length} vers la Galerie, ${c.liens_retires.length} liens retirés`);
  for (const x of r.a_ranger) dire(`A_RANGER ${x.nom} -> Galerie`);
  for (const x of r.bibliotheque) dire(`BIBLIOTHEQUE ${x.nom} -> Galerie`);
  for (const x of r.laisses) dire(`LAISSE ${x.quoi} : ${x.pourquoi}`);
  for (const x of r.erreurs) dire(`ERREUR ${x.quoi} : ${x.pourquoi}`);
  dire(`TYPES face=${r.types.face} exercice=${r.types.exercice} b-roll=${r.types['b-roll']} photo=${r.types.photo}`);
  dire(`${appliquer ? 'FAIT' : 'ESSAI'} ${JSON.stringify(r.totaux)}`);
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const config = lireConfig(val('--config') || undefined);
  const appliquer = a.includes('--appliquer');
  if (appliquer && !galerieDAbord(config)) { console.log("BLOQUE la Galerie d'abord n'est pas réglée pour ce studio"); process.exitCode = 2; }
  else try {
    const r = remise(config, { appliquer, dire: (l) => console.log(l) });
    if (val('--rapport')) ecrireJson(val('--rapport'), r);
    process.exitCode = r.erreurs.length ? 1 : 0;
  } catch (e) { console.log(`BLOQUE ${e.message}`); process.exitCode = 2; }
}
