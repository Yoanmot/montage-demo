// La miniature d'une vidéo YouTube (studio de Yoan, 11/12/2026) : fichier « Miniature » du dossier d'une vidéo YouTube
// chez un client qui a le réglage « miniature » (Yoan), jamais pour un reel ni chez le témoin ou Romain. Son état se lit sur
// le disque (aucune, en fabrication, prête, à refaire après un enregistrement dans Blender), ses versions aussi ; le
// studio revient à une version, ouvre le fichier dans Blender et refait l'image tout seul quand Yoan l'enregistre.
// L'outil du dépôt (outils/miniature.py) est remplacé par un faux qui note ses appels ; Blender par un chemin de test.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { monde, attendreQue } from "./aide.mjs";
import { construireCartes, detail } from "../lecture.mjs";
import { chargerClient } from "../client.mjs";
import { etatMiniature, blenderPresent } from "../miniature.mjs";
import { refusCommuns, reglagesChat } from "../reglages.mjs";

const YT = "sept-contenus-un-apres-midi";
const REEL = "un-reel-ordinaire";
const LOCAL = { actions: [], actives: [], maintenant: new Date() };
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

// Une image PNG de 1 x 1 (le contenu ne compte pas pour le studio).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

// Le faux outils/miniature.py : rendre (nouvelle version, image courante, heure du .blend rendu), revenir, note ses appels.
const FAUX = String.raw`#!/usr/bin/env python3
import json, os, shutil, sys, glob
a = sys.argv[1:]
with open(os.environ["FAUX_MINI_LOG"], "a") as f:
    f.write(json.dumps({"argv": a, "blender": os.environ.get("MINIATURE_BLENDER")}) + "\n")
cmd, slug = a[0], a[1]
media = a[a.index("--media") + 1]
d = os.path.join(media, slug, "miniature")
if os.environ.get("FAUX_MINI_ECHEC"):
    print("BLOQUE BLENDER Blender a échoué"); sys.exit(2)
def ms(p):
    return os.stat(p).st_mtime_ns // 1000000
def ecrire(p, data):
    with open(p, "w") as f: json.dump(data, f)
if cmd == "rendre":
    n = len(glob.glob(os.path.join(d, "versions", "*.png"))) + 1
    os.makedirs(os.path.join(d, "versions"), exist_ok=True)
    shutil.copy(os.environ["FAUX_MINI_PNG"], os.path.join(d, "versions", "%03d.png" % n))
    ecrire(os.path.join(d, "versions", "%03d.json" % n), {"version": n, "par": a[a.index("--par") + 1], "le": "2026-12-11T21:00:00+01:00"})
    shutil.copy(os.environ["FAUX_MINI_PNG"], os.path.join(d, "miniature.png"))
    ecrire(os.path.join(d, "courante.json"), {"version": n, "blend_ms": ms(os.path.join(d, "miniature.blend"))})
    print("OK rendue version=%d" % n)
elif cmd == "revenir":
    v = int(a[2])
    src = os.path.join(d, "versions", "%03d.png" % v)
    if not os.path.exists(src):
        print("BLOQUE VERSION pas de version"); sys.exit(2)
    shutil.copy(src, os.path.join(d, "miniature.png"))
    ecrire(os.path.join(d, "courante.json"), {"version": v, "blend_ms": ms(os.path.join(d, "miniature.blend"))})
    print("OK revenue version=%d" % v)
else:
    print("BLOQUE COMMANDE"); sys.exit(2)
`;

function requete(port, cookie, methode, chemin, json) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}),
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

// Une miniature déjà faite : .blend, image, versions 1 et 2, la 2 affichée.
function miniatureFaite(m, slug = YT) {
  const d = path.join(m.media, slug, "miniature");
  fs.mkdirSync(path.join(d, "versions"), { recursive: true });
  fs.writeFileSync(path.join(d, "miniature.blend"), "blend");
  const passe = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(d, "miniature.blend"), passe, passe);
  for (const v of [1, 2]) {
    fs.writeFileSync(path.join(d, "versions", `00${v}.png`), PNG);
    fs.writeFileSync(path.join(d, "versions", `00${v}.json`), JSON.stringify({ version: v, par: v === 1 ? "chat" : "blender", le: "2026-12-11T20:00:00+01:00", note: "premier jet" }));
  }
  fs.writeFileSync(path.join(d, "miniature.png"), PNG);
  fs.writeFileSync(path.join(d, "courante.json"), JSON.stringify({ version: 2, blend_ms: Math.floor(fs.statSync(path.join(d, "miniature.blend")).mtimeMs) }));
  return d;
}

function mondeYoan() {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.contenu(YT, { format: "youtube", titre: "Sept contenus en un après-midi" });
  m.contenu(REEL, { titre: "Un reel" });
  return m;
}

// ---------------------------------------------------------------- lecture (sans serveur)

test("le fichier « Miniature » n'existe que pour une vidéo YouTube chez un client qui a le réglage", () => {
  const m = mondeYoan();
  const yoan = { ...m.config, client: chargerClient({ id: "yoan" }) };
  const par = (cs, slug) => cs.find((c) => c.slug === slug);
  let cs = construireCartes(yoan, LOCAL);
  assert.ok(par(cs, YT).fichiers.includes("miniature"), "vidéo YouTube : Miniature, même avant qu'elle existe");
  assert.equal(par(cs, YT).miniature, "aucune");
  assert.ok(!par(cs, REEL).fichiers.includes("miniature"), "un reel n'a pas de miniature");
  for (const id of ["temoin", "romain", "romain-test"]) {
    assert.notEqual(chargerClient({ id }).miniature, true, `${id} : pas de réglage`);
    cs = construireCartes({ ...m.config, client: chargerClient({ id }) }, LOCAL);
    assert.ok(!par(cs, YT).fichiers.includes("miniature"), `${id} : pas de Miniature`);
    assert.equal(par(cs, YT).miniature, undefined);
  }
  assert.equal(chargerClient({ id: "yoan" }).miniature, true);
});

test("état lu sur le disque : prête avec ses versions, à refaire après Blender, en fabrication sous verrou vivant", () => {
  const m = mondeYoan();
  const yoan = { ...m.config, client: chargerClient({ id: "yoan" }) };
  const d = miniatureFaite(m);
  let e = etatMiniature(yoan, YT);
  assert.equal(e.etat, "prete");
  assert.equal(e.en_cours, false);
  assert.equal(e.version, 2);
  assert.deepEqual(e.versions.map((v) => [v.version, v.par, v.courante]), [[1, "chat", false], [2, "blender", true]]);
  assert.match(e.image_url, new RegExp(`^/api/media/${YT}/miniature/miniature\\.png\\?v=\\d+$`));
  assert.match(e.versions[0].url, new RegExp(`^/api/media/${YT}/miniature/versions/001\\.png\\?v=\\d+$`));
  assert.equal(e.trop_lourde, undefined);
  // Yoan enregistre dans Blender : le .blend est plus récent que l'image courante.
  fs.writeFileSync(path.join(d, "miniature.blend"), "blend retouché");
  e = etatMiniature(yoan, YT);
  assert.equal(e.etat, "a_mettre_a_jour");
  assert.equal(construireCartes(yoan, LOCAL).find((c) => c.slug === YT).miniature, "a_mettre_a_jour");
  // Un travail tient le verrou (PID vivant) : « en fabrication » ; un verrou mort ne compte pas.
  fs.writeFileSync(path.join(d, ".verrou"), JSON.stringify({ pid: process.pid }));
  assert.equal(etatMiniature(yoan, YT).en_cours, true);
  assert.equal(construireCartes(yoan, LOCAL).find((c) => c.slug === YT).miniature, "en_cours");
  fs.writeFileSync(path.join(d, ".verrou"), JSON.stringify({ pid: 999999 }));
  assert.equal(etatMiniature(yoan, YT).en_cours, false);
  // Le détail porte la miniature ; une image de plus de 2 Mo est signalée.
  fs.writeFileSync(path.join(d, "miniature.png"), Buffer.alloc(2 * 1024 * 1024 + 10));
  const det = detail(yoan, YT, LOCAL);
  assert.equal(det.miniature.trop_lourde, true);
  assert.equal(detail(yoan, REEL, LOCAL).miniature, undefined);
});

test("Blender présent ou absent (réglable pour les tests), et le head of content peut écrire la miniature et lancer Blender", () => {
  const avant = process.env.STUDIO_BLENDER;
  try {
    process.env.STUDIO_BLENDER = "absent";
    assert.equal(blenderPresent(), false);
    process.env.STUDIO_BLENDER = process.execPath;
    assert.equal(blenderPresent(), true);
  } finally {
    if (avant === undefined) delete process.env.STUDIO_BLENDER; else process.env.STUDIO_BLENDER = avant;
  }
  const m = mondeYoan();
  const yoan = { ...m.config, client: chargerClient({ id: "yoan" }) };
  const r = reglagesChat(`${YT}:hoc`, yoan);
  const permis = r.args[r.args.indexOf("--allowedTools") + 1].split(" ");
  assert.ok(permis.includes("Bash"), "Blender se lance par une commande");
  assert.ok(permis.includes(`Write(//${m.media.replace(/^\/+/, "")}/**)`), "écriture dans le dossier des médias (miniature/)");
  assert.equal(r.env.STUDIO_MEDIA, m.media);
  assert.equal(r.cwd, m.depot, "le dépôt du head of content : ses skills (.claude/skills/miniature) se chargent");
  const refus = refusCommuns(yoan.client, yoan);
  // Seul refus permis sur la miniature : la reposer sur YouTube (zernio.py miniature --envoyer), que seul un clic donne.
  assert.ok(!refus.some((x) => /blender|miniature/i.test(x) && !/zernio\.py miniature\*--envoyer/.test(x)), "aucun refus ne vise Blender ni la fabrication de la miniature");
  assert.ok(refus.includes(`Edit(//${m.depot.replace(/^\/+/, "")}/outils/**)`), "l'outil de la miniature reste protégé");
});

// ---------------------------------------------------------------- serveur

async function studioYoan({ blender = process.execPath, echec = false } = {}) {
  const m = mondeYoan();
  const log = path.join(m.racine, "faux-mini.jsonl");
  const png = path.join(m.racine, "rendu.png");
  fs.writeFileSync(png, PNG);
  fs.mkdirSync(path.join(m.depot, "outils"), { recursive: true });
  fs.writeFileSync(path.join(m.depot, "outils", "miniature.py"), FAUX, { mode: 0o755 });
  const ouvert = path.join(m.racine, "ouvert.txt");
  const ouvrir = m.ecrire("ouvrir.sh", `#!/bin/sh\necho "$@" >> "${ouvert}"\n`);
  fs.chmodSync(ouvrir, 0o755);
  // Le serveur et l'outil qu'il lance lisent process.env (leçon du 2026-12-06).
  Object.assign(process.env, { FAUX_MINI_LOG: log, FAUX_MINI_PNG: png, STUDIO_BLENDER: blender, STUDIO_OUVRIR: ouvrir });
  if (echec) process.env.FAUX_MINI_ECHEC = "1"; else delete process.env.FAUX_MINI_ECHEC;
  const { demarrer } = await import("../studio.mjs");
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: "yoan" }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); for (const k of ["FAUX_MINI_LOG", "FAUX_MINI_PNG", "STUDIO_BLENDER", "STUDIO_OUVRIR", "FAUX_MINI_ECHEC"]) delete process.env[k]; });
  const appels = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { m, s, api: (methode, chemin, json) => requete(port, cookie, methode, chemin, json), appels, ouvert };
}

test("serveur : revenir à une version, ouvrir dans Blender, refaire l'image ; refus pour un reel et sans Blender", async () => {
  const { m, api, appels, ouvert } = await studioYoan();
  const d = miniatureFaite(m);
  let r = await api("GET", `/api/cartes/${YT}`);
  assert.equal(r.statut, 200);
  assert.equal(r.json.miniature.etat, "prete");
  assert.equal(r.json.miniature.blender, true);
  assert.ok(r.json.fichiers.includes("miniature"));
  r = await api("POST", `/api/cartes/${YT}/miniature/version`, { version: 1 });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.deepEqual(appels().at(-1).argv, ["revenir", YT, "1", "--media", m.media]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, "courante.json"), "utf8")).version, 1);
  r = await api("POST", `/api/cartes/${YT}/miniature/version`, { version: 7 });
  assert.equal(r.statut, 409);
  assert.equal(r.json.message, "Je ne trouve plus cette version.");
  r = await api("POST", `/api/cartes/${YT}/miniature/version`, { version: "x" });
  assert.equal(r.statut, 400);
  r = await api("POST", `/api/cartes/${YT}/miniature/blender`, {});
  assert.equal(r.statut, 200);
  assert.equal(fs.readFileSync(ouvert, "utf8").trim(), `-a Blender ${path.join(d, "miniature.blend")}`);
  r = await api("POST", `/api/cartes/${YT}/miniature/rendre`, {});
  assert.equal(r.statut, 200);
  assert.deepEqual(appels().at(-1).argv, ["rendre", YT, "--par", "studio", "--media", m.media]);
  assert.equal(appels().at(-1).blender, process.execPath, "le Blender du studio est passé à l'outil");
  r = await api("POST", `/api/cartes/${REEL}/miniature/rendre`, {});
  assert.equal(r.statut, 404);
  process.env.STUDIO_BLENDER = "absent";
  r = await api("POST", `/api/cartes/${YT}/miniature/blender`, {});
  assert.equal(r.statut, 503);
  assert.equal(r.json.message, "Blender n'est pas installé sur ce Mac.");
  r = await api("GET", `/api/cartes/${YT}`);
  assert.equal(r.json.miniature.blender, false);
});

test("serveur : enregistrée dans Blender, l'image se refait seule, une seule fois par enregistrement", async () => {
  const { m, api, appels } = await studioYoan();
  const d = miniatureFaite(m);
  await api("GET", "/api/etat");
  assert.equal(appels().length, 0, "rien à refaire");
  fs.writeFileSync(path.join(d, "miniature.blend"), "retouché à la main");
  const passe = new Date(Date.now() - 3000);
  fs.utimesSync(path.join(d, "miniature.blend"), passe, passe);
  await api("GET", "/api/etat");
  await attendreQue(() => appels().some((x) => x.argv[0] === "rendre"), { delaiMs: 8000 });
  assert.deepEqual(appels()[0].argv, ["rendre", YT, "--par", "blender", "--media", m.media]);
  await attendreQue(async () => (await api("GET", `/api/cartes/${YT}`)).json.miniature.etat === "prete", { delaiMs: 8000 });
  const r = await api("GET", `/api/cartes/${YT}`);
  assert.equal(r.json.miniature.version, 3);
  await api("GET", "/api/etat");
  await new Promise((x) => setTimeout(x, 400));
  assert.equal(appels().filter((x) => x.argv[0] === "rendre").length, 1, "pas de deuxième rendu sans nouvel enregistrement");
});

test("serveur : un rendu automatique raté ne repart pas en boucle et se montre avec son message", async () => {
  const { m, api, appels } = await studioYoan({ echec: true });
  const d = miniatureFaite(m);
  fs.writeFileSync(path.join(d, "miniature.blend"), "retouché");
  const passe = new Date(Date.now() - 3000);
  fs.utimesSync(path.join(d, "miniature.blend"), passe, passe);
  await api("GET", "/api/etat");
  await attendreQue(() => appels().length === 1, { delaiMs: 8000 });
  await attendreQue(async () => Boolean((await api("GET", `/api/cartes/${YT}`)).json.miniature.erreur), { delaiMs: 8000 });
  const r = await api("GET", `/api/cartes/${YT}`);
  assert.equal(r.json.miniature.etat, "a_mettre_a_jour");
  assert.match(r.json.miniature.erreur, /Blender n'a pas réussi/);
  const etat = await api("GET", "/api/etat");
  assert.equal(etat.json.cartes.find((c) => c.slug === YT).miniature, "erreur", "l'arborescence le dit");
  await api("GET", "/api/etat");
  await new Promise((x) => setTimeout(x, 400));
  assert.equal(appels().length, 1, "une seule tentative pour cet enregistrement");
});

test("aucun tiret long dans les textes de la miniature (serveur et interface)", () => {
  const TIRET = String.fromCharCode(0x2014);
  for (const f of ["../miniature.mjs", "../../interface/app/vue.js", "../../interface/app/arbre.js"]) {
    const t = fs.readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(!t.includes(TIRET), f);
  }
});
