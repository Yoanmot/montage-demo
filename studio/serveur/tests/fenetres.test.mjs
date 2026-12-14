// L'écran de tournage avec un vrai Chrome sans fenêtre visible (29/11/2026). Au premier vrai tournage, « Préparer ton
// écran de tournage » pour le deuxième reel avait refermé la fenêtre de la mindmap et en avait ouvert une autre :
// l'enregistreur, qui suivait l'ancienne, a filmé son image figée. Ici : la même fenêtre (même processus, même page,
// même fenêtre du système) change de page, son titre reste « Mindmap du tournage » ; une fenêtre fermée est rouverte ;
// et la fenêtre n'est jamais un enfant du serveur (le garde ne redémarre qu'un serveur sans enfant).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";

process.env.STUDIO_FENETRES_SANS_ECRAN = "1";
delete process.env.STUDIO_CHROME;
const { ouvrirFenetre, fermerFenetre, programmeChrome, TITRES } = await import("../fenetres.mjs");

const SKIP = (process.platform !== "darwin" || !programmeChrome()) && "Chrome du Mac absent";
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fenetres-")));
const config = { home };
const PLACE = { largeur: 788, hauteur: 728, x: 362, y: 254 };
const srv = http.createServer((q, r) => {
  const reel = decodeURIComponent(q.url.slice(1));
  r.setHeader("content-type", "text/html; charset=utf-8");
  // La page change son titre après coup, comme une vraie mindmap pourrait le faire.
  r.end(`<!doctype html><title>Mindmap : ${reel}</title><h1>${reel}</h1><script>setTimeout(() => { document.title = "Autre titre ${reel}"; }, 200)</script>`);
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${srv.address().port}`;
after(async () => { for (const r of ["notes", "mindmap"]) await fermerFenetre(config, r); srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const ps = (pid, champ) => execFileSync("/bin/ps", ["-o", `${champ}=`, "-p", String(pid)], { encoding: "utf8" }).trim();
async function vue(role) {
  const port = Number(fs.readFileSync(path.join(home, "fenetres", `profil-${role}`, "DevToolsActivePort"), "utf8").split("\n")[0]);
  const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === "page");
  assert.equal(pages.length, 1, JSON.stringify(pages));
  // La fenêtre du système qui porte la page (celle que l'enregistreur capture).
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((ok) => { ws.onopen = ok; });
  const fenetre = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(e.data).result?.windowId); ws.send(JSON.stringify({ id: 1, method: "Browser.getWindowForTarget" })); });
  ws.close();
  return { port, id: pages[0].id, titre: pages[0].title, url: pages[0].url, fenetre };
}

test("changer de reel : la même fenêtre change de page, même processus, même fenêtre, même titre", { skip: SKIP }, async () => {
  const a = await ouvrirFenetre(config, "mindmap", `${base}/reel-A`, PLACE);
  assert.equal(a.reprise, false);
  await pause(600);
  const va = await vue("mindmap");
  assert.deepEqual([va.titre, va.url], [TITRES.mindmap, `${base}/reel-A`], "titre stable même quand la page change le sien");
  const b = await ouvrirFenetre(config, "mindmap", `${base}/reel-B`, PLACE);
  await pause(600);
  const vb = await vue("mindmap");
  assert.equal(b.reprise, true);
  assert.equal(b.pid, a.pid, "même processus");
  assert.deepEqual([vb.id, vb.fenetre], [va.id, va.fenetre], "même page, même fenêtre du système");
  assert.deepEqual([vb.titre, vb.url], ["Mindmap du tournage", `${base}/reel-B`]);
  // Détachée du serveur : pas son enfant, pas dans son groupe de processus.
  assert.notEqual(Number(ps(a.pid, "ppid")), process.pid);
  assert.notEqual(Number(ps(a.pid, "pgid")), Number(ps(process.pid, "pgid")));
});

test("les notes : même fenêtre d'un reel à l'autre, titre « Tes notes »", { skip: SKIP }, async () => {
  const f = (n) => { const p = path.join(home, `notes-${n}.html`); fs.writeFileSync(p, `<title>Tes notes</title><p>${n}</p>`); return `file://${p}#haut`; };
  const a = await ouvrirFenetre(config, "notes", f("a"), PLACE);
  const b = await ouvrirFenetre(config, "notes", f("b"), PLACE);
  await pause(400);
  const v = await vue("notes");
  assert.deepEqual([b.pid, b.reprise, v.titre, v.url], [a.pid, true, "Tes notes", f("b")]);
});

test("fenêtre fermée par Yoan, ou Chrome resté sans fenêtre : on en rouvre une, titre stable", { skip: SKIP }, async () => {
  const a = await ouvrirFenetre(config, "mindmap", `${base}/reel-C`, PLACE);
  // Chrome sans fenêtre (sur le Mac, fermer la dernière fenêtre laisse Chrome ouvert) : la page est fermée.
  const v = await vue("mindmap");
  await fetch(`http://127.0.0.1:${v.port}/json/close/${v.id}`);
  await pause(400);
  const b = await ouvrirFenetre(config, "mindmap", `${base}/reel-D`, PLACE);
  assert.equal(b.reprise, false);
  assert.notEqual(b.pid, a.pid);
  for (let i = 0; i < 30 && vivant(a.pid); i++) await pause(100);
  assert.ok(!vivant(a.pid), "l'ancien Chrome sans fenêtre est refermé");
  // Processus fermé : rouvert.
  process.kill(b.pid, "SIGTERM");
  for (let i = 0; i < 50 && vivant(b.pid); i++) await pause(100);
  const c = await ouvrirFenetre(config, "mindmap", `${base}/reel-E`, PLACE);
  await pause(600);
  const vc = await vue("mindmap");
  assert.deepEqual([c.reprise, vc.titre, vc.url], [false, "Mindmap du tournage", `${base}/reel-E`]);
});

// Bug du 14/12/2026 : un Chrome sans fenêtre, relancé seul par une mise à jour (--no-startup-window), tenait le profil
// de la mindmap sans être noté par le serveur. Chaque Chrome lancé lui passait l'adresse et se fermait aussitôt ; le
// vieux n'ouvrait rien, et le serveur disait la mindmap ouverte. Ici : il est retrouvé par le verrou du profil,
// refermé, et la fenêtre neuve tient (même processus vivant, page sur l'adresse, titre stable).
test("un Chrome sans fenêtre qui tient le profil sans être noté : refermé, la fenêtre neuve s'ouvre vraiment", { skip: SKIP }, async () => {
  await fermerFenetre(config, "mindmap");
  const profil = path.join(home, "fenetres", "profil-mindmap");
  const { spawn } = await import("node:child_process");
  const vieux = spawn(programmeChrome(), [`--user-data-dir=${profil}`, "--no-first-run", "--use-mock-keychain", "--password-store=basic",
    "--remote-debugging-port=0", "--no-startup-window", "--headless=new"], { detached: true, stdio: "ignore" });
  vieux.unref();
  for (let i = 0; i < 80 && !fs.existsSync(path.join(profil, "SingletonLock")); i++) await pause(100);
  assert.ok(fs.readlinkSync(path.join(profil, "SingletonLock")).endsWith(`-${vieux.pid}`), "le vieux Chrome tient le profil");
  assert.ok(!fs.existsSync(path.join(home, "fenetres", "mindmap.json")), "rien de noté par le serveur");
  try {
    const a = await ouvrirFenetre(config, "mindmap", `${base}/reel-F`, PLACE);
    for (let i = 0; i < 30 && vivant(vieux.pid); i++) await pause(100);
    assert.ok(!vivant(vieux.pid), "le vieux Chrome est refermé");
    assert.deepEqual([a.fenetre, a.reprise, vivant(a.pid)], [true, false, true], "la fenêtre annoncée tient vraiment");
    await pause(600);
    const v = await vue("mindmap");
    assert.deepEqual([v.titre, v.url], [TITRES.mindmap, `${base}/reel-F`]);
    assert.deepEqual([a.place.largeur, a.place.hauteur], [PLACE.largeur, PLACE.hauteur], "la place rendue est celle de la fenêtre");
  } finally { try { process.kill(vieux.pid, "SIGKILL"); } catch {} }
});
