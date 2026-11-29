// L'écran de tournage (studio de Yoan, 29/11/2026) : pour un reel en écran partagé, deux fenêtres d'appli à part,
// ouvertes par le serveur et placées ensemble sur l'écran où est la webcam, sans plein écran (le bouton vert les
// enverrait sur un autre bureau) :
//   - « Tes notes » en bandeau, en haut au centre, juste sous la caméra (hors de la vidéo) ;
//   - « Mindmap : <titre> » juste en dessous, un peu plus large que haute (9:8, la moitié basse du reel), au plus
//     1080 x 960 points de page ; c'est elle que l'enregistreur capture (capture de fenêtre, titre stable).
//
// Chaque fenêtre est un Chrome lancé directement (jamais le Chrome habituel : un profil à elle dans <home>/fenetres/),
// sans onglets ni barre d'adresse (--app). Son PID est noté : rouvrir referme d'abord la fenêtre précédente du même
// rôle (par son PID, après avoir vérifié que c'est bien ce Chrome-là), jamais de doublon. Sans Chrome : le navigateur
// par défaut, sans place ni taille.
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

// Referme la fenêtre précédente du rôle, par son PID noté, seulement si ce processus est bien le Chrome de ce
// profil (un PID réutilisé par autre chose n'est jamais touché).
export async function fermerFenetre(config, role) {
  const f = fichierPid(config, role);
  let note = null;
  try { note = JSON.parse(fs.readFileSync(f, "utf8")); } catch { return false; }
  fs.rmSync(f, { force: true });
  const pid = Number(note?.pid);
  if (!Number.isInteger(pid) || pid <= 1 || !vivant(pid)) return false;
  let commande = "";
  try { commande = execFileSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }); } catch { return false; }
  if (!commande.includes(`--user-data-dir=${profilFenetre(config, role)}`)) return false;
  try { process.kill(pid, "SIGTERM"); } catch { return false; }
  for (let i = 0; i < 50 && vivant(pid); i++) await attendre(100);
  if (vivant(pid)) { try { process.kill(pid, "SIGKILL"); } catch {} for (let i = 0; i < 20 && vivant(pid); i++) await attendre(100); }
  return true;
}

// Ouvre une fenêtre d'appli (rôle « notes » ou « mindmap ») à sa place, après avoir refermé la précédente.
// Rend { fenetre: true } (Chrome à part) ou { fenetre: false } (navigateur par défaut).
export async function ouvrirFenetre(config, role, url, place) {
  const chrome = programmeChrome();
  await fermerFenetre(config, role);
  if (!chrome) {
    const r = await executer(process.env.STUDIO_OUVRIR || "/usr/bin/open", [url], { delaiMs: 15000 });
    if (r.code !== 0) throw new Error(`ouverture refusée (${role})`);
    return { fenetre: false };
  }
  const profil = profilFenetre(config, role);
  fs.mkdirSync(profil, { recursive: true });
  // Trousseau factice : ces profils ne gardent aucun mot de passe, et Chrome ne demande jamais le trousseau du Mac (au
  // 29/11, sans lui, un Chrome lancé hors de la session de Yoan affichait « Trousseau introuvable »).
  const args = [`--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check", "--use-mock-keychain",
    "--password-store=basic", `--app=${url}`,
    `--window-size=${place.largeur},${place.hauteur}`, `--window-position=${place.x},${place.y}`];
  const enfant = spawn(chrome, args, { detached: true, stdio: "ignore" });
  await new Promise((ok, ko) => { enfant.once("spawn", ok); enfant.once("error", ko); });
  enfant.unref();
  fs.writeFileSync(fichierPid(config, role), JSON.stringify({ pid: enfant.pid, ouverte_le: new Date().toISOString(), url }) + "\n");
  return { fenetre: true, pid: enfant.pid };
}
