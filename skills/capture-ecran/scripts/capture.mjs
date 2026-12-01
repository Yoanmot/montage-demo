// capture.mjs : les captures d'écran que le monteur prend lui-même (une appli du Mac de Yoan, un site où il est connecté,
// une page publique), puis recadrées. Rien n'est envoyé ; seul le fichier demandé est écrit.
//   node capture.mjs etat                                       l'autorisation d'enregistrer l'écran est-elle là ?
//   node capture.mjs demander                                   ouvre la demande de macOS (une fois)
//   node capture.mjs fenetres ["Nom d'appli"]                   fenêtres ouvertes (JSON)
//   node capture.mjs appli "Claude" <sortie.png> [--titre x]    l'appli passe devant, capture, puis retour à la sienne
//   node capture.mjs site <https://...> <sortie.png> [--attendre 6]   dans son Chrome, avec ses connexions (fenêtre sans onglets)
//   node capture.mjs page <https://...> <sortie.png> [--largeur 1280] [--hauteur 900] [--selecteur css] [--plein]
//                         [--sombre] [--attendre 2]             page publique, navigateur invisible, sans connexion
//   node capture.mjs recadrer <entree.png> <sortie.png> x y l h [--flou x,y,l,h ...]   pixels de l'image d'entrée
// Dernière ligne : PRÊT <fichier> LxH, ou ERREUR <CODE> et code 2.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const NOM = 'Captures du studio.app';
const SOURCE = path.join(ICI, '..', 'appli', NOM);
const dors = (s) => new Promise((r) => setTimeout(r, s * 1000));
class Erreur extends Error { constructor(code, m) { super(m); this.code = code; } }

// ------------------------------------------------------------------ arguments
export function lireArgs(liste) {
  const pos = [], o = {};
  const BOOL = new Set(['plein', 'sombre']);
  for (let i = 0; i < liste.length; i++) {
    const a = liste[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    if (BOOL.has(k)) o[k] = true;
    else if (i + 1 >= liste.length) throw new Erreur('USAGE', `${a} sans valeur`);
    else if (k === 'flou') (o.flou ??= []).push(liste[++i]);
    else o[k] = liste[++i];
  }
  return { pos, o };
}
export function adresse(u) {
  let x; try { x = new URL(u); } catch { throw new Erreur('ADRESSE', `adresse illisible : ${u}`); }
  if (!['https:', 'http:'].includes(x.protocol)) throw new Erreur('ADRESSE', 'seulement http(s)');
  return x.href;
}
const sans = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ‎‏]/g, '').toLowerCase().trim();
// La fenêtre à prendre : appli demandée (nom exact d'abord), titre s'il est donné, visible d'abord, la plus grande.
export function choisir(fenetres, appli, titre) {
  const a = sans(appli), t = sans(titre);
  let l = fenetres.filter((f) => sans(f.appli) === a);
  if (!l.length) l = fenetres.filter((f) => sans(f.appli).includes(a));
  if (t) l = l.filter((f) => sans(f.titre).includes(t));
  return l.sort((x, y) => (y.visible - x.visible) || (y.largeur * y.hauteur - x.largeur * x.hauteur))[0] || null;
}

// ------------------------------------------------------------------ l'appli de capture (posée une fois, dans ~/Applications)
function poser() {
  const dest = path.join(os.homedir(), 'Applications', NOM), b = 'Contents/MacOS/Captures';
  const meme = fs.existsSync(path.join(dest, b)) && fs.readFileSync(path.join(dest, b)).equals(fs.readFileSync(path.join(SOURCE, b)));
  if (!meme) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.rmSync(dest, { recursive: true, force: true });
    execFileSync('cp', ['-R', SOURCE, dest]);
  }
  return dest;
}
async function helper(...args) {
  const appli = poser(), d = fs.mkdtempSync(path.join(os.tmpdir(), 'captures-')), rep = path.join(d, 'r.json');
  try {
    // CAPTURES_DIRECT=1 (essais) : l'appli lancée depuis le terminal, avec l'autorisation du terminal
    const p = process.env.CAPTURES_DIRECT ? spawn(path.join(appli, 'Contents/MacOS/Captures'), ['--reponse', rep, ...args], { stdio: 'ignore' }) : spawn('/usr/bin/open', ['-n', '-g', '-a', appli, '--args', '--reponse', rep, ...args], { stdio: 'ignore' });
    await new Promise((ok) => p.on('exit', ok));
    for (let i = 0; i < 300; i++) {
      if (fs.existsSync(rep)) {
        const r = JSON.parse(fs.readFileSync(rep, 'utf8'));
        if (r.erreur) throw new Erreur(r.erreur, r.detail || '');
        return r;
      }
      await dors(0.1);
    }
    throw new Erreur('DELAI', "l'appli de capture ne répond pas");
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
const lister = async () => (await helper('fenetres')).fenetres;
async function prendre(f, sortie) {
  fs.mkdirSync(path.dirname(path.resolve(sortie)), { recursive: true });
  const r = await helper('fenetre', String(f.id), path.resolve(sortie));
  return { ...r, titre: f.titre };
}

// Une fenêtre cachée (autre bureau, sous une autre) n'est souvent plus dessinée par son appli : capture vide. L'appli passe
// donc devant le temps de la capture, puis celle qu'il utilisait revient.
const devant = () => { try { const n = execFileSync('/usr/bin/lsappinfo', ['front'], { encoding: 'utf8' }).trim();
  return (execFileSync('/usr/bin/lsappinfo', ['info', '-only', 'bundleid', n], { encoding: 'utf8' }).match(/"([^"=]+)"\s*$/) || [])[1] || null; } catch { return null; } };
const revenir = (id) => { if (id && !id.startsWith('com.ia-yoan.studio.captures')) try { execFileSync('/usr/bin/open', ['-b', id], { stdio: 'ignore' }); } catch {} };
async function autorise() { if (!(await helper('etat')).autorise) throw new Erreur('PERMISSION', ''); }

async function captureAppli(nom, sortie, o) {
  await autorise();
  const avant = devant();
  try {
    try { execFileSync('/usr/bin/open', ['-a', nom], { stdio: 'ignore' }); } catch { throw new Erreur('APPLI_ABSENTE', `« ${nom} » n'est pas sur ce Mac`); }
    let f = null;
    for (let i = 0; i < 20 && !f?.visible; i++) { await dors(0.7); f = choisir(await lister(), nom, o.titre); }
    if (!f) throw new Erreur('SANS_FENETRE', `« ${nom} » n'a pas de fenêtre à capturer`);
    await dors(Number(o.attendre ?? 2));
    f = choisir(await lister(), nom, o.titre) || f;   // une appli qui démarre remplace sa première fenêtre
    if (!f.visible) throw new Erreur('FENETRE_CACHEE', `la fenêtre de « ${nom} » n'est pas à l'écran (écran éteint ou verrouillé, ou fenêtre réduite)`);
    return await prendre(f, sortie);
  } finally { revenir(avant); }
}

// Son Chrome, avec ses connexions : une fenêtre d'appli (sans onglets ni barre d'adresse). Elle reste ouverte.
async function captureSite(url, sortie, o) {
  const u = adresse(url);
  await autorise();
  const avant = devant(), ids = new Set((await lister()).map((f) => f.id));
  try {
    execFileSync('/usr/bin/open', ['-n', '-a', 'Google Chrome', '--args', `--app=${u}`], { stdio: 'ignore' });
    const neuve = async () => (await lister()).filter((x) => !ids.has(x.id) && x.identifiant === 'com.google.Chrome' && x.visible).sort((a, b) => b.largeur * b.hauteur - a.largeur * a.hauteur)[0] || null;
    let f = null;
    for (let i = 0; i < 20 && !f; i++) { await dors(0.7); f = await neuve(); }
    if (!f) throw new Erreur('SANS_FENETRE', "la page ne s'est pas ouverte à l'écran dans Chrome");
    await dors(Number(o.attendre ?? 6));
    return await prendre((await neuve()) || f, sortie);
  } finally { revenir(avant); }
}

// ------------------------------------------------------------------ page publique : Chrome sans fenêtre, profil jetable
async function capturePage(url, sortie, o) {
  const u = adresse(url), l = Number(o.largeur ?? 1280), h = Number(o.hauteur ?? 900);
  const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!fs.existsSync(exe)) throw new Erreur('CHROME_ABSENT', '');
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'captures-page-'));
  const c = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--use-mock-keychain', '--password-store=basic',
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--lang=fr', `--window-size=${l},${h}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  const fin = () => { try { process.kill(-c.pid, 'SIGKILL'); } catch {} };
  process.on('exit', fin);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { fin(); process.exit(1); });
  try {
    const port = await new Promise((ok, ko) => {
      let b = ''; const t = setTimeout(() => ko(new Erreur('NAVIGATEUR', 'muet')), 20000);
      c.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) { clearTimeout(t); ok(m[1]); } });
      c.on('exit', () => ko(new Erreur('NAVIGATEUR', 'arrêté')));
    });
    const cible = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
    const ws = new WebSocket(cible.webSocketDebuggerUrl);
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Erreur('NAVIGATEUR', 'connexion')); });
    let id = 0, charge = false; const att = new Map();
    ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.method === 'Page.loadEventFired') charge = true;
      if (j.id && att.has(j.id)) { const [ok, ko] = att.get(j.id); att.delete(j.id); j.error ? ko(new Erreur('NAVIGATEUR', j.error.message)) : ok(j.result); } };
    const env = (method, params = {}) => new Promise((ok, ko) => { att.set(++id, [ok, ko]); ws.send(JSON.stringify({ id, method, params })); });
    await env('Page.enable');
    await env('Emulation.setDeviceMetricsOverride', { width: l, height: h, deviceScaleFactor: 2, mobile: false });
    if (o.sombre) await env('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    const nav = await env('Page.navigate', { url: u });
    if (nav.errorText) throw new Erreur('PAGE', nav.errorText);
    for (let i = 0; i < 300 && !charge; i++) await dors(0.1);
    await dors(Number(o.attendre ?? 2));
    const p = { format: 'png' };
    if (o.selecteur) {
      const r = (await env('Runtime.evaluate', { returnByValue: true, expression:
        `(()=>{const e=document.querySelector(${JSON.stringify(o.selecteur)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height}})()` })).result.value;
      if (!r || !r.width || !r.height) throw new Erreur('SELECTEUR', `rien pour ${o.selecteur}`);
      await dors(0.5);
      p.clip = { ...r, scale: 1 }; p.captureBeyondViewport = true;
    } else if (o.plein) {
      const { cssContentSize: t } = await env('Page.getLayoutMetrics');
      p.clip = { x: 0, y: 0, width: l, height: Math.min(t.height, 8000), scale: 1 }; p.captureBeyondViewport = true;
    }
    const img = Buffer.from((await env('Page.captureScreenshot', p)).data, 'base64');
    ws.close();
    fs.mkdirSync(path.dirname(path.resolve(sortie)), { recursive: true });
    fs.writeFileSync(sortie, img);
    return { fichier: sortie, largeur: img.readUInt32BE(16), hauteur: img.readUInt32BE(20) };
  } finally {
    fin(); process.off('exit', fin);
    await dors(0.3);
    try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

// ------------------------------------------------------------------ recadrer (et flouter ce qui est privé)
function recadrer(entree, sortie, boite, flous = []) {
  const n = (s, k) => { const v = s.map(Number); if (v.length !== k || v.some((x) => !Number.isFinite(x) || x < 0)) throw new Erreur('USAGE', `boîte : ${s}`); return v.map(Math.round); };
  const py = `import sys, json
from PIL import Image, ImageFilter
e, s, b, fl = json.loads(sys.argv[1])
im = Image.open(e).convert('RGBA')
for x, y, l, h in fl:
    z = im.crop((x, y, x + l, y + h))
    im.paste(z.filter(ImageFilter.GaussianBlur(max(14, h * 0.45))), (x, y))
x, y, l, h = b
im = im.crop((x, y, min(im.width, x + l), min(im.height, y + h)))
im.save(s); print(im.width, im.height)`;
  const r = execFileSync('python3', ['-c', py, JSON.stringify([path.resolve(entree), path.resolve(sortie), n(boite, 4), flous.map((f) => n(f.split(','), 4))])], { encoding: 'utf8' });
  const [largeur, hauteur] = r.trim().split(' ').map(Number);
  return { fichier: sortie, largeur, hauteur };
}

async function principal() {
  const [cmd, ...reste] = process.argv.slice(2);
  const { pos, o } = lireArgs(reste);
  const besoin = (k) => { if (pos.length < k) throw new Erreur('USAGE', 'arguments manquants (voir la tête de capture.mjs)'); };
  let r;
  if (cmd === 'etat' || cmd === 'demander') { const { autorise } = await helper(cmd); console.log(autorise ? 'AUTORISE' : 'PERMISSION_MANQUANTE'); return; }
  if (cmd === 'fenetres') { const l = await lister(); console.log(JSON.stringify(pos[0] ? l.filter((f) => sans(f.appli).includes(sans(pos[0]))) : l, null, 1)); return; }
  if (cmd === 'appli') { besoin(2); r = await captureAppli(pos[0], pos[1], o); }
  else if (cmd === 'site') { besoin(2); r = await captureSite(pos[0], pos[1], o); }
  else if (cmd === 'page') { besoin(2); r = await capturePage(pos[0], pos[1], o); }
  else if (cmd === 'recadrer') { besoin(6); r = recadrer(pos[0], pos[1], pos.slice(2, 6), o.flou); }
  else throw new Erreur('USAGE', 'etat | demander | fenetres | appli | site | page | recadrer');
  console.log(`PRÊT ${path.resolve(r.fichier)} ${r.largeur}x${r.hauteur}${r.titre ? ` « ${r.titre} »` : ''}`);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => { console.log(`ERREUR ${e.code || 'INTERNE'} ${e.message}`); process.exit(2); });
}
