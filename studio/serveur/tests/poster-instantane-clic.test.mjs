// Programmation en arrière-plan de « Poster », cliquée chez Yoan (interface braise) dans WebKit (moteur de la fenêtre du
// studio) et Chrome (22/12/2026). zernio.py est un faux local qui note ses appels et écrit ce que le vrai écrirait
// (registre, fichier des essais) : rien ne sort du Mac. Navigateurs sans son. Éprouvé :
//   1. Reel normal, envoi lent : au clic la fenêtre se ferme tout de suite, la carte est à sa place avec « envoi en cours »
//      (grille et carte de gauche), puis programmée à cette place, l'état disparaît.
//   2. Test d'accroches : chaque essai à sa place tout de suite, étiquette « Reel d'essai » ; fini : la carte de gauche dit
//      « essais programmés » (plus « monté »).
//   3. Refus avant l'envoi : la carte quitte la grille et revient dans les prêts, l'alerte le dit avec « Réessayer » et
//      « Fermer » ; « Réessayer » rouvre le même réglage (même jour), renvoyé : programmé.
// Captures (1512 px) dans STUDIO_CAPTURES si donné. Playwright dans PLAYWRIGHT_DIR (/tmp/pw-webkit) ; absent : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { fixture, texteFixture } = await import("./versions-faux.mjs");
const { outil } = await import("../../rangement/lib/commun.mjs");

let pw = null;
try { pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || "/tmp/pw-webkit", "/"))("playwright"); } catch { pw = null; }
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CAPTURES = process.env.STUDIO_CAPTURES || null;
const MUET = "(() => { const j = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; this.volume = 0; return j.call(this); }; })()";
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const NORMAL = "autre-reel";

// Le faux zernio.py : verifier, publier --envoyer (écrit le registre du dépôt, comme après le tirage), essais --envoyer
// (écrit le fichier des essais). FAUX_DOSSIER/lent : secondes d'attente ; FAUX_DOSSIER/bloque-<slug> : refus avant l'envoi.
const FAUX = String.raw`#!/usr/bin/env python3
"""Faux outil des tests cliqués. TEST_ACCROCHES."""
import json, os, sys, time
outil = os.path.basename(sys.argv[0])
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
D = os.environ["FAUX_DOSSIER"]
with open(os.path.join(D, "appels.jsonl"), "a") as f:
    f.write(json.dumps({"outil": outil, "argv": sys.argv[1:]}, ensure_ascii=False) + "\n")
def lent():
    try: time.sleep(float(open(os.path.join(D, "lent")).read()))
    except (OSError, ValueError): pass
def ecrire(rel, maj):
    f = os.path.join(os.environ["FAUX_DEPOT"], rel)
    os.makedirs(os.path.dirname(f), exist_ok=True)
    d = json.load(open(f)) if os.path.exists(f) else {}
    maj(d)
    json.dump(d, open(f, "w"), ensure_ascii=False)
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd == "essais":
    plan = json.load(open(sys.argv[sys.argv.index("--plan") + 1], encoding="utf-8"))
    lent()
    slug = sys.argv[2]
    ecrire("publications/essais/%s.json" % slug, lambda d: d.update({"version": 1, "slug": slug, "jour": plan["jour"], "statut": "programme",
        "cree_le": "2026-12-22T10:00:00+01:00", "versions": [{"id": v["id"], "quand": v["quand"], "statut": "programmé"} for v in plan["versions"]]}))
    print("OK essais=%d" % len(plan["versions"]))
elif outil == "zernio.py" and cmd in ("verifier", "publier"):
    slug = sys.argv[2]
    if cmd == "publier":
        lent()
        if os.path.exists(os.path.join(D, "bloque-" + slug)):
            print("VALIDATION_REFUSEE : instagram : la vidéo dépasse la durée permise (rien n'est parti)")
            sys.exit(9)
        q = sys.argv[sys.argv.index("--quand") + 1]
        ecrire("publications/registre.json", lambda d: d.setdefault("publications", {}).update({slug: {"statut": "programmé", "prevu_le": q, "zernio_post": "p-" + slug}}))
        print("POST p-%s statut=programmé lien=à" % slug)
        print("FAIT")
    else:
        print("CONTENU %s (reel) sur @ia.yoan" % slug)
        leg = "La légende de %s." % slug
        print("LEGENDE (contenus/%s/script.md, %d caractères) :" % (slug, len(leg)))
        print(leg)
        print("MOT aucun")
        print("OK prêt")
else:
    print("OK")
`;

const SANS = !pw ? "Playwright absent" : false;
let m, s, dossier;

function video(f, couleur) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${couleur}:s=180x320:r=30:d=2`, "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
  assert.equal(r.status, 0, String(r.stderr));
}
const registre = () => { try { return JSON.parse(fs.readFileSync(path.join(m.depot, "publications", "registre.json"), "utf8")).publications || {}; } catch { return {}; } };
function remettre() {
  fs.rmSync(path.join(m.depot, "publications"), { recursive: true, force: true });
  for (const n of fs.readdirSync(dossier)) fs.rmSync(path.join(dossier, n), { force: true });
}

before(async () => {
  if (SANS) return;
  m = monde({ config: { publication: { heures_par_defaut: { reel: "18:30", carrousel: "12:15" }, jours_par_defaut: ["mardi", "jeudi", "dimanche"], simulation: false } } });
  dossier = path.join(m.racine, "faux");
  fs.mkdirSync(dossier, { recursive: true });
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_DOSSIER: dossier, FAUX_DEPOT: m.depot });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  m.ecrire("depot/outils/brief.py", `"""Faux outil du brief. VERSIONS_ESSAI."""
import json, os, sys
if len(sys.argv) >= 3 and sys.argv[1] == "lire":
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), "faux-lire", sys.argv[2] + ".json")
    print(open(f, encoding="utf-8").read() if os.path.exists(f) else json.dumps({"slug": sys.argv[2], "genre": "reel"}))
    sys.exit(0)
print("OK")
`);
  m.json(`depot/outils/faux-lire/${SLUG}.json`, { ...fixture("brief-lire-face.json"), slug: SLUG });
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, texteFixture("script-versions-face.md"));
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const etat = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(etat.versions)) delete v.a_jour;
  const maitre = path.join(m.media, SLUG, "face", "rush-montage");
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, etat);
  ["red", "green", "blue", "yellow", "purple"].forEach((c, i) => video(path.join(maitre, "versions", `v${i + 1}`, `rush-v${i + 1}.mp4`), c));
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/vues-videos.json`, { version: 1,
    videos: Object.fromEntries(["v1", "v2", "v3", "v4", "v5", "n1"].map((k) => [k, { le: "2026-12-20T18:00:00Z", empreinte: etat.versions[k].fabrication.empreinte }])) });
  video(path.join(m.media, SLUG, "face", "rush-monte.mp4"), "white");
  m.contenu(NORMAL, { titre: "Tes retours clients" });
  m.ecrire(`depot/contenus/${NORMAL}/script.md`, "# Tes retours clients\n\n## Légende\nLa légende de autre-reel.\n");
  video(path.join(m.media, NORMAL, "face", "rush-monte.mp4"), "gray");
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
});
after(async () => { await s?.arreter("fin"); m?.nettoyer(); });

async function page(moteur) {
  const b = moteur === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: CHROME, args: ["--mute-audio"] });
  const ctx = await b.newContext({ viewport: { width: 1512, height: 950 }, colorScheme: "dark", reducedMotion: "no-preference" });
  await ctx.addInitScript(MUET);
  const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) erreurs.push(e.message); });
  await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/t/publier`);
  await p.waitForSelector(".cal-g", { timeout: 20000 });
  return { b, p, erreurs };
}
const capture = async (p, nom) => { if (CAPTURES) { fs.mkdirSync(CAPTURES, { recursive: true }); await p.screenshot({ path: path.join(CAPTURES, nom) }); } };
async function preparer(p, titre) {
  await p.locator(".pc-poster").click();
  await p.locator(".pc-boite .po-t", { hasText: titre }).click();
  await p.locator(".pc-boite .pc-regler").click();
  await p.waitForSelector(".recap-boutons .bouton-accent:not([hidden])", { timeout: 30000 });
  const cases = p.locator(".pc-boite .rp-plateformes input");
  if (await cases.count() && !(await cases.first().isChecked())) await cases.first().check();
  await p.waitForFunction(() => !document.querySelector(".recap-boutons .bouton-accent").disabled, null, { timeout: 10000 });
}
const gauche = (p, debut) => p.$$eval(".arbre .ligne.dossier", (l, d) => l.map((x) => x.getAttribute("aria-label")).find((x) => x?.startsWith(d)) || "", debut);
const propre = (t) => { assert.ok(!t.includes(String.fromCharCode(0x2014)), "tiret long à l'écran"); assert.doesNotMatch(t, /\/Users\/|\.mp4\b|versions\.json/); };

for (const moteur of ["webkit", "chrome"]) {
  const sauter = SANS || (moteur === "chrome" && !fs.existsSync(CHROME) && "Chrome absent");

  test(`${moteur} : reel normal, la fenêtre se ferme au clic, la carte est à sa place « envoi en cours », puis programmée là`, { skip: sauter, timeout: 90000 }, async () => {
    remettre();
    fs.writeFileSync(path.join(dossier, "lent"), "2.5");
    const { b, p, erreurs } = await page(moteur);
    try {
      await preparer(p, "Tes retours clients");
      const t0 = Date.now();
      await p.locator(".recap-boutons .bouton-accent").click();
      await p.waitForSelector(".pc-boite", { state: "detached", timeout: 2000 });
      assert.ok(Date.now() - t0 < 2000, "fenêtre fermée sans attendre l'envoi");
      await p.waitForSelector(".ciel-c", { timeout: 3000 });
      const ev = p.locator(`.cal .pc-ev[data-cle="${NORMAL}"]`);
      await ev.waitFor({ timeout: 5000 });
      assert.equal(await ev.evaluate((x) => x.classList.contains("pc-ev-envoi")), true);
      assert.match(await ev.innerText(), /envoi en cours/);
      assert.match(await gauche(p, "Tes retours clients"), /en cours d'envoi$/);
      await capture(p, `${moteur}-envoi-en-cours.png`);
      const jour = await ev.evaluate((x) => x.closest(".pc-case")?.dataset.jour);
      await p.waitForFunction((cle) => { const x = document.querySelector(`.cal .pc-ev[data-cle="${cle}"]`); return x && !x.classList.contains("pc-ev-envoi"); }, NORMAL, { timeout: 30000 });
      assert.ok(registre()[NORMAL]?.prevu_le.startsWith(jour), `programmé le jour où la carte s'est posée (${jour})`);
      assert.match(await gauche(p, "Tes retours clients"), /programmé/);
      assert.equal(await p.locator(".pc-alerte").count(), 0);
      propre(await p.innerText(".col-vue"));
      await capture(p, `${moteur}-programme.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : test d'accroches, ses versions à leur place en un bloc « Reel d'essai » ; à gauche « reel d'essai programmé »`, { skip: sauter, timeout: 90000 }, async () => {
    remettre();
    fs.writeFileSync(path.join(dossier, "lent"), "1.5");
    const { b, p, erreurs } = await page(moteur);
    try {
      await preparer(p, "Ton tableur");
      assert.ok(await p.locator('.pc-boite .ta-recap input[value="test"]').isChecked());
      assert.ok(await p.locator(".pc-boite .pc-mono", { hasText: "Reel d'essai" }).count() >= 1, "en-tête du contenu : « Reel d'essai »");
      await p.locator(".recap-boutons .bouton-accent").click();
      await p.waitForSelector(".pc-boite", { state: "detached", timeout: 2000 });
      const essais = p.locator(`.cal .pc-ev-test[data-slug="${SLUG}"]`);
      // Les 5 versions du même jour : un seul bloc (22/12/2026), qui porte les clés des 5.
      await p.waitForFunction((s) => { const l = document.querySelectorAll(`.cal .pc-ev-test.pc-ev-envoi[data-slug="${s}"]`); return l.length === 1 && l[0].dataset.cles.split(" ").length === 5; }, SLUG, { timeout: 5000 });
      await p.waitForFunction((s) => { const l = [...document.querySelectorAll(`.cal .pc-ev-test[data-slug="${s}"]`)]; return l.length === 1 && l.every((x) => !x.classList.contains("pc-ev-envoi")); }, SLUG, { timeout: 30000 });
      assert.deepEqual(await essais.evaluateAll((l) => [...new Set(l.map((x) => x.querySelector(".pc-ev-mark")?.textContent))]), ["Reel d'essai"]);
      assert.match(await gauche(p, "Ton tableur"), /reel d'essai programmé$/);
      await capture(p, `${moteur}-essais-programmes.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : refusé avant l'envoi, la carte revient dans les prêts avec l'alerte ; « Réessayer » rouvre le même réglage`, { skip: sauter, timeout: 90000 }, async () => {
    remettre();
    fs.writeFileSync(path.join(dossier, "lent"), "1");
    fs.writeFileSync(path.join(dossier, `bloque-${NORMAL}`), "");
    const { b, p, erreurs } = await page(moteur);
    try {
      await preparer(p, "Tes retours clients");
      const jour = await p.locator(".pc-boite input[type=date]").first().inputValue();
      await p.locator(".recap-boutons .bouton-accent").click();
      await p.locator(`.cal .pc-ev[data-cle="${NORMAL}"]`).waitFor({ timeout: 5000 });
      const alerte = p.locator(`.pc-alerte-echec[data-slug="${NORMAL}"]`);
      await alerte.waitFor({ timeout: 30000 });
      assert.equal(await p.locator(`.cal .pc-ev[data-cle="${NORMAL}"]`).count(), 0, "la carte a quitté la grille");
      const texte = await alerte.innerText();
      assert.match(texte, /Rien n'est parti/);
      assert.match(texte, /la vidéo dépasse la durée permise/);
      assert.doesNotMatch(texte, /VALIDATION_REFUSEE/);
      propre(texte);
      assert.match(await gauche(p, "Tes retours clients"), /pas programmé$/);
      await capture(p, `${moteur}-alerte.png`);
      fs.rmSync(path.join(dossier, `bloque-${NORMAL}`));
      await alerte.getByRole("button", { name: "Réessayer" }).click();
      await p.waitForSelector(".pc-boite .recap-boutons .bouton-accent:not([hidden])", { timeout: 30000 });
      assert.equal(await p.locator(".pc-boite input[type=date]").first().inputValue(), jour, "même jour");
      assert.ok(await p.locator(".pc-boite .rp-plateformes input").first().isChecked(), "Instagram toujours coché");
      await p.waitForFunction(() => !document.querySelector(".recap-boutons .bouton-accent").disabled, null, { timeout: 10000 });
      await p.locator(".recap-boutons .bouton-accent").click();
      await p.waitForFunction((cle) => { const x = document.querySelector(`.cal .pc-ev[data-cle="${cle}"]`); return x && !x.classList.contains("pc-ev-envoi"); }, NORMAL, { timeout: 30000 });
      assert.equal(await p.locator(".pc-alerte").count(), 0);
      const publier = fs.readFileSync(path.join(dossier, "appels.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((a) => a.argv[0] === "publier");
      assert.equal(publier.length, 2, "un envoi refusé, un envoi parti : jamais deux pour un clic");
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });
}
