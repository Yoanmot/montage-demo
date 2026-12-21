// L'entrée « Mindmap » d'un reel en écran partagé (studio de Yoan, 14/12/2026), cliquée dans un vrai Chrome sans fenêtre :
// l'entrée suit le brief dans l'arborescence (« Autres fichiers » n'est plus là pour mindmap.md seul), la page s'affiche dans
// un cadre isolé et son script tourne malgré la politique de sécurité, le cadre ne se recharge pas quand la vue se relit
// (déplacement et zoom gardés), puis la mindmap modifiée par le head of content arrive seule. Sans Chrome : sauté.
// STUDIO_CAPTURES=<dossier> : la capture de la vue y est écrite.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { monde } from "./aide.mjs";

const { demarrer } = await import("../studio.mjs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS_CHROME = !fs.existsSync(CHROME);
const CAPTURES = process.env.STUDIO_CAPTURES || null;
const nettoyages = [];
let chrome, cdp;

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
  await env("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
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
  const capture = async (nom) => {
    if (!CAPTURES) return;
    fs.mkdirSync(CAPTURES, { recursive: true });
    const r = await env("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(CAPTURES, `${nom}.png`), Buffer.from(r.result.data, "base64"));
  };
  return { env, js, attendre, capture, erreurs, fermer: () => ws.close() };
}

before(async () => {
  if (SANS_CHROME) return;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-mindmap-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
    // Le cadre isolé (bac à sable) vit sinon dans un processus à part, hors de l'arbre des cadres lu par le test.
    "--disable-features=IsolateSandboxedIframes", "about:blank"], { detached: true, stdio: "ignore" });
  nettoyages.push(async () => {
    const fini = new Promise((r) => { chrome.once("exit", r); setTimeout(r, 5000); });
    try { process.kill(-chrome.pid, "SIGKILL"); } catch { /* déjà fini */ }
    await fini;
    fs.rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  cdp = await ouvrirCdp(portC);
});

after(async () => {
  cdp?.fermer();
  for (const f of nettoyages.reverse()) await f();
});


// Le faux outil : la page au format de outils/mindmap.py (titre = 1re ligne de la source) ; le script commun marque la page.
const FAUX = String.raw`#!/usr/bin/env python3
import os, sys
slug = sys.argv[2]
sortie = sys.argv[sys.argv.index("--sortie") + 1]
src = open(os.path.join(os.environ["HOC_DEPOT"], "contenus", slug, "mindmap.md"), encoding="utf-8").read()
titre = src.split("\n")[0].lstrip("# ").strip()
open(sortie, "w", encoding="utf-8").write("""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Mindmap : %s</title>
<link rel="stylesheet" href="/assets/mindmap.css">
<script src="/assets/mindmap.js" defer></script>
</head>
<body class="mm">
<main class="mm-scene" id="scene"><h1 class="mm-titre-tableau">%s</h1></main>
</body>
</html>
""" % (titre, titre))
print("OK apercu %s : 1 étapes, 1 cartes" % slug)
`;

// Évalue dans le cadre de la mindmap (monde isolé : le DOM du cadre, pas ses variables).
async function dansLeCadre(expr) {
  const arbre = (await cdp.env("Page.getFrameTree")).result.frameTree;
  const cadre = (arbre.childFrames || [])[0]?.frame;
  if (!cadre) return null;
  const monde = await cdp.env("Page.createIsolatedWorld", { frameId: cadre.id, worldName: "test" });
  const r = await cdp.env("Runtime.evaluate", { expression: expr, contextId: monde.result.executionContextId, returnByValue: true });
  return r.result?.result?.value ?? null;
}
async function attendreCadre(expr, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await dansLeCadre(expr)) return true; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error(`attente dans le cadre : ${expr}`);
}

test("Mindmap : entrée, page isolée qui tourne, cadre gardé, mise à jour seule", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const m = monde();
  const texte = "# Où je mets l'IA\n\n## Texte complet\nDe l'idée au post.\n\n## Légende\nLégende\n";
  m.ecrire("depot/contenus/ou-je-mets-l-ia/script.md", texte);
  m.contenu("ou-je-mets-l-ia", { titre: "Où je mets l'IA", valide: m.valider("ou-je-mets-l-ia", texte) });
  m.ecrire("depot/contenus/ou-je-mets-l-ia/mindmap.md", "# De l'idée au post\n");
  m.ecrire("depot/outils/mindmap.py", FAUX);
  m.ecrire("depot/site/assets/mindmap.css", "html, body { margin: 0; height: 100%; background: #f4f2ec; } h1 { font: 600 40px/1.2 system-ui; padding: 40px; }\n");
  m.ecrire("depot/site/assets/mindmap.js", '(function () { document.documentElement.classList.add("mm-js"); document.body.dataset.pose = "oui"; })();\n');
  const s = await demarrer({ env: { ...m.env }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/ou-je-mets-l-ia/brief` });
  await cdp.attendre(`return document.querySelector('[data-nav="f:ou-je-mets-l-ia:mindmap"]')`);
  const noms = await cdp.js(`return [...document.querySelectorAll('[data-nav^="f:ou-je-mets-l-ia:"]')].map((n) => n.children[1].textContent.trim())`);
  assert.deepEqual(noms, ["Idée", "Brief", "Mindmap"]);
  // Le brief reste le fichier ouvert d'office ; un clic sur « Mindmap » l'ouvre.
  assert.ok(await cdp.js(`return document.querySelector('[data-nav="f:ou-je-mets-l-ia:brief"]').getAttribute("aria-selected") === "true"`));
  await cdp.js(`document.querySelector('[data-nav="f:ou-je-mets-l-ia:mindmap"]').click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".mmv-cadre iframe")`);
  const cadre = await cdp.js(`const f = document.querySelector(".mmv-cadre iframe"); window.__cadre = f; const r = f.getBoundingClientRect();
    return { sandbox: f.getAttribute("sandbox"), src: f.getAttribute("src"), l: Math.round(r.width), h: Math.round(r.height), intro: document.querySelector(".mmv .af-intro").textContent }`);
  assert.equal(cadre.sandbox, "allow-scripts");
  assert.match(cadre.src, /^\/api\/cartes\/ou-je-mets-l-ia\/mindmap\?v=[0-9a-f]{12}$/);
  assert.ok(Math.abs(cadre.l / cadre.h - 9 / 8) < 0.02, `format 9:8 (${cadre.l} x ${cadre.h})`);
  assert.match(cadre.intro, /^Ta mindmap telle qu'elle sera filmée\./);
  // Le script commun a tourné dans le cadre (posé dans la page, permis par son nonce), le style aussi.
  await attendreCadre(`document.documentElement.classList.contains("mm-js") && document.body.dataset.pose === "oui"`);
  assert.equal(await dansLeCadre(`document.querySelector("h1").textContent`), "De l'idée au post");
  assert.equal(await dansLeCadre(`getComputedStyle(document.body).backgroundColor`), "rgb(244, 242, 236)");
  // Le cadre est isolé : il ne voit ni le studio ni son cookie.
  assert.equal(await dansLeCadre(`(() => { try { return String(window.parent.document.title); } catch { return "bloque"; } })()`), "bloque");
  await cdp.capture("mindmap-vue");
  // La vue se relit (un événement sur ce contenu) : le même cadre, sa page n'a pas été rechargée.
  await dansLeCadre(`document.documentElement.dataset.marque = "1"`);
  await cdp.js(`await window.studio.vue.afficher(); return 1;`);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await cdp.js(`return document.querySelector(".mmv-cadre iframe") === window.__cadre`), true);
  assert.equal(await dansLeCadre(`document.documentElement.dataset.marque`), "1");
  // Le head of content change la mindmap : la nouvelle page arrive sans rien toucher.
  m.ecrire("depot/contenus/ou-je-mets-l-ia/mindmap.md", "# De l'idée au post, version 2\n");
  await cdp.attendre(`return document.querySelector(".mmv-cadre iframe")?.getAttribute("src") !== ${JSON.stringify(cadre.src)}`);
  await attendreCadre(`document.querySelector("h1")?.textContent === "De l'idée au post, version 2"`);
  assert.deepEqual(cdp.erreurs, []);
});
