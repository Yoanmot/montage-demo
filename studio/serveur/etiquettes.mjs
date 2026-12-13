// Les étiquettes des contenus (studio de Yoan, 13/12/2026 ; réglage « etiquettes » du fichier du client, absent chez
// Romain et chez le témoin). Une étiquette par contenu, texte court choisi par le client (« trend », « valeur »), pour
// s'y retrouver entre ses idées et filtrer l'arborescence.
//
// État local écrit par le serveur, jamais par le modèle : STUDIO_HOME/etiquettes.json
//   { version: 1, etiquettes: { "<cle>": "trend" } }
// Clé = le slug du contenu, ou « p:<proposition_id> » tant que l'idée n'est pas gardée. Quand l'idée devient un contenu
// (sa carte a un slug et garde son proposition_id, lu dans etat.json « proposition »), l'étiquette suit : lue par slug,
// sinon par « p:<id> », et la clé passe au slug dès le prochain passage (écriture atomique). Rien dans le dépôt du head
// of content.
import path from "node:path";
import { lireJson, ecrireJson } from "./outils.mjs";
import { nettoyerEtiquette } from "../interface/app/etiquettes.js";

export { nettoyerEtiquette };

export function etiquettesActives(config) {
  return config?.client?.etiquettes === true;
}

function fichier(config) { return path.join(config.home, "etiquettes.json"); }

export function lireEtiquettes(config) {
  const v = lireJson(fichier(config), null);
  const r = {};
  for (const [k, e] of Object.entries(v?.etiquettes || {})) {
    const t = nettoyerEtiquette(e);
    if (t && typeof k === "string") r[k] = t;
  }
  return r;
}

function ecrire(config, table) {
  ecrireJson(fichier(config), { version: 1, etiquettes: table });
}

// Pose l'étiquette de chaque carte (champ « etiquette », absent sans étiquette) et fait suivre celle d'une idée devenue
// contenu (clé « p:<id> » -> slug). Écrit le fichier seulement s'il a changé. Rend la table.
export function appliquerEtiquettes(config, cartes) {
  const table = lireEtiquettes(config);
  let change = false;
  for (const c of cartes) {
    const kp = c.proposition_id ? `p:${c.proposition_id}` : null;
    if (c.slug && kp && table[kp] !== undefined) {
      if (table[c.slug] === undefined) table[c.slug] = table[kp];
      delete table[kp];
      change = true;
    }
    const e = c.slug ? table[c.slug] : kp ? table[kp] : undefined;
    if (e) c.etiquette = e; else delete c.etiquette;
  }
  if (change) ecrire(config, table);
  return table;
}

// Les étiquettes portées par les cartes, dans l'ordre alphabétique (pour proposer celles qui existent déjà ; un ordre
// stable : les boutons ne changent pas de place quand on en pose une).
export function etiquettesConnues(cartes) {
  const r = new Set();
  for (const c of cartes) if (c.etiquette) r.add(c.etiquette);
  return [...r].sort((a, b) => a.localeCompare(b, "fr"));
}

// Pose (texte) ou retire (vide) l'étiquette d'une carte. Une étiquette qui ne diffère d'une existante que par les
// majuscules reprend l'écriture existante (« Trend » et « trend » ne font pas deux filtres). Rend l'étiquette posée ou null.
export function poserEtiquette(config, carte, texte, connues = []) {
  let e = nettoyerEtiquette(texte);
  if (e) e = connues.find((x) => x.toLocaleLowerCase("fr") === e.toLocaleLowerCase("fr")) || e;
  const table = lireEtiquettes(config);
  const kp = carte.proposition_id ? `p:${carte.proposition_id}` : null;
  const k = carte.slug || kp;
  if (carte.slug && kp) delete table[kp];
  if (e) table[k] = e; else delete table[k];
  ecrire(config, table);
  return e || null;
}
