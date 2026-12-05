// La page « Poster » en calendrier (direction A, studio de Yoan, 04/12/2026 ; réglage `poster_calendrier` du fichier du
// client, faux chez Romain et chez le témoin : chez eux l'ancienne page reste, et ces routes répondent 404).
// Les filtres choisis dans la fenêtre « Filtres » s'écrivent ici, dans l'état du studio (STUDIO_HOME/poster-filtres.json),
// et redeviennent le défaut à chaque ouverture, quel que soit le navigateur. Le format est celui de calendrier.js.
import path from "node:path";
import { lireJson, ecrireJson, isoZurich } from "./outils.mjs";
import { normaliserFiltres, filtresParDefaut } from "../interface/app/calendrier.js";
import { formatsDuClient } from "../interface/app/formats.js";

export const posterCalendrierActif = (config) => config?.client?.poster_calendrier === true;

// Les plateformes « bientôt » (05/12/2026, demande de Romain) : montrées grisées là où l'on choisit où part un contenu,
// jamais choisissables ni envoyées. Réglage `plateformes_bientot` du fichier du client (Romain : LinkedIn ; Yoan et le
// témoin : aucune). Seules les plateformes connues ici passent.
const BIENTOT = { linkedin: "LinkedIn" };
export const plateformesBientot = (config) => (Array.isArray(config?.client?.plateformes_bientot) ? config.client.plateformes_bientot : [])
  .filter((id, i, l) => Object.hasOwn(BIENTOT, id) && l.indexOf(id) === i).map((id) => ({ id, nom: BIENTOT[id] }));
const fichier = (config) => path.join(config.home, "poster-filtres.json");
const formats = (config) => formatsDuClient(config?.client?.formats) || ["reel", "carrousel"];

export function lireFiltres(config) {
  const x = lireJson(fichier(config), null);
  return x?.filtres ? normaliserFiltres(x.filtres, { formats: formats(config) }) : filtresParDefaut();
}

export function ecrireFiltres(config, brut) {
  const f = normaliserFiltres(brut, { formats: formats(config) });
  ecrireJson(fichier(config), { version: 1, filtres: f, maj: isoZurich() });
  return f;
}
