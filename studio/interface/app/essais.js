// Le test d'accroches dans l'interface (studio de Yoan, 19/12/2026) : les vidéos d'essai finales à regarder, le test
// programmé, ses relevés et son verdict (onglet du contenu), et le bloc du test dans la page « Poster ».
// Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (lot D).
//
// Lot 0 (fondations) : sans effet. Les signatures ne changent pas sans la session principale.

// Onglet Montage du contenu : remplit `zone` (un div vide, posé seulement quand d.versions ou d.test_accroches existe).
// studio : l'appli (api, config, selectionner...).
export function monterEssais(zone, d, studio) {}

// Page « Poster » : le bloc d'un test d'accroches (carte « Test d'accroches · <titre> »), ou null.
export function blocTestPoster(e) {
  return null;
}
