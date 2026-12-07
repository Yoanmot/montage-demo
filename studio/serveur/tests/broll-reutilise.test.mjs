// Un b-roll de la Galerie pour deux vidéos (studio de Yoan, 30/11/2026) : Yoan a tourné un seul plan pour deux reels.
// Dans « Choisir dans la Galerie », le plan déjà pris par une vidéo pas encore postée était grisé (« déjà pris pour un
// contenu pas encore posté ») et le serveur le refusait (RESERVE), comme un plan passé dans une vidéo trop récente.
// Réglage « reutiliser_brolls » du fichier du client (vrai chez Yoan et Romain, faux chez le témoin) :
//  - chez Yoan, son propre choix (sélecteur du montage, « Prends plutôt celui-là » du brief) prend le plan, avec la
//    mention des autres vidéos qui s'en servent ; les deux contenus le référencent (même fichier, lien physique) et le
//    premier ne le perd pas ; le monteur et les propositions gardent leur préférence pour un plan neuf ;
//  - sans le réglage (témoin) : grisé et refusé comme avant.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { demarrer } from "../studio.mjs";
import { monde, attendreQue } from "./aide.mjs";
import { outil } from "../../rangement/lib/commun.mjs";
import { Galerie, ecart, regle3Videos } from "../../rangement/lib/galerie.mjs";
import { CODE } from "../config.mjs";
import { galerieSansChemins } from "../galerie.mjs";

const SKIP = process.platform !== "darwin" && "macOS seulement";
const A = "ce-coach-bloque-en-2010", B = "ca-fait-des-mois";
const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, methode, chemin, { json, brut } = {}) {
  return new Promise((resolve, reject) => {
    const data = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const corps = data || brut || null;
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json" } : {}), ...(corps ? { "Content-Length": corps.length } : {}),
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

async function studio(client) {
  delete process.env.FAUX_CLAUDE_DESCRIPTION;
  const m = monde();
  m.contenu(A, { titre: "Ce coach bloqué en 2010" });
  m.contenu(B, { titre: "Ça fait des mois" });
  for (const s of [A, B]) m.ecrire(`depot/contenus/${s}/script.md`, "# Reel\n\n## Texte complet\nTu parles, ça écrit.\n\n## Plans à tourner\n- Vidéo, 7 s : tu dictes\n\n## Légende\nLégende\n");
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  const g = new Galerie(path.join(m.racine, "Galerie"));
  const api = (methode, chemin, o) => requete(port, cookie, methode, chemin, o);
  // Le plan tourné une fois : dans la Galerie, puis posé dans la première vidéo (pas encore postée).
  const fichier = path.join(m.racine, "IMG_7992.MOV");
  const x = spawnSync(outil("ffmpeg"), ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30:duration=3",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", fichier], { encoding: "utf8" });
  assert.equal(x.status, 0, x.stderr);
  const corps = fs.readFileSync(fichier);
  const route = `/api/galerie/envoyer?${new URLSearchParams({ nom: "IMG_7992.MOV" })}`;
  assert.equal((await api("POST", `${route}&verifier=1&taille=${corps.length}`)).statut, 200);
  const id = (await api("POST", route, { brut: corps })).json.id;
  await attendreQue(() => g.fiche(id)?.description || g.fiche(id)?.description_erreur, { delaiMs: 30000 });
  const r1 = await api("POST", `/api/cartes/${A}/galerie/poser`, { json: { id } });
  assert.equal(r1.statut, 200, JSON.stringify(r1.json));
  return { m, s, g, api, id };
}

const inode = (p) => fs.statSync(p).ino;

test("Yoan : un b-roll déjà dans une vidéo pas postée reste sélectionnable, avec la mention de l'autre vidéo", { skip: SKIP }, async () => {
  const { m, g, api, id } = await studio("yoan");
  const v = (await api("GET", `/api/galerie?pour=${B}`)).json;
  const f = v.fichiers.find((x) => x.id === id);
  assert.equal(v.brolls_partages, true);
  assert.deepEqual([f.reutilisable, f.raison], [true, null]);
  assert.deepEqual(f.aussi_dans, [{ slug: A, titre: "Ce coach bloqué en 2010" }]);
  // Pour la vidéo qui l'a déjà : pas de mention d'elle-même.
  assert.deepEqual((await api("GET", `/api/galerie?pour=${A}`)).json.fichiers.find((x) => x.id === id).aussi_dans, []);
  // « Le mettre dans cette vidéo » : accepté, les deux contenus le référencent, rien n'est retiré de la première.
  const r = await api("POST", `/api/cartes/${B}/galerie/poser`, { json: { id } });
  assert.equal(r.statut, 200, JSON.stringify(r.json));
  const source = g.chemin(g.fiche(id));
  const dansA = path.join(m.media, A, "b-roll", `${id}.mov`), dansB = path.join(m.media, B, "b-roll", `${id}.mov`);
  assert.ok(fs.existsSync(source) && fs.existsSync(dansA) && fs.existsSync(dansB));
  assert.equal(inode(dansA), inode(source), "le même fichier, pas une copie déplacée");
  assert.equal(inode(dansB), inode(source));
  assert.deepEqual(g.fiche(id).utilisations.map((u) => [u.slug, u.source]), [[A, "toi"], [B, "toi"]]);
  // La fiche dit les deux vidéos.
  assert.deepEqual((await api("GET", `/api/galerie/${id}`)).json.utilisations.map((u) => u.slug), [A, B]);
});

test("Yoan : « Prends plutôt celui-là » dans le brief de la deuxième vidéo, et la proposition de la première reste", { skip: SKIP }, async () => {
  const { m, g, api, id } = await studio("yoan");
  // La première vidéo a ce plan par proposition de son brief (lien posé par le stock), plus ancienne que le choix.
  await api("POST", `/api/cartes/${A}/galerie/retirer`, { json: { id } });
  m.json(`depot/contenus/${A}/stock.json`, { version: 1, comparaison: { fait_le: "2026-11-22T11:05:06+01:00" },
    plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: { id, debut: 0, fin: 2, pourquoi: "même geste" } }] });
  m.json(`depot/contenus/${B}/stock.json`, { version: 1, plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: null, manque: "Rien." }] });
  assert.equal((await api("GET", `/api/cartes/${A}`)).json.stock[0].etat, "stock");
  const r = await api("POST", `/api/cartes/${B}/plans/1`, { json: { choix: "stock", id } });
  assert.deepEqual([r.statut, r.json.etat], [200, "stock"], JSON.stringify(r.json));
  // relier-stock de la première (lancé avant son montage) : elle garde son plan.
  const relier = spawnSync(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), "relier-stock", A, "--config", m.config.fichier],
    { encoding: "utf8", env: { ...process.env, STUDIO_CLIENT: "yoan" } });
  assert.equal(relier.status, 0, relier.stdout + relier.stderr);
  assert.doesNotMatch(relier.stdout, /DELIE/);
  assert.equal((await api("GET", `/api/cartes/${A}`)).json.stock[0].etat, "stock");
  assert.equal((await api("GET", `/api/cartes/${B}`)).json.stock[0].etat, "stock");
  assert.ok(fs.existsSync(path.join(m.media, A, "b-roll", `${id}.mov`)));
  assert.ok(fs.existsSync(path.join(m.media, B, "b-roll", `${id}.mov`)));
  assert.deepEqual(g.fiche(id).utilisations.map((u) => u.slug).sort(), [A, B].sort());
});

// La règle des 3 vidéos (réglage « regle_3_videos ») : supprimée chez Yoan le 06/12/2026 (son monteur refusait un plan
// passé dans un post récent), puis chez Romain le 07/12/2026 ; un client qui la garde (témoin) l'applique toujours.
async function passeDansLaDerniere(client) {
  const { m, s, api, id } = await studio(client);
  m.json("depot/publications/registre.json", { version: 1, publications: { [A]: { statut: "publié", publie_le: new Date(Date.now() - 3600e3).toISOString() } } });
  const outilGal = (args) => spawnSync(process.execPath, [path.join(CODE, "rangement", "galerie.mjs"), ...args, "--config", m.config.fichier],
    { encoding: "utf8", env: { ...process.env, STUDIO_CLIENT: client } });
  return { m, api, id, outilGal, copie: () => galerieSansChemins(s.config) };
}

test("Yoan : passé dans la dernière vidéo postée, il reste sélectionnable, et le monteur peut le prendre aussi (pas de règle des 3 vidéos)", { skip: SKIP }, async () => {
  const { m, api, id, outilGal, copie: copieHoc } = await passeDansLaDerniere("yoan");
  const v = (await api("GET", `/api/galerie?pour=${B}`)).json;
  const f = v.fichiers.find((x) => x.id === id);
  assert.deepEqual([f.reutilisable, f.aussi_dans.map((c) => c.slug), v.sans_regle_3_videos], [true, [A], true]);
  // Le monteur cherche lui-même (lister, poser sans « --par toi ») : rien n'est écarté ni bloqué.
  const liste = JSON.parse(outilGal(["lister", "--pour", B]).stdout);
  assert.equal(liste.regle, null);
  assert.deepEqual([liste.fichiers[0].ecart.reutilisable, liste.fichiers[0].ecart.raison, liste.fichiers[0].ecart.derniere.slug], [true, null, A]);
  const p = outilGal(["poser", B, id]);
  assert.equal(p.status, 0, p.stdout);
  assert.match(p.stdout, /^POSE /m);
  // La fiche dit où il est passé, sans refus ; la copie du head of content n'a pas de règle.
  const fiche = (await api("GET", `/api/galerie/${id}`)).json;
  assert.deepEqual([fiche.ecart.reutilisable, fiche.ecart.raison], [true, null]);
  const copie = copieHoc();
  assert.equal(copie.regle, null);
  assert.equal(copie.fichiers.find((x) => x.id === id).ecart.reutilisable, true);
  // Une proposition de brief sur ce plan reste une proposition (elle n'est plus remise « à tourner »).
  m.json(`depot/contenus/${B}/stock.json`, { version: 1, plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: { id, debut: 0, fin: 2, pourquoi: "même geste" } }] });
  assert.equal((await api("GET", `/api/cartes/${B}`)).json.stock[0].etat, "stock");
});

test("Romain : passé dans la dernière vidéo postée, il reste sélectionnable, et le monteur peut le prendre aussi (règle supprimée le 07/12/2026)", { skip: SKIP }, async () => {
  const { m, api, id, outilGal, copie: copieHoc } = await passeDansLaDerniere("romain");
  const v = (await api("GET", `/api/galerie?pour=${B}`)).json;
  const f = v.fichiers.find((x) => x.id === id);
  assert.deepEqual([f.reutilisable, f.aussi_dans.map((c) => c.slug), v.sans_regle_3_videos], [true, [A], true]);
  const liste = JSON.parse(outilGal(["lister", "--pour", B]).stdout);
  assert.equal(liste.regle, null);
  assert.deepEqual([liste.fichiers[0].ecart.reutilisable, liste.fichiers[0].ecart.raison, liste.fichiers[0].ecart.derniere.slug], [true, null, A]);
  const p = outilGal(["poser", B, id]);
  assert.equal(p.status, 0, p.stdout);
  assert.match(p.stdout, /^POSE /m);
  assert.equal(copieHoc().regle, null);
  m.json(`depot/contenus/${B}/stock.json`, { version: 1, plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: { id, debut: 0, fin: 2, pourquoi: "même geste" } }] });
  assert.equal((await api("GET", `/api/cartes/${B}`)).json.stock[0].etat, "stock");
});

// Un client qui garde la règle (« regle_3_videos » vrai, ici le témoin) : le monteur et les propositions l'appliquent toujours.
test("règle des 3 vidéos gardée (témoin) : passé dans la dernière vidéo postée, le monteur et les propositions l'écartent", { skip: SKIP }, async () => {
  const { m, api, id, outilGal, copie: copieHoc } = await passeDansLaDerniere("temoin");
  const v = (await api("GET", `/api/galerie?pour=${B}`)).json;
  assert.equal(v.sans_regle_3_videos, undefined);
  assert.deepEqual([v.fichiers.find((x) => x.id === id).reutilisable, v.fichiers.find((x) => x.id === id).raison], [false, "recent"]);
  const liste = JSON.parse(outilGal(["lister", "--pour", B]).stdout);
  assert.deepEqual(liste.regle, { ecart_min_videos: 3 });
  assert.deepEqual([liste.fichiers[0].ecart.reutilisable, liste.fichiers[0].ecart.raison], [false, "recent"]);
  const p = outilGal(["poser", B, id]);
  assert.equal(p.status, 2);
  assert.match(p.stdout, /^BLOQUE RECENT/m);
  assert.deepEqual(copieHoc().regle, { ecart_min_videos: 3 });
  m.json(`depot/contenus/${B}/stock.json`, { version: 1, plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: { id, debut: 0, fin: 2, pourquoi: "même geste" } }] });
  assert.equal((await api("GET", `/api/cartes/${B}`)).json.stock[0].etat, "a_tourner");
});

test("témoin (sans partage ni règle coupée) : grisé et refusé comme avant (réservé par une vidéo pas postée, puis trop récent)", { skip: SKIP }, async () => {
  const { m, g, api, id } = await studio("temoin");
  const v = (await api("GET", `/api/galerie?pour=${B}`)).json;
  const f = v.fichiers.find((x) => x.id === id);
  assert.equal(v.brolls_partages, undefined);
  assert.deepEqual([f.reutilisable, f.raison, f.aussi_dans], [false, "reserve", undefined]);
  let r = await api("POST", `/api/cartes/${B}/galerie/poser`, { json: { id } });
  assert.deepEqual([r.statut, r.json.erreur], [409, "RESERVE"]);
  m.json(`depot/contenus/${B}/stock.json`, { version: 1, plans: [{ n: 1, type: "b-roll", texte: "Vidéo, 7 s : tu dictes", stock: null, manque: "Rien." }] });
  r = await api("POST", `/api/cartes/${B}/plans/1`, { json: { choix: "stock", id } });
  assert.deepEqual([r.statut, r.json.erreur], [409, "RESERVE"]);
  m.json("depot/publications/registre.json", { version: 1, publications: { [A]: { statut: "publié", publie_le: new Date(Date.now() - 3600e3).toISOString() } } });
  const f2 = (await api("GET", `/api/galerie?pour=${B}`)).json.fichiers.find((x) => x.id === id);
  assert.deepEqual([f2.reutilisable, f2.raison, f2.attendre], [false, "recent", 2]);
  r = await api("POST", `/api/cartes/${B}/galerie/poser`, { json: { id } });
  assert.deepEqual([r.statut, r.json.erreur], [409, "RECENT"]);
  assert.ok(!fs.existsSync(path.join(m.media, B, "b-roll")) || !fs.readdirSync(path.join(m.media, B, "b-roll")).length);
  assert.deepEqual(g.fiche(id).utilisations.map((u) => u.slug), [A]);
});

test("règle des 3 vidéos coupée (regle: false) : un plan réservé ou trop récent reste utilisable, l'information reste", () => {
  const depot = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || "/tmp"), "broll-"));
  nettoyages.push(() => fs.rmSync(depot, { recursive: true, force: true }));
  for (const s of ["a", "b"]) fs.mkdirSync(path.join(depot, "contenus", s), { recursive: true });
  fs.mkdirSync(path.join(depot, "publications"), { recursive: true });
  fs.writeFileSync(path.join(depot, "publications", "registre.json"), JSON.stringify({ publications: { a: { statut: "publié", publie_le: "2026-12-01T10:00:00+01:00" } } }));
  const f = { id: "20261130-153654-si3r", type: "b-roll", utilisations: [{ slug: "a", source: "toi" }, { slug: "b", source: "toi" }] };
  const vide = new Map();
  fs.mkdirSync(path.join(depot, "contenus", "c"));
  const avec = ecart(f, depot, { pour: "c", reservations: vide });
  const sans = ecart(f, depot, { pour: "c", reservations: vide, regle: false });
  assert.deepEqual([avec.reutilisable, avec.raison], [false, "reserve"]);
  assert.deepEqual([sans.reutilisable, sans.raison, sans.attendre, sans.derniere.slug, sans.reserve], [true, null, 0, "a", ["b"]]);
  assert.equal(regle3Videos({ client: { regle_3_videos: false } }), false);
  assert.equal(regle3Videos({ regle3Videos: false }), false);
  assert.equal(regle3Videos({ client: {} }), true, "absent : la règle, comme avant");
});

test("règle : avec le partage, le premier contenu qui l'a pris le garde ; sans, rien ne change", () => {
  const depot = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || "/tmp"), "broll-"));
  nettoyages.push(() => fs.rmSync(depot, { recursive: true, force: true }));
  for (const s of ["a", "b"]) fs.mkdirSync(path.join(depot, "contenus", s), { recursive: true });
  const f = { id: "20261130-153654-si3r", type: "b-roll", utilisations: [
    { slug: "a", le: "2026-11-30T19:08:59+01:00", source: "toi" }, { slug: "b", le: "2026-11-30T20:00:00+01:00", source: "toi" }] };
  const vide = new Map();
  // Sans partage (Romain) : chacun bloque l'autre, comme avant.
  assert.deepEqual([ecart(f, depot, { pour: "a", reservations: vide }).raison, ecart(f, depot, { pour: "b", reservations: vide }).raison], ["reserve", "reserve"]);
  // Avec : « a », le premier, n'est pas gêné par « b » ; « b » voit « a » (préférence des propositions).
  const pa = ecart(f, depot, { pour: "a", reservations: vide, partage: true }), pb = ecart(f, depot, { pour: "b", reservations: vide, partage: true });
  assert.deepEqual([pa.reutilisable, pa.reserve], [true, []]);
  assert.deepEqual([pb.reutilisable, pb.raison, pb.reserve], [false, "reserve", ["a"]]);
  // Un contenu qui ne l'a pas encore : tous comptent.
  fs.mkdirSync(path.join(depot, "contenus", "c"));
  assert.deepEqual(ecart(f, depot, { pour: "c", reservations: vide, partage: true }).reserve, ["a", "b"]);
});
