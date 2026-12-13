// Le head of content envoie au montage (Yoan, 2026-12-13). Le 10/12, il avait « monté » lui-même dans le chat général, en
// tâche de fond, sans carte ni barre ni chat du monteur ; le 07/12 et le 13/12, il contredisait le monteur sur le montage.
// Désormais il ne monte jamais : son outil (serveur/au-montage.mjs) demande au serveur local la route
// POST /api/cartes/<slug>/au-montage. Pas encore monté : le chemin du bouton « Envoyer au montage » (mêmes contrôles,
// action « montage » de la file), avec la demande du client dans le premier message du monteur et en bulle dans le chat
// Montage. Déjà monté : la demande part dans le chat Montage. Déjà en cours, pas de vidéo, pas une vidéo : BLOQUE.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { monde, attendreQue } from "./aide.mjs";
import { reglagesChat } from "../reglages.mjs";

const { demarrer } = await import("../studio.mjs");
const OUTIL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "au-montage.mjs");
const TIRET = String.fromCharCode(0x2014);

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

async function studio(m, client = "yoan") {
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return s;
}

// L'outil tel que la session le lance : un processus à part, avec l'environnement d'une session du studio.
function outil(m, s, args, { entree, env = {} } = {}) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [OUTIL, ...args], {
      env: { ...process.env, STUDIO_CONFIG: path.join(m.home, "studio.config.json"), STUDIO_ADRESSE: `http://127.0.0.1:${s.config.port}`, ...env },
    });
    let sortie = "";
    p.stdout.on("data", (x) => { sortie += x; });
    p.on("close", (code) => ok({ code, ligne: sortie.trim() }));
    p.stdin.end(entree || "");
  });
}

function reel(m, slug, { video = true, apercu = false, format = "reel" } = {}) {
  const texte = `# ${slug}\n\n## Texte complet\nOuvre ton frigo et regarde.\n\n## Légende\nLégende\n`;
  m.ecrire(`depot/contenus/${slug}/script.md`, texte);
  m.contenu(slug, { titre: `Titre ${slug}`, valide: m.valider(slug, texte), format });
  if (video) m.ecrire(`Contenu/${slug}/face/IMG_1.mov`, "video");
  if (apercu) {
    m.json(`Contenu/${slug}/face/IMG_1-montage/apercu/apercu.json`, { version: 1, fps: 30, images: 300, couches: ["coupes"],
      camera: { fichier: "apercu/camera.mp4", largeur: 720, hauteur: 1280 }, zooms: [], decalages: [], flous: [], brolls: [], calques: [] });
    m.ecrire(`Contenu/${slug}/face/IMG_1-montage/apercu/camera.mp4`, "0123");
  }
}

const journal = (m) => (fs.existsSync(m.journalClaude) ? fs.readFileSync(m.journalClaude, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const recus = (m) => journal(m).filter((e) => e.evenement === "message");
const bulles = (s, chat) => s.pont.historique(chat).filter((x) => x.role === "romain").map((x) => x.texte);

function lentPendant() {
  const avant = { scenario: process.env.FAUX_CLAUDE_SCENARIO, attente: process.env.FAUX_CLAUDE_ATTENTE };
  // Le pont lit le scénario du faux claude dans process.env (leçon du 06/12).
  process.env.FAUX_CLAUDE_SCENARIO = "lent"; process.env.FAUX_CLAUDE_ATTENTE = "3000";
  return () => { for (const [k, v] of [["FAUX_CLAUDE_SCENARIO", avant.scenario], ["FAUX_CLAUDE_ATTENTE", avant.attente]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
}

test("pas encore monté : l'outil met le contenu au montage comme le bouton, la demande arrive au monteur et dans Montage", async () => {
  const m = monde();
  const T = "ouvre-ton-frigo";
  reel(m, T);
  const remettre = lentPendant();
  nettoyages.push(remettre);
  const s = await studio(m);
  const demande = "Monte-la avec un son de Noël en fond, et coupe le début où j'hésite.";
  const r = await outil(m, s, [T, "--message", demande]);
  assert.equal(r.code, 0, r.ligne);
  assert.equal(r.ligne, "OK file C'est parti au montage : tu suis dans Montage de ce contenu.");
  // L'action « montage » de la file, sur ce contenu, avec la demande : la carte et la barre suivent comme pour le bouton.
  const a = s.file.liste().filter((x) => x.type === "montage" && x.slug === T);
  assert.equal(a.length, 1);
  assert.equal(a[0].demande, demande);
  await attendreQue(() => recus(m).length >= 1, { delaiMs: 15000 });
  const premier = recus(m)[0].texte;
  assert.match(premier, new RegExp(`^Monte la vidéo du contenu ${T}`), "le premier message du montage (gabarit)");
  assert.ok(premier.includes(`« ${demande} »`), premier);
  assert.match(premier, /c'est toi qui décides du montage/);
  assert.deepEqual(bulles(s, `${T}:monteur`), [`Transmis depuis ton chat : « ${demande} »`]);
  assert.equal(s.file.liste().find((x) => x.id === a[0].id).statut, "en_cours");

  // Pendant le montage : la demande suit au monteur (bulle dans Montage, message dans sa session), rien de plus dans la file.
  const r2 = await outil(m, s, [T, "--message", "Et mets des sous-titres jaunes."]);
  assert.equal(r2.code, 0, r2.ligne);
  assert.match(r2.ligne, /^OK chat C'est transmis à ton monteur, qui travaille déjà dessus/);
  assert.equal(s.file.liste().filter((x) => x.type === "montage" && x.slug === T).length, 1);
  await attendreQue(() => recus(m).some((x) => x.texte.includes("sous-titres jaunes")), { delaiMs: 15000 });
  assert.ok(bulles(s, `${T}:monteur`).includes("Transmis depuis ton chat : « Et mets des sous-titres jaunes. »"));
  for (const l of [r.ligne, r2.ligne, premier, ...bulles(s, `${T}:monteur`)]) assert.ok(!l.includes(TIRET));
});

test("déjà monté (aperçu prêt) : la demande part dans le chat Montage, aucune nouvelle action ; sans demande, refusé", async () => {
  const m = monde();
  const T = "deja-monte";
  reel(m, T, { apercu: true });
  const s = await studio(m);
  let r = await outil(m, s, [T]);
  assert.equal(r.code, 2);
  assert.match(r.ligne, /^BLOQUE VIDE /);
  // La demande lue sur l'entrée standard (texte avec des guillemets).
  const demande = `Refais le montage : "plus court", et garde la fin.`;
  r = await outil(m, s, [T, "--message", "-"], { entree: demande });
  assert.equal(r.ligne, "OK chat C'est transmis à ton monteur : tu suis dans Montage de ce contenu.");
  assert.equal(s.file.liste().filter((x) => x.type === "montage").length, 0, "pas d'action de montage en plus");
  assert.deepEqual(bulles(s, `${T}:monteur`), [`Transmis depuis ton chat : « ${demande} »`]);
  await attendreQue(() => recus(m).length >= 1, { delaiMs: 15000 });
  assert.match(recus(m)[0].texte, /Yoan a demandé ceci pour ce montage dans son chat avec son head of content, qui te le transmet/);
  assert.ok(recus(m)[0].texte.includes(demande));
});

test("refus : pas de vidéo, pas une vidéo, contenu inconnu, studio fermé, hors du studio ; rien n'entre dans la file", async () => {
  const m = monde();
  reel(m, "pas-filme", { video: false });
  reel(m, "un-carrousel", { video: false, format: "carrousel" });
  const s = await studio(m);
  let r = await outil(m, s, ["pas-filme", "--message", "monte-la"]);
  assert.equal(r.ligne, "BLOQUE PAS_DE_VIDEO Il n'y a pas encore de vidéo tournée pour « Titre pas-filme ».");
  r = await outil(m, s, ["un-carrousel", "--message", "monte-le"]);
  assert.match(r.ligne, /^BLOQUE PAS_UNE_VIDEO « Titre un-carrousel » n'est pas une vidéo/);
  r = await outil(m, s, ["inconnu", "--message", "monte-le"]);
  assert.match(r.ligne, /^BLOQUE INTROUVABLE /);
  assert.equal(s.file.liste().length, 0);
  // Mauvais port (studio fermé) et pas de configuration (hors du studio).
  r = await outil(m, s, ["pas-filme", "--message", "x"], { env: { STUDIO_ADRESSE: "http://127.0.0.1:1" } });
  assert.match(r.ligne, /^BLOQUE HORS_LIGNE Ton studio n'est pas ouvert/);
  r = await outil(m, s, ["pas-filme", "--message", "x"], { env: { STUDIO_CONFIG: path.join(m.racine, "absente.json") } });
  assert.match(r.ligne, /^BLOQUE HORS_STUDIO /);
  // Sans le jeton du studio, la route refuse (même contrôle que la page). Jamais d'appel synchrone ici : le serveur
  // tourne dans ce processus.
  const sans = await new Promise((ok, ko) => {
    const req = http.request({ host: "127.0.0.1", port: s.config.port, method: "POST", path: "/api/cartes/pas-filme/au-montage",
      headers: { Origin: `http://127.0.0.1:${s.config.port}`, "Content-Type": "application/json" } }, (res) => {
      let t = ""; res.on("data", (x) => { t += x; }); res.on("end", () => ok({ statut: res.statusCode, texte: t }));
    });
    req.on("error", ko); req.end("{}");
  });
  assert.equal(sans.statut, 401);
  assert.match(sans.texte, /NON_CONNECTE/);
});

test("Romain : la même route dans son studio (le même code) ; chaque session reçoit l'adresse du studio", async () => {
  const m = monde();
  const T = "frigo-romain";
  reel(m, T);
  const s = await studio(m, "romain");
  const r = await outil(m, s, [T, "--message", "Monte-la."]);
  assert.equal(r.code, 0, r.ligne);
  await attendreQue(() => recus(m).length >= 1, { delaiMs: 15000 });
  assert.match(recus(m)[0].texte, /Ce que Romain a demandé pour ce montage/);
  for (const chat of ["general", `${T}:hoc`, `${T}:monteur`]) {
    assert.equal(reglagesChat(chat, s.config).env.STUDIO_ADRESSE, `http://127.0.0.1:${s.config.port}`);
  }
});

test("montage qui attend son tour : la demande s'ajoute à son action, aucune deuxième action", async () => {
  const m = monde();
  reel(m, "premier"); reel(m, "second");
  const remettre = lentPendant();
  nettoyages.push(remettre);
  const s = await studio(m);
  assert.equal((await outil(m, s, ["premier", "--message", "Coupe le début."])).code, 0);
  await attendreQue(() => s.file.liste().some((x) => x.slug === "premier" && x.statut === "en_cours"), { delaiMs: 15000 });
  const r1 = await outil(m, s, ["second", "--message", "Son de Noël."]);
  assert.equal(r1.code, 0, r1.ligne);
  const a = () => s.file.liste().filter((x) => x.type === "montage" && x.slug === "second");
  if (a()[0].statut !== "en_file") return; // deux places libres sur cette machine : le cas « attend son tour » ne se produit pas
  const r2 = await outil(m, s, ["second", "--message", "Et plus court."]);
  assert.equal(r2.code, 0, r2.ligne);
  assert.match(r2.ligne, /^OK file Le montage attend son tour : ta demande part avec lui/);
  assert.equal(a().length, 1);
  assert.equal(a()[0].demande, "Son de Noël. ; Et plus court.");
  assert.ok(!r2.ligne.includes(TIRET));
});
