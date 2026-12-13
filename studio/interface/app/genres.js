// Comment un reel se tourne (2026-11-20, champ `genre` des cartes) : les mots que l'interface montre. Module pur,
// importé aussi par les tests du serveur. Sans genre : face caméra.
export function nomFormat(c) {
  if (c?.format === "youtube") return "Vidéo YouTube";
  if (c?.format !== "reel") return "Carrousel";
  if (c.genre === "plans-texte") return "Reel, texte à l'écran";
  if (c.genre === "plans-voix") return "Reel, avec ta voix";
  return "Reel";
}

// Le rôle d'une vidéo rangée (vue Montage). Un reel sans parole range son plan principal comme sa vidéo du reel ;
// un reel en voix off range sa voix là où irait la face caméra.
export function nomRole(type, genre = null) {
  if (type === "face" && genre === "plans-texte") return "Vidéo du reel";
  if (type === "face" && genre === "plans-voix") return "Ta voix";
  return { face: "Face caméra", "b-roll": "Plan en plus", photo: "Photo", ecran: "Écran" }[type] || "";
}

// Ce qu'on coche dans la Galerie avant le montage, selon la façon de tourner (Yoan, 13/12/2026 : un reel en plans avec
// texte à l'écran n'a ni face caméra ni écran).
export function aCocher(genre, ecran = false) {
  if (genre === "plans-texte") return "coche tes plans et tes photos";
  if (genre === "plans-voix") return "coche ta voix et tes plans";
  return `coche ta face caméra${ecran ? ", ton écran" : ""} et tes plans`;
}
