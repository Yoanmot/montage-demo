// Le stade d'une carte (contrat, section 6). Fonction PURE : aucune lecture de disque ici.
// Les entrées sont un instantané fabriqué par lecture.mjs à partir des fichiers ; l'état ne repose
// jamais sur la mémoire du modèle.
//
// stade(contenu, fichiers, etatLocal) -> { stade, activite, a_toi }
//
// contenu : { slug, format: "reel" | "carrousel" | "youtube" (suit le chemin du reel), etat: <etat.json> | null,
//             proposition?: { id, statut } }            (proposition seule : pas de slug)
// fichiers : {
//   dossier: bool,                 contenus/<slug>/ existe
//   script: "sha256:..." | null,   empreinte actuelle de contenus/<slug>/script.md
//   brouillon: "sha256:..." | null, empreinte de contenus/<slug>/carrousel.md (carrousel)
//   a_rendre: "sha256:..." | null, empreinte de a-rendre/carrousels/<slug>.md
//   rendu: "sha256:..." | null,    empreinte de rendus/carrousels/<slug>.md
//   registre_rendu: { empreinte } | null,   rendus/registre.json carrousels[slug]
//   publication: { statut, prevu_le } | null, publications/registre.json publications[slug]
//   face: [noms],                  entrées de MEDIA/<slug>/face/
//   planche: bool,                 un face/*-montage/apercu/apercu.json (ou, avant le lot 8, planche/planche.png) existe
//   retouche: bool,                l'aperçu est plus récent que la vidéo fabriquée (corrections à valider, 01/12)
//   essais_faits: bool,            (test d'accroches, 19/12) toutes les versions d'essai sont fabriquées et à jour
//   tournage: bool,                le slug est dans un tournages/*.json
//   essais: { statut } | null,     (test d'accroches, 22/12) publications/essais/<slug>.json, client qui a le test seulement
// }
// etatLocal : { actions: [Action], actives: [chat_id], maintenant: Date }
import { EXT_VIDEO, lireDate } from "./outils.mjs";
import { listePlateformes } from "../publication/plateformes.mjs";
import path from "node:path";

export const LIBELLES = {
  proposee: "idée proposée",
  gardee: "brief à écrire",
  script_ecrit: "brief à relire",
  valide: "brief validé",
  tournage_prevu: "à tourner",
  rushs_recus: "rushs reçus",
  planche: "aperçu à valider",
  monte: "monté",
  mis_en_page: "mis en page",
  programme: "programmé",
  publie: "publié",
  abandonne: "mis de côté",
  refusee: "refusée",
  de_cote: "mise de côté",
};

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

// Un programmé dont l'heure est passée et qu'Instagram n'a pas encore confirmé.
export function sortieAConfirmer(publication, maintenant = new Date()) {
  if (publication?.statut !== "programmé") return false;
  const d = lireDate(publication.prevu_le);
  return Boolean(d && d.getTime() <= maintenant.getTime());
}

// Les statuts d'un fichier d'essais (test d'accroches) où le reel est parti en test : programmé tant que ses essais
// tournent ; au verdict, il redevient prêt à poster (la gagnante en reel normal).
export const ESSAIS_EN_COURS = ["programme", "en_test", "releve"];

export function libelle(stade, format, publication, essais = null) {
  if (stade === "valide" && format === "carrousel") return "à mettre en page";
  // Test d'accroches (22/12/2026) : programmé par ses essais, sans post normal au registre.
  if (stade === "programme" && !publication && ESSAIS_EN_COURS.includes(essais?.statut)) return essais.statut === "programme" ? "reel d'essai programmé" : "reel d'essai en cours";
  // Une vidéo YouTube gardée n'attend pas forcément un brief (vlog tourné au fil de l'eau, 04/12/2026).
  if (stade === "gardee" && format === "youtube") return "idée gardée";
  if (publication?.statut === "failed" && ["monte", "mis_en_page"].includes(stade)) return `refusé par ${format === "youtube" ? "YouTube" : "Instagram"}`;
  if (stade === "programme" && sortieAConfirmer(publication)) return "sortie à confirmer";
  // Lot 13 : parti sur une plateforme, refusé sur l'autre ; la carte dit lequel et propose de réessayer.
  const pl = listePlateformes(publication);
  const refusees = pl.filter((x) => x.statut === "failed");
  if (["publie", "programme"].includes(stade) && refusees.length && refusees.length < pl.length) {
    return `${stade === "publie" ? "publié" : "programmé"}, refusé sur ${refusees.map((x) => x.nom).join(" et ")}`;
  }
  if (stade === "programme" && publication?.prevu_le) {
    const d = lireDate(publication.prevu_le);
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(publication.prevu_le));
    if (d && m) return `programmé ${JOURS[new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`).getUTCDay()].slice(0, 3)}. ${m[3]}/${m[2]}`;
  }
  return LIBELLES[stade] || stade;
}

export function estMonte(nom) {
  return /-monte(-\d+)?\.mp4$/i.test(nom);
}

export function estOriginale(nom) {
  const ext = path.extname(nom).toLowerCase();
  if (!EXT_VIDEO.has(ext)) return false;
  const base = nom.slice(0, -ext.length);
  return !/-monte(-\d+)?$/i.test(base) && !/-coupe/i.test(base) && !nom.startsWith(".");
}

function stadePublication(pub, maintenant) {
  if (!pub) return null;
  if (pub.statut === "publié") return "publie";
  // Parti tout de suite, Instagram le prépare encore (« envoyé », ou l'état brut de Zernio d'avant le
  // 2026-11-19 comme « publishing ») : déjà posté, on ne le propose plus à la publication.
  if (pub.statut === "envoyé" || ["pending", "processing", "uploading", "publishing", "partial", "published"].includes(pub.statut)) return "publie";
  // Programmé : il reste « programmé » jusqu'à ce que le studio ait relu chez Zernio qu'Instagram l'a sorti (lot 12).
  // Avant, il passait « publié » à l'heure prévue sans vérification, même si Instagram l'avait refusé.
  if (pub.statut === "programmé") return "programme";
  // Refusé par Instagram (« failed ») : le contenu revient à son stade d'avant, prêt à être reprogrammé.
  return null;
}

function stadeReel(c, f, maintenant) {
  if (c.etat?.refuse) return "abandonne";
  const pub = stadePublication(f.publication, maintenant);
  if (pub) return pub;
  // Test d'accroches (22/12/2026, « le statut est resté en monté ») : ses essais sont programmés ou en cours. Le test vit
  // dans le fichier des essais, pas dans le registre des publications.
  if (ESSAIS_EN_COURS.includes(f.essais?.statut)) return "programme";
  const face = f.face || [];
  // Des corrections préparées après la fabrication : l'aperçu redevient à valider, la vidéo d'avant n'est plus « prête ».
  if (face.some(estMonte) && f.retouche) return "planche";
  if (face.some(estMonte)) return "monte";
  // Test d'accroches (19/12/2026) : les essais faits et à jour, le contenu est prêt à poster même si la version normale
  // attend encore sa fabrication.
  if (f.essais_faits) return "monte";
  if (f.planche) return "planche";
  if (face.some(estOriginale)) return "rushs_recus";
  if (f.tournage) return "tournage_prevu";
  if (c.etat?.valide?.empreinte && f.script && c.etat.valide.empreinte === f.script) return "valide";
  if (f.script) return "script_ecrit";
  if (f.dossier) return "gardee";
  return null;
}

function stadeCarrousel(c, f, maintenant) {
  if (c.etat?.refuse) return "abandonne";
  const pub = stadePublication(f.publication, maintenant);
  if (pub) return pub;
  // Brouillon retouché après validation : à relire, même s'il était mis en page.
  const valideAvant = c.etat?.valide?.empreinte;
  if (valideAvant && f.brouillon && f.brouillon !== valideAvant) return "script_ecrit";
  if (f.registre_rendu?.empreinte && f.rendu && f.registre_rendu.empreinte === f.rendu && !f.a_rendre) {
    return "mis_en_page";
  }
  // Même texte de référence que `etat.py` (texte_du_contenu) : le brouillon, sinon (carrousel
  // d'avant le studio) a-rendre/, sinon rendus/.
  const valide = c.etat?.valide?.empreinte;
  const reference = f.brouillon || f.a_rendre || f.rendu || null;
  if (valide && reference && valide === reference) return "valide";
  // Brouillon écrit (contrat, section 4) ; un ancien carrousel sans brouillon compte par son texte.
  if (f.brouillon || f.a_rendre || f.rendu) return "script_ecrit";
  if (f.dossier) return "gardee";
  return null;
}

function concerne(action, slug) {
  return action.slug === slug || (Array.isArray(action.slugs) && action.slugs.includes(slug));
}

export function superposition(slug, etatLocal = {}) {
  const actions = (etatLocal.actions || []).filter((a) => concerne(a, slug));
  const actives = new Set(etatLocal.actives || []);
  const chatActif = actives.has(`${slug}:hoc`) || actives.has(`${slug}:monteur`);
  let activite = null;
  if (chatActif || actions.some((a) => a.statut === "en_cours")) activite = "en_cours";
  else if (actions.some((a) => a.statut === "en_file")) activite = "en_file";
  const derniere = actions[actions.length - 1];
  if (!activite && derniere?.statut === "erreur") activite = "erreur";
  const a_toi = activite !== "en_cours" && derniere?.statut === "a_toi";
  if (activite === "erreur") return { activite, a_toi, erreur_message: derniere.erreur || null };
  return { activite, a_toi };
}

export function stade(contenu, fichiers = {}, etatLocal = {}) {
  const maintenant = etatLocal.maintenant || new Date();
  if (!contenu.slug) {
    const st = contenu.proposition?.statut;
    const s = st === "refusee" ? "refusee" : st === "de_cote" ? "de_cote" : "proposee";
    return { stade: s, activite: null, a_toi: false };
  }
  const s = contenu.format === "carrousel"
    ? stadeCarrousel(contenu, fichiers, maintenant)
    : stadeReel(contenu, fichiers, maintenant);
  return { stade: s || "gardee", ...superposition(contenu.slug, etatLocal) };
}
