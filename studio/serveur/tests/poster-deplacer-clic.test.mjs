// Déplacer un post déjà programmé dans la grille de « Poster », cliqué dans un vrai Chrome sans fenêtre (studio de Yoan,
// 05/12/2026). Ce qui est vérifié : aucune requête ne part avant le clic de confirmation (glisser, choisir, changer l'heure,
// annuler) ; au clic, la page envoie exactement la demande de « Changer la programmation » (route publication/changer,
// mêmes contrôles, même outil, en simulation : jamais --envoyer) pour un jour libre, une inversion et « les deux le même
// jour » ; le jour d'une déclinaison avertit sans bloquer ; un jour passé ou trop proche est refusé avec la phrase du
// serveur ; « Déplacer » au clavier ouvre le même choix ; un publié ne se glisse pas. Sans Chrome sur la machine : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const C = await import("../../interface/app/calendrier.js");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS_CHROME = !fs.existsSync(CHROME);

const FAUX = String.raw`#!/usr/bin/env python3
import json, os, sys
outil = os.path.basename(sys.argv[0])
with open(os.environ["FAUX_OUTILS_LOG"], "a") as f:
    f.write(json.dumps({"outil": outil, "argv": sys.argv[1:], "ecriture": [k for k in os.environ if k.startswith("ZERNIO_ECRITURE")]}) + "\n")
cmd = sys.argv[1] if len(sys.argv) > 1 else ""
if outil == "ressource.py" and cmd == "lister":
    print(json.dumps({"version": 1, "site": "https://ressources.yoanmottier.com", "ressources": []}))
elif outil == "zernio.py" and cmd == "ressources":
    print(json.dumps({"version": 1, "liaisons": 0, "ressources": []}))
elif outil == "zernio.py" and cmd == "deplacer" and "--envoyer" not in sys.argv:
    print("DEPLACE %s -> %s" % (sys.argv[2], sys.argv[sys.argv.index("--quand") + 1]))
    print("SIMULATION_OK")
else:
    print("BLOQUE INCONNU")
    sys.exit(2)
`;

let m, s, port, journal, chrome, cdp;
const nettoyages = [];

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
const AUJ = C.jourDe();
const J = (n) => C.plusJours(AUJ, n);
const Q1 = `${J(2)} 18:30`, Q2 = `${J(4)} 18:30`;
// Ce que la page enregistre de chaque requête (avant tout script de la page).
const ESPION = `window.__requetes = []; const f0 = window.fetch; window.fetch = (u, o = {}) => { try { window.__requetes.push({ url: String(u), corps: o.body ? JSON.parse(o.body) : null }); } catch {} return f0(u, o); };`;
const REGISTRE = () => ({ version: 1, publications: {
  "prog-a": { statut: "programmé", prevu_le: Q1, plateformes: { instagram: { statut: "programmé", zernio_post: "za", prevu_le: Q1 } } },
  "prog-b": { statut: "programmé", prevu_le: Q2, plateformes: { instagram: { statut: "programmé", zernio_post: "zb", prevu_le: Q2 } } },
  "vieux": { statut: "publié", prevu_le: `${J(-2)} 18:30`, plateformes: { instagram: { statut: "publié", zernio_post: "zc", prevu_le: `${J(-2)} 18:30` } } },
} });

before(async () => {
  if (SANS_CHROME) return;
  m = monde();
  journal = path.join(m.racine, "outils.jsonl");
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: journal, FAUX_DEPOT: m.depot });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre] of [["prog-a", "Le clavier"], ["prog-b", "Tes idées"], ["vieux", "Un vieux reel"]]) m.contenu(slug, { titre });
  m.json("depot/publications/registre.json", REGISTRE());
  // Une déclinaison prévue dans 6 jours (avertissement attendu, pas de blocage).
  m.json("depot/propositions/2026-12-04-0710.json", { version: 1, cree_le: "2026-12-04T07:10:00+01:00", demande: "Déclinaisons", idees: [{
    id: "2026-12-04-0710-01", titre: "Le tableur, version carrousel", format: "carrousel", angle: "", accroche: null,
    source: { type: "declinaison", ref: "reel-x" }, declinaison_de: "reel-x", garde: "le tableur", poster_vers: J(6),
    pourquoi_maintenant: "", statut: "proposee", date_statut: null, raison_refus: null, slug: null }] });
  m.json("depot/declinaisons/etat.json", { version: 1, semaines: { [C.lundiDe(AUJ)]: { examines: [] } } });
  s = await demarrer({ env: m.env, silencieux: true });
  port = s.config.port;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-deplacer-"));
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
  await s?.arreter("fin");
  for (const f of nettoyages.reverse()) await f();
  m?.nettoyer();
});

async function ouvrirPoster() {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${port}/?t=${s.jeton}#/t/publier` });
  await cdp.env("Page.reload", { ignoreCache: true });
  await cdp.attendre(`return document.querySelectorAll(".pc-ev-programme[draggable=true]").length === 2`);
  await cdp.js("window.__requetes.length = 0; return 1;");
}
// Glisse un programmé sur un jour ; rend vrai si la case a accepté le lâcher (dragover annulé).
const glisser = (slug, jour, { lacher = true } = {}) => cdp.js(`const dt = new DataTransfer();
  const src = document.querySelector('.pc-ev-programme[data-slug="${slug}"]'); const cible = document.querySelector('.pc-case[data-jour="${jour}"]');
  src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
  const accepte = !cible.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
  const etiquette = cible.querySelector(".pc-lache")?.innerText || null;
  if (${lacher} && accepte) cible.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
  return { accepte, etiquette };`);
const changerAvant = () => cdp.js(`return window.__requetes.filter((r) => /\\/api\\/publication\\/(changer|changements)/.test(r.url)).length`);
const derniereDemande = () => cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/publication/changer")).pop()?.corps || null`);
const ou = () => cdp.js(`return [...document.querySelectorAll(".pc-ev-programme, .pc-ev-parti")].map((x) => [x.closest(".pc-case").dataset.jour, x.dataset.slug || x.querySelector(".pc-ev-titre").innerText, x.classList.contains("pc-ev-parti") ? "parti" : x.classList.contains("pc-ev-va") ? "va" : "ici"]).sort()`);
const bouton = () => cdp.js(`const b = document.querySelector(".pc-dep-ok"); return b ? { texte: b.innerText.trim(), off: b.disabled } : null`);
const confirmer = async () => {
  await cdp.js(`document.querySelector(".pc-dep-ok").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".pc-dep-fini")`, 30000);
  return cdp.js(`return document.querySelector(".pc-dep-message").innerText`);
};
const fermerResultat = () => cdp.js(`document.querySelector(".pc-dep-fini button").click(); return 1;`);

test("jour libre : la carte montre où elle va, rien ne part avant le clic ; heure changée ; au clic, la demande exacte, en simulation", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  const g = await glisser("prog-a", J(3));
  assert.equal(g.accepte, true);
  assert.match(g.etiquette, /Déplacer ici : .* 18:30/);
  await cdp.attendre(`return document.querySelector(".pc-dep")`);
  assert.deepEqual(await ou(), [[J(2), "Le clavier", "parti"], [J(3), "prog-a", "va"], [J(4), "prog-b", "ici"]].sort());
  assert.equal(await cdp.js(`return document.querySelector(".pc-dep input[type=date]").value + " " + document.querySelector(".pc-dep input[type=time]").value`), `${J(3)} 18:30`);
  assert.deepEqual(await bouton(), { texte: "Confirmer le déplacement", off: false });
  await cdp.js(`const h = document.querySelector(".pc-dep input[type=time]"); h.value = "19:05"; h.dispatchEvent(new Event("change", { bubbles: true })); return 1;`);
  assert.equal(await cdp.js(`return document.querySelector(".pc-ev-va .pc-mono").innerText`), "19:05");
  assert.match(await cdp.js(`return document.querySelector(".pc-dep-resume").innerText`), /« Le clavier » passe de .* 18:30 à .* 19:05/);
  assert.equal(await changerAvant(), 0, "aucune requête avant la confirmation");
  const n = appels().length;
  const msg = await confirmer();
  assert.deepEqual(await derniereDemande(), { changements: [{ slug: "prog-a", action: "deplacer", a: `${J(3)} 19:05` }] });
  assert.match(msg, /^Simulation : « Le clavier » passe de .* à .* 19 h 05\.$/);
  const z = appels().slice(n).filter((x) => x.outil === "zernio.py");
  assert.deepEqual(z.map((x) => x.argv), [["deplacer", "prog-a", "--quand", `${J(3)} 19:05`]]);
  assert.ok(z.every((x) => !x.ecriture.length), "aucune clé d'écriture en simulation");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.depot, "publications/registre.json"), "utf8")), REGISTRE(), "rien n'a changé");
  await fermerResultat();
  await cdp.attendre(`return !document.querySelector(".pc-dep")`);
  assert.deepEqual(cdp.erreurs, []);
});

test("Annuler et Échap remettent la carte en place, sans aucune requête", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await glisser("prog-a", J(5));
  await cdp.attendre(`return document.querySelector(".pc-dep")`);
  assert.equal(await cdp.js(`return document.querySelector('.pc-case[data-jour="${J(5)}"] .pc-ev-va') ? 1 : 0`), 1);
  await cdp.js(`[...document.querySelectorAll(".pc-dep-pied button")].find((b) => b.innerText.trim() === "Annuler").click(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".pc-dep")`);
  assert.deepEqual(await ou(), [[J(2), "prog-a", "ici"], [J(4), "prog-b", "ici"]].sort());
  await glisser("prog-a", J(5));
  await cdp.attendre(`return document.querySelector(".pc-dep")`);
  await cdp.js(`document.querySelector(".pc-dep h2").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); return 1;`);
  await cdp.attendre(`return !document.querySelector(".pc-dep") && location.hash === "#/t/publier"`);
  assert.deepEqual(await ou(), [[J(2), "prog-a", "ici"], [J(4), "prog-b", "ici"]].sort());
  assert.equal(await changerAvant(), 0);
});

test("jour déjà pris : rien ne part avant le choix ; « inverser » envoie les deux dates échangées", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  const g = await glisser("prog-a", J(4));
  assert.match(g.etiquette, /« Tes idées » y est déjà : tu choisiras/);
  await cdp.attendre(`return document.querySelector(".pc-dep-choix")`);
  assert.match(await cdp.js(`return document.querySelector(".pc-dep-choix legend").innerText`), /« Tes idées » y est déjà programmé à 18:30/);
  assert.deepEqual(await bouton(), { texte: "Confirmer le déplacement", off: true }, "pas de choix, pas de clic possible");
  await cdp.js(`document.querySelector('.pc-dep-choix input[value="prog-b"]').click(); return 1;`);
  assert.deepEqual(await bouton(), { texte: "Confirmer l'inversion", off: false });
  assert.deepEqual(await ou(), [[J(2), "Le clavier", "parti"], [J(2), "prog-b", "va"], [J(4), "Tes idées", "parti"], [J(4), "prog-a", "va"]].sort());
  assert.equal(await changerAvant(), 0);
  const n = appels().length;
  const msg = await confirmer();
  assert.deepEqual(await derniereDemande(), { changements: [{ slug: "prog-a", action: "deplacer", a: Q2 }, { slug: "prog-b", action: "deplacer", a: Q1 }] });
  assert.match(msg, /Simulation : « Le clavier » passe .* Simulation : « Tes idées » passe/);
  assert.deepEqual(appels().slice(n).filter((x) => x.outil === "zernio.py").map((x) => x.argv), [["deplacer", "prog-a", "--quand", Q2], ["deplacer", "prog-b", "--quand", Q1]]);
  await fermerResultat();
  assert.deepEqual(cdp.erreurs, []);
});

test("jour déjà pris : « les deux le même jour » envoie un seul déplacement ; même heure signalée sans bloquer", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await glisser("prog-a", J(4));
  await cdp.attendre(`return document.querySelector(".pc-dep-choix")`);
  await cdp.js(`document.querySelector('.pc-dep-choix input[value="meme_jour"]').click(); return 1;`);
  assert.match(await cdp.js(`return document.querySelector(".pc-dep .pc-avertir").innerText`), /À la même heure que « Tes idées »/);
  assert.deepEqual(await bouton(), { texte: "Confirmer le déplacement", off: false });
  assert.equal(await changerAvant(), 0);
  await confirmer();
  assert.deepEqual(await derniereDemande(), { changements: [{ slug: "prog-a", action: "deplacer", a: Q2 }] });
  await fermerResultat();
});

test("le jour d'une déclinaison : avertissement, le clic reste possible", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await glisser("prog-b", J(6));
  await cdp.attendre(`return document.querySelector(".pc-dep")`);
  assert.match(await cdp.js(`return document.querySelector(".pc-dep .pc-avertir").innerText`), /Une déclinaison est prévue ce jour-là/);
  assert.deepEqual(await bouton(), { texte: "Confirmer le déplacement", off: false });
  await confirmer();
  assert.deepEqual(await derniereDemande(), { changements: [{ slug: "prog-b", action: "deplacer", a: `${J(6)} 18:30` }] });
  await fermerResultat();
});

test("jour passé : refusé au glisser avec la phrase du serveur ; un publié ne se glisse pas", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  const g = await glisser("prog-a", J(-1));
  assert.equal(g.accepte, false, "la case passée n'accepte pas le lâcher");
  assert.equal(g.etiquette, C.PHRASE_TROP_TOT);
  assert.equal(await cdp.js(`return document.querySelector(".pc-dep") || document.querySelector(".pc-lache") ? 1 : 0`), 0, "rien d'ouvert, plus d'étiquette");
  const vieux = await cdp.js(`const b = document.querySelector('.pc-ev-publie[data-slug="vieux"]'); return { glisse: b.draggable, deplacer: Boolean(b.closest(".pc-ev-groupe")) }`);
  assert.deepEqual(vieux, { glisse: false, deplacer: false });
  assert.equal(await changerAvant(), 0);
});

test("au clavier : « Déplacer » ouvre le même choix, le jour se choisit dans le champ ; trop proche refusé", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await cdp.js(`document.querySelector('.pc-ev-deplacer[data-slug="prog-b"]').focus(); return 1;`);
  await cdp.env("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await cdp.env("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await cdp.attendre(`return document.activeElement?.matches(".pc-dep input[type=date]")`);
  assert.equal(await cdp.js(`return document.activeElement.value`), J(4));
  assert.deepEqual(await bouton(), { texte: "Confirmer le déplacement", off: true }, "sa date actuelle : rien à confirmer");
  const poser = (jour, heure) => cdp.js(`const d = document.querySelector(".pc-dep input[type=date]"); d.value = "${jour}"; d.dispatchEvent(new Event("change", { bubbles: true }));
    const h = document.querySelector(".pc-dep input[type=time]"); h.value = "${heure}"; h.dispatchEvent(new Event("change", { bubbles: true })); return 1;`);
  await poser(J(-1), "18:30");
  assert.equal(await cdp.js(`return document.querySelector(".pc-dep-refus").innerText`), C.PHRASE_TROP_TOT);
  assert.equal((await bouton()).off, true);
  await poser(J(1), "09:00");
  assert.equal(await cdp.js(`return document.querySelector(".pc-dep-refus") ? 1 : 0`), 0);
  assert.equal(await changerAvant(), 0);
  await confirmer();
  assert.deepEqual(await derniereDemande(), { changements: [{ slug: "prog-b", action: "deplacer", a: `${J(1)} 09:00` }] });
  await fermerResultat();
  assert.deepEqual(cdp.erreurs, []);
});
