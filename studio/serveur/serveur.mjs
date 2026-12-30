// Le serveur HTTP local du studio (contrat, section 10) : 127.0.0.1 seulement, contrôles Host
// (421), Origin (403) et jeton par cookie (401), interface statique, API JSON, flux SSE.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { CODE } from "./config.mjs";
import {
  SLUG_RE, existe, dedans, lireJson, ecrireJson, etendre, isoZurich, lireTexte, dossierMontage,
} from "./outils.mjs";
import {
  construireCartes, detail, aRanger, cleCarte, indexSansChemins, videoFace, listeTournages, lireTournage, dateBrief,
  instantane, lireDepot, apercuDe, retoucheEnAttente, notesApercu,
} from "./lecture.mjs";
import { stade as stadeDe } from "./stades.mjs";
import { typeDeChat } from "./reglages.mjs";
import { attenduPresent } from "./attendus.mjs";
import { bulleDemande } from "./file.mjs";
import { lierSlides } from "../publication/carrousels.mjs";
import { configBrute } from "./publication.mjs";
import {
  ErreurStudio, MESSAGE_GENERIQUE, outilDepot, lancerRangement, placerManuel, retirerRush, changerTypeRush, lancerArchivage,
} from "./depot-outils.mjs";
import { alertes as lireAlertes } from "./alertes.mjs";
import { Conso } from "./conso.mjs";
import { Publication } from "./publication.mjs";
import { Stats } from "./stats.mjs";
import { executer } from "./commandes.mjs";
import { preparerNotes } from "./notes.mjs";
import { dispositionTournage, ecransDuMac, ouvrirFenetre, zoneDeTournage } from "./fenetres.mjs";
import { lireSuivi, ecrireSuivi, verifierArrivees, bulles, suiviPublic, receptionDuPlan, resteARanger, tailleLisible, planEffectif, dejaFilme, lienMindmap } from "./tournage.mjs";
import { arriveesPertinentes, typeFichier, verrouPris, voixAttendues, NOM_ENREGISTREUR, slugsEcranPartage, sourceEnregistreur, nomICloud } from "../rangement/lib/commun.mjs";
import { Ressources, ressourcesActives, motParLeServeur } from "./ressources.mjs";
import { ComptesVeille, comptesVeilleActifs } from "./comptes-veille.mjs";
import { adresser, clientActif } from "./client.mjs";
import { formatsDuClient, estVideo } from "../interface/app/formats.js";
import { vignetteReel, apercuRessource } from "./vignettes.mjs";
import { fichierAutre } from "./autres.mjs";
import { aUneMindmap, construireMindmap, reponseMindmap } from "./mindmap.mjs";
import { nomJoint, genreJoint, refusJoint, dossierJoints, placerJoint, ligneJoints, JOINTS_PAR_MESSAGE } from "./joints.mjs";
import { telechargerVideo, telechargerSlides, telechargerVersion } from "./telecharger.mjs";
import {
  vueGalerie, ficheGalerie, galerieSansChemins, outilGalerie, messagePlansAjoutes, aDecrire, retoucherDescription, galerieDe, cheminVignette, ID_GALERIE,
  phraseFormat, reglerSon, finDeMontage, galerieDuPlan,
} from "./galerie.mjs";
import { lienVersId, plansDuScript, sonsActifs, estSon, galerieDAbord, typesGalerie, TYPES_VIDEO, typeVu, avecExercices } from "../rangement/lib/galerie.mjs";
import { ArriveesGalerie } from "./arrivees.mjs";
import { ArriveesCloud } from "./arrivees-cloud.mjs";
import { stockageDe, lancerNuage, codeEnvoi, menagePropose } from "./stockage.mjs";
import { R2 } from "../rangement/lib/r2.mjs";
import { arriere, nuageEnCours, estLocal } from "../rangement/lib/nuage.mjs";
import { JobDeclinaisons, declinaisonsActives, marquerVues } from "./declinaisons.mjs";
import { etiquettesActives, appliquerEtiquettes, etiquettesConnues, poserEtiquette } from "./etiquettes.mjs";
import { posterCalendrierActif, plateformesBientot, lireFiltres, ecrireFiltres } from "./poster.mjs";
import { VeilleMiniatures, miniatureActive, exigerMiniature, revenirVersion, refaireImage, ouvrirDansBlender } from "./miniature.mjs";
import { ligneScript } from "./file.mjs";
import { routesVersions, noteVersions, brancherApercusVersions } from "./versions.mjs";
import { routesTest, testAccrochesActif, JobTestAccroches } from "./test-accroches.mjs";

const DEJA_FILME = "Tu as déjà filmé ce plan : je ne le retire plus d'ici. Si tu ne veux pas t'en servir, dis-le au montage.";
const PHRASE_CHANGE = "Ton brief a changé entre-temps. Je te remets la dernière version : regarde si ce plan y est encore.";

const TYPES_MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".heic": "image/heic", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".otf": "font/otf", ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
  ".aiff": "audio/aiff", ".aif": "audio/aiff",
};

// Les traits d'une zone entourée sur l'aperçu (coordonnées 0..1 de l'écran 9:16) : bornés, arrondis.
export function traitsPropres(brut) {
  if (!Array.isArray(brut)) return [];
  const r = [];
  for (const t of brut.slice(0, 20)) {
    if (!Array.isArray(t)) continue;
    const pts = [];
    for (const pt of t.slice(0, 600)) {
      if (!Array.isArray(pt) || pt.length !== 2) continue;
      const [x, y] = pt.map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([Math.round(Math.min(1, Math.max(0, x)) * 10000) / 10000, Math.round(Math.min(1, Math.max(0, y)) * 10000) / 10000]);
    }
    if (pts.length) r.push(pts);
  }
  return r;
}

// Le rectangle qui contient la zone entourée (0..1), ou null.
export function zoneDe(traits) {
  const pts = traits.flat();
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const r = (v) => Math.round(v * 1000) / 1000;
  return { x: r(Math.min(...xs)), y: r(Math.min(...ys)), l: r(Math.max(...xs) - Math.min(...xs)), h: r(Math.max(...ys) - Math.min(...ys)) };
}

export const instantLisible = (image) => {
  const t = image / 30; const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`;
};

const echapper = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// L'accueil du studio aux couleurs du client : nom de l'appli (titre, marque), thème, prénom et contact
// (lus par l'interface sur <html>). Le fichier index.html garde les valeurs de Romain (maquette sans serveur).
export function pageAccueil(html, config) {
  const nom = echapper(config.appli?.nom || "Studio");
  const theme = /^[a-z0-9-]+$/.test(config.theme || "") ? config.theme : "romain";
  // Les formats du client (04/12/2026, `formats` de son fichier) : les onglets de l'arborescence. Absent : reel et carrousel.
  const formats = formatsDuClient(config.client?.formats);
  const liens = theme === "romain"
    ? '<link rel="preload" href="/app/polices/manrope.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="/app/themes/romain.css">'
    : `<link rel="stylesheet" href="/app/themes/${theme}.css">`;
  // L'interface « braise » (studio de Yoan, 19/12/2026, `"interface": "2"` de son fichier) : sombre tout le temps, ses deux
  // feuilles après les autres. Sans le réglage, la page servie ne change pas d'un caractère.
  // STUDIO_INTERFACE=avant (tests seulement) : la page d'avant chez un client qui a le réglage, pour éprouver le code
  // commun que tout client sans le réglage garde (calendrier avec tiroir, récapitulatif en panneau).
  const braise = String(config.client?.interface ?? "") === "2" && process.env.STUDIO_INTERFACE !== "avant";
  const page = braise
    ? html.replace('<script type="module" src="/app/app.js"></script>', '<link rel="stylesheet" href="/app/braise.css">\n  <link rel="stylesheet" href="/app/pages.css">\n  <script type="module" src="/app/app.js"></script>')
      .replace('<meta name="color-scheme" content="light dark">', '<meta name="color-scheme" content="dark">')
    : html;
  return page
    .replace(/<!-- theme :[^>]*-->[\s\S]*?<!-- \/theme -->/, liens)
    .replace("<title>Studio</title>", `<title>${nom}</title>`)
    .replace(/(<(span|p) class="mot">)Studio(<\/\2>)/g, `$1${nom}$3`)
    .replace('<html lang="fr">', `<html lang="fr" data-prenom="${echapper(config.prenom)}" data-contact="${echapper(config.contact)}" data-theme-client="${theme}"${braise ? ' data-interface="2" data-theme="dark"' : ""}${formats ? ` data-formats="${formats.join(",")}"` : ""}>`);
}

const PAGE_ATTENTE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Studio</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: -apple-system, system-ui, sans-serif; padding: 48px; background: #f6f5f2; color: #1d1d1b">
<p>Ton studio démarre. Recharge la page dans un instant.</p></body></html>`;

const PAGE_JETON = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Studio</title></head>
<body style="font-family: -apple-system, system-ui, sans-serif; padding: 48px; background: #f6f5f2; color: #1d1d1b">
<p>Ouvre le studio depuis son icône dans le Dock.</p></body></html>`;

function egalConstant(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function cookies(req) {
  const r = {};
  for (const morceau of String(req.headers.cookie || "").split(";")) {
    const i = morceau.indexOf("=");
    if (i > 0) r[morceau.slice(0, i).trim()] = morceau.slice(i + 1).trim();
  }
  return r;
}

// Tout texte qui part vers l'interface passe par adresser() : chez un client qui est son propre contact,
// « préviens <lui-même> » devient une phrase qui s'adresse à lui (client.mjs). Sinon rien ne change.
function envoyerJson(res, statut, donnees) {
  const corps = adresser(JSON.stringify(donnees));
  res.writeHead(statut, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(corps),
  });
  res.end(corps);
}

function erreur(res, statut, code, message) {
  envoyerJson(res, statut, { erreur: code, message });
}

function lireCorps(req, max = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let taille = 0;
    const morceaux = [];
    req.on("data", (m) => {
      taille += m.length;
      if (taille > max) {
        reject(new ErreurStudio("TROP_GROS", "C'est trop long à envoyer d'un coup.", 413));
        req.destroy();
      } else morceaux.push(m);
    });
    req.on("end", () => {
      const t = Buffer.concat(morceaux).toString("utf8").trim();
      if (!t) return resolve({});
      try {
        const v = JSON.parse(t);
        resolve(v && typeof v === "object" && !Array.isArray(v) ? v : {});
      } catch {
        reject(new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400));
      }
    });
    req.on("error", reject);
  });
}

// Fichier statique ou média, avec Range.
function servirFichier(req, res, chemin, { cache = "no-cache", entetes: enPlus = {} } = {}) {
  let s;
  try {
    s = fs.statSync(chemin);
  } catch {
    return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
  }
  if (!s.isFile()) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
  const type = TYPES_MIME[path.extname(chemin).toLowerCase()] || "application/octet-stream";
  const entetes = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": cache, "Last-Modified": s.mtime.toUTCString(), ...enPlus };
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (range && (range[1] || range[2])) {
    let debut = range[1] ? Number(range[1]) : Math.max(0, s.size - Number(range[2]));
    let fin = range[1] && range[2] ? Number(range[2]) : s.size - 1;
    fin = Math.min(fin, s.size - 1);
    if (debut > fin || debut >= s.size) {
      res.writeHead(416, { "Content-Range": `bytes */${s.size}` });
      return res.end();
    }
    res.writeHead(206, { ...entetes, "Content-Range": `bytes ${debut}-${fin}/${s.size}`, "Content-Length": fin - debut + 1 });
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(chemin, { start: debut, end: fin }).pipe(res);
  }
  res.writeHead(200, { ...entetes, "Content-Length": s.size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(chemin).pipe(res);
}

function segmentsSurs(liste) {
  const r = [];
  for (const brut of liste) {
    let s;
    try { s = decodeURIComponent(brut); } catch { return null; }
    if (!s || s === "." || s === ".." || s.includes("/") || s.includes("\\") || s.includes("\0")) return null;
    r.push(s);
  }
  return r;
}

// ---------------------------------------------------------- « Ajouter une vidéo » (vue Montage, 19/11)
// Le fichier arrive en flux (jamais lu en entier en mémoire) dans STUDIO_HOME/envois/<dossier>/, puis le rangement le
// place comme un placement à la main. Le fichier d'origine sur le Mac n'est pas touché : le navigateur en envoie une copie.
export const ENVOI_MAX = 20 * 1024 ** 3;          // 20 Go
const ENVOI_MARGE = 512 * 1024 ** 2;              // place à laisser libre sur le disque
const RANGEMENT_OCCUPE = "Un rangement est en cours : réessaie dans un instant.";
// Ajouter des plans de la Galerie pendant le montage : au plus 10 d'un coup ; un rangement en cours est attendu
// 30 s au plus (15 essais toutes les 2 s) avant de dire de réessayer.
const PLANS_AU_MONTAGE = 10;
const ESSAIS_VERROU = 15;
const DELAI_VERROU_MS = 2000;

// Nom propre : sans dossier, sans caractère de contrôle ni « : », sans point au début, 100 caractères au plus.
export function nomEnvoi(brut) {
  let n = String(brut || "").normalize("NFC").split(/[\\/]/).pop() || "";
  n = n.replace(/[\u0000-\u001f\u007f:]/g, "").replace(/^[.\s]+/, "").trim();
  const ext = path.extname(n).toLowerCase();
  const base = path.basename(n, path.extname(n)).replace(/[^\p{L}\p{N} ._()'-]/gu, "_").trim().slice(0, 100).trim();
  return `${base || "video"}${ext}`;
}

function placeLibre(dossier) {
  try { const s = fs.statfsSync(dossier); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; }
}

// Le chat général repart sur une conversation neuve quand Romain revient après une pause (lot 12, demande de Yoan :
// « entre plusieurs sessions ça peut se reset »). Six heures : une après-midi de travail, même entrecoupée, garde
// son fil ; le lendemain matin, ou le soir après une matinée, on repart à zéro. Un « nouveau jour » couperait une
// séance tardive en plein milieu (minuit), ce que ce seuil ne fait pas.
export const PAUSE_CHAT_GENERAL_MS = 6 * 3600e3;

// La version du code servi (lot 12) : le commit du dépôt lu au démarrage, sinon l'heure de démarrage. Une interface
// restée ouverte pendant une mise à jour la compare à chaque reconnexion et se recharge (sinon : nouvelle interface
// d'un côté, ancien serveur de l'autre, ou l'inverse).
function versionDuCode() {
  try {
    const r = spawnSync("git", ["rev-parse", "HEAD"], { cwd: CODE, encoding: "utf8", timeout: 5000 });
    const h = String(r.stdout || "").trim();
    if (r.status === 0 && /^[0-9a-f]{40}$/.test(h)) return h.slice(0, 12);
  } catch { /* pas de git */ }
  return `d${Date.now()}`;
}

export function creerServeur({ config, jeton, pont, file, synchro, journal = () => {}, env = process.env }) {
  const VERSION = versionDuCode();
  const port = config.port;
  const hotes = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const origines = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const clients = new Set();
  const interfaceDir = path.join(CODE, "interface");
  let cartes = new Map();
  let aRangerJson = "[]";
  let tournagesJson = null;

  // montages : les tours du monteur en cours (avancement du montage sur la carte et dans son chat, 06/12/2026).
  const etatLocal = () => ({ actions: file.liste(), actives: pont.actives(), montages: pont.toursMonteur(), maintenant: new Date() });

  // ------------------------------------------------------------ actions directes (30/11/2026)
  // Réglage « actions_directes » du client (Yoan oui, Romain non pour l'instant). Un clic mécanique (garder, supprimer
  // une idée, valider, changer le jour, retoucher un brief...) appelle le même outil que le chat, avec --pousser, mais
  // HOC_ENVOI=differe : l'outil applique et enregistre tout de suite (mêmes fichiers, même message), sans tirer ni
  // envoyer, et la réponse part aussitôt. L'envoi en ligne (tirer, raccorder, pousser : `commun.py envoyer`, même code
  // que --pousser) part derrière, un à la fois. S'il échoue (pas d'internet), l'enregistrement reste sur le Mac et le
  // prochain envoi l'emporte. Sans le réglage : rien ne change (on tire, puis l'outil tire et pousse lui-même).
  const actionsDirectes = config.client?.actions_directes === true;
  // Galerie d'abord (réglage « galerie_d_abord » du client, studio de Yoan) : voir plus bas (arrivees).
  const gda = galerieDAbord(config);
  const ENV_DIFFERE = { HOC_ENVOI: "differe" };
  let fond = Promise.resolve();
  let envoiAttendu = false;
  // Le travail de fond, un à la fois dans l'ordre d'arrivée (enregistrements du studio et envois).
  function enFond(quoi, fn) {
    const t0 = Date.now();
    fond = fond.then(fn).then(
      (r) => journal("fond_fait", { quoi, ms: Date.now() - t0, ...(r && typeof r === "object" ? r : {}) }),
      (e) => journal("fond_impossible", { quoi, ms: Date.now() - t0, code: e?.code || null }),
    );
    return fond;
  }
  function envoyerEnFond() {
    if (envoiAttendu) return fond;   // un envoi déjà prévu emportera aussi cet enregistrement
    envoiAttendu = true;
    return enFond("envoi", async () => {
      envoiAttendu = false;
      const r = await outilDepot(config, "commun.py", ["envoyer"]);
      rafraichir();   // ce qui est arrivé d'en ligne en même temps
      return { envoye: Number(r.champs?.envoye ?? 0) };
    });
  }
  // L'outil du head of content pour un clic : direct (enregistré tout de suite, envoyé en fond) ou habituel.
  async function outilClic(script, args, quoi) {
    if (!actionsDirectes) {
      await avantAction();
      return outilDepot(config, script, [...args, "--pousser"]);
    }
    const t0 = Date.now();
    const r = await outilDepot(config, script, [...args, "--pousser"], { env: ENV_DIFFERE });
    journal("action_directe", { quoi, ms: Date.now() - t0 });
    envoyerEnFond();
    return r;
  }
  const ressources = new Ressources({ config, journal, cartes: () => [...cartes.values()],
    direct: actionsDirectes ? { env: ENV_DIFFERE, apres: () => envoyerEnFond() } : null });
  const publication = new Publication({ config, file, synchro, journal, etatLocal, ressources });
  // Paramètres (04/12/2026) : les comptes suivis par la veille, pour un client qui a « veille_comptes ».
  const comptesVeille = new ComptesVeille({ config, journal, diffuser: (e, d) => diffuser(e, d),
    direct: actionsDirectes ? { env: ENV_DIFFERE, apres: () => envoyerEnFond() } : null });
  // Après chaque relecture des chiffres : les posts faits depuis l'appli Instagram rapprochés des contenus prêts
  // (29/12/2026) ; un contenu retrouvé passe publié (registre tiré, cartes relues).
  const stats = new Stats({ config, journal, apres: async () => {
    const r = await publication.rapprocher([...cartes.values()]);
    if (r) rafraichir();
  } });
  // Les déclinaisons de la semaine (réglage « declinaisons » du client, studio de Yoan, 04/12) : lundi 7 h, ou à la
  // première ouverture après. L'outil écrit la semaine faite dans le dépôt (jamais retenue ici).
  // La miniature d'une vidéo YouTube (11/12/2026) : enregistrée dans Blender, son image se refait seule.
  const veilleMiniatures = new VeilleMiniatures({ config, journal, apres: () => rafraichir() });
  const jobDeclinaisons = new JobDeclinaisons({ config, file, journal,
    outil: (script, args) => outilClic(script, args, "declinaisons"),
    ...(env.STUDIO_MAINTENANT ? { maintenant: () => new Date(env.STUDIO_MAINTENANT) } : {}) });
  // Le test d'accroches (réglage « test_accroches » du client, studio de Yoan, 19/12) : relevés, verdict, normale gagnante.
  const jobTestAccroches = new JobTestAccroches({ config, file, journal,
    outil: (script, args) => outilClic(script, args, "test_accroches"), rafraichir: () => rafraichir(), diffuser: (e, d) => diffuser(e, d),
    maintenant: env.STUDIO_MAINTENANT ? () => new Date(env.STUDIO_MAINTENANT) : () => new Date() });
  // Ce que reçoivent les routes des versions et du test d'accroches (versions.mjs, test-accroches.mjs).
  const ctxAccroches = { config, env, file, pont, journal, diffuser: (e, d) => diffuser(e, d), rafraichir: () => rafraichir(),
    outilClic, avantAction: () => avantAction(), publication, etatLocal, envoyerJson, isoZurich, jobTest: jobTestAccroches };
  // L'aperçu de chaque version (22/12/2026) : un rattrapage en fond quand il manque (versions.mjs).
  brancherApercusVersions(ctxAccroches);

  // ------------------------------------------------------------ SSE

  function diffuser(evenement, donnees) {
    const t = `event: ${evenement}\ndata: ${adresser(JSON.stringify(donnees))}\n\n`;
    for (const c of clients) {
      try { c.write(t); } catch { clients.delete(c); }
    }
  }

  function rafraichir() {
    let liste;
    try {
      liste = construireCartes(config, etatLocal());
    } catch (e) {
      journal("lecture_impossible", { erreur: String(e.message || e) });
      return;
    }
    // Une miniature que le studio refait en ce moment : « en fabrication » dès le départ (avant le verrou de l'outil).
    for (const c of liste) {
      if (!c.slug || !c.miniature) continue;
      if (veilleMiniatures.occupe(c.slug)) c.miniature = "en_cours";
      else if (c.miniature === "a_mettre_a_jour" && veilleMiniatures.echoue(c.slug)) c.miniature = "erreur";
    }
    // Les étiquettes (studio de Yoan, 13/12) : posées sur les cartes depuis l'état local ; celle d'une idée gardée suit.
    if (etiquettesActives(config)) {
      try { appliquerEtiquettes(config, liste); } catch (e) { journal("etiquettes_illisibles", { erreur: String(e.message || e) }); }
    }
    const nouvelles = new Map(liste.map((c) => [cleCarte(c), c]));
    for (const [cle, c] of nouvelles) {
      const avant = cartes.get(cle);
      if (!avant || JSON.stringify(avant) !== JSON.stringify(c)) diffuser("carte", c);
    }
    for (const [cle, c] of cartes) {
      if (!nouvelles.has(cle)) diffuser("carte_retiree", c.slug ? { slug: c.slug } : { proposition_id: c.proposition_id });
    }
    cartes = nouvelles;
    try { veilleMiniatures.verifier(liste); } catch (e) { journal("miniature_illisible", { erreur: String(e.message || e) }); }
    // La liste des plans de tournage (lot 10) : un nouveau plan apparaît sans recharger la page.
    try {
      const tournages = listeTournages(config);
      const tj = JSON.stringify(tournages);
      if (tournagesJson !== null && tj !== tournagesJson) diffuser("tournages", { tournages });
      tournagesJson = tj;
    } catch { /* dossier absent */ }
    // La proposition de changement de programmation en attente (écrite par une session, périmée d'elle-même).
    try {
      const c = publication?.proposition() || null, cj = JSON.stringify(c);
      if (changementsJson !== null && cj !== changementsJson) diffuser("changements", { changements: c });
      changementsJson = cj;
    } catch { /* relu au prochain passage */ }
    majARanger();
  }
  let changementsJson = null;

  // « À ranger » : les fichiers mis de côté par le rangement, puis les rushs arrivés sur le Mac pour un plan
  // validé de moins de 14 jours, fini de ranger ou non (arrivés après la vérification, pendant le
  // rangement ou après la fin du tournage, ou encore en réception). Ceux-là restent dans le dossier
  // d'arrivée tant que Romain n'a pas cliqué « Ranger maintenant ». Studio de Yoan, 19/11 : un
  // enregistrement d'écran posé dans Téléchargements pendant le rangement du plan n'était plus montré
  // nulle part une fois le plan fini (seuls les plans « à finir » étaient relus).
  let attentesCache = { le: 0, liste: [] };
  // Ce que le rangement a déjà déplacé depuis le dossier d'arrivée (journal) : un fichier revenu sous le
  // même nom avec la même taille, alors que sa copie rangée existe, est un doublon, pas une arrivée.
  function dejaRanges() {
    const r = new Map();
    const j = lireJson(path.join(config.media, "_journal-rangement.json"), null);
    for (const e of Array.isArray(j?.rangements) ? j.rangements : []) {
      if (e?.annule) continue;
      for (const op of Array.isArray(e.ops) ? e.ops : []) {
        if (op?.op === "deplacement" && op.de && op.vers) r.set(op.de, op.vers);
      }
    }
    return r;
  }
  function rushsEnAttente() {
    // Galerie d'abord (studio de Yoan) : ce qui arrive entre tout seul dans la Galerie, rien n'attend d'être rangé.
    if (gda) return [];
    if (Date.now() - attentesCache.le < 3000) return attentesCache.liste;
    const liste = [];
    try {
      const tous = listeTournages(config);   // du plus récent au plus ancien
      const plans = tous.filter((t) => (t.a_finir || t.valide) && !rangementsTournage.has(t.id)
        && Date.now() - (Date.parse(t.cree_le) || 0) < 14 * 86400e3);
      const ranges = plans.length ? dejaRanges() : new Map();
      const retardMs = Number(config.client?.rangement?.retard_h) > 0 ? Number(config.client.rangement.retard_h) * 3600e3 : 0;
      const doublon = (f) => {
        const vers = ranges.get(f.chemin);
        try { return Boolean(vers) && fs.statSync(vers).size === f.taille; } catch { return false; }
      };
      const vus = new Set();
      // Le résumé d'un plan (listeTournages) n'a pas ses prises : on les relit dans le plan lui-même (voix attendue,
      // enregistrement d'écran attendu).
      const prisesDe = plans.length ? new Map(lireDepot(config.depot).tournages.map((x) => [x.id || String(x.fichier || "").replace(/\.json$/, ""), x.prises || []])) : new Map();
      for (const resume of plans) {
        const t = { ...resume, prises: prisesDe.get(resume.id) || [] };
        const voix = voixAttendues(config, t);
        const { fichiers, en_cours: enCours } = arriveesPertinentes(config.arrivees, new Date(Date.parse(t.cree_le) || 0), { audio: voix.length > 0, media: config.media });
        for (const [f, recu] of [...enCours.map((f) => [f, false]), ...fichiers.map((f) => [f, true])]) {
          if (vus.has(f.nom) || doublon(f)) continue;
          // Un fichier va au plan le plus récent créé avant son arrivée : celui d'un plan plus récent, pas
          // encore validé, attend la fin de ce plan-là.
          const sien = tous.find((x) => (Date.parse(x.cree_le) || 0) <= f.quand);
          if (sien && sien.id !== t.id) continue;
          // Studio de Yoan, 30/11/2026 (réglage « rangement.retard_h ») : dix photos d'une voiture reçues le 29/11 étaient
          // montrées comme les photos en retard d'un plan fini de ranger dix jours plus tôt. Une fois un plan rangé, seul
          // ce qui arrive dans les retard_h heures qui suivent est encore à lui ; le reste n'est pas un rush, on n'y touche
          // pas. Absent (Romain) : 14 jours, comme avant.
          if (retardMs && !t.a_finir) {
            const fini = Date.parse(lireSuivi(config, t.id).rangement?.fini_le || "") || 0;
            if (fini && f.quand > fini + retardMs) continue;
          }
          vus.add(f.nom);
          // Écran partagé (studio de Yoan) : un fichier au nom de l'enregistreur d'écran, pour un plan qui en attend un.
          // Enregistré source par source : la source caméra est la face caméra du reel, la source écran son écran.
          const src = f.type === "video" ? sourceEnregistreur(f.nom) : null;
          const camObs = config.client?.ecran_partage && src?.source === "cam" ? slugsEcranPartage(t) : [];
          const ecrans = config.client?.ecran_partage && f.type === "video" && !camObs.length && src?.source !== "cam" && (NOM_ENREGISTREUR.test(f.nom) || src) ? slugsEcranPartage(t) : [];
          liste.push({
            nom: f.nom, attente: true, en_cours: !recu, tournage: t.id, cree_le: t.cree_le,
            libelle: f.type === "photo" ? "ta photo" : f.type === "audio" ? "ton mémo vocal" : ecrans.length ? "ton enregistrement d'écran" : "ta vidéo", taille_lisible: tailleLisible(f.taille),
            raison: recu ? (ecrans.length ? "arrivé sur ton Mac après ton tournage, pas encore rangé" : "arrivée sur ton Mac après ton tournage, pas encore rangée") : "en cours de réception",
            // Les contenus du plan d'abord, pour la ranger à la main ; une vidéo arrivée en retard est le plus
            // souvent un plan de coupe (un enregistrement d'écran, par exemple) : le type se change avant de ranger.
            // Un mémo vocal ne va que comme voix d'un reel qui l'attend.
            candidats: f.type === "audio" ? voix.map((slug) => ({ slug, type: "face" }))
              : ecrans.length ? ecrans.map((slug) => ({ slug, type: "ecran" }))
              : camObs.length ? camObs.map((slug) => ({ slug, type: "face" }))
              : (t.contenus || []).map((slug) => ({ slug, type: f.type === "photo" ? "photo" : "b-roll" })),
          });
        }
      }
    } catch { /* dossier absent */ }
    attentesCache = { le: Date.now(), liste };
    return liste;
  }

  function majARanger({ frais = false } = {}) {
    if (frais) attentesCache.le = 0;
    let fichiers = [];
    // Galerie d'abord : rien n'est « à ranger » (tout entre dans la Galerie), l'écran ni le compteur ne parlent de rangement.
    try { if (!gda) fichiers = aRanger(config); } catch { /* dossier absent */ }
    fichiers = [...fichiers, ...rushsEnAttente()];
    const j = JSON.stringify(fichiers);
    if (j !== aRangerJson) {
      aRangerJson = j;
      diffuser("a_ranger", { fichiers });
    }
  }

  const titresCartes = () => new Map([...cartes.values()].filter((c) => c.slug).map((c) => [c.slug, c.titre]));
  stats.on(() => diffuser("stats", stats.vue(titresCartes())));
  pont.on("chat", (e) => diffuser("chat", e));
  pont.on("reinitialise", (e) => diffuser("chat_reinitialise", e));
  pont.on("actives", () => rafraichir());
  const vueFile = () => ({ actions: file.liste(), pause: file.vuePause?.() || null });
  file.on("change", () => {
    diffuser("file", vueFile());
    rafraichir();
  });
  // Les slides d'une mise en page se lient à la fin de chaque tour de sa session (gabarit du lot 5),
  // pour que la carte les montre avant même que Romain valide.
  pont.on("fin", ({ chat_id: chatId }) => {
    const t = typeDeChat(chatId);
    if (t?.genre !== "hoc") return;
    try { lierSlides(t.slug, configBrute(config)); } catch { /* le lien se reposera au prochain passage */ }
    plusTard();
  });
  synchro.on("sync", (s) => {
    diffuser("sync", s);
    if (s.etat !== "en_cours") rafraichir();
  });

  // ------------------------------------------------------------ surveillance des fichiers

  const veilleurs = [];
  let attente = null;
  // Regroupe les changements (un montage écrit sans arrêt) : au plus un recalcul toutes les 300 ms.
  const plusTard = () => {
    if (attente) return;
    attente = setTimeout(() => { attente = null; rafraichir(); }, 300);
  };
  function surveiller(dossier, filtre) {
    if (!dossier || !existe(dossier)) return null;
    try {
      const w = fs.watch(dossier, { recursive: true }, (_t, nom) => {
        if (filtre(String(nom || ""))) plusTard();
      });
      w.on("error", () => {});
      veilleurs.push(w);
      return w;
    } catch {
      return null;
    }
  }
  let veilleDepot = null;
  let veilleMedia = null;
  let veilleGalerie = null;
  let rangementEnCours = false;
  // Galerie d'abord (réglage « galerie_d_abord » du client, studio de Yoan, 30/11/2026) : ce qui arrive entre dans la
  // Galerie (arrivees.mjs) et s'y analyse en fond ; le client choisit lui-même les fichiers de chaque vidéo. Le
  // rangement automatique ne part plus chez lui ; chez Romain (faux), rien ne change.
  // Galerie en ligne (réglage « stockage » du client, studio de Yoan, 19/12/2026, contrat 18.2 ter) : les arrivées viennent
  // du stockage en ligne (raccourci de l'iPhone), le dossier d'arrivée n'est plus lu ; les originaux nés sur le Mac partent
  // en ligne en fond (nuage.mjs, détaché du serveur) ; le cache du Mac garde les plus récents.
  const stockage = gda ? stockageDe(config) : null;
  const arrivees = gda ? (stockage ? new ArriveesCloud({ config, journal }) : new ArriveesGalerie({ config, journal })) : null;
  // Le stockage en ligne du client (null sans clé : rien ne part, rien ne se récupère, l'interface le dit).
  const r2De = () => (stockage ? R2.depuis(config) : null);
  // La récupération en cours d'originaux (choisir, au-montage, rapatrier) : { ids, octets_total, octets_faits }.
  let rapatriement = null;
  let horsLigne = false;
  const HORS_LIGNE = "Pas de connexion : je la récupère dès que tu es connecté.";
  // Récupère les originaux absents du Mac avant de les poser. Rend le nombre récupéré ; 503 HORS_LIGNE sans connexion.
  async function rapatrierAvant(ids) {
    if (!stockage) return 0;
    const g = galerieDe(config);
    const absents = [...new Set(ids)].filter((x) => { const f = g.fiche(x); return f?.distant && !estLocal(g, f); });
    if (!absents.length) return 0;
    const r2 = r2De();
    const j = r2 ? await r2.joignable() : { ok: false };
    if (!j.ok) { horsLigne = true; throw new ErreurStudio("HORS_LIGNE", HORS_LIGNE, 503); }
    horsLigne = false;
    rapatriement = { ids: absents, octets_total: absents.reduce((n, x) => n + (Number(g.fiche(x)?.distant?.taille) || 0), 0), octets_faits: 0 };
    diffuser("galerie", { le: isoZurich(), rapatriement });
    let dernier = 0;
    try {
      await g.rapatrier(r2, absents, { progression: (faits, total) => {
        rapatriement = { ...rapatriement, octets_faits: faits, octets_total: total };
        if (Date.now() - dernier > 500) { dernier = Date.now(); diffuser("galerie", { le: isoZurich(), rapatriement }); }
      } });
      journal("galerie_rapatriement", { n: absents.length, octets: rapatriement.octets_total });
      nuageAuBesoin({ cache: true });
      return absents.length;
    } catch (e) {
      journal("galerie_rapatriement_erreur", { code: e.code || null });
      if (e.code === "RESEAU" || e.code === "ARRET") { horsLigne = true; throw new ErreurStudio("HORS_LIGNE", HORS_LIGNE, 503); }
      throw e;
    } finally {
      rapatriement = null;
      diffuser("galerie", { le: isoZurich(), rapatriement: null });
    }
  }
  // L'envoi en fond : dès qu'un original sur le Mac n'est pas confirmé en ligne, et toutes les heures (passage du cache).
  let dernierPassageNuage = 0;
  // cache : un passage du cache demandé tout de suite (après un téléchargement), même sans rien à envoyer.
  function nuageAuBesoin({ cache = false } = {}) {
    if (!stockage) return;
    try {
      const g = galerieDe(config);
      if (nuageEnCours(g) || !r2De()) return;
      const n = arriere(g).length;
      if (!n && !cache && Date.now() - dernierPassageNuage < (Number(env.NUAGE_CACHE_MS) || 3600e3)) return;
      dernierPassageNuage = Date.now();
      if (lancerNuage(config, ["envoyer"])) journal("nuage_lance", { arriere: n });
    } catch (e) { journal("nuage_impossible", { erreur: String(e.message || e).slice(0, 200) }); }
  }
  const veilleNuage = stockage ? setInterval(nuageAuBesoin, Number(env.NUAGE_PAS_MS) || 60000) : null;
  veilleNuage?.unref?.();
  function ouvrirFenetreTournage(id) {
    const s = lireSuivi(config, id);
    if (s.valide_le || s.fenetre?.ouverte_le) return;
    s.fenetre = { ouverte_le: isoZurich(), fermee_le: null };
    ecrireSuivi(config, id, s);
    arrivees?.chercher();
  }
  if (arrivees) {
    arrivees.on("entre", () => { apresGalerie(); rafraichir(); });
    arrivees.on("analyse", (x) => { apresGalerie(); rafraichir(); if (!x?.image) nuageAuBesoin({ cache: true }); });
    arrivees.on("reception", (reception) => diffuser("galerie", { le: isoZurich(), reception }));
  }
  const rangementsTournage = new Set(); // plans dont le rangement tourne (lot 12)

  // Lot 12 : plus de rangement à l'arrivée des fichiers. Il part au clic de Romain sur « Valider la fin du
  // tournage » (ranger ce plan-là) ; « Réessayer de tout ranger » (À ranger) reprend le dernier plan
  // validé de moins de 7 jours, jamais un plan dont la fin n'est pas validée.
  async function rangerMaintenant(tournage = null) {
    if (rangementEnCours) return null;
    let id = tournage;
    if (!id) {
      const valide = listeTournages(config).filter((x) => x.valide && Date.now() - (Date.parse(x.cree_le) || 0) < 7 * 86400e3)[0];
      if (!valide) return null;
      id = valide.id;
    }
    rangementEnCours = true;
    rangementsTournage.add(id);
    try {
      return await file.suivre("rangement", {}, async () => {
        const r = await lancerRangement(config, { tournage: id });
        await copierBibliotheque();
        return r;
      });
    } catch (e) {
      journal("rangement_erreur", { code: e.code || null });
      throw e;
    } finally {
      rangementEnCours = false;
      rangementsTournage.delete(id);
      apresGalerie();
      rafraichir();
      // Le regard du rangement a pu noter la consommation de l'abonnement (conso-claude.json).
      consoDuStudio();
    }
  }

  // Le bilan d'un rangement dans le suivi du plan : posé par « Valider la fin » et « Ranger maintenant », et
  // aussi par « Réessayer de tout ranger » (qui range le dernier plan validé) : sans lui, un plan « à finir »
  // le restait alors que ses fichiers étaient rangés (studio de Yoan, 18/11).
  function noterRangement(id, lu, { valider = false } = {}) {
    const t = lireTournage(config, id);
    const s = lireSuivi(config, id);
    if (!t || (!valider && !s.valide_le)) return;
    s.valide_le ||= isoZurich();
    // Ce qui n'a pas pu être rangé reste visible : fichiers laissés où ils étaient (encore en réception,
    // illisibles) et prises attendues qui ne sont ni rangées ni dans « À ranger ».
    s.rangement = { fini_le: isoZurich(), places: lu?.fin?.places ?? lu?.places?.length ?? 0, a_ranger: lu?.fin?.a_ranger ?? lu?.a_ranger?.length ?? 0,
      galerie: lu?.fin?.galerie ?? lu?.galerie?.length ?? 0,
      en_attente: lu?.ignores?.length ?? 0, reste: resteARanger(config, { ...t.brut, id }, s) };
    ecrireSuivi(config, id, s);
    rafraichir();
    majARanger({ frais: true });
    diffuser("tournages", { tournages: listeTournages(config) });
  }

  async function copierBibliotheque() {
    const idx = indexSansChemins(config);
    if (!idx) return;
    const cible = path.join(config.depot, "bibliotheque", "index.json");
    if (JSON.stringify(lireJson(cible, null)) === JSON.stringify(idx)) return;
    ecrireJson(cible, idx);
    await synchro.pousserFichier("bibliotheque/index.json", "Studio : bibliothèque");
  }

  // ------------------------------------------------------------ la Galerie (lot 15)

  // Après tout changement de la Galerie : l'interface relit, les fichiers pas encore décrits partent dans la file, la
  // copie sans chemins du head of content est refaite (un peu plus tard, une seule fois pour plusieurs changements).
  let exportGalerie = null;
  // Les plans du brief qu'une retouche fait partir (ligne enlevée ou changée), lus sur le fichier et sur le texte envoyé.
  function plansPartis(slug, corpsPlans) {
    const avant = plansDuScript(lireTexte(path.join(config.depot, "contenus", slug, "script.md"), "") || "");
    const apres = new Set(plansDuScript(`## Plans à tourner\n${corpsPlans}\n`).map((x) => x.texte.replace(/\s+/g, " ").trim()));
    return avant.filter((x) => !apres.has(x.texte.replace(/\s+/g, " ").trim()));
  }

  function apresGalerie({ slug = null } = {}) {
    try { for (const id of aDecrire(config)) file.ajouterDescription(id); } catch (e) { journal("galerie_illisible", { erreur: String(e.message || e) }); }
    diffuser("galerie", { le: isoZurich(), ...(slug ? { slug } : {}) });
    copieGaleriePlusTard();
    // La Galerie peut naître après le démarrage (premier fichier ajouté) : sa surveillance se branche aussitôt.
    if (!veilleGalerie) brancherVeilleurs();
  }
  // La copie du head of content porte aussi la règle des 3 vidéos : elle se refait quand un agent change la Galerie
  // (le monteur pose un plan) et quand le registre des publications change (une vidéo sort).
  function copieGaleriePlusTard() {
    if (exportGalerie) return;
    // Une grosse Galerie en import décrit un fichier par minute : la copie entière partait à chaque fois (2 847 envois en un
    // jour chez Romain). galerie_analyse.envoi_min : au plus un envoi toutes les n minutes, le dernier état part toujours.
    const pas = Number(process.env.GALERIE_ENVOI_PAS_MS ?? Number(config.client?.galerie_analyse?.envoi_min || 0) * 60000) || 0;
    const attente = Math.max(1500, derniereCopieGalerie ? derniereCopieGalerie + pas - Date.now() : 0);
    exportGalerie = setTimeout(() => { exportGalerie = null; copierGalerie().catch(() => {}); }, attente);
    exportGalerie.unref?.();
  }
  // Avant une action (une session va chercher dans la Galerie) : ce qui attend part tout de suite.
  async function copieGalerieMaintenant() {
    if (!exportGalerie) return;
    clearTimeout(exportGalerie); exportGalerie = null;
    await copierGalerie().catch(() => {});
  }
  let derniereCopieGalerie = 0;
  async function copierGalerie() {
    const idx = galerieSansChemins(config);
    if (!idx || !existe(config.depot)) return;
    const cible = path.join(config.depot, "galerie", "index.json");
    if (JSON.stringify(lireJson(cible, null)) === JSON.stringify(idx)) return;
    derniereCopieGalerie = Date.now();
    ecrireJson(cible, idx);
    await synchro.pousserFichier("galerie/index.json", "Studio : galerie");
  }
  const actionsFile = () => file.liste();

  function brancherVeilleurs() {
    if (!veilleDepot) veilleDepot = surveiller(config.depot, (n) => {
      if (n.startsWith(".git")) return false;
      if (n === path.join("publications", "registre.json")) copieGaleriePlusTard();
      return true;
    });
    if (!veilleMedia) veilleMedia = surveiller(config.media, (n) => !path.basename(n).startsWith("."));
    // La Galerie (lot 15) : un changement fait par un agent ou un script (index refait) se voit sans recharger.
    if (!veilleGalerie && existe(config.galerie)) {
      try {
        veilleGalerie = fs.watch(config.galerie, (_t, nom) => { if (String(nom || "") === "index.json") { apresGalerie(); plusTard(); } });
        veilleGalerie.on("error", () => {});
        veilleurs.push(veilleGalerie);
      } catch { /* surveillé au prochain branchement */ }
    }
    // Le dossier d'arrivée (ses Téléchargements) n'est pas surveillé (lot 12) : on ne le lit qu'au moment
    // où Romain coche « tout est envoyé » ou valide la fin d'un tournage, quand l'écran du plan suit un
    // envoi en cours, et toutes les 10 s tant qu'un plan validé n'est pas fini de ranger (ci-dessous).
  }
  const attentes = setInterval(() => {
    if (gda) return;
    // Seulement s'il y a un plan dont les arrivées comptent (validé de moins de 14 jours, ou à finir).
    let plans = null;
    try { plans = tournagesJson ? JSON.parse(tournagesJson) : null; } catch { /* relu au prochain passage */ }
    if (plans && !plans.some((t) => t.a_finir || (t.valide && Date.now() - (Date.parse(t.cree_le) || 0) < 14 * 86400e3))) return;
    majARanger({ frais: true });
  }, 10000);
  attentes.unref?.();
  const periodique = setInterval(() => {
    brancherVeilleurs();
    rafraichir();
    // Les slides d'un carrousel mis en page ailleurs (terminal) se lient aussi.
    for (const c of cartes.values()) {
      if (c.slug && c.stade === "mis_en_page") {
        try { lierSlides(c.slug, configBrute(config)); } catch { /* rien */ }
      }
    }
  }, 30000);
  periodique.unref?.();
  // Une proposition de changement écrite par une session (changements.mjs) se voit dans les deux secondes.
  let changementsVus = "";
  const veilleChangements = config.client?.changer_programmation ? setInterval(() => {
    let v = ""; try { v = String(fs.statSync(path.join(config.home, "changements.json")).mtimeMs); } catch { /* aucune */ }
    if (v !== changementsVus) { changementsVus = v; rafraichir(); }
  }, 2000) : null;
  veilleChangements?.unref?.();
  const ping = setInterval(() => diffuser("ping", {}), 20000);
  ping.unref?.();
  // Alertes (lot 12) : place libre et connexion au compte Claude, relues toutes les 5 minutes.
  let alertesJson = "[]";
  const alertesDuStudio = () => {
    let a = [];
    try { a = lireAlertes(config, config.client || clientActif()); } catch { /* relu au prochain passage */ }
    const j = JSON.stringify(a);
    if (j !== alertesJson) {
      alertesJson = j;
      if (a.length) journal("alertes", { ids: a.map((x) => `${x.id}:${x.genre}`) });
      diffuser("alertes", { alertes: a });
    }
    return a;
  };
  const veilleAlertes = setInterval(alertesDuStudio, 5 * 60000);
  veilleAlertes.unref?.();
  // Consommation de l'abonnement Claude : retenue depuis le dernier événement de limite (fichier), effacée après
  // l'heure de remise à zéro (relue chaque minute).
  const conso = new Conso({ home: config.home, journal });
  let consoJson = JSON.stringify(conso.vue());
  const consoDuStudio = () => {
    const v = conso.vue();
    const j = JSON.stringify(v);
    if (j !== consoJson) { consoJson = j; diffuser("conso", { conso: v }); }
    return v;
  };
  pont.on("conso", (info) => { if (conso.noter(info)) consoDuStudio(); });
  pont.on("fin", ({ motif, reprise }) => { if (motif === "limite" && conso.noterLimite(reprise)) consoDuStudio(); });
  const veilleConso = setInterval(consoDuStudio, 60000);
  veilleConso.unref?.();

  // ------------------------------------------------------------ routes API

  function exigerSlug(slug) {
    if (!SLUG_RE.test(String(slug || ""))) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
    const ok = existe(path.join(config.depot, "contenus", slug))
      || existe(path.join(config.depot, "a-rendre", "carrousels", `${slug}.md`))
      || existe(path.join(config.depot, "rendus", "carrousels", `${slug}.md`));
    if (!ok) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
    return slug;
  }

  function exigerJour(jour) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jour)) || Number.isNaN(new Date(`${jour}T12:00:00Z`).getTime())) {
      throw new ErreurStudio("DATE", "Cette date n'est pas lisible.", 400);
    }
    return jour;
  }

  function texteCourt(v, max = 500) {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v !== "string") throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
    return v.slice(0, max);
  }

  // Les vidéos rangées d'un contenu ne bougent plus quand le montage tourne ou a commencé. stadeExact : seulement au
  // stade « rushs reçus » (retirer, changer le type) ; sinon tout stade avant l'aperçu (ajouter une vidéo).
  // Le montage de ce contenu a-t-il commencé (monteur au travail, montage en file, ou aperçu et après) ?
  function montageCommence(slug, { stadeExact = false } = {}) {
    const inst = instantane(config, slug, lireDepot(config.depot));
    const st = stadeDe(inst.contenu, inst.fichiers, etatLocal()).stade;
    const montage = pont.actif(`${slug}:monteur`)
      || file.liste().some((a) => a.slug === slug && a.type === "montage" && ["en_cours", "en_file"].includes(a.statut));
    const tard = stadeExact ? st !== "rushs_recus" : ["planche", "monte", "programme", "publie"].includes(st);
    return tard || montage;
  }
  // « Envoyer au montage » (le bouton, et le head of content par son outil, 13/12/2026) : un seul chemin.
  function exigerVideoTournee(slug, titre) {
    if (!videoFace(config, slug)) throw new ErreurStudio("PAS_DE_VIDEO", `Il n'y a pas encore de vidéo tournée pour « ${titre || slug} ».`, 409);
  }
  // Lot 15 : avant le montage, les plans pris dans la Galerie (brief) sont posés dans le reel, pour que le monteur
  // les trouve avec ses autres plans filmés en plus. extra : la demande du client transmise par le head of content.
  async function ajouterAuMontage(slugs, extra = {}) {
    for (const s of slugs) {
      if (!existe(path.join(config.depot, "contenus", s, "stock.json"))) continue;
      try { await outilGalerie(config, ["relier-stock", s]); } catch (e) { journal("galerie_stock_impossible", { slug: s, code: e.code || null }); }
    }
    return file.ajouter("montage", slugs, extra);
  }
  function exigerMontageLibre(slug, opts = {}) {
    if (montageCommence(slug, opts)) {
      throw new ErreurStudio("TROP_TARD", "Le montage a déjà commencé avec ces vidéos : dis dans le chat du montage ce qui ne va pas.", 409);
    }
  }

  // POST /api/cartes/<slug>/rushs/envoyer?nom=<nom>&type=<face|b-roll|photo>[&verifier=1] , corps = le fichier brut.
  // verifier=1 (corps vide, taille=<octets>) : les mêmes contrôles sans rien envoyer, pour répondre proprement avant
  // de lancer plusieurs Go.
  async function recevoirEnvoi(req, res, slug, url) {
    const verifier = url.searchParams.get("verifier") === "1";
    const refuser = (statut, code, message) => {
      // Corps pas lu : on répond puis on coupe, pour ne pas recevoir des Go pour rien.
      res.setHeader("Connection", "close");
      erreur(res, statut, code, message);
      res.on("finish", () => req.destroy());
    };
    if (!existe(path.join(config.depot, "contenus", slug))) return refuser(404, "INTROUVABLE", "Je ne trouve pas ce contenu.");
    const type = url.searchParams.get("type");
    // « ecran » : l'enregistrement d'écran du format écran partagé, seulement chez un client qui a ce format.
    const types = ["face", "b-roll", "photo", ...(config.client?.ecran_partage ? ["ecran"] : [])];
    if (!types.includes(type)) return refuser(400, "TYPE", MESSAGE_GENERIQUE);
    const nom = nomEnvoi(url.searchParams.get("nom"));
    const genre = typeFichier(nom);
    if (genre !== "video" && genre !== "photo") {
      return refuser(415, "FORMAT", "Je ne sais ranger que des vidéos (MOV, MP4) et des photos (JPG, HEIC, PNG).");
    }
    if ((type === "photo") !== (genre === "photo")) {
      return refuser(400, "TYPE", genre === "photo" ? "C'est une photo : range-la comme photo." : "C'est une vidéo : choisis face caméra ou plan filmé en plus.");
    }
    const taille = Number(verifier ? url.searchParams.get("taille") : req.headers["content-length"]);
    if (!Number.isSafeInteger(taille) || taille <= 0) return refuser(411, "TAILLE", MESSAGE_GENERIQUE);
    if (taille > ENVOI_MAX) return refuser(413, "TROP_GROS", "Ce fichier est trop lourd : 20 Go au plus.");
    try { exigerMontageLibre(slug); } catch (e) { return refuser(e.statut, e.code, e.messageRomain); }
    if (rangementEnCours || verrouPris(config.media)) return refuser(409, "OCCUPE", RANGEMENT_OCCUPE);
    const envois = path.join(config.home, "envois");
    fs.mkdirSync(envois, { recursive: true });
    fs.mkdirSync(config.media, { recursive: true });
    const besoin = taille + ENVOI_MARGE;
    if (placeLibre(envois) < besoin || placeLibre(config.media) < besoin) {
      return refuser(507, "PLUS_DE_PLACE", "Ton Mac n'a plus assez de place pour ce fichier. Libère de la place, puis réessaie.");
    }
    if (verifier) return envoyerJson(res, 200, {});

    const recu = await recevoirFlux(req, res, { nom, taille, refuser, slug });
    if (!recu) return undefined;
    // Galerie d'abord (studio de Yoan) : « Ajouter une vidéo » de l'onglet Montage passe par la Galerie (elle y reste) et
    // le fichier est posé dans cette vidéo, au type choisi par le client.
    if (gda) {
      try {
        const r = await outilGalerie(config, ["ajouter", recu.chemin, "--envoi", "--slug", slug, ...(type === "photo" ? [] : ["--type", type])]);
        journal("envoi_galerie", { slug, type, taille });
        if (r.champs.doublon !== "1") arrivees?.analyser(r.champs.id);
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, { nom });
      } finally {
        fs.rmSync(recu.dossier, { recursive: true, force: true });
      }
    }
    try {
      if (rangementEnCours) throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
      try {
        await file.suivre("rangement", { slug }, () => placerManuel(config, { fichier: nom, slug, type, envoi: recu.chemin }));
      } catch (e) {
        if (e.code === "OCCUPE") throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
        if (e.code === "FICHIER") throw new ErreurStudio("ILLISIBLE", "Je n'arrive pas à lire cette vidéo : rien n'est rangé. Essaie de l'exporter à nouveau.", 400);
        throw e;
      }
      journal("envoi_range", { slug, type, taille });
      await copierBibliotheque().catch(() => {});
      apresGalerie();
      rafraichir();
      return envoyerJson(res, 200, { nom });
    } finally {
      fs.rmSync(recu.dossier, { recursive: true, force: true });
    }
  }

  // Le fichier lui-même, lu en flux (jamais en entier en mémoire) dans STUDIO_HOME/envois/e-*/<nom>. Rend { dossier,
  // chemin }, ou null quand la réponse est déjà partie (envoi coupé, trop gros, disque plein).
  async function recevoirFlux(req, res, { nom, taille, refuser, slug = null }) {
    const envois = path.join(config.home, "envois");
    // Les envois d'avant un arrêt brutal (plus d'un jour) partent.
    for (const e of fs.readdirSync(envois)) {
      const d = path.join(envois, e);
      try { if (Date.now() - fs.statSync(d).mtimeMs > 86400e3) fs.rmSync(d, { recursive: true, force: true }); } catch { /* rien */ }
    }
    const dossier = fs.mkdtempSync(path.join(envois, "e-"));
    const chemin = path.join(dossier, nom);
    let recu = 0;
    const compteur = new Transform({
      transform(morceau, _enc, suite) {
        recu += morceau.length;
        if (recu > taille) return suite(new ErreurStudio("TROP_GROS", MESSAGE_GENERIQUE, 400));
        suite(null, morceau);
      },
    });
    const abandonner = (statut, code, message) => { fs.rmSync(dossier, { recursive: true, force: true }); refuser(statut, code, message); return null; };
    try {
      await pipeline(req, compteur, fs.createWriteStream(chemin, { flags: "wx" }));
    } catch (e) {
      if (e?.code === "ENOSPC") return abandonner(507, "PLUS_DE_PLACE", "Ton Mac n'a plus assez de place pour ce fichier. Libère de la place, puis réessaie.");
      if (e instanceof ErreurStudio) return abandonner(e.statut, e.code, e.messageRomain);
      if (req.destroyed || res.destroyed || e?.code === "ERR_STREAM_PREMATURE_CLOSE" || e?.code === "ECONNRESET") {
        journal("envoi_annule", { slug, recu });
        if (!res.headersSent && !res.destroyed) return abandonner(400, "INCOMPLET", "L'envoi a été coupé : rien n'est rangé.");
        fs.rmSync(dossier, { recursive: true, force: true });
        return null;
      }
      fs.rmSync(dossier, { recursive: true, force: true });
      throw e;
    }
    if (recu !== taille) return abandonner(400, "INCOMPLET", "L'envoi a été coupé : rien n'est rangé.");
    return { dossier, chemin };
  }

  // POST /api/galerie/envoyer?nom=<nom>[&slug=<slug>&slide=<n>][&verifier=1&taille=<octets>] , corps = le fichier brut
  // (lot 15) : une photo ou un b-roll qui entre dans la Galerie (bouton « Ajouter », glisser-déposer, « Ajouter de
  // nouvelles photos » d'une slide), puis sa description part dans la file.
  async function recevoirEnvoiGalerie(req, res, url) {
    const verifier = url.searchParams.get("verifier") === "1";
    const refuser = (statut, code, message) => {
      res.setHeader("Connection", "close");
      erreur(res, statut, code, message);
      res.on("finish", () => req.destroy());
    };
    const nom = nomEnvoi(url.searchParams.get("nom"));
    // Un son (studio de Yoan, réglage « galerie_sons ») : il entre dans la Galerie, jamais directement dans un contenu.
    const son = sonsActifs(config) && estSon(nom);
    const genre = son ? "son" : typeFichier(nom);
    if (genre !== "video" && genre !== "photo" && genre !== "son") {
      return refuser(415, "FORMAT", phraseFormat(config));
    }
    const slug = url.searchParams.get("slug") || null;
    if (son && slug) return refuser(400, "TYPE", "Un son va dans ta Galerie : ajoute-le depuis la Galerie.");
    const slide = url.searchParams.get("slide") || null;
    // Galerie d'abord : ajouté depuis la page d'un tournage, rattaché à ce plan.
    const planAjout = gda && /^[A-Za-z0-9-]{1,64}$/.test(url.searchParams.get("tournage") || "") ? url.searchParams.get("tournage") : null;
    if (slug && !existe(path.join(config.depot, "contenus", String(slug)))) return refuser(404, "INTROUVABLE", "Je ne trouve pas ce contenu.");
    if (slide && (!slug || !/^\d{1,2}$/.test(slide) || Number(slide) < 1)) return refuser(400, "SLIDE", "Je ne trouve pas cette slide.");
    if (slide && genre !== "photo") return refuser(400, "TYPE", "Une slide prend une photo, pas une vidéo.");
    const taille = Number(verifier ? url.searchParams.get("taille") : req.headers["content-length"]);
    if (!Number.isSafeInteger(taille) || taille <= 0) return refuser(411, "TAILLE", MESSAGE_GENERIQUE);
    if (taille > ENVOI_MAX) return refuser(413, "TROP_GROS", "Ce fichier est trop lourd : 20 Go au plus.");
    if (rangementEnCours || verrouPris(config.media)) return refuser(409, "OCCUPE", RANGEMENT_OCCUPE);
    const envois = path.join(config.home, "envois");
    fs.mkdirSync(envois, { recursive: true });
    fs.mkdirSync(config.galerie, { recursive: true });
    const besoin = taille + ENVOI_MARGE;
    if (placeLibre(envois) < besoin || placeLibre(config.galerie) < besoin) {
      return refuser(507, "PLUS_DE_PLACE", "Ton Mac n'a plus assez de place pour ce fichier. Libère de la place, puis réessaie.");
    }
    if (verifier) return envoyerJson(res, 200, {});
    const recu = await recevoirFlux(req, res, { nom, taille, refuser, slug });
    if (!recu) return undefined;
    try {
      const r = await outilGalerie(config, ["ajouter", recu.chemin, "--envoi", ...(slug ? ["--slug", slug] : []), ...(slide ? ["--slide", slide] : []), ...(planAjout ? ["--plan", planAjout] : [])]);
      const doublon = r.champs.doublon === "1";
      journal("galerie_ajout", { type: r.champs.type, taille, slug: slug || undefined, ...(doublon ? { doublon } : {}) });
      // Un fichier déjà dans la Galerie (envoyé deux fois) : il n'entre pas une deuxième fois, sa description reste.
      // Un son n'a pas de description écrite par une session (son nom vient du nom du fichier).
      // Galerie d'abord : une vidéo ou une photo ajoutée s'analyse comme une arrivée (type, vignette, titre) ; sa
      // description (b-roll, photo) part ensuite d'elle-même.
      if (!doublon && r.champs.type !== "son") { if (arrivees) arrivees.analyser(r.champs.id); else file.ajouterDescription(r.champs.id); }
      apresGalerie({ slug });
      nuageAuBesoin();
      return envoyerJson(res, 200, { id: r.champs.id, type: r.champs.type, ...(doublon ? { doublon: true } : {}) });
    } finally {
      fs.rmSync(recu.dossier, { recursive: true, force: true });
    }
  }

  // POST /api/chats/<chat>/joints?nom=<nom>[&verifier=1&taille=<octets>] , corps = le fichier brut (22/11/2026) : un
  // fichier joint à un message, gardé dans STUDIO_HOME/envois/ jusqu'à l'envoi du message, qui le range dans le dépôt
  // (joints.mjs). Rend { id, nom, genre }. Un fichier jamais envoyé part avec le ménage des envois (un jour).
  const jointsAttente = new Map(); // id -> { chatId, dossier, chemin, nom, genre, taille }
  async function recevoirJoint(req, res, chatId, url) {
    const verifier = url.searchParams.get("verifier") === "1";
    const refuser = (statut, code, message) => {
      res.setHeader("Connection", "close");
      erreur(res, statut, code, message);
      res.on("finish", () => req.destroy());
    };
    const t = typeDeChat(chatId);
    if (!t || t.genre === "galerie" || (t.slug && !existe(path.join(config.depot, "contenus", t.slug)))) {
      return refuser(404, "INTROUVABLE", "Je ne trouve pas cette conversation.");
    }
    const nom = nomJoint(url.searchParams.get("nom"));
    const taille = Number(verifier ? url.searchParams.get("taille") : req.headers["content-length"]);
    const refus = refusJoint(nom, taille, { contenu: Boolean(t.slug) });
    if (refus) return refuser(refus.statut, refus.code, refus.message);
    const envois = path.join(config.home, "envois");
    fs.mkdirSync(envois, { recursive: true });
    if (placeLibre(envois) < taille + ENVOI_MARGE || placeLibre(config.depot) < taille + ENVOI_MARGE) {
      return refuser(507, "PLUS_DE_PLACE", "Ton Mac n'a plus assez de place pour ce fichier. Libère de la place, puis réessaie.");
    }
    if (verifier) return envoyerJson(res, 200, {});
    const recu = await recevoirFlux(req, res, { nom, taille, refuser, slug: t.slug || null });
    if (!recu) return undefined;
    const id = path.basename(recu.dossier);
    const genre = genreJoint(nom);
    jointsAttente.set(id, { chatId, ...recu, nom, genre, taille });
    journal("joint_recu", { chat: chatId, genre, taille });
    return envoyerJson(res, 200, { id, nom, genre });
  }

  // Les fichiers joints d'un message, au moment de l'envoyer : rangés dans le dépôt, enregistrés (git), puis rendus
  // pour l'historique ({ fichier, genre, taille }) avec la ligne qui donne leurs chemins à l'agent.
  async function rangerJoints(t, enAttente) {
    const rel = dossierJoints(t);
    const places = [];
    for (const j of enAttente) {
      const p = placerJoint(config.depot, rel, j.chemin, j.nom);
      let taille = j.taille;
      try { taille = fs.statSync(path.join(config.depot, p.relatif)).size; } catch { /* rien */ }
      places.push({ ...p, genre: genreJoint(p.fichier), taille });
      fs.rmSync(j.dossier, { recursive: true, force: true });
      jointsAttente.delete(path.basename(j.dossier));
    }
    await synchro.pousserFichier(places.map((p) => p.relatif), `Studio : fichiers joints${t.slug ? ` (${t.slug})` : ""}`).catch(() => false);
    journal("joints_ranges", { slug: t.slug || undefined, n: places.length });
    rafraichir();
    return {
      joints: places.map((p) => ({ fichier: p.fichier, genre: p.genre, taille: p.taille })),
      ligne: ligneJoints(config.client?.prenom || config.prenom, config.depot, places),
    };
  }

  async function avantAction() {
    await copieGalerieMaintenant();
    try { await synchro.tirer(); } catch { /* hors ligne : on travaille avec ce qu'on a */ }
  }

  function exigerChat(chatId) {
    const t = typeDeChat(chatId);
    if (!t) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette conversation.", 404);
    if (t.slug) exigerSlug(t.slug);
    return t;
  }

  // Romain a retouché son brief dans le studio depuis le dernier message de ce chat (dates des
  // fichiers, jamais la mémoire du modèle) : le modèle doit relire le fichier avant d'y toucher.
  function briefRetouche(chatId, slug) {
    const h = pont.historique(chatId);
    const dernier = h.length ? Date.parse(h[h.length - 1].le) : NaN;
    if (!Number.isFinite(dernier)) return false;
    const format = instantane(config, slug, lireDepot(config.depot)).contenu.format;
    const d = dateBrief(config, slug, format);
    return Boolean(d && d > dernier + 1000);
  }

  function messagePourModele(chatId, t, texte) {
    if (pont.aUneSession(chatId)) {
      if (t.genre === "hoc" && briefRetouche(chatId, t.slug)) {
        return `${config.client?.prenom || config.prenom} a retouché son texte dans le studio depuis ton dernier message : relis le fichier avant d'y toucher.\n\n${texte}`;
      }
      return texte;
    }
    if (t.genre === "hoc") return `On travaille sur le contenu ${t.slug} (contenus/${t.slug}/).\n\n${texte}`;
    if (t.genre === "monteur") {
      const video = videoFace(config, t.slug);
      return `On travaille sur le contenu ${t.slug}. Vidéo face caméra : ${video || "aucune pour l'instant"}. Son script : ${ligneScript(config, t.slug)}.\n\n${texte}`;
    }
    return texte;
  }

  async function api(req, res, url) {
    const p = url.pathname.split("/").slice(2); // après /api/
    const m = req.method;
    // L'envoi d'une vidéo (plusieurs Go) se lit en flux : la limite de 1 Mo des routes JSON ne s'y applique pas.
    const estEnvoi = m === "POST" && ((p[0] === "cartes" && p[2] === "rushs" && p[3] === "envoyer" && p.length === 4)
      || (p[0] === "galerie" && p[1] === "envoyer" && p.length === 2)
      || (p[0] === "chats" && p[2] === "joints" && p.length === 3));
    const corps = m === "POST" && !estEnvoi ? await lireCorps(req) : {};

    if (m === "GET" && p[0] === "etat" && p.length === 1) {
      rafraichir();
      majARanger({ frais: true });
      return envoyerJson(res, 200, {
        cartes: [...cartes.values()],
        a_ranger: JSON.parse(aRangerJson),
        file: file.liste(),
        file_pause: file.vuePause?.() || null,
        version: VERSION,
        alertes: alertesDuStudio(),
        conso: consoDuStudio(),
        sync: synchro.etat,
        tournages: listeTournages(config),
        changements: publication.proposition(),
        config: {
          prenom: config.prenom,
          contact: config.contact,
          appli: config.appli?.nom || "Studio",
          // Le nom du compte Instagram, pour l'aperçu d'un post au récapitulatif (null : le prénom à la place).
          compte: config.client?.zernio?.compte || null,
          // Ressources gratuites (site réglé pour ce client) : entrée du menu, fichier du dossier, choix au
          // récapitulatif. Faux = rien de tout ça n'apparaît.
          ressources: ressourcesActives(config),
          // Qui pose le mot en commentaire : « studio » (choix au récapitulatif) ou « serveur » (Romain : rien à
          // choisir au moment de poster, le serveur le branche sur la vidéo qui l'annonce). Null sans ressources.
          ressources_mot: ressourcesActives(config) ? (motParLeServeur(config) ? "serveur" : "studio") : null,
          // Écran partagé (studio de Yoan, 23/11) : « Enregistrement d'écran » dans « Ajouter une vidéo ».
          ecran_partage: Boolean(config.client?.ecran_partage),
          // Ce qui est programmé rangé à part (studio de Yoan, 30/11) : section « Programmé » à gauche, planning des
          // 7 jours dans « Poster ». Faux (Romain) : programmé reste dans « En cours », liste dans « Poster ».
          planning_programmes: Boolean(config.client?.planning_programmes),
          // Changer ce qui est programmé (studio de Yoan, 01/12) : date, retrait, proposition du head of content.
          changer_programmation: Boolean(config.client?.changer_programmation),
          // Le lien en clair (studio de Yoan, 02/12) : le message privé du mot n'a plus de bouton, il finit par la ligne
          // du lien. Faux (Romain) : le champ « Bouton » reste.
          lien_en_clair: Boolean(config.client?.message_lien_en_clair),
          // Les réponses publiques sous le commentaire, retouchables (studio de Yoan, 02/12).
          reponses_modifiables: Boolean(config.client?.reponses_modifiables),
          // Le son d'Instagram sous un reel, choisi au récapitulatif (studio de Yoan, 10/12). Faux (Romain) : aucune section.
          choix_son: Boolean(config.client?.choix_son),
          // La chaîne YouTube reliée (studio de Yoan, 11/12) : une vidéo YouTube montée se programme depuis Poster. Faux
          // (Romain, et tant que zernio.youtube est vide) : elle ne part pas d'ici.
          youtube: /^[0-9a-f]{24}$/.test(String(config.client?.zernio?.youtube || "")),
          // Les sons dans la Galerie (studio de Yoan, 30/11) : catégorie « Sons », import de fichiers audio.
          galerie_sons: Boolean(config.client?.galerie_sons),
          // La Galerie d'abord (studio de Yoan, 30/11) : tout arrive dans la Galerie, le client choisit les fichiers de
          // chaque vidéo ; plus de rangement. Les types de la Galerie viennent du fichier du client.
          galerie_d_abord: gda,
          galerie_types: typesGalerie(config),
          // Le plan de tournage vidéo par vidéo (studio de Yoan, 04/12) : chaque vidéo avec sa face caméra puis ses plans, ce
          // qui est fait remonte en haut, ce qu'il ne fait pas descend en bas. Faux (Romain) : sections par type, comme avant.
          tournage_par_video: Boolean(config.client?.tournage_par_video),
          // Les déclinaisons de ce qui marche (studio de Yoan, 04/12) : dossier « Déclinaisons » entre les idées et « En cours ».
          declinaisons: declinaisonsActives(config),
          // Le dossier d'arrivée dans iCloud Drive (studio de Yoan, 03/12) : son nom (« Studio »), pour que les textes
          // disent où enregistrer ses vidéos. Null : Téléchargements et AirDrop (Romain).
          // Galerie en ligne (19/12/2026) : le dossier d'arrivée n'est plus lu, les textes parlent du raccourci.
          arrivees_icloud: stockage ? null : nomICloud(config.arrivees),
          ...(stockage ? { stockage: true } : {}),
          // La page « Paramètres » (04/12/2026) : seulement pour un client dont la veille a une liste réglable.
          parametres: comptesVeilleActifs(config),
          // La page « Poster » en calendrier (studio de Yoan, 04/12) : grille des semaines, tiroir des prêts, panneau
          // « Poster des contenus ». Faux (Romain) : l'ancienne page « Poster » reste.
          poster_calendrier: posterCalendrierActif(config),
          // « Plusieurs vidéos au montage » (22/12/2026) : faux chez Yoan, qui donne un brief différent à chaque montage.
          // Seulement quand il est coupé : rien de neuf dans la réponse chez Romain.
          ...(config.client?.montages_en_lot === false ? { montages_en_lot: false } : {}),
          // Le test d'accroches (studio de Yoan, 19/12) : le réglage complété, seulement quand les outils du head of
          // content suivent ; null sinon (Romain : rien de neuf nulle part).
          test_accroches: testAccrochesActif(config),
          // Les plateformes « bientôt » (05/12, Romain : LinkedIn) : grisées là où l'on choisit où part un contenu.
          plateformes_bientot: plateformesBientot(config),
          // Les étiquettes des contenus (studio de Yoan, 13/12) : pastille, choix dans la vue, filtre. Faux (Romain) : rien.
          etiquettes: etiquettesActives(config),
          jours_par_defaut: config.publication?.jours_par_defaut || [],
          heures_par_defaut: config.publication?.heures_par_defaut || {},
        },
        // Les filtres de la page « Poster » choisis la dernière fois (écrits par le serveur, relus à chaque ouverture).
        ...(posterCalendrierActif(config) ? { poster_filtres: lireFiltres(config) } : {}),
        // Les étiquettes déjà utilisées, la plus portée d'abord (proposées en un clic dans la vue d'un contenu).
        ...(etiquettesActives(config) ? { etiquettes: etiquettesConnues([...cartes.values()]) } : {}),
      });
    }

    if (p[0] === "cartes" && p.length >= 2) {
      const slug = exigerSlug(decodeURIComponent(p[1]));
      // La vignette du hook d'un reel monté (lot 10) : fabriquée une fois par version de la vidéo.
      if (m === "GET" && p[2] === "vignette" && p.length === 3) {
        const f = await vignetteReel(config, slug);
        if (!f) throw new ErreurStudio("INTROUVABLE", "Pas de vignette pour ce contenu.", 404);
        return servirFichier(req, res, f, { cache: "private, max-age=86400" });
      }
      // Les autres fichiers du dossier (19/11) : images et textes seulement, en lecture, confinés au dossier du
      // contenu ; aucun script ne s'exécute (un SVG s'affiche en <img>, et la page servie seule est bac à sable).
      if (m === "GET" && p[2] === "fichiers" && p.length >= 4) {
        const seg = segmentsSurs(p.slice(3));
        const f = seg && fichierAutre(path.join(config.depot, "contenus", slug), seg);
        if (!f) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce fichier.", 404);
        return servirFichier(req, res, f, { cache: "private, max-age=86400",
          entetes: { "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox", "Content-Disposition": "inline" } });
      }
      // La mindmap d'un reel en écran partagé (14/12/2026) : la page telle qu'elle sera filmée, pour le cadre de son
      // entrée « Mindmap » ; autonome et isolée (mindmap.mjs). Toujours une page : la mindmap, ou une phrase claire.
      if (m === "GET" && p[2] === "mindmap" && p.length === 3) {
        if (!aUneMindmap(config, slug)) throw new ErreurStudio("INTROUVABLE", "Ce contenu n'a pas de mindmap.", 404);
        const r = reponseMindmap(await construireMindmap(config, slug));
        if (r.statut !== 200) journal("mindmap_illisible", { slug, statut: r.statut });
        res.writeHead(r.statut, { ...r.entetes, "Content-Length": Buffer.byteLength(r.corps) });
        return res.end(req.method === "HEAD" ? undefined : r.corps);
      }
      if (m === "GET" && p.length === 2) {
        const d = detail(config, slug, etatLocal());
        if (!d) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
        // Galerie d'abord : la fin de montage (garder ou supprimer chaque fichier), une fois la vidéo fabriquée.
        if (gda && d.format !== "carrousel") d.fin_montage = finDeMontage(config, slug, { actif: pont.actif(`${slug}:monteur`), actions: file.liste(), cartes: [...cartes.values()] });
        if (d.miniature) {
          if (veilleMiniatures.occupe(slug)) d.miniature.en_cours = true;
          const er = veilleMiniatures.erreur(slug, d.miniature);
          if (er && d.miniature.etat === "a_mettre_a_jour") d.miniature.erreur = er;
        }
        return envoyerJson(res, 200, d);
      }
      // La miniature d'une vidéo YouTube (11/12/2026) : revenir à une version, l'ouvrir dans Blender, refaire l'image.
      if (m === "POST" && p[2] === "miniature" && p.length === 4 && miniatureActive(config)) {
        rafraichir();
        exigerMiniature(config, cartes.get(slug));
        if (p[3] === "version") {
          await revenirVersion(config, slug, corps.version);
          journal("miniature_version", { slug, version: Number(corps.version) });
        } else if (p[3] === "blender") {
          await ouvrirDansBlender(config, slug);
          journal("miniature_blender", { slug });
        } else if (p[3] === "rendre") {
          await refaireImage(config, slug, "studio");
          journal("miniature_rendue", { slug });
        } else {
          throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce que tu demandes.", 404);
        }
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "telecharger" && p.length === 3) {
        // Une seule version d'un reel à versions ({ version: "v2" }), chez un client qui a le test d'accroches (22/12/2026).
        if (corps.version !== undefined && corps.version !== null && testAccrochesActif(config)) {
          const titre = [...cartes.values()].find((c) => c.slug === slug)?.titre || null;
          const v = await telechargerVersion(config, slug, corps.version, { titre, montrer: process.env.STUDIO_SANS_FINDER !== "1" });
          if (!v) throw new ErreurStudio("INTROUVABLE", "Cette version n'est pas encore fabriquée.", 404);
          journal("video_telechargee", { slug, version: corps.version, nom: v.nom });
          return envoyerJson(res, 200, { nom: v.nom });
        }
        const r = await telechargerVideo(config, slug, { montrer: process.env.STUDIO_SANS_FINDER !== "1" });
        if (!r) throw new ErreurStudio("INTROUVABLE", "Pas encore de vidéo montée pour ce contenu.", 404);
        journal("video_telechargee", { slug, nom: r.nom });
        return envoyerJson(res, 200, { nom: r.nom });
      }
      // « Télécharger cette slide » ({ slide: n }) ou « Tout télécharger » (sans slide : un zip au nom du contenu) :
      // dans Téléchargements, comme la vidéo. Aucun chemin n'est reçu ni rendu : le nom du fichier seulement.
      if (m === "POST" && p[2] === "slides" && p[3] === "telecharger" && p.length === 4) {
        const n = corps.slide === undefined || corps.slide === null ? null : corps.slide;
        if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 99)) throw new ErreurStudio("REQUETE", "Je ne trouve pas cette slide.", 400);
        const titre = [...cartes.values()].find((c) => c.slug === slug)?.titre || null;
        const r = await telechargerSlides(config, slug, { n, titre, montrer: process.env.STUDIO_SANS_FINDER !== "1" });
        if (!r) throw new ErreurStudio("INTROUVABLE", n === null ? "Ce carrousel n'a pas encore d'images." : "Je ne trouve pas cette slide.", 404);
        journal("slides_telechargees", { slug, slide: n, nom: r.nom });
        return envoyerJson(res, 200, { nom: r.nom });
      }
      if (m === "POST" && p[2] === "valider") {
        await outilClic("etat.py", ["valider", slug], "valider");
        // Le head of content enregistre la matière et le statut de la semaine (contrat, section 10). Actions directes :
        // en fond, sans rien montrer d'attente (la carte n'est pas « en cours », ses retouches restent libres) ; sa
        // réponse arrive dans le chat. S'il échoue, la validation reste faite.
        const chat = `${slug}:hoc`;
        pont.envoyer(chat, {
          texte: "J'ai validé ce contenu.",
          envoi: messagePourModele(chat, typeDeChat(chat), `J'ai validé le contenu ${slug}.`),
          romain: true,
          discret: actionsDirectes,
        });
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "brief" && p.length === 3) {
        // Romain retouche son brief (lot 9) : écrit par outils/brief.py, jamais par le modèle.
        const occupe = pont.actifVisible(`${slug}:hoc`)
          || file.liste().some((a) => a.slug === slug && ["script", "mise_en_page"].includes(a.type) && ["en_cours", "en_file"].includes(a.statut));
        if (occupe) throw new ErreurStudio("OCCUPE", "Je travaille encore sur ce texte : attends que j'aie fini pour le retoucher.", 409);
        const entree = {};
        // Vidéo YouTube (11/12) : son titre et sa description se retouchent comme la légende d'un reel.
        // Le texte par partie (studio de Yoan, 28/12/2026) : corps, fins d'un brief à versions, une accroche par numéro.
        for (const k of ["texte", "plans", "legende", "titre_youtube", "description_youtube", "corps", "fin_essai", "fin_normale"]) {
          if (corps[k] === undefined) continue;
          if (typeof corps[k] !== "string") throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
          entree[k] = corps[k].slice(0, 20000);
        }
        if (corps.accroches !== undefined) {
          const a = corps.accroches;
          if (!a || typeof a !== "object" || Array.isArray(a)) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
          const ok = Object.entries(a).filter(([n, t]) => /^\d{1,2}$/.test(n) && typeof t === "string").slice(0, 20);
          if (!ok.length || ok.length !== Object.keys(a).length) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
          entree.accroches = Object.fromEntries(ok.map(([n, t]) => [n, t.slice(0, 2000)]));
        }
        if (corps.slides !== undefined) {
          if (!Array.isArray(corps.slides)) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
          entree.slides = corps.slides.slice(0, 30).map((s) => {
            const r = { n: Number(s?.n) };
            if (!Number.isInteger(r.n) || r.n < 1) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
            for (const k of ["titre", "texte", "surtitre", "bandeau", "punch", "closer", "chute", "action"]) if (typeof s?.[k] === "string") r[k] = s[k].slice(0, 2000);
            for (const k of ["etapes", "liste"]) if (Array.isArray(s?.[k])) r[k] = s[k].slice(0, 20).map((x) => String(x ?? "").slice(0, 500));
            return r;
          });
        }
        if (!Object.keys(entree).length) throw new ErreurStudio("RIEN", "Rien à enregistrer.", 400);
        // Une ligne de plan enlevée à la main : refusée si ce plan est déjà filmé (comme le bouton « Retirer »).
        const partis = entree.plans === undefined ? [] : plansPartis(slug, entree.plans);
        if (partis.length && dejaFilme(config, lireDepot(config.depot).tournages, slug, partis)) throw new ErreurStudio("DEJA_FILME", DEJA_FILME, 409);
        const empreinte = typeof corps.empreinte === "string" && /^sha256:[0-9a-f]{64}$/.test(corps.empreinte) ? corps.empreinte : null;
        const dossierTmp = path.join(config.home, "tmp");
        fs.mkdirSync(dossierTmp, { recursive: true });
        const tmp = path.join(dossierTmp, `brief-${crypto.randomBytes(6).toString("hex")}.json`);
        fs.writeFileSync(tmp, JSON.stringify(entree));
        let r;
        try {
          r = await outilClic("brief.py", ["ecrire", slug, "--depuis", tmp, ...(empreinte ? ["--empreinte", empreinte] : [])], "brief");
        } finally {
          fs.rmSync(tmp, { force: true });
        }
        if (entree.plans !== undefined) apresGalerie({ slug });   // un plan retiré ne réserve plus rien dans la Galerie
        rafraichir();
        return envoyerJson(res, 200, { empreinte: /empreinte=(sha256:[0-9a-f]+)/.exec(r.sortie)?.[1] || null });
      }
      // Retirer un plan du brief d'un clic (22/11/2026) : réécrit par outils/brief.py retirer-plan, jamais par le modèle.
      // Sa comparaison à la Galerie et les choix du client suivent les autres plans ; un plan de tournage déjà écrit ne
      // le demande plus (prisesEffectives). Refusé une fois la vidéo tournée, ou quand ce plan est déjà filmé.
      if (m === "POST" && p[2] === "plans" && p.length === 5 && p[4] === "retirer") {
        const n = Number(p[3]);
        const texte = typeof corps.texte === "string" ? corps.texte.slice(0, 4000) : "";
        if (!Number.isInteger(n) || n < 1 || n > 99 || !texte.trim()) throw new ErreurStudio("PLAN", "Je ne trouve plus ce plan dans ton brief : recharge.", 400);
        const occupe = pont.actifVisible(`${slug}:hoc`)
          || file.liste().some((a) => a.slug === slug && ["script", "tournage"].includes(a.type) && ["en_cours", "en_file"].includes(a.statut))
          || file.liste().some((a) => a.type === "tournage" && (a.slugs || []).includes(slug) && ["en_cours", "en_file"].includes(a.statut));
        if (occupe) throw new ErreurStudio("OCCUPE", "Je travaille encore sur ce brief ou sur son plan de tournage : attends que j'aie fini pour retirer un plan.", 409);
        const lu = lireDepot(config.depot);
        const inst = instantane(config, slug, lu);
        if (!estVideo(inst.contenu.format)) throw new ErreurStudio("FORMAT", "Ce contenu n'a pas de plans à tourner.", 400);
        const st = stadeDe(inst.contenu, inst.fichiers, etatLocal()).stade;
        if (!["script_ecrit", "valide", "tournage_prevu"].includes(st)) {
          throw new ErreurStudio("TROP_TARD", "Ta vidéo est déjà tournée : ce plan ne se retire plus d'ici. Si tu ne veux pas t'en servir, dis-le au montage.", 409);
        }
        const plan = plansDuScript(lireTexte(path.join(config.depot, "contenus", slug, "script.md"), "") || "").find((x) => x.n === n);
        if (!plan || plan.texte.replace(/\s+/g, " ").trim() !== texte.replace(/\s+/g, " ").trim()) throw new ErreurStudio("CHANGE", PHRASE_CHANGE, 409);
        if (dejaFilme(config, lu.tournages, slug, [plan])) throw new ErreurStudio("DEJA_FILME", DEJA_FILME, 409);
        const empreinte = typeof corps.empreinte === "string" && /^sha256:[0-9a-f]{64}$/.test(corps.empreinte) ? corps.empreinte : null;
        const r = await outilClic("brief.py", ["retirer-plan", slug, String(n), "--texte", plan.texte, ...(empreinte ? ["--empreinte", empreinte] : [])], "retirer_plan");
        journal("plan_retire", { slug, n, type: plan.type });
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, { empreinte: /empreinte=(sha256:[0-9a-f]+)/.exec(r.sortie)?.[1] || null, stade: st });
      }
      if (m === "POST" && p[2] === "accroche" && p.length === 3) {
        // Romain choisit son accroche (lot 12) : écrite par outils/brief.py, jamais par le modèle.
        const n = Number(corps.n);
        if (!Number.isInteger(n) || n < 1 || n > 20) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
        const occupe = pont.actifVisible(`${slug}:hoc`)
          || file.liste().some((a) => a.slug === slug && a.type === "script" && ["en_cours", "en_file"].includes(a.statut));
        if (occupe) throw new ErreurStudio("OCCUPE", "Je travaille encore sur ce texte : attends que j'aie fini pour changer l'accroche.", 409);
        const inst = instantane(config, slug, lireDepot(config.depot));
        const st = stadeDe(inst.contenu, inst.fichiers, etatLocal()).stade;
        if (!["script_ecrit", "valide", "tournage_prevu"].includes(st)) {
          throw new ErreurStudio("TROP_TARD", "Ta vidéo est déjà tournée : l'accroche ne se change plus ici. Dis-le à ton monteur si besoin.", 409);
        }
        const empreinte = typeof corps.empreinte === "string" && /^sha256:[0-9a-f]{64}$/.test(corps.empreinte) ? corps.empreinte : null;
        const r = await outilClic("brief.py", ["accroche", slug, String(n), ...(empreinte ? ["--empreinte", empreinte] : [])], "accroche");
        rafraichir();
        return envoyerJson(res, 200, { empreinte: /empreinte=(sha256:[0-9a-f]+)/.exec(r.sortie)?.[1] || null });
      }
      if (estEnvoi) return recevoirEnvoi(req, res, slug, url);
      if (m === "POST" && p[2] === "rushs" && p[3] === "type" && p.length === 4) {
        const id = String(corps.id || "");
        const mm = /^(face|b-roll)\/([^/\\]+)$/.exec(id);
        if (!mm || mm[2].startsWith(".")) throw new ErreurStudio("INTROUVABLE", "Je ne trouve plus ce fichier.", 404);
        const nouveau = corps.type;
        if (!["face", "b-roll"].includes(nouveau) || nouveau === mm[1]) throw new ErreurStudio("TYPE", MESSAGE_GENERIQUE, 400);
        exigerMontageLibre(slug, { stadeExact: true });
        if (rangementEnCours || verrouPris(config.media)) throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
        // Galerie d'abord : un fichier choisi dans la Galerie change de type là-bas, et son lien suit (face/ <-> b-roll/).
        const lgType = gda ? lienVersId(mm[2]) : null;
        if (lgType && galerieDe(config).fiche(lgType.id)) await outilGalerie(config, ["type", lgType.id, nouveau]);
        else await file.suivre("rangement", { slug }, () => changerTypeRush(config, { slug, type: mm[1], nom: mm[2], nouveau }));
        await copierBibliotheque().catch(() => {});
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "rushs" && p[3] === "retirer" && p.length === 4) {
        const id = String(corps.id || "");
        const mm = /^(face|b-roll|photos|ecran)\/([^/\\]+)$/.exec(id);
        if (!mm || mm[2].startsWith(".")) throw new ErreurStudio("INTROUVABLE", "Je ne trouve plus ce fichier.", 404);
        const lu = lireDepot(config.depot);
        const inst = instantane(config, slug, lu);
        const st = stadeDe(inst.contenu, inst.fichiers, etatLocal()).stade;
        const montage = pont.actif(`${slug}:monteur`)
          || file.liste().some((a) => a.slug === slug && a.type === "montage" && ["en_cours", "en_file"].includes(a.statut));
        if (st !== "rushs_recus" || montage) {
          throw new ErreurStudio("TROP_TARD", "Le montage a déjà commencé avec ces vidéos : dis dans le chat du montage ce qui ne va pas.", 409);
        }
        const type = mm[1] === "photos" ? "photo" : mm[1];
        // Un fichier de la Galerie (lot 15) : seul son lien part, il reste dans la Galerie (l'interface le dit).
        const lg = type !== "face" && type !== "ecran" || gda ? lienVersId(mm[2]) : null;
        const deGalerie = Boolean(lg && galerieDe(config).fiche(lg.id));
        await file.suivre("rangement", { slug }, () => retirerRush(config, { slug, type, nom: mm[2] }));
        await copierBibliotheque().catch(() => {});
        if (deGalerie) apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, deGalerie ? { galerie: true } : {});
      }
      // Le head of content envoie au montage (studio, 13/12/2026 ; outil serveur/au-montage.mjs) : il ne monte jamais
      // lui-même. Pas encore monté : le chemin du bouton « Envoyer au montage » (mêmes contrôles, action « montage » de la
      // file, carte, barre), avec la demande du client pour le monteur. Déjà monté ou commencé : la demande part dans le
      // chat Montage comme un message tapé là (le monteur seul décide du montage). Déjà en cours : transmise aussi.
      if (m === "POST" && p[2] === "au-montage" && p.length === 3) {
        const demande = (texteCourt(corps.message, 4000) || "").trim() || null;
        const d = detail(config, slug, etatLocal());
        if (!d) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
        const titre = String(d.titre || slug).replace(/\*/g, "");
        if (!estVideo(d.format)) throw new ErreurStudio("PAS_UNE_VIDEO", `« ${titre} » n'est pas une vidéo : il n'a pas de montage.`, 409);
        const chatId = `${slug}:monteur`;
        const montages = file.liste().filter((a) => a.slug === slug && a.type === "montage" && a.statut !== "efface");
        // Déjà en cours (Yoan, 13/12/2026 : « fais suivre la demande au monteur directement ») : le monteur travaille, la
        // demande entre dans sa session comme un message tapé dans Montage ; le montage attend son tour, elle s'ajoute à
        // celle que porte l'action et lui arrive au départ. Jamais une deuxième action.
        const enAttente = montages.find((a) => a.statut === "en_file");
        if (pont.actif(chatId) || montages.some((a) => a.statut === "en_cours")) {
          if (!demande) throw new ErreurStudio("VIDE", "Dis ce que tu veux changer au montage, je le transmets à ton monteur.", 400);
          file.repriseParRomain(chatId);
          const prenomEnCours = config.client?.prenom || config.prenom || "la personne";
          pont.envoyer(chatId, { texte: bulleDemande(demande), romain: true, besoin: { slug },
            envoi: messagePourModele(chatId, typeDeChat(chatId), `${prenomEnCours} a demandé ceci pour ce montage, pendant que tu y travailles, dans son chat avec son head of content, qui te le transmet : « ${demande} »`) });
          journal("au_montage_hoc", { slug, chemin: "chat", en_cours: true });
          rafraichir();
          return envoyerJson(res, 200, { chemin: "chat", message: "C'est transmis à ton monteur, qui travaille déjà dessus : tu suis dans Montage de ce contenu." });
        }
        if (enAttente) {
          // La vraie action de la file (liste() rend des copies).
          const vraie = file.trouver(enAttente.id);
          if (demande && vraie) { vraie.demande = vraie.demande ? `${vraie.demande} ; ${demande}` : demande; file.sauver(); }
          journal("au_montage_hoc", { slug, chemin: "file", en_attente: true, demande: Boolean(demande) });
          rafraichir();
          return envoyerJson(res, 200, { chemin: "file", action: enAttente.id,
            message: "Le montage attend son tour : ta demande part avec lui, tu suis dans Montage de ce contenu." });
        }
        const inst = instantane(config, slug, lireDepot(config.depot));
        const st = stadeDe(inst.contenu, inst.fichiers, etatLocal()).stade;
        const dejaMonte = montages.length > 0 || ["planche", "monte", "programme", "publie"].includes(st);
        if (!dejaMonte) {
          exigerVideoTournee(slug, titre);
          const r = await ajouterAuMontage([slug], demande ? { demande } : {});
          journal("au_montage_hoc", { slug, chemin: "file", demande: Boolean(demande) });
          rafraichir();
          return envoyerJson(res, 200, { chemin: "file", action: r.actions[0]?.id || null,
            message: "C'est parti au montage : tu suis dans Montage de ce contenu." });
        }
        if (!demande) throw new ErreurStudio("VIDE", "Dis ce que tu veux changer au montage, je le transmets à ton monteur.", 400);
        if (!existe(path.join(config.media, slug))) throw new ErreurStudio("PAS_DE_VIDEO", `Il n'y a pas encore de vidéo tournée pour « ${titre} ».`, 409);
        if (!pont.actif(chatId)) await avantAction();
        file.repriseParRomain(chatId);
        const prenom = config.client?.prenom || config.prenom || "la personne";
        pont.envoyer(chatId, { texte: bulleDemande(demande), romain: true, besoin: { slug },
          envoi: messagePourModele(chatId, typeDeChat(chatId), `${prenom} a demandé ceci pour ce montage dans son chat avec son head of content, qui te le transmet : « ${demande} »`) });
        journal("au_montage_hoc", { slug, chemin: "chat" });
        rafraichir();
        return envoyerJson(res, 200, { chemin: "chat", message: "C'est transmis à ton monteur : tu suis dans Montage de ce contenu." });
      }
      if (m === "POST" && p[2] === "jour") {
        const jour = corps.jour === null || corps.jour === undefined || corps.jour === "" ? "aucun" : exigerJour(corps.jour);
        await outilClic("etat.py", ["jour", slug, jour], "jour");
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      // L'aperçu du montage (lot 8, contrat section 16) : une note de correction, ou « Fabrique la vidéo ». Les deux
      // partent au chat du monteur ; la note s'écrit d'abord dans notes-apercu.json du dossier de montage (l'état vient
      // des fichiers). Aucune édition directe du montage.
      if (m === "POST" && p[2] === "apercu" && p.length === 4 && ["notes", "fabriquer", "garder"].includes(p[3])) {
        // Le dossier du montage : face/, ou b-roll/ quand le montage est parti d'un plan rangé là (filet, 2026-12-05).
        const faceDir = dossierMontage(config.media, slug);
        const a = apercuDe(faceDir);
        if (!a) throw new ErreurStudio("PAS_D_APERCU", "Il n'y a pas encore d'aperçu pour ce montage.", 409);
        const dossier = path.join(faceDir, a.dossier);
        const chat = `${slug}:monteur`;
        // « Garder la vidéo déjà fabriquée » : cet aperçu est écarté (un aperçu refait ensuite reviendra).
        if (p[3] === "garder") {
          if (!retoucheEnAttente(faceDir)) throw new ErreurStudio("PAS_DE_RETOUCHE", "Il n'y a pas de correction en attente pour cette vidéo.", 409);
          if (pont.actif(chat)) throw new ErreurStudio("OCCUPE", "Ton monteur travaille encore : attends qu'il ait fini.", 409);
          ecrireJson(path.join(dossier, "apercu-ecarte.json"), { fait: Math.round(a.fait), le: isoZurich() });
          rafraichir();
          return envoyerJson(res, 200, {});
        }
        const prenom = config.client?.prenom || config.prenom || "la personne";
        let texte, envoi;
        if (p[3] === "notes") {
          const total = Number(lireJson(path.join(dossier, "apercu", "apercu.json"), null)?.images) || 0;
          const image = Number(corps.image);
          if (!Number.isInteger(image) || image < 0 || (total && image >= total)) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
          const t = typeof corps.texte === "string" ? corps.texte.trim().slice(0, 2000) : "";
          if (!t) throw new ErreurStudio("VIDE", "Écris ce que tu veux changer, puis envoie.", 400);
          const traits = traitsPropres(corps.traits);
          const zone = zoneDe(traits);
          const notes = notesApercu(dossier);
          // Test d'accroches : la partie et les versions touchées par la note, et la phrase de portée pour le monteur.
          const { note, portee } = noteVersions(config, slug, dossier, { n: notes.reduce((x, y) => Math.max(x, Number(y.n) || 0), 0) + 1,
            le: isoZurich(), image, instant: Math.round(image / 30 * 1000) / 1000, texte: t, zone, traits, selection: corps.selection });
          ecrireJson(path.join(dossier, "notes-apercu.json"), { notes: [...notes, note] });
          texte = `À ${instantLisible(image)} (image ${image}) : ${t}${zone ? " (zone entourée)" : ""}`;
          const ou = zone
            ? `Zone entourée sur l'écran (en part de la largeur et de la hauteur, depuis le coin en haut à gauche) : x de ${zone.x} à ${Math.round((zone.x + zone.l) * 1000) / 1000}, y de ${zone.y} à ${Math.round((zone.y + zone.h) * 1000) / 1000} (traits complets dans le fichier).`
            : "Pas de zone entourée.";
          envoi = `Note de correction de ${prenom} sur l'aperçu, n°${note.n} dans ${path.join(dossier, "notes-apercu.json")} : `
            + `image ${image} de la vidéo coupée (${note.instant} s). « ${t} » ${ou}${portee ? ` ${portee}` : ""}`;
        } else {
          if (pont.actif(chat)) throw new ErreurStudio("OCCUPE", "Ton monteur travaille encore : attends qu'il ait fini pour fabriquer la vidéo.", 409);
          texte = "C'est bon, fabrique la vidéo.";
          envoi = `${prenom} a validé l'aperçu (bouton « Fabrique la vidéo »). Fabrique la vidéo avec les couches de l'aperçu `
            + `(${path.join(dossier, "apercu", "apercu.json")}, « couches »), puis vérifie-la comme d'habitude.`;
        }
        if (!pont.actif(chat)) await avantAction();
        file.repriseParRomain(chat);
        pont.envoyer(chat, { texte, envoi: messagePourModele(chat, typeDeChat(chat), envoi), romain: true, besoin: { slug }, fabrication: p[3] === "fabriquer" });
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      // Galerie d'abord (studio de Yoan) : « Choisir dans la Galerie » de l'onglet Montage. Les fichiers cochés par le client
      // (face caméra, écran, b-roll, photo) sont posés dans le contenu au dossier de leur type, par lien, comme le faisait
      // le rangement : l'état du contenu et le monteur les voient sans autre changement.
      if (m === "POST" && p[2] === "galerie" && p[3] === "choisir" && p.length === 4) {
        if (!gda) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
        const ids = Array.isArray(corps.ids) ? [...new Set(corps.ids.map(String))] : [];
        if (!ids.length || ids.length > 60 || ids.some((x) => !ID_GALERIE.test(x))) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        exigerMontageLibre(slug);
        // Galerie en ligne : les originaux qui ne sont plus sur le Mac sont récupérés d'abord (attente comprise).
        const rapatries = await rapatrierAvant(ids);
        const r = await outilGalerie(config, ["choisir", slug, ...ids]);
        const poses = [...r.sortie.matchAll(/^POSE \S+ -> \S+\/(\S+)$/gm)].map((x) => x[1]);
        journal("galerie_choisir", { slug, n: ids.length, dossiers: poses });
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, { poses: poses.length, ...(stockage ? { rapatries } : {}) });
      }
      // Ajouter un plan de la Galerie pendant le montage (06/12/2026), depuis le chat du monteur : le client coche un ou
      // plusieurs plans (b-rolls, photos) et dit s'il veut où les mettre. Les fichiers sont posés dans le contenu par le
      // même chemin que « Choisir dans la Galerie » (lien, utilisation notée dans la fiche), puis un message part au
      // monteur avec le chemin posé, la description et la note : il attend son tour comme un message tapé (le pont
      // l'écrit à la suite pendant un tour). Seulement une fois le montage commencé (avant : l'onglet Montage).
      if (m === "POST" && p[2] === "galerie" && p[3] === "au-montage" && p.length === 4) {
        if (!gda) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
        const ids = Array.isArray(corps.ids) ? [...new Set(corps.ids.map(String))] : [];
        if (!ids.length || ids.length > PLANS_AU_MONTAGE || ids.some((x) => !ID_GALERIE.test(x))) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        const note = texteCourt(corps.note, 1000);
        const g = galerieDe(config);
        for (const x of ids) {
          const f = g.fiche(x);
          if (!f) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
          if (!["b-roll", "photo"].includes(f.type)) throw new ErreurStudio("TYPE", "Ici, tu ajoutes des plans et des photos. Pour le reste, dis-le à ton monteur dans le chat.", 400);
        }
        const chatId = `${slug}:monteur`;
        if (!existe(path.join(config.media, slug))) throw new ErreurStudio("PAS_DE_VIDEO", "Il n'y a pas encore de vidéo pour ce contenu.", 409);
        if (!montageCommence(slug)) throw new ErreurStudio("PAS_COMMENCE", "Ton montage n'a pas encore commencé : choisis tes fichiers dans l'onglet Montage.", 409);
        const rapatries = await rapatrierAvant(ids);
        // Un rangement tient le dossier des vidéos quelques secondes : on attend qu'il le rende au lieu de refuser.
        let r = null;
        for (let essai = 0; !r; essai++) {
          try { r = await outilGalerie(config, ["choisir", slug, ...ids]); }
          catch (e) { if (e.code !== "OCCUPE" || essai >= ESSAIS_VERROU) throw e; await new Promise((ok) => setTimeout(ok, DELAI_VERROU_MS)); }
        }
        const poses = [...r.sortie.matchAll(/^POSE (\S+) -> \S+\/(\S+)$/gm)].map((x) => ({ id: x[1], dossier: x[2] }));
        const msg = messagePlansAjoutes(config, slug, poses, note);
        if (!pont.actif(chatId)) await avantAction();
        file.repriseParRomain(chatId);
        pont.envoyer(chatId, { texte: msg.bulle, envoi: messagePourModele(chatId, typeDeChat(chatId), msg.envoi), romain: true, besoin: { slug } });
        journal("galerie_au_montage", { slug, n: poses.length, note: Boolean(note), dossiers: poses.map((x) => x.dossier) });
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, { poses: poses.length, ...(stockage ? { rapatries } : {}) });
      }
      // Galerie d'abord : la fin de montage. La vidéo est fabriquée et vérifiée (stade « monté » ou après, plus de montage
      // en cours) ; pour chaque fichier de la Galerie posé dans ce contenu, « garder » ou « supprimer » (Corbeille du Mac,
      // récupérable). Chemin mécanique, sans Claude (outil de la Galerie, « trier »).
      if (m === "POST" && p[2] === "fin-montage" && p.length === 3) {
        if (!gda) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
        const fin = finDeMontage(config, slug, { actif: pont.actif(`${slug}:monteur`), actions: file.liste(), cartes: [...cartes.values()] });
        if (!fin?.ouvert) throw new ErreurStudio("PAS_ENCORE", "Ta vidéo n'est pas encore fabriquée : tes fichiers servent encore au montage.", 409);
        const choix = corps.choix && typeof corps.choix === "object" && !Array.isArray(corps.choix) ? corps.choix : {};
        const permis = new Set(fin.fichiers.map((x) => x.id));
        const voulu = {};
        for (const x of fin.fichiers) {
          const c = choix[x.id];
          voulu[x.id] = c === "supprimer" && x.supprimable ? "supprimer" : c === "garder" || c === "supprimer" ? "garder" : x.propose;
        }
        if (Object.keys(choix).some((k) => !permis.has(k))) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        const tmp = path.join(config.home, "envois", `fin-${slug}-${Date.now()}.json`);
        fs.mkdirSync(path.dirname(tmp), { recursive: true });
        ecrireJson(tmp, { choix: voulu });
        try {
          const r = await outilGalerie(config, ["trier", slug, "--depuis", tmp]);
          journal("fin_montage", { slug, corbeille: Number(r.champs.corbeille || 0), garde: Number(r.champs.garde || 0) });
        } finally { fs.rmSync(tmp, { force: true }); }
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, finDeMontage(config, slug, { actif: pont.actif(`${slug}:monteur`), actions: file.liste(), cartes: [...cartes.values()] }));
      }
      // Lot 15 : poser un fichier de la Galerie dans ce contenu (une photo sur une slide de carrousel, un b-roll dans un
      // reel), ou l'en retirer. Le fichier reste dans la Galerie ; le contenu le reçoit par lien physique.
      if (m === "POST" && p[2] === "galerie" && ["poser", "retirer"].includes(p[3]) && p.length === 4) {
        const id = String(corps.id || "");
        if (!ID_GALERIE.test(id)) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        const slide = corps.slide == null ? null : Number(corps.slide);
        if (slide != null && !(Number.isInteger(slide) && slide >= 1 && slide <= 99)) throw new ErreurStudio("SLIDE", "Je ne trouve pas cette slide.", 400);
        if (p[3] === "poser") exigerMontageLibre(slug);
        // Chez un client qui partage ses b-rolls (Yoan) : c'est son choix, l'outil ne bloque pas un plan déjà utilisé.
        const parToi = p[3] === "poser" && config.client?.reutiliser_brolls === true ? ["--par", "toi"] : [];
        await outilGalerie(config, [p[3], slug, id, ...(slide ? ["--slide", String(slide)] : []), ...parToi]);
        journal(`galerie_${p[3]}`, { slug, slide: slide || undefined });
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      // Lot 15, plans du brief : « J'en tourne un nouveau » (tourner), « Prends plutôt celui-là » (stock + id), ou
      // revenir à la proposition. Écrit par l'outil (stock-choix.json), liens posés ou retirés, poussé.
      if (m === "POST" && p[2] === "plans" && p.length === 4) {
        const n = Number(p[3]);
        const choix = String(corps.choix || "");
        if (!Number.isInteger(n) || n < 1 || !["tourner", "stock", "proposition"].includes(choix)) throw new ErreurStudio("PLAN", "Je ne trouve plus ce plan dans ton brief : recharge.", 400);
        if (choix === "stock" && !ID_GALERIE.test(String(corps.id || ""))) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        exigerMontageLibre(slug);
        const args = ["plan", slug, String(n), choix];
        if (choix === "stock") {
          args.push(String(corps.id));
          for (const k of ["debut", "fin"]) if (Number.isFinite(Number(corps[k])) && corps[k] !== null && corps[k] !== "") args.push(`--${k}`, String(Number(corps[k])));
        }
        // Chez un client qui partage ses b-rolls (Yoan) : c'est son choix, l'outil ne bloque pas un plan déjà utilisé.
        if (config.client?.reutiliser_brolls === true) args.push("--par", "toi");
        if (!actionsDirectes) await avantAction();
        const r = await outilGalerie(config, args);
        // Actions directes : le choix est écrit (la réponse peut partir), son enregistrement et son envoi suivent en fond.
        const envoi = () => synchro.pousserFichier(`contenus/${slug}/stock-choix.json`, `Studio : plans de ${slug}`).catch(() => false);
        if (actionsDirectes) enFond("plans", async () => ({ envoye: await envoi() })); else await envoi();
        journal("galerie_plan", { slug, n, choix });
        apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, { etat: r.champs.etat || null });
      }
      // Un contenu mis de côté revient là où il en était (l'outil garde le statut d'avant).
      if (m === "POST" && p[2] === "reprendre") {
        await outilClic("etat.py", ["reprendre", slug], "reprendre");
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "abandonner") {
        const raison = texteCourt(corps.raison, 20000);
        await outilClic("etat.py", ["abandonner", slug, ...(raison ? ["--raison", raison] : [])], "abandonner");
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      // Le test d'accroches (studio de Yoan, 19/12) : routes des versions (aperçu à sélecteurs, fabrication), puis du test.
      if (await routesVersions(ctxAccroches, m, p, corps, res)) return;
      if (await routesTest(ctxAccroches, m, p, corps, res)) return;
    }

    // Chiffres Instagram (contrat, section 15) : le cache tout de suite ; s'il est vieux, une relecture
    // part en fond et l'événement « stats » apporte les nouveaux chiffres.
    if (m === "GET" && p[0] === "stats" && p.length === 1) {
      if (stats.perime()) stats.actualiser().catch(() => {});
      return envoyerJson(res, 200, stats.vue(titresCartes()));
    }
    if (m === "POST" && p[0] === "stats" && p[1] === "actualiser" && p.length === 2) {
      await stats.actualiser();
      return envoyerJson(res, 200, stats.vue(titresCartes()));
    }

    if (p[0] === "tournages" && p.length >= 2) {
      const id = decodeURIComponent(p[1]);
      if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce plan de tournage.", 404);
      if (m === "GET") arrivees?.regarde?.();
      const t = lireTournage(config, id);
      if (!t) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce plan de tournage.", 404);
      const { brut, titres, ...lisible } = t;
      // Lot 15 : les prises telles qu'elles valent maintenant (plan pris dans la Galerie ou ajouté après coup).
      const plan = planEffectif(config, { ...brut, id });
      const nums = new Set((plan.prises || []).map((x) => x.n));
      const reponse = (suivi) => {
        // Galerie d'abord : ni vérification ni rangement ; ce qui est déjà dans la Galerie pour ce plan, et ce qui arrive.
        if (gda) return { ...lisible, bulles: bulles(config, plan, titres), suivi: { ...suiviPublic(suivi, false), peut_valider: !suivi.valide_le, a_finir: false },
          galerie: galerieDuPlan(config, id, arrivees?.enReception() || []), reception: null };
        const pub = suiviPublic(suivi, rangementsTournage.has(id));
        // Ce qui arrive en ce moment, quand l'écran doit le montrer : envoi coché pas encore validé, ou plan à finir.
        const suivre = (suivi.envoi && !suivi.valide_le) || pub.a_finir;
        return { ...lisible, bulles: bulles(config, plan, titres), suivi: pub, reception: suivre ? receptionDuPlan(config, plan) : null };
      };
      if (m === "GET" && p.length === 2) return envoyerJson(res, 200, reponse(lireSuivi(config, id)));
      if (m === "GET" && p[2] === "reception" && p.length === 3) {
        // Où en est l'envoi (l'écran du plan le redemande toutes les deux secondes tant qu'un fichier arrive) :
        // si la dernière étape est cochée et que la vérification attendait, elle est refaite ici.
        const suivi = lireSuivi(config, id);
        if (suivi.envoi && !suivi.valide_le && suivi.verification && !suivi.verification.complet) {
          const v = verifierArrivees(config, plan, suivi);
          const sans = ({ le, ...x }) => JSON.stringify(x);
          if (sans(v) !== sans(suivi.verification)) { suivi.verification = v; ecrireSuivi(config, id, suivi); }
        }
        if (gda) return envoyerJson(res, 200, { reception: null, galerie: galerieDuPlan(config, id, arrivees?.enReception() || []), suivi: { ...suiviPublic(suivi, false), peut_valider: !suivi.valide_le, a_finir: false } });
        return envoyerJson(res, 200, { reception: receptionDuPlan(config, plan), suivi: suiviPublic(suivi, rangementsTournage.has(id)) });
      }
      // L'écran de tournage (écran partagé, studio de Yoan, 29/11) : « Préparer ton écran de tournage » ouvre ensemble
      // tes notes (bandeau en haut, sous la caméra) et ta mindmap (juste dessous), deux fenêtres d'appli à part placées
      // par le serveur sur l'écran de la webcam ; « Ouvrir tes notes » et « Ouvrir ta mindmap » ouvrent l'une des deux à
      // la même place. Une fenêtre déjà ouverte n'est jamais remplacée : elle change de page, même titre, pour que
      // l'enregistreur garde sa source (fenetres.mjs). Chez un client sans ce format : 404.
      if (m === "POST" && ["notes", "mindmap", "ecran-tournage"].includes(p[2]) && p.length === 3) {
        const prise = (plan.prises || []).find((x) => x.n === Number(corps.n));
        const slug = prise?.contenus?.[0]?.slug;
        if (!config.client?.ecran_partage || !prise || prise.type !== "face" || prise.genre !== "ecran_partage" || !SLUG_RE.test(String(slug || ""))) {
          throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette prise.", 404);
        }
        const lien = lienMindmap(prise.mindmap);
        if (p[2] !== "notes" && !lien) {
          throw new ErreurStudio("SANS_MINDMAP", "Le lien de ta mindmap n'est pas dans ce plan : demande-le dans le chat.", 409);
        }
        const place = dispositionTournage(zoneDeTournage(await ecransDuMac(),
          { largeur: corps.largeur, haut: corps.haut, hauteur: corps.hauteur, gauche: corps.gauche }));
        // Chaque fenêtre n'est dite ouverte que si le Mac l'affiche vraiment (fenetres.mjs, bug du 14/12/2026) ; une qui
        // manque est dite, l'autre reste ouverte.
        const ouvertes = [], ratees = [];
        const ouvrir = async (role, url) => {
          try { ouvertes.push({ role, ...(await ouvrirFenetre(config, role, url(), place[role])) }); }
          catch (e) { ratees.push(role); journal("ecran_tournage_erreur", { slug, quoi: p[2], role, erreur: String(e.message || e) }); }
        };
        if (p[2] !== "mindmap") await ouvrir("notes", () => preparerNotes(config, slug, lireTexte(path.join(config.depot, "contenus", slug, "script.md"), "") || "").url);
        if (p[2] !== "notes") await ouvrir("mindmap", () => lien);
        if (ratees.length) {
          throw new ErreurStudio("FENETRES", ratees.length === 2 ? "Je n'ai pas pu préparer ton écran de tournage : ni tes notes ni ta mindmap ne se sont affichées. Réessaie ; si ça recommence, dis-le dans le chat."
            : ratees[0] === "notes" ? (p[2] === "notes" ? "Tes notes ne se sont pas affichées. Réessaie ; si ça recommence, dis-le dans le chat." : "Ta mindmap est ouverte, mais tes notes ne se sont pas affichées. Réessaie avec « Ouvrir tes notes ».")
            : (p[2] === "mindmap" ? "Ta mindmap ne s'est pas affichée. Réessaie ; si ça recommence, dis-le dans le chat." : "Tes notes sont ouvertes, mais ta mindmap ne s'est pas affichée. Réessaie avec « Ouvrir ta mindmap »."), 500);
        }
        const fenetre = ouvertes.every((o) => o.fenetre);
        // Galerie d'abord : préparer son écran de tournage ouvre la fenêtre de tournage (ce qui arrive va dans la Galerie).
        if (gda) ouvrirFenetreTournage(id);
        const mesurees = Object.fromEntries(ouvertes.map((o) => [o.role, o.place || null]));
        journal(p[2] === "notes" ? "notes_ouvertes" : p[2] === "mindmap" ? "mindmap_ouverte" : "ecran_tournage_ouvert", { slug, fenetre, place, mesurees, reprises: ouvertes.map((o) => Boolean(o.reprise)) });
        return envoyerJson(res, 200, { fenetre });
      }
      if (m === "POST" && p[2] === "cocher" && p.length === 3) {
        // Une prise cochée, ou la dernière étape (« envoi ») : seule celle-ci lance la vérification des
        // fichiers arrivés ; la décocher l'efface (le bouton se désactive).
        const suivi = lireSuivi(config, id);
        const coche = corps.coche === true;
        if (corps.cle === "envoi") {
          suivi.envoi = coche;
          suivi.verification = coche ? verifierArrivees(config, plan, suivi) : null;
        } else {
          const n = Number(corps.cle);
          if (!nums.has(n)) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette prise.", 404);
          suivi.coches = coche ? [...new Set([...suivi.coches, n])].sort((a, b) => a - b) : suivi.coches.filter((x) => x !== n);
          // Galerie d'abord : la première prise cochée ouvre la fenêtre de tournage.
          if (gda && coche && !suivi.valide_le && !suivi.fenetre?.ouverte_le) suivi.fenetre = { ouverte_le: isoZurich(), fermee_le: null };
        }
        ecrireSuivi(config, id, suivi);
        rafraichir();
        return envoyerJson(res, 200, reponse(suivi));
      }
      if (m === "POST" && p[2] === "sauter" && p.length === 3) {
        // « Je ne la fais pas » : la prise n'est plus attendue (une photo qu'il n'a pas, un plan laissé).
        const n = Number(corps.n);
        if (!nums.has(n)) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette prise.", 404);
        const suivi = lireSuivi(config, id);
        // « C'est le même plan que la prise N » (studio de Yoan, 30/11/2026) : un plan sauté parce qu'un autre plan du
        // tournage le remplace ; le rangement range alors ce plan-là aussi dans les contenus de la prise sautée.
        const prise = (x) => (plan.prises || []).find((q) => q.n === x);
        let meme = corps.meme == null ? null : Number(corps.meme);
        if (meme != null && (corps.sautee !== true || !Number.isInteger(meme) || meme === n || prise(n)?.type !== "b-roll"
          || prise(meme)?.type !== "b-roll" || suivi.sautees.includes(meme))) throw new ErreurStudio("PRISE", "Choisis un autre plan de ce tournage, pas sauté.", 400);
        suivi.sautees = corps.sautee === true ? [...new Set([...suivi.sautees, n])].sort((a, b) => a - b) : suivi.sautees.filter((x) => x !== n);
        suivi.coches = suivi.coches.filter((x) => x !== n);
        const memes = { ...(suivi.memes || {}) };
        delete memes[n];
        if (corps.sautee === true) for (const [k, v] of Object.entries(memes)) if (v === n) delete memes[k];   // celle qui en remplaçait une autre est sautée à son tour
        if (meme != null) memes[n] = meme;
        suivi.memes = memes;
        if (suivi.envoi) suivi.verification = verifierArrivees(config, plan, suivi);
        ecrireSuivi(config, id, suivi);
        return envoyerJson(res, 200, reponse(suivi));
      }
      if (m === "POST" && p[2] === "valider" && p.length === 3 && gda) {
        // Galerie d'abord (studio de Yoan) : ses fichiers arrivent tout seuls dans la Galerie ; la fin du tournage se pose
        // au clic, sans vérification ni rangement.
        const suivi = lireSuivi(config, id);
        if (!suivi.valide_le) {
          suivi.valide_le = isoZurich(); suivi.envoi = true;
          // La fenêtre de tournage se ferme : ce qui arrive maintenant ne va plus dans la Galerie (sauf un envoi en retard
          // filmé pendant le tournage).
          if (suivi.fenetre?.ouverte_le) suivi.fenetre = { ...suivi.fenetre, fermee_le: suivi.fenetre.fermee_le || suivi.valide_le };
          ecrireSuivi(config, id, suivi);
        }
        rafraichir();
        diffuser("tournages", { tournages: listeTournages(config) });
        return envoyerJson(res, 200, reponse(suivi));
      }
      if (m === "POST" && p[2] === "valider" && p.length === 3) {
        // Revérifie au clic ; complet : le rangement de ce plan part (fichiers répartis dans les dossiers
        // des contenus, le reste dans « À ranger ») et la fin du tournage est posée à la fin du rangement.
        if (rangementsTournage.has(id) || rangementEnCours) throw new ErreurStudio("OCCUPE", "Je range déjà tes fichiers : attends un instant.", 409);
        const suivi = lireSuivi(config, id);
        const encore = Boolean(suivi.valide_le);
        // Jamais de rangement pendant qu'un fichier arrive : il serait laissé de côté (lot de l'AirDrop lent).
        if (encore && receptionDuPlan(config, plan).en_cours.length) {
          throw new ErreurStudio("EN_RECEPTION", "Un fichier est encore en train d'arriver sur ton Mac. Attends la fin de l'envoi, puis range.", 409);
        }
        if (!encore) {
          if (!suivi.envoi) throw new ErreurStudio("PAS_ENVOYE", "Coche d'abord la dernière étape, quand tout est envoyé.", 409);
          suivi.verification = verifierArrivees(config, plan, suivi);
          ecrireSuivi(config, id, suivi);
          if (!suivi.verification.complet) {
            return envoyerJson(res, 409, { erreur: "PAS_COMPLET", message: suivi.verification.message, ...reponse(suivi) });
          }
        }
        rangementsTournage.add(id);
        rangerMaintenant(id).then((lu) => {
          noterRangement(id, lu, { valider: true });
        }).catch((e) => {
          rangementsTournage.delete(id);
          const s = lireSuivi(config, id);
          s.rangement = { erreur: e?.messageRomain || MESSAGE_GENERIQUE, le: isoZurich() };
          ecrireSuivi(config, id, s);
          diffuser("tournages", { tournages: listeTournages(config) });
        });
        diffuser("tournages", { tournages: listeTournages(config) });
        return envoyerJson(res, 200, reponse(lireSuivi(config, id)));
      }
    }

    // Un lien externe (la vidéo d'un outlier, une publication) s'ouvre dans le navigateur habituel de
    // Romain, pas dans la fenêtre du studio (lot 12). https seulement, sans identifiants.
    if (m === "POST" && p[0] === "lien" && p.length === 1) {
      let u = null;
      try { u = new URL(String(corps.url || "")); } catch { /* illisible */ }
      if (!u || u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".") || String(corps.url).length > 2000) {
        throw new ErreurStudio("LIEN", "Je n'ouvre pas ce lien.", 400);
      }
      const commande = process.env.STUDIO_OUVRIR || "/usr/bin/open";
      const r = await executer(commande, [u.href], { delaiMs: 15000 });
      if (r.code !== 0) throw new ErreurStudio("LIEN", "Je n'ai pas pu ouvrir ce lien.", 500);
      journal("lien_ouvert", { hote: u.hostname });
      return envoyerJson(res, 200, {});
    }

    if (m === "POST" && p[0] === "propositions" && p.length === 3) {
      const id = decodeURIComponent(p[1]);
      if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette idée.", 404);
      if (p[2] === "garder") {
        const args = ["garder", id];
        if (corps.jour) args.push("--jour", exigerJour(corps.jour));
        const r = await outilClic("idees.py", args, "garder");
        rafraichir();
        return envoyerJson(res, 200, { slug: r.champs.slug || null });
      }
      // « Supprimer » (lot 12) = le refus existant : l'idée disparaît, sa raison sert au head of content.
      if (p[2] === "refuser" || p[2] === "supprimer") {
        const raison = texteCourt(corps.raison, 20000);
        await outilClic("idees.py", ["refuser", id, ...(raison ? ["--raison", raison] : [])], "supprimer_idee");
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (p[2] === "mettre-de-cote" || p[2] === "reprendre") {
        await outilClic("idees.py", [p[2], id], p[2]);
        rafraichir();
        return envoyerJson(res, 200, {});
      }
    }

    if (m === "POST" && p[0] === "actions" && p.length === 1) {
      const type = corps.type;
      if (!["script", "tournage", "montage", "mise_en_page"].includes(type)) {
        throw new ErreurStudio("ACTION_INCONNUE", MESSAGE_GENERIQUE, 400);
      }
      const slugs = [...new Set(Array.isArray(corps.slugs) ? corps.slugs : [])];
      if (!slugs.length) throw new ErreurStudio("RIEN_CHOISI", "Choisis au moins un contenu.", 400);
      for (const s of slugs) exigerSlug(s);
      const titres = new Map(construireCartes(config, etatLocal()).filter((c) => c.slug).map((c) => [c.slug, c]));
      for (const s of slugs) {
        const c = titres.get(s);
        if (type === "montage") exigerVideoTournee(s, c?.titre);
        if (type === "mise_en_page" && c?.format !== "carrousel") {
          throw new ErreurStudio("PAS_UN_CARROUSEL", `« ${c?.titre || s} » n'est pas un carrousel.`, 409);
        }
        if (type === "mise_en_page" && !existe(path.join(config.depot, "a-rendre", "carrousels", `${s}.md`))
          && !existe(path.join(config.depot, "rendus", "carrousels", `${s}.md`))) {
          throw new ErreurStudio("PAS_DE_TEXTE", `Le texte de « ${c?.titre || s} » n'est pas encore écrit.`, 409);
        }
      }
      // Pas de doublon : un contenu déjà dans la file pour ce travail n'y entre pas deux fois.
      const deja = file.liste().filter((a) => a.type === type && ["en_file", "en_cours"].includes(a.statut));
      const restants = type === "tournage" ? slugs
        : slugs.filter((s) => !deja.some((a) => a.slug === s));
      if (!restants.length) return envoyerJson(res, 200, { lot: deja[0]?.lot || null, actions: deja.filter((a) => slugs.includes(a.slug)) });
      const r = type === "montage" ? await ajouterAuMontage(restants) : file.ajouter(type, restants);
      return envoyerJson(res, 200, r);
    }

    if (m === "POST" && p[0] === "actions" && p[2] === "arreter" && p.length === 3) {
      if (!file.arreter(decodeURIComponent(p[1]))) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce travail.", 404);
      return envoyerJson(res, 200, {});
    }
    // Une action en souci (lot 12) : la relancer (elle repart sur sa conversation) ou l'effacer de la liste.
    if (m === "POST" && p[0] === "actions" && ["relancer", "effacer"].includes(p[2]) && p.length === 3) {
      const r = p[2] === "relancer" ? file.relancer(decodeURIComponent(p[1])) : file.effacer(decodeURIComponent(p[1]));
      if (r.code === "INTROUVABLE") throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce travail.", 404);
      if (r.code === "PAS_RELANCABLE") throw new ErreurStudio("PAS_RELANCABLE", "Ce travail se relance depuis son bouton, dans le dossier du contenu.", 409);
      if (!r.ok) throw new ErreurStudio(r.code, "Ce travail n'est pas en souci.", 409);
      return envoyerJson(res, 200, {});
    }
    // « Faire de la place » (lot 12) : les vidéos de tournage des contenus publiés partent sur le disque externe.
    if (m === "POST" && p[0] === "archiver" && p.length === 1) {
      if (file.liste().some((a) => a.type === "archivage" && a.statut === "en_cours")) {
        throw new ErreurStudio("OCCUPE", "Je fais déjà de la place : attends que ce soit fini.", 409);
      }
      const r = await file.suivre("archivage", {}, () => lancerArchivage(config));
      alertesJson = "";
      alertesDuStudio();
      rafraichir();
      return envoyerJson(res, 200, r);
    }

    // Le client a déroulé le dossier « Déclinaisons » : ces propositions sont vues (la pastille s'éteint). État écrit.
    if (m === "POST" && p[0] === "declinaisons" && p[1] === "vues" && p.length === 2) {
      const ids = Array.isArray(corps.ids) ? corps.ids.slice(0, 200) : [];
      const n = marquerVues(config, ids);
      if (n) rafraichir();
      return envoyerJson(res, 200, { vues: n });
    }

    // L'étiquette d'un contenu ou d'une idée (studio de Yoan, 13/12) : { cle: slug | "p:<proposition_id>", etiquette }.
    // Vide = retirée. État écrit par le serveur (STUDIO_HOME/etiquettes.json). Sans le réglage, la route n'existe pas.
    if (m === "POST" && p[0] === "etiquette" && p.length === 1 && etiquettesActives(config)) {
      rafraichir();
      const k = typeof corps.cle === "string" ? corps.cle : "";
      const carte = cartes.get(k);
      if (!carte) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce contenu.", 404);
      if (corps.etiquette != null && typeof corps.etiquette !== "string") throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
      const e = poserEtiquette(config, carte, corps.etiquette || "", etiquettesConnues([...cartes.values()]));
      rafraichir();
      return envoyerJson(res, 200, { etiquette: e, etiquettes: etiquettesConnues([...cartes.values()]) });
    }

    if (p[0] === "chats" && p.length >= 2) {
      const chatId = decodeURIComponent(p[1]);
      // Un fichier joint (22/11) : lu en flux, avant tout contrôle qui répondrait sans couper la connexion.
      if (m === "POST" && p[2] === "joints" && p.length === 3) return recevoirJoint(req, res, chatId, url);
      const t = exigerChat(chatId);
      // Retirer un fichier joint avant l'envoi (la croix de sa pastille).
      if (m === "POST" && p[2] === "joints" && p[4] === "retirer" && p.length === 5) {
        const j = jointsAttente.get(String(p[3]));
        if (j && j.chatId === chatId) {
          fs.rmSync(j.dossier, { recursive: true, force: true });
          jointsAttente.delete(String(p[3]));
        }
        return envoyerJson(res, 200, {});
      }
      // La vignette d'une image jointe, dans l'historique : seulement dans le dossier des fichiers joints de ce chat.
      if (m === "GET" && p[2] === "joints" && p.length === 4) {
        const seg = segmentsSurs([p[3]]);
        const f = seg && genreJoint(seg[0]) === "image" ? fichierAutre(path.join(config.depot, dossierJoints(t)), seg) : null;
        if (!f) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce fichier.", 404);
        return servirFichier(req, res, f, { cache: "private, max-age=86400" });
      }
      if (m === "GET" && p.length === 2) {
        return envoyerJson(res, 200, { messages: pont.historique(chatId), etat: pont.etat(chatId) });
      }
      if (m === "POST" && p[2] === "nouvelle" && p.length === 3) {
        if (t.genre !== "general") throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette conversation.", 404);
        if (!pont.reinitialiser(chatId)) throw new ErreurStudio("OCCUPE", "J'ai un travail en cours ici : attends qu'il soit fini, ou arrête-le.", 409);
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "messages") {
        const texte = typeof corps.texte === "string" ? corps.texte.trim().slice(0, 20000) : "";
        // Les fichiers joints (22/11) : des identifiants rendus par l'envoi de chaque fichier, pour ce chat.
        const ids = Array.isArray(corps.joints) ? [...new Set(corps.joints.map(String))] : [];
        if (ids.length > JOINTS_PAR_MESSAGE) throw new ErreurStudio("TROP_DE_FICHIERS", `Tu peux joindre ${JOINTS_PAR_MESSAGE} fichiers au plus par message.`, 400);
        const enAttente = ids.map((id) => {
          const j = jointsAttente.get(id);
          if (!j || j.chatId !== chatId || !existe(j.chemin)) throw new ErreurStudio("JOINT_PERDU", "Un fichier joint n'est plus là : retire-le, puis joins-le à nouveau.", 409);
          return j;
        });
        if (!texte && !enAttente.length) throw new ErreurStudio("VIDE", "Écris ton message avant de l'envoyer.", 400);
        // Retour après une pause : le chat général repart sur une conversation neuve (l'ancienne est archivée).
        if (t.genre === "general" && !pont.actif(chatId)) {
          const dernier = pont.dernierMessage(chatId);
          const quand = Date.parse(dernier?.le || "");
          if (Number.isFinite(quand) && Date.now() - quand > PAUSE_CHAT_GENERAL_MS) pont.reinitialiser(chatId);
        }
        if (t.genre === "monteur" && !existe(path.join(config.media, t.slug))) {
          throw new ErreurStudio("PAS_DE_VIDEO", "Il n'y a pas encore de vidéo pour ce contenu.", 409);
        }
        if (!pont.actif(chatId)) await avantAction();
        file.repriseParRomain(chatId);
        const action = file.actionDuChat(chatId, ["en_cours"]);
        const { joints = [], ligne = "" } = enAttente.length ? await rangerJoints(t, enAttente) : {};
        pont.envoyer(chatId, {
          texte, envoi: messagePourModele(chatId, t, [texte, ligne].filter(Boolean).join("\n\n")), romain: true, joints,
          besoin: { miseEnPage: action?.type === "mise_en_page", slug: t.slug },
        });
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "arreter") {
        if (!pont.arreter(chatId)) throw new ErreurStudio("RIEN_A_ARRETER", "Il n'y a rien en cours ici.", 409);
        return envoyerJson(res, 200, {});
      }
    }

    if (m === "POST" && p[0] === "rangement") {
      if (p[1] === "placer") {
        const fichier = String(corps.fichier || "");
        // Un fichier de _a-ranger/, ou un clip de la bibliothèque (clip_id) à lier à une autre carte.
        const estClip = /^\d{8}-\d{6}-[a-z0-9]{4}$/.test(fichier);
        // Ou une vidéo arrivée sur le Mac après un plan et pas encore rangée (« À ranger », en attente) :
        // seulement si elle est dans cette liste, relue à l'instant, et arrivée en entier.
        let arrivee = null;
        if (corps.arrivee === true && fichier && !fichier.includes("/") && !fichier.startsWith(".")) {
          attentesCache.le = 0;
          const a = rushsEnAttente().find((x) => x.nom === fichier);
          if (a?.en_cours) throw new ErreurStudio("EN_RECEPTION", "Ce fichier est encore en train d'arriver sur ton Mac. Attends la fin de l'envoi, puis range-le.", 409);
          arrivee = a?.tournage || null;
          if (!arrivee) throw new ErreurStudio("INTROUVABLE", "Je ne trouve plus ce fichier.", 404);
        }
        if (!arrivee && (!fichier || fichier.includes("/") || fichier.startsWith(".")
          || (!estClip && !existe(path.join(config.media, "_a-ranger", fichier))))) {
          throw new ErreurStudio("INTROUVABLE", "Je ne trouve plus ce fichier.", 404);
        }
        const slug = exigerSlug(corps.slug);
        if (!["face", "b-roll", "photo", ...(config.client?.ecran_partage ? ["ecran"] : [])].includes(corps.type)) throw new ErreurStudio("TYPE", MESSAGE_GENERIQUE, 400);
        if (arrivee && (rangementsTournage.has(arrivee) || rangementEnCours)) throw new ErreurStudio("OCCUPE", "Je range déjà tes fichiers : attends un instant.", 409);
        await file.suivre("rangement", { slug }, () => placerManuel(config, { fichier, slug, type: corps.type, arrivee }));
        if (arrivee) majARanger({ frais: true });
        await copierBibliotheque().catch(() => {});
        if (corps.type !== "face") apresGalerie({ slug });
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      if (p[1] === "relancer") {
        // Le plan rangé (le dernier validé) garde son bilan, comme après « Ranger maintenant ».
        const dernier = listeTournages(config).filter((x) => x.valide && Date.now() - (Date.parse(x.cree_le) || 0) < 7 * 86400e3)[0];
        rangerMaintenant(dernier?.id || null).then((lu) => { if (lu && dernier) noterRangement(dernier.id, lu); }).catch(() => {});
        return envoyerJson(res, 200, {});
      }
    }

    // Ressources gratuites (studio de Yoan) : 404 pour un client sans site de ressources. La mise en ligne
    // est faite par le head of content dès qu'une ressource est prête (18/11/2026) ; le studio ne fait que
    // la supprimer, au clic (21/11/2026).
    // Paramètres : les comptes suivis par la veille (contrat, section 19). 404 pour un client sans ce réglage.
    // Les filtres de la page « Poster » en calendrier : relus et écrits ici. 404 pour un client sans ce réglage.
    if (p[0] === "poster" && p[1] === "filtres" && p.length === 2) {
      if (!posterCalendrierActif(config)) throw new ErreurStudio("INTROUVABLE", "Cette page n'existe pas.", 404);
      if (m === "GET") return envoyerJson(res, 200, { filtres: lireFiltres(config) });
      if (m === "POST") {
        const f = ecrireFiltres(config, corps.filtres);
        journal("poster_filtres", { periode: f.periode, sans: Object.values(f.sans).flat().length });
        return envoyerJson(res, 200, { filtres: f });
      }
    }
    if (p[0] === "parametres" && p[1] === "comptes") {
      if (!comptesVeille.actif()) throw new ErreurStudio("INTROUVABLE", "Cette page n'existe pas.", 404);
      if (m === "GET" && p.length === 2) return envoyerJson(res, 200, await comptesVeille.vue());
      if (m === "POST" && p.length === 2) return envoyerJson(res, 200, await comptesVeille.ajouter(corps.compte));
      if (m === "POST" && p.length === 3 && p[2] === "retirer") return envoyerJson(res, 200, await comptesVeille.retirer(corps.compte));
      if (m === "POST" && p.length === 3 && p[2] === "oublier") return envoyerJson(res, 200, await comptesVeille.oublier(corps.id));
      throw new ErreurStudio("INTROUVABLE", "Cette page n'existe pas.", 404);
    }

    if (p[0] === "ressources") {
      ressources.exiger();
      if (m === "GET" && p.length === 1) return envoyerJson(res, 200, await ressources.lister());
      // Le petit aperçu d'une page (lot 10) : une capture de la page, une fois par version de la page.
      // (« vignette » : l'ancienne adresse « apercu », l'aperçu local retiré le 18/11, reste introuvable.)
      if (m === "GET" && p.length === 3 && p[2] === "vignette") {
        const f = await apercuRessource(config, exigerSlug(decodeURIComponent(p[1])));
        if (!f) throw new ErreurStudio("INTROUVABLE", "Pas d'aperçu pour cette page.", 404);
        return servirFichier(req, res, f, { cache: "private, max-age=86400" });
      }
      // Relier une ressource à un contenu, ou la délier, depuis le dossier du contenu (22/11/2026) : écrit par
      // l'outil du head of content, poussé ; la règle du mot ne se pose qu'au moment de programmer.
      if (m === "POST" && p.length === 2 && (p[1] === "relier" || p[1] === "delier")) {
        if (!actionsDirectes) await avantAction();
        const r = p[1] === "relier"
          ? await ressources.relier(corps.contenu, { ressource: corps.ressource, mot: corps.mot, message: corps.message, bouton: corps.bouton, reponses: corps.reponses, empreinte: corps.empreinte })
          : await ressources.delier(corps.contenu);
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      // Le bouton « Supprimer » (21/11/2026) : la page quitte le site par le push, la ressource disparaît
      // du studio ; refusé tant qu'un post programmé ou publié l'offre.
      if (m === "POST" && p.length === 3 && p[2] === "supprimer") {
        // Le slug se vérifie dans ressources.supprimer : une ressource seule n'est pas un contenu.
        const slug = decodeURIComponent(p[1]);
        await avantAction();
        const r = await ressources.supprimer(slug);
        rafraichir();
        return envoyerJson(res, 200, r);
      }
    }

    // Le jour prévu du contenu suit sa nouvelle date (sans bloquer : le registre fait foi).
    async function poserJours(r) {
      if (r.simulation) return;
      for (const c of r.changements) {
        if (c.action !== "deplacer" || !r.resultats.some((x) => x.slug === c.slug && x.ok)) continue;
        try { await outilClic("etat.py", ["jour", c.slug, c.a.slice(0, 10)], "jour"); } catch { /* le registre dit la date */ }
      }
    }
    // Les sons d'Instagram (studio de Yoan, 10/12/2026) : tendances ou recherche, un son (lien collé), son extrait
    // d'écoute servi d'ici (même adresse que la page, pour le mélange de l'aperçu). Lectures seulement.
    if (m === "GET" && p[0] === "sons") {
      const sons = publication.sons();
      if (!sons) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette page.", 404);
      if (p.length === 1) return envoyerJson(res, 200, await publication.sonsAppel(() => sons.chercher(url.searchParams.get("q") || "")));
      const id = p[1]; // des chiffres seulement (vérifié plus loin) : rien à décoder
      if (p.length === 2) return envoyerJson(res, 200, await publication.sonsAppel(() => sons.lire(id)));
      if (p.length === 3 && p[2] === "extrait") {
        const f = await publication.sonsAppel(() => sons.extrait(id));
        return servirFichier(req, res, f, { cache: "private, max-age=3600", entetes: { "Content-Type": "audio/mp4" } });
      }
    }
    if (m === "POST" && p[0] === "publication") {
      if (p[1] === "recap") return envoyerJson(res, 200, await publication.recap(corps.elements));
      if (p[1] === "poser-mot") {
        const r = await publication.poserMot(corps.slug, corps.ressource);
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      if (p[1] === "relier-posts") {
        const r = await publication.relierPosts(corps.slug, corps.ressource);
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      if (p[1] === "confirmer") {
        const textes = corps.textes && typeof corps.textes === "object" && !Array.isArray(corps.textes) ? corps.textes : {};
        // Le quand de chaque post, choisi après la préparation (lot 10) : « maintenant » ou « AAAA-MM-JJ HH:MM ».
        const quands = corps.quands && typeof corps.quands === "object" && !Array.isArray(corps.quands) ? corps.quands : {};
        // Lot 13 : où chaque post part (cases cochées) et les réglages et l'accord TikTok de ce clic.
        const objet = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
        // Le son d'Instagram de chaque reel (client « choix_son ») : ignoré ailleurs.
        // YouTube (11/12) : la visibilité choisie au clic, { <slug>: { visibilite } }.
        // Le test d'accroches (19/12) : { <slug>: { choix, jour, legendes } }, transmis tel quel jusqu'à la publication.
        // En arrière-plan (« Poster » de Yoan, 22/12/2026) : la réponse revient dès que l'envoi est pris en charge ; la carte
        // suit l'envoi (lecture.mjs, envoiDeCarte), l'alerte dit ce qui n'est pas parti.
        if (corps.fond === true) {
          const { fin, ...r } = publication.confirmerEnFond(String(corps.recap_id || ""), textes, quands, objet(corps.plateformes), objet(corps.tiktok),
            objet(corps.sons), objet(corps.youtube), objet(corps.tests));
          fin.then(() => rafraichir());
          rafraichir();
          return envoyerJson(res, 202, r);
        }
        const r = await publication.confirmer(String(corps.recap_id || ""), textes, quands, objet(corps.plateformes), objet(corps.tiktok), objet(corps.sons),
          objet(corps.youtube), objet(corps.tests));
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      // Ce qui n'est pas parti, lu par Yoan (« Fermer » ou « Réessayer » de l'alerte) : { id, slug }.
      if (p[1] === "envoi" && p[2] === "vu") {
        const r = publication.envoiVu(corps.id, String(corps.slug || ""));
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      // Changer ce qui est programmé (01/12) : au clic du client, jamais depuis une session.
      if (p[1] === "changer") {
        const r = await publication.changer(Array.isArray(corps.changements) ? corps.changements : []);
        await poserJours(r);
        rafraichir();
        return envoyerJson(res, 200, { message: r.message, complet: r.complet, simulation: r.simulation });
      }
      if (p[1] === "changements" && ["confirmer", "refuser"].includes(p[2])) {
        const prop = publication.proposition();
        if (!prop || prop.id !== String(corps.id || "")) throw new ErreurStudio("PERIME", "Cette proposition ne tient plus : ce qui est programmé a changé. Redemande-la.", 409);
        // Close tout de suite : un double clic ne l'applique pas deux fois.
        publication.cloreProposition(prop.id, p[2] === "confirmer" ? "confirme" : "refuse");
        if (p[2] === "refuser") { rafraichir(); return envoyerJson(res, 200, { message: "C'est noté : rien ne change." }); }
        const r = await publication.changer(prop.changements.map(({ slug, action, a }) => ({ slug, action, a })), { attendus: new Map(prop.changements.map((c) => [c.slug, c.de])) });
        await poserJours(r);
        rafraichir();
        return envoyerJson(res, 200, { message: r.message, complet: r.complet, simulation: r.simulation });
      }
      // « Reposer la miniature » d'une vidéo déjà sortie sur YouTube (11/12) : au clic, une fois.
      if (p[1] === "miniature") {
        const r = await publication.reposerMiniature(String(corps.slug || ""));
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      if (p[1] === "reessayer") {
        const r = await publication.reessayer(String(corps.slug || ""), String(corps.plateforme || ""));
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      // Posté depuis l'appli Instagram (29/12/2026) : { slug, post? } ; « deja-poste/annuler » : { slug }. Au clic seulement.
      if (p[1] === "deja-poste" && (p.length === 2 || (p[2] === "annuler" && p.length === 3))) {
        const r = await publication.dejaPoste(String(corps.slug || ""), { post: corps.post ? String(corps.post) : null, annuler: p[2] === "annuler" });
        rafraichir();
        return envoyerJson(res, 200, r);
      }
      if (p[1] === "semaine") return envoyerJson(res, 200, await publication.semaine(corps.lundi));
    }

    // Galerie en ligne : le code d'envoi du raccourci (Paramètres, « Copier ton code d'envoi »), jamais journalisé.
    if (m === "GET" && p[0] === "stockage" && p[1] === "code" && p.length === 2) {
      if (!stockage) throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce que tu demandes.", 404);
      const code = codeEnvoi(config);
      if (!code) throw new ErreurStudio("SANS_CODE", `Ton code d'envoi n'est pas encore posé sur ce Mac. Préviens ${config.contact || "Yoan"}.`, 404);
      return envoyerJson(res, 200, { code });
    }

    // ---------------------------------------------------------------- la Galerie (lot 15, contrat section 18)
    if (p[0] === "galerie") {
      if (m === "POST" && p[1] === "envoyer" && p.length === 2) return recevoirEnvoiGalerie(req, res, url);
      if (m === "GET" && p.length === 1) {
        const pour = url.searchParams.get("pour");
        arrivees?.regarde?.();
        return envoyerJson(res, 200, vueGalerie(config, { actions: actionsFile(), pour: pour && SLUG_RE.test(pour) ? pour : null, cartes: [...cartes.values()],
          reception: arrivees?.enReception() || [], stockage: { rapatriement, injoignable: Boolean(arrivees?.injoignable) || horsLigne } }));
      }
      // Galerie en ligne : récupérer des originaux (progression par l'événement « galerie », { le, rapatriement }).
      if (m === "POST" && p[1] === "rapatrier" && p.length === 2 && stockage) {
        const ids = Array.isArray(corps.ids) ? [...new Set(corps.ids.map(String))] : [];
        if (!ids.length || ids.length > 60 || ids.some((x) => !ID_GALERIE.test(x) || !galerieDe(config).fiche(x))) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        const g = galerieDe(config);
        if (!ids.some((x) => !estLocal(g, g.fiche(x)))) return envoyerJson(res, 200, { en_cours: false });
        if (rapatriement) throw new ErreurStudio("OCCUPE", "Je récupère déjà des vidéos : attends la fin.", 409);
        const r2 = r2De();
        if (!r2 || !(await r2.joignable()).ok) { horsLigne = true; throw new ErreurStudio("HORS_LIGNE", HORS_LIGNE, 503); }
        rapatrierAvant(ids).then(() => { apresGalerie(); }).catch(() => {});
        return envoyerJson(res, 200, { en_cours: true });
      }
      // Galerie en ligne : le ménage proposé, effacé seulement au clic (vers la corbeille en ligne, 30 jours).
      if (m === "POST" && p[1] === "menage" && p.length === 2 && stockage) {
        const ids = Array.isArray(corps.ids) ? [...new Set(corps.ids.map(String))] : [];
        const propose = new Set(menagePropose(config, galerieDe(config).index().fichiers)?.ids || []);
        if (!ids.length || ids.some((x) => !ID_GALERIE.test(x) || !propose.has(x))) throw new ErreurStudio("INCONNU", "Ces fichiers ne sont plus à effacer : recharge.", 404);
        if (rangementEnCours) throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
        let effaces = 0, octets = 0;
        for (const x of ids) {
          try {
            const r = await outilGalerie(config, ["supprimer", x]);
            effaces++; octets += Number(/octets=(\d+)/.exec(r.sortie)?.[1] || 0);
            for (const a of file.liste()) if (a.type === "description" && a.galerie === x && a.statut === "en_file") file.arreter(a.id);
          } catch (e) {
            journal("galerie_menage_garde", { code: e.code || null });
            if (e.code === "HORS_LIGNE") { if (!effaces) throw new ErreurStudio("HORS_LIGNE", "Pas de connexion : réessaie quand tu es connecté.", 503); break; }
          }
        }
        journal("galerie_menage", { effaces, octets });
        apresGalerie();
        rafraichir();
        return envoyerJson(res, 200, { effaces, octets });
      }
      // Un fichier mis de côté par le rangement (photo ou b-roll d'avant la Galerie) : il entre dans la Galerie.
      if (m === "POST" && p[1] === "a-ranger" && p.length === 2) {
        const nom = String(corps.fichier || "");
        if (!nom || nom !== path.basename(nom) || nom.startsWith(".")) throw new ErreurStudio("FICHIER", "Je ne trouve plus ce fichier.", 404);
        const chemin = path.join(config.media, "_a-ranger", nom);
        if (!existe(chemin)) throw new ErreurStudio("FICHIER", "Je ne trouve plus ce fichier.", 404);
        if (rangementEnCours) throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
        const r = await outilGalerie(config, ["ajouter", chemin, "--a-ranger"]);
        fs.rmSync(path.join(config.media, "_a-ranger", ".vignettes", `${nom}.jpg`), { force: true });
        if (r.champs.doublon !== "1") file.ajouterDescription(r.champs.id);
        apresGalerie();
        majARanger({ frais: true });
        return envoyerJson(res, 200, { id: r.champs.id });
      }
      const id = decodeURIComponent(p[1] || "");
      if (!ID_GALERIE.test(id)) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
      const g = galerieDe(config);
      if (m === "GET" && p.length === 2) {
        const f = ficheGalerie(config, id, { actions: actionsFile(), cartes: [...cartes.values()] });
        if (!f) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        return envoyerJson(res, 200, f);
      }
      if (m === "GET" && p.length === 3 && ["fichier", "vignette"].includes(p[2])) {
        const f = g.fiche(id);
        // Galerie en ligne : l'original s'il est sur le Mac, sinon la version légère, sinon l'original en ligne (URL
        // signée de 15 min).
        if (stockage && f && p[2] === "fichier" && !existe(g.chemin(f))) {
          const legere = f.legere ? path.join(g.racine, f.legere) : null;
          if (legere && existe(legere) && dedans(g.racine, legere)) return servirFichier(req, res, legere, { cache: "private, max-age=300" });
          const r2 = f.distant?.cle ? r2De() : null;
          if (!r2) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
          res.writeHead(302, { Location: await r2.urlLecture(f.distant.cle, { expire: 900 }), "Cache-Control": "no-store" });
          return res.end();
        }
        const chemin = f ? (p[2] === "fichier" ? g.chemin(f) : cheminVignette(g, f)) : null;
        if (!chemin || !dedans(g.racine, chemin)) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
        return servirFichier(req, res, chemin, { cache: "private, max-age=300" });
      }
      if (m === "POST" && p[2] === "description" && p.length === 3) {
        retoucherDescription(config, id, corps.description);
        journal("galerie_description", { par: "toi" });
        apresGalerie();
        return envoyerJson(res, 200, ficheGalerie(config, id, { actions: actionsFile(), cartes: [...cartes.values()] }));
      }
      // Un son (studio de Yoan) : son nom et son genre (bruitage, musique), retouchés par le client.
      if (m === "POST" && p[2] === "son" && p.length === 3) {
        await reglerSon(config, id, { nom: corps.nom ?? null, genre: corps.genre ?? null });
        journal("galerie_son", { genre: corps.genre || undefined });
        apresGalerie();
        return envoyerJson(res, 200, ficheGalerie(config, id, { actions: actionsFile(), cartes: [...cartes.values()] }));
      }
      // Galerie d'abord (studio de Yoan) : le client corrige le type d'une vidéo (face caméra, écran, b-roll). Les liens des
      // contenus qui s'en servent changent de dossier ; refusé si l'un d'eux est déjà au montage.
      if (m === "POST" && p[2] === "type" && p.length === 3) {
        if (!gda) throw new ErreurStudio("TYPE", "Ce n'est pas le bon genre de fichier pour ici.", 400);
        const f = g.fiche(id);
        if (!f) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        const voulu = String(corps.type);
        const exercice = voulu === "exercice" && avecExercices(config);
        if ((!TYPES_VIDEO.includes(voulu) && !exercice) || !TYPES_VIDEO.includes(f.type)) throw new ErreurStudio("TYPE", "Ce n'est pas le bon genre de fichier pour ici.", 400);
        // B-roll et exercice : le même fichier au même endroit, rien ne bouge dans les contenus.
        if ((exercice ? "b-roll" : voulu) !== f.type) for (const slug of new Set((f.utilisations || []).map((u) => u.slug))) {
          if (!existe(path.join(config.depot, "contenus", slug))) continue;
          try { exigerMontageLibre(slug, { stadeExact: (f.utilisations || []).some((u) => u.slug === slug && u.type === "face") }); }
          catch { throw new ErreurStudio("TROP_TARD", "Ce fichier sert déjà à un montage commencé : son type ne change plus d'ici.", 409); }
        }
        // Galerie en ligne : passer en face caméra une vidéo posée dans un contenu demande son original sur le Mac.
        if (voulu === "face" && (f.utilisations || []).length) await rapatrierAvant([id]);
        if (voulu !== typeVu(f, config)) await outilGalerie(config, ["type", id, voulu]);
        journal("galerie_type", { type: corps.type });
        apresGalerie();
        rafraichir();
        return envoyerJson(res, 200, ficheGalerie(config, id, { actions: actionsFile(), cartes: [...cartes.values()] }));
      }
      if (m === "POST" && p[2] === "redecrire" && p.length === 3) {
        const f = g.fiche(id);
        if (!f) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        file.ajouterDescription(id);
        diffuser("galerie", { le: isoZurich() });
        return envoyerJson(res, 200, {});
      }
      if (m === "POST" && p[2] === "supprimer" && p.length === 3) {
        if (!g.fiche(id)) throw new ErreurStudio("INCONNU", "Ce fichier n'est plus dans ta Galerie.", 404);
        if (rangementEnCours) throw new ErreurStudio("OCCUPE", RANGEMENT_OCCUPE, 409);
        try {
          const r = await outilGalerie(config, ["supprimer", id]);
          journal("galerie_suppression", { octets: Number(/octets=(\d+)/.exec(r.sortie)?.[1] || 0) });
        } catch (e) {
          if (e.code === "UTILISE") {
            const c = cartes.get(e.detail);
            const err = new ErreurStudio("UTILISE", `Il sert à « ${c?.titre || "un contenu"} », pas encore posté : tu pourras le supprimer une fois ce contenu posté.`, 409);
            err.donnees = { slug: e.detail, titre: c?.titre || null, format: c?.format || null };
            throw err;
          }
          throw e;
        }
        for (const a of file.liste()) if (a.type === "description" && a.galerie === id && a.statut === "en_file") file.arreter(a.id);
        apresGalerie();
        rafraichir();
        return envoyerJson(res, 200, {});
      }
      throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas cette page.", 404);
    }

    if (m === "GET" && p[0] === "media" && p.length >= 3) {
      return media(req, res, p.slice(1));
    }

    if (m === "GET" && p[0] === "evenements" && p.length === 1) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write(": studio\n\n");
      res.write(`event: sync\ndata: ${adresser(JSON.stringify(synchro.etat))}\n\n`);
      res.write(`event: file\ndata: ${adresser(JSON.stringify(vueFile()))}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return undefined;
    }

    throw new ErreurStudio("INTROUVABLE", "Je ne trouve pas ce que tu demandes.", 404);
  }

  function media(req, res, brut) {
    const seg = segmentsSurs(brut);
    if (!seg) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
    const [tete, ...reste] = seg;
    if (!(tete === "_a-ranger" || tete === "_bibliotheque" || SLUG_RE.test(tete))) {
      return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
    }
    const racine = path.join(config.media, tete);
    const chemin = path.join(racine, ...reste);
    if (!dedans(racine, chemin)) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
    let reel;
    try {
      reel = fs.realpathSync(chemin);
    } catch {
      return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
    }
    // Les liens suivis ne mènent qu'au dossier média (bibliothèque) ou aux slides rendues.
    const permis = [config.media, config.carrousels || etendre("~/Pictures/Carrousels", config.maison)]
      .map((d) => { try { return fs.realpathSync(d); } catch { return null; } }).filter(Boolean);
    if (!permis.some((d) => dedans(d, reel))) return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas ce fichier.");
    // Les calques de l'aperçu (compositions du monteur) se jouent dans des cadres de la page du studio.
    if (path.extname(reel).toLowerCase() === ".html") res.setHeader("X-Frame-Options", "SAMEORIGIN");
    return servirFichier(req, res, reel, { cache: "private, max-age=60" });
  }

  function statique(req, res, url) {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const index = path.join(interfaceDir, "index.html");
      if (!existe(index)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(PAGE_ATTENTE.replace("<title>Studio</title>", `<title>${echapper(config.appli?.nom || "Studio")}</title>`));
      }
      const html = Buffer.from(pageAccueil(fs.readFileSync(index, "utf8"), config), "utf8");
      res.writeHead(200, { "Content-Type": TYPES_MIME[".html"], "Cache-Control": "no-store", "Content-Length": html.length });
      return res.end(req.method === "HEAD" ? undefined : html);
    }
    if (url.pathname.startsWith("/app/")) {
      const seg = segmentsSurs(url.pathname.slice(5).split("/").filter(Boolean));
      if (seg && seg.length) {
        for (const base of [path.join(interfaceDir, "app"), interfaceDir]) {
          const f = path.join(base, ...seg);
          if (dedans(base, f) && existe(f) && fs.statSync(f).isFile()) return servirFichier(req, res, f);
        }
      }
    }
    // La police de titre que le client ne peut pas mettre dans le dépôt public (lot 10, Satoshi chez Yoan) : posée par
    // l'installation dans STUDIO_HOME/polices depuis un fichier à lui (polices_locales du fichier du client). Absente :
    // 404, le thème retombe sur sa police de repli.
    const pol = /^\/app\/polices-client\/([A-Za-z0-9][A-Za-z0-9._-]*\.(?:woff2|woff|ttf|otf))$/.exec(url.pathname);
    if (pol) return servirFichier(req, res, path.join(config.home, "polices", pol[1]), { cache: "private, max-age=86400" });
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204);
      return res.end();
    }
    return erreur(res, 404, "INTROUVABLE", "Je ne trouve pas cette page.");
  }

  async function traiter(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const hote = String(req.headers.host || "");
    if (!hotes.has(hote)) {
      res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Mauvaise adresse.");
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (!origines.has(String(req.headers.origin || ""))) {
        return erreur(res, 403, "ORIGINE", "Cette demande ne vient pas de ton studio.");
      }
    }
    let url;
    try {
      url = new URL(req.url, `http://${hote}`);
    } catch {
      return erreur(res, 400, "ADRESSE", MESSAGE_GENERIQUE);
    }
    if (url.pathname === "/" && url.searchParams.has("t")) {
      if (egalConstant(url.searchParams.get("t"), jeton)) {
        res.writeHead(302, {
          "Set-Cookie": `studio=${jeton}; HttpOnly; SameSite=Strict; Path=/`,
          Location: "/",
          "Cache-Control": "no-store",
        });
        return res.end();
      }
      res.writeHead(401, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(PAGE_JETON.replace("<title>Studio</title>", `<title>${echapper(config.appli?.nom || "Studio")}</title>`));
    }
    if (url.pathname.startsWith("/api/")) {
      if (!egalConstant(cookies(req).studio, jeton)) {
        return erreur(res, 401, "NON_CONNECTE", "Ouvre le studio depuis son icône dans le Dock.");
      }
      try {
        return await api(req, res, url);
      } catch (e) {
        if (e instanceof ErreurStudio) {
          // Un refus qui finit en « Ça n'a pas marché » (message générique, panne d'un outil) ou une écriture refusée :
          // noté, avec ce que l'outil a dit, pour qu'un bandeau rouge chez le client se retrouve dans le journal
          // (30/12/2026 : deux bandeaux après un choix de plan, rien dans le journal).
          if (e.statut >= 500 || e.messageRomain === MESSAGE_GENERIQUE || (req.method !== "GET" && req.method !== "HEAD")) {
            journal("refus", { route: url.pathname, methode: req.method, statut: e.statut, code: e.code, ...(e.detail ? { detail: String(e.detail).slice(-600) } : {}) });
          }
          return envoyerJson(res, e.statut, { erreur: e.code, message: e.messageRomain, ...(e.donnees || {}) });
        }
        journal("erreur_route", { route: url.pathname, erreur: String(e?.message || e) });
        return erreur(res, 500, "ERREUR", MESSAGE_GENERIQUE);
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD") return erreur(res, 405, "METHODE", MESSAGE_GENERIQUE);
    return statique(req, res, url);
  }

  const serveur = http.createServer((req, res) => {
    traiter(req, res).catch((e) => {
      journal("erreur_serveur", { erreur: String(e?.message || e) });
      if (!res.headersSent) erreur(res, 500, "ERREUR", MESSAGE_GENERIQUE);
      else res.end();
    });
  });
  serveur.keepAliveTimeout = 5000;
  // Une vidéo de plusieurs Go peut mettre plus que les 5 minutes par défaut à arriver.
  serveur.requestTimeout = 2 * 3600e3;

  // La bascule d'un studio vers la Galerie d'abord (studio de Romain, 01/12/2026, galerie_analyse.remise) : « essai » écrit la
  // liste de ce qui bougerait, « appliquer » le fait, une seule fois (STUDIO_HOME/remise-<mode>.json). À part du serveur (il
  // répond tout de suite), jamais pendant un montage ou une session ; le rapport part dans le dépôt (rapports/).
  function remiseAuPropre() {
    const mode = config.client?.galerie_analyse?.remise;
    if (!["essai", "appliquer"].includes(mode) || (mode === "appliquer" && !gda) || !existe(config.depot)) return;
    const fait = path.join(config.home, `remise-${mode}.json`);
    if (existe(fait)) return;
    const plusTardRemise = (ms) => { const t = setTimeout(lancer, ms); t.unref?.(); };
    const occupe = () => rangementEnCours || verrouPris(config.media) || [...cartes.values()].some((c) => c.activite === "en_cours");
    async function lancer() {
      if (occupe()) return plusTardRemise(60000);
      const tmp = `${fait}.tmp`;
      const { code } = await executer(process.execPath, [path.join(CODE, "rangement", "remise-au-propre.mjs"), "--config", config.fichier, "--rapport", tmp, ...(mode === "appliquer" ? ["--appliquer"] : [])],
        { cwd: config.home, delaiMs: 60 * 60000 });
      journal("remise_au_propre", { mode, code });
      const r = lireJson(tmp, null);
      if (!r) return plusTardRemise(5 * 60000);
      fs.renameSync(tmp, fait);
      ecrireJson(path.join(config.depot, "rapports", `remise-${mode}.json`), { ...r, sauvegarde: undefined });
      await synchro.pousserFichier(`rapports/remise-${mode}.json`, `Studio : remise au propre (${mode})`).catch(() => {});
      for (const f of mode === "appliquer" ? aAnalyser() : []) arrivees?.analyser(f);
      apresGalerie(); rafraichir();
    }
    plusTardRemise(5000);
  }
  function aAnalyser() {
    try { return galerieDe(config).index().fichiers.filter((f) => f.analyse?.etat === "a_faire").map((f) => f.id); } catch { return []; }
  }

  function ecouter() {
    brancherVeilleurs();
    arrivees?.demarrer();
    // Galerie en ligne : reprise d'un envoi coupé par un redémarrage (un envoi encore vivant garde son verrou).
    if (stockage) setTimeout(nuageAuBesoin, Number(env.NUAGE_DEMARRAGE_MS) || 5000).unref?.();
    remiseAuPropre();
    rafraichir();
    jobDeclinaisons.demarrer(Number(env.STUDIO_DECLINAISONS_DELAI_MS) || 60e3);
    jobTestAccroches.demarrer();
    // Reprise : un fichier entré dans la Galerie sans description (arrêt pendant un rangement) repart dans la file.
    try { if (existe(config.galerie)) apresGalerie(); } catch { /* Galerie illisible */ }
    // Reprise : une vérification de compte (Paramètres) partie avant un redémarrage est suivie jusqu'à sa réponse.
    if (comptesVeille.actif() && existe(path.join(config.depot, "outils", "comptes.py"))) comptesVeille.suivre();
    return new Promise((resolve, reject) => {
      serveur.once("error", reject);
      serveur.listen(port, "127.0.0.1", () => resolve(serveur.address()));
    });
  }

  async function fermer() {
    ressources.fermer();
    comptesVeille.arreter();
    arrivees?.arreter();
    clearInterval(veilleNuage);
    clearInterval(periodique);
    clearInterval(ping); clearInterval(veilleChangements);
    clearInterval(attentes);
    clearInterval(veilleConso);
    jobDeclinaisons.arreter();
    jobTestAccroches.arreter();
    clearTimeout(attente);
    for (const w of veilleurs) { try { w.close(); } catch { /* rien */ } }
    for (const c of clients) { try { c.end(); } catch { /* rien */ } }
    clients.clear();
    await new Promise((r) => { serveur.close(() => r()); serveur.closeAllConnections?.(); });
  }

  return { serveur, ecouter, fermer, rafraichir, diffuser, publication, stats, ressources, rangerMaintenant, etatLocal, attenduPresent, jobDeclinaisons, jobTestAccroches };
}
