// L'avancement d'un montage pendant que le monteur travaille (06/12/2026) : une barre de progression et le nom de
// l'étape en cours, à la place des lignes d'activité du chat du monteur. Tout se déduit des fichiers du dossier de
// montage (<rush>-montage/) et de leurs dates par rapport au début du tour, jamais de ce que dit le modèle.
//
// Chaque étape du déroulé du monteur (agents/monteur.md et monteur-yoan.md, « Le déroulé ») laisse ses fichiers dans
// un ordre connu. Une étape compte pour le tour si l'un de ses fichiers a été écrit depuis le début du tour : c'est ce
// qui rend juste une retouche (le dossier existe déjà, seules les étapes refaites réécrivent leurs fichiers).
//
// Poids : la durée de chaque étape en minutes, mesurée le 06/12/2026 sur les montages de Yoan (dates des fichiers de
// /Users/Shared/studio-yoan/Contenu/*/face/*-montage croisées avec les tours de ses chats du monteur, attente d'une place
// retirée ; 4 premiers tours complets, 6 retouches, 9 fabrications ; détail dans
// projets/perso/studio-yoan/rapports/barre-progression-montage.md). Valeurs médianes.
import fs from "node:fs";
import path from "node:path";
import { lister, lireJson, SOUS_MONTAGE, EXT_VIDEO } from "./outils.mjs";

export const ETAPES = [
  { id: "preparation", libelle: "Préparation", poids: 0.3 },        // tour neuf 0,2 à 0,4 ; retouche : PREPARATION_RETOUCHE
  { id: "transcription", libelle: "Transcription", poids: 0.7 },    // info.json -> words.json : 0,3 à 0,8
  { id: "coupes", libelle: "Coupes", poids: 1.0 },                  // words.json -> filtre.txt : 0,2 à 1,9
  { id: "plans", libelle: "Tes plans filmés", poids: 1.1 },         // vignettes des clips et leur lecture : 1,0 à 1,2
  { id: "plan", libelle: "Plan du montage", poids: 3.5 },           // 1,2 / 2,5 / 4,4 / 5,0
  { id: "zooms", libelle: "Zooms", poids: 0.8 },                    // 0,5 à 1,6
  { id: "animations", libelle: "Animations", poids: 2.4 },          // sur mesure et calques : 1,3 à 3,3
  { id: "sous_titres", libelle: "Sous-titres", poids: 0.5 },
  { id: "b_roll", libelle: "Pose de tes plans filmés", poids: 0.3 },
  { id: "sons", libelle: "Sons", poids: 0.3 },
  { id: "moments", libelle: "Vérification des moments clés", poids: 4.0 }, // 2,6 / 2,7 / 5,8 / 6,0
  { id: "apercu", libelle: "Aperçu", poids: 4.7 },                  // 3,9 / 5,5 / 7,6 (le premier aperçu prépare tout)
  { id: "fabrication", libelle: "Fabrication de la vidéo", poids: 4.3 }, // remplacé par l'estimation du rendu en cours
  { id: "verification", libelle: "Vérification de la vidéo", poids: 0.4 }, // fin du rendu -> fin du tour : 0,1 à 0,5
];
const PREPARATION_RETOUCHE = 1.5;  // relire la note et le plan avant de toucher un fichier : 0,2 à 5,7, médiane 1,5
const I = Object.fromEntries(ETAPES.map((e, i) => [e.id, i]));

// La fabrication (rendu.py écrit rendu-avancement.json) : secondes par unité, mesurées sur 4 rendus de Yoan (rendu.json :
// total_s, encodage_s, images des calques). Calques HyperFrames : (1618 - 207 - 30) s / 2660 images = 0,52 ; (1638 - 155
// - 30) / 2898 = 0,50. Encodage : 207/1792, 155/1728, 125/1324, 186/1730 = 0,09 à 0,12 s par image de la vidéo.
// Son : 5 s sans aucun son posé, 63 s pour 29 sons (rendus d'essai du 06/12/2026) : 5 s plus 2 s par son.
const RENDU = { preparation: 5, image_calque: 0.52, detourage: 30, son: 5, par_son: 2, image_encodee: 0.105, image_controlee: 0.01 };
const PHASES = ["preparation", "calques", "detourage", "son", "encodage", "controle", "fini"];

function mtime(p) {
  try { return fs.statSync(p).mtimeMs; } catch { return 0; }
}

// Les dates (ms) des fichiers d'une étape, pour un dossier de montage `d` du contenu `contenu`.
function fichiersCalques(d, filtre) {
  const r = [];
  for (const e of lister(path.join(d, "calques"))) {
    if (!e.isDirectory() || !filtre(e.name)) continue;
    r.push(path.join(d, "calques", e.name, "index.html"), path.join(d, "calques", e.name, "calque.json"));
  }
  return r;
}
const estSousTitres = (nom) => /^st(\d+)?$/.test(nom);

function dates(d, contenu) {
  const f = (...x) => x.map((p) => mtime(path.join(d, p)));
  const vignettes = [];
  for (const e of lister(contenu)) {
    if (!e.isDirectory()) continue;
    for (const v of lister(path.join(contenu, e.name, "b-roll-vignettes"))) vignettes.push(mtime(path.join(contenu, e.name, "b-roll-vignettes", v.name)));
  }
  const zooms = lister(path.join(d, "zooms-apercu")).map((e) => mtime(path.join(d, "zooms-apercu", e.name)));
  return {
    preparation: f("info.json"),
    transcription: f("words.json"),
    coupes: f("filtre.txt", "words.cut.json", "edl.json"),
    plans: vignettes,
    plan: f("plan-montage.json"),
    zooms: [...f("zooms.txt"), ...zooms],
    animations: fichiersCalques(d, (n) => !estSousTitres(n)).map(mtime),
    sous_titres: [...fichiersCalques(d, estSousTitres).map(mtime), ...f("sous-titres.json", path.join("animations-yoan", "sous-titres-pilote.json"))],
    b_roll: f("b-roll.txt"),
    sons: f("sons.json"),
    moments: f(path.join("planche", "planche.png")),
    apercu: f(path.join("apercu", "apercu.json")),
    fabrication: f("rendu-avancement.json"),
    verification: [...f("rendu.json")],
  };
}

// Les dossiers de montage d'un contenu (face/, et b-roll/ quand le montage est parti d'un plan rangé là).
function dossiersMontage(media, slug) {
  const r = [];
  for (const sous of SOUS_MONTAGE) {
    const base = path.join(media, slug, sous);
    for (const e of lister(base)) if (e.isDirectory() && e.name.endsWith("-montage")) r.push(path.join(base, e.name));
  }
  return r;
}

const derniere = (ds) => Math.max(0, ...Object.values(ds).flat());

// Les animations prévues par le plan et celles déjà écrites dans ce tour. Romain : `animations` (un id chacune, ses
// calques prennent le préfixe de l'id : a03, a03-derriere). Yoan : les `elements` sur mesure, chacun nomme son calque
// (les autres gestes sont écrits d'un coup par un seul script, à la fin de l'étape).
function animations(d, debut) {
  const plan = lireJson(path.join(d, "plan-montage.json"), null);
  if (!plan || typeof plan !== "object") return null;
  const prevues = [];
  if (Array.isArray(plan.animations)) {
    for (const a of plan.animations) if (a && typeof a.id === "string" && a.id) prevues.push({ prefixe: a.id });
  }
  if (Array.isArray(plan.elements)) {
    for (const e of plan.elements) {
      if (e?.type === "sur_mesure" && typeof e.calque === "string") prevues.push({ exact: path.basename(e.calque) });
    }
  }
  if (!prevues.length) return { prevues: 0, faites: 0 };
  const ecrits = lister(path.join(d, "calques"))
    .filter((e) => e.isDirectory() && !estSousTitres(e.name))
    .filter((e) => Math.max(mtime(path.join(d, "calques", e.name, "index.html")), mtime(path.join(d, "calques", e.name, "calque.json"))) >= debut)
    .map((e) => e.name);
  const faites = prevues.filter((p) => ecrits.some((n) => (p.exact ? n === p.exact : n === p.prefixe || n.startsWith(`${p.prefixe}-`)))).length;
  return { prevues: prevues.length, faites };
}

// Dernier « frame=N » du fichier de progression de ffmpeg (-progress), lu par la fin.
function imagesEncodees(fichier) {
  try {
    const fd = fs.openSync(fichier, "r");
    try {
      const taille = fs.fstatSync(fd).size;
      const n = Math.min(taille, 4096);
      const b = Buffer.alloc(n);
      fs.readSync(fd, b, 0, n, taille - n);
      const m = [...b.toString("utf8").matchAll(/^frame=(\d+)/gm)].at(-1);
      return m ? Number(m[1]) : 0;
    } finally { fs.closeSync(fd); }
  } catch { return 0; }
}

// La fabrication en cours d'après rendu-avancement.json : { part (0 à 1), minutes (durée estimée) } ou null.
// Les phases déjà passées comptent pour leur durée réelle (rendu.py note le début de chaque phase) ; la phase en cours
// prend la vitesse mesurée depuis son début (images de calques rendues, images encodées) dès qu'il y en a une, sinon les
// vitesses par défaut ci-dessus. Le rendu du 06/12/2026 sur « c-est-dommage-que-ca-existe » : calques à 0,15 s par
// image (contre 0,52 sur les rendus les plus chargés) ; c'est ce qui rend la vitesse mesurée nécessaire.
export function fabrication(d, maintenant = Date.now()) {
  const a = lireJson(path.join(d, "rendu-avancement.json"), null);
  if (!a || typeof a !== "object" || !PHASES.includes(a.phase)) return null;
  const images = Math.max(0, Number(a.images) || 0);
  const c = a.calques || {}, dt = a.detourage || {};
  const temps = a.temps && typeof a.temps === "object" ? a.temps : {};
  const iPhase = PHASES.indexOf(a.phase);
  const aRendre = Math.max(0, Number(c.a_rendre) || 0), rendues = Math.min(Number(c.rendues) || 0, aRendre);
  const encodees = a.encodage ? Math.min(images, imagesEncodees(path.join(d, a.encodage))) : 0;
  // Durée réelle d'une phase passée : du début de la phase au début de la suivante qui a eu lieu.
  const duree = (p) => {
    const t0 = Number(temps[p]);
    if (!t0) return null;
    const t1 = PHASES.slice(PHASES.indexOf(p) + 1).map((x) => Number(temps[x])).find((x) => x > 0);
    return t1 ? Math.max(0, t1 - t0) : null;
  };
  const ecoule = (p) => (Number(temps[p]) ? Math.max(0, maintenant / 1000 - Number(temps[p])) : null);
  const defaut = {
    preparation: RENDU.preparation,
    calques: RENDU.image_calque * aRendre,
    detourage: RENDU.detourage * Math.max(0, Number(dt.nombre) || 0),
    son: RENDU.son + RENDU.par_son * Math.max(0, Number(a.sons) || 0),
    encodage: RENDU.image_encodee * images,
    controle: RENDU.image_controlee * images,
  };
  // Ce qui est fait et ce que dure chaque phase (secondes).
  const unites = {}, fait = {};
  for (const [i, p] of PHASES.slice(0, -1).entries()) {
    if (i < iPhase) { unites[p] = duree(p) ?? defaut[p]; fait[p] = unites[p]; continue; }
    if (i > iPhase) { unites[p] = defaut[p]; fait[p] = 0; continue; }
    const e = ecoule(p);
    const partie = p === "calques" ? (aRendre ? rendues / aRendre : 0) : p === "encodage" ? (images ? encodees / images : 0) : 0;
    if (e !== null && partie > 0) { unites[p] = Math.max(e / partie, e); fait[p] = e; }
    else { unites[p] = defaut[p]; fait[p] = defaut[p] * partie; }
  }
  const total = Object.values(unites).reduce((x, y) => x + y, 0);
  if (a.phase === "fini") return { part: 1, minutes: total / 60 };
  const faites = Object.values(fait).reduce((x, y) => x + y, 0);
  return { part: total ? Math.min(1, faites / total) : 0, minutes: total / 60 };
}

// Ce qu'on attend encore d'un tour : une étape facultative n'est attendue que si elle a de quoi travailler. Une retouche
// (coupes gardées) ne refait que l'étape touchée, puis les moments clés et l'aperçu (ou la vidéo) : rien d'autre n'est
// attendu d'avance.
function attendue(id, { clips, anims, refait }) {
  if (!refait) return ["moments", "apercu", "fabrication", "verification"].includes(id);
  if (id === "plans" || id === "b_roll") return clips;
  if (id === "animations") return !anims || anims.prevues > 0;
  return true;
}

function aDesClips(media, slug) {
  return lister(path.join(media, slug, "b-roll")).some((e) => !e.isDirectory() && EXT_VIDEO.has(path.extname(e.name).toLowerCase()));
}

// L'avancement du montage d'un contenu pendant un tour du monteur.
//   tour : { debut (ms, lancement de la session), fabrication (le tour vient de « Fabrique la vidéo »), attente }
// Rend { etape, libelle, detail, pourcentage } ; pourcentage à null quand il ne peut pas être déduit (jamais inventé).
export function calculer(media, slug, tour) {
  if (!tour) return null;
  if (tour.attente || !tour.debut) {
    return { etape: "attente", libelle: tour.attente === "place" ? "J'attends qu'un autre montage se termine" : "En attente", detail: null, pourcentage: null };
  }
  const debut = Math.floor(tour.debut / 1000) * 1000; // l'heure du tour est à la seconde près
  const contenu = path.join(media, slug);
  const candidats = dossiersMontage(media, slug).map((d) => ({ d, ds: dates(d, contenu) }));
  // Le dossier du tour : celui qui a bougé depuis le début du tour ; sinon le plus récent.
  candidats.sort((a, b) => derniere(b.ds) - derniere(a.ds));
  const choisi = candidats[0] || null;
  const ds = choisi?.ds || null;
  const dans = (id) => Boolean(ds && ds[id].some((t) => t >= debut));
  const fab = Boolean(tour.fabrication) || dans("fabrication") || dans("verification");
  const fin = fab ? I.verification : I.apercu;
  // Tour neuf : aucun dossier de montage, ou la vidéo reprise depuis le début dans ce tour.
  const neuf = !choisi || !ds.preparation[0] || dans("preparation") || dans("transcription");
  const marques = ETAPES.map((e, i) => i <= fin && dans(e.id));
  let premier = marques.indexOf(true, 1);
  if (premier < 0 && tour.fabrication) premier = I.fabrication;
  const depart = neuf ? 1 : premier;
  // Retouche sans aucun fichier touché : on ne sait pas encore ce qui sera refait.
  if (depart < 0) return { etape: "preparation", libelle: ETAPES[0].libelle, detail: null, pourcentage: null };
  const clips = aDesClips(media, slug);
  // Coupes refaites dans ce tour : tout ce qui suit est refait, les animations prévues sont toutes à écrire.
  const refait = neuf || dans("coupes");
  const anims = choisi && (dans("plan") || refait) ? animations(choisi.d, debut) : null;
  const compte = Boolean(refait && anims?.prevues);
  const fabr = choisi && dans("fabrication") ? fabrication(choisi.d) : null;

  // La plus haute étape atteinte dans ce tour (-1 : aucune), et l'étape en cours.
  const haute = marques.lastIndexOf(true);
  const enCours = (i) => {
    // Un fichier d'animation écrit dit que l'étape a commencé ; elle n'est finie que tout écrit (ou à l'étape suivante).
    if (i === I.animations) return compte ? anims.faites < anims.prevues : true;
    if (i === I.fabrication) return fabr ? fabr.part < 1 : true;
    // La vérification commence quand la vidéo est fabriquée et dure jusqu'à la fin du tour.
    return i === I.verification;
  };
  let courante;
  if (haute < 0) courante = 0;
  else if (enCours(haute)) courante = haute;
  else {
    courante = fin + 1;
    for (let i = haute + 1; i <= fin; i++) if (attendue(ETAPES[i].id, { clips, anims, refait })) { courante = i; break; }
  }
  // Les étapes du tour : la préparation, puis de l'étape de départ à la fin ; une étape passée sans fichier a été
  // sautée (retirée du compte), une étape à venir n'est comptée que si elle est attendue.
  const poids = (i) => (i === 0 ? (neuf ? ETAPES[0].poids : PREPARATION_RETOUCHE)
    : i === I.fabrication && fabr ? Math.max(0.5, fabr.minutes) : ETAPES[i].poids);
  const part = (i) => (i === I.animations && compte ? Math.min(1, anims.faites / anims.prevues)
    : i === I.fabrication && fabr ? fabr.part : 0);
  let fait = courante > 0 ? poids(0) : 0;
  let total = poids(0);
  for (let i = depart; i <= fin; i++) {
    if (i < courante && !marques[i]) continue;
    if (i > courante && !attendue(ETAPES[i].id, { clips, anims, refait })) continue;
    total += poids(i);
    if (i < courante) fait += poids(i);
    else if (i === courante) fait += poids(i) * part(i);
  }
  // Tout est écrit (aperçu ou vidéo) mais le tour n'est pas fini : le monteur relit et répond. Jamais « 100 % » tant
  // que le montage est en cours (22/12/2026 : Yoan voyait « montage 100 % » encore en cours, sans comprendre).
  if (courante > fin) return { etape: "finitions", libelle: "Je relis et je te réponds", detail: null, pourcentage: 99 };
  const etape = ETAPES[Math.min(courante, fin)];
  const detail = etape.id === "animations" && compte ? `${Math.min(anims.faites, anims.prevues)} sur ${anims.prevues}` : null;
  return { etape: etape.id, libelle: etape.libelle, detail, pourcentage: Math.max(0, Math.min(100, Math.round((100 * fait) / total))) };
}

// La barre ne recule jamais pendant un tour : le plus haut pourcentage déjà montré pour ce tour est gardé.
const plafonds = new Map(); // slug -> { debut, pourcentage }
export function avancementMontage(media, slug, tour) {
  const a = calculer(media, slug, tour);
  if (!a) { plafonds.delete(slug); return null; }
  if (a.pourcentage === null || !tour.debut) return a;
  const p = plafonds.get(slug);
  const garde = p && p.debut === tour.debut ? Math.max(p.pourcentage, a.pourcentage) : a.pourcentage;
  plafonds.set(slug, { debut: tour.debut, pourcentage: garde });
  return { ...a, pourcentage: garde };
}
