// L'interface « braise » cliquée dans un vrai Chrome sans fenêtre (19/12/2026). Chez Yoan (réglage "interface": "2") :
// la navigation en haut, le logo, sombre ; Poster = le calendrier et sa fenêtre (choix, puis le récapitulatif réglable,
// en simulation, rien cliqué qui publie) ; le clic droit sur un contenu ; la liste déroulante du studio garde le vrai
// <select> et ses événements ; le plan de tournage en storyboard coche par le serveur. Chez le témoin : rien de tout ça.
// Sans Chrome sur la machine : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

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
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-braise-"));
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


const page = async (s, route, attente) => {
  await cdp.env("Page.navigate", { url: `http://127.0.0.1:${s.config.port}/?t=${s.jeton}${route}` });
  await cdp.attendre(attente);
};

test("braise chez Yoan : barre du haut, Poster en fenêtre, clic droit, liste du studio, plan cliqué", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, m, appels, fin } = await studio("yoan");
  nettoyages.push(fin);
  await page(s, "#/", `return document.querySelectorAll(".nav-braise .entree").length >= 4 && document.querySelector(".b-hero")`);
  assert.deepEqual(await cdp.js(`return { theme: document.documentElement.dataset.theme, logo: !!document.querySelector(".marque .logo-tuile svg"),
    nav: [...document.querySelectorAll(".nav-braise .entree")].map((x) => x.innerText.trim().replace(/\\s*\\d+$/, "")), arbre: document.querySelectorAll(".arbre .entree").length }`),
    { theme: "dark", logo: true, nav: ["Vue d'ensemble", "Poster", "Tournages", "Ressources", "Galerie"], arbre: 0 });
  // Poster : la fenêtre, le choix, puis le récapitulatif (aucun clic sur « Programmer »).
  await page(s, "#/t/publier", `return document.querySelector(".cal .pc-poster")`);
  await cdp.js(`document.querySelector(".pc-poster").click(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".pc-boite .po-t").length === 2`);
  await cdp.js(`document.querySelector(".pc-boite .po-t").click(); document.querySelector(".pc-boite .pc-regler").click(); return 1;`);
  await cdp.attendre(`return [...document.querySelectorAll(".pc-boite .recap-boutons button")].some((b) => !b.hidden)`, 30000);
  assert.equal(appels().filter((x) => x.argv[0] === "publier").length, 0, "rien n'est parti");
  await cdp.js(`document.querySelector(".pc-boite .pc-fermer").click(); return 1;`);
  await cdp.attendre(`return !document.querySelector(".pc-boite")`);
  // Clic droit sur un contenu : le menu du studio (Ouvrir, étiquette, mettre de côté), Échap le ferme.
  await page(s, "#/", `return document.querySelector(".arbre .ligne.dossier")`);
  const r = await cdp.js(`const b = document.querySelector(".arbre .ligne.dossier").getBoundingClientRect(); return { x: b.left + 30, y: b.top + 12 };`);
  for (const type of ["mousePressed", "mouseReleased"]) await cdp.env("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "right", clickCount: 1 });
  await cdp.attendre(`return document.querySelector(".menu-c")`);
  const menu = await cdp.js(`return [...document.querySelectorAll(".menu-c button")].map((b) => b.innerText.trim())`);
  assert.equal(menu[0], "Ouvrir"); assert.ok(menu.includes("Mettre de côté"), menu.join(", "));
  await cdp.touche("Escape", "Escape", 27);
  await cdp.attendre(`return !document.querySelector(".menu-c")`);
  // La liste du studio : le <select> reste (caché), un choix dans la liste change sa valeur et prévient le code.
  await page(s, "#/t/galerie", `return document.querySelector(".gv-outils .ld-b")`);
  await cdp.js(`window.__chg = 0; document.querySelector(".gv-outils select").addEventListener("change", () => window.__chg++); document.querySelector(".gv-outils .ld-b").click(); return 1;`);
  await cdp.attendre(`return document.querySelectorAll(".ld-pop button").length === 3`);
  await cdp.js(`document.querySelectorAll(".ld-pop button")[1].click(); return 1;`);
  assert.deepEqual(await cdp.js(`return { v: document.querySelector(".gv-outils select").value, chg: window.__chg, b: document.querySelector(".gv-outils .ld-b").innerText.trim(), pop: !!document.querySelector(".ld-pop") }`),
    { v: "anciens", chg: 1, b: "Plus anciens", pop: false });
  // Le plan de tournage : storyboard, un clic sur la case coche par le serveur ; « Je ne la fais pas » aussi.
  m.ecrire("depot/tournages/2026-12-19-1000.json", JSON.stringify({ version: 1, id: "2026-12-19-1000", cree_le: "2026-12-19T10:00:00+01:00", contenus: ["reel-a"], duree_estimee_min: 5,
    prises: [{ n: 1, type: "b-roll", contenus: [{ slug: "reel-a", usages: [] }], ce_qu_on_voit: "ton bureau", duree_s: 6, lieu: "bureau", materiel: [], mouvements: [{ texte: "tu tapes au clavier", phrases: [] }] },
      { n: 2, type: "b-roll", contenus: [{ slug: "reel-a", usages: [] }], ce_qu_on_voit: "ton café", duree_s: 5, lieu: "cuisine", materiel: [], mouvements: [{ texte: "tu poses ta tasse", phrases: [] }] }] }));
  m.ecrire("depot/tournages/2026-12-19-1000.md", "# Plan\n");
  await page(s, "#/t/tournage/2026-12-19-1000", `return document.querySelectorAll(".sb-p .sb-cadre").length === 2`);
  await cdp.js(`document.querySelector('.sb-cadre[data-n="1"]').click(); return 1;`);
  await cdp.attendre(`return document.querySelector('.sb-cadre[data-n="1"][aria-pressed="true"]')`);
  const suivi = JSON.parse(fs.readFileSync(path.join(m.env.STUDIO_HOME, "tournages", "2026-12-19-1000.json"), "utf8"));
  assert.deepEqual(suivi.coches, [1]);
  await cdp.js(`[...document.querySelectorAll(".prise-sauter")].find((b) => /ne la fais pas/.test(b.innerText) && b.closest('[data-n="2"]')).click(); return 1;`);
  await cdp.attendre(`return document.querySelector('.sb-p.saut[data-n="2"]')`);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.env.STUDIO_HOME, "tournages", "2026-12-19-1000.json"), "utf8")).sautees, [2]);
  assert.deepEqual(cdp.erreurs, []);
});

test("braise : le témoin (sans le réglage) garde la page d'avant", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, fin } = await studio("temoin");
  nettoyages.push(fin);
  await page(s, "#/", `return document.querySelector(".arbre .entree")`);
  assert.deepEqual(await cdp.js(`return { nav: !!document.querySelector(".nav-braise"), logo: !!document.querySelector(".logo-tuile"), entrees: document.querySelectorAll(".arbre .entree").length,
    interface: document.documentElement.dataset.interface || null, feuilles: [...document.querySelectorAll("link[rel=stylesheet]")].some((l) => /braise|pages\\.css/.test(l.href)) }`),
    { nav: false, logo: false, entrees: await cdp.js(`return document.querySelectorAll(".arbre .entree").length`), interface: null, feuilles: false });
  assert.ok(await cdp.js(`return document.querySelectorAll(".arbre .entree").length >= 3`));
  assert.deepEqual(cdp.erreurs, []);
});

// Retours de Yoan du 19/12 : le brief à versions montre des choix (accroche, fin) et le script complet de la version
// choisie ; la barre d'avancement d'une carte est toujours sous l'étiquette ; un choix de période des chiffres ne fait pas
// bouger la page (mesuré dans WebKit à part : Chrome masque le saut par son ancrage de défilement, ici on vérifie que la
// vue d'ensemble redessinée garde son défilement même sans ancrage).
test("braise : brief à versions en choix et script assemblé, barre sous l'étiquette, chiffres sans saut", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, m, fin } = await studio("yoan");
  nettoyages.push(fin);
  const DOS = path.join(import.meta.dirname, "..", "..", "tests-communs", "test-accroches");
  const SLUG = "ton-tableur-te-fait-perdre-des-clients";
  m.ecrire(`depot/outils/brief.py`, `#!/usr/bin/env python3\n"""Faux brief.py. VERSIONS_ESSAI"""\nimport sys\nif sys.argv[1:2] == ["lire"]:\n    print(open(${JSON.stringify(path.join(DOS, "brief-lire-face.json"))}).read())\n`);
  m.ecrire("copie-mac/outils/zernio.py", `${FAUX}\n# TEST_ACCROCHES\n`);
  m.contenu(SLUG, { titre: "Ton tableur te fait perdre des clients", format: "reel" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, fs.readFileSync(path.join(DOS, "script-versions-face.md"), "utf8"));
  const brief = JSON.parse(fs.readFileSync(path.join(DOS, "brief-lire-face.json"), "utf8"));
  await page(s, `#/d/${SLUG}/brief`, `return document.querySelector(".sv-barre")`);
  // Revu le soir (19/12) : un sélecteur commun collé en haut de la zone, le script d'un seul bloc sur toute la largeur, la
  // légende de la version choisie en dessous.
  const lire = () => cdp.js(`return { choisis: [...document.querySelectorAll(".sv-barre .vs-choix.choisi")].map((b) => b.innerText.trim()),
    pastilles: [...document.querySelectorAll(".sv-barre .vs-choix")].map((b) => b.innerText.trim()),
    debut: document.querySelector(".br-versions .sv-debut").innerText.trim(), separations: document.querySelectorAll(".br-versions .sc-acc, .br-versions .sv-fin").length,
    tableau: !!document.querySelector(".vb-tableau"), colle: getComputedStyle(document.querySelector(".sv-barre")).position,
    ordre: [...document.querySelector(".sv-zone").children].map((x) => x.className), legende: document.querySelector(".sv-bas .br-leg .br-corps")?.innerText.trim(),
    retoucheLegende: !!document.querySelector(".sv-bas .br-leg [aria-label='Retoucher']"),
    texte: [...document.querySelectorAll(".br-versions .sv .sc-p")].map((p) => p.innerText.trim()).join("\\n\\n") }`);
  let e = await lire();
  assert.deepEqual(e.pastilles, ["Accroche 1", "Accroche 2", "Accroche 3", "Accroche 4", "Accroche 5", "Fin essai (abonne-toi)", "Fin reel normal"]);
  assert.deepEqual(e.choisis, ["Accroche 1", "Fin essai (abonne-toi)"]);
  assert.equal(e.tableau, false, "plus de tableau des versions");
  assert.equal(e.colle, "sticky");
  assert.deepEqual(e.ordre, ["sv-barre", "br-s br-script br-versions", "sv-bas"], "sélecteur, script, légende dessous");
  assert.equal(e.separations, 0, "le script d'un seul bloc");
  assert.ok(e.legende.includes(brief.versions.liste[0].legende), "légende de l'essai V1");
  assert.equal(e.retoucheLegende, false, "la légende d'un essai se copie, elle ne se retouche pas ici");
  const v3 = brief.versions.liste[2];
  await cdp.js(`[...document.querySelectorAll(".sv-barre .vs-choix")].find((b) => b.innerText.trim() === "Accroche 3").click(); return 1;`);
  e = await lire();
  assert.ok(e.legende.includes(v3.legende), "légende de l'essai V3");
  await cdp.js(`[...document.querySelectorAll(".sv-barre .vs-choix")].find((b) => b.innerText.trim() === "Fin reel normal").click(); return 1;`);
  e = await lire();
  assert.deepEqual(e.choisis, ["Accroche 3", "Fin reel normal"]);
  assert.ok(e.texte.startsWith(v3.texte) && e.texte.endsWith(brief.versions.fin_normale), e.texte.slice(0, 80));
  assert.match(e.debut, new RegExp(`^Début : Face caméra, ${v3.debut.cadrage}`));
  assert.ok(e.texte.includes(brief.versions.corps_debut), "le corps commun est là");
  assert.ok(!e.texte.includes(brief.versions.liste[0].texte), "pas l'accroche de V1 dans la version 3");
  assert.ok(e.legende.includes(brief.legende.split("\n")[0].trim()), "légende du reel normal");
  assert.equal(e.retoucheLegende, true, "la légende du reel normal se retouche");
  // Copier : le script de la version choisie, accroche + corps + fin.
  const copie = await cdp.js(`let t = null; navigator.clipboard.writeText = async (x) => { t = x; }; document.querySelector(".br-versions .br-outils button[aria-label='Copier']").click(); await new Promise((r) => setTimeout(r, 200)); return t;`);
  assert.ok(copie.startsWith(v3.texte) && copie.endsWith(brief.versions.fin_normale) && copie.includes(brief.versions.corps_debut), copie.slice(0, 80));
  // La barre d'avancement de chaque carte sous son étiquette, quelle que soit sa longueur.
  const barres = await cdp.js(`return [...document.querySelectorAll(".arbre .ligne.dossier")].map((l) => { const m = l.querySelector(".ligne-meta"); const b = l.querySelector(".progression, .barre-montage");
    return m && b ? b.getBoundingClientRect().top >= m.getBoundingClientRect().bottom - 1 : null; }).filter((x) => x !== null)`);
  assert.ok(barres.length >= 1 && barres.every(Boolean), JSON.stringify(barres));
  // Vue d'ensemble : sans ancrage de défilement (comme WebKit), un choix de période garde la page où elle est.
  await page(s, "#/", `return document.querySelector(".b-hero")`);
  await cdp.js(`const st = document.createElement("style"); st.textContent = "*{overflow-anchor:none!important} .vue-accueil{min-height:3000px}"; document.head.append(st); return 1;`);
  // WebKit remet la colonne en haut quand son contenu est remplacé : on le rejoue ici (contenu vidé, mise en page lue).
  await cdp.js(`const r = document.querySelector(".col-vue"); const f = r.replaceChildren.bind(r); r.replaceChildren = (...n) => { f(); void r.scrollHeight; r.scrollTop = 0; f(...n); }; r.scrollTop = 400; return 1;`);
  const avant = await cdp.js(`return document.querySelector(".col-vue").scrollTop`);
  assert.ok(avant > 0, "la colonne défile");
  await cdp.js(`window.studio.vue.afficher(); return 1;`);
  assert.equal(await cdp.js(`return document.querySelector(".col-vue").scrollTop`), avant);
  assert.deepEqual(cdp.erreurs, []);
});

// Brief à versions sans face caméra (plans et texte d'ouverture) : le début dit le plan d'ouverture, en une ligne discrète.
test("braise : brief à versions en plans, le début est le plan d'ouverture", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  const { s, m, fin } = await studio("yoan");
  nettoyages.push(fin);
  const DOS = path.join(import.meta.dirname, "..", "..", "tests-communs", "test-accroches");
  const SLUG = "deux-types-de-coachs";
  m.ecrire(`depot/outils/brief.py`, `#!/usr/bin/env python3\n"""Faux brief.py. VERSIONS_ESSAI"""\nimport sys\nif sys.argv[1:2] == ["lire"]:\n    print(open(${JSON.stringify(path.join(DOS, "brief-lire-plans-texte.json"))}).read())\n`);
  m.ecrire("copie-mac/outils/zernio.py", `${FAUX}\n# TEST_ACCROCHES\n`);
  m.contenu(SLUG, { titre: "Deux types de coachs", format: "reel" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, fs.readFileSync(path.join(DOS, "script-versions-plans-texte.md"), "utf8"));
  const brief = JSON.parse(fs.readFileSync(path.join(DOS, "brief-lire-plans-texte.json"), "utf8"));
  await page(s, `#/d/${SLUG}/brief`, `return document.querySelector(".sv-barre")`);
  const e = await cdp.js(`return { debut: document.querySelector(".br-versions .sv-debut").innerText.trim(), premier: document.querySelector(".br-versions .sv .sc-p").innerText.trim(),
    separations: document.querySelectorAll(".br-versions .sc-acc, .br-versions .sv-fin").length }`);
  assert.match(e.debut, /^Début : .+, (à tourner|dans ta Galerie)$/);
  assert.ok(!/plan \d/.test(e.debut), e.debut);
  assert.equal(e.premier, brief.versions.liste[0].texte);
  assert.equal(e.separations, 0);
  assert.deepEqual(cdp.erreurs, []);
});
