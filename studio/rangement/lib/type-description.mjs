// Ce qu'est une vidéo de la Galerie, lu dans sa description déjà écrite (bascule du studio de Romain, 01/12/2026), sans
// Claude, sans image ni transcription : 'face' (il parle à la caméra), 'exercice' (un mouvement d'entraînement) ou null.
// Réglé sur les 1 593 descriptions de sa Galerie (tests/type-description.test.mjs en garde des vraies).
const net = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").toLowerCase();
const PARLE = /\b(tu (?:leur |lui |continues de )?(?:parle[sr]?|expliques?|t'adresses|t'exprimes|racontes|presentes)|tu continues a parler|qui parles?|en train de parler|en parlant|il parle|qui expliques?|parles? et|parles? face)\b/;
const CAMERA = /\b(face camera|a la camera|vers la camera|l'objectif|selfie|face a la camera)\b/;
const MOUVEMENTS = 'squats?|souleves? de terre|deadlifts?|developpes?|tractions?|pompes?|dips|muscle[- ]?ups?|row(?:s|ing)|tirages?|curls?|fentes?|gainage|planche|hip thrust|kettlebells?|swings?|snatch|clean|epaule[- ]jete|thrusters?|burpees?|abdos?|crunch(?:s|es)?|ab wheel|rollouts?|elevations?|releves? de jambes?|poirier|handstand|drapeau humain|front lever|back lever|l[- ]sit|mobilite|etirements?|souplesse|grand ecart|echauffement|box jumps?|montee a la corde|corde a sauter|tapis de course|rameur|leg extension|pistol|good morning|nordic|exercices?|callisthenie|calisthenie|calisthenics|equilibres? sur les mains|suspension|sac de frappe|repetitions?|curl|face pull|trx|paralettes|anneaux de gym(?:nastique)?|entrainement|seance';
const TITRE = new RegExp(`\\b(?:${MOUVEMENTS.replace('|entrainement', '')}|halteres?|gilet leste|elastiques?|anneaux|poulies?|mouvements? (?:au sol|aux?))\\b`);
const MOT = new RegExp(`\\b(?:${MOUVEMENTS})\\b`);
// Dans l'action : il fait vraiment le mouvement (pas seulement un décor de salle).
const FAIT = /\b(repetitions?|tu (?:descends?|remontes?|montes?|tires?|pousses?|enchaines?|souleves?|tiens|te hisses|sautes?|cours|balances|realises|executes|pars|te penches|t'inclines)|(?:il|elle|un homme|une femme|une personne|plusieurs personnes?|les?)\b.{0,60}(?:enchaine|souleve|tire|pousse|monte|descend|se hisse|saute|realise|court))/;

export function typeParDescription(d) {
  if (!d || typeof d !== 'object') return null;
  const t = net(d.titre), a = net(d.action), k = (Array.isArray(d.mots_cles) ? d.mots_cles : []).map(net);
  const camera = CAMERA.test(`${t} ${a} ${k.join(' ')}`);
  const exoTitre = TITRE.test(t);
  if (d.personne_a_l_image !== false && camera && PARLE.test(`${t} ${a}`)
    // Un titre de mouvement reste un exercice, sauf si le titre dit lui-même qu'il parle ou qu'il conseille.
    && (!exoTitre || /\b(parles?|expliques?|conseils?|presentation)\b/.test(t))) return 'face';
  if (exoTitre || (k.filter((m) => MOT.test(m)).length >= 2 && FAIT.test(a))) return 'exercice';
  return null;
}
