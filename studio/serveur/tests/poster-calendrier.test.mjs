// La page « Poster » en calendrier (direction A validée par Yoan le 04/12/2026). Réglage `poster_calendrier` : vrai chez
// Yoan ; faux chez Romain, son studio d'essai et le témoin (l'ancienne page reste, les routes répondent 404).
// Calculs purs (calendrier.js) : semaines et période, filtres, contenu des cases, glisser sur un jour, bloc « pour les N »,
// avertissement de déclinaison, vidéo YouTube jamais programmable. Serveur : filtres écrits, relus, et redevenus le défaut
// à chaque ouverture (même après un redémarrage).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const C = await import("../../interface/app/calendrier.js");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, chemin, { methode = "GET", corps } = {}) {
  return new Promise((resolve, reject) => {
    const brut = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: methode, agent: false, headers: {
      Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}),
      ...(methode !== "GET" ? { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => {
        const texte = Buffer.concat(morceaux).toString("utf8");
        let json = null; try { json = JSON.parse(texte); } catch { /* pas du JSON */ }
        resolve({ statut: res.statusCode, texte, json, entetes: res.headers });
      });
    });
    req.on("error", reject);
    if (brut) req.write(brut);
    req.end();
  });
}

async function studio(m, client) {
  const env = { ...m.env, STUDIO_CLIENT: client };
  const s = await demarrer({ env, silencieux: true });
  const r = await requete(s.config.port, null, `/?t=${s.jeton}`);
  const cookie = r.entetes["set-cookie"][0].split(";")[0];
  return { s, api: (chemin, o) => requete(s.config.port, cookie, chemin, o) };
}

test("réglage par client : vrai chez Yoan, Romain (livré le 05/12/2026) et son studio d'essai, faux chez le témoin", () => {
  for (const id of ["yoan", "romain", "romain-test"]) assert.equal(chargerClient({ id }).poster_calendrier, true, id);
  assert.equal(chargerClient({ id: "temoin" }).poster_calendrier, false);
});

test("semaines : 4 par défaut (la précédente, la courante, les deux suivantes), du lundi au dimanche", () => {
  const p = C.semaines("2026-12-04", "4s");
  assert.equal(p.semaines.length, 4);
  assert.deepEqual(p.semaines.map((s) => s.lundi), ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"]);
  assert.equal(p.debut, "2026-11-23"); assert.equal(p.fin, "2026-12-20");
  assert.deepEqual(p.semaines[1].jours, ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  // Un dimanche reste dans sa semaine (pas dans la suivante).
  assert.equal(C.semaines("2026-12-06", "4s").semaines[1].lundi, "2026-11-30");
  assert.equal(C.textePeriode(p.debut, p.fin, "2026-12-04"), "23 nov. au 20 déc.");
});

test("période : 2 semaines, le mois, 3 mois ; la navigation avance d'une semaine ou d'un mois ; valeur inconnue = 4 semaines", () => {
  assert.deepEqual(C.semaines("2026-12-04", "2s").semaines.map((s) => s.lundi), ["2026-11-30", "2026-12-07"]);
  const mois = C.semaines("2026-12-04", "mois");
  assert.equal(mois.debut, "2026-11-30"); assert.equal(mois.fin, "2027-01-03"); assert.equal(mois.semaines.length, 5);
  const trois = C.semaines("2026-12-04", "3m");
  assert.equal(trois.debut, "2026-11-30"); assert.equal(trois.fin, "2027-02-28");
  assert.deepEqual(C.semaines("2026-12-04", "4s", 1).semaines.map((s) => s.lundi), ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"]);
  assert.deepEqual(C.semaines("2026-12-04", "4s", -1).semaines[0].lundi, "2026-11-16");
  const janvier = C.semaines("2026-12-04", "mois", 1);
  assert.equal(janvier.debut, "2026-12-28"); assert.equal(janvier.fin, "2027-01-31");
  assert.equal(C.semaines("2026-12-04", "n'importe").periode, "4s");
  // Changement d'heure (fin mars) : aucun jour sauté ni doublé.
  const mars = C.semaines("2027-03-29", "4s");
  assert.deepEqual(mars.semaines[1].jours.slice(-2), ["2027-04-03", "2027-04-04"]);
  assert.equal(C.nomSemaine("2026-11-23", "2026-12-04"), "Semaine dernière");
  assert.equal(C.nomSemaine("2026-11-30", "2026-12-04"), "Cette semaine");
  assert.equal(C.nomSemaine("2026-12-07", "2026-12-04"), "Semaine prochaine");
  assert.equal(C.nomSemaine("2026-12-14", "2026-12-04"), "14 au 20 déc.");
  assert.equal(C.nomSemaine("2026-12-28", "2026-12-04"), "28 déc. au 3 janv.");
});

test("filtres : défaut 4 semaines tout coché ; ce qui est faux retombe sur le défaut ; écarts comptés", () => {
  const d = C.filtresParDefaut();
  assert.deepEqual(d, { periode: "4s", sans: { statuts: [], formats: [], plateformes: [] } });
  assert.ok(C.estDefaut(d));
  assert.deepEqual(C.normaliserFiltres(null), d);
  assert.deepEqual(C.normaliserFiltres([1, 2]), d);
  const f = C.normaliserFiltres({ periode: "mois", sans: { statuts: ["declinaison", "rien"], formats: ["youtube", "story"], plateformes: ["tiktok", "tiktok"] } }, { formats: ["reel", "carrousel", "youtube"] });
  assert.deepEqual(f, { periode: "mois", sans: { statuts: ["declinaison"], formats: ["youtube"], plateformes: ["tiktok"] } });
  assert.equal(C.ecartsAuDefaut(f), 4);
  assert.equal(C.estDefaut(f), false);
  assert.equal(C.normaliserFiltres({ periode: "1an" }).periode, "4s");
  // Un format que le client n'a pas ne se décoche pas.
  assert.deepEqual(C.normaliserFiltres({ sans: { formats: ["youtube"] } }, { formats: ["reel", "carrousel"] }).sans.formats, []);
});

const CARTES = [
  { slug: "publie-a", titre: "Publié A", format: "reel", stade: "publie", publication_quand: "2026-11-24 18:30", publication_plateformes: ["instagram"] },
  { slug: "publie-b", titre: "Publié B", format: "carrousel", stade: "publie", publication_quand: "2026-12-02 12:15", publication_plateformes: ["instagram", "tiktok"] },
  { slug: "prog-a", titre: "Programmé A", format: "reel", stade: "programme", libelle: "programmé dim. 06/12", publication_quand: "2026-12-06 18:30", publication_plateformes: ["instagram", "tiktok"] },
  { slug: "prog-b", titre: "Programmé B", format: "reel", stade: "programme", libelle: "sortie à confirmer", publication_quand: "2026-12-03 18:30" },
  { slug: null, proposition_id: "p-7", titre: "Déclinaison du tableur", format: "carrousel", stade: "proposee", declinaison: { poster_vers: "2026-12-10" } },
  { slug: null, proposition_id: "p-8", titre: "Une idée", format: "reel", stade: "proposee" },
  { slug: "pret-a", titre: "Prêt A", format: "reel", stade: "monte" },
  { slug: "pret-yt", titre: "Ma vidéo YouTube", format: "youtube", stade: "monte" },
  { slug: "loin", titre: "Plus tard", format: "reel", stade: "programme", publication_quand: "2027-02-01 18:30" },
];
const STATS = { publications: [
  { le: "2026-11-24T17:30:00Z", type: "reel", slug: "publie-a", vues: 4812 },
  { le: "2026-12-02T11:15:00Z", type: "carrousel", slug: "publie-b", vues: 1930 },
  { le: "2026-11-26T17:30:00Z", type: "reel", slug: null, titre: "Sorti sans le studio", vues: 700, lien: "https://www.instagram.com/p/x/" },
] };

test("cases : publiés avec leurs vues, programmés avec heure et plateformes, déclinaisons prévues, contenus en réglage ; totaux par semaine", () => {
  const p = C.semaines("2026-12-04", "4s");
  const { jours, parSemaine } = C.elementsCalendrier({ cartes: CARTES, stats: STATS, nouveaux: new Map([["pret-a", "2026-12-08 18:30"]]), debut: p.debut, fin: p.fin });
  assert.deepEqual(jours.get("2026-11-24").map((e) => [e.genre, e.vues]), [["publie", 4812]]);
  assert.deepEqual(jours.get("2026-11-26").map((e) => [e.genre, e.titre, e.vues, e.lien]), [["publie", "Sorti sans le studio", 700, "https://www.instagram.com/p/x/"]]);
  assert.deepEqual(jours.get("2026-12-06").map((e) => [e.genre, e.heure, e.plateformes]), [["programme", "18:30", ["instagram", "tiktok"]]]);
  assert.equal(jours.get("2026-12-03")[0].souci, "sortie à confirmer", "ce qui cloche se dit sur la case");
  assert.deepEqual(jours.get("2026-12-10").map((e) => [e.genre, e.titre]), [["declinaison", "Déclinaison du tableur"]]);
  assert.deepEqual(jours.get("2026-12-08").map((e) => [e.genre, e.slug, e.heure]), [["nouveau", "pret-a", "18:30"]]);
  assert.equal(jours.has("2027-02-01"), false, "hors de la période : pas dans la grille");
  assert.equal(parSemaine.get("2026-11-23").vues, 4812 + 700);
  assert.equal(parSemaine.get("2026-11-30").vues, 1930);
  assert.equal(parSemaine.get("2026-11-30").programmes, 2);
  assert.equal(parSemaine.get("2026-12-07").declinaisons, 1);
  assert.equal(parSemaine.get("2026-12-14"), undefined, "semaine vide : rien de prévu");
});

test("cases : filtres par statut, format et plateforme ; un contenu en réglage reste toujours visible", () => {
  const p = C.semaines("2026-12-04", "4s");
  const avec = (sans) => C.elementsCalendrier({ cartes: CARTES, stats: STATS, nouveaux: new Map([["pret-a", "2026-12-08 18:30"]]), debut: p.debut, fin: p.fin,
    filtres: C.normaliserFiltres({ sans }, { formats: ["reel", "carrousel", "youtube"] }) }).jours;
  const genres = (j) => [...j.values()].flat().map((e) => e.genre).sort();
  assert.deepEqual(genres(avec({ statuts: ["publie"] })), ["declinaison", "nouveau", "programme", "programme"]);
  assert.deepEqual(genres(avec({ statuts: ["programme", "declinaison", "a_poster"] })), ["nouveau", "publie", "publie", "publie"]);
  assert.deepEqual([...avec({ formats: ["reel"] }).values()].flat().map((e) => e.slug || e.proposition_id).sort(), ["p-7", "pret-a", "publie-b"]);
  // TikTok décoché : publie-b (Instagram et TikTok) reste, rien ne part que sur TikTok ici.
  assert.equal(genres(avec({ plateformes: ["tiktok"] })).length, 7);
  // Instagram décoché : seuls restent ce qui part aussi sur TikTok (et le contenu en réglage).
  assert.deepEqual([...avec({ plateformes: ["instagram"] }).values()].flat().map((e) => e.slug).filter(Boolean).sort(), ["pret-a", "prog-a", "publie-b"]);
});

test("glisser sur un jour : ce jour, à l'heure habituelle du format ; jamais une vidéo YouTube, jamais un jour passé", () => {
  const heures = { reel: "18:30", carrousel: "12:15" };
  assert.equal(C.quandDepose({ slug: "a", format: "reel", stade: "monte" }, "2026-12-08", { heures, auj: "2026-12-04" }), "2026-12-08 18:30");
  assert.equal(C.quandDepose({ slug: "b", format: "carrousel", stade: "mis_en_page" }, "2026-12-08", { heures, auj: "2026-12-04" }), "2026-12-08 12:15");
  assert.equal(C.quandDepose({ slug: "b", format: "carrousel", stade: "mis_en_page" }, "2026-12-08", { heures: { carrousel: "09:00" }, auj: "2026-12-04" }), "2026-12-08 09:00");
  assert.equal(C.quandDepose({ slug: "a", format: "reel", stade: "monte" }, "2026-12-04", { heures, auj: "2026-12-04" }), "2026-12-04 18:30", "aujourd'hui : oui");
  assert.equal(C.quandDepose({ slug: "a", format: "reel", stade: "monte" }, "2026-12-03", { heures, auj: "2026-12-04" }), null);
  assert.equal(C.quandDepose({ slug: "y", format: "youtube", stade: "monte" }, "2026-12-08", { heures, auj: "2026-12-04" }), null);
  assert.equal(C.quandDepose({ slug: "p", format: "reel", stade: "programme" }, "2026-12-08", { heures, auj: "2026-12-04" }), null, "déjà programmé : pas un prêt");
});

test("vidéo YouTube : programmable seulement quand la chaîne est reliée, sinon avec sa raison", () => {
  const yt = CARTES.find((c) => c.slug === "pret-yt");
  assert.equal(C.estPret(yt), true);
  assert.equal(C.estProgrammable(yt), false);
  assert.equal(C.estProgrammable(yt, { youtube: true }), true);
  assert.equal(C.estProgrammable(CARTES.find((c) => c.slug === "pret-a")), true);
  assert.match(C.RAISON_YOUTUBE, /chaîne YouTube n'est pas encore reliée/);
  assert.equal(C.quandDepose(yt, "2026-12-08", { heures: {}, auj: "2026-12-04", youtube: true }), "2026-12-08 18:30");
  C.relierYoutube(true);
  try { assert.equal(C.estProgrammable(yt), true); } finally { C.relierYoutube(false); }
});

test("pour les N : jours habituels encore libres (jamais un jour déjà pris), un par jour, ou le jour de chacun ; heure par format", () => {
  const els = [{ slug: "a", format: "reel" }, { slug: "b", format: "carrousel" }, { slug: "c", format: "reel" }];
  const base = { heures: { reel: "18:30", carrousel: "12:15" }, joursHabituels: ["mardi", "jeudi", "dimanche"], auj: "2026-12-04" };
  assert.deepEqual([...C.appliquerLot(els, { ...base, pris: new Set(["2026-12-06"]) })],
    [["a", "2026-12-08 18:30"], ["b", "2026-12-10 12:15"], ["c", "2026-12-13 18:30"]]);
  assert.deepEqual([...C.appliquerLot(els, { ...base, mode: "suite", pris: new Set(["2026-12-06"]) })],
    [["a", "2026-12-05 18:30"], ["b", "2026-12-07 12:15"], ["c", "2026-12-08 18:30"]]);
  const actuels = new Map([["a", "2026-12-09 18:30"], ["b", "2026-12-11 12:15"], ["c", "maintenant"]]);
  assert.deepEqual([...C.appliquerLot(els, { ...base, mode: "garder", heures: { reel: "19:00", carrousel: "08:30" }, actuels })],
    [["a", "2026-12-09 19:00"], ["b", "2026-12-11 08:30"], ["c", "2026-12-06 19:00"]]);
  assert.equal(C.resumeLot(["2026-12-08 18:30", "2026-12-10 12:15", "2026-12-13 18:30"]), "3 contenus, du mardi 8 au dimanche 13 déc.");
  assert.equal(C.resumeLot(["2026-12-08 18:30"]), "1 contenu, le mardi 8 déc.");
  assert.equal(C.quandCourt("2026-12-08 18:30"), "mar. 8 déc., 18:30");
  assert.equal(C.quandCourt("maintenant"), "tout de suite");
});

test("le jour d'une déclinaison prévue : un avertissement, jamais un blocage", () => {
  const a = C.avertissementJour("2026-12-10", CARTES);
  assert.match(a, /Une déclinaison est prévue ce jour-là \(« Déclinaison du tableur »\)/);
  assert.match(a, /Tu peux garder ce jour/);
  assert.equal(C.avertissementJour("2026-12-11", CARTES), null);
  for (const t of [a, C.RAISON_YOUTUBE, C.resumeLot(["2026-12-08 18:30"])]) assert.ok(!t.includes(String.fromCharCode(0x2014)));
});

test("serveur (Yoan) : filtres écrits par le serveur, relus dans l'état, et redevenus le défaut après un redémarrage", async () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  let { s, api } = await studio(m, "yoan");
  nettoyages.push(() => s.arreter("fin"));
  let e = (await api("/api/etat")).json;
  assert.equal(e.config.poster_calendrier, true);
  assert.deepEqual(e.poster_filtres, C.filtresParDefaut(), "rien d'écrit : le défaut d'origine");
  const r = await api("/api/poster/filtres", { methode: "POST", corps: { filtres: { periode: "2s", sans: { statuts: ["publie"], formats: ["youtube", "inconnu"], plateformes: [] } } } });
  assert.equal(r.statut, 200, r.texte);
  assert.deepEqual(r.json.filtres, { periode: "2s", sans: { statuts: ["publie"], formats: ["youtube"], plateformes: [] } });
  const fichier = JSON.parse(fs.readFileSync(path.join(m.home, "poster-filtres.json"), "utf8"));
  assert.deepEqual(fichier.filtres, r.json.filtres, "écrit dans l'état du studio, pas seulement dans le navigateur");
  assert.deepEqual((await api("/api/poster/filtres")).json.filtres, r.json.filtres);
  await s.arreter("redemarrage");
  ({ s, api } = await studio(m, "yoan"));
  nettoyages.push(() => s.arreter("fin"));
  e = (await api("/api/etat")).json;
  assert.deepEqual(e.poster_filtres, r.json.filtres, "relu à l'ouverture suivante");
  // Revenir au départ : le défaut d'origine est réécrit.
  assert.deepEqual((await api("/api/poster/filtres", { methode: "POST", corps: { filtres: C.filtresParDefaut() } })).json.filtres, C.filtresParDefaut());
  assert.equal((await api("/api/poster/filtres", { methode: "POST", corps: { filtres: "n'importe quoi" } })).json.filtres.periode, "4s");
});

test("serveur (témoin) : pas de calendrier, pas de filtres, routes en 404", async () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  const { s, api } = await studio(m, "temoin");
  nettoyages.push(() => s.arreter("fin"));
  const e = (await api("/api/etat")).json;
  assert.equal(e.config.poster_calendrier, false);
  assert.equal(e.poster_filtres, undefined);
  assert.equal((await api("/api/poster/filtres")).statut, 404);
  assert.equal((await api("/api/poster/filtres", { methode: "POST", corps: { filtres: {} } })).statut, 404);
  assert.equal(fs.existsSync(path.join(m.home, "poster-filtres.json")), false);
});

test("cartes : où un post programmé ou publié part, lu dans le registre (sauf un refus)", async () => {
  const m = monde();
  nettoyages.push(() => m.nettoyer());
  m.contenu("prog", { titre: "Programmé" });
  m.json("depot/publications/registre.json", { version: 1, publications: {
    prog: { statut: "programmé", prevu_le: "2099-06-02 18:30", plateformes: {
      instagram: { statut: "programmé", prevu_le: "2099-06-02 18:30" }, tiktok: { statut: "failed", prevu_le: "2099-06-02 18:30", erreur: "refusé" } } } } });
  const { s, api } = await studio(m, "yoan");
  nettoyages.push(() => s.arreter("fin"));
  const c = (await api("/api/etat")).json.cartes.find((x) => x.slug === "prog");
  assert.equal(c.stade, "programme");
  assert.deepEqual(c.publication_plateformes, ["instagram"]);
});
