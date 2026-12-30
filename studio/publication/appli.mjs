// Posté depuis l'appli Instagram (29/12/2026, vocal de Romain : il poste lui-même depuis l'appli, son TikTok n'est pas
// branché). Contrat, section 12.7. Rien ne part sur Instagram ici, aucune écriture chez Zernio : le registre seul change,
// et toujours par zernio.py (copie des scripts du Mac, comme `publier`).
//
//   candidatsAppli(config, cartes)     les contenus prêts à poster (reel monté, carrousel mis en page) et l'heure où ils
//                                      l'ont été : ce que `rapprocher` peut rattacher à un post de l'appli
//   rapprocher(config, cartes)         `zernio.py rapprocher --candidats F --format json --pousser` (lecture chez Zernio) ;
//                                      le résultat est gardé dans STUDIO_HOME/stats/rapprochement.json (les « C'est
//                                      lequel ? » des cartes viennent de là)
//   dejaPoste(slug, { post, annuler }) le clic « Je l'ai déjà posté », le choix « C'est celui-là », ou « Pas encore posté »
//   questionsAppli(home, slug)         les posts de l'appli qui ressemblent à ce contenu et à un autre (« C'est lequel ? »)
import fs from 'node:fs';
import path from 'node:path';
import { lancerZernio, enSimulation, ErreurPublication } from './publication.mjs';
import { developper, slugValide } from './carrousels.mjs';
import { contact } from '../serveur/client.mjs';

const MONTE = /-monte(?:-\d+)?\.mp4$/i;
export const TYPES_APPLI = ['reel', 'carrousel'];

function lireJson(chemin, defaut) {
  try { return JSON.parse(fs.readFileSync(chemin, 'utf8')); } catch { return defaut; }
}

// L'heure où un contenu est devenu prêt : la vidéo montée la plus récente (face/, ou à côté d'un plan dans b-roll/), ou la
// mise en page du carrousel (rendus/registre.json). null : inconnue (le post n'est alors pas borné dans le temps).
function pretLe(config, c) {
  if (c.format === 'carrousel') {
    const e = lireJson(path.join(developper(config.depot_hoc), 'rendus', 'registre.json'), {})?.carrousels?.[c.slug];
    return typeof e?.rendu_le === 'string' ? e.rendu_le : null;
  }
  let t = 0;
  for (const sous of ['face', 'b-roll']) {
    const d = path.join(developper(config.media), c.slug, sous);
    let noms = [];
    try { noms = fs.readdirSync(d); } catch { continue; }
    for (const n of noms) {
      if (!MONTE.test(n)) continue;
      try { t = Math.max(t, fs.statSync(path.join(d, n)).mtimeMs); } catch { /* parti entre-temps */ }
    }
  }
  return t ? new Date(t).toISOString() : null;
}

// Les cartes prêtes à poster (même règle que « Prêts à poster » : monté ou mis en page, pas en train de partir), reel ou
// carrousel seulement (une vidéo YouTube ne part pas depuis l'appli Instagram).
export function candidatsAppli(config, cartes) {
  return [...(cartes || [])]
    .filter((c) => c?.slug && TYPES_APPLI.includes(c.format) && ['monte', 'mis_en_page'].includes(c.stade) && c.envoi?.etat !== 'en_cours')
    .map((c) => ({ slug: c.slug, type: c.format, pret_le: pretLe(config, c) }));
}

export const fichierRapprochement = (home) => path.join(home, 'stats', 'rapprochement.json');

// Le rapprochement (après chaque relecture des chiffres). Rend { ecrit: bool, resultat } ou null s'il n'a pas tourné.
// Jamais en simulation (studio d'essai), jamais sous `node --test` sans faux `executer` (aucun appel réseau réel).
export async function rapprocher(config, cartes, { home, executer = null, journal = () => {} } = {}) {
  if (enSimulation(config)) return null;
  if (!executer && process.env.NODE_TEST_CONTEXT) return null;
  const run = executer || ((args, o) => lancerZernio(config, args, o));
  const candidats = candidatsAppli(config, cartes);
  fs.mkdirSync(path.join(home, 'stats'), { recursive: true });
  const f = path.join(home, 'stats', `candidats-${process.pid}.json`);
  fs.writeFileSync(f, JSON.stringify({ candidats }));
  let r;
  try {
    r = await run(['rapprocher', '--candidats', f, '--format', 'json', '--pousser'], { timeoutMs: 180000 });
  } finally {
    try { fs.unlinkSync(f); } catch { /* déjà parti */ }
  }
  const ligne = String(r?.sortie || '').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{')).pop();
  if (r?.code !== 0 || !ligne) {
    journal('rapprochement_erreur', { code: r?.code ?? null, derniere: String(r?.sortie || '').trim().split('\n').pop()?.slice(0, 200) || null });
    return null;
  }
  let resultat;
  try { resultat = JSON.parse(ligne); } catch { return null; }
  const tmp = `${fichierRapprochement(home)}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(resultat));
  fs.renameSync(tmp, fichierRapprochement(home));
  const ecrit = Boolean((resultat.rapproches || []).length || (resultat.completes || []).length);
  journal('rapprochement', { candidats: candidats.length, rapproches: (resultat.rapproches || []).length,
    completes: (resultat.completes || []).length, ambigus: (resultat.ambigus || []).length });
  return { ecrit, resultat };
}

// « C'est lequel ? » : les posts de l'appli du dernier rapprochement qui ressemblent à ce contenu ET à un autre.
// [{ post, lien, le, extrait, autres: [slug] }]. Lu dans le fichier écrit par le serveur depuis la sortie de zernio.py.
// pub : le registre (publications) ; un post déjà rattaché depuis (choisi par le client) ne se redemande plus.
export function questionsAppli(home, slug, pub = {}) {
  const d = home ? lireJson(fichierRapprochement(home), null) : null;
  const pris = new Set();
  for (const e of Object.values(pub || {})) {
    const ig = e?.plateformes?.instagram || {};
    for (const v of [e?.lien, ig.lien, ig.analytics_id, ig.id]) if (v) pris.add(v);
  }
  return (Array.isArray(d?.ambigus) ? d.ambigus : [])
    .filter((a) => typeof a?.post === 'string' && !pris.has(a.post) && !pris.has(a.lien) && (a.candidats || []).some((x) => x?.slug === slug))
    .map((a) => ({ post: a.post, lien: typeof a.lien === 'string' && /^https:\/\//.test(a.lien) ? a.lien : null, le: a.le || null,
      extrait: typeof a.extrait === 'string' ? a.extrait : '', autres: a.candidats.map((x) => x.slug).filter((s) => s && s !== slug) }));
}

const POST_RE = /^[A-Za-z0-9_-]{6,64}$/;

// Le clic : « Je l'ai déjà posté » (sans post), « C'est celui-là » (avec le post choisi), « Pas encore posté » (annuler).
// Écrit par zernio.py deja-poste dans la copie des scripts du Mac, poussé ; le serveur tire DEPOT après. Même en
// simulation : rien ne part sur Instagram, c'est le client qui dit ce qu'il a fait.
export async function dejaPoste(slug, { post = null, annuler = false } = {}, config, { executer = null } = {}) {
  if (!slugValide(slug)) throw new ErreurPublication('INTROUVABLE', 'Je ne retrouve pas ce contenu.');
  if (post !== null && !POST_RE.test(String(post))) throw new ErreurPublication('INTROUVABLE', 'Je ne retrouve pas ce post.');
  const run = executer || ((args, o) => lancerZernio(config, args, o));
  const args = ['deja-poste', slug, ...(post ? ['--post', String(post)] : []), ...(annuler ? ['--annuler'] : []), '--pousser'];
  const { code, sortie } = await run(args, { timeoutMs: post ? 120000 : 60000 });
  const fin = String(sortie || '').trim().split('\n').pop() || '';
  if (code === 0 && /^OK /.test(fin)) {
    if (annuler) return { statut: 'pret', message: "C'est noté : il redevient prêt à poster." };
    const lien = /lien=(\S+)/.exec(fin)?.[1] || null;
    return { statut: 'publie', lien, message: lien ? "C'est noté : il compte comme publié, avec son lien." : "C'est noté : il compte comme publié. Je retrouve son lien tout seul dès qu'Instagram me le montre." };
  }
  const m = /^BLOQUE (\S+)/.exec(fin);
  const messages = {
    DEJA: 'Il est déjà programmé ou publié : rien à changer.',
    PAS_ANNULABLE: "Son post est déjà retrouvé sur Instagram : il reste publié.",
    POST_PRIS: 'Ce post est déjà celui d\'un autre contenu.',
    POST_INTROUVABLE: 'Je ne retrouve plus ce post sur Instagram.',
    TYPE: 'Seul un reel ou un carrousel se poste depuis l\'appli Instagram.',
  };
  if (m && messages[m[1]]) throw new ErreurPublication(m[1] === 'DEJA' || m[1] === 'PAS_ANNULABLE' || m[1] === 'POST_PRIS' ? 'REFUS' : 'INTROUVABLE', messages[m[1]]);
  throw new ErreurPublication('ARRET', `Je n'ai pas pu le noter. Réessaie dans un moment ; si ça recommence, préviens ${contact()}.`);
}
