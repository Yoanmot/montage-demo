// LinkedIn « bientôt » cliqué dans un vrai Chrome sans fenêtre (05/12/2026). Chez Romain : présent et grisé dans le
// bloc « pour les N », dans « Où il part » de chaque contenu et dans les filtres ; ce n'est ni une case ni un bouton (rien
// à cocher), il prend le focus au clavier et sa phrase est sa description ; un clic dessus ne change rien ; au clic sur
// « Programmer », LinkedIn n'est nulle part dans la requête ni dans ce que reçoit l'outil (simulation, faux outils qui
// notent leurs appels). Chez Yoan (même page en calendrier) et chez le témoin (ancienne page) : absent.
// Sans Chrome sur la machine : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
// La page d'avant (calendrier avec tiroir) chez Yoan aussi : l'interface « braise » a ses propres parcours.
process.env.STUDIO_INTERFACE = "avant";

const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS_CHROME = !fs.existsSync(CHROME);
const PHRASE = "Ta demande est notée. LinkedIn arrivera ici dès que tu auras un compte LinkedIn et qu'il sera relié à ton studio.";

const FAUX = String.raw`#!/usr/bin/env python3
import json, os, sys
outil = os.path.basename(sys.argv[0])
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": outil, "argv": sys.argv[1:], "ecriture": [k for k in os.environ if k.startswith("ZERNIO_ECRITURE")]}) + "\n")
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.exemple.invalid", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd in ("verifier", "publier"):
    slug = sys.argv[2]
    print("CONTENU %s (reel) sur @compte" % slug)
    print("LEGENDE (contenus/%s/script.md, 20 caractères) :" % slug)
    print("La légende de %s." % slug)
    print("MOT aucun")
    print("OK prêt" if cmd == "verifier" else "SIMULATION_OK")
else:
    print("BLOQUE INCONNU")
    sys.exit(2)
`;

let chrome, cdp;
const nettoyages = [];
const ESPION = `window.__requetes = []; const f0 = window.fetch; window.fetch = (u, o = {}) => { try { window.__requetes.push({ url: String(u), corps: o.body ? JSON.parse(o.body) : null }); } catch {} return f0(u, o); };`;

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
  const touche = async (key, code, vk, modifiers = 0) => {
    await env("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk, modifiers });
    await env("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers });
  };
  return { env, js, attendre, touche, erreurs, fermer: () => ws.close() };
}

// Un studio du client donné, avec deux reels montés et les faux outils.
async function studio(client) {
  const m = monde();
  const journal = path.join(m.racine, "outils.jsonl");
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: journal, FAUX_DEPOT: m.depot });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre] of [["reel-a", "Tes retours clients"], ["reel-b", "Le message d'accueil"]]) {
    m.contenu(slug, { titre, format: "reel" });
    m.ecrire(`depot/contenus/${slug}/script.md`, `# ${titre}\n\n## Légende\nLa légende de ${slug}.\n`);
    m.ecrire(`Contenu/${slug}/face/rush-monte.mp4`, "video");
  }
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  const appels = () => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const fin = async () => { await s.arreter("fin"); m.nettoyer(); };
  return { s, m, appels, fin };
}

before(async () => {
  if (SANS_CHROME) return;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-bientot-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { detached: true, stdio: "ignore" });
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
  for (const f of nettoyages.reverse()) await f();
});

async function ouvrirPanneau(s) {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/t/publier` });
  await cdp.attendre(`return document.querySelector(".pc-poster") && document.querySelectorAll(".pc-pret").length === 2`);
  await cdp.js(`document.querySelector(".pc-poster").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-choix-reel-a")`);
  await cdp.js(`for (const id of ["pc-choix-reel-a", "pc-choix-reel-b"]) document.getElementById(id).click(); document.querySelector(".pc-regler").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".pc-lot") && [...document.querySelectorAll(".recap-boutons button")].some((b) => !b.hidden)`);
}

test("Romain : LinkedIn grisé partout où l'on choisit, ni case ni bouton, jamais envoyé", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, appels, fin } = await studio("romain");
  nettoyages.push(fin);
  await ouvrirPanneau(s);
  // Où il est : une fois dans « pour les N », une fois dans « Où il part » de chaque contenu.
  const ou = await cdp.js(`return { lot: document.querySelectorAll(".pc-lot .pc-bascules .bientot").length,
    contenus: [...document.querySelectorAll(".pc-item")].map((x) => x.querySelectorAll(".rp-plateformes .bientot").length) }`);
  assert.deepEqual(ou, { lot: 1, contenus: [1, 1] });
  // Ce que c'est : du texte, pas une commande ; focus clavier ; la phrase en description, cachée tant qu'on ne la demande pas.
  const nature = await cdp.js(`return [...document.querySelectorAll(".bientot")].map((b) => ({ tag: b.tagName, role: b.getAttribute("role"), tab: b.getAttribute("tabindex"),
    commandes: b.querySelectorAll("input, button, a, select").length, texte: b.innerText.replace(/\\s+/g, " ").trim(),
    desc: document.getElementById(b.getAttribute("aria-describedby"))?.textContent, bulle: getComputedStyle(b.querySelector(".bientot-bulle")).visibility,
    cache: b.querySelector(".visuel-cache")?.textContent }))`);
  assert.equal(nature.length, 3);
  for (const n of nature) {
    assert.equal(n.tag, "SPAN"); assert.equal(n.role, null); assert.equal(n.tab, "0"); assert.equal(n.commandes, 0);
    assert.equal(n.desc, PHRASE); assert.equal(n.bulle, "hidden"); assert.equal(n.cache, ", pas encore disponible");
    assert.match(n.texte, /^LinkedIn bientôt/i);
  }
  // Au clavier : Tab depuis la dernière bascule active arrive sur LinkedIn, et sa phrase apparaît ; Échap la cache.
  await cdp.js(`const bs = [...document.querySelectorAll(".pc-lot .pc-bascule:not(:disabled)")]; bs[bs.length - 1].focus(); return 1;`);
  await cdp.touche("Tab", "Tab", 9);
  assert.deepEqual(await cdp.js(`const b = document.activeElement; return { bientot: b.classList.contains("bientot"), bulle: getComputedStyle(b.querySelector(".bientot-bulle")).visibility }`),
    { bientot: true, bulle: "visible" });
  await cdp.touche("Escape", "Escape", 27);
  assert.deepEqual(await cdp.js(`const b = document.activeElement; return { bientot: b.classList.contains("bientot"), bulle: getComputedStyle(b.querySelector(".bientot-bulle")).visibility, panneau: !!document.querySelector(".pc-lot") }`),
    { bientot: true, bulle: "hidden", panneau: true });
  // Un clic dessus ne coche rien.
  const avant = await cdp.js(`return JSON.stringify({ b: [...document.querySelectorAll(".pc-bascule")].map((x) => x.getAttribute("aria-pressed")), c: [...document.querySelectorAll(".rp-plateformes input")].map((x) => x.checked) })`);
  await cdp.js(`for (const b of document.querySelectorAll(".bientot")) b.click(); return 1;`);
  assert.equal(await cdp.js(`return JSON.stringify({ b: [...document.querySelectorAll(".pc-bascule")].map((x) => x.getAttribute("aria-pressed")), c: [...document.querySelectorAll(".rp-plateformes input")].map((x) => x.checked) })`), avant);
  assert.equal(await cdp.js(`const b = [...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden); return b.disabled`), true, "LinkedIn ne compte pas comme un choix");
  // Instagram pour les 2, puis « Programmer les 2 » : LinkedIn n'est nulle part dans ce qui part.
  await cdp.js(`[...document.querySelectorAll(".pc-bascule")].find((x) => x.innerText.trim() === "Instagram").click(); return 1;`);
  await cdp.js(`window.__requetes.length = 0; return 1;`);
  const n = appels().length;
  await cdp.js(`[...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden && !x.disabled).click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`, 30000);
  const corps = await cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/publication/confirmer")).pop()?.corps || null`);
  assert.deepEqual(Object.keys(corps).sort(), ["plateformes", "quands", "recap_id", "textes", "tiktok"]);
  assert.deepEqual(corps.plateformes, { "reel-a": ["instagram"], "reel-b": ["instagram"] });
  assert.doesNotMatch(JSON.stringify(await cdp.js(`return window.__requetes`)), /linkedin/i, "aucune requête ne parle de LinkedIn");
  const pub = appels().slice(n).filter((x) => x.argv[0] === "publier");
  assert.equal(pub.length, 2);
  assert.ok(pub.every((x) => !/linkedin/i.test(x.argv.join(" ")) && !x.argv.includes("--envoyer")), JSON.stringify(pub));
  // Les filtres : LinkedIn grisé aussi, sans case ; ce qui part au serveur ne parle que des plateformes réelles.
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/t/publier` });
  await cdp.attendre(`return document.querySelector(".pc-filtres-bouton")`);
  await cdp.js(`document.querySelector(".pc-filtres-bouton").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-filtres")`);
  assert.deepEqual(await cdp.js(`const b = document.querySelector("#pc-filtres .bientot"); return { la: !!b, cases: b ? b.querySelectorAll("input").length : -1,
    plateformes: [...document.querySelectorAll('#pc-filtres [data-cle^="plateformes:"]')].map((x) => x.dataset.cle) }`),
    { la: true, cases: 0, plateformes: ["plateformes:instagram", "plateformes:tiktok"] });
  assert.deepEqual(cdp.erreurs, []);
});

test("Yoan (calendrier) et témoin (ancienne page) : pas de LinkedIn", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const y = await studio("yoan");
  nettoyages.push(y.fin);
  await ouvrirPanneau(y.s);
  assert.equal(await cdp.js(`return document.querySelectorAll(".bientot").length`), 0);
  assert.equal(await cdp.js(`return document.querySelectorAll(".pc-item .rp-plateformes").length`), 2, "le panneau est bien là");
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${y.s.config.port}/?t=${y.s.jeton}#/t/publier` });
  await cdp.attendre(`return document.querySelector(".pc-filtres-bouton")`);
  await cdp.js(`document.querySelector(".pc-filtres-bouton").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-filtres")`);
  assert.equal(await cdp.js(`return document.querySelectorAll(".bientot").length`), 0);

  const t = await studio("temoin");
  nettoyages.push(t.fin);
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${t.s.config.port}/?t=${t.s.jeton}#/t/publier` });
  await cdp.attendre(`return document.querySelectorAll(".pub-preparer").length === 2`);
  await cdp.js(`document.querySelector(".pub-preparer").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".rp-plateformes")`, 30000);
  assert.equal(await cdp.js(`return document.querySelectorAll(".bientot").length`), 0);
  assert.deepEqual(cdp.erreurs, []);
});
