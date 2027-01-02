// Essais à leur jour et heure, « Vidéo finale » à versions et post normal à côté d'un test, cliqués chez Yoan (interface
// braise) dans WebKit (moteur de la fenêtre du studio) et Chrome (22/12/2026). Simulation seulement : zernio.py et
// ressource.py sont des faux qui notent leurs appels (et le plan des essais). Navigateurs sans son. Éprouvé :
//   1. « Vidéo finale » : le fichier s'appelle ainsi ; chaque version (5 essais avec leur accroche, le reel normal) a son
//      lecteur et « Télécharger » ; la lecture de l'essai 2 le coche « vue » côté serveur (une information, jamais une
//      condition) ; « Télécharger » de l'essai 2 dépose « <titre> - essai 2.mp4 » (cette vidéo-là) ; un reel sans versions
//      montre sa vidéo et « Télécharger ».
//   2. Récapitulatif : chaque essai a son jour et son heure (proposés aux horaires du réglage) ; un essai changé de jour et
//      d'heure, le verdict recalculé sous les yeux ; un essai dans le passé bloque le bouton avec sa raison ; le clic
//      envoie chaque heure, et zernio.py reçoit le plan avec ces heures-là.
//   3. Poster avec un test programmé (essais sur deux jours) : chaque essai dans sa case à son heure ; un reel normal
//      proposé d'office le jour du test (le jour n'est plus « pris »), avec une ligne qui dit que les essais partent aussi
//      ce jour-là sans le gêner, et programmé là (simulation).
//   4. Sans braise (témoin, comme Romain) : « Vidéo montée » et « Télécharger la vidéo », comme avant.
//   5. Aucune vidéo d'essai ouverte (22/12/2026, « ça me regarde si je n'ai pas tout regardé ») : l'onglet Montage dit
//      « 0 sur 5 vues. » et allume « Programmer le reel d'essai », qui ouvre Poster avec « Reel d'essai en 5 versions »
//      choisi, sans raison ; le clic programme (simulation, zernio.py essais sans --envoyer).
//   6. Le bloc d'un reel d'essai au calendrier, 5 versions le même jour puis 8 (fictives), à 1512 et 820 px (plus petite
//      fenêtre du studio) : aucun élément ne sort du bloc, le bloc ne sort pas de sa case.
//   7. Poster : chaque version du reel d'essai (et la vidéo du post) se regarde en plein écran d'un clic ; aucune vidéo à
//      contrôles trop étroite pour le bouton plein écran de WebKit.
//   8. « Vidéo finale » : une version en plein écran y reste quand la vue veut se redessiner (passage sous 860 px) ; la vue
//      se redessine en sortant du plein écran.
// Captures (1512 px) dans STUDIO_CAPTURES si donné. Playwright dans PLAYWRIGHT_DIR (/tmp/pw-webkit) ; absent : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { fixture, texteFixture } = await import("./versions-faux.mjs");
const C = await import("../../interface/app/calendrier.js");
const { outil } = await import("../../rangement/lib/commun.mjs");

let pw = null;
try { pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || "/tmp/pw-webkit", "/"))("playwright"); } catch { pw = null; }
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CAPTURES = process.env.STUDIO_CAPTURES || null;
const MUET = "(() => { const j = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; this.volume = 0; return j.call(this); }; })()";
const SLUG = "ton-tableur-te-fait-perdre-des-clients";
const TITRE = "Ton tableur te fait perdre des clients";

const FAUX = String.raw`#!/usr/bin/env python3
"""Faux outil des tests cliqués. TEST_ACCROCHES : essais (simulation)."""
import json, os, sys
outil = os.path.basename(sys.argv[0])
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
entree = {"outil": outil, "argv": sys.argv[1:]}
if outil == "zernio.py" and cmd == "essais":
    entree["plan"] = json.load(open(sys.argv[sys.argv.index("--plan") + 1], encoding="utf-8"))
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps(entree, ensure_ascii=False) + "\n")
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd == "essais":
    plan = entree["plan"]
    for v in plan["versions"]:
        leg = open(v["legende_fichier"], encoding="utf-8").read().strip()
        print("REQUETE %s-3-post POST https://x/v1/posts" % v["id"])
        print(json.dumps({"content": leg, "platforms": [{"platform": "instagram", "platformSpecificData": {"trialParams": {"graduationStrategy": "MANUAL"}}}],
                          "scheduledFor": v["quand"].replace(" ", "T") + ":00"}, ensure_ascii=False, indent=2))
    print("SIMULATION_OK essais=%d" % len(plan["versions"]))
elif outil == "zernio.py" and cmd in ("verifier", "publier"):
    slug = sys.argv[2]
    leg = "La légende de %s." % slug
    if "--legende-fichier" in sys.argv:
        leg = open(sys.argv[sys.argv.index("--legende-fichier") + 1], encoding="utf-8").read().strip()
    print("CONTENU %s (reel) sur @ia.yoan" % slug)
    print("LEGENDE (contenus/%s/script.md, %d caractères) :" % (slug, len(leg)))
    print(leg)
    print("MOT aucun")
    print("OK prêt" if cmd == "verifier" else "SIMULATION_OK")
elif outil == "zernio.py" and cmd.startswith("essais-"):
    print("OK")
else:
    print("BLOQUE INCONNU")
    sys.exit(2)
`;

const SANS = !pw ? "Playwright absent" : false;
let m, s, journal, maitre;
const AUJ = C.jourDe();
// Le test programmé du parcours 3 : le premier jour habituel (mardi, jeudi, dimanche) à partir d'après-demain, et le
// lendemain ; un reel normal doit pouvoir aller ce premier jour.
const J1 = C.prochainJourHabituel(["mardi", "jeudi", "dimanche"], C.plusJours(AUJ, 2));
const J2 = C.plusJours(J1, 1);
const QUANDS_TEST = [`${J1} 09:00`, `${J1} 11:30`, `${J2} 08:00`, `${J1} 15:00`, `${J2} 20:15`];
const QUANDS_UN_JOUR = ["09:00", "11:00", "13:00", "15:00", "17:00"].map((h) => `${J1} ${h}`);

function video(f, couleur) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${couleur}:s=180x320:r=30:d=2`, "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
  assert.equal(r.status, 0, String(r.stderr));
}
const appels = () => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const vj = () => JSON.parse(fs.readFileSync(path.join(maitre, "versions", "versions.json"), "utf8"));
function vues(ids) {
  const v = vj().versions;
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/vues-videos.json`, { version: 1,
    videos: Object.fromEntries(ids.map((k) => [k, { le: "2026-12-20T18:00:00Z", empreinte: v[k].fabrication.empreinte }])) });
}
function testProgramme(on, quands = QUANDS_TEST) {
  const f = path.join(m.depot, "publications", "essais", `${SLUG}.json`);
  if (!on) { fs.rmSync(f, { force: true }); return; }
  const d = fixture("essais-programme.json");
  d.jour = J1;
  d.versions = d.versions.map((v, i) => ({ ...v, quand: quands[i], statut: "programmé" }));
  m.json(`depot/publications/essais/${SLUG}.json`, d);
}

before(async () => {
  if (SANS) return;
  m = monde();
  journal = path.join(m.racine, "outils.jsonl");
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: journal });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  // brief.py lire rend la lecture du brief des fixtures (comme outilsAccroches de versions-faux.mjs).
  m.ecrire("depot/outils/brief.py", `"""Faux outil du brief. VERSIONS_ESSAI."""
import json, os, sys
if len(sys.argv) >= 3 and sys.argv[1] == "lire":
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), "faux-lire", sys.argv[2] + ".json")
    print(open(f, encoding="utf-8").read() if os.path.exists(f) else json.dumps({"slug": sys.argv[2], "genre": "reel"}))
    sys.exit(0)
print("BLOQUE USAGE")
sys.exit(2)
`);
  m.json(`depot/outils/faux-lire/${SLUG}.json`, { ...fixture("brief-lire-face.json"), slug: SLUG });
  // Le reel à versions : brief à versions, maître fabriqué (5 essais, la normale), vidéos de couleur, muettes.
  m.contenu(SLUG, { titre: TITRE });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, texteFixture("script-versions-face.md"));
  m.json(`Contenu/${SLUG}/face/versions-brief.json`, fixture("versions-brief-face.json"));
  const etat = fixture("versions-etat-tout-fait.json");
  for (const v of Object.values(etat.versions)) delete v.a_jour;
  maitre = path.join(m.media, SLUG, "face", "rush-montage");
  m.json(`Contenu/${SLUG}/face/rush-montage/versions/versions.json`, etat);
  ["red", "green", "blue", "yellow", "purple"].forEach((c, i) => video(path.join(maitre, "versions", `v${i + 1}`, `rush-v${i + 1}.mp4`), c));
  video(path.join(m.media, SLUG, "face", "rush-monte.mp4"), "white");
  // Un reel normal, monté, sans versions.
  m.contenu("autre-reel", { titre: "Tes retours clients" });
  m.ecrire("depot/contenus/autre-reel/script.md", "# Tes retours clients\n\n## Légende\nLa légende de autre-reel.\n");
  video(path.join(m.media, "autre-reel", "face", "rush-monte.mp4"), "gray");
  m.json("depot/declinaisons/etat.json", { version: 1, semaines: { [C.lundiDe(AUJ)]: { examines: [] } } });
  s = await demarrer({ env: { ...m.env, STUDIO_SANS_FINDER: "1" }, silencieux: true });
});

after(async () => {
  await s?.arreter("fin");
  m?.nettoyer();
});

async function page(moteur, hash) {
  const b = moteur === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: CHROME, args: ["--mute-audio"] });
  const ctx = await b.newContext({ viewport: { width: 1512, height: 950 }, colorScheme: "dark", reducedMotion: "reduce" });
  await ctx.addInitScript(MUET);
  const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) erreurs.push(e.message); });
  await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}${hash}`);
  return { b, p, erreurs };
}
const capture = async (p, nom) => { if (CAPTURES) { fs.mkdirSync(CAPTURES, { recursive: true }); await p.screenshot({ path: path.join(CAPTURES, nom), fullPage: false }); } };
// Aucun tiret long ni chemin à l'écran.
const propre = (t) => { assert.ok(!t.includes(String.fromCharCode(0x2014)), "tiret long à l'écran"); assert.doesNotMatch(t, /\/Users\/|\.mp4\b|versions\.json/); };

for (const moteur of ["webkit", "chrome"]) {
  const sauter = SANS || (moteur === "chrome" && !fs.existsSync(CHROME) && "Chrome absent");

  test(`${moteur} : « Vidéo finale » montre chaque version, la lecture la coche vue, « Télécharger » dépose cette version seule`, { skip: sauter, timeout: 90000 }, async () => {
    testProgramme(false);
    fs.rmSync(path.join(maitre, "versions", "vues-videos.json"), { force: true });
    const { b, p, erreurs } = await page(moteur, `#/d/${SLUG}/video`);
    try {
      await p.waitForSelector(".vf-version video", { timeout: 20000 });
      const onglet = await p.evaluate(() => [...document.querySelectorAll("button[aria-current='page']")].map((x) => x.textContent.trim()));
      assert.ok(onglet.includes("Vidéo finale"), `onglet : ${onglet}`);
      const vs = await p.$$eval(".vf-version", (l) => l.map((x) => ({ id: x.dataset.version, texte: x.innerText, video: Boolean(x.querySelector("video")), bouton: !x.querySelector("button").disabled })));
      assert.deepEqual(vs.map((x) => x.id), ["v1", "v2", "v3", "v4", "v5", "n1"]);
      assert.match(vs[1].texte.trim(), /^Version 2\s/);
      assert.ok(vs[1].texte.includes(`« ${fixture("versions-brief-face.json").liste[1].texte} »`), vs[1].texte);
      assert.match(vs[5].texte.trim(), /^Reel normal/);
      assert.ok(vs.every((x) => x.video && x.bouton));
      propre(await p.innerText(".col-vue"));
      await capture(p, `${moteur}-video-finale.png`);
      // Lecture de l'essai 2 : « vue », écrit par le serveur pour sa vidéo fabriquée.
      await p.locator('.vf-version[data-version="v2"] video').evaluate((v) => v.play());
      await p.waitForFunction(() => document.querySelector('.vf-version[data-version="v2"] .ta-vue-oui'), null, { timeout: 10000 });
      const lu = await (async () => { for (let i = 0; i < 50; i++) { try { return JSON.parse(fs.readFileSync(path.join(maitre, "versions", "vues-videos.json"), "utf8")); } catch { await new Promise((r) => setTimeout(r, 100)); } } return null; })();
      assert.deepEqual(Object.keys(lu.videos), ["v2"]);
      assert.equal(lu.videos.v2.empreinte, vj().versions.v2.fabrication.empreinte);
      // Télécharger l'essai 2 : sa vidéo à lui, sous un nom lisible.
      const dl = path.join(m.maison, "Downloads");
      fs.rmSync(dl, { recursive: true, force: true });
      await p.locator('.vf-version[data-version="v2"] button').click();
      await p.waitForFunction(() => /essai 2\.mp4/.test(document.querySelector("[role=status], .annonce, #annonce")?.textContent || document.body.innerText), null, { timeout: 10000 }).catch(() => {});
      for (let i = 0; i < 50 && !fs.existsSync(path.join(dl, `${TITRE} - essai 2.mp4`)); i++) await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(fs.readdirSync(dl), [`${TITRE} - essai 2.mp4`]);
      assert.ok(fs.readFileSync(path.join(dl, `${TITRE} - essai 2.mp4`)).equals(fs.readFileSync(path.join(maitre, "versions", "v2", "rush-v2.mp4"))));
      // Un reel sans versions : sa vidéo et « Télécharger », comme avant.
      await p.goto(`http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/autre-reel/video`);
      await p.waitForSelector("video.video-seule", { timeout: 20000 });
      assert.equal(await p.locator(".vf-version").count(), 0);
      assert.ok(await p.locator(".telechargement button", { hasText: "Télécharger" }).isVisible());
      await capture(p, `${moteur}-video-finale-sans-versions.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : récapitulatif, chaque essai à son jour et son heure ; passé refusé ; le clic envoie chaque heure`, { skip: sauter, timeout: 120000 }, async () => {
    testProgramme(false);
    vues(["v1", "v2", "v3", "v4", "v5", "n1"]);
    fs.rmSync(journal, { force: true });
    const { b, p, erreurs } = await page(moteur, "#/t/publier");
    try {
      await p.locator(".pc-poster").click();
      await p.locator(".pc-boite .po-t", { hasText: TITRE }).click();
      await p.locator(".pc-boite .pc-regler").click();
      await p.waitForSelector(".ta-recap .ta-q-jour", { timeout: 30000 });
      const avant = await p.$$eval(".ta-recap-v", (l) => l.map((x) => `${x.querySelector(".ta-q-jour").value} ${x.querySelector(".ta-q-heure").value}`));
      const jour = avant[0].slice(0, 10);
      assert.deepEqual(avant.map((q) => q.slice(11)), ["09:00", "11:00", "13:00", "15:00", "17:00"], "horaires du réglage proposés");
      assert.ok(avant.every((q) => q.startsWith(jour)));
      // L'essai 2 le lendemain à 10 h 15, l'essai 5 le surlendemain à 21 h : verdict le jour d'après à 21 h 30.
      const j2 = C.plusJours(jour, 1), j3 = C.plusJours(jour, 2);
      const ligne = (k) => p.locator(".ta-recap-v").nth(k - 1);
      await ligne(2).locator(".ta-q-jour").fill(j2);
      await ligne(2).locator(".ta-q-heure").fill("10:15");
      await ligne(5).locator(".ta-q-jour").fill(j3);
      await ligne(5).locator(".ta-q-heure").fill("21:00");
      await ligne(5).locator(".ta-q-heure").dispatchEvent("change");
      const resume = await p.locator(".ta-recap-resume").innerText();
      const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
      const nomJ = (j) => `${JOURS[new Date(`${j}T12:00:00Z`).getUTCDay()]} ${Number(j.slice(8)) === 1 ? "1er" : Number(j.slice(8))}`;
      assert.match(resume, new RegExp(`^Les 5 versions partent du ${nomJ(jour)}.* au ${nomJ(j3)} .*\\. Verdict ${nomJ(C.plusJours(jour, 3))} .* à 21 h 30, quand la dernière version a ses 24 heures\\.$`), resume);
      await p.locator(".ta-recap-resume").scrollIntoViewIfNeeded();
      await capture(p, `${moteur}-recap-essais.png`);
      // L'essai 3 dans le passé : sa raison, et le bouton qui envoie est éteint.
      await ligne(3).locator(".ta-q-jour").fill(C.plusJours(AUJ, -1));
      await ligne(3).locator(".ta-q-jour").dispatchEvent("change");
      assert.equal(await ligne(3).locator(".ta-q-erreur").innerText(), "Cette heure est passée, ou dans moins de 10 minutes : choisis plus tard.");
      assert.equal(await p.locator(".recap-boutons .bouton-accent").isDisabled(), true);
      await capture(p, `${moteur}-recap-essai-passe.png`);
      await ligne(3).locator(".ta-q-jour").fill(jour);
      await ligne(3).locator(".ta-q-jour").dispatchEvent("change");
      assert.equal(await ligne(3).locator(".ta-q-erreur").isHidden(), true);
      // Programmation en arrière-plan (22/12/2026) : la fenêtre se ferme au clic ; ce qui partirait (simulation) arrive
      // dans l'alerte du contenu, sous le calendrier.
      await p.locator(".recap-boutons .bouton-accent").click();
      await p.waitForSelector(".pc-boite", { state: "detached", timeout: 5000 });
      const alerte = p.locator(`.pc-alerte[data-slug="${SLUG}"]`);
      await alerte.locator(".ta-envoi").waitFor({ timeout: 30000 });
      const res = await alerte.locator(".recap-resultats").innerText();
      propre(res);
      assert.match(res, /Simulation, rien n'est parti/);
      const plan = appels().find((a) => a.outil === "zernio.py" && a.argv[0] === "essais")?.plan;
      assert.ok(plan, "zernio.py essais lancé");
      assert.deepEqual(plan.versions.map((v) => v.quand), [`${jour} 09:00`, `${j2} 10:15`, `${jour} 13:00`, `${jour} 15:00`, `${j3} 21:00`]);
      assert.equal(plan.jour, jour);
      assert.ok(!appels().some((a) => a.argv.includes("--envoyer")));
      await capture(p, `${moteur}-recap-resultat.png`);
      await alerte.getByRole("button", { name: "Compris" }).click();
      await alerte.waitFor({ state: "detached", timeout: 10000 });
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : aucune vidéo d'essai ouverte : « Programmer le reel d'essai » allumé, Poster le programme (simulation)`, { skip: sauter, timeout: 120000 }, async () => {
    testProgramme(false);
    fs.rmSync(path.join(maitre, "versions", "vues-videos.json"), { force: true });
    fs.rmSync(journal, { force: true });
    const { b, p, erreurs } = await page(moteur, `#/d/${SLUG}/montage`);
    try {
      const zone = p.locator(".essais-zone .ta-zone");
      await zone.waitFor({ timeout: 20000 });
      const texte = await zone.innerText();
      propre(texte);
      assert.match(texte, /0 sur 5 vues\./);
      assert.doesNotMatch(texte, /s'allume|à ouvrir|Ouvre chacune|Regarde/);
      const bouton = zone.getByRole("button", { name: "Programmer le reel d'essai" });
      assert.equal(await bouton.isDisabled(), false, "allumé sans aucune vidéo ouverte");
      await capture(p, `${moteur}-montage-rien-ouvert.png`);
      await bouton.click();
      await p.waitForSelector(".ta-recap .ta-q-jour", { timeout: 30000 });
      const radio = p.locator(".ta-recap input[type=radio]").first();
      assert.equal(await radio.isDisabled(), false);
      assert.equal(await radio.isChecked(), true, "« Reel d'essai en 5 versions » choisi d'office");
      const recap = await p.locator(".ta-recap").innerText();
      assert.match(recap, /Reel d'essai en 5 versions/);
      assert.doesNotMatch(recap, /Ouvre d'abord|ouvertes/);
      assert.equal(await p.locator(".ta-recap .ta-raison").count(), 0, "aucune raison sous le choix");
      await capture(p, `${moteur}-recap-rien-ouvert.png`);
      await p.waitForFunction(() => !document.querySelector(".recap-boutons .bouton-accent").disabled, null, { timeout: 10000 });
      await p.locator(".recap-boutons .bouton-accent").click();
      const alerte = p.locator(`.pc-alerte[data-slug="${SLUG}"]`);
      await alerte.locator(".ta-envoi").waitFor({ timeout: 30000 });
      assert.match(await alerte.locator(".recap-resultats").innerText(), /Simulation, rien n'est parti/);
      const plan = appels().find((a) => a.outil === "zernio.py" && a.argv[0] === "essais")?.plan;
      assert.equal(plan?.versions?.length, 5, "les 5 versions partent");
      assert.ok(!appels().some((a) => a.argv.includes("--envoyer")));
      assert.equal(fs.existsSync(path.join(maitre, "versions", "vues-videos.json")), false, "rien n'a été ouvert");
      await alerte.getByRole("button", { name: "Compris" }).click();
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); testProgramme(false); }
  });

  // 8. « Vidéo finale » (02/01/2027, Yoan : « ça s'ouvre et ça se ferme direct ») : un redessin de la vue qui ne passait pas
  //    par la relecture gardée (passage sous 860 px, reconnexion au serveur, changement d'adresse) remplaçait le lecteur en
  //    plein écran, qui se fermait aussitôt. La vue ne se redessine plus sous une vidéo en plein écran ; elle le fait en
  //    sortant. Chrome sans fenêtre refuse le plein écran : WebKit seulement.
  test(`${moteur} : « Vidéo finale », une version en plein écran y reste quand la vue veut se redessiner (passage sous 860 px)`, { skip: sauter || (moteur === "chrome" && "plein écran refusé sans fenêtre"), timeout: 90000 }, async () => {
    testProgramme(false);
    const { b, p, erreurs } = await page(moteur, `#/d/${SLUG}/video`);
    try {
      await p.waitForSelector('.vf-version[data-version="v2"] video', { timeout: 20000 });
      const v2 = p.locator('.vf-version[data-version="v2"] video');
      await v2.evaluate((v) => { v.dataset.vise = "1"; return v.play(); });
      assert.equal(await v2.evaluate((v) => v.requestFullscreen().then(() => "ok", (e) => e.message)), "ok");
      await p.waitForFunction(() => document.fullscreenElement?.dataset?.vise === "1", null, { timeout: 5000 });
      // La fenêtre passe sous 860 px (les colonnes s'empilent) : avant, la vue se redessinait tout de suite.
      await p.setViewportSize({ width: 800, height: 900 });
      await p.waitForTimeout(1200);
      const st = await p.evaluate(() => { const v = document.querySelector("[data-vise]"); return { la: Boolean(v?.isConnected), plein: Boolean(v) && document.fullscreenElement === v }; });
      assert.deepEqual(st, { la: true, plein: true }, "le lecteur en plein écran n'est pas remplacé");
      // En sortant du plein écran, la vue se redessine (le redessin attendu n'est pas perdu).
      await p.evaluate(() => document.exitFullscreen());
      await p.waitForFunction(() => !document.querySelector("[data-vise]"), null, { timeout: 5000 });
      await p.waitForSelector('.vf-version[data-version="v2"] video', { timeout: 10000 });
      await p.setViewportSize({ width: 1512, height: 950 });
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  // 7. Plein écran depuis Poster (01/01/2027, Yoan) : à 72 px, les contrôles de WebKit recouvrent leur bouton plein écran par
  //    celui du son. Aucune vidéo à contrôles de moins de 120 px dans la fenêtre de Poster ; chaque version est une vignette
  //    qui se lance en plein écran d'un clic et y reste ; en sortant, elle s'arrête et redevient une vignette. Chrome sans
  //    fenêtre refuse le plein écran : la vidéo se lit alors sur place, contrôles visibles.
  test(`${moteur} : Poster, chaque version d'un reel d'essai se regarde en plein écran d'un clic (aucun bouton plein écran recouvert)`, { skip: sauter, timeout: 120000 }, async () => {
    testProgramme(false);
    const { b, p, erreurs } = await page(moteur, `#/d/${SLUG}/montage`);
    try {
      const zone = p.locator(".essais-zone .ta-zone");
      await zone.waitFor({ timeout: 20000 });
      await zone.getByRole("button", { name: "Programmer le reel d'essai" }).click();
      await p.waitForSelector(".ta-recap-v video", { timeout: 30000 });
      // La règle de WebKit : sous 120 px de large, le bouton du son recouvre celui du plein écran.
      const etroites = await p.$$eval(".pc-panneau video", (l) => l.filter((v) => v.controls && v.getBoundingClientRect().width > 0 && v.getBoundingClientRect().width < 120)
        .map((v) => `${v.className} ${Math.round(v.getBoundingClientRect().width)} px`));
      assert.deepEqual(etroites, [], "vidéo à contrôles trop étroite pour son bouton plein écran");
      const lire = p.getByRole("button", { name: "Regarder la V2 en plein écran" });
      assert.equal(await lire.count(), 1, "la V2 se lance en plein écran d'un clic");
      assert.equal(await p.locator(".ta-recap-v .vignette-video-lire").count(), 5);
      assert.equal(await p.locator(".pc-panneau .recap-media .vignette-video-lire").count(), 1, "la vidéo du post aussi");
      await capture(p, `${moteur}-poster-vignettes.png`);
      const v2 = p.locator(".ta-recap-v").nth(1).locator("video");
      await v2.evaluate((v) => { v.dataset.vise = "1"; });
      await lire.click();
      const plein = await p.waitForFunction(() => document.fullscreenElement?.dataset?.vise === "1", null, { timeout: 5000 }).then(() => true, () => false);
      if (moteur === "webkit") assert.ok(plein, "WebKit : la V2 passe en plein écran");
      if (plein) {
        // Elle y reste (rien ne la remplace ni ne la ferme), lue, avec ses contrôles (vidéo d'essai de 2 s : lue = avancée).
        await p.waitForTimeout(1500);
        const st = await p.evaluate(() => { const v = document.querySelector("[data-vise]"); return { la: Boolean(v?.isConnected), plein: document.fullscreenElement === v, lit: v?.currentTime > 0, controles: v?.controls }; });
        assert.deepEqual(st, { la: true, plein: true, lit: true, controles: true });
        if (CAPTURES) await p.screenshot({ path: path.join(CAPTURES, `${moteur}-poster-v2-plein-ecran.png`) });
        await p.evaluate(() => document.exitFullscreen());
        await p.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
        assert.equal(await v2.evaluate((v) => v.paused), true, "arrêtée en sortant du plein écran");
        assert.equal(await v2.evaluate((v) => v.controls), false, "redevenue vignette");
        assert.ok(await lire.isVisible());
      } else {
        await p.waitForFunction(() => { const v = document.querySelector("[data-vise]"); return v && v.controls && v.currentTime > 0; }, null, { timeout: 5000 });
        assert.equal(await lire.isVisible(), false, "lecture sur place, contrôles visibles");
      }
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); }
  });

  test(`${moteur} : le bloc d'un reel d'essai au calendrier, 5 puis 8 versions le même jour, à 1512 et 820 px : rien ne déborde`, { skip: sauter, timeout: 120000 }, async () => {
    testProgramme(true, QUANDS_UN_JOUR);
    const { b, p, erreurs } = await page(moteur, "#/t/publier");
    // Chaque descendant dans le bloc, le bloc dans sa case ; l'étiquette « Reel d'essai » (posée exprès à cheval sur le
    // haut du bloc) dans la case. n : barres ajoutées jusqu'à n (versions fictives).
    const mesurer = (n) => p.$eval(`.pc-case[data-jour="${J1}"] .pc-ev-test`, (bloc, n) => {
      const mini = bloc.querySelector(".pc-ev-versions .ta-mini");
      for (let i = mini.children.length; i < n; i++) mini.append(mini.lastElementChild.cloneNode(true));
      const B = bloc.getBoundingClientRect(), C = bloc.closest(".pc-case").getBoundingClientRect();
      const hors = [];
      for (const x of bloc.querySelectorAll("*")) {
        const q = x.getBoundingClientRect();
        if (!q.width && !q.height) continue;
        const cadre = x.classList.contains("pc-ev-mark") ? { ...C.toJSON(), bottom: Infinity } : B;
        if (q.left < cadre.left - 0.5 || q.right > cadre.right + 0.5 || q.top < cadre.top - 0.5 || q.bottom > cadre.bottom + 0.5) hors.push(`${x.className || x.tagName} ${Math.round(q.right - cadre.right)}`);
      }
      if (B.left < C.left - 0.5 || B.right > C.right + 0.5) hors.push("bloc hors de sa case");
      return { barres: mini.children.length, hors };
    }, n);
    try {
      await p.waitForSelector(`.pc-case[data-jour="${J1}"] .pc-ev-test`, { timeout: 20000 });
      for (const largeur of [1512, 820]) {
        await p.setViewportSize({ width: largeur, height: 950 });
        await p.waitForTimeout(300);
        await p.locator(`.pc-case[data-jour="${J1}"]`).scrollIntoViewIfNeeded();
        let r = await mesurer(0);
        assert.equal(r.barres, 5);
        assert.deepEqual(r.hors, [], `${largeur} px, 5 versions`);
        await capture(p, `${moteur}-bloc-5-versions-${largeur}.png`);
        r = await mesurer(8);
        assert.equal(r.barres, 8);
        assert.deepEqual(r.hors, [], `${largeur} px, 8 versions`);
        await p.evaluate(() => window.studio.vue.poster?.majGrille());
        await p.waitForTimeout(300);
      }
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); testProgramme(false); }
  });

  test(`${moteur} : Poster avec un test programmé, un bloc par jour (ses versions regroupées) ; un reel normal proposé et programmé le jour du test`, { skip: sauter, timeout: 120000 }, async () => {
    vues(["v1", "v2", "v3", "v4", "v5", "n1"]);
    testProgramme(true);
    fs.rmSync(journal, { force: true });
    const { b, p, erreurs } = await page(moteur, "#/t/publier");
    try {
      await p.waitForSelector(".pc-ev-test", { timeout: 20000 });
      // Un bloc par jour (22/12/2026) : ses versions de ce jour, sa plage d'heures, ses mini-barres.
      const essais = await p.$$eval(".pc-ev-test", (l) => l.map((x) => ({ jour: x.closest(".pc-case").dataset.jour, texte: x.innerText.replace(/\s+/g, " "),
        plage: x.querySelector(".pc-ev-ligne .pc-mono")?.textContent.replace(/\u00a0/g, " "), cles: x.dataset.cles, barres: x.querySelectorAll(".ta-mb").length })));
      assert.deepEqual(essais.map((x) => [x.jour, x.plage, x.texte.match(/\d versions/)?.[0], x.cles, x.barres]).sort(), [
        [J1, "9 h → 15 h", "3 versions", ["v1", "v2", "v4"].map((v) => `t:${SLUG}:${v}`).join(" "), 3],
        [J2, "8 h → 20 h 15", "2 versions", ["v3", "v5"].map((v) => `t:${SLUG}:${v}`).join(" "), 2]].sort());
      await p.locator(`.pc-case[data-jour="${J1}"]`).scrollIntoViewIfNeeded();
      await capture(p, `${moteur}-poster-essais.png`);
      // Le reel normal : proposé d'office le premier jour habituel libre, celui du test (les essais ne prennent pas le jour).
      await p.locator(".pc-poster").click();
      const choix = await p.$$eval(".pc-boite .po-t", (l) => l.map((x) => x.innerText));
      assert.ok(!choix.some((t) => t.includes(TITRE)), "le reel en test n'est pas proposé pendant le test");
      await p.locator(".pc-boite .po-t", { hasText: "Tes retours clients" }).click();
      await p.locator(".pc-boite .pc-regler").click();
      await p.waitForSelector(".recap-boutons .bouton-accent:not([hidden])", { timeout: 30000 });
      await p.waitForFunction(() => document.querySelector(".rp-plateformes input"), null, { timeout: 10000 });
      const cases = p.locator(".rp-plateformes input");
      if (!(await cases.first().isChecked())) await cases.first().check();
      // Le jour du test : une information (les essais ne vont qu'aux gens qui ne suivent pas), jamais un blocage.
      assert.equal(await p.locator(".pc-avertir").innerText(), `Ce jour-là, 3 versions de ton reel d'essai « ${TITRE} » partent aussi (9 h, 11 h 30 et 15 h) : elles ne vont qu'aux gens qui ne te suivent pas, ton post part normalement.`);
      await capture(p, `${moteur}-poster-normal-jour-du-test.png`);
      await p.waitForFunction(() => !document.querySelector(".recap-boutons .bouton-accent").disabled, null, { timeout: 10000 });
      await p.locator(".recap-boutons .bouton-accent").click();
      const alerte = p.locator('.pc-alerte[data-slug="autre-reel"]');
      await alerte.locator(".recap-resultats").waitFor({ timeout: 30000 });
      const pub = appels().filter((a) => a.outil === "zernio.py" && a.argv[0] === "publier").pop();
      assert.ok(pub, "publier lancé");
      assert.equal(pub.argv[pub.argv.indexOf("--quand") + 1], `${J1} 18:30`, `programmé le jour du test (${J1})`);
      assert.match(await alerte.locator(".recap-resultats").innerText(), /Simulation, rien n'est parti/);
      await alerte.getByRole("button", { name: "Compris" }).click();
      await alerte.waitFor({ state: "detached", timeout: 10000 });
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); testProgramme(false); }
  });

  test(`${moteur} : bandeau « Reels d'essai » en lignes repliées, dépliage gardé au redessin, défilement immobile, bloc du calendrier qui ouvre sa ligne`, { skip: sauter, timeout: 120000 }, async () => {
    vues(["v1", "v2", "v3", "v4", "v5", "n1"]);
    testProgramme(true);
    const { b, p, erreurs } = await page(moteur, "#/t/publier");
    try {
      const tete = p.locator(`.ta-ligne[data-slug="${SLUG}"] .ta-ligne-tete`);
      await tete.waitFor({ timeout: 20000 });
      const vue = await p.locator(".vue").innerText();
      assert.doesNotMatch(vue, /test d'accroches|tests d'accroches|Tester les/i, "le nom « test d'accroches » a disparu");
      propre(vue);
      assert.equal(await p.locator(".ta-bande-titre").innerText().then((x) => x.toLowerCase()), "reels d'essai (1)");
      // Replié : une ligne d'environ 44 px, le détail caché.
      assert.equal(await tete.getAttribute("aria-expanded"), "false");
      const h = await tete.evaluate((x) => x.getBoundingClientRect().height);
      assert.ok(h >= 40 && h <= 56, `hauteur de la ligne : ${h}`);
      assert.equal(await p.locator(`#ta-detail-${SLUG}`).isHidden(), true);
      const t = (await tete.innerText()).replace(/\s+/g, " ");
      assert.match(t, new RegExp(`« ${TITRE} » 5 versions Programmé Verdict (lun|mar|mer|jeu|ven|sam|dim)\\. \\d+ h`), t);
      assert.equal(await tete.locator(".ta-mb.ta-mb-attente").count(), 5, "5 mini-barres vides");
      // Déplié : les étapes, les 5 versions avec leur heure, sans barre tant qu'aucun chiffre n'est arrivé.
      await tete.click();
      assert.equal(await tete.getAttribute("aria-expanded"), "true");
      const detail = p.locator(`#ta-detail-${SLUG}`);
      assert.equal(await detail.isVisible(), true);
      assert.equal(await detail.locator(".ta-rangee").count(), 5);
      assert.equal(await detail.locator(".ta-barre").count(), 0, "pas de barre vide");
      assert.ok(await detail.getByRole("button", { name: "Annuler le reel d'essai" }).isVisible());
      assert.ok(await detail.getByRole("button", { name: "Ouvrir le dossier" }).isVisible());
      await capture(p, `${moteur}-bandeau-deplie.png`);
      // Un redessin de la page (retour du serveur) : toujours déplié, la colonne n'a pas bougé (WebKit la remettait en haut).
      await p.evaluate(() => { const r = window.studio.vue.racine; r.scrollTop = 120; });
      const avant = await p.evaluate(() => window.studio.vue.racine.scrollTop);
      assert.ok(avant > 0, "la colonne défile");
      await p.evaluate(() => window.studio.vue.afficher());
      await p.waitForTimeout(400);
      assert.equal(await p.evaluate(() => window.studio.vue.racine.scrollTop), avant, "défilement gardé");
      assert.equal(await tete.getAttribute("aria-expanded"), "true", "dépliage gardé");
      // Replier sans rien redessiner : le défilement ne bouge pas non plus.
      await p.evaluate(() => { window.studio.vue.racine.scrollTop = 0; });
      await tete.click();
      assert.equal(await tete.getAttribute("aria-expanded"), "false");
      assert.equal(await p.locator(`#ta-detail-${SLUG}`).isHidden(), true);
      // Le bloc du calendrier (3 versions le premier jour) : un clic ouvre la ligne du bandeau, sans quitter la page.
      const bloc = p.locator(`.pc-case[data-jour="${J1}"] .pc-ev-test`);
      await bloc.scrollIntoViewIfNeeded();
      assert.match(await bloc.getAttribute("aria-label"), /reel d'essai, 3 versions de 9 h à 15 h/);
      await bloc.click();
      await p.waitForFunction((x) => document.querySelector(`.ta-ligne[data-slug="${x}"] .ta-ligne-tete`)?.getAttribute("aria-expanded") === "true", SLUG, { timeout: 5000 });
      assert.equal(await p.evaluate(() => location.hash), "#/t/publier", "toujours sur Poster");
      assert.equal(await p.evaluate((x) => document.activeElement === document.querySelector(`.ta-ligne[data-slug="${x}"] .ta-ligne-tete`), SLUG), true, "le focus sur la ligne");
      // Revenu d'une autre page : replié.
      await p.evaluate(() => { location.hash = "#/t/galerie"; });
      await p.waitForTimeout(300);
      await p.evaluate(() => { location.hash = "#/t/publier"; });
      await tete.waitFor({ timeout: 10000 });
      assert.equal(await tete.getAttribute("aria-expanded"), "false");
      // Les chiffres arrivés (verdict) : la ligne dit « Résultat prêt » et la gagnante, les mini-barres montrent la part
      // qui reste (la meneuse à part), et le détail montre ses barres.
      const d = fixture("essais-verdict-net.json");
      m.json(`depot/publications/essais/${SLUG}.json`, d);
      await p.evaluate(() => window.studio.recharger());
      await p.waitForFunction((x) => /Résultat prêt/.test(document.querySelector(`.ta-ligne[data-slug="${x}"] .ta-ligne-tete`)?.innerText || ""), SLUG, { timeout: 30000 });
      assert.match((await tete.innerText()).replace(/\s+/g, " "), /Résultat prêt V3 gagne/);
      assert.equal(await tete.locator(".ta-mb.ta-mb-chiffre").count(), 5);
      assert.equal(await tete.locator(".ta-mb.ta-mb-tete").getAttribute("data-version"), "v3");
      await tete.click();
      assert.equal(await p.locator(`#ta-detail-${SLUG} .ta-barre`).count(), 5, "les barres avec les chiffres");
      await capture(p, `${moteur}-bandeau-resultat.png`);
      assert.deepEqual(erreurs, []);
    } finally { await b.close(); testProgramme(false); }
  });

  test(`${moteur} : sans l'interface braise (Romain, témoin), le fichier garde son nom « Vidéo montée » et son téléchargement d'avant`, { skip: sauter, timeout: 60000 }, async () => {
    const port = await new Promise((r) => { const x = http.createServer(); x.listen(0, "127.0.0.1", () => { const q = x.address().port; x.close(() => r(q)); }); });
    const t = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "temoin", STUDIO_SANS_FINDER: "1", STUDIO_PORT: String(port) }, silencieux: true });
    const b = moteur === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: CHROME, args: ["--mute-audio"] });
    try {
      const p = await (await b.newContext({ viewport: { width: 1512, height: 950 } })).newPage();
      await p.goto(`http://127.0.0.1:${t.config.port}/?t=${t.jeton}#/d/${SLUG}/video`);
      await p.waitForSelector("video.video-seule", { timeout: 20000 });
      const texte = await p.innerText("body");
      assert.ok(texte.includes("Vidéo montée") && !texte.includes("Vidéo finale"), "nom d'avant");
      assert.equal(await p.locator(".vf-version").count(), 0, "pas de versions chez le témoin");
      assert.ok(await p.locator(".telechargement button", { hasText: "Télécharger la vidéo" }).isVisible());
      await capture(p, `${moteur}-temoin-video-montee.png`);
    } finally { await b.close(); await t.arreter("fin"); }
  });
}
