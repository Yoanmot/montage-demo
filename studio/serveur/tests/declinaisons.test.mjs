// Les déclinaisons de ce qui marche (studio de Yoan, 04/12/2026, idée de Romain ; réglage « declinaisons » du fichier du
// client). Le job de la semaine (lundi 7 h ou première ouverture après, semaine faite lue dans le dépôt), l'action du head
// of content dans la file, la carte d'une déclinaison (original, chiffres, garde, à poster vers le), le dossier
// « Déclinaisons » et sa pastille (état « vu » écrit par le serveur). Le choix lui-même (seuils, fenêtre, plafond) et le
// calcul de la date sont testés dans le dépôt du head of content (outils/tests/test_declinaisons.py).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

process.env.STUDIO_CLIENT = "yoan";
const { demarrer } = await import("../studio.mjs");
const { monde, attendreQue } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const D = await import("../declinaisons.mjs");
const { groupesArbre } = await import("../../interface/app/programmes.js");
const { attenduPresent } = await import("../attendus.mjs");
const { chatDeAction, messageAction } = await import("../file.mjs");
const { typeDeChat } = await import("../reglages.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

const ETAT = {
  version: 1,
  semaines: { "2026-12-14": { faite_le: "2026-12-14T08:00:00+01:00", jour: "2026-12-14", retenus: ["ca-fait-des-mois"], examines: [
    { id: "p1", slug: "ca-fait-des-mois", type: "reel", le: "2026-12-02T17:32:10Z", sujet: "Ça fait des mois", lien: "https://www.instagram.com/reel/DgdGKsQMSm8/",
      vues: 1136, partages: 3, enregistrements: 3, commentaires: 10, normale: { n: 10, vues: 662, partages_enregistrements: 3 }, x_vues: 1.72, retenu: true,
      pourquoi: "au-dessus de la normale en vues" },
    { id: "p2", slug: "tes-meilleures-idees", type: "reel", le: "2026-12-03T17:32:09Z", vues: 235, retenu: false, pourquoi: "pas au-dessus" },
  ] } },
  examines: { p1: "2026-12-14", p2: "2026-12-14" },
};
const DECL = (id, extra = {}) => ({
  id, titre: "Parler au lieu de taper, en carrousel", format: "carrousel", angle: "les trois moments", accroche: null,
  source: { type: "declinaison", ref: "ca-fait-des-mois" }, pourquoi_maintenant: "il a marché", declinaison_de: "ca-fait-des-mois",
  garde: "Le hook personnel qui contredit une habitude : c'est lui qui a fait les vues.", poster_vers: "2027-01-02",
  statut: "proposee", date_statut: "2026-12-14", raison_refus: null, slug: null, ...extra,
});

// ---------------------------------------------------------------- réglage et unités

test("réglage par client : vrai chez Yoan, Romain (livré le 05/12/2026) et son studio d'essai, faux chez le témoin", () => {
  for (const id of ["yoan", "romain", "romain-test"]) assert.equal(chargerClient({ id }).declinaisons, true, id);
  assert.equal(chargerClient({ id: "temoin" }).declinaisons, false);
});

test("semaine due : lundi à partir de 7 h, ou au premier passage après ; jamais deux fois (fichier du dépôt)", () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  const c = { ...m.config, client: chargerClient({ id: "yoan" }) };
  assert.equal(D.semaineDue(c, new Date("2026-12-14T06:59:00+01:00")), null, "lundi avant 7 h");
  assert.equal(D.semaineDue(c, new Date("2026-12-14T07:00:00+01:00")), "2026-12-14");
  assert.equal(D.semaineDue(c, new Date("2026-12-16T22:00:00+01:00")), "2026-12-14", "Mac fermé lundi : mercredi");
  assert.equal(D.semaineDue(c, new Date("2026-12-20T23:59:00+01:00")), "2026-12-14", "dimanche soir, encore la même semaine");
  m.json("depot/declinaisons/etat.json", ETAT);
  assert.equal(D.semaineDue(c, new Date("2026-12-16T22:00:00+01:00")), null, "déjà faite");
  assert.equal(D.semaineDue(c, new Date("2026-12-21T07:00:00+01:00")), "2026-12-21");
  // Le lundi suivant à 6 h (heure de Paris, le serveur peut être en UTC) : pas encore.
  assert.equal(D.semaineDue(c, new Date("2026-12-21T05:30:00Z")), null);
});

test("action : une session du head of content dans le dépôt, finie quand chaque original a sa déclinaison", () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  const a = { type: "declinaisons", semaine: "2026-12-14", slugs: ["ca-fait-des-mois", "autre"], debut: "2026-12-14T08:00:00+01:00" };
  assert.equal(chatDeAction(a), "declinaisons:2026-12-14");
  assert.deepEqual(typeDeChat("declinaisons:2026-12-14"), { genre: "declinaisons", id: "2026-12-14" });
  assert.equal(typeDeChat("declinaisons:demain"), null);
  m.contenu("ca-fait-des-mois", { titre: "Ça fait des mois que je ne tape plus" });
  const msg = messageAction(a, m.config);
  assert.match(msg, /ca-fait-des-mois \(« Ça fait des mois que je ne tape plus »\)/);
  assert.match(msg, /declinaisons\.py dossier <slug>/);
  assert.match(msg, /Déclinaisons de la semaine du 14\/12/);
  assert.doesNotMatch(msg, /c'est un reel donc/i);
  const prop = (idees, cree) => m.json(`depot/propositions/${cree.slice(0, 10)}-${cree.slice(11, 13)}${cree.slice(14, 16)}.json`, { version: 1, cree_le: cree, demande: "x", idees });
  assert.equal(attenduPresent(a, m.config), false);
  // Une déclinaison d'avant le début de l'action ne compte pas.
  prop([DECL("2026-12-01-0900-01", { declinaison_de: "autre", source: { type: "declinaison", ref: "autre" } })], "2026-12-01T09:00:00+01:00");
  prop([DECL("2026-12-14-0815-01")], "2026-12-14T08:15:00+01:00");
  assert.equal(attenduPresent(a, m.config), false, "il en manque une");
  prop([DECL("2026-12-14-0816-01", { declinaison_de: "autre", source: { type: "declinaison", ref: "autre" } })], "2026-12-14T08:16:00+01:00");
  assert.equal(attenduPresent(a, m.config), true);
});

test("arborescence : « Déclinaisons » entre « Idées proposées » et « En cours », fermé au départ ; rien chez Romain", () => {
  const decl = { proposition_id: "x", stade: "proposee", declinaison: { nouvelle: true } };
  const idee = { proposition_id: "y", stade: "proposee" };
  const g = groupesArbre(true, true);
  assert.deepEqual(g.map((x) => x.id), ["proposees", "declinaisons", "en-cours", "programmes", "publies", "cote"]);
  const dg = g.find((x) => x.id === "declinaisons");
  assert.ok(dg.ferme && dg.toujours && dg.nouvelles);
  assert.deepEqual(g.filter((x) => x.ok(decl)).map((x) => x.id), ["declinaisons"]);
  assert.deepEqual(g.filter((x) => x.ok(idee)).map((x) => x.id), ["proposees"]);
  // Mise de côté, une déclinaison va dans « Mis de côté » comme une idée.
  assert.deepEqual(g.filter((x) => x.ok({ ...decl, stade: "de_cote" })).map((x) => x.id), ["cote"]);
  const r = groupesArbre(false, false);
  assert.deepEqual(r.map((x) => x.id), ["proposees", "en-cours", "publies", "cote"]);
  assert.deepEqual(r.filter((x) => x.ok(decl)).map((x) => x.id), ["proposees"]);
});

test("interface : pastille des nouvelles, vues au déroulé du dossier ; titres de dossiers plus marqués dans les deux thèmes", () => {
  const lire = (f) => fs.readFileSync(new URL(`../../interface/${f}`, import.meta.url), "utf8");
  const arbre = lire("app/arbre.js");
  assert.match(arbre, /class="groupe-nb"/);
  assert.match(arbre, /if \(ferme && nouvelles\.length\) this\.studio\.api\.declinaisonsVues\(/);
  assert.match(lire("app/api.js"), /declinaisonsVues: \(ids\) => appel\("POST", "\/api\/declinaisons\/vues"/);
  assert.match(lire("app/maquette.js"), /async declinaisonsVues\(ids\)/);
  for (const t of ["themes/yoan.css", "themes/romain.css"]) {
    const css = lire(t);
    assert.match(css, /\.groupe-tete \{ height: 34px;[^}]*color: var\(--encre\);/, t);
    assert.match(css, /\.groupe-tete span:not\(\.compte\):not\(\.groupe-nb\) \{[^}]*font-size: 13px;/, t);
  }
  const vue = lire("app/vue.js");
  assert.match(vue, /"Tirée de : "/);
  assert.match(vue, /"À poster vers le "/);
  for (const f of [arbre, vue, lire("app/programmes.js"), lire("app/style.css")]) assert.doesNotMatch(f, new RegExp(String.fromCharCode(0x2014)));
});

test("post publié hors du studio (05/12) : fiche par sa référence, semaines et rattrapage ; message et carte sans dossier d'origine", () => {
  const m = monde();
  nettoyages.push(async () => m.nettoyer());
  const c = { ...m.config, client: chargerClient({ id: "yoan" }) };
  const HORS = { id: "z9", slug: null, ref: "ig-dgfftacorux", hors_studio: true, code: "DgFfTaCORuX", type: "reel", le: "2026-11-23T18:00:00Z",
    sujet: "Enfaite non ça fait 4 jours", lien: "https://www.instagram.com/reel/DgFfTaCORuX/", vues: 10769, partages: 92, enregistrements: 4,
    commentaires: 42, normale: { n: 10, vues: 3800, partages_enregistrements: 10 }, x_vues: 2.83, retenu: true, pourquoi: "au-dessus" };
  const VIEUX = { ...HORS, id: "z8", ref: "ig-desbpfhjp12", code: "DeSBpFhjp12", type: "carrousel", sujet: "Quand tes journées", lien: "https://www.instagram.com/p/DeSBpFhjp12/", vues: 26878 };
  const etat = { version: 1, semaines: { "2026-12-07": { examines: [HORS], retenus: ["ig-dgfftacorux"] } },
    rattrapages: { "2026-12-05": { examines: [VIEUX, { ...HORS, id: "z7", ref: "ig-autre", retenu: false }], retenus: ["ig-desbpfhjp12"] } }, examines: {} };
  assert.equal(D.ficheRetenue(etat, "ig-dgfftacorux").id, "z9");
  assert.equal(D.ficheRetenue(etat, "ig-desbpfhjp12").id, "z8", "une fiche du rattrapage se lit comme une semaine");
  assert.equal(D.ficheRetenue(etat, "ig-autre"), null, "examiné mais pas retenu");
  m.json("depot/declinaisons/etat.json", etat);
  const p = DECL("2026-12-05-1200-01", { declinaison_de: "ig-desbpfhjp12", source: { type: "declinaison", ref: "ig-desbpfhjp12" } });
  const infos = D.infosDeclinaison(c, p, { titreDe: () => null });
  assert.equal(infos.titre_de, "Quand tes journées");
  assert.equal(infos.lien_de, "https://www.instagram.com/p/DeSBpFhjp12/");
  assert.equal(infos.hors_studio, true);
  assert.equal(infos.chiffres.vues, 26878);
  const msg = messageAction({ type: "declinaisons", semaine: "2026-12-07", slugs: ["ig-dgfftacorux"] }, c);
  assert.match(msg, /ig-dgfftacorux \(« Enfaite non ça fait 4 jours », publié hors du studio : pas de script d'origine/);
  // La carte : sans dossier d'origine, le titre mène au post Instagram.
  const vue = fs.readFileSync(new URL("../../interface/app/vue.js", import.meta.url), "utf8");
  assert.match(vue, /d\.lien_de \? el\("a", \{ href: d\.lien_de, target: "_blank", rel: "noopener", class: "decl-lien" \}, nomOriginal\)/);
  assert.match(vue, /" \(ton post sur Instagram\)"/);
});

test("Poster : dans la grille de fond (cases étroites), un titre tient sur 5 lignes avant « … »", () => {
  const css = fs.readFileSync(new URL("../../interface/app/poster.css", import.meta.url), "utf8");
  assert.match(css, /\.pc-fond \.pc-ev-titre \{ -webkit-line-clamp: 5; \}/);
  for (const t of ["yoan", "romain"]) {
    const th = fs.readFileSync(new URL(`../../interface/themes/${t}.css`, import.meta.url), "utf8");
    assert.doesNotMatch(th, /pc-fond[^{]*pc-ev-titre[^{]*\{[^}]*line-clamp/, `le thème ${t} ne repose pas d'autre limite`);
  }
});

// ---------------------------------------------------------------- serveur

const FAUX_OUTIL = `#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
with open(os.environ["FAUX_DECL_LOG"], "a") as f:
    f.write(json.dumps({"argv": a, "envoi": os.environ.get("HOC_ENVOI")}) + "\\n")
semaine = a[a.index("--semaine") + 1]
os.makedirs("declinaisons", exist_ok=True)
etat = json.load(open(os.environ["FAUX_DECL_ETAT"]))
etat["semaines"] = {semaine: dict(list(etat["semaines"].values())[0])}
json.dump(etat, open("declinaisons/etat.json", "w"))
print("OK semaine=%s examines=2 retenus=1 slugs=ca-fait-des-mois" % semaine)
`;

function requete(port, cookie, methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const data = corps === undefined ? null : JSON.stringify(corps);
    const req = http.request({ host: "127.0.0.1", port, method: methode, path: chemin, headers: {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Cookie: cookie,
      ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => resolve({ statut: res.statusCode, json: JSON.parse(Buffer.concat(morceaux).toString("utf8") || "null") }));
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function studio(client) {
  const m = monde({ config: { stats: { fichier: "/dev/null", heures: 6 } } });
  m.contenu("ca-fait-des-mois", { titre: "Ça fait des mois que je ne tape plus" });
  m.ecrire("depot/outils/declinaisons.py", FAUX_OUTIL);
  const log = path.join(m.racine, "decl.jsonl");
  const etat = m.json("etat-modele.json", ETAT);
  // Les outils du dépôt reçoivent l'environnement du processus (outilDepot) : le faux outil y lit où écrire.
  process.env.FAUX_DECL_LOG = log;
  process.env.FAUX_DECL_ETAT = etat;
  process.env.FAUX_CLAUDE_JOURNAL = m.journalClaude;
  const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client, STUDIO_MAINTENANT: "2026-12-14T08:00:00+01:00",
    STUDIO_DECLINAISONS_DELAI_MS: "50" }, silencieux: true });
  const port = s.config.port;
  const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${s.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
  r.resume();
  const cookie = String(r.headers["set-cookie"]).split(";")[0];
  nettoyages.push(async () => { await s.arreter("tests"); m.nettoyer(); });
  const appels = () => { try { return fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  return { m, s, port, cookie, appels, api: (methode, chemin, corps) => requete(port, cookie, methode, chemin, corps) };
}

test("serveur de Yoan : la semaine due lance le choix, puis la session du head of content ; la carte et la pastille", async () => {
  const { m, api, appels } = await studio("yoan");
  await attendreQue(() => appels().length === 1, { delaiMs: 10000 });
  const [appel] = appels();
  assert.deepEqual(appel.argv.slice(0, 5), ["choisir", "--semaine", "2026-12-14", "--stats", "/dev/null"]);
  assert.ok(appel.argv.includes("--pousser"));
  assert.equal(appel.envoi, "differe", "actions directes : enregistré tout de suite, envoyé en fond");
  // L'action part dans la file, sur sa conversation, et la session est lancée dans le dépôt.
  const e1 = await attendreQue(async () => { const e = (await api("GET", "/api/etat")).json; return e.file.some((a) => a.type === "declinaisons") ? e : null; });
  assert.equal(e1.config.declinaisons, true);
  const a = e1.file.find((x) => x.type === "declinaisons");
  assert.deepEqual([a.semaine, a.slugs], ["2026-12-14", ["ca-fait-des-mois"]]);
  await attendreQue(() => m.lancements().find((l) => l.evenement === "message" && /Les déclinaisons de la semaine du 14\/12\/2026/.test(l.texte)));
  const lance = m.lancements().find((l) => l.evenement === "lancement");
  assert.equal(fs.realpathSync(lance.cwd), fs.realpathSync(m.depot));
  // Semaine faite (fichier du dépôt) : un nouveau passage ne relance rien.
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(appels().length, 1);

  // Le head of content a proposé : la carte arrive dans « Déclinaisons », nouvelle, avec l'original et ses chiffres.
  m.json("depot/propositions/2026-12-14-0815.json", { version: 1, cree_le: "2026-12-14T08:15:00+01:00", demande: "Déclinaisons de la semaine du 14/12",
    idees: [DECL("2026-12-14-0815-01"), DECL("2026-12-14-0815-02", { titre: "Une idée mise de côté", statut: "de_cote" })] });
  const carte = await attendreQue(async () => (await api("GET", "/api/etat")).json.cartes.find((c) => c.proposition_id === "2026-12-14-0815-01"));
  assert.deepEqual(carte.declinaison, {
    de: "ca-fait-des-mois", titre_de: "Ça fait des mois que je ne tape plus", lien_de: "https://www.instagram.com/reel/DgdGKsQMSm8/",
    chiffres: { vues: 1136, x_vues: 1.72, partages: 3, enregistrements: 3, commentaires: 10, normale_vues: 662 },
    hors_studio: false,
    garde: "Le hook personnel qui contredit une habitude : c'est lui qui a fait les vues.", poster_vers: "2027-01-02", nouvelle: true,
  });
  const cote = (await api("GET", "/api/etat")).json.cartes.find((c) => c.proposition_id === "2026-12-14-0815-02");
  assert.equal(cote.declinaison.nouvelle, false, "une mise de côté n'allume pas la pastille");
  // Il déroule le dossier : vue, écrit sur le disque, la carte n'est plus nouvelle.
  const r = await api("POST", "/api/declinaisons/vues", { ids: ["2026-12-14-0815-01", "../pas-un-id"] });
  assert.deepEqual(r.json, { vues: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.home, "declinaisons-vues.json"), "utf8")).vues, ["2026-12-14-0815-01"]);
  const apres = (await api("GET", "/api/etat")).json.cartes.find((c) => c.proposition_id === "2026-12-14-0815-01");
  assert.equal(apres.declinaison.nouvelle, false);
});

test("serveur du témoin (Romain) : pas de job, pas de dossier, une déclinaison reste une idée", async () => {
  const { m, api, appels } = await studio("temoin");
  m.json("depot/propositions/2026-12-14-0815.json", { version: 1, cree_le: "2026-12-14T08:15:00+01:00", demande: "x", idees: [DECL("2026-12-14-0815-01")] });
  await new Promise((r) => setTimeout(r, 400));
  const e = (await api("GET", "/api/etat")).json;
  assert.equal(e.config.declinaisons, false);
  assert.equal(appels().length, 0);
  assert.equal(e.file.filter((a) => a.type === "declinaisons").length, 0);
  const c = e.cartes.find((x) => x.proposition_id === "2026-12-14-0815-01");
  assert.ok(c && !("declinaison" in c));
});
