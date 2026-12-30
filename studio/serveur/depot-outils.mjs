// Appels aux outils du dépôt (lot 3 : outils/idees.py, outils/etat.py ; contrat section 4) et au
// rangement (lot 4 : rangement/ranger.mjs ; contrat section 11), par leur interface en ligne de
// commande. Le studio lit seulement la ligne `OK ...` ou `BLOQUE <CODE> ...`.
import path from "node:path";
import { executer, lireVerdict } from "./commandes.mjs";
import { existe } from "./outils.mjs";
import { CODE } from "./config.mjs";
import { contact } from "./client.mjs";

export class ErreurStudio extends Error {
  constructor(code, message, statut = 409) {
    super(message);
    this.code = code;
    this.messageRomain = message;
    this.statut = statut;
  }
}

export const MESSAGE_GENERIQUE = `Ça n'a pas marché. Réessaie, et si ça recommence, préviens ${contact()}.`;
const ABSENT = `Cette partie n'est pas encore installée sur ton Mac. Préviens ${contact()}.`;

// Retire les chemins d'un message avant de le montrer à Romain.
export function sansChemins(texte) {
  return String(texte || "")
    .replace(/(?<![\w/])(?:~|\/(?:Users|private|tmp|Volumes|home|var|opt))(?:\/[^\s,;)»"']+)+/g, "le fichier")
    .replace(/(?<![\w/])[\w.-]+(?:\/[\w.-]+)*\.(?:md|json|py|mjs|mp4|mov|png|jpe?g)\b/gi, "le fichier")
    .replace(/\s+/g, " ").trim();
}

// Phrases pour Romain, par code de BLOQUE des outils du dépôt (lot 3). BLOQUE = rien n'a changé.
const PHRASES = {
  ID: "Je ne trouve plus cette idée.",
  INTROUVABLE: "Je ne trouve plus cette idée.",
  DEJA_GARDEE: "Cette idée est déjà gardée.",
  MIS_DE_COTE: "Ce contenu a été mis de côté.",
  PAS_DE_TEXTE: "Il n'y a pas encore de texte écrit pour ce contenu.",
  TIRET_LONG: "Le texte contient un tiret long : demande dans le chat de la carte de le corriger, puis valide.",
  LEGENDE_MANQUANTE: "Il manque encore la légende : demande-la dans le chat de la carte, puis valide les slides et la légende ensemble.",
  LEGENDE_PROVISOIRE: "La légende n'est pas encore écrite (il n'y a qu'un texte d'attente) : demande-la dans le chat de la carte, puis valide.",
  JOUR: "Cette date n'est pas lisible.",
  SLUG: "Je ne trouve pas ce contenu.",
  INCONNU: "Je ne trouve pas ce contenu.",
  SYNCHRO: "Je n'arrive pas à me mettre à jour (pas d'internet ?) : rien n'a changé, réessaie dans un moment.",
  // Lot 12 : la vraie cause d'un échec de mise à jour (outils/commun.py, PHRASES_GIT).
  DELAI: "La connexion est trop lente pour me mettre à jour : rien n'a changé, réessaie dans un moment.",
  OCCUPE: "Une autre mise à jour est en cours : rien n'a changé, réessaie dans un moment.",
  CLE_REFUSEE: `Ton Mac n'a plus l'autorisation d'envoyer tes textes en ligne : rien n'a changé. Préviens ${contact()} : ça se règle en deux minutes.`,
  GIT: "La mise à jour n'a pas marché cette fois : rien n'a changé, réessaie dans un moment.",
  CONFLIT: "Rien n'a changé : réessaie dans un moment.",
  CHANGE: "Ton texte a changé entre-temps (le chat l'a peut-être retouché). Je te remets la dernière version : refais ta modification dessus.",
  VIDE: "Le texte ne peut pas être vide : rien n'est enregistré.",
  FORMAT: "Je n'arrive pas à retoucher ces images ici : demande la modification dans le chat.",
  ACCROCHE: "Je ne trouve plus cette accroche : recharge le brief.",
  FIN_MANQUANTE: "Je ne trouve plus cette fin dans ton brief : recharge-le.",
  SUPPRIMEE: "Cette idée a été supprimée.",
  STATUT: "Cette idée a déjà changé de place : recharge.",
  ENTREE: `Ça n'a pas marché. Réessaie, et si ça recommence, préviens ${contact()}.`,
};

// La phrase d'un BLOQUE des outils du dépôt (les causes de mise à jour : pas d'internet, occupé...).
export const phraseBloque = (code) => PHRASES[code] || MESSAGE_GENERIQUE;

export async function outilDepot(config, script, args, { delaiMs = 120000, env = {} } = {}) {
  const fichier = path.join(config.depot, "outils", script);
  if (!existe(fichier)) throw new ErreurStudio("OUTIL_ABSENT", ABSENT, 503);
  const r = await executer("python3", [fichier, ...args], {
    cwd: config.depot,
    env: { ...process.env, HOC_DEPOT: config.depot, ...env },
    delaiMs,
  });
  const v = lireVerdict(r.sortie);
  if (v?.ok) return { ...v, sortie: r.sortie };
  if (v && !v.ok) { const e = new ErreurStudio(v.code, PHRASES[v.code] || MESSAGE_GENERIQUE, 409); e.detail = `${script} ${v.message || ""}`.trim(); throw e; }
  // Sans verdict : ce que l'outil a écrit en erreur va au journal du serveur (refus), jamais au client.
  const e = new ErreurStudio("ECHEC", MESSAGE_GENERIQUE, 500);
  e.detail = `${script} code ${r.code} ${String(r.erreurs || "").trim().slice(-500)}`;
  throw e;
}

// --------------------------------------------------------------- rangement (lot 4)

export function cheminRanger() {
  return path.join(CODE, "rangement", "ranger.mjs");
}

export function lireSortieRangement(sortie) {
  const r = { places: [], a_ranger: [], ignores: [], galerie: [], fin: null };
  for (const l of String(sortie || "").split("\n")) {
    let m;
    if ((m = /^PLACE\s+(.+?)\s+->\s+([a-z0-9-]+)\/(\S+)\s*$/.exec(l))) r.places.push({ nom: m[1], slug: m[2], type: m[3] });
    else if ((m = /^A_RANGER\s+(\S+)\s*(.*)$/.exec(l))) r.a_ranger.push({ nom: m[1], raison: m[2] });
    else if ((m = /^IGNORE\s+(\S+)\s*(.*)$/.exec(l))) r.ignores.push({ nom: m[1], raison: m[2] });
    // Lot 15 : une photo ou un b-roll rattaché à rien entre dans la Galerie.
    else if ((m = /^GALERIE\s+(\S+)\s+(\S+)/.exec(l))) r.galerie.push({ nom: m[1], id: m[2] });
    else if ((m = /^FIN\s+places=(\d+)\s+a_ranger=(\d+)(?:\s+galerie=(\d+))?/.exec(l))) r.fin = { places: +m[1], a_ranger: +m[2], galerie: +(m[3] || 0) };
  }
  return r;
}

export async function lancerRangement(config, { tournage } = {}) {
  const script = cheminRanger();
  if (!existe(script)) throw new ErreurStudio("RANGEMENT_ABSENT", ABSENT, 503);
  const args = [script, "--config", config.fichier];
  if (tournage) args.push("--tournage", tournage);
  const r = await executer(process.execPath, args, {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier }, delaiMs: 30 * 60000,
  });
  const lu = lireSortieRangement(r.sortie);
  if (r.code !== 0 && !lu.fin) throw new ErreurStudio("RANGEMENT_ECHEC", `Le rangement de tes vidéos n'a pas abouti. Réessaie, et si ça recommence, préviens ${contact()}.`, 500);
  return lu;
}

export async function placerManuel(config, { fichier, slug, type, arrivee = null, envoi = null }) {
  const script = cheminRanger();
  if (!existe(script)) throw new ErreurStudio("RANGEMENT_ABSENT", ABSENT, 503);
  const r = await executer(process.execPath, [script, "placer", fichier, slug, type, ...(arrivee ? ["--arrivee", arrivee] : []),
    ...(envoi ? ["--envoi", envoi] : []), "--config", config.fichier], {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier }, delaiMs: 10 * 60000,
  });
  const lu = lireSortieRangement(r.sortie);
  if (r.code !== 0 || lu.a_ranger.length) {
    const v = lireVerdict(r.sortie);
    throw new ErreurStudio(v?.code || "PLACEMENT_ECHEC",
      v?.message ? sansChemins(v.message) : `Je n'ai pas pu ranger ce fichier là. Réessaie, et si ça recommence, préviens ${contact()}.`, 409);
  }
  return lu;
}

// « Pas le bon » dans la vue Montage (lot 9) : le rush sort du contenu et repart dans « à ranger ».
export async function retirerRush(config, { slug, type, nom }) {
  const script = cheminRanger();
  if (!existe(script)) throw new ErreurStudio("RANGEMENT_ABSENT", ABSENT, 503);
  const r = await executer(process.execPath, [script, "retirer", slug, type, nom, "--config", config.fichier], {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier }, delaiMs: 2 * 60000,
  });
  if (r.code !== 0 || !/^RETIRE /m.test(r.sortie)) {
    const v = lireVerdict(r.sortie);
    throw new ErreurStudio(v?.code || "RETRAIT_ECHEC",
      v?.message ? sansChemins(v.message) : `Je n'ai pas pu le retirer. Réessaie, et si ça recommence, préviens ${contact()}.`, 409);
  }
  return true;
}

// Changer le type d'une vidéo rangée (vue Montage, 19/11) : face caméra <-> plan filmé en plus.
const PHRASES_RANGEMENT = {
  OCCUPE: "Un rangement est en cours : réessaie dans un instant.",
  PARTAGE: "Ce plan sert aussi à un autre contenu : je ne peux pas en faire ta face caméra ici.",
  MONTAGE: "Le montage a déjà commencé avec cette vidéo : dis dans le chat du montage ce qui ne va pas.",
};
export async function changerTypeRush(config, { slug, type, nom, nouveau }) {
  const script = cheminRanger();
  if (!existe(script)) throw new ErreurStudio("RANGEMENT_ABSENT", ABSENT, 503);
  const r = await executer(process.execPath, [script, "changer", slug, type, nom, nouveau, "--config", config.fichier], {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier }, delaiMs: 10 * 60000,
  });
  if (r.code !== 0 || !/^CHANGE /m.test(r.sortie)) {
    const v = lireVerdict(r.sortie);
    throw new ErreurStudio(v?.code || "CHANGEMENT_ECHEC", PHRASES_RANGEMENT[v?.code]
      || `Je n'ai pas pu changer le type de cette vidéo. Réessaie, et si ça recommence, préviens ${contact()}.`, 409);
  }
  return true;
}

// « Faire de la place » (lot 12) : archiver.mjs déplace sur le disque externe les rushs des contenus publiés
// (confirmés par Instagram) et les clips dont tous les contenus sont publiés depuis 30 jours. Copie vérifiée avant
// toute suppression ; la vidéo montée reste sur le Mac ; rien d'un contenu pas encore publié n'est touché.
export async function lancerArchivage(config) {
  const script = path.join(CODE, "rangement", "archiver.mjs");
  if (!existe(script)) throw new ErreurStudio("ARCHIVAGE_ABSENT", ABSENT, 503);
  const r = await executer(process.execPath, [script, "--config", config.fichier], {
    cwd: CODE, env: { ...process.env, STUDIO_CONFIG: config.fichier }, delaiMs: 60 * 60000,
  });
  const absent = /^DISQUE_ABSENT (.*)$/m.exec(r.sortie);
  const fin = /^FIN archives=(\d+) gardes=(\d+)/m.exec(r.sortie);
  if (!fin) throw new ErreurStudio("ARCHIVAGE_ECHEC", `Le rangement sur ton disque n'a pas abouti. Réessaie, et si ça recommence, préviens ${contact()}.`, 500);
  return { disque_absent: absent ? absent[1] : null, archives: Number(fin[1]), gardes: Number(fin[2]) };
}
