#!/usr/bin/env node
// zone.mjs : contrôle de la zone sûre Instagram sur les calques du monteur de Yoan (même zone et mêmes exceptions que le
// monteur de Romain : ZONE_SURE de animations/bibliotheque/commun.mjs, contrôle de animations/scripts/verifier.mjs).
// Chaque calque est ouvert dans le Chrome de HyperFrames (celui du rendu, vraies polices) et joué image par image ;
// à chaque image, l'encre de chaque mot visible (boîte réelle des glyphes, mesurée par le navigateur, transformations
// comprises, surlignage du texte natif compris) doit tenir dans style.json « zoneSure » (x 91 à 990, y 237 à 1479,
// tolérance 3 px comme Romain). Un mot dehors est une FAUTE : le calque, le texte, l'élément, les images, la boîte.
// Ne comptent pas (comme chez Romain) : les fonds, les captures d'écran, les plans filmés et les objets décoratifs (ce
// ne sont pas des textes : images, vidéos, formes), les éléments de classe « fd » ou « objet » et ceux marqués
// data-zone-libre (texte d'un décor ou d'une capture reproduite), un mot transparent (opacité < 0,7, l'alpha 178 de
// Romain) ou coupé par son cadre. Titre qui suit le dézoom d'ouverture (#suit) : exempté tant qu'il est agrandi
// (échelle > 1, l'exception de Romain) ; chez Yoan il rapetisse avec le dézoom, il est donc contrôlé à chaque image.
// Vidéo 16:9 (zoneSure nulle, clé youtube de style.json) : rien n'est contrôlé, le 16:9 a sa propre règle.
//
// Usage : node zone.mjs <dossier-montage> [id ...]   (sans id : tous les calques de calques.json qui ont une page)
// Sortie : une ligne FAUTE ZONE par texte dehors, puis « ZONE OK n calque(s) » ou « ZONE n faute(s) » ; la dernière ligne
// est un JSON (« ZONE_JSON {...} ») pour les scripts. Codes : 0 dans la zone, 3 faute(s), 2 dossier illisible, 5 navigateur.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { STYLE, F } from './calques/style.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
export const ZONE = STYLE.zoneSure ?? null;
export const TOLERANCE = 3;            // px, comme verifier.py de Romain
export const OPACITE_MIN = 0.7;        // alpha 178 / 255 de verifier.py
export const EXCLURE = '.fd, .objet, [data-zone-libre]';

// Exécutée dans la page : pour chaque image, les mots dont l'encre sort de la zone.
const DANS_LA_PAGE = async function (A) {
  await document.fonts.ready;
  for (let i = 0; i < 100 && !(window.__timelines && window.__timelines.root); i++) await new Promise((r) => setTimeout(r, 50));
  const tl = window.__timelines && window.__timelines.root;
  const root = document.getElementById('root');
  const n = A.images ?? Math.max(1, Math.round((+(root && root.dataset.duration) || (tl ? tl.duration() : 0)) * A.fps));
  if (tl && tl.invalidate) tl.invalidate();
  const Z = A.zone, tol = A.tol;
  const mots = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode, p = t.parentElement;
    if (!p || /^(SCRIPT|STYLE|TITLE)$/.test(p.tagName) || p.closest(A.exclure)) continue;
    for (const m of t.nodeValue.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
      const qui = p.id ? `#${p.id}` : (p.closest('[id]') ? `#${p.closest('[id]').id}` : p.tagName.toLowerCase());
      mots.push({ r, p, texte: m[0], qui, suit: p.closest('#suit') });
    }
  }
  const ctx = document.createElement('canvas').getContext('2d');
  const cacheM = new Map();
  const mesure = (texte, cs) => {
    const tt = cs.textTransform === 'uppercase' ? texte.toUpperCase() : cs.textTransform === 'lowercase' ? texte.toLowerCase() : texte;
    const police = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const cle = `${police}|${cs.letterSpacing}|${tt}`;
    if (!cacheM.has(cle)) {
      ctx.font = police; ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      const m = ctx.measureText(tt);
      cacheM.set(cle, { aA: m.actualBoundingBoxAscent, aD: m.actualBoundingBoxDescent, aL: m.actualBoundingBoxLeft,
        aR: m.actualBoundingBoxRight, fA: m.fontBoundingBoxAscent, fD: m.fontBoundingBoxDescent });
    }
    return cacheM.get(cle);
  };
  const echelle = (e) => { const m = getComputedStyle(e).transform; if (!m || m === 'none') return 1;
    const v = m.match(/matrix\(([^)]+)\)/); if (!v) return 1; const [a, b] = v[1].split(',').map(Number); return Math.hypot(a, b); };
  const hors = [];
  let union = null;   // boîte de toute l'encre contrôlée du calque (pour borner le hook et le mot derrière la tête)
  for (let k = A.des ?? 0; k < n; k++) {
    if (tl) tl.seek(k / A.fps, false);
    const vis = new Map();
    const visible = (e) => {   // opacité cumulée, display, visibility (mémorisés pour l'image)
      if (vis.has(e)) return vis.get(e);
      const cs = getComputedStyle(e);
      let o = cs.display === 'none' || cs.visibility === 'hidden' ? 0 : +cs.opacity;
      if (o > 0 && e.parentElement && e.parentElement !== document.documentElement) o *= visible(e.parentElement);
      vis.set(e, o); return o;
    };
    const coupes = new Map();
    const cadre = (e) => {     // rectangle qui coupe e (ancêtres overflow non visible), null = rien ne coupe
      if (coupes.has(e)) return coupes.get(e);
      let c = null;
      const par = e.parentElement;
      if (par && par !== document.documentElement) c = cadre(par);
      const cs = getComputedStyle(e);
      if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const b = e.getBoundingClientRect();
        c = c ? [Math.max(c[0], b.left), Math.max(c[1], b.top), Math.min(c[2], b.right), Math.min(c[3], b.bottom)] : [b.left, b.top, b.right, b.bottom];
      }
      coupes.set(e, c); return c;
    };
    const suitAgrandi = new Map();
    for (const m of mots) {
      const rr = m.r.getBoundingClientRect();
      if (!rr.width || !rr.height) continue;
      if (visible(m.p) < A.opaciteMin) continue;
      if (m.suit) {   // exception de Romain : le titre qui suit le dézoom d'ouverture n'est pas contrôlé tant qu'il est agrandi
        if (!suitAgrandi.has(m.suit)) suitAgrandi.set(m.suit, echelle(m.suit) > 1.001);
        if (suitAgrandi.get(m.suit)) continue;
      }
      const cs = getComputedStyle(m.p);
      const me = mesure(m.texte, cs);
      const ech = rr.height / ((me.fA + me.fD) || rr.height);
      let b = [rr.left - me.aL * ech, rr.top + (me.fA - me.aA) * ech, rr.left + me.aR * ech, rr.top + (me.fA + me.aD) * ech];
      // texte natif (surlignage) : le fond opaque du texte compte comme son encre
      const fond = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
      if (fond && (fond[1].split(',')[3] === undefined || +fond[1].split(',')[3] >= 0.5)) {
        for (const q of m.p.getClientRects()) if (q.top <= rr.bottom && q.bottom >= rr.top) b = [Math.min(b[0], q.left), Math.min(b[1], q.top), Math.max(b[2], q.right), Math.max(b[3], q.bottom)];
      }
      const c = cadre(m.p);
      if (c) b = [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.min(b[2], c[2]), Math.min(b[3], c[3])];
      if (b[2] - b[0] < 1 || b[3] - b[1] < 1) continue;   // coupé par son cadre : invisible
      union = union ? [Math.min(union[0], b[0]), Math.min(union[1], b[1]), Math.max(union[2], b[2]), Math.max(union[3], b[3])] : b.slice();
      if (b[0] < Z.x0 - tol || b[2] > Z.x1 + tol || b[1] < Z.y0 - tol || b[3] > Z.y1 + tol) {
        hors.push({ image: k, texte: m.texte, element: m.qui, boite: b.map((v) => Math.round(v)) });
      }
    }
  }
  return { images: n, mots: mots.length, hors, boite: union && union.map((v) => Math.round(v * 10) / 10) };
};

// Chrome de HyperFrames, ouvert une fois pour toutes les pages (protocole DevTools, comme navigateur.mjs de Romain).
async function navigateur() {
  const { cheminChrome } = await import(pathToFileURL(path.resolve(ICI, '..', '..', '..', 'animations', 'scripts', 'lib', 'navigateur.mjs')).href);
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'zone-'));
  const chrome = spawn(cheminChrome(), ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--use-mock-keychain',
    '--password-store=basic', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    `--window-size=${F.largeur},${F.hauteur}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  let ferme = false;
  const fin = () => {
    if (ferme) return; ferme = true;
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(profil, { recursive: true, force: true }); } catch {}
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { fin(); process.exit(sig === 'SIGINT' ? 130 : 143); });
  process.on('exit', fin);
  const wsNav = await new Promise((ok, ko) => {
    let buf = '';
    const t = setTimeout(() => ko(new Error('NAVIGATEUR_MUET : Chrome n\'a pas ouvert son port de contrôle')), 20000);
    chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); ok(m[1]); } });
    chrome.on('exit', (c) => ko(new Error(`NAVIGATEUR_ARRÊTÉ (code ${c})`)));
  });
  const port = new URL(wsNav).port;
  const cible = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((c) => c.type === 'page');
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error('NAVIGATEUR : connexion refusée')); });
  let id = 0; const attente = new Map(); let charge = false;
  ws.onmessage = (m) => {
    const j = JSON.parse(m.data);
    if (j.id && attente.has(j.id)) { const [ok, ko] = attente.get(j.id); attente.delete(j.id); j.error ? ko(new Error(j.error.message)) : ok(j.result); }
    else if (j.method === 'Page.loadEventFired') charge = true;
  };
  const envoi = (method, params = {}) => new Promise((ok, ko) => { const k = ++id; attente.set(k, [ok, ko]); ws.send(JSON.stringify({ id: k, method, params })); });
  await envoi('Page.enable'); await envoi('Runtime.enable');
  await envoi('Emulation.setDeviceMetricsOverride', { width: F.largeur, height: F.hauteur, deviceScaleFactor: 1, mobile: false });
  return {
    async mesurer(fichier, arg) {
      charge = false;
      await envoi('Page.navigate', { url: pathToFileURL(path.resolve(fichier)).href });
      const t0 = Date.now();
      while (!charge) { if (Date.now() - t0 > 30000) throw new Error(`NAVIGATEUR : ${fichier} ne finit pas de charger`); await new Promise((r) => setTimeout(r, 30)); }
      const r = await envoi('Runtime.evaluate', { expression: `(${DANS_LA_PAGE})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`erreur dans la page ${fichier} : ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    },
    fermer() { try { ws.close(); } catch {} fin(); },
  };
}

// Regroupe les mots dehors par texte et élément : une faute par texte, avec ses images (de la vidéo coupée) et la boîte
// la plus large.
export function fautes(calque, debut, hors) {
  const g = new Map();
  for (const h of hors) {
    const cle = `${h.element}|${h.texte}`;
    const f = g.get(cle) ?? { calque, texte: h.texte, element: h.element, images: [], boite: h.boite.slice() };
    f.images.push(debut + h.image);
    f.boite = [Math.min(f.boite[0], h.boite[0]), Math.min(f.boite[1], h.boite[1]), Math.max(f.boite[2], h.boite[2]), Math.max(f.boite[3], h.boite[3])];
    g.set(cle, f);
  }
  return [...g.values()];
}
const plages = (ims) => { const out = []; for (const i of ims) { const l = out[out.length - 1]; if (l && i === l[1] + 1) l[1] = i; else out.push([i, i]); }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', '); };
export const phrase = (f, Z = ZONE) => {
  const [x0, y0, x1, y1] = f.boite, cote = [];
  if (x0 < Z.x0 - TOLERANCE) cote.push(`${Z.x0 - x0} px trop à gauche`);
  if (x1 > Z.x1 + TOLERANCE) cote.push(`${x1 - Z.x1} px trop à droite`);
  if (y0 < Z.y0 - TOLERANCE) cote.push(`${Z.y0 - y0} px trop haut`);
  if (y1 > Z.y1 + TOLERANCE) cote.push(`${y1 - Z.y1} px trop bas`);
  return `${f.calque} « ${f.texte} » (${f.element}) : images ${plages(f.images)}, encre x ${x0}-${x1} y ${y0}-${y1} (${cote.join(', ')} ; zone sûre x ${Z.x0}-${Z.x1}, y ${Z.y0}-${Z.y1})`;
};

// Contrôle les calques d'un dossier de montage. Rend { controle, calques, fautes, notes }.
export async function controler(dossier, ids = null) {
  const notes = [];
  if (!ZONE) return { controle: false, calques: 0, fautes: [], boites: {}, notes: ['zone sûre non contrôlée : vidéo 16:9 (le format a sa propre règle)'] };
  const cj = path.join(dossier, 'calques.json');
  if (!fs.existsSync(cj) && !ids) throw new Error(`DOSSIER_ILLISIBLE : ${cj} absent`);
  const tous = fs.existsSync(cj) ? JSON.parse(fs.readFileSync(cj, 'utf8')).calques || [] : [];
  // ids nommés : la fiche du calque lui-même (calques/<id>/calque.json, écrite avec la page) passe avant calques.json,
  // qui n'est mis à jour qu'à la fin de l'écriture des calques
  const fiche = (id) => { const f = path.join(dossier, 'calques', id, 'calque.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
  const liste = (ids ? ids.map((id) => fiche(id) ?? tous.find((c) => c.id === id)).filter(Boolean) : tous)
    .filter((c) => fs.existsSync(path.join(dossier, c.dossier, 'index.html')));
  const ouverture = fs.existsSync(path.join(dossier, 'ouverture.json')) ? JSON.parse(fs.readFileSync(path.join(dossier, 'ouverture.json'), 'utf8')) : null;
  const out = [], boites = {};
  if (!liste.length) return { controle: true, calques: 0, fautes: [], notes, boites };
  const nav = await navigateur();
  try {
    for (const c of liste) {
      const r = await nav.mesurer(path.join(dossier, c.dossier, 'index.html'),
        { zone: ZONE, tol: TOLERANCE, fps: F.ips, images: c.images, exclure: EXCLURE, opaciteMin: OPACITE_MIN });
      out.push(...fautes(c.id, c.debut ?? 0, r.hors));
      boites[c.id] = r.boite;
      if (ouverture && fs.existsSync(path.join(dossier, c.dossier, 'calque.json'))
        && JSON.parse(fs.readFileSync(path.join(dossier, c.dossier, 'calque.json'), 'utf8')).suit_ouverture) {
        notes.push(`${c.id} suit le dézoom d'ouverture : contrôlé à chaque image où il n'est pas agrandi`);
      }
    }
  } finally { nav.fermer(); }
  return { controle: true, calques: liste.length, fautes: out, notes, boites };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dossier, ...ids] = process.argv.slice(2);
  if (!dossier) { console.log('usage : node zone.mjs <dossier-montage> [id ...]'); process.exit(2); }
  let r;
  try { r = await controler(dossier, ids.length ? ids : null); }
  catch (e) { console.log(e.message); process.exit(/^DOSSIER/.test(e.message) ? 2 : 5); }
  for (const n of r.notes) console.log(`NOTE ${n}`);
  for (const f of r.fautes) console.log(`FAUTE ZONE ${phrase(f)}`);
  console.log(r.fautes.length ? `ZONE ${r.fautes.length} faute(s) : texte hors de la zone sûre d'Instagram` : `ZONE OK ${r.calques} calque(s) dans la zone sûre`);
  console.log(`ZONE_JSON ${JSON.stringify({ controle: r.controle, calques: r.calques, zone: ZONE, fautes: r.fautes, boites: r.boites, phrases: r.fautes.map((f) => phrase(f)) })}`);
  process.exit(r.fautes.length ? 3 : 0);
}
