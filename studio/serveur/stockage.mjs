// La Galerie en ligne vue par le serveur (studio de Yoan, 19/12/2026, contrat 18.2 ter) : ce que montre l'API (sur le
// Mac, en ligne, envoi ; place, coût estimé, migration, ménage proposé), le lancement de l'envoi en fond et le code
// d'envoi du raccourci. Rien ici sans le réglage « stockage » du client : chez Romain et les témoins, aucune réponse ne
// change.
//
// L'envoi en fond (rangement/nuage.mjs) est lancé DÉTACHÉ du serveur : un petit shell le démarre puis rend la main, le
// processus d'envoi n'est donc pas un enfant du serveur. Le garde de l'installation ne redémarre (mise à jour) qu'un
// serveur sans enfant (« au repos », installation/garde.sh) : un envoi d'une heure ne bloque jamais une mise à jour, et
// après un redémarrage le serveur voit le verrou du processus vivant (un seul à la fois) ou le relance, qui reprend.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { CODE } from "./config.mjs";
import { stockageDe, lireCleR2, fichierCleR2 } from "../rangement/lib/r2.mjs";
import { estLocal, enLigne, nuageEnCours, lireEtatNuage, coutMois, tailleDossier, dossierNuage } from "../rangement/lib/nuage.mjs";
import { Galerie, dossierGalerie, reservationsStock } from "../rangement/lib/galerie.mjs";

export { stockageDe };

// Les champs d'un fichier dans GET /api/galerie et GET /api/galerie/:id.
export function champsStockage(racine, f) {
  const local = Boolean(f.fichier) && fs.existsSync(path.join(racine, f.fichier));
  return { local, en_ligne: enLigne(f), envoi: enLigne(f) ? null : (f.envoi?.etat || (local ? "a_faire" : null)) };
}

// Le ménage proposé (jamais fait sans clic) : en ligne, jamais utilisé, prévu par aucun brief, arrivé depuis plus de
// `menage.jamais_utilise_mois` mois. { ids, octets } ou null.
export function menagePropose(config, fiches, { maintenant = Date.now() } = {}) {
  const s = stockageDe(config);
  if (!s) return null;
  const mois = Number(s.menage?.jamais_utilise_mois) || 6;
  const limite = maintenant - mois * 30.44 * 86400e3;
  const prevus = reservationsStock(config.depot);
  const l = fiches.filter((f) => enLigne(f) && !(f.utilisations || []).length && !prevus.has(f.id)
    && (Date.parse(f.ajoute_le || "") || maintenant) < limite);
  return l.length ? { ids: l.map((f) => f.id), octets: l.reduce((n, f) => n + (f.taille || 0), 0) } : null;
}

// L'avancement de l'envoi de l'existant (null quand rien ne tourne ni n'attend). reste_min d'après le débit mesuré
// depuis le début de ce passage (envoi et relecture compris).
export function migrationDe(g, { maintenant = Date.now() } = {}) {
  const m = lireEtatNuage(g).migration;
  if (!m || (m.fini_le && !nuageEnCours(g))) return null;
  const depuis = (Date.parse(m.maj || "") || maintenant) - (Date.parse(m.passe?.debut || m.debut || "") || maintenant);
  const octets = (m.octets_faits || 0) - (m.passe?.octets || 0);
  const debit = depuis > 0 && octets > 0 ? octets / (depuis / 1000) : 0;
  const reste = Math.max(0, (m.octets_total || 0) - (m.octets_faits || 0));
  return {
    total: m.total || 0, faits: m.faits || 0, octets_total: m.octets_total || 0, octets_faits: m.octets_faits || 0,
    reste_min: debit > 0 ? Math.ceil(reste / debit / 60) : null, erreurs: m.erreurs || 0,
  };
}

// Le bloc `stockage` de GET /api/galerie.
export function blocStockage(config, fiches, { rapatriement = null, injoignable = false, maintenant = Date.now() } = {}) {
  const s = stockageDe(config);
  if (!s) return null;
  const racine = dossierGalerie(config);
  const g = new Galerie(racine);
  let cache = 0;
  const enLigneListe = [];
  for (const f of fiches) {
    if (enLigne(f)) enLigneListe.push({ taille: f.distant?.taille ?? f.taille ?? 0, envoye_le: f.distant?.envoye_le });
    try { if (f.fichier) cache += fs.statSync(path.join(racine, f.fichier)).size; } catch { /* pas sur le Mac */ }
  }
  const surMac = cache + tailleDossier(path.join(racine, "legeres")) + tailleDossier(path.join(racine, "vignettes"));
  return {
    en_ligne_octets: enLigneListe.reduce((n, x) => n + (x.taille || 0), 0),
    sur_mac_octets: surMac,
    cache_octets: cache,
    cache_max_octets: Math.round(Number(s.cache_go) * 1e9),
    cout_mois_eur: coutMois(enLigneListe, { iaApresJours: s.ia_apres_jours, maintenant }),
    migration: migrationDe(g, { maintenant }),
    rapatriement: rapatriement ? { ids: rapatriement.ids, octets_total: rapatriement.octets_total, octets_faits: rapatriement.octets_faits } : null,
    menage: menagePropose(config, fiches, { maintenant }),
    injoignable: Boolean(injoignable),
  };
}

// Le code d'envoi du raccourci (Paramètres, « Copier ton code d'envoi ») : lu dans le fichier de clé du Mac, jamais
// journalisé ni affiché ailleurs. null s'il manque.
export function codeEnvoi(config, env = process.env) {
  const s = stockageDe(config);
  if (!s) return null;
  try { return lireCleR2(fichierCleR2(s, env)).ENVOI_CODE || null; } catch { return null; }
}

// Lance `nuage.mjs <args>` détaché du serveur (voir l'en-tête) ; rien si un envoi tourne déjà. Rend vrai s'il est lancé.
export function lancerNuage(config, args = ["envoyer"]) {
  const g = new Galerie(dossierGalerie(config));
  if (nuageEnCours(g)) return false;
  fs.mkdirSync(dossierNuage(g), { recursive: true });
  const log = path.join(dossierNuage(g), "nuage.log");
  try { if (fs.statSync(log).size > 5e6) fs.renameSync(log, `${log}.1`); } catch { /* pas encore de journal */ }
  const p = spawn("/bin/sh", ["-c", '"$0" "$@" </dev/null >>"$NUAGE_LOG" 2>&1 &', process.execPath, path.join(CODE, "rangement", "nuage.mjs"), ...args, "--config", config.fichier], {
    cwd: CODE, detached: true, stdio: "ignore",
    env: { ...process.env, NUAGE_LOG: log, STUDIO_CONFIG: config.fichier, ...(config.client?.id ? { STUDIO_CLIENT: config.client.id } : {}) },
  });
  p.on("error", () => {});
  p.unref();
  return true;
}

export { estLocal };
