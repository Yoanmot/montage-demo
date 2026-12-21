// La page « Poster » en calendrier, cliquée dans un vrai Chrome sans fenêtre (studio de Yoan, 04/12/2026) : ce que la
// page envoie au clic sur « Programmer », champ par champ (leçon du 02/12 : un champ retouché doit aller jusqu'à la
// requête). Deux parcours, simulation seulement, outils du dépôt remplacés par des faux qui notent leurs appels :
//   - le lot : « Poster des contenus », deux reels cochés, « Instagram » et l'heure posés pour les deux dans « pour les
//     2 », puis un seul réglé à part (son jour) et une légende retouchée sur l'autre ; « Programmer les 2 ».
//   - le glisser : un reel lâché sur un jour (l'heure habituelle des reels), le jour d'une déclinaison prévue
//     (avertissement, pas de blocage) ; « Programmer ».
// La vidéo YouTube est dans le tiroir, grisée, ni glissable ni cochable. Sans Chrome sur la machine : sauté.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
// La page d'avant (calendrier avec tiroir, récapitulatif en panneau) : l'interface « braise » a ses propres parcours.
process.env.STUDIO_INTERFACE = "avant";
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
elif outil == "zernio.py" and cmd in ("verifier", "publier") and "youtube" in sys.argv:
    # Une vidéo YouTube (11/12/2026) : le bloc YouTube de la vraie sortie.
    slug = sys.argv[2]
    t = "Mon système de contenu, de A à Z"
    if "--titre-fichier" in sys.argv:
        t = open(sys.argv[sys.argv.index("--titre-fichier") + 1], encoding="utf-8").read().strip()
    d = "Ce que je fais chaque semaine.\nEt pourquoi ça tient."
    vis = sys.argv[sys.argv.index("--visibilite") + 1] if "--visibilite" in sys.argv else "public"
    print("CONTENU %s (youtube) sur @ia.yoan" % slug)
    print("PLATEFORMES youtube")
    print("YOUTUBE compte=6b1c54b1dd05d6b9f2a3ae4a nom=iayoan")
    print("TITRE_YOUTUBE (contenus/%s/script.md, %d caractères) :" % (slug, len(t)))
    print(t)
    print("DESCRIPTION_YOUTUBE (contenus/%s/script.md, %d caractères) :" % (slug, len(d)))
    print(d)
    print("VISIBILITE %s" % vis)
    print("MINIATURE aucune")
    print("MOT aucun")
    print("OK youtube")
    if cmd == "verifier":
        print("OK prêt")
    else:
        print("REQUETE 3-post POST x/v1/posts")
        print(json.dumps({"content": d, "mediaItems": [{"type": "video", "url": "u"}], "platforms": [{"platform": "youtube",
              "accountId": "6b1c54b1dd05d6b9f2a3ae4a", "platformSpecificData": {"title": t, "visibility": vis}}]}, ensure_ascii=False, indent=2))
        print("SIMULATION_OK")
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
const JOUR_GLISSE = C.plusJours(AUJ, 3);
// Ce que la page enregistre de chaque requête (avant tout script de la page).
const ESPION = `window.__requetes = []; const f0 = window.fetch; window.fetch = (u, o = {}) => { try { window.__requetes.push({ url: String(u), corps: o.body ? JSON.parse(o.body) : null }); } catch {} return f0(u, o); };`;

before(async () => {
  if (SANS_CHROME) return;
  m = monde();
  journal = path.join(m.racine, "outils.jsonl");
  for (const e of [m.env, process.env]) Object.assign(e, { FAUX_OUTILS_LOG: journal, FAUX_DEPOT: m.depot });
  for (const n of ["ressource.py", "zernio.py"]) { m.ecrire(`depot/outils/${n}`, FAUX); m.ecrire(`copie-mac/outils/${n}`, FAUX); }
  for (const [slug, titre] of [["reel-a", "Tes retours clients"], ["reel-b", "Le message d'accueil"], ["reel-c", "Tes 5 questions clients"], ["video-yt", "Mon système de contenu"]]) {
    m.contenu(slug, { titre, format: slug === "video-yt" ? "youtube" : "reel" });
    if (slug !== "video-yt") m.ecrire(`depot/contenus/${slug}/script.md`, `# ${titre}\n\n## Légende\nLa légende de ${slug}.\n`);
    m.ecrire(`Contenu/${slug}/face/rush-monte.mp4`, "video");
  }
  // Une déclinaison prévue le jour où l'on glissera reel-c (avertissement attendu, pas de blocage).
  m.json("depot/propositions/2026-12-04-0710.json", { version: 1, cree_le: "2026-12-04T07:10:00+01:00", demande: "Déclinaisons", idees: [{
    id: "2026-12-04-0710-01", titre: "Le tableur, version carrousel", format: "carrousel", angle: "", accroche: null,
    source: { type: "declinaison", ref: "reel-x" }, declinaison_de: "reel-x", garde: "le tableur", poster_vers: JOUR_GLISSE,
    pourquoi_maintenant: "", statut: "proposee", date_statut: null, raison_refus: null, slug: null }] });
  // La semaine des déclinaisons est faite : le studio ne lance rien à son ouverture.
  m.json("depot/declinaisons/etat.json", { version: 1, semaines: { [C.lundiDe(AUJ)]: { examines: [] } } });
  s = await demarrer({ env: m.env, silencieux: true });
  port = s.config.port;
  const portC = await libre();
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-poster-"));
  chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${portC}`, `--user-data-dir=${profil}`, "--use-mock-keychain", "--password-store=basic",
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { detached: true, stdio: "ignore" });
  // Arrêt par groupe de processus, attendu, puis le profil retiré (Chrome écrit encore dedans quelques instants).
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
  await cdp.attendre(`return document.querySelector(".pc-poster") && document.querySelectorAll(".pc-pret").length === 4`);
  await cdp.js("window.__requetes.length = 0; return 1;");
}
const dernierConfirmer = () => cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/publication/confirmer")).pop()?.corps || null`);

test("tiroir : la vidéo YouTube se programme comme un reel (chaîne reliée) ; au clic, YouTube seul, avec sa visibilité", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  const t = await cdp.js(`return [...document.querySelectorAll(".pc-pret")].map((b) => ({ slug: b.dataset.slug, gris: b.getAttribute("aria-disabled"), glisse: b.draggable, texte: b.innerText }))`);
  const yt = t.find((x) => x.slug === "video-yt");
  assert.equal(yt.gris, null); assert.equal(yt.glisse, true);
  assert.match(yt.texte, /Vidéo YouTube montée/);
  assert.deepEqual(t.filter((x) => x.glisse).map((x) => x.slug).sort(), ["reel-a", "reel-b", "reel-c", "video-yt"]);
  // Un clic : le panneau, son bloc YouTube (une seule case, pas cochée), titre et description du brief.
  await cdp.js(`document.querySelector('.pc-pret[data-slug="video-yt"]').click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".rp-bloc-youtube .recap-texte-titre_youtube")`);
  const p = await cdp.js(`const n = document.querySelector(".recap-ligne-youtube"); return { cases: [...n.querySelectorAll(".rp-plateformes input")].map((x) => ({ id: x.id, coche: x.checked })),
    titre: n.querySelector(".recap-texte-titre_youtube").value, miniature: n.querySelector(".rp-bloc-youtube").innerText, bouton: document.querySelector(".recap-boutons .bouton-accent").disabled }`);
  assert.deepEqual(p.cases, [{ id: "rp-yt-video-yt", coche: false }], "une seule case, jamais cochée d'office");
  assert.equal(p.titre, "Mon système de contenu, de A à Z");
  assert.match(p.miniature, /Sans miniature, YouTube prend une image de la vidéo\./);
  assert.equal(p.bouton, true, "rien de coché : rien ne part");
  await cdp.js(`const x = document.getElementById("rp-yt-video-yt"); x.click(); const v = document.querySelector(".rp-visibilite"); v.value = "unlisted"; v.dispatchEvent(new Event("change")); return 1;`);
  await cdp.attendre(`return !document.querySelector(".recap-boutons .bouton-accent").disabled`);
  await cdp.js(`document.querySelector(".recap-boutons .bouton-accent").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`);
  const corps = await dernierConfirmer();
  assert.deepEqual(corps.plateformes, { "video-yt": ["youtube"] });
  assert.deepEqual(corps.youtube, { "video-yt": { visibilite: "unlisted" } });
  const res = await cdp.js(`return document.querySelector(".recap-resultats").innerText`);
  assert.match(res, /Simulation, rien n'est parti/);
  assert.match(res, /Les gens qui ont le lien/);
  const pub = appels().filter((a) => a.outil === "zernio.py" && a.argv[0] === "publier").pop();
  assert.ok(pub.argv.includes("youtube") && !pub.argv.includes("--envoyer"));
});

test("lot : « pour les 2 » puis un réglé seul ; au clic, seuls les champs voulus partent, en simulation", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await cdp.js(`document.querySelector(".pc-poster").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-choix-reel-a")`);
  await cdp.js(`for (const id of ["pc-choix-reel-a", "pc-choix-reel-b"]) document.getElementById(id).click(); document.querySelector(".pc-regler").click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".pc-lot") && [...document.querySelectorAll(".recap-boutons button")].some((b) => !b.hidden)`);
  // Rien n'est coché d'office.
  assert.deepEqual(await cdp.js(`return [...document.querySelectorAll(".rp-plateformes input")].map((x) => x.checked)`), [false, false, false, false]);
  // Pour les 2 : Instagram, et l'heure des reels.
  await cdp.js(`const b = [...document.querySelectorAll(".pc-bascule")].find((x) => x.innerText.trim() === "Instagram"); b.click(); return 1;`);
  await cdp.js(`const i = document.querySelector(".pc-heure input"); i.value = "19:05"; i.dispatchEvent(new Event("change", { bubbles: true })); return 1;`);
  // Dans l'ordre du panneau (par titre : « Le message d'accueil » avant « Tes retours clients »).
  const lot = C.appliquerLot([{ slug: "reel-b", format: "reel" }, { slug: "reel-a", format: "reel" }], { heures: { reel: "18:30", carrousel: "12:15" }, joursHabituels: ["mardi", "jeudi", "dimanche"], auj: AUJ });
  const attendu = { "reel-a": `${lot.get("reel-a").slice(0, 10)} 19:05`, "reel-b": `${lot.get("reel-b").slice(0, 10)} 19:05` };
  const tetes = await cdp.js(`return [...document.querySelectorAll(".pc-item-resume")].map((x) => x.innerText)`);
  assert.match(tetes[0], /19:05/); assert.match(tetes[1], /19:05/);
  assert.match(await cdp.js(`return document.querySelector(".pc-lot-resume").innerText`), /^2 contenus, du /);
  assert.ok(tetes.every((x) => /Instagram/.test(x) && !/changé ici/.test(x)), tetes.join(" | "));
  // Grille : les deux « nouveau » à leur place.
  const nouveaux = await cdp.js(`return [...document.querySelectorAll(".pc-ev-nouveau")].map((x) => x.closest(".pc-case")?.dataset.jour)`);
  assert.deepEqual(nouveaux.sort(), [attendu["reel-a"].slice(0, 10), attendu["reel-b"].slice(0, 10)].sort());
  // reel-b réglé seul : un autre jour (même heure).
  const soloJour = C.plusJours(AUJ, 9);
  await cdp.js(`const t = document.querySelector("#pc-corps-reel-b").previousElementSibling; if (t.getAttribute("aria-expanded") === "false") t.click();
    const d = document.querySelector("#pc-corps-reel-b input[type=date]"); d.value = "${soloJour}"; d.dispatchEvent(new Event("change", { bubbles: true })); return 1;`);
  attendu["reel-b"] = `${soloJour} 19:05`;
  assert.match(await cdp.js(`return document.querySelector("#pc-corps-reel-b").previousElementSibling.innerText`), /changé ici/);
  // reel-a : sa légende retouchée.
  await cdp.js(`const z = document.querySelector("#pc-corps-reel-a textarea.recap-texte-legende"); z.value = "Ma légende retouchée pour le lot."; z.dispatchEvent(new Event("input", { bubbles: true })); return 1;`);
  const n = appels().length;
  const bouton = await cdp.js(`const b = [...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden); return { texte: b.innerText.trim(), off: b.disabled }`);
  assert.deepEqual(bouton, { texte: "Programmer les 2", off: false });
  await cdp.js(`[...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden).click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`, 30000);
  const corps = await dernierConfirmer();
  assert.deepEqual(Object.keys(corps).sort(), ["plateformes", "quands", "recap_id", "textes", "tiktok"]);
  assert.deepEqual(corps.quands, attendu);
  assert.deepEqual(corps.plateformes, { "reel-a": ["instagram"], "reel-b": ["instagram"] });
  assert.deepEqual(corps.textes, { "reel-a": { legende: "Ma légende retouchée pour le lot." } }, "seule la retouche faite part, pour son contenu seulement");
  assert.deepEqual(corps.tiktok, {}, "TikTok pas coché : aucun accord donné");
  const res = await cdp.js(`return document.querySelector(".recap-resultats").innerText`);
  assert.match(res, /Simulation, rien n'est parti/);
  const pub = appels().slice(n).filter((x) => x.argv[0] === "publier");
  assert.deepEqual(pub.map((x) => [x.argv[1], x.argv[x.argv.indexOf("--quand") + 1]]).sort(), Object.entries(attendu).sort());
  assert.ok(pub.every((x) => !x.argv.includes("--envoyer") && !x.ecriture.length), "rien ne part en simulation");
  assert.deepEqual(cdp.erreurs, []);
});

test("glisser un reel sur un jour : l'heure habituelle ; le jour d'une déclinaison avertit sans bloquer ; un seul « Programmer »", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  await cdp.attendre(`return document.querySelector('.pc-case[data-jour="${JOUR_GLISSE}"]')`);
  assert.equal(await cdp.js(`return document.querySelector('.pc-case[data-jour="${JOUR_GLISSE}"] .pc-ev-declinaison') ? 1 : 0`), 1, "la déclinaison prévue est dans sa case");
  await cdp.js(`const dt = new DataTransfer(); const src = document.querySelector('.pc-pret[data-slug="reel-c"]'); const cible = document.querySelector('.pc-case[data-jour="${JOUR_GLISSE}"]');
    src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    cible.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    cible.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); return 1;`);
  await cdp.attendre(`return document.querySelector(".pc-item") && [...document.querySelectorAll(".recap-boutons button")].some((b) => !b.hidden)`);
  assert.equal(await cdp.js(`return document.querySelector(".pc-lot") ? 1 : 0`), 0, "un seul contenu : pas de bloc « pour les N »");
  assert.equal(await cdp.js(`return document.querySelector(".pc-item input[type=date]").value + " " + document.querySelector(".pc-item input[type=time]").value`), `${JOUR_GLISSE} 18:30`);
  assert.equal(await cdp.js(`return document.querySelector('.pc-case[data-jour="${JOUR_GLISSE}"] .pc-ev-nouveau') ? 1 : 0`), 1);
  const avert = await cdp.js(`const a = document.querySelector(".pc-avertir"); return a.hidden ? null : a.innerText`);
  assert.match(avert, /Une déclinaison est prévue ce jour-là/);
  await cdp.js(`document.querySelector(".pc-item .rp-plateformes input").click(); return 1;`);
  const n = appels().length;
  const b = await cdp.js(`const b = [...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden); return { texte: b.innerText.trim(), off: b.disabled }`);
  assert.deepEqual(b, { texte: "Programmer", off: false }, "l'avertissement ne bloque pas");
  await cdp.js(`[...document.querySelectorAll(".pc-recap .recap-boutons button")].find((x) => !x.hidden).click(); return 1;`);
  await cdp.attendre(`return document.querySelector(".recap-resultats")`, 30000);
  const corps = await dernierConfirmer();
  assert.deepEqual(corps.quands, { "reel-c": `${JOUR_GLISSE} 18:30` });
  assert.deepEqual(corps.plateformes, { "reel-c": ["instagram"] });
  assert.deepEqual(corps.textes, {}, "rien de retouché : aucun texte");
  const pub = appels().slice(n).filter((x) => x.argv[0] === "publier");
  assert.equal(pub.length, 1);
  assert.equal(pub[0].argv[pub[0].argv.indexOf("--quand") + 1], `${JOUR_GLISSE} 18:30`);
  assert.deepEqual(cdp.erreurs, []);
});

test("filtres : la fenêtre s'ouvre, un choix part au serveur et le bouton montre qu'on n'est plus au défaut", { skip: SANS_CHROME && "pas de Chrome" }, async () => {
  await ouvrirPoster();
  assert.equal(await cdp.js(`return document.querySelector(".pc-filtres-bouton .pc-point") ? 1 : 0`), 0);
  await cdp.js(`document.querySelector(".pc-filtres-bouton").click(); return 1;`);
  await cdp.attendre(`return document.querySelector("#pc-filtres")`);
  await cdp.js(`document.querySelector('#pc-filtres [data-cle="statuts:publie"]').click(); return 1;`);
  await cdp.attendre(`return window.__requetes.some((r) => r.url.endsWith("/api/poster/filtres"))`);
  const corps = await cdp.js(`return window.__requetes.filter((r) => r.url.endsWith("/api/poster/filtres")).pop().corps`);
  assert.deepEqual(corps.filtres.sans.statuts, ["publie"]);
  await cdp.attendre(`return document.querySelector(".pc-filtres-bouton .pc-point")`);
  const f = JSON.parse(fs.readFileSync(path.join(m.home, "poster-filtres.json"), "utf8"));
  assert.deepEqual(f.filtres.sans.statuts, ["publie"]);
  // Échap referme la fenêtre, sans quitter la page.
  await cdp.js(`document.querySelector("#pc-filtres input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); return 1;`);
  await cdp.attendre(`return !document.querySelector("#pc-filtres") && location.hash === "#/t/publier"`);
});
