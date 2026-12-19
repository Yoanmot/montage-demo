// Les versions d'essai d'un reel (test d'accroches, studio de Yoan, 19/12/2026) côté serveur : état déduit des fichiers
// (`versions-brief.json`, `versions-tournees.json`, `versions/versions.json`, vues), routes de l'aperçu à sélecteurs et de
// la fabrication, portée d'une note de l'aperçu. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md
// (sections 2.4 à 2.8 et 2.10).
//
// Lot 0 (fondations) : stubs branchés, sans effet. Le lot C les remplit ; les signatures ne changent pas sans la
// session principale.

// `CarteDetail.versions` (contrat, section 2.10) : `null` hors test d'accroches (et toujours chez un client sans le
// réglage : la clé n'est alors pas posée dans le détail de la carte).
export function versionsDe(config, slug) {
  return null;
}

// Routes des versions (lot C) : appelée dans la route des cartes de serveur.mjs, avant `routesTest`. Rend `true` quand
// elle a répondu, `false` sinon (la route suit son chemin habituel).
// ctx : { config, env, file, pont, journal, diffuser, rafraichir, outilClic, avantAction, publication, etatLocal,
// envoyerJson, isoZurich } ; m : méthode ; p : segments après /api/ ; corps : JSON lu ; res : la réponse.
export async function routesVersions(ctx, m, p, corps, res) {
  return false;
}

// Copie de la clé `versions` de `brief.py lire` dans MEDIA/<slug>/face/versions-brief.json (lot C ; seul écrivain : le
// serveur), refaite quand l'empreinte du brief change et à chaque montage lancé.
export function ecrireVersionsBrief(config, slug) {}

// Une note de l'aperçu (route POST /api/cartes/:slug/apercu/notes), appelée avant son écriture dans notes-apercu.json :
// rend la note complétée (`partie`, `versions`, `selection`, contrat 2.7) et `portee`, la phrase ajoutée au message du
// monteur (« Note dans le corps : vaut pour toutes les versions. »), ou `null` hors versions (message inchangé).
export function noteVersions(config, slug, dossier, note) {
  return { note, portee: null };
}
