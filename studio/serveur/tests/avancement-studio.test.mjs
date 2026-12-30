// L'avancement du montage dans le studio (06/12/2026) : le pont donne les tours du monteur en cours (début, fabrication,
// attente), la carte du contenu porte l'avancement déduit des fichiers, et l'interface montre une barre dans le chat du
// monteur (sans ses lignes d'activité, gardées dans l'historique) et sur la carte. Le chat du head of content ne change
// pas. Partie interface : vrai Chrome sans fenêtre (sauté sans Chrome).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { Pont } from "../pont.mjs";
import { monde, attendreQue } from "./aide.mjs";

const { demarrer } = await import("../studio.mjs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS_CHROME = !fs.existsSync(CHROME);
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json } = {}) {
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

test("pont : les tours du monteur en cours, avec leur début et « Fabrique la vidéo » ; rien pour le head of content", async () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  m.contenu("ma-video"); m.ecrire("Contenu/ma-video/face/.garde", "");
  const pont = new Pont({ config: m.config, envBase: { ...m.env, FAUX_CLAUDE_SCENARIO: "lent", FAUX_CLAUDE_ATTENTE: "2500" } });
  const avant = Date.now();
  pont.envoyer("ma-video:monteur", { texte: "C'est bon, fabrique la vidéo.", fabrication: true });
  pont.envoyer("ma-video:hoc", { texte: "une autre accroche" });
  const t = pont.toursMonteur();
  assert.deepEqual(Object.keys(t), ["ma-video"]);
  assert.equal(t["ma-video"].fabrication, true);
  assert.equal(t["ma-video"].attente, null);
  assert.ok(t["ma-video"].debut >= avant && t["ma-video"].debut <= Date.now());
  await attendreQue(() => !pont.actif("ma-video:monteur") && !pont.actif("ma-video:hoc"), { delaiMs: 15000 });
  assert.deepEqual(pont.toursMonteur(), {});
  await pont.toutArreter();
});

// Un studio avec un montage en cours (faux claude lent) ; l'historique du monteur a des lignes d'activité.
// ancien : un premier montage déjà fait hier (le tour suivant est une retouche).
async function studioEnMontage(client, { ancien = false } = {}) {
  const m = monde();
  // Le pont lit l'environnement du processus (comme les outils du dépôt) : le faux claude lent y est posé.
  Object.assign(process.env, { FAUX_CLAUDE_JOURNAL: m.journalClaude, FAUX_CLAUDE_SCENARIO: "lent", FAUX_CLAUDE_ATTENTE: "60000" });
  const slug = "respirer-en-courant";
  m.contenu(slug, { titre: "Respirer en courant" });
  m.ecrire(`Contenu/${slug}/face/rush.mov`, "video");
  const h = [
    { n: 1, le: "2026-12-06T09:00:00+01:00", role: "romain", type: "texte", texte: "monte-la" },
    { n: 2, le: "2026-12-06T09:00:00+01:00", role: "studio", type: "etat", etat: "en_cours" },
    { n: 3, le: "2026-12-06T09:00:01+01:00", role: "studio", type: "activite", texte: "je coupe les blancs et les reprises" },
    { n: 4, le: "2026-12-06T09:05:00+01:00", role: "studio", type: "texte", texte: "Je garde ta première prise." },
    { n: 5, le: "2026-12-06T09:09:00+01:00", role: "studio", type: "etat", etat: "a_toi" },
  ];
  m.ecrire(`studio/chats/${slug}:monteur.jsonl`, h.map((x) => JSON.stringify(x)).join("\n") + "\n");
  m.ecrire(`studio/chats/${slug}:hoc.jsonl`, [{ n: 1, le: "2026-12-06T09:00:00+01:00", role: "studio", type: "activite", texte: "je relis ton brief" },
    { n: 2, le: "2026-12-06T09:00:05+01:00", role: "studio", type: "texte", texte: "Voilà." }, { n: 3, le: "2026-12-06T09:00:05+01:00", role: "studio", type: "etat", etat: "a_toi" }]
    .map((x) => JSON.stringify(x)).join("\n") + "\n");
  const s = await demarrer({ env: { ...m.env, FAUX_CLAUDE_SCENARIO: "lent", FAUX_CLAUDE_ATTENTE: "60000", ...(client ? { STUDIO_CLIENT: client } : {}) }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  const api = (methode, chemin, o) => requete(s.config.port, `studio=${s.jeton}`, methode, chemin, o);
  const d = path.join(m.media, slug, "face", "rush-montage");
  const ecrire = (rel, contenu = "{}") => { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), typeof contenu === "string" ? contenu : JSON.stringify(contenu)); };
  if (ancien) {
    const hier = new Date(Date.now() - 86400e3);
    for (const f of ["info.json", "words.json", "filtre.txt", "plan-montage.json", "sons.json"]) { ecrire(f); fs.utimesSync(path.join(d, f), hier, hier); }
  }
  return { m, s, api, slug, ecrire };
}

test("serveur : la carte porte l'avancement pendant le tour du monteur, et plus après", async () => {
  const { s, api, slug, ecrire } = await studioEnMontage();
  const r = await api("POST", `/api/chats/${encodeURIComponent(`${slug}:monteur`)}/messages`, { json: { texte: "monte-la" } });
  assert.equal(r.statut, 200);
  const carte = async () => (await api("GET", `/api/cartes/${slug}`)).json;
  await attendreQue(async () => (await carte())?.avancement?.etape === "preparation", { delaiMs: 5000 });
  assert.equal((await carte()).avancement.pourcentage, 0);
  for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json"]) ecrire(f);
  ecrire("plan-montage.json", { plan: 1, animations: [{ id: "a01" }, { id: "a02" }, { id: "a03" }] });
  ecrire("zooms.txt", "x");
  ecrire("calques/a01/calque.json");
  await attendreQue(async () => (await carte())?.avancement?.detail === "1 sur 3", { delaiMs: 5000 });
  const a = (await carte()).avancement;
  assert.equal(a.libelle, "Animations");
  assert.ok(a.pourcentage > 10 && a.pourcentage < 60, `${a.pourcentage}`);
  assert.equal((await carte()).activite, "en_cours");
  await api("POST", `/api/chats/${encodeURIComponent(`${slug}:monteur`)}/arreter`);
  await attendreQue(async () => !(await carte())?.avancement, { delaiMs: 8000 });
  void s;
});

// ---------------------------------------------------------------------------------------------------- interface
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
  return { env, js, attendre, erreurs, fermer: () => ws.close() };
}

before(async () => {
  if (SANS_CHROME) return;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-avancement-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { detached: true, stdio: "ignore" });
  nettoyages.push(async () => {
    const fini = new Promise((r) => { chrome.once("exit", r); setTimeout(r, 5000); });
    try { process.kill(-chrome.pid, "SIGKILL"); } catch { /* déjà fini */ }
    await fini;
    fs.rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  cdp = await ouvrirCdp(portC);
  nettoyages.push(async () => cdp?.fermer());
});

for (const client of ["yoan", "romain"]) {
  test(`interface (${client}) : barre dans le chat du monteur et sur la carte, sans lignes d'activité ; le chat du contenu inchangé`, { skip: SANS_CHROME && "pas de Chrome" }, async () => {
    const { s, api, slug, ecrire } = await studioEnMontage(client, { ancien: true });
    await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/${slug}/montage` });
    await cdp.attendre(`return document.querySelector(".chat-portee.monteur")`);
    // Avant le tour : l'historique est là, sans ses lignes d'activité.
    await cdp.attendre(`return [...document.querySelectorAll(".chat .msg-studio")].some((x) => /première prise/.test(x.textContent))`);
    assert.equal(await cdp.js(`return document.querySelectorAll(".chat .msg-activite").length`), 0);
    assert.equal(await cdp.js(`return document.querySelector(".chat-avancement").hidden`), true);
    await api("POST", `/api/chats/${encodeURIComponent(`${slug}:monteur`)}/messages`, { json: { texte: "refais la fin" } });
    // Retouche sans fichier touché : le nom de l'étape, sans chiffre.
    await cdp.attendre(`const b = document.querySelector(".chat-avancement"); return b && !b.hidden && b.classList.contains("inconnu")`);
    assert.equal(await cdp.js(`return document.querySelector(".av-etape").textContent`), "Préparation");
    assert.equal(await cdp.js(`return document.querySelector(".av-pct").textContent`), "");
    assert.equal(await cdp.js(`return document.querySelector(".chat-ecrit").hidden`), true);
    // Le montage repart des coupes : chiffres, sur la carte aussi.
    for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json"]) ecrire(f);
    ecrire("plan-montage.json", { plan: 1, animations: [{ id: "a01" }, { id: "a02" }, { id: "a03" }, { id: "a04" }] });
    ecrire("zooms.txt", "x");
    ecrire("calques/a01/calque.json"); ecrire("calques/a02/calque.json");
    await cdp.attendre(`return !document.querySelector(".chat-avancement").hidden && /Animations, 2 sur 4/.test(document.querySelector(".av-etape").textContent)`);
    const vu = await cdp.js(`const b = document.querySelector(".chat-avancement"); const l = document.querySelector('[data-nav="d:${slug}"]');
      return { pct: b.querySelector(".av-pct").textContent, valeur: b.getAttribute("aria-valuenow"), largeur: b.querySelector(".av-piste i").style.width,
        carte: l?.querySelector(".tag-cours")?.textContent, barre: l?.querySelector(".barre-montage i")?.style.width, segments: l?.querySelectorAll(".progression").length,
        activites: document.querySelectorAll(".chat .msg-activite").length }`);
    assert.match(vu.pct, /^\d+ %$/);
    assert.equal(`${vu.valeur} %`, vu.pct);
    assert.equal(vu.largeur, `${vu.valeur}%`);
    assert.equal(vu.carte, `montage ${vu.valeur} %`);
    assert.equal(vu.barre, `${vu.valeur}%`);
    assert.equal(vu.segments, 0, "la barre du montage remplace les étapes sur la carte");
    assert.equal(vu.activites, 0);
    // Le chat du contenu (head of content) garde ses lignes d'activité et n'a pas de barre.
    await cdp.js(`location.hash = "#/d/${slug}/idee"; return 1;`);
    await cdp.attendre(`return document.querySelector(".chat-portee") && !document.querySelector(".chat-portee.monteur") && document.querySelectorAll(".chat .msg-activite").length === 1`);
    assert.equal(await cdp.js(`return document.querySelector(".chat-avancement").hidden`), true);
    assert.deepEqual(cdp.erreurs, []);
    await api("POST", `/api/chats/${encodeURIComponent(`${slug}:monteur`)}/arreter`);
  });
}
