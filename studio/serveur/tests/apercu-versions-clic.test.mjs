// L'aperçu d'un reel à versions cliqué dans WebKit (moteur de la fenêtre du studio) et Chrome, chez Yoan.
// 22/12/2026 : un aperçu par version. Chaque version (accroche + corps + fin) a sa propre vidéo d'aperçu, jouée d'un bout à
// l'autre ; avant, un seul aperçu (le maître, toutes les parties à la suite) sautait d'une partie à l'autre en pleine lecture,
// et un reel sans corps commun (« Les phrases qu'on entend… » : chaque accroche est une vidéo entière) montrait ses trois
// versions à la suite, sans sélecteur.
// Le maître et chaque version sont des vidéos dont chaque partie a sa couleur (a1 rouge, corps vert, a2 bleu, a3 jaune,
// a4 blanc, a5 gris, fin essai magenta, fin normale cyan), avec une piste son muette ; le navigateur est muet aussi.
// Éprouvé :
//   - l'écran filmé pendant la lecture d'une version ne montre que ses parties (bleu, vert, magenta pour l'accroche 2 ;
//     bleu puis magenta sans corps commun) ; le lecteur joue la vidéo de la version, jamais celle du maître, et compte ses
//     images (84 ou 48), pas celles du maître ;
//   - les sélecteurs ne proposent que les versions qui existent (reel normal avec l'accroche 1 seulement) ;
//   - une note posée dans une version part avec l'image du maître ; « Revoir cette image » ramène sa version ;
//   - les parties vues : la version jouée jusqu'au bout note son accroche, le corps et sa fin, en images du maître ;
//     rien de vu en entier, « Fabrique les essais » est allumé (22/12/2026, aucune condition « tout vu ») ;
//   - glisser sur la barre : elle reste sous le doigt, rien ne la ramène ;
//   - aperçu d'une version pas encore prêt : écran couvert, le maître n'est jamais chargé ;
//   - à 1512 x 950 : carte des corrections, champ du chat, barre de lecture et repères visibles avec le lecteur entier.
// Playwright (WebKit et Chrome) est pris dans PLAYWRIGHT_DIR (par défaut /tmp/pw-webkit) ; absent : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { monde } from "./aide.mjs";
import { SLUG, MAITRE, outilsAccroches, contenuAVersions, maitre } from "./versions-faux.mjs";
import { outil } from "../../rangement/lib/commun.mjs";

const { demarrer } = await import("../studio.mjs");

let pw = null;
try { pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || "/tmp/pw-webkit", "/"))("playwright"); } catch { pw = null; }
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS = !pw ? "Playwright absent" : false;
const MUET = "(() => { const j = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; this.volume = 0; return j.call(this); }; })()";

// Le reel à cinq accroches (corps commun) et le reel sans corps (trois accroches, corps vide), images à 30 i/s.
const SLUG2 = "les-phrases-qu-on-entend";
const COULEURS = { a1: "red", corps: "lime", a2: "blue", a3: "yellow", a4: "white", a5: "gray", "fin-essai": "magenta", "fin-normale": "cyan" };
const PARTIES = { a1: [0, 24], corps: [24, 60], a2: [60, 84], a3: [84, 108], a4: [108, 132], a5: [132, 156], "fin-essai": [156, 180], "fin-normale": [180, 204] };
const PARTIES2 = { a1: [0, 24], corps: [24, 24], a2: [24, 48], a3: [48, 72], "fin-essai": [72, 96], "fin-normale": [96, 120] };
const partiesDe = (id) => [`a${id.slice(1)}`, "corps", id[0] === "v" ? "fin-essai" : "fin-normale"];

// Une vidéo de parties de couleur, son muet (anullsrc) : [[couleur, images], ...].
function video(f, morceaux) {
  const pleins = morceaux.filter(([, n]) => n > 0);
  const total = pleins.reduce((t, [, n]) => t + n, 0);
  const entrees = pleins.flatMap(([c, n]) => ["-f", "lavfi", "-i", `color=c=${c}:s=180x320:r=30:d=${n / 30}`]);
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", ...entrees, "-f", "lavfi", "-i", `anullsrc=r=44100:cl=stereo:d=${total / 30}`,
    "-filter_complex", `${pleins.map((_, i) => `[${i}]`).join("")}concat=n=${pleins.length}:v=1:a=0[v]`, "-map", "[v]", "-map", `${pleins.length}:a`,
    "-c:v", "libx264", "-g", "10", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-frames:v", String(total), f]);
  assert.equal(r.status, 0, String(r.stderr));
}

const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

// Un contenu à versions : maître (sa vidéo colorée, jamais à montrer) et l'aperçu de chaque version, comme versions.py les
// écrit (adresses relatives au maître, source = empreinte de la version et du apercu.json du maître). `pas` : versions
// laissées sans aperçu.
function contenu(m, slug, parties, { pas = [] } = {}) {
  contenuAVersions(m, { slug });
  const { dossier, vj } = maitre(m, "versions-etat-compose.json", { slug });
  for (const k of Object.keys(vj.parties)) if (!parties[k]) delete vj.parties[k];
  for (const k of Object.keys(vj.versions)) if (!partiesDe(k).every((p) => parties[p])) delete vj.versions[k];
  for (const [p, x] of Object.entries(parties)) vj.parties[p].images = x;
  const longueur = (p) => parties[p][1] - parties[p][0];
  for (const [k, v] of Object.entries(vj.versions)) v.images = partiesDe(k).reduce((t, p) => t + longueur(p), 0);
  m.json(`Contenu/${slug}/face/${MAITRE}/versions/versions.json`, vj);
  const total = Math.max(...Object.values(parties).map((x) => x[1]));
  const fm = path.join(dossier, "apercu", "apercu.json");
  fs.writeFileSync(fm, JSON.stringify({ version: 1, fps: 30, images: total, couches: ["coupes"],
    camera: { fichier: "apercu/camera.mp4", largeur: 180, hauteur: 320 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] }, null, 1));
  video(path.join(dossier, "apercu", "camera.mp4"), Object.entries(parties).sort((a, b) => a[1][0] - b[1][0]).map(([p, x]) => [COULEURS[p], x[1] - x[0]]));
  const empM = sha(fm);
  for (const [k, v] of Object.entries(vj.versions)) {
    if (pas.includes(k)) continue;
    const A = path.join(dossier, "versions", k, "apercu");
    fs.mkdirSync(A, { recursive: true });
    video(path.join(A, "camera-essai.mp4"), partiesDe(k).map((p) => [COULEURS[p], longueur(p)]));
    let o = 0;
    const lp = [];
    for (const p of partiesDe(k)) { if (longueur(p)) lp.push({ partie: p, debut: o, fin: o + longueur(p), maitre: parties[p][0] }); o += longueur(p); }
    fs.writeFileSync(path.join(A, "apercu.json"), JSON.stringify({ version: 1, fps: 30, images: v.images, couches: ["coupes"],
      camera: { fichier: `versions/${k}/apercu/camera-essai.mp4`, largeur: 180, hauteur: 320 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [],
      version_id: k, maitre: MAITRE, parties: lp, source: { algo: "apercu-version/1", empreinte: v.empreinte, maitre: empM } }, null, 1));
  }
  return { dossier, vj };
}

let m, s, c1, c2;
before(async () => {
  if (SANS) return;
  m = monde();
  outilsAccroches(m);
  c1 = contenu(m, SLUG, PARTIES);
  c2 = contenu(m, SLUG2, PARTIES2);
  // Le rattrapage ne doit rien écrire ici : la fausse brique (elle note ses appels).
  process.env.STUDIO_VERSIONS_PY = path.join(path.dirname(fileURLToPath(import.meta.url)), "faux-versions.py");
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "yoan" }, silencieux: true });
});

after(async () => {
  delete process.env.STUDIO_VERSIONS_PY;
  await s?.arreter("fin");
  m?.nettoyer();
});

async function page(moteur, { video: dir = null, hauteur = 950, slug = SLUG } = {}) {
  // Aucun son sur les haut-parleurs : pistes muettes, Chrome sans son, et toute lecture muette (WebKit n'a pas d'option).
  const b = moteur === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: CHROME, args: ["--mute-audio"] });
  try { return await ouvrir(b, { dir, hauteur, slug }); } catch (e) { await b.close(); throw e; }
}
async function ouvrir(b, { dir, hauteur, slug }) {
  const ctx = await b.newContext({ viewport: { width: 1512, height: hauteur }, colorScheme: "dark", ...(dir ? { recordVideo: { dir, size: { width: 1512, height: hauteur } } } : {}) });
  await ctx.addInitScript(MUET);
  const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) erreurs.push(e.message); });
  await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/${slug}/montage`);
  await p.waitForFunction(() => globalThis.__apercuStudio?.pret && document.querySelector(".vs-choix"), null, { timeout: 30000 });
  return { b, ctx, p, erreurs };
}
const choisir = async (p, nom) => { await p.locator(".vs-choix", { hasText: nom }).click(); };
const etat = (p) => p.evaluate(() => { const a = globalThis.__apercuStudio; return { n: a.n, v: Number(a.curseur.value), max: Number(a.curseur.max), temps: a.temps.textContent,
  lecture: a.enLecture, url: a.url, cam: a.cam.currentSrc || a.cam.src || "", images: a.d?.images ?? null, version: a.versionId }; });
const attendreVersion = (p, id) => p.waitForFunction((x) => { const a = globalThis.__apercuStudio; return a.pret && a.versionId === x && String(a.url).includes(`/versions/${x}/`); }, id, { timeout: 15000 });

// Les couleurs vues à un point de l'écran du lecteur, dans la vidéo filmée par Playwright (une par image filmée).
const REF = { rouge: [255, 0, 0], vert: [0, 255, 0], bleu: [0, 0, 255], jaune: [255, 255, 0], blanc: [255, 255, 255], gris: [128, 128, 128], magenta: [255, 0, 255], cyan: [0, 255, 255], noir: [10, 8, 6] };
const nom = (c) => { let k = null, d = 1e9; for (const [n, v] of Object.entries(REF)) { const e = v.reduce((t, w, i) => t + (w - c[i]) ** 2, 0); if (e < d) { d = e; k = n; } } return d < 12000 ? k : "autre"; };
function couleursFilmees(fichier, x, y, largeur, hauteur) {
  const brut = spawnSync(outil("ffmpeg"), ["-v", "error", "-i", fichier, "-vf", `scale=${largeur}:${hauteur},crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 }).stdout;
  const suite = []; for (let i = 0; i + 2 < brut.length; i += 3) suite.push(nom([brut[i], brut[i + 1], brut[i + 2]]));
  return suite;
}
// Chrome (Playwright n'y filme pas sans son propre ffmpeg) : chaque image que le lecteur présente, lue dans la page.
const RELEVER = `(() => { const c = document.createElement("canvas"); c.width = 4; c.height = 8; const g = c.getContext("2d", { willReadFrequently: true });
  globalThis.__couleurs = []; const v = globalThis.__apercuStudio.cam;
  const tour = () => { if (globalThis.__apercuStudio.enLecture && v.readyState >= 2) { g.drawImage(v, 0, 0, 4, 8); const d = g.getImageData(2, 6, 1, 1).data; globalThis.__couleurs.push([d[0], d[1], d[2]]); }
    requestAnimationFrame(tour); }; tour(); })()`;
const resume = (suite) => { const vu = []; for (const c of suite) if (vu[vu.length - 1]?.[0] === c) vu[vu.length - 1][1] += 1; else vu.push([c, 1]); return vu.map(([c, k]) => `${c}x${k}`).join(" "); };

// Joue la version choisie `fois` fois jusqu'au bout, en filmant l'écran ; rend les couleurs vues depuis la première image de
// `depuis` (avant : le chargement de la page et la version de départ).
async function filmer(moteur, slug, accroche, depuis, fois) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apercu-version-"));
  const filme = moteur === "webkit";
  const { b, ctx, p, erreurs } = await page(moteur, { video: filme ? dir : null, hauteur: 1400, slug });
  try {
    if (!filme) await p.evaluate(RELEVER);
    await choisir(p, accroche);   // la lecture part d'elle-même
    await attendreVersion(p, `v${accroche.slice(-1)}`);
    await p.waitForFunction(() => globalThis.__apercuStudio.enLecture, null, { timeout: 10000 });
    await p.waitForFunction(() => !globalThis.__apercuStudio.enLecture, null, { timeout: 20000 });
    const e = await etat(p);
    const r = await p.locator(".apercu-ecran").boundingBox();
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height * 0.8);
    const journal = [];
    for (let i = 1; i < fois; i++) {
      journal.push(await etat(p));
      await p.locator(".apercu-lire").click();
      await p.waitForFunction(() => globalThis.__apercuStudio.enLecture, null, { timeout: 10000 });
      await p.waitForFunction(() => !globalThis.__apercuStudio.enLecture, null, { timeout: 20000 });
      await p.waitForTimeout(150);
    }
    await p.waitForTimeout(600);   // la fin filmée de la dernière lecture
    let suite;
    if (filme) {
      await p.close(); await ctx.close();
      const fichier = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith(".webm")));
      suite = couleursFilmees(fichier, x, y, 1512, 1400);
    } else suite = (await p.evaluate(() => globalThis.__couleurs)).map(nom);
    if (process.env.APERCU_DEBUG) console.log("FILM", resume(suite), JSON.stringify(e), JSON.stringify(journal));
    suite = suite.slice(suite.indexOf(depuis));
    return { suite, e, erreurs };
  } finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

for (const moteur of ["webkit", "chrome"]) {
  const sauter = SANS || (moteur === "chrome" && !fs.existsSync(CHROME) && "Chrome absent");

  test(`${moteur} : l'accroche 2 se joue d'un bout à l'autre, sans aucune image d'une autre partie (écran filmé)`, { skip: sauter, timeout: 150000 }, async () => {
    const { suite, e, erreurs } = await filmer(moteur, SLUG, "Accroche 2", "bleu", 4);
    // La vidéo jouée est celle de la version (84 images), jamais celle du maître (204).
    assert.match(e.cam, /\/versions\/v2\/apercu\/camera-essai\.mp4/);
    assert.equal(e.images, 84); assert.equal(e.max, 83);
    assert.match(e.temps, /^0:02\.(7|8)\d \/ 0:02\.80$/, e.temps);
    const intrus = suite.filter((c) => !["bleu", "vert", "magenta"].includes(c));
    const vu = resume(suite);
    // quatre lectures (la dernière peut manquer à la fin du film) : au moins trois complètes, chacune bleu, vert, magenta
    assert.ok((vu.match(/bleux\d+ vertx\d+ magentax\d+/g) || []).length >= 3, `trois lectures complètes au moins : ${vu}`);
    assert.deepEqual([...new Set(intrus)], [], `images d'autres parties : ${vu}`);
    assert.deepEqual(erreurs, []);
  });

  test(`${moteur} : sans corps commun, chaque version est séparée (accroche 2 : bleu puis magenta, rien d'autre)`, { skip: sauter, timeout: 150000 }, async () => {
    const { suite, e } = await filmer(moteur, SLUG2, "Accroche 2", "bleu", 3);
    assert.match(e.cam, /\/versions\/v2\/apercu\//);
    assert.equal(e.images, 48);
    const intrus = suite.filter((c) => !["bleu", "magenta"].includes(c));
    assert.ok((resume(suite).match(/bleux\d+ magentax\d+/g) || []).length >= 2, resume(suite));
    assert.deepEqual([...new Set(intrus)], [], `images d'autres parties : ${resume(suite)}`);
  });

  test(`${moteur} : sélecteurs (versions qui existent), repères, note en image du maître, « Revoir », parties vues`, { skip: sauter, timeout: 120000 }, async () => {
    const { b, p, erreurs } = await page(moteur);
    try {
      await attendreVersion(p, "v1");
      // Rien n'est vu en entier : « Fabrique les essais » est allumé quand même (22/12/2026), sans phrase qui demande de
      // tout regarder ; le compte des accroches vues reste dit.
      const fab = p.locator(".apercu-fabriquer");
      assert.match(await fab.innerText(), /Fabrique les essais/);
      assert.equal(await fab.isDisabled(), false);
      const texte = await p.innerText(".col-vue");
      assert.doesNotMatch(texte, /Regarde encore|Regarde d'abord|jusqu'au bout/);
      assert.match(texte, /\d accroches? vues? sur \d/);
      // Repères : accroche, corps, fin, à la largeur de leur durée.
      const rep = await p.$$eval(".apercu-repere", (l) => l.map((x) => [x.textContent, Math.round(x.getBoundingClientRect().width)]));
      assert.deepEqual(rep.map((x) => x[0]), ["Accroche 1", "Corps", "Fin essai"]);
      assert.ok(Math.abs(rep[1][1] / rep[0][1] - 36 / 24) < 0.15, JSON.stringify(rep));
      // Le reel normal n'existe qu'avec l'accroche 1 : proposé avec elle, pas avec l'accroche 2 (la fin repasse en essai).
      await choisir(p, "Fin reel normal");
      await attendreVersion(p, "n1");
      assert.deepEqual(await p.$$eval(".apercu-repere", (l) => l.map((x) => x.textContent)), ["Accroche 1", "Corps", "Fin reel normal"]);
      await choisir(p, "Accroche 2");
      await attendreVersion(p, "v2");
      assert.equal(await p.locator(".vs-choix", { hasText: "Fin reel normal" }).isDisabled(), true);
      assert.equal(await p.locator(".vs-choix", { hasText: "Fin essai" }).getAttribute("aria-pressed"), "true");
      // La lecture (relancée par le sélecteur) va au bout : accroche 2, corps et fin essai notés vus, en images du maître.
      await p.waitForFunction(() => !globalThis.__apercuStudio.enLecture && globalThis.__apercuStudio.n === 83, null, { timeout: 15000 });
      const fv = path.join(c1.dossier, "versions", "vues-apercu.json");
      const debut = Date.now();
      while (Date.now() - debut < 5000 && !(fs.existsSync(fv) && ["a2", "corps", "fin-essai"].every((k) => JSON.parse(fs.readFileSync(fv, "utf8")).parties?.[k]))) await new Promise((r) => setTimeout(r, 100));
      const vues = JSON.parse(fs.readFileSync(fv, "utf8")).parties;
      assert.deepEqual(Object.keys(vues).sort(), ["a2", "corps", "fin-essai"], JSON.stringify(vues));
      // Une note à l'image 30 de la version (le corps) : image 30 du maître ; à l'image 10 (accroche 2) : image 70.
      await p.evaluate(() => globalThis.__apercuStudio.aller(10));
      await p.fill(".apercu-texte", "Le titre passe sur mon visage");
      await p.locator(".apercu-outils button", { hasText: "Envoyer au monteur" }).click();
      const fn = path.join(c1.dossier, "notes-apercu.json");
      const t0 = Date.now();
      while (Date.now() - t0 < 5000 && !fs.existsSync(fn)) await new Promise((r) => setTimeout(r, 100));
      const note = JSON.parse(fs.readFileSync(fn, "utf8")).notes.at(-1);
      assert.equal(note.image, 70);
      assert.equal(note.partie, "a2");
      assert.deepEqual(note.versions, ["v2"]);
      // « Revoir cette image » depuis une autre version : l'accroche 2 revient, à son image 10.
      await choisir(p, "Accroche 3");
      await attendreVersion(p, "v3");
      await p.waitForSelector(".apercu-note-t");
      await p.locator(".apercu-note-t").last().click();
      await p.waitForFunction(() => { const a = globalThis.__apercuStudio; return a.versionId === "v2" && a.n === 10 && !a.enLecture; }, null, { timeout: 10000 });
      assert.equal(await p.locator(".vs-choix", { hasText: "Accroche 2" }).getAttribute("aria-pressed"), "true");
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : glisser sur la barre, elle reste sous le doigt ; un clic en lecture y va`, { skip: sauter, timeout: 60000 }, async () => {
    const { b, p } = await page(moteur);
    try {
      await attendreVersion(p, "v1");
      await p.locator(".apercu-curseur").scrollIntoViewIfNeeded();
      const r = await p.locator(".apercu-curseur").boundingBox();
      const y = r.y + r.height / 2;
      const x = (k) => r.x + 8 + (r.width - 16) * k;
      await p.mouse.move(x(0.1), y);
      await p.mouse.down();
      const releves = [];
      for (const k of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        await p.mouse.move(x(k), y, { steps: 4 });
        for (let i = 0; i < 4; i++) { await p.waitForTimeout(60); releves.push([k, Number(await p.$eval(".apercu-curseur", (c) => c.value))]); }
      }
      await p.mouse.up();
      for (const [k, v] of releves) assert.ok(Math.abs(v - k * 83) <= 3, `sous le doigt à ${Math.round(k * 100)} % : barre à ${v} (${JSON.stringify(releves)})`);
      await p.waitForTimeout(300);
      const e = await etat(p);
      assert.ok(Math.abs(e.n - 0.8 * 83) <= 3 && e.v === e.n, JSON.stringify(e));
      // En lecture, un clic aux trois quarts : la position suit le clic.
      await p.locator(".apercu-lire").click();
      await p.waitForFunction(() => globalThis.__apercuStudio.enLecture, null, { timeout: 10000 });
      await p.mouse.click(x(0.25), y);
      await p.waitForTimeout(500);
      const c = await etat(p);
      assert.equal(c.lecture, false);
      assert.ok(Math.abs(c.v - 0.25 * 83) <= 4, JSON.stringify(c));
    } finally { await b.close(); }
  });

  test(`${moteur} : à 1512 x 950, carte des corrections, champ du chat, barre de lecture, repères et lecteur entier visibles`, { skip: sauter, timeout: 60000 }, async () => {
    const { b, p } = await page(moteur);
    try {
      await attendreVersion(p, "v1");
      await p.evaluate(() => { const z = document.querySelector(".col-vue"); z.scrollTop += document.querySelector(".vs-barre").getBoundingClientRect().top - z.getBoundingClientRect().top; });
      await p.waitForTimeout(300);
      const g = await p.evaluate(() => {
        const r = (q) => document.querySelector(q).getBoundingClientRect();
        return { panneau: r(".apercu-panneau").top, titre: r(".apercu-titre").top, champ: r(".chat-champ").width,
          curseur: r(".apercu-curseur"), reperes: r(".apercu-reperes"), barreBas: r(".apercu-barre").bottom, vueBas: r(".col-vue").bottom, ecranHaut: r(".apercu-ecran").top, vueHaut: r(".col-vue").top };
      });
      assert.ok(g.titre - g.panneau >= 12, `titre à ${g.titre - g.panneau} px du haut de sa card`);
      assert.ok(g.champ >= 250, `champ du chat : ${g.champ} px`);
      assert.ok(g.curseur.width >= 300, `barre de lecture : ${g.curseur.width} px`);
      assert.ok(g.reperes.top >= g.curseur.bottom - 2 && Math.abs(g.reperes.left - g.curseur.left) <= 1 && Math.abs(g.reperes.width - g.curseur.width) <= 1,
        `repères sous la barre : ${JSON.stringify([g.curseur, g.reperes])}`);
      assert.ok(g.barreBas <= g.vueBas && g.ecranHaut >= g.vueHaut, `lecteur ${g.ecranHaut}..${g.barreBas} dans la vue ${g.vueHaut}..${g.vueBas}`);
    } finally { await b.close(); }
  });
}

test("webkit : aperçu d'une version pas encore prêt : écran couvert, le maître n'est jamais chargé", { skip: SANS, timeout: 60000 }, async () => {
  // L'aperçu de la v3 retiré : la sélection de l'accroche 3 attend (rattrapage lancé, la fausse brique n'écrit rien).
  const A = path.join(c1.dossier, "versions", "v3", "apercu");
  const garde = path.join(m.racine, "v3-apercu");
  fs.renameSync(A, garde);
  const b = await pw.webkit.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1512, height: 950 }, colorScheme: "dark" });
    await ctx.addInitScript(MUET);
    const p = await ctx.newPage();
    const medias = [];
    p.on("request", (r) => { if (/\/api\/media\//.test(r.url())) medias.push(new URL(r.url()).pathname); });
    await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/${SLUG}/montage`);
    await p.waitForFunction(() => globalThis.__apercuStudio?.pret && document.querySelector(".vs-choix"), null, { timeout: 30000 });
    await choisir(p, "Accroche 3");
    await p.waitForFunction(() => { const a = globalThis.__apercuStudio; return !a.pret && !a.chargement.hidden; }, null, { timeout: 10000 });
    const e = await p.evaluate(() => { const a = globalThis.__apercuStudio; return { texte: a.chargement.textContent, src: a.cam.getAttribute("src"), lire: a.bLire.disabled }; });
    assert.match(e.texte, /prépare l'aperçu de cette version|n'a pas pu se préparer/);
    assert.equal(e.src, null);
    assert.equal(e.lire, true);
    assert.ok(!medias.some((u) => /\/apercu\/camera\.mp4$/.test(u)), `vidéo du maître demandée : ${medias.join(", ")}`);
    await b.close();
  } finally { fs.renameSync(garde, A); await b.close().catch(() => {}); }
});
