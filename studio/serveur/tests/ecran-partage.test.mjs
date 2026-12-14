// Écran partagé (studio de Yoan, 23/11/2026) : sa caméra en haut, son écran en bas. L'enregistrement d'écran est fait
// sur le Mac (pas d'AirDrop) : il entre par « Ajouter une vidéo », type « Enregistrement d'écran », rangé dans le dossier
// du contenu (ecran/), à côté de la face caméra, et donné au monteur dans son premier message. Chez Romain, ce type
// n'existe pas (ajouter-video.test.mjs).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { outil } = await import("../../rangement/lib/commun.mjs");
const { messageAction } = await import("../file.mjs");
const { bulles, verifierArrivees, lireSuivi } = await import("../tournage.mjs");

const SKIP = process.platform !== "darwin" && "macOS seulement";
const SLUG = "ma-mindmap-des-outils";
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json, brut, entetes = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const corps = data || brut || null;
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json" } : {}), ...(corps ? { "Content-Length": corps.length } : {}), ...entetes,
    } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => { const t = Buffer.concat(m).toString("utf8"); let j = null; try { j = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode, json: j }); });
    });
    req.on("error", reject);
    if (corps) req.write(corps);
    req.end();
  });
}

// Le rangement de l'écran partagé chez Yoan, tel qu'il était avant la Galerie d'abord (30/11/2026) : le code reste (réglage
// « galerie_d_abord » coupé pour ce studio) ; la Galerie d'abord a ses propres tests (galerie-d-abord.test.mjs).
async function studio(ajout = {}) {
  const m = monde({ config: { galerie_d_abord: false, ...ajout } });
  m.contenu(SLUG, { titre: "Ma mindmap des outils" });
  m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut\n");
  const s = await demarrer({ env: { ...m.env }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return { m, s, api: (methode, chemin, o) => requete(port, cookie, methode, chemin, o) };
}

function video(dest) {
  const r = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1080x960:rate=30:duration=2",
    "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", dest], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return dest;
}
const route = (q) => `/api/cartes/${SLUG}/rushs/envoyer?${new URLSearchParams(q)}`;
const NOM = "2026-11-23 15-02-41.mp4";

test("enregistrement d'écran : envoyé depuis le Mac, rangé dans le dossier du contenu à côté de la face caméra", { skip: SKIP }, async () => {
  const { m, api } = await studio();
  m.ecrire(`Contenu/${SLUG}/face/IMG_1.MOV`, "face");
  const corps = fs.readFileSync(video(path.join(m.racine, NOM)));
  const etat = (await api("GET", "/api/etat")).json;
  assert.equal(etat.config.ecran_partage, true, "le type est proposé chez Yoan");
  // une photo n'est pas un enregistrement d'écran
  let r = await api("POST", route({ nom: "a.jpg", type: "ecran" }), { brut: Buffer.alloc(10, 1) });
  assert.deepEqual([r.statut, r.json.erreur], [400, "TYPE"]);
  r = await api("POST", route({ nom: NOM, type: "ecran" }), { brut: corps, entetes: { "Content-Type": "application/octet-stream" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  const range = path.join(m.media, SLUG, "ecran", NOM);
  assert.equal(fs.statSync(range).size, corps.length, "copie entière, fichier réel (pas dans la Galerie)");
  assert.ok(!fs.existsSync(path.join(m.racine, "Galerie")) || fs.readdirSync(path.join(m.racine, "Galerie")).every((x) => x.startsWith(".") || x === "index.json" || x === "fiches"));
  const j = JSON.parse(fs.readFileSync(path.join(m.media, "_journal-rangement.json"), "utf8")).rangements.at(-1);
  assert.equal(j.commande, "placer", "annulable comme un placement à la main");
  const d = (await api("GET", `/api/cartes/${SLUG}`)).json;
  const rush = d.montage.rushs.find((x) => x.type === "ecran");
  assert.deepEqual([rush.id, rush.titre, rush.changer], [`ecran/${NOM}`, "Enregistrement d'écran", undefined]);
  assert.doesNotMatch(JSON.stringify(rush), /\/Users|Contenu\//, "aucun chemin affiché");
  assert.equal(rush.range_par_toi, true, "envoyé par toi : l'étape ne dit pas « toutes seules »");
  // Rangé par le rangement (29/11/2026 : reconnu par l'horodatage de sa caméra) : il ne compte plus comme rangé par toi.
  const jp = path.join(m.media, "_journal-rangement.json");
  const jj = JSON.parse(fs.readFileSync(jp, "utf8"));
  jj.rangements.at(-1).commande = "ranger";
  fs.writeFileSync(jp, JSON.stringify(jj));
  const parRangement = (await api("GET", `/api/cartes/${SLUG}`)).json.montage.rushs.find((x) => x.type === "ecran");
  assert.equal(parRangement.range_par_toi, undefined);
  jj.rangements.at(-1).commande = "placer";
  fs.writeFileSync(jp, JSON.stringify(jj));
  // le premier message du monteur le donne
  const msg = messageAction({ type: "montage", slug: SLUG }, m.config);
  assert.match(msg, new RegExp(`Ce reel est en écran partagé .*Son enregistrement d'écran : ${range.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\. Suis « Écran partagé »`));
  // « Pas la bonne » : il repart à placer, comme une face caméra
  r = await api("POST", `/api/cartes/${SLUG}/rushs/retirer`, { json: { id: `ecran/${NOM}` } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(!fs.existsSync(range) && fs.existsSync(path.join(m.media, "_a-ranger", NOM)));
});

test("plan de tournage en écran partagé sans enregistrement d'écran : dit dans Montage et au monteur ; sinon rien", () => {
  const m = monde();
  try {
    m.contenu(SLUG, { titre: "Ma mindmap des outils" });
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut\n");
    m.ecrire(`Contenu/${SLUG}/face/IMG_1.MOV`, "face");
    assert.doesNotMatch(messageAction({ type: "montage", slug: SLUG }, m.config), /écran partagé/, "face caméra normale : rien de plus");
    m.json("depot/tournages/2026-11-23-1500.json", { version: 1, id: "2026-11-23-1500", cree_le: "2026-11-23T15:00:00+01:00",
      contenus: [SLUG], duree_estimee_min: 10, prises: [{ n: 1, type: "face", genre: "ecran_partage", mindmap: "https://exemple.org/mindmap",
        contenus: [{ slug: SLUG, usages: [] }], lieu: "", materiel: [], ce_qu_on_voit: "toi et ta mindmap", mouvements: [], duree_s: 60, deja_en_bibliotheque: null }] });
    assert.match(messageAction({ type: "montage", slug: SLUG }, m.config), /prévoit ce reel en écran partagé, mais son enregistrement d'écran n'est pas encore rangé/);
    // le brief seul suffit aussi (ligne de l'en-tête, contrat section 5.1)
    m.ecrire(`depot/tournages/2026-11-23-1500.json`, "{}");
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n- Écran partagé : mindmap https://exemple.org/m/x/\n\n## Texte complet\nSalut\n");
    assert.match(messageAction({ type: "montage", slug: SLUG }, m.config), /prévoit ce reel en écran partagé/);
  } finally { m.nettoyer(); }
});

// Premier vrai usage (29/11/2026) : la carte de la prise montre le lien de sa mindmap, et l'enregistrement d'écran posé
// dans ses Téléchargements est attendu (une vidéo de plus) et rangé à la main comme « enregistrement d'écran ».
const LIEN = `https://ressources.yoanmottier.com/m/${SLUG}/`;
const plan = (cree, prise = {}) => ({ version: 1, id: "2026-11-29-1131", cree_le: cree, contenus: [SLUG], duree_estimee_min: 10,
  prises: [{ n: 1, type: "face", genre: "ecran_partage", mindmap: LIEN, contenus: [{ slug: SLUG, usages: [] }], lieu: "ton bureau",
    materiel: ["iPhone"], ce_qu_on_voit: "toi et ta mindmap", mouvements: [], duree_s: 60, deja_en_bibliotheque: null, ...prise }] });

test("plan de tournage : la prise en écran partagé donne le lien de sa mindmap (une adresse https seulement)", () => {
  const m = monde();
  try {
    m.contenu(SLUG, { titre: "Ma mindmap des outils" });
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut\n");
    let [b] = bulles(m.config, plan("2026-11-29T11:31:00+01:00"));
    assert.deepEqual([b.ecran_partage, b.mindmap, b.titre], [true, LIEN, "Face caméra en écran partagé"]);
    assert.equal(b.script, "Salut", "le texte reste sur la carte");
    for (const faux of ["javascript:alert(1)", "/Users/Shared/studio-yoan/site/m/x/index.html", "http://exemple.org/m/x/", "", null]) {
      [b] = bulles(m.config, plan("2026-11-29T11:31:00+01:00", { mindmap: faux }));
      assert.equal(b.mindmap, null, String(faux));
      assert.equal(b.ecran_partage, true);
    }
    // Un client sans le format (Romain) : la prise reste une face caméra simple.
    [b] = bulles({ ...m.config, client: { ...m.config.client, ecran_partage: false } }, plan("2026-11-29T11:31:00+01:00"));
    assert.deepEqual([b.ecran_partage, b.mindmap, b.titre], [undefined, undefined, "Face caméra"]);
    // Une face caméra simple : rien de plus.
    [b] = bulles(m.config, plan("2026-11-29T11:31:00+01:00", { genre: undefined, mindmap: undefined }));
    assert.equal(b.mindmap, undefined);
  } finally { m.nettoyer(); }
});

test("arrivées : un reel en écran partagé attend deux vidéos, la sienne et l'enregistrement d'écran", { skip: SKIP }, () => {
  const m = monde();
  const ancien = process.env.ARRIVEES_CALME_S;
  process.env.ARRIVEES_CALME_S = "0";
  try {
    m.contenu(SLUG, { titre: "Ma mindmap des outils" });
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut\n");
    const arrivees = path.join(m.racine, "Telechargements");
    fs.mkdirSync(arrivees);
    const config = { ...m.config, arrivees };
    const t = plan(new Date(Date.now() - 600e3).toISOString());
    video(path.join(arrivees, "IMG_5001.MOV"));
    let v = verifierArrivees(config, t, lireSuivi(config, t.id));
    assert.deepEqual([v.attendu.videos, v.manque.videos, v.complet], [2, 1, false], v.message);
    video(path.join(arrivees, NOM));
    v = verifierArrivees(config, t, lireSuivi(config, t.id));
    assert.deepEqual([v.attendu.videos, v.manque.videos, v.en_trop.videos, v.complet], [2, 0, 0, true], v.message);
    // Enregistrement déjà rangé : il n'est plus attendu.
    m.ecrire(`Contenu/${SLUG}/ecran/autre.mp4`, "x");
    assert.equal(verifierArrivees(config, t, lireSuivi(config, t.id)).attendu.videos, 1);
    // Chez un client sans le format : une seule vidéo, comme avant.
    fs.rmSync(path.join(m.media, SLUG, "ecran"), { recursive: true });
    assert.equal(verifierArrivees({ ...config, client: { ...config.client, ecran_partage: false } }, t, lireSuivi(config, t.id)).attendu.videos, 1);
  } finally {
    if (ancien === undefined) delete process.env.ARRIVEES_CALME_S; else process.env.ARRIVEES_CALME_S = ancien;
    m.nettoyer();
  }
});

test("À ranger : un fichier mis de côté se range comme enregistrement d'écran", { skip: SKIP }, async () => {
  const { m, api } = await studio();
  fs.mkdirSync(path.join(m.media, "_a-ranger"), { recursive: true });
  video(path.join(m.media, "_a-ranger", NOM));
  const r = await api("POST", "/api/rangement/placer", { json: { fichier: NOM, slug: SLUG, type: "ecran" } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  assert.ok(fs.existsSync(path.join(m.media, SLUG, "ecran", NOM)));
  assert.ok(!fs.existsSync(path.join(m.media, "_a-ranger", NOM)));
});

test("À ranger : l'enregistrement d'écran posé dans Téléchargements après la fin du tournage est montré comme tel", { skip: SKIP }, async () => {
  const ancien = process.env.ARRIVEES_CALME_S;
  process.env.ARRIVEES_CALME_S = "0";
  const arrivees = fs.realpathSync(fs.mkdtempSync(path.join(path.dirname(fs.realpathSync(process.env.TMPDIR || "/tmp")), "arrivees-")));
  try {
    const { m, api } = await studio({ arrivees });
    const t = plan(new Date(Date.now() - 600e3).toISOString());
    m.json(`depot/tournages/${t.id}.json`, t);
    m.json(`studio/tournages/${t.id}.json`, { version: 1, coches: [], sautees: [], envoi: true, verification: null, valide_le: new Date().toISOString(), rangement: null });
    video(path.join(arrivees, NOM));
    video(path.join(arrivees, "IMG_5002.MOV"));
    const liste = (await api("GET", "/api/etat")).json.a_ranger.filter((f) => f.attente);
    const ecran = liste.find((f) => f.nom === NOM);
    assert.ok(ecran, JSON.stringify(liste));
    assert.equal(ecran.libelle, "ton enregistrement d'écran");
    assert.deepEqual(ecran.candidats, [{ slug: SLUG, type: "ecran" }]);
    const autre = liste.find((f) => f.nom === "IMG_5002.MOV");
    assert.equal(autre.libelle, "ta vidéo");
    assert.deepEqual(autre.candidats.map((c) => c.type), ["b-roll"]);
  } finally {
    if (ancien === undefined) delete process.env.ARRIVEES_CALME_S; else process.env.ARRIVEES_CALME_S = ancien;
    fs.rmSync(arrivees, { recursive: true, force: true });
  }
});

// Webcam du Mac et écran dans l'enregistreur, une piste par source (29/11/2026) : trois fichiers au même horodatage, la
// caméra (« cam »), l'écran (« screen ») et la sortie principale (sans suffixe), jamais comptée ni montrée.
const TRIO = ["2026-11-29 15-10-00 cam.mov", "2026-11-29 15-10-00 screen.mov", "2026-11-29 15-10-00.mov"];

test("arrivées, webcam et écran dans l'enregistreur : deux vidéos attendues, la sortie principale ne compte pas", { skip: SKIP }, () => {
  const m = monde();
  const ancien = process.env.ARRIVEES_CALME_S;
  process.env.ARRIVEES_CALME_S = "0";
  try {
    m.contenu(SLUG, { titre: "Ma mindmap des outils" });
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut\n");
    const arrivees = path.join(m.racine, "Telechargements");
    fs.mkdirSync(arrivees);
    const config = { ...m.config, arrivees };
    const t = plan(new Date(Date.now() - 600e3).toISOString());
    video(path.join(arrivees, TRIO[2]));
    video(path.join(arrivees, TRIO[0]));
    let v = verifierArrivees(config, t, lireSuivi(config, t.id));
    assert.deepEqual([v.attendu.videos, v.recu.videos, v.manque.videos, v.complet], [2, 1, 1, false], v.message);
    video(path.join(arrivees, TRIO[1]));
    v = verifierArrivees(config, t, lireSuivi(config, t.id));
    assert.deepEqual([v.attendu.videos, v.recu.videos, v.en_trop.videos, v.complet], [2, 2, 0, true], v.message);
    assert.match(v.message, /^Tout est arrivé\. Tu peux valider la fin du tournage\.$/);
  } finally {
    if (ancien === undefined) delete process.env.ARRIVEES_CALME_S; else process.env.ARRIVEES_CALME_S = ancien;
    m.nettoyer();
  }
});

test("À ranger, webcam et écran posés après la fin : la caméra proposée en face caméra, l'écran en écran, la sortie principale absente", { skip: SKIP }, async () => {
  const ancien = process.env.ARRIVEES_CALME_S;
  process.env.ARRIVEES_CALME_S = "0";
  const arrivees = fs.realpathSync(fs.mkdtempSync(path.join(path.dirname(fs.realpathSync(process.env.TMPDIR || "/tmp")), "arrivees-")));
  try {
    const { m, api } = await studio({ arrivees });
    const t = plan(new Date(Date.now() - 600e3).toISOString());
    m.json(`depot/tournages/${t.id}.json`, t);
    m.json(`studio/tournages/${t.id}.json`, { version: 1, coches: [], sautees: [], envoi: true, verification: null, valide_le: new Date().toISOString(), rangement: null });
    for (const n of TRIO) video(path.join(arrivees, n));
    const liste = (await api("GET", "/api/etat")).json.a_ranger.filter((f) => f.attente);
    assert.deepEqual(liste.map((f) => f.nom).sort(), TRIO.slice(0, 2).sort(), JSON.stringify(liste));
    const cam = liste.find((f) => f.nom === TRIO[0]), ecran = liste.find((f) => f.nom === TRIO[1]);
    assert.deepEqual([cam.libelle, cam.candidats], ["ta vidéo", [{ slug: SLUG, type: "face" }]]);
    assert.deepEqual([ecran.libelle, ecran.candidats], ["ton enregistrement d'écran", [{ slug: SLUG, type: "ecran" }]]);
  } finally {
    if (ancien === undefined) delete process.env.ARRIVEES_CALME_S; else process.env.ARRIVEES_CALME_S = ancien;
    fs.rmSync(arrivees, { recursive: true, force: true });
  }
});

// La carte de la prise dit comment se balader dans la mindmap (29/11/2026) : au trackpad, comme dans Miro, plus de
// « branche suivante » ni d'Échap.
test("écran partagé : la carte de la prise dit de se balader au trackpad", () => {
  const vue = fs.readFileSync(new URL("../../interface/app/vue.js", import.meta.url), "utf8");
  const bloc = vue.slice(vue.indexOf("blocMindmap(b"), vue.indexOf("async vuePlan("));
  assert.match(bloc, /deux doigts pour te déplacer, pince pour zoomer, Cmd \+ 0 pour revoir toute la carte/);
  assert.doesNotMatch(bloc, /branche suivante|Échap/);
});

// « Tes notes » (29/11/2026) : les points du brief dans une petite fenêtre à part, en haut de l'écran sous la
// webcam, jamais dans la fenêtre de la mindmap (l'enregistreur capture celle-ci seule).
const { notesDuScript, pageNotes, preparerNotes } = await import("../notes.mjs");
const { zoneDeTournage, dispositionTournage, fermerFenetre, profilFenetre } = await import("../fenetres.mjs");

test("tes notes : la section en points du brief, sinon le texte complet, en gros texte sur fond sombre, ouverte en haut", () => {
  const brief = "# Titre\n\n- Format : face caméra en écran partagé\n\n## Accroches proposées\n1. (résultat) Une\n\n## Texte complet\nPremière ligne.\nDeuxième ligne.\n\nAprès un blanc.\n\n## Plans à tourner\n- rien\n";
  assert.deepEqual(notesDuScript(brief), { lignes: ["Première ligne.", "Deuxième ligne.", "", "Après un blanc."], source: "texte" });
  const enPoints = brief.replace("## Plans à tourner", "## En points\n- Le coach recopie tout\n* Il voulait recruter\n1. Le petit assistant\n\n## Plans à tourner");
  assert.deepEqual(notesDuScript(enPoints), { lignes: ["Le coach recopie tout", "Il voulait recruter", "Le petit assistant"], source: "points" });
  assert.deepEqual(notesDuScript("## Bullet points\n- un\n- deux\n").lignes, ["un", "deux"]);
  assert.deepEqual(notesDuScript("# rien\n"), { lignes: [], source: null });
  const page = pageNotes(notesDuScript(enPoints.replace("tout", "<b>tout</b>")));
  assert.match(page, /<title>Tes notes<\/title>/);
  assert.match(page, /<li>Le coach recopie &lt;b&gt;tout&lt;\/b&gt;<\/li>/, "texte échappé");
  assert.match(page, /background: #111214/);
  assert.doesNotMatch(page, /<script|https?:|Première|Accroches|Plans/, "rien d'autre que les points, aucune requête");
  assert.ok(!page.includes(String.fromCharCode(0x2014)));
  // Le début des notes à l'ouverture (au 29/11, la fenêtre s'était ouverte défilée en bas) : une ancre en tête de page.
  assert.match(page, /<body>\n<div id="haut"><\/div>\n<ul>/);
  const m = monde();
  try {
    const { fichier, url } = preparerNotes(m.config, SLUG, enPoints);
    assert.equal(url, `file://${fichier}#haut`);
  } finally { m.nettoyer(); }
});

// L'écran de tournage (29/11/2026) : la place des deux fenêtres se calcule sur l'écran de la webcam.
const MAC_YOAN = [{ f: [0, 0, 1512, 982], v: [0, 0, 1512, 944], integre: true }];
const recouvre = (a, b) => a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;
const dedans = (f, z) => f.x >= z.x && f.y >= z.y && f.x + f.largeur <= z.x + z.largeur && f.y + f.hauteur <= z.y + z.hauteur;

test("écran de tournage : notes en bandeau sous la caméra, mindmap juste dessous en 9:8, rien qui se chevauche", () => {
  const z = zoneDeTournage(MAC_YOAN);
  assert.deepEqual(z, { x: 0, y: 38, largeur: 1512, hauteur: 944, integre: true }, "sous la barre des menus de l'écran du Mac");
  const d = dispositionTournage(z);
  assert.deepEqual(d.notes, { largeur: 696, hauteur: 208, x: 408, y: 38 });
  assert.deepEqual(d.mindmap, { largeur: 788, hauteur: 728, x: 362, y: 254 });
  // Écran externe à la barre des menus, le Mac posé à gauche en dessous : les fenêtres vont sur l'écran du Mac (la webcam).
  const externe = [{ f: [0, 0, 2560, 1440], v: [0, 0, 2560, 1415], integre: false }, { f: [-1512, -982, 1512, 982], v: [-1512, -982, 1512, 944], integre: true }];
  const zm = zoneDeTournage(externe);
  assert.deepEqual(zm, { x: -1512, y: 1478, largeur: 1512, hauteur: 944, integre: true });
  // Mac fermé, écran externe seul : l'écran externe, et la mindmap à sa taille pleine (1080 x 960 de page).
  const grand = zoneDeTournage([externe[0]]);
  assert.deepEqual(grand, { x: 0, y: 25, largeur: 2560, hauteur: 1415, integre: false });
  assert.deepEqual(dispositionTournage(grand).mindmap, { largeur: 1080, hauteur: 988, x: 740, y: 273 });
  // Sans lecture des écrans : ce que la fenêtre du studio voit.
  assert.deepEqual(zoneDeTournage([], { largeur: 1440, haut: 25, hauteur: 875 }), { x: 0, y: 25, largeur: 1440, hauteur: 875, integre: null });
  for (const zone of [z, zm, grand, zoneDeTournage([{ f: [0, 0, 1280, 800], v: [0, 0, 1280, 775], integre: true }]), zoneDeTournage([{ f: [0, 0, 1000, 1400], v: [0, 0, 1000, 1375], integre: true }])]) {
    const { notes, mindmap } = dispositionTournage(zone);
    assert.ok(dedans(notes, zone) && dedans(mindmap, zone), JSON.stringify({ zone, notes, mindmap }));
    assert.ok(!recouvre(notes, mindmap), "aucun chevauchement");
    assert.ok(mindmap.y >= notes.y + notes.hauteur, "la mindmap sous les notes");
    assert.ok(Math.abs(notes.x + notes.largeur / 2 - (zone.x + zone.largeur / 2)) <= 1, "notes centrées sous la caméra");
    const page = { l: mindmap.largeur, h: mindmap.hauteur - 28 };
    assert.ok(Math.abs(page.l / page.h - 9 / 8) < 0.01 && page.l <= 1080 && page.h <= 960, JSON.stringify(page));
  }
});

test("écran de tournage : le bouton ouvre les deux fenêtres à part, à leur place, et rouvrir referme les précédentes", { skip: SKIP }, async () => {
  const { m, api } = await studio();
  const journaux = path.join(m.racine, "chrome");
  fs.mkdirSync(journaux);
  // Un faux Chrome : il note ses arguments et reste ouvert comme une vraie fenêtre jusqu'à ce qu'on le referme.
  const faux = m.ecrire("faux-chrome.sh", `#!/bin/sh\nprintf '%s\\n' "$$" "$@" > "${journaux}/$$.log"\ntrap 'kill $! 2>/dev/null; exit 0' TERM\nsleep 60 &\nwait\n`);
  fs.chmodSync(faux, 0o755);
  const log = path.join(m.racine, "open.log");
  const fauxOpen = m.ecrire("faux-open.sh", `#!/bin/sh\nprintf '%s\\n' "$@" >> "${log}"\n`);
  fs.chmodSync(fauxOpen, 0o755);
  const avant = { o: process.env.STUDIO_OUVRIR, c: process.env.STUDIO_CHROME, e: process.env.STUDIO_ECRANS, a: process.env.STUDIO_FENETRES_AFFICHEES };
  // Le faux Chrome n'a pas de port de pilotage : ce que le Mac affiche pour lui est donné ici (une fenêtre à l'écran).
  const AFFICHEE = [{ x: 362, y: 254, largeur: 788, hauteur: 728 }];
  Object.assign(process.env, { STUDIO_OUVRIR: fauxOpen, STUDIO_CHROME: faux, STUDIO_ECRANS: JSON.stringify(MAC_YOAN), STUDIO_FENETRES_AFFICHEES: JSON.stringify(AFFICHEE) });
  const lancees = () => fs.readdirSync(journaux).map((f) => fs.readFileSync(path.join(journaux, f), "utf8").trim().split("\n"))
    .map(([pid, ...args]) => ({ pid: Number(pid), args }));
  const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const attendreLancees = async (n) => { for (let i = 0; i < 50 && lancees().length < n; i++) await new Promise((r) => setTimeout(r, 50)); return lancees(); };
  try {
    m.ecrire(`depot/contenus/${SLUG}/script.md`, "# Mindmap\n\n## Texte complet\nSalut, voilà mon système.\nDeuxième morceau.\n");
    const t = plan("2026-11-29T11:31:00+01:00");
    t.prises.push({ n: 2, type: "face", contenus: [{ slug: SLUG, usages: [] }], lieu: "", materiel: [], ce_qu_on_voit: "", mouvements: [], duree_s: 30, deja_en_bibliotheque: null });
    t.prises.push({ ...t.prises[0], n: 3, mindmap: "file:///etc/passwd" });
    m.json(`depot/tournages/${t.id}.json`, t);
    let r = await api("POST", `/api/tournages/${t.id}/ecran-tournage`, { json: { n: 1 } });
    assert.equal(r.statut, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json, { fenetre: true }, "aucun chemin renvoyé");
    let l = await attendreLancees(2);
    assert.equal(l.length, 2);
    const fichier = path.join(m.config.home, "notes", `${SLUG}.html`);
    const notes = l.find((x) => x.args.includes(`--app=file://${fichier}#haut`));
    const carte = l.find((x) => x.args.includes(`--app=${LIEN}`));
    assert.ok(notes && carte, JSON.stringify(l));
    assert.ok(notes.args.includes("--window-size=696,208") && notes.args.includes("--window-position=408,38"), notes.args.join(" "));
    assert.ok(carte.args.includes("--window-size=788,728") && carte.args.includes("--window-position=362,254"), carte.args.join(" "));
    assert.ok(notes.args.includes(`--user-data-dir=${profilFenetre(m.config, "notes")}`));
    assert.ok(carte.args.includes(`--user-data-dir=${profilFenetre(m.config, "mindmap")}`), "chacune son profil, jamais le Chrome habituel");
    assert.ok(notes.args.includes("--use-mock-keychain") && carte.args.includes("--use-mock-keychain"), "jamais le trousseau du Mac");
    assert.ok(notes.args.includes("--no-first-run") && !l.some((x) => x.args.some((a) => /fullscreen|kiosk/.test(a))), "jamais en plein écran");
    assert.match(fs.readFileSync(fichier, "utf8"), /<p>Salut, voilà mon système\.<\/p><p>Deuxième morceau\.<\/p>/);
    assert.ok(vivant(notes.pid) && vivant(carte.pid));
    assert.ok(carte.args.includes("--remote-debugging-port=0"), "pilotable : elle changera de page au reel suivant (fenetres.test.mjs)");
    // Détachées du serveur : ni ses enfants, ni dans son groupe (le garde redémarre un serveur sans enfant).
    const ps = (pid, c) => Number(spawnSync("/bin/ps", ["-o", `${c}=`, "-p", String(pid)], { encoding: "utf8" }).stdout.trim());
    for (const f of [notes, carte]) {
      assert.notEqual(ps(f.pid, "ppid"), process.pid);
      assert.notEqual(ps(f.pid, "pgid"), ps(process.pid, "pgid"));
    }
    // Rouvrir une fenêtre qu'on ne sait pas piloter (ce faux Chrome n'a pas de port, comme une fenêtre ouverte avant le
    // 29/11) : elle est refermée par son PID et remplacée, jamais de doublon. Une vraie fenêtre change de page.
    fs.rmSync(journaux, { recursive: true }); fs.mkdirSync(journaux);
    r = await api("POST", `/api/tournages/${t.id}/ecran-tournage`, { json: { n: 1 } });
    assert.equal(r.statut, 200);
    l = await attendreLancees(2);
    assert.ok(!vivant(notes.pid) && !vivant(carte.pid), "les fenêtres d'avant sont refermées");
    assert.equal(l.length, 2);
    // « Ouvrir tes notes » seule : seule la fenêtre des notes est remplacée, la mindmap reste.
    const [n2, c2] = [l.find((x) => x.args.some((a) => a.startsWith("--app=file:"))), l.find((x) => x.args.includes(`--app=${LIEN}`))];
    fs.rmSync(journaux, { recursive: true }); fs.mkdirSync(journaux);
    r = await api("POST", `/api/tournages/${t.id}/notes`, { json: { n: 1 } });
    assert.deepEqual([r.statut, r.json], [200, { fenetre: true }]);
    l = await attendreLancees(1);
    assert.equal(l.length, 1);
    assert.ok(!vivant(n2.pid) && vivant(c2.pid));
    // Un PID noté qui n'est plus ce Chrome-là n'est jamais touché.
    await fermerFenetre(m.config, "mindmap");
    assert.ok(!vivant(c2.pid));
    const etranger = (await import("node:child_process")).spawn("/bin/sleep", ["30"], { stdio: "ignore" });
    fs.writeFileSync(path.join(m.config.home, "fenetres", "mindmap.json"), JSON.stringify({ pid: etranger.pid }));
    await fermerFenetre(m.config, "mindmap");
    assert.ok(vivant(etranger.pid), "un autre processus n'est pas refermé");
    etranger.kill();
    // Sans lien de mindmap lisible : l'écran de tournage et la mindmap sont refusés, les notes s'ouvrent.
    for (const quoi of ["ecran-tournage", "mindmap"]) {
      r = await api("POST", `/api/tournages/${t.id}/${quoi}`, { json: { n: 3 } });
      assert.deepEqual([r.statut, r.json.erreur], [409, "SANS_MINDMAP"]);
      assert.match(r.json.message, /demande-le dans le chat/);
    }
    // Une face caméra simple, une prise inconnue : refusées.
    for (const quoi of ["ecran-tournage", "mindmap", "notes"]) for (const n of [2, 9]) {
      assert.equal((await api("POST", `/api/tournages/${t.id}/${quoi}`, { json: { n } })).statut, 404);
    }
    // Bug du 14/12/2026 : un autre Chrome tenait le profil, celui lancé passait l'adresse et se fermait aussitôt ; le
    // serveur disait la mindmap ouverte. Une fenêtre qui ne s'affiche pas n'est jamais annoncée ouverte.
    for (const role of ["notes", "mindmap"]) await fermerFenetre(m.config, role);
    const passeur = m.ecrire("passeur.sh", `#!/bin/sh\nprintf '%s\\n' "$$" "$@" > "${journaux}/$$.log"\nexit 0\n`);
    fs.chmodSync(passeur, 0o755);
    process.env.STUDIO_CHROME = passeur;
    r = await api("POST", `/api/tournages/${t.id}/mindmap`, { json: { n: 1 } });
    assert.deepEqual([r.statut, r.json.erreur], [500, "FENETRES"]);
    assert.match(r.json.message, /^Ta mindmap ne s'est pas affichée\. Réessaie/);
    // Un Chrome qui reste ouvert sans rien afficher : refermé, et l'écran de tournage dit ce qui manque.
    process.env.STUDIO_CHROME = faux;
    fs.rmSync(journaux, { recursive: true }); fs.mkdirSync(journaux);
    process.env.STUDIO_FENETRES_AFFICHEES = "[]";
    r = await api("POST", `/api/tournages/${t.id}/ecran-tournage`, { json: { n: 1 } });
    assert.deepEqual([r.statut, r.json.erreur], [500, "FENETRES"]);
    assert.match(r.json.message, /ni tes notes ni ta mindmap/);
    for (const x of lancees()) assert.ok(!vivant(x.pid), "un Chrome sans fenêtre à l'écran est refermé");
    process.env.STUDIO_FENETRES_AFFICHEES = JSON.stringify(AFFICHEE);
    // Sans Chrome : le navigateur par défaut, les deux adresses.
    process.env.STUDIO_CHROME = "";
    r = await api("POST", `/api/tournages/${t.id}/ecran-tournage`, { json: { n: 1 } });
    assert.deepEqual([r.statut, r.json.fenetre], [200, false]);
    assert.deepEqual(fs.readFileSync(log, "utf8").trim().split("\n"), [`file://${fichier}#haut`, LIEN]);
  } finally {
    process.env.STUDIO_CHROME = faux;
    for (const role of ["notes", "mindmap"]) await fermerFenetre(m.config, role);
    for (const [k, v] of [["STUDIO_OUVRIR", avant.o], ["STUDIO_CHROME", avant.c], ["STUDIO_ECRANS", avant.e], ["STUDIO_FENETRES_AFFICHEES", avant.a]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test("écran partagé : la carte dit la webcam du Mac dans l'enregistreur, la fenêtre de la mindmap seule, et ouvre tes notes", () => {
  const vue = fs.readFileSync(new URL("../../interface/app/vue.js", import.meta.url), "utf8");
  const bloc = vue.slice(vue.indexOf("blocMindmap(b"), vue.indexOf("async vuePlan("));
  assert.match(bloc, /"Ouvrir tes notes"/);
  // L'écran de tournage (29/11) : un bouton principal, ouvert par le studio (plus de lien vers le navigateur habituel).
  assert.match(bloc, /"Préparer ton écran de tournage"/);
  assert.match(bloc, /Ne mets jamais ces fenêtres en plein écran : le bouton vert les envoie sur un autre bureau\. Le studio peut rester derrière\./);
  assert.match(bloc, /capture la fenêtre « Mindmap du tournage » seule/);
  assert.match(bloc, /Tu la choisis une seule fois : c'est la même fenêtre pour tous les reels du tournage/);
  assert.match(bloc, /Avant de lancer chaque prise, regarde dans ton enregistreur que c'est bien la carte de ce reel qui s'affiche\./);
  assert.doesNotMatch(bloc, /target: "_blank"|href: b\.mindmap/);
  assert.match(bloc, /« Mindmap du tournage » seule, ta caméra du Mac et ton micro/);
  assert.match(bloc, /Tes notes, à côté, restent hors de la vidéo/);
  assert.doesNotMatch(bloc, /iPhone|OBS/, "plus l'iPhone par défaut, aucun nom d'outil");
});
