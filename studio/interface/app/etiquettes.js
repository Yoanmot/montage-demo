// Les étiquettes des contenus (studio de Yoan, 13/12/2026) : une par contenu (« trend », « valeur »), posée par le client,
// écrite par le serveur (serveur/etiquettes.mjs). Le filtre de l'arborescence, sous celui des formats.
// Module pur, sans page : le serveur l'importe (nettoyage) et ses tests aussi.

export const LONGUEUR_ETIQUETTE = 24;

// Un texte court et propre : sans caractère de contrôle, espaces resserrés, 24 caractères au plus ; vide = aucune.
export function nettoyerEtiquette(t) {
  if (typeof t !== "string") return "";
  const propre = t.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim();
  return [...propre].slice(0, LONGUEUR_ETIQUETTE).join("").trim();
}

// Ce qui n'est plus en cours ne fait plus vivre une étiquette dans le filtre : publié, mis de côté.
const FINI = new Set(["publie", "abandonne", "de_cote", "refusee"]);

// Les étiquettes du filtre : celles que porte au moins un contenu en cours, dans l'ordre alphabétique.
export function etiquettesDuFiltre(cartes) {
  const r = new Set();
  for (const c of cartes) if (c?.etiquette && !FINI.has(c.stade)) r.add(c.etiquette);
  return [...r].sort((a, b) => a.localeCompare(b, "fr"));
}

// Même conduite que les formats (formats.js, basculerFormat) : vide = « Tout » ; depuis « Tout », un clic isole ; ensuite
// chaque clic allume ou éteint ; tout éteint, ou tout allumé, revient à « Tout ». id null = « Tout » (une étiquette peut
// s'écrire « tous », elle n'est jamais confondue avec le bouton).
export function basculerEtiquette(choisis, id, toutes) {
  if (id == null) return new Set();
  const r = new Set(choisis);
  if (!r.size) return new Set([id]);
  if (r.has(id)) r.delete(id); else r.add(id);
  return r.size === 0 || toutes.every((x) => r.has(x)) ? new Set() : r;
}

// Une étiquette choisie qui n'existe plus dans le filtre en sort d'elle-même (plus rien d'en cours ne la porte).
export function filtreAJour(choisis, toutes) {
  const r = new Set([...choisis].filter((e) => toutes.includes(e)));
  return r.size === choisis.size ? choisis : r;
}

// Visible avec le filtre : « Tout », ou son étiquette est choisie (un contenu sans étiquette ne se voit qu'avec « Tout »).
export function visibleParEtiquette(c, choisis) {
  return !choisis?.size || (Boolean(c?.etiquette) && choisis.has(c.etiquette));
}
