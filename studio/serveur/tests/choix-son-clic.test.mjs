// Le son d'Instagram au récapitulatif (studio de Yoan, 10/12/2026), cliqué dans un vrai Chrome sans fenêtre : sons
// tendances, recherche, lien collé (bon, faux, son introuvable), compte sans Facebook, volumes, aperçu, son plus court
// que la vidéo, puis ce que la page envoie au clic sur « Programmer » et ce que l'outil reçoit (simulation seulement).
// Le mélange de l'aperçu est MESURÉ : la fonction de mélange de la page (son-instagram.js) rendue hors ligne par Web
// Audio sur la vraie voix de la vidéo montée et le vrai extrait servi par le studio, amplitude de chaque piste lue à sa
// fréquence. Outils du dépôt remplacés par un faux qui note ses appels ; l'extrait vient d'un serveur local du test.
// Sans Chrome ou sans ffmpeg sur la machine : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
// La page d'avant (calendrier avec tiroir, récapitulatif en panneau) : l'interface « braise » a ses propres parcours.
process.env.STUDIO_INTERFACE = "avant";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FFMPEG = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((f) => fs.existsSync(f));
const SAUTER = !fs.existsSync(CHROME) ? "pas de Chrome" : !FFMPEG ? "pas de ffmpeg" : false;

// Le faux zernio.py : les deux lectures de sons (d'après FAUX_SONS), verifier et publier en simulation (la requête du
// post montrée avec audioConfiguration, comme le vrai).
const FAUX = String.raw`#!/usr/bin/env python3
import json, os, sys
outil = os.path.basename(sys.argv[0])
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": outil, "argv": sys.argv[1:], "ecriture": [k for k in os.environ if k.startswith("ZERNIO_ECRITURE")]}) + "\n")
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
sons = json.load(open(os.environ["FAUX_SONS"]))
def propre(x):
    return {"id": x["audioId"], "titre": x["title"], "type": x["audioType"], "duree_ms": x["durationInMs"], "artiste": x.get("displayArtist"),
            "compte": x.get("igUsername"), "pochette": None, "extrait": x["downloadUrl"]}
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd in ("sons", "son"):
    if sons.get("facebook"):
        print(json.dumps({"erreur": "FACEBOOK", "detail": "x"})); sys.exit(1)
    if cmd == "sons":
        q = next((x[4:] for x in sys.argv if x.startswith("--q=")), "").lower()
        print(json.dumps({"sons": [propre(x) for x in sons["audio"] if q in x["title"].lower()]}))
    else:
        x = [y for y in sons["audio"] if y["audioId"] == sys.argv[2]]
        if not x:
            print(json.dumps({"erreur": "INDISPONIBLE", "detail": "400 not found"})); sys.exit(1)
        print(json.dumps({"son": propre(x[0])}))
elif outil == "zernio.py" and cmd in ("verifier", "publier"):
    slug = sys.argv[2]
    leg = "La légende de %s." % slug
    print("CONTENU %s (reel) sur @ia.yoan" % slug)
    print("LEGENDE (contenus/%s/script.md, %d caractères) :" % (slug, len(leg)))
    print(leg)
    print("MOT aucun")
    if cmd == "verifier":
        print("OK prêt")
    else:
        ig = {"platform": "instagram", "accountId": "x"}
        if "--son" in sys.argv:
            a = lambda k: sys.argv[sys.argv.index(k) + 1]
            ig["platformSpecificData"] = {"audioConfiguration": {"audioId": a("--son"), "audioVolume": int(a("--son-volume")), "videoVolume": int(a("--voix-volume"))}}
        print("REQUETE 3-post POST https://zernio.com/api/v1/posts")
        print(json.dumps({"content": leg, "platforms": [ig]}, indent=2, ensure_ascii=False))
        print("SIMULATION_OK")
else:
    print("BLOQUE INCONNU")
    sys.exit(2)
`;

let m, s, port, journal, chrome, cdp, sonsF, local;
const nettoyages = [];
const SR = 48000;

function libre() {
  return new Promise((r) => { const x = http.createServer(); x.listen(0, "127.0.0.1", () => { const p = x.address().port; x.close(() => r(p)); }); });
}

async function ouvrirCdp(portC) {
  let cible = null;
  for (let i = 0; i < 100 && !cible; i++) {
    try { cible = await (await fetch(`http://127.0.0.1:${portC}/json/new?about:blank`, { method: "PUT" })).json(); }
    catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  if (!cible) throw new Error("Chrome ne répond pas");
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  let n = 0; const att = new Map(); const erreurs = [];
  ws.onmessage = (e) => {
    const x = JSON.parse(e.data);
    if (x.id && att.has(x.id)) { att.get(x.id)(x); att.delete(x.id); }
    if (x.method === "Runtime.exceptionThrown") erreurs.push(x.params.exceptionDetails.exception?.description || x.params.exceptionDetails.text);
  };
  await new Promise((r) => (ws.onopen = r));
  const env = (method, params = {}) => new Promise((r) => { const id = ++n; att.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await env("Runtime.enable"); await env("Page.enable");
  await env("Emulation.setDeviceMetricsOverride", { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
  const js = async (x) => {
    const r = await env("Runtime.evaluate", { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "js");
    return r.result?.result?.value;
  };
  const attendre = async (x, ms = 20000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { if (await js(x)) return true; await new Promise((r) => setTimeout(r, 150)); }
    throw new Error(`attente : ${x}`);
  };
  return { env, js, attendre, erreurs, fermer: () => ws.close() };
}

const appels = () => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const ESPION = `window.__requetes = []; const f0 = window.fetch; window.fetch = (u, o = {}) => { try { window.__requetes.push({ url: String(u), corps: o.body ? JSON.parse(o.body) : null }); } catch {} return f0(u, o); };`;
const ffmpeg = (args) => assert.equal(spawnSync(FFMPEG, ["-v", "error", ...args, "-y"], { stdio: "ignore" }).status, 0, `ffmpeg ${args.join(" ")}`);
const ecrireSons = (o = {}) => fs.writeFileSync(sonsF, JSON.stringify({ audio: [
  { audioId: "322565551554019", title: "Deck The Halls (Jazz)", audioType: "music", durationInMs: 3000, displayArtist: "Global Genius", downloadUrl: `${local}/court.m4a` },
  { audioId: "29681284078172916", title: "Audio d’origine", audioType: "original_sound", durationInMs: 20000, igUsername: "un_espaceatoi", downloadUrl: `${local}/long.m4a` },
], ...o }));

before(async () => {
  if (SAUTER) return;
  m = monde();
  journal = path.join(m.racine, "outils.jsonl");
  sonsF = path.join(m.racine, "sons.json");
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: journal, FAUX_DEPOT: m.depot, FAUX_SONS: sonsF });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  // La voix : une sinusoïde à 440 Hz sous 6 s de vidéo ; les sons : 880 Hz, 3 s et 20 s (amplitude 1/16 pour les deux :
  // celle du générateur de ffmpeg, 1/8, divisée par deux).
  m.contenu("reel-a", { titre: "Tes retours clients", format: "reel" });
  m.ecrire("depot/contenus/reel-a/script.md", "# Tes retours clients\n\n## Légende\nLa légende de reel-a.\n");
  const video = path.join(m.media, "reel-a", "face", "rush-monte.mp4");
  fs.mkdirSync(path.dirname(video), { recursive: true });
  ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=108x192:d=6:r=10", "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=${SR}:duration=6`,
    "-filter:a", "volume=0.5", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", video]);
  const sonsDir = path.join(m.racine, "extraits");
  fs.mkdirSync(sonsDir);
  for (const [n, d] of [["court", 3], ["long", 20]]) {
    ffmpeg(["-f", "lavfi", "-i", `sine=frequency=880:sample_rate=${SR}:duration=${d}`, "-filter:a", "volume=0.5", "-c:a", "aac", "-b:a", "192k", "-f", "mp4", path.join(sonsDir, `${n}.m4a`)]);
  }
  const srv = http.createServer((req, res) => {
    const f = path.join(sonsDir, path.basename(req.url));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": "audio/mp4" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  local = `http://127.0.0.1:${srv.address().port}`;
  nettoyages.push(() => new Promise((r) => srv.close(r)));
  ecrireSons();
  s = await demarrer({ env: m.env, silencieux: true });
  port = s.config.port;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-son-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "about:blank"], { detached: true, stdio: "ignore" });
  nettoyages.push(async () => {
    const fini = new Promise((r) => { chrome.once("exit", r); setTimeout(r, 5000); });
    try { process.kill(-chrome.pid, "SIGKILL"); } catch { /* déjà fini */ }
    await fini;
    fs.rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  cdp = await ouvrirCdp(portC);
  await cdp.env("Page.addScriptToEvaluateOnNewDocument", { source: ESPION });
  await cdp.env("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
});

after(async () => {
  cdp?.fermer();
  await s?.arreter("fin");
  for (const f of nettoyages.reverse()) await f();
  m?.nettoyer();
});

// Le panneau de « Poster » ouvert sur reel-a, Instagram coché, le bloc Son à l'écran.
async function preparer() {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${port}/?t=${s.jeton}#/t/publier` });
  await cdp.attendre(`return document.querySelector(".pc-poster") && document.querySelector('.pc-pret[data-slug="reel-a"]')`);
  await cdp.js(`document.querySelector(".pc-poster").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-choix-reel-a")`);
  await cdp.js(`document.getElementById("pc-choix-reel-a").click(); document.querySelector(".pc-regler").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".pc-item .rson") && [...document.querySelectorAll(".recap-boutons button")].some((b) => !b.hidden)`);
  await cdp.js(`document.querySelector(".pc-item .rp-plateformes input").click(); window.__requetes.length = 0; return 1;`);
}
const texte = (sel) => cdp.js(`const n = document.querySelector(${JSON.stringify(sel)}); return n && !n.closest("[hidden]") ? n.innerText : null`);

test("sans son choisi : « Aucun son », rien n'est lu chez Instagram tant qu'on n'ouvre pas, rien ne part en plus", { skip: SAUTER }, async () => {
  await preparer();
  assert.match(await texte(".rson-etat"), /Aucun son : ta vidéo part avec son propre son\./);
  assert.ok(appels().every((a) => a.argv[0] !== "sons" && a.argv[0] !== "son"), "aucune lecture de son à l'ouverture");
  const n = appels().length;
  await cdp.js(`[...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden).click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`, 30000);
  const corps = await cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/publication/confirmer")).pop().corps`);
  assert.equal(corps.sons, undefined, "pas de champ « sons » sans son");
  const pub = appels().slice(n).find((a) => a.argv[0] === "publier");
  assert.ok(!pub.argv.includes("--son"));
  assert.doesNotMatch(await texte(".recap-resultats"), /Son sur Instagram/);
  assert.deepEqual(cdp.erreurs, []);
});

test("tendances, recherche, lien collé, son plus court que la vidéo, volumes ; au clic le son part avec ses volumes", { skip: SAUTER }, async () => {
  await preparer();
  await cdp.js(`document.querySelector(".rson-etat button").click(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".rson-item").length === 2`);
  assert.match(await texte(".rson-panneau .rson-note"), /Les sons qui montent sur Instagram en ce moment\./);
  assert.deepEqual(await cdp.js(`return [...document.querySelectorAll(".rson-item")].map((x) => x.innerText.replace(/\\s+/g, " ").trim())`),
    ["Deck The Halls (Jazz) Global Genius · 3 s Choisir", "Audio d’origine @un_espaceatoi · 20 s Choisir"]);
  // Recherche.
  await cdp.js(`const i = document.querySelector(".rson-recherche"); i.value = "deck"; i.form.requestSubmit(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".rson-item").length === 1`);
  assert.match(await texte(".rson-panneau .rson-note"), /1 son trouvé pour « deck »\./);
  // Lien : faux, puis introuvable, puis bon.
  await cdp.js(`document.querySelectorAll(".rson-onglet")[1].click(); const i = document.querySelector(".rson-lien"); i.value = "https://www.instagram.com/reel/DAbc/"; i.form.requestSubmit(); return 1;`);
  assert.match(await texte(".rson-erreur"), /Je ne reconnais pas ce lien/);
  await cdp.js(`const i = document.querySelector(".rson-lien"); i.value = "https://www.instagram.com/reels/audio/99999999999/"; i.form.requestSubmit(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".rson-erreur").hidden && /pas disponible/.test(document.querySelector(".rson-erreur").innerText)`);
  await cdp.js(`const i = document.querySelector(".rson-lien"); i.value = "https://www.instagram.com/reel/audio/322565551554019/?igsh=abc"; i.form.requestSubmit(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".rson-reglages").hidden`);
  assert.match(await texte(".rson-choisi"), /Deck The Halls \(Jazz\) · Global Genius · 3 s/);
  // Le son (3 s) est plus court que la vidéo (6 s) : dit sous l'aperçu.
  await cdp.attendre(`return document.querySelector(".rson-longueur").innerText.length > 0`);
  assert.match(await texte(".rson-longueur"), /^Le son dure 3 s, ta vidéo 6 s\. Dans l'aperçu, il s'arrête à 3 s .*Instagram ne dit pas s'il le répète\.$/);
  // Volumes par défaut, puis retouchés.
  assert.deepEqual(await cdp.js(`return [...document.querySelectorAll(".rson-curseur")].map((x) => x.value)`), ["25", "100"]);
  await cdp.js(`const [a, b] = document.querySelectorAll(".rson-curseur"); a.value = "30"; a.dispatchEvent(new Event("input", { bubbles: true })); b.value = "80"; b.dispatchEvent(new Event("input", { bubbles: true })); return 1;`);
  assert.deepEqual(await cdp.js(`return [...document.querySelectorAll(".rson-valeur")].map((x) => x.textContent)`), ["30", "80"]);
  // L'aperçu se lance (mélange branché) puis s'arrête.
  await cdp.js(`[...document.querySelectorAll(".rson-ecouter button")][0].click(); return 1;`);
  await cdp.attendre(`return /Arrêter/.test(document.querySelector(".rson-ecouter button").innerText)`);
  await cdp.attendre(`return document.querySelector(".rson-video").currentTime > 0.3`);
  await cdp.js(`document.querySelector(".rson-ecouter button").click(); return 1;`);
  await cdp.attendre(`return /Écouter avec le son/.test(document.querySelector(".rson-ecouter button").innerText)`);
  // La tête du contenu et la liste « où et quand » disent le son.
  assert.match(await cdp.js(`return document.querySelector(".pc-item-resume").innerText`), /son « Deck The Halls \(Jazz\) »/);
  // Au clic : le son et ses volumes partent, l'outil les reçoit, le résultat les dit.
  const n = appels().length;
  await cdp.js(`[...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden).click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`, 30000);
  const corps = await cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/publication/confirmer")).pop().corps`);
  assert.deepEqual(corps.sons, { "reel-a": { id: "322565551554019", son_volume: 30, voix_volume: 80, titre: "Deck The Halls (Jazz)" } });
  const apres = appels().slice(n);
  assert.ok(apres.some((a) => a.argv[0] === "son" && a.argv[1] === "322565551554019"), "relu juste avant");
  const pub = apres.find((a) => a.argv[0] === "publier");
  const arg = (k) => pub.argv[pub.argv.indexOf(k) + 1];
  assert.deepEqual([arg("--son"), arg("--son-volume"), arg("--voix-volume")], ["322565551554019", "30", "80"]);
  assert.ok(!pub.argv.includes("--envoyer") && !pub.ecriture.length, "simulation");
  const res = await texte(".recap-resultats");
  assert.match(res, /Sur Instagram, le son « Deck The Halls \(Jazz\) » serait en fond \(son à 30, ta voix à 80\)\./);
  assert.match(res, /Son sur Instagram\s+« Deck The Halls \(Jazz\) » : son à 30, ta voix à 80/);
  assert.deepEqual(cdp.erreurs, []);
});

test("mélange de l'aperçu mesuré : gains linéaires, son coupé à sa fin, voix et son partis ensemble", { skip: SAUTER }, async (t) => {
  await preparer();
  const r = await cdp.js(`
    const M = await import("/app/son-instagram.js");
    const prendre = async (u) => { const x = await fetch(u); if (!x.ok) throw new Error(u + " " + x.status); return x.arrayBuffer(); };
    const tmp = new OfflineAudioContext(1, ${SR}, ${SR});
    const voix = await tmp.decodeAudioData(await prendre(document.querySelector(".rson-video, .recap-video").src));
    const son = await tmp.decodeAudioData(await prendre("/api/sons/322565551554019/extrait"));
    // Amplitude d'une fréquence sur une fenêtre (Goertzel), en secondes.
    const amp = (d, f, t0, t1) => { const a = Math.round(t0 * ${SR}), b = Math.round(t1 * ${SR}); const w = 2 * Math.PI * f / ${SR}; let re = 0, im = 0;
      for (let i = a; i < b; i++) { re += d[i] * Math.cos(w * i); im -= d[i] * Math.sin(w * i); } return 2 * Math.hypot(re, im) / (b - a); };
    const rendre = async (sv, vv) => {
      const ctx = new OfflineAudioContext(1, ${SR} * 5, ${SR});
      const v = ctx.createBufferSource(); v.buffer = voix;
      M.brancherMelange(ctx, { voix: v, son, sonVolume: sv, voixVolume: vv, depart: 0 });
      v.start(0);
      const d = (await ctx.startRendering()).getChannelData(0);
      return { voix: amp(d, 440, 1, 2), son: amp(d, 880, 1, 2), sonApres: amp(d, 880, 3.5, 4.5), voixApres: amp(d, 440, 3.5, 4.5) };
    };
    const ref = { voix: amp(voix.getChannelData(0), 440, 1, 2), son: amp(son.getChannelData(0), 880, 1, 2), dureeSon: son.duration };
    return { ref, a: await rendre(30, 80), b: await rendre(100, 0), c: await rendre(0, 100) };`);
  t.diagnostic(`mesures ${JSON.stringify(r)}`);
  const pres = (x, y) => Math.abs(x - y) <= 0.01 * y;
  assert.ok(Math.abs(r.ref.voix - 1 / 16) < 0.005 && Math.abs(r.ref.son - 1 / 16) < 0.005, JSON.stringify(r.ref));
  const muet = 0.01 / 16;
  assert.ok(Math.abs(r.ref.dureeSon - 3) < 0.1, `extrait de 3 s servi par le studio : ${r.ref.dureeSon}`);
  // Son à 30, voix à 80 : chaque piste à volume/100 de son niveau d'origine.
  assert.ok(pres(r.a.voix, 0.8 * r.ref.voix), `voix ${r.a.voix} attendu ${0.8 * r.ref.voix}`);
  assert.ok(pres(r.a.son, 0.3 * r.ref.son), `son ${r.a.son} attendu ${0.3 * r.ref.son}`);
  // Après la fin du son (3 s) : plus de son, la voix continue.
  assert.ok(r.a.sonApres < muet, `son après sa fin : ${r.a.sonApres}`);
  assert.ok(pres(r.a.voixApres, 0.8 * r.ref.voix), `voix après la fin du son : ${r.a.voixApres}`);
  // Les extrêmes : voix à 0 = muette ; son à 0 = muet.
  assert.ok(r.b.voix < muet && pres(r.b.son, r.ref.son), JSON.stringify(r.b));
  assert.ok(r.c.son < muet && pres(r.c.voix, r.ref.voix), JSON.stringify(r.c));
});

test("compte connecté sans Facebook : la phrase de reconnexion, sans code ni nom d'outil", { skip: SAUTER }, async () => {
  ecrireSons({ facebook: true });
  try {
    await preparer();
    await cdp.js(`document.querySelector(".rson-etat button").click(); return 1;`);
    await cdp.attendre(`return !document.querySelector(".rson-erreur").hidden`);
    const t = await texte(".rson-erreur");
    assert.match(t, /^Reconnecte ton compte Instagram par Facebook pour choisir un son/);
    assert.doesNotMatch(t, /Zernio|API|audio|instagram_audio/i);
  } finally { ecrireSons(); }
});

test("extrait : servi seulement depuis les serveurs de médias d'Instagram (ou local en test), jamais d'ailleurs", { skip: SAUTER }, async () => {
  const base = JSON.parse(fs.readFileSync(sonsF, "utf8"));
  ecrireSons({ audio: [{ ...base.audio[0], audioId: "55555555555", downloadUrl: "https://exemple.invalid/x.m4a" }] });
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/sons/55555555555/extrait`, { headers: { Cookie: `studio=${s.jeton}` } });
    assert.equal(r.status, 404);
    assert.match((await r.json()).message, /n'est pas disponible sur Instagram/);
    const ok = await fetch(`http://127.0.0.1:${port}/api/sons/abc/extrait`, { headers: { Cookie: `studio=${s.jeton}` } });
    assert.equal(ok.status, 400);
  } finally { ecrireSons(); }
});
