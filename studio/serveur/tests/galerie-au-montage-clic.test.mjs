// « Ajouter un plan de ta Galerie » cliqué dans un vrai Chrome sans fenêtre (06/12/2026) : le bouton à côté du trombone
// du chat du monteur, seulement une fois le montage commencé ; la Galerie dans une boîte (plans et photos seulement, tous
// les tournages), un ou plusieurs plans cochés, « Où le mettre » facultatif ; l'envoi pose le plan et la bulle s'affiche
// dans le chat. Marche pendant que le monteur travaille (bouton Envoyer caché). Sans Chrome : sauté.
// STUDIO_CAPTURES=<dossier> : les captures (boîte ouverte, bulle envoyée) y sont écrites.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { monde } from "./aide.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";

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
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-au-montage-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { detached: true, stdio: "ignore" });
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

let n = 0;
function fiche(g, type, titre) {
  const id = `20261206-1${String(n).padStart(5, "0")}-cl${String(n++).padStart(2, "0")}`;
  fs.mkdirSync(g.fichiersD, { recursive: true });
  const ext = type === "photo" ? ".jpg" : ".mov";
  fs.writeFileSync(path.join(g.fichiersD, `${id}${ext}`), `media ${id}`);
  g.ecrireFiche({ id, type, type_par: "studio", fichier: `fichiers/${id}${ext}`, nom_origine: `IMG_${n}.MOV`, ajoute_le: new Date(Date.now() - n * 60000).toISOString(),
    duree_s: type === "photo" ? null : 6, orientation: "portrait", utilisations: [],
    description: { titre, ce_qu_on_voit: titre, action: "Rien de spécial.", passages: [{ debut: 0, fin: 5 }], mots_cles: [] } });
  g.reindexer();
  return id;
}

// Un reel face caméra avec son aperçu prêt (montage commencé), et un autre pas encore monté.
async function studio(client, { scenario = null } = {}) {
  const m = monde();
  for (const [slug, apercu] of [["mon-frigo-vide", true], ["pas-encore", false]]) {
    const texte = `# ${slug}\n\n## Texte complet\nOuvre ton frigo et regarde.\n\n## Légende\nLégende\n`;
    m.ecrire(`depot/contenus/${slug}/script.md`, texte);
    m.contenu(slug, { titre: slug === "mon-frigo-vide" ? "Mon frigo est vide" : "Pas encore monté", valide: m.valider(slug, texte) });
    m.ecrire(`Contenu/${slug}/face/IMG_1.mov`, "video");
    if (apercu) {
      m.json(`Contenu/${slug}/face/IMG_1-montage/apercu/apercu.json`, { version: 1, fps: 30, images: 300, couches: ["coupes"],
        camera: { fichier: "apercu/camera.mp4", largeur: 720, hauteur: 1280 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
      m.ecrire(`Contenu/${slug}/face/IMG_1-montage/apercu/camera.mp4`, "0123");
    }
  }
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const ids = { frigo: fiche(g, "b-roll", "Frigo ouvert, étagères pleines"), courses: fiche(g, "b-roll", "Sac de courses posé sur la table"),
    photo: fiche(g, "photo", "Liste de courses sur post-it"), face: fiche(g, "face", "Une face caméra d'hier") };
  const avant = process.env.FAUX_CLAUDE_SCENARIO;
  if (scenario) { process.env.FAUX_CLAUDE_SCENARIO = scenario; process.env.FAUX_CLAUDE_ATTENTE = "8000"; }
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  nettoyages.push(async () => {
    await s.arreter("tests"); m.nettoyer();
    if (avant === undefined) delete process.env.FAUX_CLAUDE_SCENARIO; else process.env.FAUX_CLAUDE_SCENARIO = avant;
    delete process.env.FAUX_CLAUDE_ATTENTE;
  });
  return { m, s, g, ids };
}

async function ouvrirMontage(s, slug) {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}#/d/${slug}/montage` });
  await cdp.attendre(`return document.querySelector(".chat-portee.monteur")`);
}

for (const client of ["yoan", "romain"]) {
  test(`${client} : depuis le chat du monteur, la Galerie s'ouvre, un plan coché avec sa note part au monteur, la bulle s'affiche`, { skip: SANS_CHROME && "pas de Chrome" }, async () => {
    const { s, g, ids } = await studio(client);
    // Pas encore monté : pas de bouton (l'onglet Montage a son « Choisir dans la Galerie »).
    await ouvrirMontage(s, "pas-encore");
    assert.equal(await cdp.js(`return document.querySelector(".chat-galerie").hidden`), true);
    await ouvrirMontage(s, "mon-frigo-vide");
    await cdp.attendre(`return !document.querySelector(".chat-galerie").hidden`);
    assert.deepEqual(await cdp.js(`const b = document.querySelector(".chat-galerie"); return { titre: b.title, voisin: b.previousElementSibling.classList.contains("chat-joindre") }`),
      { titre: "Ajouter un plan de ta Galerie", voisin: true });
    await cdp.js(`document.querySelector(".chat-galerie").click(); return 1;`);
    await cdp.attendre(`return document.querySelector("dialog.gal-boite-montage[open] .gal-mini-multi li")`);
    // Plans et photos seulement, tous les tournages ; la face caméra n'est pas proposée.
    const vu = await cdp.js(`const d = document.querySelector("dialog.gal-boite-montage");
      return { titre: d.querySelector("#gal-montage-titre").textContent, titres: [...d.querySelectorAll(".gal-mini-titre")].map((x) => x.textContent),
        tournage: d.querySelector(".gal-tournage select")?.value, champ: !!d.querySelector("textarea.gal-ou"), ok: d.querySelector(".gal-prendre").disabled,
        invite: d.querySelector(".gal-mini-pied span").textContent }`);
    assert.equal(vu.titre, "Ajouter un plan de ta Galerie");
    assert.deepEqual(vu.titres.sort(), ["Frigo ouvert, étagères pleines", "Liste de courses sur post-it", "Sac de courses posé sur la table"]);
    assert.deepEqual([vu.tournage, vu.champ, vu.ok], ["tous", true, true]);
    assert.match(vu.invite, /Coche le plan à ajouter à ta vidéo/);
    await cdp.js(`[...document.querySelectorAll("dialog.gal-boite-montage .gal-mini-choix")].find((b) => /Frigo ouvert/.test(b.textContent)).click(); return 1;`);
    await cdp.js(`const t = document.querySelector("dialog.gal-boite-montage textarea.gal-ou"); t.value = "quand je dis « ouvre ton frigo »"; t.dispatchEvent(new Event("input")); return 1;`);
    assert.equal(await cdp.js(`return document.querySelector("dialog.gal-boite-montage .gal-prendre").textContent.trim()`), "L'envoyer à ton monteur");
    await cdp.capture(`${client}-1-galerie-ouverte`);
    await cdp.js(`document.querySelector("dialog.gal-boite-montage .gal-prendre").click(); return 1;`);
    await cdp.attendre(`return !document.querySelector("dialog.gal-boite-montage")`);
    await cdp.attendre(`return [...document.querySelectorAll(".chat .msg-romain .bulle")].some((b) => /J'ai ajouté le plan/.test(b.textContent))`);
    const bulle = await cdp.js(`return [...document.querySelectorAll(".chat .msg-romain .bulle")].pop().textContent.replace(/\\u00a0/g, " ")`);
    assert.equal(bulle, "J'ai ajouté le plan « Frigo ouvert, étagères pleines » de ma Galerie : quand je dis « ouvre ton frigo »");
    assert.ok(fs.existsSync(path.join(s.config.media, "mon-frigo-vide", "b-roll", `${ids.frigo}.mov`)));
    assert.deepEqual(g.fiche(ids.frigo).utilisations.map((u) => u.slug), ["mon-frigo-vide"]);
    await cdp.capture(`${client}-2-bulle-envoyee`);
    // Rouvert : le plan envoyé est « déjà dans cette vidéo ».
    await cdp.js(`document.querySelector(".chat-galerie").click(); return 1;`);
    await cdp.attendre(`return [...document.querySelectorAll("dialog.gal-boite-montage .gal-mini-choix")].some((b) => b.disabled && /Frigo ouvert/.test(b.textContent) && /déjà dans cette vidéo/.test(b.textContent))`);
    await cdp.js(`document.querySelector("dialog.gal-boite-montage .af-boite-tete button").click(); return 1;`);
    await cdp.attendre(`return !document.querySelector("dialog.gal-boite-montage")`);
    assert.deepEqual(cdp.erreurs, []);
  });
}

test("yoan : pendant que le monteur travaille, deux plans d'un coup, sans note ; le bouton reste là", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, ids } = await studio("yoan", { scenario: "lent" });
  await ouvrirMontage(s, "mon-frigo-vide");
  await cdp.js(`const c = document.querySelector(".chat-champ"); c.value = "Monte-la avec un rythme rapide."; c.dispatchEvent(new Event("input")); document.querySelector(".chat-envoyer").click(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".chat-stop").hidden && document.querySelector(".chat-envoyer").hidden`);
  await cdp.attendre(`return !document.querySelector(".chat-galerie").hidden`);
  await cdp.js(`document.querySelector(".chat-galerie").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("dialog.gal-boite-montage[open] .gal-mini-multi li")`);
  await cdp.js(`for (const b of document.querySelectorAll("dialog.gal-boite-montage .gal-mini-choix")) if (/Frigo|Sac de courses/.test(b.textContent)) b.click(); return 1;`);
  assert.equal(await cdp.js(`return document.querySelector("dialog.gal-boite-montage .gal-prendre").textContent.trim()`), "Envoyer les 2 à ton monteur");
  await cdp.capture("yoan-3-pendant-le-travail");
  await cdp.js(`document.querySelector("dialog.gal-boite-montage .gal-prendre").click(); return 1;`);
  await cdp.attendre(`return [...document.querySelectorAll(".chat .msg-romain .bulle")].some((b) => /J'ai ajouté 2 plans/.test(b.textContent))`);
  assert.equal(await cdp.js(`return [...document.querySelectorAll(".chat .msg-romain .bulle")].pop().textContent.replace(/\\u00a0/g, " ")`),
    "J'ai ajouté 2 plans de ma Galerie (« Frigo ouvert, étagères pleines », « Sac de courses posé sur la table »).");
  assert.equal(await cdp.js(`return !document.querySelector(".chat-stop").hidden`), true, "le monteur travaille toujours");
  for (const id of [ids.frigo, ids.courses]) assert.ok(fs.existsSync(path.join(s.config.media, "mon-frigo-vide", "b-roll", `${id}.mov`)));
  await cdp.capture("yoan-4-bulle-pendant-le-travail");
  assert.deepEqual(cdp.erreurs, []);
});
