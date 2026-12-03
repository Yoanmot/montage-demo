// Les formats de contenu et leur plateforme (03/12/2026, repères de format) : le nom, l'icône dessinée à côté du titre
// d'une carte, et la plateforme qui donne le fond de la carte (Instagram : le dégradé d'Instagram ; YouTube : le rouge).
// Module pur, sans page : le serveur peut l'importer pour ses tests.
//
// Ajouter un format : passer `actif` à vrai. Son onglet apparaît en haut de l'arborescence, ses cartes prennent son
// icône et le fond de sa plateforme. Un format inactif n'a pas d'onglet (pas de bouton qui ne mène à rien).

export const FORMATS = [
  { id: "reel", nom: "Reels", un: "reel", plateforme: "instagram", actif: true },
  { id: "carrousel", nom: "Carrousels", un: "carrousel", plateforme: "instagram", actif: true },
  { id: "story", nom: "Stories", un: "story", plateforme: "instagram", actif: false },
  { id: "youtube", nom: "YouTube", un: "vidéo YouTube", plateforme: "youtube", actif: false },
];

export const formatsActifs = () => FORMATS.filter((f) => f.actif);
export const infoFormat = (id) => FORMATS.find((f) => f.id === id) || FORMATS[0];
// La plateforme d'un contenu : la sienne si elle est écrite, sinon celle de son format.
export const plateformeDe = (c) => c?.plateforme || infoFormat(c?.format).plateforme;

// Icônes en 16 x 16, angles vifs, une par format : clap de Reels, pile de cartes, anneau de story segmenté, bouton lecture.
const DESSINS = {
  reel: '<rect x="1.75" y="1.75" width="12.5" height="12.5" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M1.9 5.6h12.2M5.2 1.9l1.9 3.6M9.4 1.9l1.9 3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.6 7.6v4.4l3.7-2.2z" fill="currentColor"/>',
  carrousel: '<rect x="1.5" y="3.5" width="9" height="11" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 1.5h7.4a2 2 0 0 1 2 2v8.6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  story: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="5.6 2.5" transform="rotate(-80 8 8)"/><circle cx="8" cy="8" r="2.3" fill="currentColor"/>',
  youtube: '<path d="M6.2 4.9v6.2L11.4 8z" fill="currentColor"/>',
};
export function svgFormat(id, taille = 14) {
  return `<svg class="ico-format" width="${taille}" height="${taille}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${DESSINS[id] || DESSINS.reel}</svg>`;
}

// Le filtre des onglets, en choix multiple (03/12/2026). Vide = « Tout ». Depuis « Tout », un clic sur un format l'isole
// (sinon il faudrait en éteindre trois pour en voir un) ; ensuite chaque clic allume ou éteint ; tout éteint, ou tout
// allumé, revient à « Tout ».
export function basculerFormat(choisis, id, tous = formatsActifs().map((f) => f.id)) {
  if (id === "tous") return new Set();
  const r = new Set(choisis);
  if (!r.size) return new Set([id]);
  if (r.has(id)) r.delete(id); else r.add(id);
  return r.size === 0 || tous.every((x) => r.has(x)) ? new Set() : r;
}
