// Les heures d'un test d'accroches dont chaque essai a son jour et son heure (22/12/2026, demande de Yoan). Module pur, sans
// page : le serveur (état du test, travail périodique, récapitulatif) et l'interface (récapitulatif, Poster) calculent la
// même chose ici.
//
// Règle (logique du lot TH gardée : chaque essai est relevé vers 24 h après sa sortie, et le verdict attend que le dernier
// ait ses 24 h) :
//   - verdict = sortie du dernier essai + 24 h + la marge du réglage (heure du verdict moins le dernier horaire du réglage :
//     17 h 30 moins 17 h, 30 minutes chez Yoan ; 30 minutes si le réglage ne donne pas d'écart positif) ;
//   - gagnante proposée = la première heure « gagnante » du réglage (18 h 30) au moins à l'écart du réglage après le
//     verdict (18 h 30 moins 17 h 30 : 1 h), le jour du verdict, sinon le lendemain.
// Avec les horaires par défaut (5 essais de 9 h à 17 h le même jour), on retombe sur l'ancien calcul : verdict le
// lendemain à 17 h 30, gagnante à 18 h 30.
import { instantZurich, lireQuand, plusJours, FUSEAU } from "./calendrier.js";

const QUAND = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (h) => { const [a, b] = String(h).split(":").map(Number); return a * 60 + b; };

export const estQuand = (q) => QUAND.test(String(q || "")) && instantZurich(q) != null;

// Les écarts tirés du réglage complet (tous ses horaires, pas seulement ceux du test).
export function ecartsReglage(reglage = {}) {
  const hs = (reglage.horaires || []).filter((h) => HEURE.test(h)).sort();
  let v = HEURE.test(reglage.verdict) && hs.length ? minutes(reglage.verdict) - minutes(hs[hs.length - 1]) : 30;
  if (!(v > 0)) v = 30;
  let g = HEURE.test(reglage.gagnante) && HEURE.test(reglage.verdict) ? minutes(reglage.gagnante) - minutes(reglage.verdict) : 60;
  if (!(g > 0)) g = 60;
  return { verdict_apres_min: 24 * 60 + v, gagnante_apres_min: g, gagnante: HEURE.test(reglage.gagnante) ? reglage.gagnante : "18:30" };
}

const fZurich = new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
// Un instant (ms) en « AAAA-MM-JJ HH:MM », heure de Zurich.
export function quandZurich(t) {
  const p = Object.fromEntries(fZurich.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// quands : les « AAAA-MM-JJ HH:MM » des essais ; ecarts : ecartsReglage(). Rend { premier, dernier, jour, verdict,
// gagnante } (« AAAA-MM-JJ HH:MM », jour = jour du premier essai), ou null sans aucun quand lisible.
export function heuresDuTest(quands, ecarts) {
  const ts = (quands || []).filter(estQuand).map(instantZurich);
  if (!ts.length) return null;
  const e = ecarts && Number.isFinite(ecarts.verdict_apres_min) ? ecarts : ecartsReglage({});
  const premier = Math.min(...ts), dernier = Math.max(...ts);
  const v = dernier + e.verdict_apres_min * 60e3;
  const verdict = quandZurich(v);
  let gagnante = `${verdict.slice(0, 10)} ${e.gagnante}`;
  if (instantZurich(gagnante) < v + e.gagnante_apres_min * 60e3) gagnante = `${plusJours(verdict.slice(0, 10), 1)} ${e.gagnante}`;
  const p = quandZurich(premier);
  return { premier: p, dernier: quandZurich(dernier), jour: p.slice(0, 10), verdict, gagnante };
}

// Ce qui empêche un essai de partir à ce quand : illisible, ou dans moins de 10 minutes (même seuil que zernio.py).
export const DELAI_ESSAI_MS = 10 * 60e3;
export function erreurQuandEssai(q, maintenant = Date.now()) {
  if (!estQuand(q)) return "Choisis le jour et l'heure de cette version.";
  if (instantZurich(q) < Number(maintenant) + DELAI_ESSAI_MS) return "Cette heure est passée, ou dans moins de 10 minutes : choisis plus tard.";
  return null;
}

// Les jours (« AAAA-MM-JJ ») des essais, triés, sans doublon.
export function joursDesEssais(quands) {
  return [...new Set((quands || []).map((q) => lireQuand(q)?.jour).filter(Boolean))].sort();
}
