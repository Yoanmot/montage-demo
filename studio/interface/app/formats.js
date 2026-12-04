// Les formats de contenu et leur plateforme (03/12/2026, repères de format) : le nom, l'icône dessinée à côté du titre
// d'une carte, et la plateforme qui donne le fond de la carte (Instagram : le dégradé d'Instagram ; YouTube : le rouge).
// Module pur, sans page : le serveur peut l'importer pour ses tests.
//
// Les formats d'un client (04/12/2026) : la clé `formats` de son fichier (studio/clients/<id>.json), posée par le serveur
// sur <html data-formats>. Sans cette clé, les formats `actif` ci-dessous (reel et carrousel : Romain ne change pas).
// Un format du client a son onglet en haut de l'arborescence ; ses cartes prennent son icône et le fond de sa
// plateforme. Un format absent n'a pas d'onglet (pas de bouton qui ne mène à rien).

export const FORMATS = [
  { id: "reel", nom: "Reels", un: "reel", plateforme: "instagram", actif: true },
  { id: "carrousel", nom: "Carrousels", un: "carrousel", plateforme: "instagram", actif: true },
  { id: "story", nom: "Stories", un: "story", plateforme: "instagram", actif: false },
  { id: "youtube", nom: "YouTube", un: "vidéo YouTube", plateforme: "youtube", actif: false },
];

export const IDS_FORMATS = FORMATS.map((f) => f.id);
// La liste écrite d'un client : les formats connus seulement, dans l'ordre de FORMATS ; vide ou absente = null (défaut).
export function formatsDuClient(liste) {
  if (!Array.isArray(liste)) return null;
  const r = FORMATS.filter((f) => liste.includes(f.id)).map((f) => f.id);
  return r.length ? r : null;
}
const formatsDeLaPage = () => globalThis.document?.documentElement?.dataset?.formats || "";
// Les formats actifs : ceux du client (liste, ou la page), sinon ceux marqués `actif`.
export function formatsActifs(ids = formatsDeLaPage()) {
  const l = formatsDuClient(Array.isArray(ids) ? ids : String(ids || "").split(",").filter(Boolean));
  return l ? FORMATS.filter((f) => l.includes(f.id)) : FORMATS.filter((f) => f.actif);
}
export const infoFormat = (id) => FORMATS.find((f) => f.id === id) || FORMATS[0];
// La plateforme d'un contenu : la sienne si elle est écrite, sinon celle de son format.
export const plateformeDe = (c) => c?.plateforme || infoFormat(c?.format).plateforme;
// Un format filmé (reel, vidéo YouTube) : il a des rushs, un montage, une vidéo montée. Le reste (carrousel, story) se
// met en page.
export const estVideo = (format) => format !== "carrousel" && format !== "story";

// Icônes en 16 x 16, angles vifs, une par format : clap de Reels, pile de cartes, anneau de story segmenté, bouton lecture.
const DESSINS = {
  reel: '<rect x="1.75" y="1.75" width="12.5" height="12.5" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M1.9 5.6h12.2M5.2 1.9l1.9 3.6M9.4 1.9l1.9 3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.6 7.6v4.4l3.7-2.2z" fill="currentColor"/>',
  carrousel: '<rect x="1.5" y="3.5" width="9" height="11" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 1.5h7.4a2 2 0 0 1 2 2v8.6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  story: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="5.6 2.5" transform="rotate(-80 8 8)"/><circle cx="8" cy="8" r="2.3" fill="currentColor"/>',
  youtube: '<path d="M6.2 4.9v6.2L11.4 8z" fill="currentColor"/>',
};
// Un jeu de dessins propre à un thème de client (03/12/2026, maquette R4 de Romain) : plus pleins et plus épais, à la
// graisse de ses titres (cadre et lecture pour le reel, pile de slides pleine pour le carrousel). Un format absent du jeu
// garde le dessin commun ; un thème sans jeu garde tout.
const DESSINS_THEME = {
  romain: {
    reel: '<rect x="1.8" y="1.8" width="12.4" height="12.4" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M6.3 5.1v5.8l4.8-2.9z" fill="currentColor"/>',
    carrousel: '<rect x="1.4" y="4.2" width="9.4" height="10.4" rx="1.6" fill="currentColor"/><path d="M5 1.8h7.4a1.8 1.8 0 0 1 1.8 1.8v8.2" fill="none" stroke="currentColor" stroke-width="1.9"/>',
  },
};
// Le thème de la page : celui que le serveur pose sur <html data-theme-client>. Hors page (tests), aucun.
const themeDeLaPage = () => globalThis.document?.documentElement?.dataset?.themeClient || "";
export function svgFormat(id, taille = 14, theme = themeDeLaPage()) {
  const dessin = DESSINS_THEME[theme]?.[id] || DESSINS[id] || DESSINS.reel;
  return `<svg class="ico-format" width="${taille}" height="${taille}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${dessin}</svg>`;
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
