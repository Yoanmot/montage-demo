// Le plan de tournage vidéo par vidéo (studio de Yoan, 04/12/2026, réglage « tournage_par_video » du client).
// Chaque vidéo avec sa face caméra puis ses plans ; un plan partagé sous la première vidéo qui l'utilise ; une prise cochée
// remonte dans « Fait », une prise sautée descend en bas, décocher ou reprendre la remet à sa place ; un plan écrit à
// l'ancienne (toutes les face caméra d'abord) se regroupe pareil. Rien ne change dans les données : seulement l'affichage.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { rangerParVideo } from "../../interface/app/plan-ordre.js";
import { bulles } from "../tournage.mjs";

process.env.STUDIO_CLIENT ??= "temoin";
const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");

const mondes = [];
after(() => { for (const m of mondes) m.nettoyer(); });

const A = "le-tableur", B = "tes-messages", C = "carrousel-photos";
const CONTENUS = [{ slug: A, titre: "Le tableur" }, { slug: B, titre: "Tes messages" }, { slug: C, titre: "Le carrousel" }];
const b = (n, type, slugs, extra = {}) => ({ n, type, titre: type === "face" ? "Face caméra" : type === "b-roll" ? "B-roll" : "Photo",
  contenus: slugs.map((s) => CONTENUS.find((c) => c.slug === s)), deja: false, ...extra });

// Le plan à l'ancienne, tel que le serveur l'envoie (faces, puis b-rolls par lieu, puis photos).
const ANCIEN = [
  b(1, "face", [A]), b(2, "face", [B]),
  b(3, "b-roll", [B, A]),              // partagé : B le cite d'abord, mais A est avant B dans la liste du plan
  b(4, "b-roll", [A]),
  b(5, "b-roll", [B], { deja: true }), // déjà filmé : pas de case, reste à sa place
  b(6, "photo", [C]), b(7, "photo", [A]),
];
const ordre = (r) => r.videos.map((v) => [v.slug, v.prises.map((p) => p.n)]);

test("ordre par contenu : la face caméra puis les plans de chaque vidéo, un plan partagé sous la première qui l'utilise", () => {
  const r = rangerParVideo(ANCIEN, CONTENUS, { coches: [], sautees: [] });
  assert.deepEqual(ordre(r), [[A, [1, 3, 4, 7]], [B, [2, 5]], [C, [6]]]);
  const partage = r.videos[0].prises.find((p) => p.n === 3);
  assert.deepEqual(partage.aussi, ["Tes messages"]);
  assert.equal(partage.video_titre, "Le tableur");
  assert.deepEqual(r.videos[0].prises.find((p) => p.n === 4).aussi, []);
  assert.deepEqual([r.fait, r.sautees], [[], []]);
});

test("un plan déjà écrit vidéo par vidéo garde son ordre ; un plan à l'ancienne donne le même résultat", () => {
  const neuf = [ANCIEN[0], ANCIEN[2], ANCIEN[3], ANCIEN[6], ANCIEN[1], ANCIEN[4], ANCIEN[5]];
  assert.deepEqual(ordre(rangerParVideo(neuf, CONTENUS, {})), ordre(rangerParVideo(ANCIEN, CONTENUS, {})));
  // Contenus donnés en slugs seuls (plan brut) : même ordre.
  assert.deepEqual(ordre(rangerParVideo(ANCIEN, CONTENUS.map((c) => c.slug), {})), [[A, [1, 3, 4, 7]], [B, [2, 5]], [C, [6]]]);
});

test("coché remonte dans « Fait », sauté descend en bas, décocher ou reprendre remet à sa place", () => {
  // Deux face caméra de suite, puis un b-roll sauté (ce que Yoan fait quand il tourne toutes ses faces d'abord).
  const suivi = { coches: [2, 1], sautees: [4] };
  const r = rangerParVideo(ANCIEN, CONTENUS, suivi);
  assert.deepEqual(r.fait.map((p) => p.n), [1, 2], "dans l'ordre des vidéos, pas dans l'ordre des clics");
  assert.deepEqual(r.sautees.map((p) => p.n), [4]);
  assert.deepEqual(ordre(r), [[A, [3, 7]], [B, [5]], [C, [6]]], "il reste les b-rolls de chaque vidéo");
  // Décoche la face de B, reprends le b-roll de A : chacun revient à sa place dans sa vidéo.
  const r2 = rangerParVideo(ANCIEN, CONTENUS, { coches: [1], sautees: [] });
  assert.deepEqual(r2.fait.map((p) => p.n), [1]);
  assert.deepEqual(ordre(r2), [[A, [3, 4, 7]], [B, [2, 5]], [C, [6]]]);
  // Tout fait dans une vidéo : elle disparaît de la liste (ses prises sont dans « Fait »).
  const r3 = rangerParVideo(ANCIEN, CONTENUS, { coches: [6] });
  assert.deepEqual(r3.videos.map((v) => v.slug), [A, B]);
  // Sautée l'emporte sur cochée ; une prise déjà filmée ne bouge jamais.
  const r4 = rangerParVideo(ANCIEN, CONTENUS, { coches: [3, 5], sautees: [3, 5] });
  assert.deepEqual([r4.fait.map((p) => p.n), r4.sautees.map((p) => p.n)], [[], [3]]);
  assert.ok(r4.videos[1].prises.some((p) => p.n === 5));
});

test("prise d'un contenu absent de la liste : sa vidéo à la fin, rien de perdu", () => {
  const r = rangerParVideo([...ANCIEN, { n: 8, type: "b-roll", titre: "B-roll", contenus: [{ slug: "autre", titre: "Autre" }] }], CONTENUS, {});
  assert.deepEqual(r.videos.at(-1), { slug: "autre", titre: "Autre", prises: [r.videos.at(-1).prises[0]] });
  assert.equal(r.videos.flatMap((v) => v.prises).length, 8);
});

test("plan réel du serveur (face d'abord) : regroupé par vidéo à partir de ses bulles", () => {
  const m = monde(); mondes.push(m);
  for (const s of [A, B]) m.ecrire(`depot/contenus/${s}/script.md`, `# ${s}\n\n## Texte complet\n\nUne phrase.\n`);
  const plan = { version: 1, id: "2026-11-30-1417", cree_le: "2026-11-30T14:17:00+01:00", contenus: [A, B], duree_estimee_min: 20,
    prises: [
      { n: 1, type: "face", contenus: [{ slug: A, usages: [] }], mouvements: [] },
      { n: 2, type: "face", contenus: [{ slug: B, usages: [] }], mouvements: [] },
      { n: 3, type: "b-roll", contenus: [{ slug: B, usages: [{ mouvement: 1, phrase: "tes messages" }] }], mouvements: ["tu ouvres tes messages"] },
      { n: 4, type: "b-roll", contenus: [{ slug: A, usages: [{ mouvement: 1, phrase: "ton tableur" }] }, { slug: B, usages: [{ mouvement: 1, phrase: "ton écran" }] }], mouvements: ["tu ouvres ton tableur"] },
    ] };
  const titres = new Map([[A, "Le tableur"], [B, "Tes messages"]]);
  const bl = bulles(m.config, plan, titres);
  assert.deepEqual(bl.map((x) => x.n), [1, 2, 3, 4], "le serveur ne change pas d'ordre (Romain : sections par type)");
  const r = rangerParVideo(bl, plan.contenus.map((s) => ({ slug: s, titre: titres.get(s) })), {});
  assert.deepEqual(ordre(r), [[A, [1, 4]], [B, [2, 3]]]);
  assert.deepEqual(r.videos[0].prises[1].aussi, ["Tes messages"]);
});

async function etat(client) {
  const m = monde(); mondes.push(m);
  const srv = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
  try {
    const port = srv.config.port;
    const r = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: `/?t=${srv.jeton}`, headers: { Host: `127.0.0.1:${port}` } }, ok).on("error", ko));
    r.resume();
    const ck = String(r.headers["set-cookie"]).split(";")[0];
    const corps = await new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: "/api/etat", headers: { Host: `127.0.0.1:${port}`, Cookie: ck } }, (res) => {
      let t = ""; res.setEncoding("utf8"); res.on("data", (x) => { t += x; }); res.on("end", () => ok(t));
    }).on("error", ko));
    return JSON.parse(corps);
  } finally { await srv.arreter(); }
}

test("réglage par client : coupé chez le témoin (sections par type), allumé chez Yoan et Romain (05/12/2026)", async () => {
  assert.equal((await etat("temoin")).config.tournage_par_video, false);
  assert.equal((await etat("yoan")).config.tournage_par_video, true);
});
