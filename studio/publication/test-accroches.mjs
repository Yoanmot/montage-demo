// Le test d'accroches au moment de programmer (studio de Yoan, 19/12/2026) : l'élément de test du récapitulatif et
// l'envoi des essais par `zernio.py essais`. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md
// (sections 2.9 et 4, lot D).
//
// Lot 0 (fondations) : stubs sans effet. Le lot D les remplit et les appelle depuis publication.mjs (verifierUn,
// confirmer) ; les signatures ne changent pas sans la session principale.

// Ajoute à l'élément du récapitulatif d'un contenu à versions son champ `test` ({ possible, raison, choix, jour,
// versions }). el : l'élément tel que verifierUn le rend ; demande : ce que l'interface a demandé pour ce contenu ;
// config : la config de la publication. Rend l'élément (inchangé hors test).
export function elementTest(el, demande, config) {
  return el;
}

// Au clic de confirmation : envoie le test (choix « test ») ou rend la main au chemin habituel (choix « normal »).
// choix : `tests[slug]` du clic ({ choix, jour, legendes }) ; opts : ceux de confirmer (executer, maintenant...).
// Rend le résultat du test pour ce contenu, ou `null` quand le chemin habituel s'applique.
export async function confirmerTest(el, choix, config, opts) {
  return null;
}
