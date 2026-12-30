// L'écran de tournage (studio de Yoan, 29/11/2026) : pour un reel en écran partagé, deux fenêtres d'appli à part,
// ouvertes par le serveur et placées ensemble sur l'écran où est la webcam, sans plein écran (le bouton vert les
// enverrait sur un autre bureau) :
//   - « Tes notes » en bandeau, en haut au centre, juste sous la caméra (hors de la vidéo) ;
//   - « Mindmap du tournage » juste en dessous, un peu plus large que haute (9:8, la moitié basse du reel), au plus
//     1080 x 960 points de page ; c'est elle que l'enregistreur capture (capture de fenêtre).
//
// Chaque fenêtre est un Chrome lancé directement (jamais le Chrome habituel : un profil à elle dans <home>/fenetres/),
// sans onglets ni barre d'adresse (--app), avec son port de pilotage local (--remote-debugging-port=0, lu dans
// DevToolsActivePort de son profil). Une fenêtre déjà ouverte n'est JAMAIS remplacée (29/11/2026 : l'enregistreur
// suivait la fenêtre refermée et a filmé une image figée de l'ancienne mindmap) : la même fenêtre, même processus,
// change de page, et son titre reste le même d'un reel à l'autre (TITRES), pour que l'enregistreur garde sa source.
// Une fenêtre fermée par Yoan (processus mort, ou Chrome resté ouvert sans fenêtre) est rouverte ; une ancienne
// fenêtre qu'on ne sait pas piloter est refermée (par son PID, après avoir vérifié que c'est bien ce Chrome-là) et
// rouverte, une seule fois. Sans Chrome : le navigateur par défaut, sans place ni taille.
// Une fenêtre n'est annoncée ouverte que si le Mac l'affiche vraiment (14/12/2026 : le serveur disait la mindmap
// ouverte alors qu'aucune fenêtre n'existait) : sa place rendue est celle mesurée, pas celle demandée.
//
// Les fenêtres sont détachées du serveur (lancées par un shell qui se termine aussitôt : leur parent devient le
// système, leur groupe de processus est à elles). Elles survivent à un redémarrage du serveur, et le garde, qui ne
// redémarre qu'un serveur sans processus enfant, n'est pas bloqué par une fenêtre laissée ouverte. Le serveur les
// retrouve par leur fichier d'état <home>/fenetres/<rôle>.json.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { executer } from "./commandes.mjs";

export const BARRE_DE_TITRE = 28;   // la barre de titre d'une fenêtre d'appli de Chrome sur le Mac, en points
export const ECART = 8;
export const MINDMAP_MAX = { largeur: 1080, hauteur: 960 };

// Les écrans du Mac, lus par AppKit : [{ f: [x, y, l, h], v: [x, y, l, h], integre }] dans le repère du Mac (origine
// en bas à gauche de l'écran à la barre des menus, le premier de la liste) ; v = la part utilisable (sans barre des
// menus ni Dock). STUDIO_ECRANS (JSON) les remplace dans les essais.
const LIRE_ECRANS = `ObjC.import("AppKit"); ObjC.import("CoreGraphics");
var s = $.NSScreen.screens, out = [];
for (var i = 0; i < s.count; i++) { var e = s.objectAtIndex(i), f = e.frame, v = e.visibleFrame;
  var id = ObjC.unwrap(e.deviceDescription.objectForKey("NSScreenNumber"));
  out.push({ f: [f.origin.x, f.origin.y, f.size.width, f.size.height], v: [v.origin.x, v.origin.y, v.size.width, v.size.height],
    integre: $.CGDisplayIsBuiltin(id) === 1 }); }
JSON.stringify(out);`;

export async function ecransDuMac() {
  if (process.env.STUDIO_ECRANS !== undefined) {
    try { return JSON.parse(process.env.STUDIO_ECRANS); } catch { return []; }
  }
  const r = await executer("/usr/bin/osascript", ["-l", "JavaScript", "-e", LIRE_ECRANS], { delaiMs: 8000 });
  if (r.code !== 0) return [];
  try { const l = JSON.parse(r.sortie.trim()); return Array.isArray(l) ? l : []; } catch { return []; }
}

const nombre = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);

// La zone où poser les fenêtres, dans le repère des fenêtres (origine en haut à gauche de l'écran à la barre des
// menus) : l'écran intégré du Mac s'il est là (la webcam est au milieu de son bord du haut), même quand un écran
// externe a la barre des menus ; sinon l'écran à la barre des menus. Sans lecture des écrans : ce que la fenêtre du
// studio voit de son écran (repli).
export function zoneDeTournage(ecrans = [], repli = {}) {
  const ok = (e) => e && [e.f, e.v].every((r) => Array.isArray(r) && r.length === 4 && r.every((n) => Number.isFinite(n))) && e.v[2] > 0 && e.v[3] > 0;
  const valides = (Array.isArray(ecrans) ? ecrans : []).filter(ok);
  if (!valides.length) {
    const largeur = Math.round(nombre(repli.largeur) || 1512);
    const haut = Math.max(0, Math.min(120, Math.round(nombre(repli.haut) ?? 38)));
    const hauteur = Math.round(nombre(repli.hauteur) || 982 - haut);
    return { x: Math.round(nombre(repli.gauche) || 0), y: haut, largeur, hauteur, integre: null };
  }
  const principal = valides[0];
  const ecran = valides.find((e) => e.integre) || principal;
  const [vx, vy, vl, vh] = ecran.v;
  return { x: Math.round(vx), y: Math.round(principal.f[3] - (vy + vh)), largeur: Math.round(vl), hauteur: Math.round(vh), integre: Boolean(ecran.integre) };
}

// La place des deux fenêtres dans la zone : les notes en bandeau centré en haut (sous la caméra), la mindmap juste
// en dessous, centrée, page en 9:8, la plus grande qui tient (au plus 1080 x 960), rien qui se chevauche.
export function dispositionTournage(zone) {
  const { x, y, largeur: L, hauteur: H } = zone;
  const ln = Math.min(L - 2 * ECART, Math.max(420, Math.min(720, Math.round(L * 0.46))));
  const hn = Math.max(160, Math.min(240, Math.round(H * 0.22)));
  const notes = { largeur: ln, hauteur: hn, x: x + Math.round((L - ln) / 2), y };
  let hp = Math.max(200, Math.min(MINDMAP_MAX.hauteur, H - hn - ECART - BARRE_DE_TITRE));
  let lp = Math.round((hp * 9) / 8);
  if (lp > L - 2 * ECART) { lp = L - 2 * ECART; hp = Math.round((lp * 8) / 9); }
  const mindmap = { largeur: lp, hauteur: hp + BARRE_DE_TITRE, x: x + Math.round((L - lp) / 2), y: y + hn + ECART };
  return { notes, mindmap };
}

const CHROMES = ["/Applications/Google Chrome.app", path.join(process.env.HOME || "", "Applications", "Google Chrome.app")];

// Le programme de Chrome à lancer, ou null (STUDIO_CHROME : une appli .app ou un exécutable ; vide = pas de Chrome).
export function programmeChrome() {
  const v = process.env.STUDIO_CHROME;
  const appli = v !== undefined ? v || null : CHROMES.find((c) => fs.existsSync(c)) || null;
  if (!appli) return null;
  return appli.endsWith(".app") ? path.join(appli, "Contents", "MacOS", "Google Chrome") : appli;
}

const dossierFenetres = (config) => path.join(config.home, "fenetres");
export const profilFenetre = (config, role) => path.join(dossierFenetres(config), `profil-${role}`);
const fichierPid = (config, role) => path.join(dossierFenetres(config), `${role}.json`);

const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Ce PID est-il le Chrome principal de ce profil (pas un de ses processus d'aide, jamais un PID réutilisé) ?
function estLeChrome(config, role, pid) {
  if (!Number.isInteger(pid) || pid <= 1 || !vivant(pid)) return false;
  let commande = "";
  try { commande = execFileSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }); } catch { return false; }
  return commande.includes(`--user-data-dir=${profilFenetre(config, role)}`) && !commande.includes(" --type=");
}

// Les Chrome qui tiennent le profil du rôle : celui noté par le serveur, et celui que Chrome inscrit dans son verrou
// (SingletonLock -> « machine-PID »). Ils diffèrent quand Chrome s'est relancé lui-même (mise à jour : sans fenêtre,
// --no-startup-window) ou quand le Chrome noté n'était qu'un passeur. Bug du 14/12/2026 : un Chrome sans fenêtre
// relancé seul le 05/12 tenait le profil de la mindmap ; chaque Chrome lancé par le serveur lui passait l'adresse et
// se fermait dans la seconde (« Ouverture dans une session de navigateur existante »), le vieux n'ouvrait rien, et le
// serveur annonçait la mindmap ouverte.
function chromesDuProfil(config, role) {
  const pids = [];
  try { pids.push(Number(JSON.parse(fs.readFileSync(fichierPid(config, role), "utf8"))?.pid)); } catch {}
  try { pids.push(Number(fs.readlinkSync(path.join(profilFenetre(config, role), "SingletonLock")).split("-").pop())); } catch {}
  return [...new Set(pids)].filter((pid) => estLeChrome(config, role, pid));
}

async function arreter(pid) {
  try { process.kill(pid, "SIGTERM"); } catch { return; }
  for (let i = 0; i < 50 && vivant(pid); i++) await attendre(100);
  if (vivant(pid)) { try { process.kill(pid, "SIGKILL"); } catch {} for (let i = 0; i < 20 && vivant(pid); i++) await attendre(100); }
}

// Referme la fenêtre du rôle : chaque Chrome qui tient son profil, par son PID, seulement s'il est bien le Chrome de
// ce profil (un PID réutilisé par autre chose n'est jamais touché).
export async function fermerFenetre(config, role) {
  const pids = chromesDuProfil(config, role);
  fs.rmSync(fichierPid(config, role), { force: true });
  for (const pid of pids) await arreter(pid);
  return pids.length > 0;
}

// Le titre de chaque fenêtre, le même pour tous les reels du tournage (la page du reel garde son propre titre
// dedans) : c'est le nom que Yoan choisit une fois dans l'enregistreur.
export const TITRES = { notes: "Tes notes", mindmap: "Mindmap du tournage" };
const titreFixe = (titre) => `(() => { const T = ${JSON.stringify(titre)}; const fixer = () => { if (document.title !== T) document.title = T; };
  fixer(); const suivre = () => { fixer(); new MutationObserver(fixer).observe(document.head || document.documentElement, { childList: true, subtree: true, characterData: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", suivre); else suivre(); })()`;

// Le pilotage d'une fenêtre : port noté par Chrome dans son profil, puis la page de la fenêtre.
function portDePilotage(profil) {
  try { const p = Number(fs.readFileSync(path.join(profil, "DevToolsActivePort"), "utf8").split("\n")[0]); return p > 0 ? p : null; }
  catch { return null; }
}
function seance(url) {
  return new Promise((ok, ko) => {
    const ws = new WebSocket(url);
    let n = 0;
    const attente = new Map(), ecoutes = [];
    const minuteur = setTimeout(() => { try { ws.close(); } catch {} ko(new Error("pilotage : pas de réponse")); }, 5000);
    ws.onerror = () => { clearTimeout(minuteur); ko(new Error("pilotage : connexion refusée")); };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.id && attente.has(m.id)) { const a = attente.get(m.id); attente.delete(m.id); m.error ? a.ko(new Error(m.error.message)) : a.ok(m.result); }
      else if (m.method) for (const x of ecoutes.filter((x) => x.methode === m.method)) { ecoutes.splice(ecoutes.indexOf(x), 1); x.ok(m.params); }
    };
    ws.onopen = () => {
      clearTimeout(minuteur);
      ok({
        envoyer: (method, params = {}) => new Promise((ok2, ko2) => {
          const id = ++n; attente.set(id, { ok: ok2, ko: ko2 }); ws.send(JSON.stringify({ id, method, params }));
          setTimeout(() => { if (attente.has(id)) { attente.delete(id); ko2(new Error(`pilotage : ${method} sans réponse`)); } }, 10000);
        }),
        evenement: (methode, ms) => new Promise((ok2) => { const x = { methode, ok: ok2 }; ecoutes.push(x); setTimeout(() => ok2(null), ms); }),
        fermer: () => { try { ws.close(); } catch {} },
      });
    };
  });
}

// Les fenêtres que le Mac affiche vraiment pour ce processus (sur le bureau en cours, pas réduites), lues au serveur
// de fenêtres : [{ x, y, largeur, hauteur }] dans le repère des fenêtres, ou null quand on ne peut pas le savoir
// (Chrome sans fenêtre des essais, lecture refusée). STUDIO_FENETRES_AFFICHEES (JSON, une liste) les remplace dans les
// essais, pour tout processus vivant.
const LIRE_FENETRES = `ObjC.import("CoreGraphics");
function run(argv) { var pid = Number(argv[0]), out = [];
  var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0))) || [];
  for (var i = 0; i < l.length; i++) { var w = l[i], b = w.kCGWindowBounds;
    if (w.kCGWindowOwnerPID === pid && w.kCGWindowLayer === 0) out.push({ x: b.X, y: b.Y, largeur: b.Width, hauteur: b.Height }); }
  return JSON.stringify(out); }`;

export async function fenetresAffichees(pid) {
  if (process.env.STUDIO_FENETRES_AFFICHEES !== undefined) {
    try { const l = JSON.parse(process.env.STUDIO_FENETRES_AFFICHEES); return vivant(pid) && Array.isArray(l) ? l : []; } catch { return []; }
  }
  if (process.env.STUDIO_FENETRES_SANS_ECRAN === "1") return null;
  const r = await executer("/usr/bin/osascript", ["-l", "JavaScript", "-e", LIRE_FENETRES, String(pid)], { delaiMs: 8000 });
  if (r.code !== 0) return null;
  try { const l = JSON.parse(r.sortie.trim()); return Array.isArray(l) ? l : null; } catch { return null; }
}
// Une vraie fenêtre, pas un des petits cadres que Chrome garde hors de la vue.
const assezGrande = (f) => f && f.largeur >= 100 && f.hauteur >= 100;

// Dans la fenêtre déjà ouverte du rôle : va à l'adresse (si donnée), pose le titre stable, ramène la fenêtre (taille
// normale, devant) et, si une place est donnée, l'y met. Une seule page : les doublons sont refermés. Rend la place de
// la fenêtre selon Chrome ({ x, y, largeur, hauteur }), ou null si on ne sait pas la piloter.
async function piloter(config, role, url, place = null) {
  const port = portDePilotage(profilFenetre(config, role));
  const pages = port ? await pagesDeLaFenetre(port) : [];
  if (!pages.length) return null;
  const [page, ...doublons] = pages;
  for (const d of doublons) { try { await fetch(`http://127.0.0.1:${port}/json/close/${d.id}`, { signal: AbortSignal.timeout(2000) }); } catch {} }
  let s;
  try {
    s = await seance(page.webSocketDebuggerUrl);
    await s.envoyer("Page.enable");
    await s.envoyer("Page.addScriptToEvaluateOnNewDocument", { source: titreFixe(TITRES[role]) });
    if (url) {
      const charge = s.evenement("Page.loadEventFired", 15000);
      await s.envoyer("Page.navigate", { url });
      await charge;
    }
    await s.envoyer("Runtime.evaluate", { expression: titreFixe(TITRES[role]) });
    let { windowId, bounds } = await s.envoyer("Browser.getWindowForTarget");
    if (bounds.windowState !== "normal") await s.envoyer("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
    if (place) await s.envoyer("Browser.setWindowBounds", { windowId, bounds: { left: place.x, top: place.y, width: place.largeur, height: place.hauteur } });
    await s.envoyer("Page.bringToFront");
    ({ bounds } = await s.envoyer("Browser.getWindowForTarget", { targetId: page.id }));
    return { x: bounds.left, y: bounds.top, largeur: bounds.width, hauteur: bounds.height };
  } catch { return null; } finally { s?.fermer(); }
}
async function pagesDeLaFenetre(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
    const l = await r.json();
    return (Array.isArray(l) ? l : []).filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  } catch { return []; }
}

// Lance Chrome détaché du serveur : un shell le lance en fond, écrit son PID et se termine (Chrome n'est plus un
// enfant du serveur ni dans son groupe de processus). Rend le PID.
function lancerDetache(programme, args) {
  return new Promise((ok, ko) => {
    const sh = spawn("/bin/sh", ["-c", '"$0" "$@" </dev/null >/dev/null 2>&1 & echo $!', programme, ...args],
      { detached: true, stdio: ["ignore", "pipe", "ignore"] });
    let sortie = "";
    sh.stdout.on("data", (d) => { sortie += d; });
    sh.once("error", ko);
    sh.once("close", () => { const pid = Number(sortie.trim()); pid > 1 ? ok(pid) : ko(new Error("lancement refusé")); });
  });
}

// La fenêtre du rôle est-elle vraiment affichée ? { visible, place } : la place lue au serveur de fenêtres du Mac (celle
// que Chrome donne quand on ne peut pas le lire), visible = une vraie fenêtre de ce processus à l'écran.
async function constater(pid, selonChrome) {
  const affichees = await fenetresAffichees(pid);
  if (affichees === null) return { visible: Boolean(selonChrome), place: selonChrome, verifiee: false };
  const grandes = affichees.filter(assezGrande);
  const proche = (f) => selonChrome && Math.abs(f.x - selonChrome.x) <= 4 && Math.abs(f.y - selonChrome.y) <= 4;
  // Pendant que le Mac fait glisser la fenêtre (changement de bureau), sa place lue est encore en route : celle de Chrome.
  const f = grandes.find(proche) || null;
  return { visible: Boolean(f || grandes.length), place: f || selonChrome || grandes[0] || null, verifiee: true };
}

// Ouvre la fenêtre d'appli d'un rôle (« notes » ou « mindmap ») sur cette adresse : la même fenêtre si elle est déjà
// ouverte (elle change de page, sa place et sa taille restent celles que Yoan lui a données), sinon une nouvelle à
// sa place. La fenêtre n'est annoncée ouverte que si elle est vraiment à l'écran : rend { fenetre: true, pid, reprise,
// place } (place mesurée), { fenetre: false } (navigateur par défaut), ou lève une erreur.
export async function ouvrirFenetre(config, role, url, place) {
  const chrome = programmeChrome();
  if (!chrome) {
    const r = await executer(process.env.STUDIO_OUVRIR || "/usr/bin/open", [url], { delaiMs: 15000 });
    if (r.code !== 0) throw new Error(`ouverture refusée (${role})`);
    return { fenetre: false };
  }
  const deja = chromesDuProfil(config, role);
  if (deja.length === 1) {
    const selonChrome = await piloter(config, role, url);
    const vu = selonChrome && await constater(deja[0], selonChrome);
    if (vu?.visible) {
      fs.writeFileSync(fichierPid(config, role), JSON.stringify({ pid: deja[0], ouverte_le: lireNote(config, role)?.ouverte_le || null, url, maj: new Date().toISOString() }) + "\n");
      return { fenetre: true, pid: deja[0], reprise: true, place: vu.place };
    }
  }
  // Fermée par Yoan, cachée, ou pas pilotable (Chrome resté sans fenêtre, Chrome relancé seul par une mise à jour) :
  // tout Chrome qui tient le profil est refermé, puis une fenêtre neuve. Deux essais au plus.
  let raison = "";
  for (let essai = 1; essai <= 2; essai++) {
    await fermerFenetre(config, role);
    const r = await lancer(config, role, chrome, url, place);
    if (r.fenetre) return r;
    raison = r.raison;
  }
  throw new Error(`fenêtre ${role} pas affichée : ${raison}`);
}

async function lancer(config, role, chrome, url, place) {
  const profil = profilFenetre(config, role);
  fs.mkdirSync(profil, { recursive: true });
  fs.rmSync(path.join(profil, "DevToolsActivePort"), { force: true });
  // Trousseau factice : ces profils ne gardent aucun mot de passe, et Chrome ne demande jamais le trousseau du Mac (au
  // 29/11, sans lui, un Chrome lancé hors de la session de Yoan affichait « Trousseau introuvable »).
  // STUDIO_FENETRES_SANS_ECRAN=1 (essais seulement) : Chrome sans fenêtre visible.
  const args = [`--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check", "--use-mock-keychain",
    "--password-store=basic", "--remote-debugging-port=0", `--app=${url}`,
    `--window-size=${place.largeur},${place.hauteur}`, `--window-position=${place.x},${place.y}`,
    ...(process.env.STUDIO_FENETRES_SANS_ECRAN === "1" ? ["--headless=new"] : [])];
  const pid = await lancerDetache(chrome, args);
  fs.writeFileSync(fichierPid(config, role), JSON.stringify({ pid, ouverte_le: new Date().toISOString(), url }) + "\n");
  // Dès que Chrome répond : la page rechargée avec le titre stable (posé avant le chargement : posé après, sur la page
  // encore vide du lancement, il était perdu, 14/12/2026), place imposée (Chrome peut reprendre la place qu'il avait retenue pour cette
  // adresse), puis la fenêtre doit être à l'écran. Un Chrome qui se ferme aussitôt n'a rien ouvert (un autre tenait
  // le profil). Sans port de pilotage (navigateur qui n'en ouvre pas) : la fenêtre à l'écran suffit.
  let selonChrome = null;
  for (let i = 0; i < 60; i++) {
    if (!vivant(pid)) return { fenetre: false, raison: "Chrome s'est fermé aussitôt" };
    if (!selonChrome && portDePilotage(profil)) selonChrome = await piloter(config, role, url, place);
    if (selonChrome || i >= 12) {
      const vu = await constater(pid, selonChrome);
      if (vu.visible) return { fenetre: true, pid, reprise: false, place: vu.place };
      if (!portDePilotage(profil)) break;   // 3 s sans port de pilotage ni fenêtre : ce Chrome n'en ouvrira pas
    }
    await attendre(250);
  }
  await fermerFenetre(config, role);
  return { fenetre: false, raison: "aucune fenêtre à l'écran" };
}

function lireNote(config, role) {
  try { return JSON.parse(fs.readFileSync(fichierPid(config, role), "utf8")); } catch { return null; }
}
