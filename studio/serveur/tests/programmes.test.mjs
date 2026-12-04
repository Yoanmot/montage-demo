// Ce qui est programmé, rangé à part (studio de Yoan, 30/11/2026) : section « Programmé » entre « En cours » et
// « Publiés » dans l'arborescence, et planning des 7 jours dans « Poster » (aujourd'hui à gauche). Réglage
// `planning_programmes` du fichier du client : vrai chez Yoan, faux chez Romain (chez lui rien ne change).
// L'état « programmé » vient du registre des publications (stade `programme`), jamais d'ailleurs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { groupesArbre, planning, jourDe, plusJours, lireQuand } = await import("../../interface/app/programmes.js");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

const carte = (slug, stade, quand = null, format = "reel") => ({ slug, titre: `Titre ${slug}`, format, stade, ...(quand ? { publication_quand: quand } : {}) });
const section = (groupes, c) => groupes.filter((g) => g.ok(c)).map((g) => g.id);

test("réglage par client : vrai chez Yoan, faux chez Romain et son studio d'essai", () => {
  assert.equal(chargerClient({ id: "yoan" }).planning_programmes, true);
  assert.equal(chargerClient({ id: "romain" }).planning_programmes, true);
  assert.equal(chargerClient({ id: "romain-test" }).planning_programmes, true);
  assert.equal(chargerClient({ id: "temoin" }).planning_programmes, false);
});

test("arborescence de Yoan : « Programmé » entre « En cours » et « Publiés », un programmé n'est plus « En cours »", () => {
  const g = groupesArbre(true);
  assert.deepEqual(g.map((x) => x.id), ["proposees", "en-cours", "programmes", "publies", "cote"]);
  assert.equal(g.find((x) => x.id === "programmes").titre, "Programmé");
  assert.ok(g.find((x) => x.id === "programmes").toujours, "la section reste là même vide");
  assert.deepEqual(section(g, carte("a", "programme", "2026-11-30 18:30")), ["programmes"]);
  assert.deepEqual(section(g, carte("b", "publie", "2026-11-28 18:30")), ["publies"], "une fois publié : Publiés, comme avant");
  for (const s of ["gardee", "script_ecrit", "valide", "tournage_prevu", "rushs_recus", "planche", "monte", "mis_en_page"]) {
    assert.deepEqual(section(g, carte("c", s)), ["en-cours"], s);
  }
  assert.deepEqual(section(g, carte("d", "abandonne")), ["cote"]);
});

test("arborescence de Romain : inchangée, un programmé reste « En cours »", () => {
  const g = groupesArbre(false);
  assert.deepEqual(g.map((x) => x.id), ["proposees", "en-cours", "publies", "cote"]);
  assert.deepEqual(section(g, carte("a", "programme", "2026-11-30 18:30")), ["en-cours"]);
  assert.deepEqual(section(g, carte("b", "publie")), ["publies"]);
});

test("planning : aujourd'hui à gauche, chaque contenu sur son jour à son heure, au-delà de 7 jours mis à part", () => {
  const cartes = [
    carte("demain-soir", "programme", "2026-12-01 18:30"),
    carte("ce-soir", "programme", "2026-11-30 18:30"),
    carte("ce-midi", "programme", "2026-11-30 12:15", "carrousel"),
    carte("dernier-jour", "programme", "2026-12-06 23:59"),
    carte("j-plus-7", "programme", "2026-12-07 00:00"),
    carte("dans-un-mois", "programme", "2026-12-30 18:30"),
    carte("hier-pas-confirme", "programme", "2026-11-29 18:30"),
    carte("sans-date", "programme"),
    carte("monte", "monte"),
    carte("publie", "publie", "2026-11-30 09:00"),
  ];
  const p = planning(cartes, "2026-11-30");
  assert.deepEqual(p.jours.map((j) => j.jour), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.deepEqual(p.jours[0].contenus.map((c) => c.slug), ["ce-midi", "ce-soir"], "aujourd'hui en premier, par heure");
  assert.deepEqual(p.jours[1].contenus.map((c) => c.slug), ["demain-soir"]);
  assert.deepEqual(p.jours[6].contenus.map((c) => c.slug), ["dernier-jour"]);
  assert.deepEqual(p.plusTard.map((c) => c.slug), ["j-plus-7", "dans-un-mois", "sans-date"], "rien ne disparaît");
  assert.deepEqual(p.avant.map((c) => c.slug), ["hier-pas-confirme"]);
  assert.equal(p.total, 8, "seuls les programmés comptent");
  assert.deepEqual(lireQuand("2026-11-30 18:30"), { jour: "2026-11-30", heure: "18 h 30" });
  assert.deepEqual(lireQuand("2026-11-30 09:00"), { jour: "2026-11-30", heure: "9 h" });
  assert.equal(lireQuand("demain"), null);
});

test("planning : le jour se lit à l'heure de Paris, minuit passé c'est déjà demain", () => {
  // 23 h 30 UTC le 30/11 = 0 h 30 le 1er décembre à Paris (UTC+1 en hiver).
  assert.equal(jourDe(new Date("2026-11-30T22:59:00Z")), "2026-11-30");
  assert.equal(jourDe(new Date("2026-11-30T23:30:00Z")), "2026-12-01");
  // Heure d'été : 22 h 30 UTC le 15/07 = 0 h 30 le 16/07 à Paris (UTC+2).
  assert.equal(jourDe(new Date("2026-07-15T22:30:00Z")), "2026-07-16");
  const auj = jourDe(new Date("2026-11-30T23:30:00Z"));
  const p = planning([carte("juste-apres-minuit", "programme", "2026-12-01 00:15"), carte("juste-avant", "programme", "2026-11-30 23:45")], auj);
  assert.deepEqual(p.jours[0].contenus.map((c) => c.slug), ["juste-apres-minuit"], "aujourd'hui = le 1er décembre");
  assert.deepEqual(p.avant.map((c) => c.slug), ["juste-avant"], "la veille ne revient pas sur aujourd'hui");
  // Changements d'heure : 7 jours qui se suivent, sans jour sauté ni doublé.
  for (const debut of ["2027-03-26", "2026-10-23", "2026-12-28"]) {
    const jours = planning([], debut).jours.map((j) => j.jour);
    assert.equal(new Set(jours).size, 7, debut);
    for (let i = 1; i < 7; i++) assert.equal(jours[i], plusJours(debut, i), debut);
  }
  assert.equal(plusJours("2027-03-27", 2), "2027-03-29");
  assert.equal(plusJours("2026-12-31", 1), "2027-01-01");
});

function requete(port, cookie, chemin) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: chemin, headers: { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie } }, (res) => {
      const m = [];
      res.on("data", (x) => m.push(x));
      res.on("end", () => resolve({ statut: res.statusCode, json: JSON.parse(Buffer.concat(m).toString("utf8")) }));
    }).on("error", reject);
  });
}

async function etat(client) {
  const m = monde();
  m.contenu("deux-programmes-un", { titre: "Programmé un" });
  m.contenu("deux-programmes-deux", { titre: "Programmé deux" });
  m.contenu("deja-sorti", { titre: "Déjà sorti" });
  m.json("depot/publications/registre.json", { version: 1, publications: {
    "deux-programmes-un": { type: "reel", statut: "programmé", prevu_le: "2099-11-30 18:30" },
    "deux-programmes-deux": { type: "reel", statut: "programmé", prevu_le: "2099-12-02T18:30:00+01:00" },
    "deja-sorti": { type: "reel", statut: "publié", publie_le: "2026-11-20T18:30:00+01:00" },
  } });
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  return (await requete(port, cookie, "/api/etat")).json;
}

test("serveur : le réglage arrive à l'interface, les programmés sont lus dans le registre avec leur heure de Paris", async () => {
  const e = await etat("yoan");
  assert.equal(e.config.planning_programmes, true);
  const parSlug = Object.fromEntries(e.cartes.map((c) => [c.slug, c]));
  assert.deepEqual([parSlug["deux-programmes-un"].stade, parSlug["deux-programmes-un"].publication_quand], ["programme", "2099-11-30 18:30"]);
  assert.deepEqual([parSlug["deux-programmes-deux"].stade, parSlug["deux-programmes-deux"].publication_quand], ["programme", "2099-12-02 18:30"]);
  assert.equal(parSlug["deja-sorti"].stade, "publie");
  const g = groupesArbre(e.config.planning_programmes);
  assert.deepEqual(e.cartes.filter((c) => g.find((x) => x.id === "programmes").ok(c)).map((c) => c.slug).sort(), ["deux-programmes-deux", "deux-programmes-un"]);
  assert.deepEqual(e.cartes.filter((c) => g.find((x) => x.id === "en-cours").ok(c)).map((c) => c.slug), []);
  const p = planning(e.cartes, "2099-11-27");
  assert.deepEqual(p.jours.map((j) => j.contenus.map((c) => c.slug)), [[], [], [], ["deux-programmes-un"], [], ["deux-programmes-deux"], []]);
});

test("serveur : chez Romain le réglage est faux", async () => {
  const e = await etat("temoin");
  assert.equal(e.config.planning_programmes, false);
});

test("interface : l'arborescence et « Poster » suivent le réglage, l'ancienne liste reste chez Romain", () => {
  const arbre = fs.readFileSync(new URL("../../interface/app/arbre.js", import.meta.url), "utf8");
  assert.match(arbre, /groupesArbre\(Boolean\(s\.config\?\.planning_programmes\), Boolean\(s\.config\?\.declinaisons\)\)/);
  const vue = fs.readFileSync(new URL("../../interface/app/vue.js", import.meta.url), "utf8");
  assert.match(vue, /s\.config\?\.planning_programmes\s*\?\s*this\.bloc\("Déjà programmés", this\.agenda\(/);
  assert.match(vue, /"Rien de programmé\."/, "la liste d'avant reste pour Romain");
  assert.match(vue, /`\+ \$\{p\.plusTard\.length\} plus tard`/);
  for (const f of [arbre, vue, fs.readFileSync(new URL("../../interface/app/programmes.js", import.meta.url), "utf8")]) assert.doesNotMatch(f, new RegExp(String.fromCharCode(0x2014)));
});
