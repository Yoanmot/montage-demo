// Les versions d'essai d'un reel dans l'interface (test d'accroches, studio de Yoan, 19/12/2026) : le tableau des versions
// dans l'onglet Brief, les accroches et les deux fins dans le plan de tournage, les sélecteurs au-dessus de l'aperçu.
// Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (lot C). Styles dans versions.css.
//
// Lot 0 (fondations) : sans effet. vue.js n'appelle ces fonctions que quand les données existent (`d.brief.versions`,
// `prise.essais`, `d.versions`) ; les signatures ne changent pas sans la session principale.

// Onglet Brief : remplit `zone` (un div vide posé à la place du choix d'accroche) avec les versions du brief (d.brief.versions).
export function monterBriefVersions(zone, d) {}

// Plan de tournage : remplit `zone` (un div vide posé sous le texte de la face) avec les accroches à dire à la suite et
// les deux fins (prise.essais, contrat 2.3).
export function monterTournageVersions(zone, prise) {}

// Aperçu du montage : pose les sélecteurs (accroche, fin) sur le lecteur `apercu` (instance d'Apercu) et règle la
// lecture des plages de la sélection (d.versions).
export function selecteursApercu(apercu, d) {}
