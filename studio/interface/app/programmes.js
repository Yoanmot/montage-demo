// Ce qui est programmé, rangé à part (studio de Yoan, 30/11/2026 ; réglage `planning_programmes` du fichier du client,
// faux chez Romain : chez lui rien ne change). Deux usages, sans DOM pour être testés seuls :
//   - les sections de l'arborescence de gauche : « Programmé » entre « En cours » et « Publiés » ;
//   - le planning de « Poster » : aujourd'hui puis les 6 jours suivants, chaque contenu sur son jour.
// L'état « programmé » vient du serveur (stade `programme`, lu dans le registre des publications) et le quand de
// `publication_quand` ("AAAA-MM-JJ HH:MM", heure de Zurich, le même fuseau que Paris). Rien n'est deviné ici.

// Pas d'import de outils.js (il lit la page au chargement) : ses deux calculs de jour sont refaits ici, à l'identique.
const FUSEAU = "Europe/Zurich"; // mêmes heures que Paris (été comme hiver) ; le serveur écrit le quand dans ce fuseau
const fJour = new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" });

// Le jour (AAAA-MM-JJ) à Zurich d'un instant : après minuit à Paris, c'est déjà le jour suivant.
export function jourDe(date = new Date()) { return fJour.format(date); }

// Jour + n, calculé à midi UTC (aucun changement d'heure ne fait sauter ou doubler un jour).
export function plusJours(jour, n) {
  const [a, m, d] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n, 12)).toISOString().slice(0, 10);
}

export const JOURS_PLANNING = 7;

// Les sections de l'arborescence, dans l'ordre. `aPart` : le client range ce qui est programmé à part.
// `declinaisons` : le client reçoit les déclinaisons de ce qui marche (studio de Yoan, 04/12/2026) ; elles ont leur
// dossier entre « Idées proposées » et « En cours », fermé au départ, avec la pastille des nouvelles pas encore vues.
export function groupesArbre(aPart = false, declinaisons = false) {
  const enCours = (c) => c.slug && !["publie", "abandonne"].includes(c.stade) && !(aPart && c.stade === "programme");
  const estDeclinaison = (c) => declinaisons && c.stade === "proposee" && Boolean(c.declinaison);
  return [
    { id: "proposees", titre: "Idées proposées", ok: (c) => c.stade === "proposee" && !estDeclinaison(c), vide: "Demande « fais-moi 10 idées » dans le chat : chaque idée arrive ici dans son dossier." },
    ...(declinaisons ? [{ id: "declinaisons", titre: "Déclinaisons", ok: estDeclinaison, ferme: true, toujours: true, nouvelles: true,
      vide: "Chaque lundi, ce qui a le mieux marché il y a une à deux semaines revient ici, décliné. Rien au-dessus de ta normale : rien cette semaine." }] : []),
    { id: "en-cours", titre: "En cours", ok: enCours, tags: true },
    ...(aPart ? [{ id: "programmes", titre: "Programmé", ok: (c) => c.stade === "programme", quand: true, toujours: true,
      vide: "Ce que tu programmes dans « Poster » arrive ici, puis passe dans « Publiés » une fois sorti." }] : []),
    { id: "publies", titre: "Publiés", ok: (c) => c.stade === "publie", ferme: true },
    { id: "cote", titre: "Mis de côté", ok: (c) => ["abandonne", "de_cote"].includes(c.stade), ferme: true },
  ];
}

const QUAND_RE = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/;

// "AAAA-MM-JJ HH:MM" -> { jour, heure: "18 h 30" } ; null si illisible.
export function lireQuand(q) {
  const m = QUAND_RE.exec(String(q || ""));
  if (!m) return null;
  return { jour: m[1], heure: m[2] ? `${Number(m[2])} h ${m[3]}`.replace(/ h 00$/, " h") : null };
}

// Le planning : `jours` (aujourd'hui en premier, puis les suivants), chacun avec ses contenus par heure ; `avant` (jour
// déjà passé, Instagram n'a pas encore confirmé la sortie) ; `plusTard` (au-delà des 7 jours, puis sans date lisible).
export function planning(cartes, auj = jourDe(), n = JOURS_PLANNING) {
  const jours = Array.from({ length: n }, (_, i) => ({ jour: plusJours(auj, i), contenus: [] }));
  const index = new Map(jours.map((j) => [j.jour, j]));
  const fin = jours[jours.length - 1].jour;
  const avant = [], plusTard = [], sansDate = [];
  const progs = [...cartes].filter((c) => c.stade === "programme")
    .sort((a, b) => String(a.publication_quand || "~").localeCompare(String(b.publication_quand || "~")) || String(a.titre).localeCompare(String(b.titre), "fr"));
  for (const c of progs) {
    const q = lireQuand(c.publication_quand);
    if (!q) sansDate.push(c);
    else if (index.has(q.jour)) index.get(q.jour).contenus.push(c);
    else if (q.jour < auj) avant.push(c);
    else if (q.jour > fin) plusTard.push(c);
  }
  return { jours, avant, plusTard: [...plusTard, ...sansDate], total: progs.length };
}
