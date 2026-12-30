// Posté depuis l'appli Instagram (29/12/2026), cliqué dans WebKit (moteur de la fenêtre du studio), dans l'interface du
// client donné par APPLI_CLIENT (yoan : interface braise ; romain : interface de Romain ; yoan par défaut), à 1512 et
// 500 px. zernio.py est un faux local qui écrit le registre comme le vrai : rien ne sort du Mac. Navigateur sans son.
// Éprouvé :
//   1. Dossier d'un reel prêt : « Je l'ai déjà posté », confirmé, « Publié depuis l'appli », « Pas encore posté » le remet
//      prêt ; la zone ne saute pas (défilement gardé) quand la confirmation s'ouvre.
//   2. Poster : le bouton sous la carte prête (Romain : « Prêts à poster » ; Yoan : « Tu postes quoi ? »), le contenu quitte
//      les prêts.
//   3. « C'est lequel ? » dans le dossier : « C'est celui-ci » rattache le post, le lien « Voir sur Instagram » apparaît.
// Captures dans STUDIO_CAPTURES si donné. Playwright dans PLAYWRIGHT_DIR (/tmp/pw-webkit) ; absent : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const CLIENT = process.env.APPLI_CLIENT || "yoan";
process.env.STUDIO_CLIENT = CLIENT;
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { outil } = await import("../../rangement/lib/commun.mjs");

let pw = null;
try { pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || "/tmp/pw-webkit", "/"))("playwright"); } catch { pw = null; }
const CAPTURES = process.env.STUDIO_CAPTURES || null;
const MUET = "(() => { const j = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; this.volume = 0; return j.call(this); }; })()";
const PRET = "ce-que-tu-paies-vraiment", AUTRE = "le-suivi-chaque-jour";
const POST = "6b33e55baf5f747ae8a46826";

const FAUX = String.raw`#!/usr/bin/env python3
import json, os, sys
outil = os.path.basename(sys.argv[0])
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
reg_f = os.path.join(os.environ["FAUX_DEPOT"], "publications", "registre.json")
def lire():
    try: return json.load(open(reg_f))
    except Exception: return {"version": 1, "publications": {}}
def ecrire(r):
    os.makedirs(os.path.dirname(reg_f), exist_ok=True); json.dump(r, open(reg_f, "w"))
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd == "deja-poste":
    slug = sys.argv[2]; r = lire(); e = r["publications"].get(slug)
    if "--annuler" in sys.argv:
        r["publications"].pop(slug, None); ecrire(r); print("OK annule %s" % slug); sys.exit(0)
    post = sys.argv[sys.argv.index("--post") + 1] if "--post" in sys.argv else None
    lien = "https://www.instagram.com/reel/DhiiWlUOz2_/" if post else None
    ig = {"statut": "publié", "zernio_post": None, "lien": lien, "id": None, "analytics_id": post, "prevu_le": None,
          "publie_le": "2026-12-29T16:45:39.000Z", "source": "appli"}
    r["publications"][slug] = {"type": "reel", "source": "appli", "plateformes": {"instagram": ig}, "statut": "publié",
                               "zernio_post": None, "lien": lien, "media_id": None, "prevu_le": None, "publie_le": ig["publie_le"],
                               "enregistre_le": "2026-12-29T18:00:00+01:00"}
    ecrire(r); print("OK deja_poste %s%s" % (slug, " lien=" + lien if lien else ""))
else:
    print("OK")
`;

const SANS = !pw ? "Playwright absent" : false;
let m, s;

function video(f, couleur) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${couleur}:s=180x320:r=30:d=2`, "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
  assert.equal(r.status, 0, String(r.stderr));
}
const registre = () => { try { return JSON.parse(fs.readFileSync(path.join(m.depot, "publications", "registre.json"), "utf8")).publications || {}; } catch { return {}; } };
const remettre = () => {
  m.json("depot/publications/registre.json", { version: 1, publications: {} });
  fs.rmSync(path.join(m.home, "stats", "rapprochement.json"), { force: true });
};

before(async () => {
  if (SANS) return;
  m = monde({ config: { publication: { heures_par_defaut: { reel: "18:30", carrousel: "12:15" }, jours_par_defaut: ["mardi", "jeudi", "dimanche"], simulation: false } } });
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_DEPOT: m.depot });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre, c] of [[PRET, "Ce que tu paies vraiment quand tu prends un coach", "white"], [AUTRE, "Le suivi chaque jour", "gray"]]) {
    m.contenu(slug, { titre });
    m.ecrire(`depot/contenus/${slug}/script.md`, `# ${titre}\n\n## Légende\nPas le programme. Le suivi.\n`);
    video(path.join(m.media, slug, "face", "rush-monte.mp4"), c);
  }
  remettre();
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
});
after(async () => { await s?.arreter("fin"); m?.nettoyer(); });

async function page(largeur, hash) {
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ viewport: { width: largeur, height: largeur > 900 ? 950 : 900 }, colorScheme: "dark" });
  await ctx.addInitScript(MUET);
  const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) erreurs.push(e.message); });
  await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}${hash}`);
  return { b, p, erreurs };
}
const capture = async (p, nom) => { if (CAPTURES) { fs.mkdirSync(CAPTURES, { recursive: true }); await p.screenshot({ path: path.join(CAPTURES, `${CLIENT}-${nom}`), fullPage: false }); } };
const propre = (t) => { assert.ok(!t.includes(String.fromCharCode(0x2014)), "tiret long à l'écran"); assert.doesNotMatch(t, /\/Users\/|\.mp4\b|registre|zernio|Zernio/); };

for (const largeur of [1512, 500]) {
  test(`${CLIENT} ${largeur} px : dossier, « Je l'ai déjà posté » puis « Pas encore posté »`, { skip: SANS, timeout: 90000 }, async () => {
    remettre();
    const { b, p, erreurs } = await page(largeur, `#/d/${PRET}/video`);
    try {
      const bouton = p.locator(".etape .dp-bouton");
      await bouton.waitFor({ timeout: 20000 });
      await bouton.scrollIntoViewIfNeeded();
      const avant = await bouton.evaluate((x) => x.getBoundingClientRect().top);
      await capture(p, `${largeur}-1-pret.png`);
      await bouton.click();
      const oui = p.locator(".etape .dp-oui");
      await oui.waitFor({ timeout: 3000 });
      // Défilement : la zone reste où elle était, ou remonte juste assez pour se montrer entière (jamais un saut).
      const z = await p.locator(".etape .dp-zone").evaluate((x) => { const r = x.getBoundingClientRect(); return { top: r.top, bas: r.bottom, h: innerHeight }; });
      assert.ok(z.top >= 0 && z.bas <= z.h + 1, `confirmation entière à l'écran (${z.top} à ${z.bas} sur ${z.h})`);
      assert.ok(Math.abs(avant - z.top) < 160, `déplacement borné (${avant} -> ${z.top})`);
      assert.match(await p.locator(".etape .dp-zone").innerText(), /Tu l'as posté toi-même sur Instagram/);
      await capture(p, `${largeur}-2-confirmer.png`);
      await oui.click();
      await p.waitForFunction(() => /Publié depuis l'appli/.test(document.querySelector(".etape")?.innerText || ""), null, { timeout: 15000 });
      assert.equal(registre()[PRET]?.source, "appli");
      const annuler = p.locator(".etape .dp-annuler");
      await annuler.waitFor({ timeout: 5000 });
      propre(await p.innerText(".col-vue"));
      await capture(p, `${largeur}-3-publie.png`);
      await annuler.click();
      await p.locator(".etape .dp-bouton").waitFor({ timeout: 15000 });
      assert.deepEqual(registre(), {});
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${CLIENT} ${largeur} px : Poster, le bouton sous la carte prête`, { skip: SANS, timeout: 90000 }, async () => {
    remettre();
    const { b, p, erreurs } = await page(largeur, "#/t/publier");
    try {
      let zone;
      if (CLIENT === "yoan") {
        await p.locator(".pc-poster").click();
        zone = p.locator(".pc-boite .po-bloc", { hasText: "Le suivi chaque jour" });
      } else {
        zone = p.locator(".pc-tiroir .pc-pret-bloc", { hasText: "Le suivi chaque jour" });
      }
      await zone.waitFor({ timeout: 20000 });
      await zone.scrollIntoViewIfNeeded();
      await capture(p, `${largeur}-4-poster.png`);
      await zone.locator(".dp-bouton").click();
      await zone.locator(".dp-oui").waitFor({ timeout: 3000 });
      await capture(p, `${largeur}-5-poster-confirmer.png`);
      await zone.locator(".dp-oui").click();
      await p.waitForFunction(() => ![...document.querySelectorAll(".pc-pret-bloc, .po-bloc")].some((x) => /Le suivi chaque jour/.test(x.innerText)), null, { timeout: 15000 });
      assert.equal(registre()[AUTRE]?.source, "appli");
      if (CLIENT === "yoan") assert.equal(await p.locator(".pc-boite").count(), 1, "la fenêtre de Poster reste ouverte");
      await capture(p, `${largeur}-6-poster-apres.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${CLIENT} ${largeur} px : « C'est lequel ? » puis « C'est celui-ci »`, { skip: SANS, timeout: 90000 }, async () => {
    remettre();
    m.json("studio/stats/rapprochement.json", { version: 1, rapproches: [], completes: [], ambigus: [{ post: POST,
      lien: "https://www.instagram.com/reel/DhiiWlUOz2_/", le: "2026-12-29T16:45:39.000Z", type: "reel",
      extrait: "PAS QUE LE PROGRAMME MAIS AUSSI LE SUIVI. Des programmes, t'en trouves partout.",
      candidats: [{ slug: PRET, ressemblance: 0.97 }, { slug: AUTRE, ressemblance: 0.97 }] }] });
    m.ecrire(`depot/contenus/${PRET}/idee.md`, `# idée ${Date.now()}\n`);
    const { b, p, erreurs } = await page(largeur, `#/d/${PRET}/video`);
    try {
      const q = p.locator(".dp-question");
      await q.waitFor({ timeout: 20000 });
      assert.match(await q.innerText(), /C'est lequel \?.*ressemble à ce contenu et à « Le suivi chaque jour »/s);
      await capture(p, `${largeur}-7-lequel.png`);
      await q.locator(".dp-oui").click();
      await p.waitForFunction(() => /Publié depuis l'appli/.test(document.querySelector(".etape")?.innerText || ""), null, { timeout: 15000 });
      const voir = p.locator(".etape a", { hasText: "Voir sur Instagram" });
      await voir.waitFor({ timeout: 5000 });
      assert.equal(await voir.getAttribute("href"), "https://www.instagram.com/reel/DhiiWlUOz2_/");
      assert.equal(await p.locator(".etape .dp-annuler").count(), 0, "lien rattaché : plus d'annulation");
      propre(await p.innerText(".col-vue"));
      await capture(p, `${largeur}-8-lequel-choisi.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });
}
