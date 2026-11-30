// Reconnaissance des rushs : face caméra par les mots dits (comparés aux scripts), b-rolls et photos par l'ordre de
// tournage et la durée (puis confirmation par l'image, voir modele.mjs). Fonctions pures, testées.

// Réglages de la reconnaissance de la face caméra.
export const FACE = {
  MOTS_MIN: 12,      // en dessous : la vidéo est considérée sans parole (b-roll ou photo animée)
  SEUIL: 0.35,       // part minimale des mots dits (distincts, normalisés) qu'on retrouve dans le script
  MARGE: 0.12,       // écart minimal avec le deuxième script
  RAPPORT: 0.6,      // et le deuxième fait au plus 60 % du premier (le premier domine nettement)
  COUVERTURE: 0.3,   // part minimale du texte du script entendue (seconde mesure, réglage du client « couverture »)
  // Un morceau court (réglage du client « indices », studio de Yoan 30/11/2026) : une phrase du texte dite seule, par
  // exemple « Étape deux, tu tapes Vercel... » sur l'écran filmé. Moins de MOTS_MIN mots, mais au moins MOTS_COURT
  // mots distincts, dont SEUIL_COURT au moins dans un seul script qui domine : c'est un morceau de ce reel.
  MOTS_COURT: 6,
  SEUIL_COURT: 0.5,
};

// Deux vidéos filmées à moins de VOISIN_S secondes l'une de l'autre (fin de l'une, début de l'autre) sont voisines.
export const VOISIN_S = 600;

// Les nombres dits en lettres et écrits en chiffres se rejoignent (« seize heures » et « 16 h »).
const NOMBRES = { zero: '0', deux: '2', trois: '3', quatre: '4', cinq: '5', six: '6', sept: '7',
  huit: '8', neuf: '9', dix: '10', onze: '11', douze: '12', treize: '13', quatorze: '14', quinze: '15', seize: '16',
  vingt: '20', trente: '30', quarante: '40', cinquante: '50', soixante: '60', cent: '100', mille: '1000' };

const VIDES = new Set(`a au aux avec ce ces cette cet c ca d dans de des du elle elles en est et etre eu il ils
  j je l la le les leur leurs lui m ma mais me mes moi mon n ne nos notre nous on ou par pas plus pour qu que qui s sa
  se ses si son sont sur t ta te tes toi ton tu un une vos votre vous y es suis ai as avez avons ont fait faire
  bon bien alors donc voila tout tous toute toutes comme quand meme aussi tres trop peu euh hein ben bah oui non
  ici la cela ceci leur dont ou car ni soit ete etait c est quoi`.split(/\s+/).filter(Boolean));

// Texte -> racines de mots porteurs de sens (minuscules, sans accents, sans mots vides, tronqués à 6 lettres pour
// absorber pluriels et conjugaisons : « protéines » et « protéine » se rejoignent).
export function racines(texte) {
  const mots = String(texte || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
  const out = [];
  for (let m of mots) {
    if (NOMBRES[m]) m = NOMBRES[m];
    if (VIDES.has(m)) continue;
    if (m.length < 3 && !/^\d+$/.test(m)) continue;
    out.push(m.slice(0, 6));
  }
  return out;
}

// Le texte d'un script à comparer : « Texte complet », plus « En points » (s'il a parlé à partir des points).
export function texteDuScript(md) {
  const sections = {};
  let cle = null;
  for (const ligne of String(md || '').split('\n')) {
    const t = ligne.match(/^##\s+(.+?)\s*$/);
    if (t) { cle = t[1].toLowerCase(); sections[cle] = []; continue; }
    if (cle) sections[cle].push(ligne);
  }
  const prendre = (k) => (sections[k] || []).join('\n');
  return [prendre('texte complet'), prendre('en points')].join('\n').trim();
}

// Le genre d'un reel (2026-11-20) : `genre` de etat.json, sinon un brief qui n'a qu'un « Texte à l'écran » (reel muet
// d'avant ce champ) est en plans filmés avec texte, sinon face caméra. Même règle que genreDe (serveur/lecture.mjs) et
// commun.genre_de (outils du head of content).
export function genreDe(etat, md = null) {
  if (['face-camera', 'plans-texte', 'plans-voix'].includes(etat?.genre)) return etat.genre;
  const titres = [...String(md || '').matchAll(/^##\s+(.+?)\s*$/gm)]
    .map((m) => m[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'"));
  if (titres.some((x) => /^texte a l.ecran/.test(x)) && !titres.some((x) => x.startsWith('texte complet'))) return 'plans-texte';
  return 'face-camera';
}

// Le plan principal d'un reel sans parole (genre plans-texte) est la vidéo du reel : il se range comme une face caméra
// (dans le dossier du contenu, pas en bibliothèque), pour que le montage parte de lui. Une seule par contenu : le clip
// de la prise à filmer de plus petit numéro qui ne sert que ce contenu, s'il n'a pas déjà sa vidéo.
// decisions : [{ type, slugs, prise }] triées par date de prise ; genre(slug) ; aDeja(slug). Modifie et renvoie decisions.
export function principauxSansParole(decisions, prises, genre, aDeja) {
  const principale = new Map();   // slug -> n de sa prise principale
  for (const p of prises || []) {
    if (p.type !== 'b-roll' || p.deja_en_bibliotheque || (p.contenus || []).length !== 1) continue;
    const s = p.contenus[0].slug;
    if (!principale.has(s) || p.n < principale.get(s)) principale.set(s, p.n);
  }
  const faits = new Set();
  for (const d of decisions) {
    if (d.type !== 'b-roll' || !d.prise || (d.slugs || []).length !== 1) continue;
    const s = d.slugs[0];
    if (faits.has(s) || principale.get(s) !== d.prise.n || genre(s) !== 'plans-texte' || aDeja(s)) continue;
    d.type = 'face';
    faits.add(s);
  }
  return decisions;
}

// Part des mots dits qu'on retrouve dans chaque script ; décision avec seuil et marge sur le deuxième.
// scripts : [{ slug, texte }]. Renvoie { decision: 'place'|'aucun'|'ambigu'|'sans_parole', slug?, scores: [...] }.
// Chaque score porte aussi `couverture` : la part des mots du script qu'on a entendus.
//
// options.couverture (studio de Yoan, 29/11/2026) : une prise improvisée autour du texte (reprises, détails ajoutés,
// 172 s dites pour un texte de 50 s) dilue la part des mots dits qu'on retrouve dans le script, sous le seuil, alors
// que le bon script domine nettement (0,348 contre 0,098 sur le vrai tournage). Avec cette option, un script qui
// domine sur les deux mesures (marge et rapport sur la part des mots dits, ET sur la part du script entendue) et dont
// on a entendu au moins COUVERTURE de son texte est reconnu même sous le seuil. Sans l'option : comme avant.
//
// options.court (studio de Yoan, 30/11/2026) : une vidéo de moins de MOTS_MIN mots n'est plus d'office « sans parole ».
// Avec au moins MOTS_COURT mots distincts, elle est comparée aux scripts avec un seuil plus haut (SEUIL_COURT) et la
// même domination : reconnue, elle porte `court: true` ; ses mots ne ressemblent à aucun script : « sans parole »
// comme avant (un plan où l'on dicte ou commente quelque chose).
export function reconnaitreFace(transcription, scripts, reglages = FACE, { couverture = false, court = false } = {}) {
  const dits = racines(transcription);
  const T = new Set(dits);
  const estCourt = dits.length < reglages.MOTS_MIN;
  if (estCourt && !(court && T.size >= (reglages.MOTS_COURT ?? FACE.MOTS_COURT))) return { decision: 'sans_parole', mots: dits.length, scores: [] };
  const arrondi = (x) => Math.round(x * 1000) / 1000;
  const scores = scripts.map(({ slug, texte }) => {
    const S = new Set(racines(texte));
    let communs = 0;
    for (const m of T) if (S.has(m)) communs++;
    return { slug, score: S.size ? arrondi(communs / T.size) : 0, couverture: S.size ? arrondi(communs / S.size) : 0 };
  }).sort((a, b) => b.score - a.score);
  const [p, d] = scores;
  const domine = (cle, a, b) => !b || (a[cle] - b[cle] >= reglages.MARGE && b[cle] <= reglages.RAPPORT * a[cle]);
  if (estCourt) {
    if (!p || p.score < (reglages.SEUIL_COURT ?? FACE.SEUIL_COURT)) return { decision: 'sans_parole', mots: dits.length, scores, court: true };
    if (!domine('score', p, d)) return { decision: 'ambigu', mots: dits.length, scores, court: true };
    return { decision: 'place', slug: p.slug, mots: dits.length, scores, court: true };
  }
  if (!p || p.score < reglages.SEUIL) {
    if (couverture && p && domine('score', p, d)) {
      const [c1, c2] = [...scores].sort((a, b) => b.couverture - a.couverture);
      const seuilC = reglages.COUVERTURE ?? FACE.COUVERTURE;
      if (c1.slug === p.slug && c1.couverture >= seuilC && domine('couverture', c1, c2)) {
        return { decision: 'place', slug: p.slug, par: 'couverture', mots: dits.length, scores };
      }
    }
    return { decision: 'aucun', mots: dits.length, scores };
  }
  if (!domine('score', p, d)) return { decision: 'ambigu', mots: dits.length, scores };
  return { decision: 'place', slug: p.slug, mots: dits.length, scores };
}

// Appariement des clips (dans l'ordre de prise) avec les prises du plan (dans l'ordre de tournage), par
// programmation dynamique monotone : un clip va à une prise au moins aussi loin que le précédent (une prise refaite
// deux fois = deux clips sur la même prise), une prise peut être sautée. Coût : écart de durée (log), saut, reprise.
// clips : [{ duree }], prises : [{ n, duree_s }]. Renvoie un tableau d'indices de prise (un par clip).
export function apparier(clips, prises, { SAUT = 0.7, REPRISE = 0.6 } = {}) {
  const C = clips.length, P = prises.length;
  if (!C || !P) return clips.map(() => null);
  const cout = (c, p) => {
    const a = Number(clips[c].duree) || 0, b = Number(prises[p].duree_s) || 0;
    if (a <= 0 || b <= 0) return 0.3;
    return Math.min(1.5, Math.abs(Math.log(a / b)));
  };
  const INF = Infinity;
  const dp = Array.from({ length: C }, () => new Array(P).fill(INF));
  const prec = Array.from({ length: C }, () => new Array(P).fill(-1));
  for (let j = 0; j < P; j++) dp[0][j] = j * SAUT + cout(0, j);
  for (let i = 1; i < C; i++) {
    for (let j = 0; j < P; j++) {
      for (let k = 0; k <= j; k++) {
        const v = dp[i - 1][k] + (k === j ? REPRISE : (j - k - 1) * SAUT) + cout(i, j);
        if (v < dp[i][j]) { dp[i][j] = v; prec[i][j] = k; }
      }
    }
  }
  let best = 0, bv = INF;
  for (let j = 0; j < P; j++) {
    const v = dp[C - 1][j] + (P - 1 - j) * SAUT;
    if (v < bv) { bv = v; best = j; }
  }
  const res = new Array(C);
  for (let i = C - 1, j = best; i >= 0; i--) { res[i] = j; j = prec[i][j]; }
  return res;
}

// Réponse du modèle sur un clip : validée sur son contenu (leçon du 2026-11-15), pas seulement sur sa forme.
// Renvoie { ok: true, prise, ce_qu_on_voit, mouvements } ou { ok: false, pourquoi }.
// Le reel tourné juste avant et juste après une vidéo (studio de Yoan, 30/11/2026). Yoan tourne un reel d'un bloc :
// sa face caméra puis ses plans, ou ses plans autour. Une vidéo qu'on n'arrive pas à rattacher par ses mots ou par
// l'image a de bonnes chances d'être au reel reconnu juste avant ou juste après elle.
// clip : { debut, fin } (ms) ; reconnus : [{ slug, debut, fin }] (vidéos reconnues par ce qu'il dit).
// Renvoie { avant: { slug, ecart_s } | null, apres: { slug, ecart_s } | null }, chacun à moins de ecartMax secondes.
export function voisins(clip, reconnus, ecartMax = VOISIN_S) {
  let avant = null, apres = null;
  for (const r of reconnus) {
    if (r === clip || (r.debut === clip.debut && r.fin === clip.fin)) continue;
    if (r.debut < clip.debut) {
      const e = Math.max(0, (clip.debut - r.fin) / 1000);
      if (e <= ecartMax && (!avant || r.debut > avant.debut)) avant = { slug: r.slug, ecart_s: Math.round(e), debut: r.debut };
    } else {
      const e = Math.max(0, (r.debut - clip.fin) / 1000);
      if (e <= ecartMax && (!apres || r.debut < apres.debut)) apres = { slug: r.slug, ecart_s: Math.round(e), debut: r.debut };
    }
  }
  const net = (x) => (x ? { slug: x.slug, ecart_s: x.ecart_s } : null);
  return { avant: net(avant), apres: net(apres) };
}

// Le reel des deux voisins quand ils disent la même chose : les deux le même reel, ou un seul voisin à moins de
// 3 minutes. Sinon null (deux reels différents autour : on ne choisit pas).
export function reelVoisin({ avant, apres }) {
  if (avant && apres) return avant.slug === apres.slug ? avant.slug : null;
  const seul = avant || apres;
  return seul && seul.ecart_s <= 180 ? seul.slug : null;
}

export function validerVue(texte, numerosPossibles, { exigerMouvements = true } = {}) {
  let j = null;
  const s = String(texte || '');
  const m = s.match(/\{[\s\S]*\}/);
  if (m) { try { j = JSON.parse(m[0]); } catch { j = null; } }
  if (!j || typeof j !== 'object') return { ok: false, pourquoi: 'reponse_illisible' };
  const voit = typeof j.ce_qu_on_voit === 'string' ? j.ce_qu_on_voit.trim() : '';
  const mouv = Array.isArray(j.mouvements) ? j.mouvements.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
  if (!voit) return { ok: false, pourquoi: 'champ_vide' };
  if (j.prise === null || j.prise === undefined || j.prise === 'aucune') {
    return { ok: true, prise: null, ce_qu_on_voit: voit, mouvements: mouv };
  }
  const n = Number(j.prise);
  if (!Number.isInteger(n) || !numerosPossibles.includes(n)) return { ok: false, pourquoi: 'prise_inexistante' };
  if (exigerMouvements && !mouv.length) return { ok: false, pourquoi: 'champ_vide' };
  return { ok: true, prise: n, ce_qu_on_voit: voit, mouvements: mouv };
}
