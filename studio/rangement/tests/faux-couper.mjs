// Fausse brique de transcription pour les tests (RANGEMENT_COUPER=<ce fichier>) : « node faux-couper.mjs transcrire
// <vidéo> » écrit <nom>-montage/words.json à côté, avec le texte que FAUX_COUPER_TEXTES (nom sans extension -> texte)
// donne pour ce fichier. Elle refuse un fichier sans image (la vraie brique part d'une vidéo). Aucun réseau.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { outil } from '../lib/commun.mjs';

const [commande, fichier] = process.argv.slice(2);
if (commande !== 'transcrire' || !fichier) process.exit(2);
const r = spawnSync(outil('ffprobe'), ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'json', fichier], { encoding: 'utf8' });
const types = (JSON.parse(r.stdout || '{}').streams || []).map((s) => s.codec_type);
if (!types.includes('video') || !types.includes('audio')) { console.log('ERREUR pas une vidéo avec du son'); process.exit(3); }
const nom = path.parse(fichier).name;
if (process.env.FAUX_COUPER_TRACE) fs.appendFileSync(process.env.FAUX_COUPER_TRACE, nom + '\n');
// FAUX_COUPER_DUREES : la durée de ce que la brique a reçu à écouter (« <nom>\t<secondes> »).
if (process.env.FAUX_COUPER_DUREES) {
  const d = spawnSync(outil('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', fichier], { encoding: 'utf8' });
  fs.appendFileSync(process.env.FAUX_COUPER_DUREES, `${nom}\t${Number(d.stdout.trim())}\n`);
}
// FAUX_COUPER_SONDAGE : l'intervalle entre deux questions au serveur que la vraie brique utiliserait.
if (process.env.FAUX_COUPER_SONDAGE) fs.appendFileSync(process.env.FAUX_COUPER_SONDAGE, `${process.env.COUPER_SONDAGE_MS || ''}\n`);
const texte = JSON.parse(process.env.FAUX_COUPER_TEXTES || '{}')[nom] || '';
const dossier = path.join(path.dirname(fichier), `${nom}-montage`);
fs.mkdirSync(dossier, { recursive: true });
// FAUX_COUPER_MOTS : une transcription horodatée toute faite (fixture words-rush-*.json), recopiée telle quelle.
if (process.env.FAUX_COUPER_MOTS) fs.copyFileSync(process.env.FAUX_COUPER_MOTS, path.join(dossier, 'words.json'));
else fs.writeFileSync(path.join(dossier, 'words.json'), JSON.stringify({ words: texte.split(/\s+/).filter(Boolean).map((text) => ({ text })) }));
