// La Galerie en ligne, côté interface (lot D du chantier « Galerie dans le cloud », 19/12/2026 ; CONTRAT-STUDIO.md 18.2 ter),
// cliquée dans un vrai Chrome sans fenêtre. Le moteur (serveur) se construit à part : ici, le vrai serveur du studio avec
// une vraie Galerie, et les réponses du contrat posées par-dessus dans Chrome (interception du protocole de débogage) :
// `config.stockage` de `/api/etat`, `local` / `en_ligne` / `envoi` et le bloc `stockage` de `GET /api/galerie`,
// `reception[].cloud`, `/api/stockage/code`, `/api/galerie/menage`, le 503 `HORS_LIGNE` de « choisir » ; l'événement
// `galerie` (progression d'un rapatriement) est poussé dans le flux de la page.
// Chez le témoin, et chez Yoan sans le réglage : rien de nouveau dans la page. Sans Chrome : sauté.
// STUDIO_CAPTURES=<dossier> : les captures y sont écrites ; STUDIO_LARGEUR=<px> : la largeur de la fenêtre (1440 par défaut).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { monde } from "./aide.mjs";
import { Galerie } from "../../rangement/lib/galerie.mjs";
const { demarrer } = await import("../studio.mjs");

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SANS_CHROME = !fs.existsSync(CHROME);
const CAPTURES = process.env.STUDIO_CAPTURES || null;
const LARGEUR = Number(process.env.STUDIO_LARGEUR) || 1440;
const HORS = "Pas de connexion : je la récupère dès que tu es connecté.";
const TIRET = String.fromCharCode(0x2014);
const nettoyages = [];
let chrome, cdp;

// Ce que le contrat répond, réglé par chaque test.
const S = { stockage: false, parametres: false, etats: {}, bloc: null, reception: [], choisir: "passer", tenue: null, choisis: [], menages: [], codes: 0 };
const remettre = () => Object.assign(S, { stockage: false, parametres: false, etats: {}, bloc: null, reception: [], choisir: "passer", tenue: null, choisis: [], menages: [], codes: 0 });

// Des vignettes dessinées (dégradés), pour des captures lisibles.
const TEINTES = [["#5B3A24", "#C98A4B"], ["#1F3B4D", "#6FA3B8"], ["#3D4A2A", "#A3B86F"], ["#4A2A3D", "#C26F8F"], ["#2A2F4A", "#7F8BC2"], ["#4D3B1F", "#E0B060"], ["#263238", "#90A4AE"], ["#402218", "#E07B39"]];
function vignette(i) {
  const [a, b] = TEINTES[i % TEINTES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="90" height="120" fill="url(#g)"/><circle cx="${30 + (i * 13) % 40}" cy="${40 + (i * 17) % 50}" r="22" fill="#fff" opacity=".13"/><rect x="10" y="${70 + (i * 7) % 30}" width="70" height="26" rx="6" fill="#000" opacity=".12"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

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
  let n = 0; const att = new Map(); const erreurs = []; const ecoutes = new Map();
  ws.onmessage = (e) => {
    const x = JSON.parse(e.data);
    if (x.id && att.has(x.id)) { att.get(x.id)(x); att.delete(x.id); }
    if (x.method === "Runtime.exceptionThrown") erreurs.push(x.params.exceptionDetails.exception?.description || x.params.exceptionDetails.text);
    if (x.method && ecoutes.has(x.method)) ecoutes.get(x.method)(x.params);
  };
  await new Promise((r) => (ws.onopen = r));
  const env = (method, params = {}) => new Promise((r) => { const id = ++n; att.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await env("Runtime.enable"); await env("Page.enable");
  await env("Emulation.setDeviceMetricsOverride", { width: LARGEUR, height: 1000, deviceScaleFactor: 1, mobile: false });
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
    await new Promise((r) => setTimeout(r, 300));
    const r = await env("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(CAPTURES, `${nom}.png`), Buffer.from(r.result.data, "base64"));
  };
  return { env, js, attendre, capture, erreurs, on: (m, f) => ecoutes.set(m, f), fermer: () => ws.close() };
}

// Les réponses du contrat, posées sur celles du vrai serveur.
const enJson = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64");
function decorer(f, i) {
  return { ...f, vignette_url: f.type === "son" ? f.vignette_url : vignette(i), ...(S.stockage ? S.etats[f.id] || { local: true, en_ligne: true, envoi: null } : {}) };
}
async function intercepter(p) {
  const u = new URL(p.request.url); const chemin = u.pathname;
  const repondre = (obj, statut = 200) => cdp.env("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: statut,
    responseHeaders: [{ name: "Content-Type", value: "application/json; charset=utf-8" }, { name: "Cache-Control", value: "no-store" }], body: enJson(obj) });
  if (p.responseStatusCode !== undefined) {
    const r = await cdp.env("Fetch.getResponseBody", { requestId: p.requestId });
    const brut = r.result.base64Encoded ? Buffer.from(r.result.body, "base64").toString("utf8") : r.result.body;
    let d; try { d = JSON.parse(brut); } catch { return cdp.env("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: p.responseStatusCode, responseHeaders: p.responseHeaders, body: Buffer.from(brut).toString("base64") }); }
    if (p.responseStatusCode !== 200) return repondre(d, p.responseStatusCode);
    if (chemin === "/api/etat") {
      if (S.stockage) d.config = { ...d.config, stockage: true, arrivees_icloud: null };
      if (S.parametres) d.config = { ...d.config, parametres: true };
    } else if (chemin === "/api/galerie") {
      d.fichiers = (d.fichiers || []).map(decorer);
      if (S.stockage) { d.stockage = S.bloc; d.reception = S.reception; }
    } else if (/^\/api\/galerie\/[^/]+$/.test(chemin)) {
      d = decorer(d, 0);
    }
    return repondre(d);
  }
  if (chemin === "/api/stockage/code") { S.codes++; return repondre({ code: "code-de-test-7f3a" }); }
  if (chemin === "/api/parametres/comptes") return repondre({ comptes: [{ handle: "un.compte", nom: "Un compte", abonnes: 12400, depuis: "2026-11-02" }], en_verification: [], refus: [] });
  if (chemin === "/api/galerie/menage") { const c = JSON.parse(p.request.postData || "{}"); S.menages.push(c); return repondre({ effaces: c.ids.length, octets: 9e9 }); }
  if (chemin.endsWith("/galerie/choisir")) {
    S.choisis.push(JSON.parse(p.request.postData || "{}"));
    if (S.choisir === "hors_ligne") return repondre({ erreur: "HORS_LIGNE", message: HORS }, 503);
    if (S.choisir === "tenir") { S.tenue = p.requestId; return undefined; }
  }
  return cdp.env("Fetch.continueRequest", { requestId: p.requestId });
}

before(async () => {
  if (SANS_CHROME) return;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-galerie-en-ligne-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { detached: true, stdio: "ignore" });
  nettoyages.push(async () => {
    const fini = new Promise((r) => { chrome.once("exit", r); setTimeout(r, 5000); });
    try { process.kill(-chrome.pid, "SIGKILL"); } catch { /* déjà fini */ }
    await fini;
    fs.rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  cdp = await ouvrirCdp(portC);
  cdp.on("Fetch.requestPaused", (p) => { intercepter(p).catch(() => cdp.env("Fetch.continueRequest", { requestId: p.requestId })); });
  await cdp.env("Fetch.enable", { patterns: [
    { urlPattern: "*/api/etat*", requestStage: "Response" }, { urlPattern: "*/api/galerie", requestStage: "Response" },
    { urlPattern: "*/api/galerie?pour=*", requestStage: "Response" }, { urlPattern: "*/api/galerie/20261219-*", requestStage: "Response" },
    { urlPattern: "*/api/stockage/*", requestStage: "Request" }, { urlPattern: "*/api/galerie/menage", requestStage: "Request" },
    { urlPattern: "*/galerie/choisir", requestStage: "Request" }, { urlPattern: "*/api/parametres/comptes", requestStage: "Request" }] });
  // Les appels de la page (pour compter les envois) et le flux d'événements (pour y pousser un événement « galerie »).
  await cdp.env("Page.addScriptToEvaluateOnNewDocument", { source: `window.__requetes = []; const f0 = window.fetch; window.fetch = (u, o = {}) => { try { window.__requetes.push({ url: String(u), methode: o.method || "GET", corps: o.body ? JSON.parse(o.body) : null }); } catch {} return f0(u, o); };
    const ES = window.EventSource; window.EventSource = function (...a) { const s = new ES(...a); window.__es = s; return s; }; window.EventSource.prototype = ES.prototype; Object.assign(window.EventSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });` });
});

after(async () => {
  cdp?.fermer();
  for (const f of nettoyages.reverse()) await f();
});

// Une Galerie de 8 fichiers (ids fixes, préfixe du 19/12) et deux reels : l'un avec sa face caméra (onglet Montage), l'autre
// dans un plan de tournage.
const IDS = Array.from({ length: 8 }, (_, i) => `20261219-1${String(i).padStart(5, "0")}-nu${String(i).padStart(2, "0")}`);
const TITRES = [["face", "Face caméra : le frigo vide"], ["b-roll", "Frigo ouvert, étagères pleines"], ["b-roll", "Sac de courses sur la table"], ["photo", "Liste de courses sur post-it"],
  ["b-roll", "Café posé sur le bureau"], ["b-roll", "Marche en ville au matin"], ["b-roll", "Clavier en gros plan"], ["b-roll", "Carnet ouvert, stylo"]];
const TAILLES = [612e6, 320e6, 320e6, 3.1e6, 210e6, 4.4e9, 180e6, 95e6];
async function studio(client = "yoan") {
  const m = monde();
  m.ecrire("depot/contenus/mon-frigo/script.md", "# Mon frigo\n\n## Texte complet\nOuvre ton frigo.\n\n## Légende\nLégende\n");
  m.contenu("mon-frigo", { titre: "Mon frigo est vide", valide: m.valider("mon-frigo", "# Mon frigo\n\n## Texte complet\nOuvre ton frigo.\n\n## Légende\nLégende\n") });
  m.ecrire("Contenu/mon-frigo/face/IMG_1.mov", "video");
  m.contenu("reel-plan", { titre: "Tes retours clients" });
  m.ecrire("depot/contenus/reel-plan/script.md", "# Tes retours clients\n\n## Légende\nLa légende.\n");
  m.ecrire("depot/tournages/2026-12-19-1000.json", JSON.stringify({ version: 1, id: "2026-12-19-1000", cree_le: "2026-12-19T10:00:00+01:00", contenus: ["reel-plan"], duree_estimee_min: 5,
    prises: [{ n: 1, type: "b-roll", contenus: [{ slug: "reel-plan", usages: [] }], ce_qu_on_voit: "ton bureau", duree_s: 6, lieu: "bureau", materiel: [], mouvements: [{ texte: "tu tapes au clavier", phrases: [] }] }] }));
  m.ecrire("depot/tournages/2026-12-19-1000.md", "# Plan\n");
  const g = new Galerie(path.join(m.racine, "Galerie"));
  fs.mkdirSync(g.fichiersD, { recursive: true });
  IDS.forEach((id, i) => {
    const [type, titre] = TITRES[i]; const ext = type === "photo" ? ".jpg" : ".mov";
    fs.writeFileSync(path.join(g.fichiersD, `${id}${ext}`), `media ${id}`);
    g.ecrireFiche({ id, type, type_par: "studio", fichier: `fichiers/${id}${ext}`, nom_origine: `IMG_${7800 + i}${ext.toUpperCase()}`, ajoute_le: new Date(Date.now() - (i + 1) * 3600e3).toISOString(),
      duree_s: type === "photo" ? null : 6 + i, orientation: "portrait", utilisations: [], taille: TAILLES[i],
      description: { titre, ce_qu_on_voit: titre, action: "Rien de spécial.", passages: [{ debut: 0, fin: 5 }], mots_cles: [] } });
  });
  g.reindexer();
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return { m, s, g };
}
const aller = async (s, route, attente) => {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}${route}` });
  await cdp.attendre(attente);
};
// La Galerie en ligne, telle que le contrat la décrit : un fichier seulement en ligne, un en route, un en erreur d'envoi.
function enLigne({ migration = true, menage = true, injoignable = false } = {}) {
  remettre();
  Object.assign(S, { stockage: true, parametres: true, reception: [{ type: "video", taille: 0, cloud: true }] });
  S.etats = { [IDS[1]]: { local: false, en_ligne: true, envoi: null }, [IDS[2]]: { local: false, en_ligne: true, envoi: null },
    [IDS[4]]: { local: true, en_ligne: false, envoi: "en_cours" }, [IDS[6]]: { local: true, en_ligne: false, envoi: "erreur" } };
  S.bloc = { en_ligne_octets: 412e9, sur_mac_octets: 38e9, cache_octets: 37e9, cache_max_octets: 40e9, cout_mois_eur: 6.2,
    migration: migration ? { total: 100, faits: 42, octets_total: 31e9, octets_faits: 13e9, reste_min: 25, erreurs: 0 } : null,
    rapatriement: null, menage: menage ? { ids: [IDS[5], IDS[7]], octets: 9e9 } : null, injoignable };
}
const texte = () => cdp.js(`return document.querySelector(".vue")?.innerText || ""`);

test("Galerie en ligne (braise) : signes des cartes, arrivée de l'iPhone, mise en ligne, ménage annulé puis confirmé", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s } = await studio("yoan");
  enLigne();
  await aller(s, "#/t/galerie", `return document.querySelectorAll(".gv-c .nuage-signe").length === 8`);
  const signes = await cdp.js(`return Object.fromEntries([...document.querySelectorAll(".gv-c")].map((li) => [li.dataset.id, { n: li.querySelector(".nuage-signe").dataset.nuage, t: li.querySelector(".nuage-signe").title, l: li.querySelector(".gv-b").getAttribute("aria-label") }]))`);
  assert.equal(signes[IDS[1]].n, "nuage"); assert.equal(signes[IDS[0]].n, "ordi");
  assert.equal(signes[IDS[1]].t, "En ligne : je le récupère sur ton Mac quand tu t'en sers.");
  assert.equal(signes[IDS[4]].t, "Sur ton Mac. Envoi en cours.");
  assert.equal(signes[IDS[6]].t, "Sur ton Mac. Je le mets en ligne dès que possible.");
  assert.match(signes[IDS[1]].l, /, en ligne$/); assert.match(signes[IDS[4]].l, /, sur ton mac$/);
  // Un fichier pas encore parti n'a rien d'alarmant : même signe que les autres fichiers du Mac, rien écrit sur la carte.
  assert.ok(!(await cdp.js(`return document.querySelector(".gv").innerText`)).includes("Envoi"));
  const t = await texte();
  assert.ok(t.includes("Une vidéo arrive de ton iPhone."), t);
  assert.ok(t.includes("Je mets ta Galerie en ligne : 42 sur 100, environ 25 min"), t);
  assert.ok(t.includes("2 vidéos jamais utilisées depuis 6 mois : 9 Go en ligne. Les effacer ?"), t);
  assert.ok(!t.includes("iCloud") && !t.includes("AirDrop") && !t.includes(TIRET));
  await cdp.capture("galerie-cartes-migration-iphone");
  // Ménage : la liste, puis « Annuler » : rien n'est envoyé.
  await cdp.js(`[...document.querySelectorAll(".nuage-menage button")].find((b) => b.innerText.trim() === "Voir la liste").click(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".nuage-menage-liste li").length === 2`);
  assert.deepEqual(await cdp.js(`return [...document.querySelectorAll(".nuage-menage-liste li .nuage-menage-nom")].map((x) => x.innerText)`), ["Marche en ville au matin", "Carnet ouvert, stylo"]);
  assert.equal(await cdp.js(`return document.activeElement.innerText.trim()`), "Annuler");
  await cdp.js(`document.querySelector(".nuage-menage").scrollIntoView({ block: "center" }); return 1;`);
  await cdp.capture("galerie-menage-propose");
  await cdp.js(`document.querySelector(".nuage-menage-non").click(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".nuage-menage-liste") && document.querySelector(".nuage-menage-ligne")`);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(S.menages.length, 0);
  assert.equal(await cdp.js(`return window.__requetes.filter((r) => r.url.includes("/menage")).length`), 0);
  // Confirmer : un seul envoi, avec les deux fichiers listés.
  await cdp.js(`[...document.querySelectorAll(".nuage-menage button")].find((b) => b.innerText.trim() === "Voir la liste").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".nuage-menage-oui")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-menage-oui").innerText.trim()`), "Oui, effacer les 2");
  await cdp.js(`document.querySelector(".nuage-menage-oui").click(); return 1;`);
  await cdp.attendre(`return [...document.querySelectorAll(".annonce")].some((a) => a.innerText.includes("C'est fait : 2 fichiers effacés"))`);
  assert.deepEqual(S.menages, [{ ids: [IDS[5], IDS[7]] }]);
  assert.equal(await cdp.js(`return window.__requetes.filter((r) => r.url.includes("/menage")).length`), 1);
  // La fiche d'un fichier seulement en ligne le dit.
  await aller(s, `#/t/galerie/${IDS[1]}`, `return document.querySelector(".nuage-tag")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-tag").innerText.trim()`), "En ligne");
  await aller(s, `#/t/galerie/${IDS[4]}`, `return document.querySelector(".nuage-tag")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-tag").innerText.trim()`), "Sur ton Mac, envoi en cours");
  // Le stockage ne répond pas : on le dit, sans rien bloquer.
  enLigne({ migration: false, menage: false, injoignable: true }); S.reception = [];
  await aller(s, "#/t/galerie", `return document.querySelector(".nuage-alerte")`);
  assert.ok((await texte()).includes("Ton stockage en ligne ne répond pas."));
  await cdp.capture("galerie-injoignable");
  assert.deepEqual(cdp.erreurs, []);
});

test("Galerie en ligne : onglet Montage, je récupère tes vidéos, puis hors ligne", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s } = await studio("yoan");
  enLigne({ migration: false, menage: false }); S.reception = [];
  await aller(s, "#/d/mon-frigo/montage", `return [...document.querySelectorAll("button")].some((b) => b.innerText.includes("Choisir dans la Galerie"))`);
  await cdp.js(`[...document.querySelectorAll("button")].find((b) => b.innerText.includes("Choisir dans la Galerie")).click(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".gv-choisir .gv-c").length >= 7`);
  assert.ok(await cdp.js(`return document.querySelector('.gv-choisir [data-ids="${IDS[1]}"] .nuage-signe[data-nuage="nuage"]') !== null`));
  // Deux fichiers en ligne et un sur le Mac : la réponse attend la fin du rapatriement.
  S.choisir = "tenir";
  for (const id of [IDS[1], IDS[2], IDS[4]]) await cdp.js(`document.querySelector('.gv-choisir [data-ids="${id}"] .gv-b').click(); return 1;`);
  await cdp.js(`document.querySelector(".gv-pied .bouton-plein").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".gal-multi .nuage-rapatriement")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-rapatriement").innerText.trim()`), "Je récupère tes vidéos : 0 sur 2, 640 Mo");
  // La progression arrive par l'événement « galerie » : mise à jour sur place.
  await cdp.js(`window.__es.dispatchEvent(new MessageEvent("galerie", { data: JSON.stringify({ le: new Date().toISOString(), rapatriement: { ids: ["${IDS[1]}", "${IDS[2]}"], octets_total: 640e6, octets_faits: 400e6 } }) })); return 1;`);
  await cdp.attendre(`return document.querySelector(".nuage-rapatriement").innerText.includes("1 sur 2")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-rapatriement").innerText.trim()`), "Je récupère tes vidéos : 1 sur 2, 640 Mo");
  await cdp.js(`document.querySelector(".nuage-rapatriement").scrollIntoView({ block: "center" }); return 1;`);
  await cdp.capture("montage-rapatriement");
  assert.deepEqual(S.choisis, [{ ids: [IDS[1], IDS[2], IDS[4]] }]);
  await cdp.env("Fetch.continueRequest", { requestId: S.tenue });
  await cdp.attendre(`return !document.querySelector(".nuage-rapatriement")`);
  // Hors ligne : la phrase reste dans la page, sans erreur rouge.
  S.choisir = "hors_ligne"; S.choisis = [];
  await cdp.js(`[...document.querySelectorAll("button")].find((b) => b.innerText.includes("Choisir dans la Galerie"))?.click(); return 1;`);
  await cdp.attendre(`return document.querySelector('.gv-choisir [data-ids="${IDS[5]}"] .gv-b')`);
  await cdp.js(`document.querySelector('.gv-choisir [data-ids="${IDS[5]}"] .gv-b').click(); return 1;`);
  await cdp.js(`document.querySelector(".gv-pied .bouton-plein").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".gal-multi .nuage-attente")`);
  assert.equal(await cdp.js(`return document.querySelector(".nuage-attente").innerText.trim()`), HORS);
  assert.equal(await cdp.js(`return document.querySelectorAll(".annonce-erreur").length`), 0);
  assert.equal(S.choisis.length, 1);
  await cdp.js(`document.querySelector(".nuage-attente").scrollIntoView({ block: "center" }); return 1;`);
  await cdp.capture("montage-hors-ligne");
  assert.deepEqual(cdp.erreurs, []);
});

test("Galerie en ligne : Paramètres, chiffres et code d'envoi copié sans être affiché", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s } = await studio("yoan");
  enLigne();
  await aller(s, "#/t/parametres", `return document.querySelector(".param-stockage")`);
  const t = await texte();
  assert.ok(t.includes("Ton stockage en ligne : 412 Go, environ 6 € ce mois-ci"), t);
  assert.ok(t.includes("Sur ton Mac : 38 Go sur 40"), t);
  assert.ok(t.replace(/\u00a0/g, " ").includes("touche « Envoyer au studio » (sur ton écran d'accueil) et choisis tes vidéos"), t);
  await cdp.js(`Object.defineProperty(navigator, "clipboard", { value: { writeText: async (x) => { window.__copie = x; } }, configurable: true }); return 1;`);
  await cdp.js(`[...document.querySelectorAll(".param-stockage button")].find((b) => b.innerText.includes("Copier ton code d'envoi")).click(); return 1;`);
  await cdp.attendre(`return window.__copie`);
  assert.equal(await cdp.js(`return window.__copie`), "code-de-test-7f3a");
  assert.equal(S.codes, 1);
  assert.ok(!(await cdp.js(`return document.body.innerText.includes("code-de-test-7f3a") || document.body.innerHTML.includes("code-de-test-7f3a")`)));
  await cdp.js(`document.querySelector(".param-code").scrollIntoView({ block: "center" }); return 1;`);
  await cdp.capture("parametres");
  assert.deepEqual(cdp.erreurs, []);
});

test("Galerie en ligne : plan de tournage et brief disent « Envoyer au studio », plus iCloud ni AirDrop", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s } = await studio("yoan");
  enLigne({ migration: false, menage: false }); S.reception = [];
  await aller(s, "#/t/tournage/2026-12-19-1000", `return document.querySelector(".prise-envoi .prise-idee")`);
  const carte = await cdp.js(`return document.querySelector(".prise-envoi").innerText`);
  assert.ok(carte.includes("Sur ton iPhone, touche Envoyer au studio et choisis tes vidéos"), carte);
  assert.ok(carte.includes("ce que tu envoies au studio va dans ta Galerie"), carte);
  const page = await texte();
  assert.ok(!/iCloud|AirDrop|Téléchargements/.test(page), page);
  // L'ancienne interface (code commun des autres clients) dit la même chose.
  process.env.STUDIO_INTERFACE = "avant";
  try {
    await aller(s, "#/t/galerie", `return document.querySelector(".gal-depot") && document.querySelectorAll(".gal-carte .nuage-signe").length === 8`);
    const t = await texte();
    assert.ok(t.includes("Sur ton iPhone, touche Envoyer au studio et choisis tes vidéos. Ce que tu envoies de ton iPhone arrive ici tout seul"), t);
    assert.ok(!/iCloud|AirDrop/.test(t), t);
    await aller(s, "#/d/reel-plan/brief", `return document.querySelector(".vue")?.innerText.includes("À tourner.")`);
    const b = await texte();
    assert.ok(b.includes("Après, sur ton iPhone, touche Envoyer au studio et choisis tes vidéos."), b);
  } finally { delete process.env.STUDIO_INTERFACE; }
  assert.deepEqual(cdp.erreurs, []);
});

// Le témoin : sans le réglage (Romain, témoins, Yoan sans « stockage »), rien de nouveau dans la page, aucun appel nouveau.
for (const [client, avant] of [["yoan", false], ["yoan", true], ["temoin", false]]) {
  test(`témoin sans stockage (${client}${avant ? ", page d'avant" : ""}) : aucun signe, aucune ligne, aucun appel nouveau`, { skip: SANS_CHROME && "pas de Chrome" }, async () => {
    // Yoan a le réglage depuis le 19/12 : son témoin le coupe (STUDIO_STOCKAGE=aucun, tests seulement).
    if (client === "yoan") process.env.STUDIO_STOCKAGE = "aucun";
    const { s } = await studio(client);
    remettre();
    if (avant) process.env.STUDIO_INTERFACE = "avant";
    try {
      const NOUVEAU = `return document.querySelectorAll('.nuage-signe, .nuage-ligne, .nuage-menage, .nuage-tag, .gv-droite, .param-stockage, [data-nuage]').length`;
      await aller(s, "#/t/galerie", `return document.querySelectorAll(".gv-c, .gal-carte").length === 8`);
      assert.equal(await cdp.js(NOUVEAU), 0);
      const t = await texte();
      assert.ok(!t.includes("Envoyer au studio") && !t.includes("iPhone") && !t.includes("en ligne"), t);
      await aller(s, `#/t/galerie/${IDS[1]}`, `return document.querySelector(".vue-etiquettes")`);
      assert.equal(await cdp.js(NOUVEAU), 0);
      await aller(s, "#/d/mon-frigo/montage", `return [...document.querySelectorAll("button")].some((b) => b.innerText.includes("Choisir dans la Galerie"))`);
      await cdp.js(`[...document.querySelectorAll("button")].find((b) => b.innerText.includes("Choisir dans la Galerie")).click(); return 1;`);
      await cdp.attendre(`return document.querySelectorAll(".gv-choisir .gv-c, .gal-mini-multi li, .gal-mini li").length >= 1`);
      assert.equal(await cdp.js(NOUVEAU), 0);
      await aller(s, "#/t/tournage/2026-12-19-1000", `return document.querySelector(".prise-envoi, .prise")`);
      assert.ok(!(await texte()).includes("Envoyer au studio"));
      assert.equal(await cdp.js(`return window.__requetes.filter((r) => /\\/api\\/stockage|\\/rapatrier|\\/menage/.test(r.url)).length`), 0);
    } finally { delete process.env.STUDIO_INTERFACE; delete process.env.STUDIO_STOCKAGE; }
    assert.deepEqual(cdp.erreurs, []);
  });
}

test("textes de la Galerie en ligne : ni tiret long, ni nom d'outil", () => {
  const dossier = fileURLToPath(new URL("../../interface/app/", import.meta.url));
  const t = fs.readFileSync(path.join(dossier, "nuage.js"), "utf8");
  assert.ok(!t.includes(TIRET));
  const chaines = [...t.matchAll(/(["`])((?:(?!\1).)*?)\1/g)].map((x) => x[2]).filter((x) => /[a-zà-ÿ] [a-zà-ÿ]/i.test(x));
  for (const c of chaines) assert.ok(!/\bR2\b|Cloudflare|bucket|\bcache\b|AirDrop|iCloud/i.test(c), c);
});
