// Les plateformes « bientôt » (05/12/2026, demande de Romain) : à côté d'Instagram et TikTok, là où l'on choisit où part
// un contenu, une plateforme pas encore branchée (LinkedIn chez Romain), grisée, avec « bientôt » et une phrase au survol
// ou au focus. Ce n'est ni une case ni un bouton : rien à cocher, rien n'est envoyé. Au clavier, elle prend le focus pour
// montrer sa phrase ; un lecteur d'écran l'annonce « pas encore disponible », avec la phrase en description.
// La liste vient du serveur (`plateformes_bientot` dans la configuration de /api/etat, réglage du fichier du client).
import { el } from "./outils.js";

const PHRASES = {
  linkedin: "Ta demande est notée. LinkedIn arrivera ici dès que tu auras un compte LinkedIn et qu'il sera relié à ton studio.",
};
let numero = 0;

export function phraseBientot(p) {
  return PHRASES[p.id] || `${p.nom} arrivera ici dès qu'il sera relié à ton studio.`;
}

// Une plateforme « bientôt ». `petite` : la taille des bascules du bloc « pour les N ».
export function pastilleBientot(p, { petite = false } = {}) {
  const id = `bientot-${p.id}-${++numero}`;
  const n = el("span", { class: `bientot${petite ? " bientot-petite" : ""}`, tabindex: "0", "aria-describedby": id, dataset: { bientot: p.id } },
    // Les espaces entre les morceaux : rien à l'écran (boîte flexible), mais un lecteur d'écran lit « LinkedIn bientôt ».
    el("span", { class: "bientot-nom" }, p.nom), " ",
    el("span", { class: "bientot-mot" }, "bientôt"),
    el("span", { class: "visuel-cache" }, ", pas encore disponible"), " ",
    el("span", { class: "bientot-bulle", role: "tooltip", id }, phraseBientot(p)));
  // Échap cache la phrase ; un deuxième Échap fait ce qu'il fait d'habitude (fermer la fenêtre des filtres, par exemple).
  n.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || n.classList.contains("bientot-tu")) return;
    e.preventDefault(); e.stopPropagation(); n.classList.add("bientot-tu");
  });
  n.addEventListener("blur", () => n.classList.remove("bientot-tu"));
  n.addEventListener("mouseleave", () => n.classList.remove("bientot-tu"));
  return n;
}

// Toutes celles du client (configuration du studio), ou rien.
export function pastillesBientot(config, opts) {
  const liste = Array.isArray(config?.plateformes_bientot) ? config.plateformes_bientot : [];
  return liste.filter((p) => p && p.id && p.nom).map((p) => pastilleBientot(p, opts));
}
