// Le test d'accroches (studio de Yoan, 19/12/2026) : 5 essais Instagram d'un même reel, un verdict à 24 h, la gagnante
// reprogrammée en reel normal. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md (sections 2.1, 2.9,
// 2.10), recopié dans CONTRAT-STUDIO.md section 19 une fois codé.
//
// Lot 0 (fondations) : le réglage du client (`testAccroches`), la condition d'allumage (`testAccrochesActif`) et les
// stubs branchés que le lot D remplit (`testDe`, `routesTest`, `JobTestAccroches`). Sans effet tant qu'ils sont vides.
import fs from "node:fs";
import path from "node:path";

// Les défauts du réglage « test_accroches » du fichier du client (contrat, section 2.1).
export const DEFAUTS_TEST_ACCROCHES = Object.freeze({
  horaires: Object.freeze(["09:00", "11:00", "13:00", "15:00", "17:00"]),
  verdict: "17:30",
  gagnante: "18:30",
  min_versions: 3,
  essai: "MANUAL",
  verdict_regle: Object.freeze({ ecart_reste_points: 5, ecart_temps_pct: 10, vues_min: 150 }),
});

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ESSAIS = new Set(["MANUAL", "SS_PERFORMANCE"]);
const objet = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const nombre = (x, defaut, min = 0) => (typeof x === "number" && Number.isFinite(x) && x >= min ? x : defaut);

// Le réglage du client, complété : `null` (clé absente ou `false` : fonction éteinte), sinon l'objet avec ses défauts
// (`true` = tous les défauts ; objet = ses valeurs, une valeur absente ou illisible prend le défaut). Seule lecture du
// réglage : tout le code passe par elle.
export function testAccroches(config) {
  const brut = config?.client?.test_accroches;
  if (brut === undefined || brut === null || brut === false) return null;
  const r = objet(brut) ? brut : {};
  const d = DEFAUTS_TEST_ACCROCHES;
  const horaires = Array.isArray(r.horaires) && r.horaires.length >= 1 && r.horaires.length <= 5 && r.horaires.every((h) => HEURE.test(h))
    ? [...r.horaires].sort() : [...d.horaires];
  const regle = objet(r.verdict_regle) ? r.verdict_regle : {};
  return {
    horaires,
    verdict: HEURE.test(r.verdict) ? r.verdict : d.verdict,
    gagnante: HEURE.test(r.gagnante) ? r.gagnante : d.gagnante,
    min_versions: Number.isInteger(r.min_versions) && r.min_versions >= 3 && r.min_versions <= 5 ? r.min_versions : d.min_versions,
    essai: ESSAIS.has(r.essai) ? r.essai : d.essai,
    verdict_regle: {
      ecart_reste_points: nombre(regle.ecart_reste_points, d.verdict_regle.ecart_reste_points),
      ecart_temps_pct: nombre(regle.ecart_temps_pct, d.verdict_regle.ecart_temps_pct),
      vues_min: nombre(regle.vues_min, d.verdict_regle.vues_min),
    },
  };
}

// Les outils du head of content suivent-ils ? (comme LEGENDE_SEULE) : le mot VERSIONS_ESSAI dans outils/brief.py de la
// copie de travail (DEPOT) et le mot TEST_ACCROCHES dans outils/zernio.py de la copie des scripts du Mac. Accepte la
// config du serveur (depot, depotMac) et celle de la publication (depot_hoc, depot_mac).
export function outilsTestAccroches(config) {
  const depot = config?.depot || config?.depot_hoc;
  const depotMac = config?.depotMac || config?.depot_mac;
  const contient = (f, mot) => { try { return new RegExp(`\\b${mot}\\b`).test(fs.readFileSync(f, "utf8")); } catch { return false; } };
  return Boolean(depot && depotMac)
    && contient(path.join(depot, "outils", "brief.py"), "VERSIONS_ESSAI")
    && contient(path.join(depotMac, "outils", "zernio.py"), "TEST_ACCROCHES");
}

// La fonction est allumée pour ce client : son réglage, et les outils qui suivent. Rend le réglage complété ou `null`.
// C'est ce que voit l'interface (`GET /api/etat` → `config.test_accroches`).
export function testAccrochesActif(config) {
  const r = testAccroches(config);
  return r && outilsTestAccroches(config) ? r : null;
}

// État du test d'un contenu (contrat, section 2.10 : `CarteDetail.test_accroches`). Lot D. `null` hors test.
export function testDe(config, slug) {
  return null;
}

// Routes du test (lot D) : appelée dans la route des cartes de serveur.mjs, après `routesVersions`. Rend `true` quand
// elle a répondu, `false` sinon (la route suit son chemin habituel).
// ctx : { config, env, file, pont, journal, diffuser, rafraichir, outilClic, avantAction, publication, etatLocal,
// envoyerJson, isoZurich } ; m : méthode ; p : segments après /api/ ; corps : JSON lu ; res : la réponse.
export async function routesTest(ctx, m, p, corps, res) {
  return false;
}

// Le travail périodique du test (lot D) : relevés, verdict, fabrication de la normale gagnante. Rien n'est publié ici.
// ctx : { config, file, journal, outil(script, args), maintenant() }. Démarré et arrêté à côté de JobDeclinaisons.
export class JobTestAccroches {
  constructor(ctx) { this.ctx = ctx; }
  demarrer() {}
  arreter() {}
}
