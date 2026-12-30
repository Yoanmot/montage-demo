// L'entrée dans la Galerie d'un fichier arrivé de l'iPhone dans le bucket (Galerie en ligne, contrat 18.2 ter), sans le
// télécharger (sauf une photo, petite) : appelée par `galerie.mjs entrer --distant <clé>`, elle-même lancée par
// serveur/arrivees-cloud.mjs. La fiche dit où est l'original en ligne ; l'analyse (analyser.mjs) prend la vignette sur
// une URL signée, puis télécharge l'original en fond.
//
// Refus : un objet qui n'est ni une vidéo ni une photo, vide, ou plus gros que ce que le Worker accepte, part dans
// `corbeille/` en ligne (ligne au journal du nuage) ; un doublon (même taille, mêmes 4 premiers et 4 derniers Mo) aussi,
// la fiche existante sert. Le tournage se lit sur la date de prise (lue à distance par ffprobe), fenêtre de tournage
// inchangée ; hors fenêtre, il entre sans tournage (rattaché à son jour), comme le dossier d'arrivée d'iCloud.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isoZurich, sonder, typeFichier, clipId, lireDate } from './commun.mjs';
import { ID_GALERIE, fenetresTournage, planDeLArrivee, jourDe, empreinteFichier } from './galerie.mjs';
import { typeParLeNom } from './analyse.mjs';
import { nomSur, dossierNuage, journalNuage, versCorbeilleEnLigne } from './nuage.mjs';

export const TAILLE_MAX_ARRIVEE = 4_900_000_000;   // la limite du Worker d'envoi (un PUT de 4,9 Go au plus)
const BOUT = 4 * 1024 * 1024;

// La date de prise d'une photo (EXIF, lue par sips), en ms ; null si absente.
function datePhoto(chemin) {
  const r = spawnSync('/usr/bin/sips', ['-g', 'creation', chemin], { encoding: 'utf8' });
  const x = /creation:\s*(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(r.stdout || '');
  if (!x) return null;
  const d = new Date(`${x[1]}-${x[2]}-${x[3]}T${x[4]}`);
  return Number.isFinite(d.getTime()) ? d.getTime() : null;
}

// Le début et la fin d'un fichier (local ou en ligne), pour reconnaître un doublon sans tout lire.
async function bouts(r2, { chemin = null, cle = null, taille }) {
  const n = Math.min(BOUT, taille);
  if (chemin) {
    const fd = fs.openSync(chemin, 'r');
    try {
      const a = Buffer.alloc(n), b = Buffer.alloc(n);
      fs.readSync(fd, a, 0, n, 0);
      fs.readSync(fd, b, 0, n, taille - n);
      return Buffer.concat([a, b]);
    } finally { fs.closeSync(fd); }
  }
  return Buffer.concat([await r2.lirePlage(cle, 0, n - 1), await r2.lirePlage(cle, taille - n, taille - 1)]);
}

// Une fiche de la Galerie qui a le même contenu que l'objet `cle` (même taille, mêmes bouts), ou null.
export async function doublonEnLigne(r2, g, cle, taille) {
  const memes = g.fiches().filter((f) => Number(f.taille) === taille && f.taille > 0);
  if (!memes.length) return null;
  const nouveau = await bouts(r2, { cle, taille });
  for (const f of memes) {
    const local = fs.existsSync(g.chemin(f));
    if (!local && !f.distant?.cle) continue;
    if (f.distant?.cle === cle) continue;
    try {
      const b = await bouts(r2, local ? { chemin: g.chemin(f), taille } : { cle: f.distant.cle, taille });
      if (b.equals(nouveau)) return f;
    } catch { /* illisible : pas un doublon sûr */ }
  }
  return null;
}

// Rend { ligne, code, id?, type? } : ligne = ENTRE <id> <type> <nom> | DOUBLON <id> <nom> | CORBEILLE <raison> <nom> |
// LAISSE <code> <nom>. Les erreurs réseau remontent (ErreurR2 RESEAU) : l'arrivée sera reprise au passage suivant.
export async function entrerDepuisLeNuage({ config, galerie: g, r2, cle, billet = null, id = null, nom = null, arriveLe = null, plan, maintenant = Date.now() }) {
  const nomV = nomSur(nom || path.basename(cle));
  const h = await r2.regarder(cle);
  if (!h) return { code: 'ABSENT', ligne: `LAISSE ABSENT ${nomV}` };
  const genre = typeFichier(nomV);
  const ancien = !cle.startsWith('originaux/');
  const idObjet = ID_GALERIE.test(String(id || '')) ? id : path.basename(cle).replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'inconnu';
  const effacerBillet = async () => { if (billet) await r2.effacer(billet); };
  const refuser = async (raison) => {
    const vers = await versCorbeilleEnLigne(r2, cle, idObjet, nomV);
    await effacerBillet();
    journalNuage(g, 'arrivee_refusee', { cle, raison, vers, taille: h.taille });
    return { code: raison, ligne: `CORBEILLE ${raison} ${nomV}` };
  };
  if ((genre !== 'video' && genre !== 'photo') || nomV.startsWith('.')) return refuser('TYPE');
  if (!h.taille) return refuser('VIDE');
  if (h.taille > TAILLE_MAX_ARRIVEE) return refuser('TROP_GROS');
  const deja = await doublonEnLigne(r2, g, cle, h.taille);
  if (deja) {
    const vers = await versCorbeilleEnLigne(r2, cle, idObjet, nomV);
    await effacerBillet();
    journalNuage(g, 'arrivee_doublon', { cle, id: deja.id, vers });
    return { code: 'DOUBLON', id: deja.id, ligne: `DOUBLON ${deja.id} ${nomV}` };
  }
  let infos, prise = null, source = null, empreinte = null;
  if (genre === 'video') {
    const url = await r2.urlLecture(cle, { expire: 900 });
    const m = sonder(url);
    if (!m) { journalNuage(g, 'arrivee_illisible', { cle }); return { code: 'ILLISIBLE', ligne: `LAISSE ILLISIBLE ${nomV}` }; }
    prise = m.source_date ? m.date.getTime() : null;
    infos = { date: m.date || lireDate(h.date) || new Date(maintenant), duree_s: m.duree_s, orientation: m.orientation };
  } else {
    // Une photo (quelques Mo) se télécharge tout de suite : sa date de prise est dans son EXIF.
    source = path.join(dossierNuage(g), 'arrivees', `${idObjet}${path.extname(nomV).toLowerCase()}`);
    await r2.telecharger(cle, source, { taille: h.taille });
    empreinte = empreinteFichier(source);
    const memePhoto = g.fiches().find((f) => f.empreinte === empreinte);
    if (memePhoto) {
      fs.rmSync(source, { force: true });
      const vers = await versCorbeilleEnLigne(r2, cle, idObjet, nomV);
      await effacerBillet();
      journalNuage(g, 'arrivee_doublon', { cle, id: memePhoto.id, vers });
      return { code: 'DOUBLON', id: memePhoto.id, ligne: `DOUBLON ${memePhoto.id} ${nomV}` };
    }
    prise = datePhoto(source);
    infos = { date: prise ? new Date(prise) : (lireDate(h.date) || new Date(maintenant)), duree_s: null, orientation: null };
  }
  const quand = Date.parse(arriveLe || '') || Date.parse(h.date || '') || maintenant;
  const tournage = plan !== undefined ? plan : planDeLArrivee(fenetresTournage(config), quand, prise);
  const t = typeParLeNom(nomV, genre);
  // L'id du billet s'il est libre ; un objet de l'ancien format (lot 0, sans billet) est d'abord copié sous originaux/.
  const idVoulu = ID_GALERIE.test(String(id || '')) && !g.fiche(id) ? id : clipId(infos.date);
  const cleFinale = ancien ? `originaux/${idVoulu}/${nomV}` : cle;
  if (ancien) await r2.copier(cle, cleFinale);
  const fiche = g.entrerDistant({
    id: idVoulu, type: t.type, type_raison: t.raison, nom_origine: nomV, date: infos.date, duree_s: infos.duree_s,
    orientation: infos.orientation, arrive_le: quand, empreinte,
    origine: { genre: 'iphone', tournage: tournage || null, jour: jourDe(infos.date) },
    distant: { cle: cleFinale, taille: h.taille, etag: h.etag || null, envoye_le: isoZurich(new Date(Date.parse(h.date || '') || maintenant)),
      verifie: empreinte, verifie_le: empreinte ? isoZurich() : null },
  }, { source });
  if (ancien) await r2.effacer(cle);
  await effacerBillet();
  journalNuage(g, 'arrivee', { id: fiche.id, cle: cleFinale, taille: h.taille, tournage: tournage || null });
  return { code: 'ENTRE', id: fiche.id, type: fiche.type, ligne: `ENTRE ${fiche.id} ${fiche.type} ${nomV}` };
}
