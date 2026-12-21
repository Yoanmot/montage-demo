// L'aperçu d'un reel à versions cliqué dans WebKit (moteur de la fenêtre du studio) et Chrome, chez Yoan (21/12/2026).
// Le maître est une vidéo muette dont chaque partie a sa couleur (a1 rouge, corps vert, a2 bleu, a3 jaune, a4 blanc, a5 gris,
// fin essai magenta, fin normale cyan), rangée comme un vrai maître : accroche 1, corps, puis les autres accroches et les
// deux fins. Éprouvé :
//   - le temps affiché et la barre de lecture suivent la version jouée pendant tout son corps (accroche 2 : la barre restait
//     à 0 et le temps à 0:00.00 pendant le corps, plages pas rangées dans l'ordre du maître) ;
//   - un clic sur la barre pendant la lecture va à l'endroit cliqué (il ne faisait que mettre en pause) ;
//   - l'écran filmé pendant la lecture de la version 2 ne montre que du bleu, du vert puis du magenta : aucune image d'une
//     autre partie aux coutures (WebKit montrait la suite du maître, accroche 3 ou 2, le temps que le saut se pose) ;
//   - à 1512 x 950 : titre « Une correction ? » dans sa card, champ du chat d'au moins 250 px, barre de lecture d'au moins
//     300 px, sélecteurs, image et barre visibles ensemble.
// Playwright (WebKit et Chrome) est pris dans PLAYWRIGHT_DIR (par défaut /tmp/pw-webkit) ; absent : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { monde } from "./aide.mjs";
import { SLUG, MAITRE, outilsAccroches, contenuAVersions, maitre } from "./versions-faux.mjs";
import { outil } from "../../rangement/lib/commun.mjs";

const { demarrer } = await import("../studio.mjs");

let pw = null;
try { pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || "/tmp/pw-webkit", "/"))("playwright"); } catch { pw = null; }
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS = !pw ? "Playwright absent" : false;

// Parties du maître de ce test (images à 30 i/s) et leur couleur.
const PARTIES = [["a1", 0, 24, "red"], ["corps", 24, 60, "lime"], ["a2", 60, 84, "blue"], ["a3", 84, 108, "yellow"],
  ["a4", 108, 132, "white"], ["a5", 132, 156, "gray"], ["fin-essai", 156, 180, "magenta"], ["fin-normale", 180, 204, "cyan"]];
const IMAGES = 204;
const MUET = "(() => { const j = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.volume = 0; return j.call(this); }; })()";

let m, s;
before(async () => {
  if (SANS) return;
  m = monde();
  outilsAccroches(m);
  contenuAVersions(m);
  const { dossier, vj } = maitre(m);
  for (const [p, a, b] of PARTIES) vj.parties[p].images = [a, b];
  for (const v of Object.values(vj.versions)) v.images = 84;
  m.json(`Contenu/${SLUG}/face/${MAITRE}/versions/versions.json`, vj);
  m.json(`Contenu/${SLUG}/face/${MAITRE}/apercu/apercu.json`, { version: 1, fps: 30, images: IMAGES, couches: ["coupes"],
    camera: { fichier: "apercu/camera.mp4", largeur: 360, hauteur: 640 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
  const entrees = PARTIES.flatMap(([, a, b, c]) => ["-f", "lavfi", "-i", `color=c=${c}:s=360x640:r=30:d=${(b - a) / 30}`]);
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", ...entrees, "-f", "lavfi", "-i", `anullsrc=r=44100:cl=stereo:d=${IMAGES / 30}`,
    "-filter_complex", `${PARTIES.map((_, i) => `[${i}]`).join("")}concat=n=${PARTIES.length}:v=1:a=0[v]`, "-map", "[v]", "-map", `${PARTIES.length}:a`,
    "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dossier, "apercu", "camera.mp4")]);
  assert.equal(r.status, 0, String(r.stderr));
  s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "yoan" }, silencieux: true });
});

after(async () => {
  await s?.arreter("fin");
  m?.nettoyer();
});

async function page(moteur, { video = null, hauteur = 950 } = {}) {
  // Aucun son sur les haut-parleurs : piste muette, Chrome sans son, et toute lecture à volume 0 (WebKit n'a pas d'option).
  const b = moteur === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: CHROME, args: ["--mute-audio"] });
  const ctx = await b.newContext({ viewport: { width: 1512, height: hauteur }, colorScheme: "dark", ...(video ? { recordVideo: { dir: video, size: { width: 1512, height: hauteur } } } : {}) });
  await ctx.addInitScript(MUET);
  const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) erreurs.push(e.message); });
  await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/${SLUG}/montage`);
  await p.waitForFunction(() => globalThis.__apercuStudio?.pret && document.querySelector(".vs-choix"), null, { timeout: 30000 });
  return { b, ctx, p, erreurs };
}
const choisir = async (p, nom) => { await p.locator(".vs-choix", { hasText: nom }).click(); };
const etat = (p) => p.evaluate(() => { const a = globalThis.__apercuStudio; return { n: a.n, v: Number(a.curseur.value), temps: a.temps.textContent, lecture: a.enLecture }; });

for (const moteur of ["webkit", "chrome"]) {
  const sauter = SANS || (moteur === "chrome" && !fs.existsSync(CHROME) && "Chrome absent");

  test(`${moteur} : pendant le corps de l'accroche 2, le temps et la barre avancent ; un clic sur la barre en lecture y va`, { skip: sauter, timeout: 90000 }, async () => {
    const { b, p, erreurs } = await page(moteur);
    try {
      await choisir(p, "Accroche 2");
      // Accroche 2 = 24 images (0 à 23 dans la version), puis le corps (24 à 59 dans la version, 24 à 59 dans le maître).
      await p.waitForFunction(() => { const a = globalThis.__apercuStudio; return a.enLecture && a.n >= 30 && a.n < 55; }, null, { timeout: 15000 });
      const e = await etat(p);
      assert.ok(e.v >= 24 + (e.n - 24) - 2 && e.v <= 24 + (e.n - 24) + 2, `barre à ${e.v} pour l'image ${e.n} du corps : ${JSON.stringify(e)}`);
      assert.doesNotMatch(e.temps, /^0:00\.00/, `temps affiché : ${e.temps}`);
      // En lecture (relancée par un sélecteur), un clic aux trois quarts de la barre : la position suit le clic.
      await choisir(p, "Accroche 3");
      await p.waitForFunction(() => { const a = globalThis.__apercuStudio; return a.enLecture && a.n >= 86 && a.n < 106; }, null, { timeout: 10000 });
      await p.locator(".apercu-curseur").scrollIntoViewIfNeeded();
      const r = await p.locator(".apercu-curseur").boundingBox();
      await p.mouse.click(r.x + r.width * 0.75, r.y + r.height / 2);
      await p.waitForTimeout(500);
      const c = await etat(p);
      const max = 84 - 1;
      assert.equal(c.lecture, false);
      assert.ok(Math.abs(c.v - 0.75 * max) <= 0.12 * max, `clic à 75 % : barre à ${c.v} sur ${max} (${JSON.stringify(c)})`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : l'écran filmé de la version 2 ne montre aucune image d'une autre partie aux coutures`, { skip: sauter || (moteur === "chrome" && "écran filmé par WebKit seulement (Chrome ne montre pas le défaut)"), timeout: 120000 }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apercu-coutures-"));
    const { b, ctx, p } = await page(moteur, { video: dir, hauteur: 1400 });
    let fichier = null;
    try {
      await choisir(p, "Accroche 2");   // la lecture part d'elle-même
      await p.waitForFunction(() => globalThis.__apercuStudio.enLecture, null, { timeout: 10000 });
      await p.waitForFunction(() => !globalThis.__apercuStudio.enLecture, null, { timeout: 20000 });
      const r = await p.locator(".apercu-ecran").boundingBox();
      const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height * 0.8);
      for (let i = 0; i < 6; i++) {
        await p.locator(".apercu-lire").click();
        await p.waitForFunction(() => globalThis.__apercuStudio.enLecture, null, { timeout: 10000 });
        await p.waitForFunction(() => !globalThis.__apercuStudio.enLecture, null, { timeout: 20000 });
        await p.waitForTimeout(150);
      }
      await p.close(); await ctx.close();
      fichier = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith(".webm")));
      const brut = spawnSync(outil("ffmpeg"), ["-v", "error", "-i", fichier, "-vf", `scale=1512:1400,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 }).stdout;
      const ref = { rouge: [255, 0, 0], vert: [0, 255, 0], bleu: [0, 0, 255], jaune: [255, 255, 0], blanc: [255, 255, 255], gris: [128, 128, 128], magenta: [255, 0, 255], cyan: [0, 255, 255] };
      const nom = (c) => { let k = null, d = 1e9; for (const [n, v] of Object.entries(ref)) { const e = v.reduce((t, w, i) => t + (w - c[i]) ** 2, 0); if (e < d) { d = e; k = n; } } return d < 12000 ? k : "autre"; };
      let suite = []; for (let i = 0; i + 2 < brut.length; i += 3) suite.push(nom([brut[i], brut[i + 1], brut[i + 2]]));
      suite = suite.slice(suite.indexOf("bleu"));   // avant : le chargement de la page et l'accroche 1
      const vu = []; for (const c of suite) if (vu[vu.length - 1]?.[0] === c) vu[vu.length - 1][1] += 1; else vu.push([c, 1]);
      const intrus = suite.filter((c) => !["bleu", "vert", "magenta"].includes(c));
      assert.ok(vu.filter(([c]) => c === "bleu").length >= 7 && vu.filter(([c]) => c === "magenta").length >= 7, `sept lectures complètes attendues (le départ du sélecteur, puis six) : ${vu.map(([c, k]) => `${c}x${k}`).join(" ")}`);
      assert.deepEqual([...new Set(intrus)], [], `images d'autres parties : ${vu.map(([c, k]) => `${c}x${k}`).join(" ")}`);
    } finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test(`${moteur} : à 1512 x 950, carte des corrections, champ du chat, barre de lecture et lecteur entier visibles`, { skip: sauter, timeout: 60000 }, async () => {
    const { b, p } = await page(moteur);
    try {
      await p.evaluate(() => { const z = document.querySelector(".col-vue"); z.scrollTop += document.querySelector(".vs-barre").getBoundingClientRect().top - z.getBoundingClientRect().top; });
      await p.waitForTimeout(300);
      const g = await p.evaluate(() => {
        const r = (q) => document.querySelector(q).getBoundingClientRect();
        return { panneau: r(".apercu-panneau").top, titre: r(".apercu-titre").top, champ: r(".chat-champ").width, champH: r(".chat-champ").height,
          curseur: r(".apercu-curseur").width, barreBas: r(".apercu-barre").bottom, vueBas: r(".col-vue").bottom, ecranHaut: r(".apercu-ecran").top, vueHaut: r(".col-vue").top };
      });
      assert.ok(g.titre - g.panneau >= 12, `titre à ${g.titre - g.panneau} px du haut de sa card`);
      assert.ok(g.champ >= 250, `champ du chat : ${g.champ} px`);
      assert.ok(g.curseur >= 300, `barre de lecture : ${g.curseur} px`);
      assert.ok(g.barreBas <= g.vueBas && g.ecranHaut >= g.vueHaut, `lecteur ${g.ecranHaut}..${g.barreBas} dans la vue ${g.vueHaut}..${g.vueBas}`);
    } finally { await b.close(); }
  });
}
