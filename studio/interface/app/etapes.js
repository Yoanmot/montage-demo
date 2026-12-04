// Les étapes d'un contenu, par format (lot 10) : une seule définition pour la barre en tirets de l'arborescence et pour
// « Tes contenus » de la vue d'ensemble (même découpage, même ordre). Module pur, sans page : le serveur le teste.
import { formatsActifs } from "./formats.js";

// De la première étape à « publié », comme la barre de l'arborescence (lot 12).
export const ETAPES = {
  reel: ["gardee", "script_ecrit", "valide", "tournage_prevu", "rushs_recus", "planche", "monte", "programme", "publie"],
  carrousel: ["gardee", "script_ecrit", "valide", "mis_en_page", "programme", "publie"],
  // Une vidéo YouTube (04/12/2026) suit le chemin du reel ; son brief est facultatif (vlog tourné au fil de l'eau).
  youtube: ["gardee", "script_ecrit", "valide", "tournage_prevu", "rushs_recus", "planche", "monte", "programme", "publie"],
};

// Ce que dit chaque étape dans « Tes contenus » : ce qui reste à faire, ou ce qui est fait.
export const NOMS = {
  reel: {
    proposee: "idées proposées", gardee: "brief à écrire", script_ecrit: "brief à relire", valide: "brief validé",
    tournage_prevu: "à tourner", rushs_recus: "vidéos à vérifier", planche: "aperçu à valider", monte: "prêts à poster",
    programme: "programmés", publie: "publiés",
  },
  carrousel: {
    proposee: "idées proposées", gardee: "texte à écrire", script_ecrit: "texte à relire", valide: "à mettre en page",
    mis_en_page: "prêts à poster", programme: "programmés", publie: "publiés",
  },
  youtube: {
    proposee: "idées proposées", gardee: "idées gardées", script_ecrit: "brief à relire", valide: "brief validé",
    tournage_prevu: "à tourner", rushs_recus: "vidéos à vérifier", planche: "aperçu à valider", monte: "montées",
    programme: "programmées", publie: "publiées",
  },
};

// La barre de l'arborescence s'arrête à « prêt à poster » (2026-12-03) : vidéo montée et validée, ou carrousel mis en
// page, la barre est pleine ; programmé et publié la gardent pleine. « Tes contenus » garde toutes les étapes (ETAPES).
const FIN_BARRE = { reel: "monte", carrousel: "mis_en_page", youtube: "monte" };

// L'avancement d'un dossier dans la barre de l'arborescence : index de son étape (ou -1) et nombre d'étapes.
export function position(c) {
  const format = ETAPES[c.format] ? c.format : "reel";
  const e = ETAPES[format];
  const barre = e.slice(0, e.indexOf(FIN_BARRE[format]) + 1);
  const n = barre.length;
  const i = barre.indexOf(c.stade);
  if (i >= 0) return { i, n };
  return { i: e.includes(c.stade) ? n - 1 : -1, n };
}

// Combien de contenus à chaque étape, format par format (reels d'abord). Les idées proposées ouvrent la ligne : c'est
// l'étape d'avant le dossier. Ce qui est mis de côté n'est compté nulle part. Les vidéos YouTube ont leur ligne chez un
// client qui a ce format (ou dès qu'il en a une).
export function comptesParFormat(cartes, actifs = formatsActifs().map((f) => f.id)) {
  const r = [];
  const formatDe = (c) => (ETAPES[c.format] ? c.format : "reel");
  const formats = ["reel", "carrousel", ...(actifs.includes("youtube") || [...cartes].some((c) => c.format === "youtube") ? ["youtube"] : [])];
  for (const format of formats) {
    const ici = [...cartes].filter((c) => formatDe(c) === format);
    const etapes = ["proposee", ...ETAPES[format]].map((stade) => ({
      stade, nom: NOMS[format][stade], n: ici.filter((c) => c.stade === stade).length,
    }));
    r.push({ format, titre: { reel: "Reels", carrousel: "Carrousels", youtube: "YouTube" }[format], total: etapes.reduce((s, x) => s + x.n, 0), etapes });
  }
  return r;
}
