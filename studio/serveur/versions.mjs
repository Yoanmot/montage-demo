// Les versions d'essai d'un reel (test d'accroches, studio de Yoan, 19/12/2026) côté serveur : état déduit des fichiers
// (`versions-brief.json`, `versions-tournees.json`, `versions/versions.json`, vues), routes de l'aperçu à sélecteurs et de
// la fabrication, portée d'une note de l'aperçu. Contrat : projets/perso/studio-yoan/rapports/test-accroches-contrat.md
// (sections 2.4 à 2.8 et 2.10).
//
// Rien ici chez un client sans le réglage « test_accroches » (Romain, témoin) : versionsDe rend null, les routes ne
// répondent pas, une note de l'aperçu part comme avant.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { lireJson, ecrireJson, existe, stat, lister, dossierMontage, isoZurich } from "./outils.mjs";
import { executer, lireVerdict } from "./commandes.mjs";
import { ErreurStudio, MESSAGE_GENERIQUE } from "./depot-outils.mjs";
import { testAccroches, testAccrochesActif } from "./test-accroches.mjs";
import { urlMedia } from "./lecture.mjs";
import { lireVersionsBrief, cheminVersionsPy, SUFFIXE_TOURNEES } from "../rangement/versions.mjs";
import { lireEssais } from "../publication/test-accroches.mjs";

// Le texte d'une accroche tel que Yoan le lit : sans l'indication de qui la dit (« [à gauche] », consigne de tournage du
// brief), apparue dans Poster le 22/12/2026.
const sansLocuteur = (t) => (typeof t === "string" ? t.replace(/^\s*\[[^\]\n]{1,40}\]\s*/, "") : t);

const ACCROCHE = /^a([1-5])$/;
const ESSAI = /^v([1-5])$/;
const NORMALE = /^n([1-5])$/;
const FINS = ["fin-essai", "fin-normale"];

const objet = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const plage = (x) => Array.isArray(x?.images) && x.images.length === 2 && x.images.every(Number.isInteger) && x.images[0] < x.images[1];
// Une partie repérée mais vide (22/12/2026 : le corps d'un reel en texte à l'écran, dont chaque accroche est une vidéo
// entière) : rien à y regarder.
const vide = (x) => Array.isArray(x?.images) && x.images.length === 2 && x.images.every(Number.isInteger) && x.images[0] === x.images[1];

function pidVivant(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

// Une version est à jour quand sa vidéo a été fabriquée pour son empreinte actuelle (contrat 2.5) : jamais par les dates.
export function aJour(v) {
  return v?.fabrication?.etat === "faite" && Boolean(v.fabrication.empreinte) && v.fabrication.empreinte === v.empreinte;
}

// Le maître du montage : le dossier « -montage » qui a ses versions (le plus récent s'il y en a plusieurs).
export function maitreDe(montageDir) {
  let r = null;
  for (const e of lister(montageDir)) {
    if (!e.isDirectory() || !e.name.endsWith("-montage")) continue;
    const s = stat(path.join(montageDir, e.name, "versions", "versions.json"));
    if (s && (!r || s.mtimeMs > r.t)) r = { nom: e.name, t: s.mtimeMs };
  }
  return r?.nom || null;
}

function lireVersionsJson(dossierMaitre) {
  const j = lireJson(path.join(dossierMaitre, "versions", "versions.json"), null);
  return objet(j) && objet(j.parties) && objet(j.versions) ? j : null;
}

// Le rush d'un reel à versions sert encore tant que le test n'est pas fini : la gagnante (ou le reel normal) se fabrique
// depuis la vidéo d'origine. Fini = la gagnante est programmée (fichier du test), ou le reel est programmé ou publié en
// reel normal (registre). La fin de montage (tri des fichiers de la Galerie) attend jusque-là (TJ du 19/12/2026 : elle
// proposait de jeter le rush dès les essais fabriqués, la gagnante n'aurait plus pu se fabriquer).
export function rushUtileAuTest(config, slug) {
  if (!testAccrochesActif(config)) return false;
  if (!maitreDe(dossierMontage(config.media, slug))) return false;
  if (lireEssais(config, slug)?.statut === "normale_programmee") return false;
  const e = lireJson(path.join(config.depot || "", "publications", "registre.json"), null)?.publications?.[slug];
  const st = e?.plateformes?.instagram?.statut || e?.statut;
  return !["programmé", "publié", "envoyé"].includes(st);
}

// Les vidéos d'un reel à versions en fabrication (PID de versions.py vivant), ou null : la carte du dossier passe « en
// cours » avec sa barre (21/12/2026 : Yoan avait lancé ses essais et la carte restait « aperçu à valider »).
export function fabricationVersions(config, slug) {
  if (!testAccrochesActif(config)) return null;
  const montageDir = dossierMontage(config.media, slug);
  const maitre = maitreDe(montageDir);
  const vj = maitre ? lireVersionsJson(path.join(montageDir, maitre)) : null;
  if (!objet(vj?.fabrication) || !pidVivant(vj.fabrication.pid)) return null;
  const ids = Object.keys(vj.versions).filter((k) => ESSAI.test(k) || NORMALE.test(k));
  return { faites: ids.filter((k) => aJour(vj.versions[k])).length, total: ids.length };
}

// Toutes les versions d'essai sont faites et à jour (règle des stades : le contenu est « monté » même si la version
// normale attend encore). Lecture seule, pour lecture.mjs.
export function essaisFaits(montageDir) {
  const m = maitreDe(montageDir);
  const vj = m ? lireVersionsJson(path.join(montageDir, m)) : null;
  if (!vj) return false;
  const essais = Object.entries(vj.versions).filter(([k]) => ESSAI.test(k));
  return essais.length > 0 && essais.every(([, v]) => aJour(v));
}

// Les prises tournées de tous les rushs du contenu (un fichier par rush, écrit par le rangement) : une partie est
// tournée si un rush au moins l'a ; le plus récent l'emporte.
function prisesTournees(faceDir) {
  const fichiers = lister(faceDir).filter((e) => !e.isDirectory() && e.name.endsWith(SUFFIXE_TOURNEES))
    .map((e) => lireJson(path.join(faceDir, e.name), null)).filter((j) => objet(j?.parties))
    .sort((a, b) => String(a.le || "").localeCompare(String(b.le || "")));
  if (!fichiers.length) return null;
  const parties = {};
  for (const j of fichiers) for (const [k, p] of Object.entries(j.parties)) if (p?.trouvee || !parties[k]) parties[k] = p;
  return parties;
}

// Copie de la clé `versions` de `brief.py lire` dans MEDIA/<slug>/face/versions-brief.json (seul écrivain : le serveur),
// refaite quand l'empreinte du brief change et à chaque montage lancé. Un brief sans versions retire la copie. Ne crée
// jamais le dossier du contenu sauf au lancement d'un montage (`creer`).
export function ecrireVersionsBrief(config, slug, { creer = false, versions = undefined } = {}) {
  if (!testAccroches(config)) return null;
  const v = versions === undefined ? lireVersionsBrief(config.depot, slug) : versions;
  const faceDir = path.join(config.media, slug, "face");
  const f = path.join(faceDir, "versions-brief.json");
  if (!v) { if (existe(f)) fs.rmSync(f, { force: true }); return null; }
  if (!existe(faceDir) && !creer) return null;
  if (lireJson(f, null)?.empreinte !== v.empreinte) ecrireJson(f, v);
  return f;
}

// Le corps commun d'un brief à versions (onglet Brief, interface « braise », 19/12/2026), pour assembler le script d'une
// version : accroche choisie + corps + fin choisie. Contrat 2.2 : le texte complet est celui du reel normal V1 sans sa fin,
// sa première ligne est l'accroche de V1 ; les fins vivent à part. Le corps commence donc à la ligne d'après, et
// `corps_debut` (ses premiers mots, donnés par brief.py) le confirme ; sinon on le cherche dans le texte. Levier « tout »
// (chaque version a son texte complet) ou corps introuvable : null.
const plat = (t) => String(t || "").toLowerCase().normalize("NFC").replace(/\u2019/g, "'").replace(/\s+/g, " ").trim();
export function corpsDesVersions(texte, versions) {
  if (!versions || versions.levier === "tout") return null;
  const lignes = String(texte || "").replace(/\r/g, "").split("\n");
  const premiere = lignes.findIndex((l) => l.trim());
  if (premiere < 0) return null;
  const debut = plat(versions.corps_debut);
  const commence = (i) => plat(lignes.slice(i).join(" ")).startsWith(debut);
  let i = lignes.findIndex((l, k) => k > premiere && l.trim());
  if (i < 0) return null;
  if (debut.length && !commence(i)) {
    i = lignes.findIndex((l, k) => k > premiere && l.trim() && commence(k));
    if (i < 0) return null;
  }
  const corps = lignes.slice(i).join("\n").trim();
  return corps || null;
}

const libelleAccroche = (k) => `Accroche ${k}`;
const LIBELLES_FINS = { "fin-essai": "Fin essai (abonne-toi)", "fin-normale": "Fin reel normal" };

// `CarteDetail.versions` (contrat 2.10) : null hors test d'accroches. Tout se déduit des fichiers.
export function versionsDe(config, slug) {
  const reglage = testAccrochesActif(config);
  if (!reglage) return null;
  const brief = lireVersionsBrief(config.depot, slug);
  const montageDir = dossierMontage(config.media, slug);
  const maitre = maitreDe(montageDir);
  if (!brief && !maitre) return null;
  if (brief) { try { ecrireVersionsBrief(config, slug, { versions: brief }); } catch { /* copie refaite au prochain passage */ } }
  const faceDir = path.join(config.media, slug, "face");
  const dossierMaitre = maitre ? path.join(montageDir, maitre) : null;
  const vj = dossierMaitre ? lireVersionsJson(dossierMaitre) : null;
  const tournees = prisesTournees(faceDir);
  const lireVues = (nom, cle) => { const j = dossierMaitre ? lireJson(path.join(dossierMaitre, "versions", nom), null) : null; return objet(j?.[cle]) ? j[cle] : {}; };
  const vuesA = lireVues("vues-apercu.json", "parties");
  // Les vidéos finales ouvertes (écrit par la route du lot D) : lu seulement, pour l'étape.
  const vuesV = lireVues("vues-videos.json", "videos");
  const vue = (k) => vide(vj?.parties?.[k]) || (Boolean(vj?.parties?.[k]?.empreinte) && vuesA[k]?.empreinte === vj.parties[k].empreinte);

  // Les accroches : celles du brief (V1 à V5), sinon celles du montage.
  const liste = brief?.liste?.length ? brief.liste
    : Object.keys(vj?.parties || {}).filter((k) => ACCROCHE.test(k)).sort().map((k) => ({ id: `v${k.slice(1)}` }));
  const accroches = liste.map((x) => {
    const k = Number(ESSAI.exec(String(x.id))?.[1]);
    const partie = `a${k}`;
    const p = vj?.parties?.[partie];
    return { id: x.id, partie, numero: k, libelle: libelleAccroche(k), famille: x.famille || null, texte: sansLocuteur(x.texte) || null,
      tournee: tournees ? Boolean(tournees[partie]?.trouvee) : null,
      montee: Boolean(p && plage(p)), images: p && plage(p) ? p.images : null, vue: vue(partie) };
  }).filter((x) => x.numero);
  const fins = FINS.map((id) => {
    const p = vj?.parties?.[id];
    return { id, libelle: LIBELLES_FINS[id], texte: (id === "fin-essai" ? brief?.fin_essai : brief?.fin_normale) || null,
      tournee: tournees ? Boolean(tournees[id]?.trouvee) : null,
      montee: Boolean(p && plage(p)), images: p && plage(p) ? p.images : null, vue: vue(id) };
  });
  const corpsP = vj?.parties?.corps;
  const corps = { images: corpsP && plage(corpsP) ? corpsP.images : null, vue: vue("corps"), vide: vide(corpsP) };

  // Les prises tournées : versions possibles = accroches trouvées (au moins min_versions) avec les deux fins.
  let prises = null;
  if (tournees) {
    const n = accroches.filter((a) => a.tournee).length;
    const nFins = fins.filter((f) => f.tournee).length;
    prises = { accroches: n, total: accroches.length, fins: nFins, test_possible: n >= reglage.min_versions && nFins === 2,
      normale_possible: Boolean(tournees.a1?.trouvee && tournees.corps?.trouvee && tournees["fin-normale"]?.trouvee) };
  }

  // Les vidéos (essais d'abord, puis les normales) et la fabrication.
  const videos = [];
  let fabrication = null;
  if (vj) {
    const ordre = (k) => (ESSAI.test(k) ? 0 : 1) * 10 + Number(k.slice(1));
    for (const [id, v] of Object.entries(vj.versions).filter(([k]) => ESSAI.test(k) || NORMALE.test(k)).sort((a, b) => ordre(a[0]) - ordre(b[0]))) {
      const ok = aJour(v);
      let url = null;
      if (ok && typeof v.video === "string") {
        const abs = path.resolve(dossierMaitre, v.video);
        const base = path.join(config.media, slug) + path.sep;
        const s = abs.startsWith(base) ? stat(abs) : null;
        if (s) url = urlMedia(slug, path.relative(path.join(config.media, slug), abs).split(path.sep).join("/")) + `?v=${String(v.fabrication.empreinte).slice(7, 19)}`;
      }
      const ouverte = ok && vuesV[id]?.empreinte === v.fabrication.empreinte;
      videos.push({ id, essai: ESSAI.test(id), numero: Number(id.slice(1)), etat: v.fabrication?.etat || "a_faire", a_jour: ok,
        url, ouverte, duree_s: Number.isFinite(v.fabrication?.duree_s) ? v.fabrication.duree_s : null,
        erreur: v.fabrication?.etat === "erreur" });
    }
    const f = objet(vj.fabrication) ? vj.fabrication : null;
    const enCours = Boolean(f && pidVivant(f.pid));
    fabrication = { en_cours: enCours, faites: videos.filter((x) => x.a_jour).length, total: videos.length,
      courante: enCours ? (videos.find((x) => x.etat === "en_cours")?.id || null) : null };
  }

  const essais = videos.filter((x) => x.essai);
  const apercu = Boolean(dossierMaitre && existe(path.join(dossierMaitre, "apercu", "apercu.json")));
  const apercus = vj ? apercusDesVersions(config, slug, dossierMaitre, vj) : null;
  const aVoir = accroches.filter((a) => a.montee);
  const toutVu = Boolean(vj) && aVoir.length > 0 && aVoir.every((a) => a.vue) && corps.vue;
  let etape;
  if (fabrication?.en_cours) etape = "fabrication";
  else if (!vj || !apercu) etape = tournees ? "tournees" : "a_tourner";
  else if (!toutVu) etape = "apercu";
  else if (!essais.length || essais.some((x) => !x.a_jour)) etape = "a_fabriquer";
  else if (essais.some((x) => !x.ouverte)) etape = "a_regarder";
  else etape = "pret";
  const pasVues = aVoir.filter((a) => !a.vue).map((a) => a.libelle.toLowerCase());
  if (vj && !corps.vue) pasVues.push("le corps");
  return {
    etape, levier: brief?.levier || vj?.levier || null, pourquoi: brief?.pourquoi || null,
    accroches, fins, corps, prises, videos, fabrication,
    tout_vu: toutVu, a_voir: pasVues,
    peut_fabriquer: etape === "a_fabriquer",
    ...(apercus ? { apercus: apercus.liste, apercus_etat: apercus.etat } : {}),
  };
}

// ---------------------------------------------------------------- un aperçu par version (22/12/2026)
// Chaque version (accroche + corps + fin) a son aperçu à elle, joué d'un bout à l'autre : versions/<id>/apercu/, fait par
// versions.py (composer, ou `apercus` en rattrapage) depuis l'aperçu du maître. Ses adresses sont relatives au maître :
// le lecteur garde la même base. Un aperçu est prêt quand il a été fait pour l'empreinte actuelle de sa version et pour
// l'aperçu actuel du maître (même règle que apercu_a_jour de versions.py) ; sinon, aucune adresse : jamais un aperçu
// d'avant ni celui du maître entier.
const ALGO_APERCU = "apercu-version/1";

function empreinteFichier(f) {
  try { return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } catch { return null; }
}

function apercusDesVersions(config, slug, dossierMaitre, vj) {
  const fm = path.join(dossierMaitre, "apercu", "apercu.json");
  const empM = existe(fm) ? empreinteFichier(fm) : null;
  const base = path.join(config.media, slug);
  const ordre = (k) => (ESSAI.test(k) ? 0 : 1) * 10 + Number(k.slice(1));
  const liste = Object.entries(vj.versions).filter(([k]) => ESSAI.test(k) || NORMALE.test(k)).sort((a, b) => ordre(a[0]) - ordre(b[0]))
    .map(([id, v]) => {
      const f = path.join(dossierMaitre, "versions", id, "apercu", "apercu.json");
      const a = empM ? lireJson(f, null) : null;
      const s = a?.source;
      const camera = typeof a?.camera?.fichier === "string" ? path.resolve(dossierMaitre, a.camera.fichier) : null;
      const pret = Boolean(a && s?.algo === ALGO_APERCU && s.empreinte === v?.empreinte && s.maitre === empM
        && camera && camera.startsWith(dossierMaitre + path.sep) && existe(camera));
      const t = pret ? Math.round(stat(f)?.mtimeMs || 0) : 0;
      return { id, accroche: Number(id.slice(1)), fin: ESSAI.test(id) ? "essai" : "normale", images: Number.isInteger(v?.images) ? v.images : null,
        url: pret ? `${urlMedia(slug, path.relative(base, f).split(path.sep).join("/"))}?v=${t}` : null };
    });
  const manque = liste.some((x) => !x.url);
  let etat = "pret";
  if (manque) etat = !empM ? "sans_apercu" : rattraperApercus(config, slug, dossierMaitre, `${empM}:${Math.round(stat(path.join(dossierMaitre, "versions", "versions.json"))?.mtimeMs || 0)}`);
  return { liste, etat };
}

// Rattrapage (un montage composé avant le 22/12/2026, ou un aperçu de version raté) : au premier affichage, le studio
// lance `versions.py apercus` en fond (son groupe de processus, 10 min au plus), une fois à la fois par contenu, puis
// prévient l'interface. Pas pendant que le monteur travaille : son `composer` fait les aperçus. Un rattrapage fini n'est pas
// relancé tant que rien ne change (aperçu du maître, versions.json) : s'il manque encore un aperçu, c'est une erreur, dite
// à l'écran. Rend l'état affiché : en_preparation, monteur, erreur.
const rattrapages = new Map();   // slug -> PID
const finis = new Map();         // slug -> signature du dernier rattrapage fini
const ctxApercus = new WeakMap();   // config du serveur -> ce que reçoivent ses routes (un studio par config)

export function brancherApercusVersions(ctx) { ctxApercus.set(ctx.config, ctx); }

function rattraperApercus(config, slug, dossierMaitre, signature) {
  if (rattrapages.has(slug)) return "en_preparation";
  if (finis.get(slug) === signature) return "erreur";
  const ctx = ctxApercus.get(config);
  if (!ctx) return "en_preparation";
  if (ctx.pont?.actif?.(`${slug}:monteur`)) return "monteur";
  const py = cheminVersionsPy(config);
  if (!py) return "erreur";
  const env = { ...process.env, ...(config.depot ? { STUDIO_DEPOT: config.depot } : {}), ...(config.client?.id ? { STUDIO_CLIENT: config.client.id } : {}) };
  let p;
  try { p = spawn("python3", [py, "apercus", dossierMaitre], { detached: true, stdio: ["ignore", "pipe", "pipe"], env }); } catch { return "erreur"; }
  rattrapages.set(slug, p.pid);
  let sortie = "";
  p.stdout.on("data", (b) => { sortie += b; });
  p.stderr.on("data", (b) => { sortie += b; });
  const minuterie = setTimeout(() => { try { process.kill(-p.pid, "SIGTERM"); } catch { /* fini */ } }, Number(ctx.env?.STUDIO_APERCUS_DELAI_MS) || 10 * 60e3);
  minuterie.unref?.();
  const fin = (code) => {
    clearTimeout(minuterie);
    if (rattrapages.get(slug) !== p.pid) return;
    rattrapages.delete(slug);
    finis.set(slug, signature);
    ctx.journal?.("versions_apercus", { slug, code, fin: String(sortie).trim().split("\n").pop()?.slice(0, 200) || "" });
    ctx.diffuser("versions", { slug });
    ctx.rafraichir();
  };
  p.on("error", () => fin(-1));
  p.on("close", (code) => fin(code));
  ctx.journal?.("versions_apercus_lance", { slug, pid: p.pid });
  return "en_preparation";
}

// ---------------------------------------------------------------- notes de l'aperçu

const PHRASE_PORTEE = {
  corps: () => "Note dans le corps : vaut pour toutes les versions.",
  "fin-essai": (n) => `Note dans la fin essai : vaut pour les ${n} essais.`,
  "fin-normale": () => "Note dans la fin normale : vaut pour la version normale.",
};

function selectionPropre(s, partie) {
  const accroche = Number.isInteger(s?.accroche) && s.accroche >= 1 && s.accroche <= 5 ? s.accroche
    : ACCROCHE.test(partie) ? Number(partie.slice(1)) : null;
  const fin = ["essai", "normale"].includes(s?.fin) ? s.fin : partie === "fin-normale" ? "normale" : partie === "fin-essai" ? "essai" : null;
  return { accroche, fin };
}

// Une note de l'aperçu (route POST /api/cartes/:slug/apercu/notes), appelée avant son écriture dans notes-apercu.json :
// rend la note complétée (`partie`, `versions`, `selection`, contrat 2.7) et `portee`, la phrase ajoutée au message du
// monteur, ou `null` hors versions (note et message inchangés). `note.selection` (ce que l'aperçu jouait) n'est gardé
// qu'en mode versions.
export function noteVersions(config, slug, dossier, note) {
  const { selection, ...base } = note || {};
  const vj = testAccrochesActif(config) ? lireVersionsJson(dossier) : null;
  if (!vj) return { note: base, portee: null };
  const partie = Object.entries(vj.parties).find(([, p]) => plage(p) && base.image >= p.images[0] && base.image < p.images[1])?.[0] || null;
  if (!partie) return { note: { ...base, partie: null, versions: [], selection: selectionPropre(selection, "") },
    portee: "Note hors des parties repérées du montage : vérifie à quelle version elle s'applique." };
  const versions = Object.entries(vj.versions).filter(([, v]) => Array.isArray(v?.parties) && v.parties.includes(partie)).map(([k]) => k).sort();
  const nEssais = Object.keys(vj.versions).filter((k) => ESSAI.test(k)).length;
  const phrase = ACCROCHE.test(partie)
    ? `Note dans l'accroche ${partie.slice(1)} : ne change que cette accroche.`
    : PHRASE_PORTEE[partie]?.(nEssais) || `Note dans la partie ${partie}.`;
  return { note: { ...base, partie, versions, selection: selectionPropre(selection, partie) },
    portee: `${phrase} (partie ${partie}, versions qui changent : ${versions.join(", ") || "aucune"} ; corrige seulement cette partie, puis recompose les versions.)` };
}

// ---------------------------------------------------------------- routes

const PHRASES_FABRIQUER = {
  CHEVAUCHE: "Un élément du montage est à cheval entre deux parties : demande à ton monteur de le reprendre, puis relance.",
  PROGRAMMEE: "Une de ces versions est déjà programmée : annule le reel d'essai pour la changer.",
  OCCUPE: "Les vidéos sont déjà en fabrication.",
  MOINS_DE_3: "Il faut au moins trois accroches montées pour fabriquer les essais.",
  FIN_MANQUANTE: "Il manque une des deux fins dans le montage : demande à ton monteur de la remettre.",
  OUVERTURE: "Le début du montage ne peut pas servir aux essais tel quel : demande à ton monteur de le reprendre, puis relance.",
  FILTRE: "Le montage a été retouché d'une façon que les essais ne savent pas reprendre : demande à ton monteur de le refaire, puis relance.",
  PAS_REPERE: "Les accroches et les fins ne sont pas encore repérées dans le montage : demande à ton monteur de finir, puis relance.",
};

const suivis = new Map();   // slug -> minuterie de la fabrication en fond

// Suit une fabrication en fond par son PID (noté par versions.py dans versions.json) : l'interface est prévenue à chaque
// changement du fichier, puis à la fin. Rien ne tourne quand aucune file n'est lancée.
function suivreFabrication(ctx, slug, dossierMaitre) {
  if (suivis.has(slug)) return;
  const f = path.join(dossierMaitre, "versions", "versions.json");
  let avant = stat(f)?.mtimeMs || 0;
  const tour = () => {
    const vj = lireVersionsJson(dossierMaitre);
    const t = stat(f)?.mtimeMs || 0;
    if (t !== avant) { avant = t; ctx.diffuser("versions", { slug }); }
    if (!vj?.fabrication || !pidVivant(vj.fabrication.pid)) {
      clearInterval(suivis.get(slug));
      suivis.delete(slug);
      ctx.journal?.("versions_fabrication_fin", { slug });
      ctx.diffuser("versions", { slug });
      ctx.rafraichir();
    }
  };
  const m = setInterval(tour, Number(ctx.env?.STUDIO_VERSIONS_SUIVI_MS) || 1500);
  m.unref?.();
  suivis.set(slug, m);
}

async function outilVersions(config, args, delaiMs) {
  const py = cheminVersionsPy(config);
  if (!py) throw new ErreurStudio("OUTIL_ABSENT", "La fabrication des versions n'est pas encore installée sur ton Mac.", 503);
  // STUDIO_DEPOT : versions.py y lit le test programmé (publications/essais/<slug>.json) et refuse de changer une
  // version déjà programmée (BLOQUE PROGRAMMEE).
  const env = config.depot ? { ...process.env, STUDIO_DEPOT: config.depot } : process.env;
  const r = await executer("python3", [py, ...args], { delaiMs, env });
  const v = lireVerdict(r.sortie);
  if (v?.ok) return { ...v, sortie: r.sortie };
  if (v && !v.ok) throw new ErreurStudio(v.code, PHRASES_FABRIQUER[v.code] || MESSAGE_GENERIQUE, 409);
  throw new ErreurStudio("ECHEC", MESSAGE_GENERIQUE, 500);
}

// Routes des versions : rend `true` quand elle a répondu, `false` sinon (chemin habituel). Éteintes sans le réglage.
//   POST /api/cartes/:slug/apercu/vue        { partie, de, a } -> vues-apercu.json ; { vue }
//   POST /api/cartes/:slug/versions/fabriquer {}               -> composer puis fabriquer --a-refaire --fond ; { file }
export async function routesVersions(ctx, m, p, corps, res) {
  const { config } = ctx;
  if (m !== "POST" || p[0] !== "cartes" || p.length !== 4) return false;
  const quoi = `${p[2]}/${p[3]}`;
  if (quoi !== "apercu/vue" && quoi !== "versions/fabriquer") return false;
  if (!testAccrochesActif(config)) return false;
  const slug = decodeURIComponent(p[1]);
  const montageDir = dossierMontage(config.media, slug);
  const maitre = maitreDe(montageDir);
  const dossierMaitre = maitre ? path.join(montageDir, maitre) : null;
  const vj = dossierMaitre ? lireVersionsJson(dossierMaitre) : null;
  if (!vj) throw new ErreurStudio("PAS_DE_VERSIONS", "Ce montage n'a pas encore ses versions d'essai.", 409);

  if (quoi === "apercu/vue") {
    const partie = String(corps?.partie || "");
    const pt = vj.parties[partie];
    const de = Number(corps?.de), a = Number(corps?.a);
    if (!pt || !plage(pt) || !Number.isInteger(de) || !Number.isInteger(a) || de > a) throw new ErreurStudio("CORPS_ILLISIBLE", MESSAGE_GENERIQUE, 400);
    // Vue = parcourue jusqu'au bout : la lecture est entrée au début de la partie (à une image près) et a atteint sa
    // dernière image (à deux images près : la lecture peut sauter une image).
    const complete = de <= pt.images[0] + 1 && a >= pt.images[1] - 3;
    if (!complete) { ctx.envoyerJson(res, 200, { vue: false }); return true; }
    const f = path.join(dossierMaitre, "versions", "vues-apercu.json");
    const j = lireJson(f, null);
    const parties = objet(j?.parties) ? j.parties : {};
    if (parties[partie]?.empreinte !== pt.empreinte) {
      parties[partie] = { le: ctx.isoZurich ? ctx.isoZurich() : isoZurich(), empreinte: pt.empreinte || null };
      ecrireJson(f, { version: 1, parties });
      ctx.diffuser("versions", { slug });
    }
    ctx.envoyerJson(res, 200, { vue: true });
    return true;
  }

  // « Fabrique les essais »
  if (ctx.pont?.actif?.(`${slug}:monteur`)) throw new ErreurStudio("OCCUPE", "Ton monteur travaille encore : attends qu'il ait fini pour fabriquer les essais.", 409);
  if (objet(vj.fabrication) && pidVivant(vj.fabrication.pid)) throw new ErreurStudio("OCCUPE", "Les vidéos sont déjà en fabrication.", 409);
  const v = versionsDe(config, slug);
  if (!v?.tout_vu) throw new ErreurStudio("PAS_VU", `Regarde d'abord jusqu'au bout : ${(v?.a_voir || []).join(", ") || "chaque accroche et le corps"}.`, 409);
  await outilVersions(config, ["composer", dossierMaitre], 5 * 60e3);
  const r = await outilVersions(config, ["fabriquer", dossierMaitre, "--a-refaire", "--fond"], 60e3);
  const file = (/^FILE\s+(\S+)/m.exec(r.sortie)?.[1] || "").split(",").filter(Boolean);
  ctx.journal?.("versions_fabriquer", { slug, file });
  suivreFabrication(ctx, slug, dossierMaitre);
  ctx.diffuser("versions", { slug });
  ctx.rafraichir();
  ctx.envoyerJson(res, 200, { file });
  return true;
}
