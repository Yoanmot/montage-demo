// L'avancement du montage (06/12/2026) : à la place des lignes d'activité du chat du monteur, une barre et le nom de
// l'étape, déduits des fichiers du dossier de montage et de leurs dates par rapport au début du tour. Dossiers fabriqués
// aux différents stades : tour neuf, retouche, montage simple, fabrication (rendu en cours), attente d'une place.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { calculer, avancementMontage, fabrication, ETAPES } from "../avancement.mjs";

const racines = [];
after(() => racines.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

const T0 = Date.parse("2026-12-06T10:00:00Z");
const AVANT = T0 - 86400e3;           // un tour d'hier
const min = (n) => T0 + n * 60e3;     // n minutes après le début du tour

function media(slug = "ma-video", { clips = false } = {}) {
  const r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "avancement-")));
  racines.push(r);
  fs.mkdirSync(path.join(r, slug, "face"), { recursive: true });
  if (clips) { fs.mkdirSync(path.join(r, slug, "b-roll"), { recursive: true }); fs.writeFileSync(path.join(r, slug, "b-roll", "clip.mov"), "x"); }
  const d = path.join(r, slug, "face", "rush-montage");
  const ecrire = (rel, quand, contenu = "{}") => {
    const f = path.join(d, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, typeof contenu === "string" ? contenu : JSON.stringify(contenu));
    fs.utimesSync(f, new Date(quand), new Date(quand));
    return f;
  };
  return { r, slug, d, ecrire };
}

const PLAN_ROMAIN = { plan: 1, animations: Array.from({ length: 9 }, (_, i) => ({ id: `a0${i + 1}`, geste: "sur-mesure" })) };
const tour = (o = {}) => ({ debut: T0, fabrication: false, attente: null, ...o });

test("tour neuf : de la préparation à l'aperçu, étape par étape, la barre ne fait qu'avancer", () => {
  const m = media("neuf", { clips: true });
  const vu = [];
  const point = () => { const a = calculer(m.r, m.slug, tour()); vu.push(a); return a; };
  assert.deepEqual(point(), { etape: "preparation", libelle: "Préparation", detail: null, pourcentage: 0 });
  m.ecrire("info.json", min(0.5));
  assert.equal(point().etape, "transcription");
  m.ecrire("words.json", min(1.2));
  assert.equal(point().etape, "coupes");
  m.ecrire("filtre.txt", min(2), "x"); m.ecrire("words.cut.json", min(2)); m.ecrire("edl.json", min(2));
  assert.equal(point().libelle, "Tes plans filmés", "des clips dans b-roll/ : leurs vignettes sont attendues");
  fs.mkdirSync(path.join(m.r, m.slug, "b-roll", "b-roll-vignettes"));
  fs.writeFileSync(path.join(m.r, m.slug, "b-roll", "b-roll-vignettes", "clip.jpg"), "x");
  fs.utimesSync(path.join(m.r, m.slug, "b-roll", "b-roll-vignettes", "clip.jpg"), new Date(min(3)), new Date(min(3)));
  assert.equal(point().etape, "plan");
  m.ecrire("plan-montage.json", min(6), PLAN_ROMAIN);
  m.ecrire("zooms.txt", min(7), "x");
  const a0 = point();
  assert.deepEqual([a0.etape, a0.detail], ["animations", "0 sur 9"]);
  for (const id of ["a01", "a02-derriere", "a02-devant", "a03", "a04"]) m.ecrire(`calques/${id}/calque.json`, min(8));
  const a4 = point();
  assert.deepEqual([a4.libelle, a4.detail], ["Animations", "4 sur 9"], "un geste à deux calques compte une fois");
  assert.ok(a4.pourcentage > a0.pourcentage, "chaque animation écrite fait avancer la barre");
  for (const id of ["a05", "a06", "a07", "a08", "a09"]) m.ecrire(`calques/${id}/index.html`, min(9), "<html>");
  assert.equal(point().etape, "sous_titres", "toutes écrites : l'étape suivante");
  m.ecrire("calques/st/index.html", min(9.5), "<html>");
  assert.equal(point().etape, "b_roll");
  m.ecrire("b-roll.txt", min(10), "x");
  assert.equal(point().etape, "sons");
  m.ecrire("sons.json", min(10.3));
  assert.equal(point().libelle, "Vérification des moments clés");
  m.ecrire("planche/planche.png", min(14), "x");
  assert.equal(point().etape, "apercu");
  m.ecrire("apercu/apercu.json", min(19));
  const fin = point();
  // Tout écrit, tour pas fini : « finitions » à 99, jamais 100 % tant que c'est en cours.
  assert.deepEqual([fin.etape, fin.pourcentage], ["finitions", 99]);
  const pcts = vu.map((x) => x.pourcentage);
  assert.deepEqual(pcts, [...pcts].sort((x, y) => x - y), `jamais en arrière : ${pcts.join(" ")}`);
  // Poids réalistes : écrire le plan pèse plus que la transcription, les moments clés et l'aperçu pèsent lourd.
  const poids = Object.fromEntries(ETAPES.map((e) => [e.id, e.poids]));
  assert.ok(poids.plan > poids.transcription && poids.animations > poids.zooms && poids.apercu > poids.sons);
});

test("tour neuf sans plan filmé : l'étape des vignettes n'est pas attendue, ni la pose des plans", () => {
  const m = media("sans-clip");
  for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json"]) m.ecrire(f, min(1));
  assert.equal(calculer(m.r, m.slug, tour()).etape, "plan");
  m.ecrire("plan-montage.json", min(4), PLAN_ROMAIN);
  for (let i = 1; i <= 9; i++) m.ecrire(`calques/a0${i}/calque.json`, min(6));
  m.ecrire("calques/st/index.html", min(7), "<html>");
  assert.equal(calculer(m.r, m.slug, tour()).etape, "sons");
});

test("montage simple (sans plan ni animation) : les étapes sautées sortent du compte", () => {
  const m = media("simple");
  for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json"]) m.ecrire(f, min(1));
  const avant = calculer(m.r, m.slug, tour());
  m.ecrire("zooms.txt", min(2), "x");
  m.ecrire("calques/st/index.html", min(2.5), "<html>");
  const apres = calculer(m.r, m.slug, tour());
  assert.equal(apres.etape, "sons");
  assert.ok(apres.pourcentage > avant.pourcentage);
  m.ecrire("sons.json", min(3)); m.ecrire("planche/planche.png", min(4), "x");
  assert.equal(calculer(m.r, m.slug, tour()).etape, "apercu");
});

test("reel de Yoan : les animations sur mesure du plan se comptent une par une", () => {
  const m = media("yoan");
  for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json"]) m.ecrire(f, min(1));
  m.ecrire("plan-montage.json", min(4), { contrat: "plan-yoan/1", elements: [
    { type: "hook" }, { type: "sur_mesure", calque: "calques/sm-hook" }, { type: "son" }, { type: "zoom" },
    { type: "sur_mesure", calque: "calques/sm-liste" }, { type: "sur_mesure", calque: "calques/sm-fin" }, { type: "sous_titres" },
  ] });
  m.ecrire("zooms.txt", min(5), "x");
  m.ecrire("calques/sm-hook/index.html", min(6), "<html>");
  // Un calque d'un ancien tour ne compte pas.
  m.ecrire("calques/sm-liste/index.html", AVANT, "<html>");
  assert.equal(calculer(m.r, m.slug, tour()).detail, "1 sur 3");
});

test("retouche : rien de touché, l'étape n'a pas de chiffre ; puis seules les étapes refaites et l'aperçu comptent", () => {
  const m = media("retouche", { clips: true });
  for (const f of ["info.json", "words.json", "filtre.txt", "words.cut.json", "plan-montage.json", "zooms.txt", "calques/a01/calque.json",
    "calques/st/index.html", "b-roll.txt", "sons.json", "planche/planche.png", "apercu/apercu.json"]) m.ecrire(f, AVANT);
  assert.deepEqual(calculer(m.r, m.slug, tour()), { etape: "preparation", libelle: "Préparation", detail: null, pourcentage: null });
  m.ecrire("calques/st/index.html", min(2), "<html>");
  const a = calculer(m.r, m.slug, tour());
  assert.equal(a.etape, "moments", "après la brique touchée : les moments clés, pas les sons ni les plans filmés");
  assert.ok(a.pourcentage > 0 && a.pourcentage < 50, `${a.pourcentage}`);
  assert.equal(a.detail, null);
  m.ecrire("planche/planche.png", min(4), "x");
  assert.equal(calculer(m.r, m.slug, tour()).etape, "apercu");
  m.ecrire("apercu/apercu.json", min(6));
  assert.equal(calculer(m.r, m.slug, tour()).pourcentage, 99);
});

test("retouche « garde l'autre prise » : coupes refaites, tout ce qui suit est attendu, animations comptées", () => {
  const m = media("autre-prise");
  for (const f of ["info.json", "words.json", "plan-montage.json", "apercu/apercu.json"]) m.ecrire(f, AVANT, f === "plan-montage.json" ? PLAN_ROMAIN : "{}");
  m.ecrire("filtre.txt", min(1), "x");
  assert.equal(calculer(m.r, m.slug, tour()).etape, "plan");
  m.ecrire("plan-montage.json", min(2), PLAN_ROMAIN);
  m.ecrire("zooms.txt", min(3), "x");
  m.ecrire("calques/a01/calque.json", min(4));
  assert.equal(calculer(m.r, m.slug, tour()).detail, "1 sur 9");
});

function avancementRendu(m, quand, etat) {
  return m.ecrire("rendu-avancement.json", quand, { version: 1, pid: 1, images: 1000, ...etat });
}

test("fabrication : le rendu donne son avancement (calques, puis encodage lu dans la progression de ffmpeg)", () => {
  const m = media("fabrique");
  for (const f of ["info.json", "filtre.txt", "plan-montage.json", "apercu/apercu.json"]) m.ecrire(f, AVANT);
  const t = tour({ fabrication: true });
  const a0 = calculer(m.r, m.slug, t);
  assert.deepEqual([a0.etape, a0.pourcentage], ["preparation", 0], "le clic « Fabrique la vidéo » : la fin du tour est la vidéo");
  avancementRendu(m, min(0.5), { phase: "calques", calques: { nombre: 4, faits: 2, a_rendre: 1000, rendues: 500 }, detourage: { nombre: 0, faits: 0 } });
  const a1 = calculer(m.r, m.slug, t);
  assert.equal(a1.libelle, "Fabrication de la vidéo");
  const f1 = fabrication(m.d);
  // 500 images de calques sur 1000 (0,52 s chacune), puis l'encodage de 1000 images (0,105 s) : 5 + 260 sur 5 + 520 + 5 + 105 + 10
  // (son : 5 s sans aucun son posé).
  assert.ok(Math.abs(f1.part - 265 / 645) < 0.01, `${f1.part}`);
  assert.ok(Math.abs(f1.minutes - 645 / 60) < 0.01);
  avancementRendu(m, min(5), { phase: "encodage", calques: { nombre: 4, faits: 4, a_rendre: 1000, rendues: 1000 }, detourage: { nombre: 0, faits: 0 }, encodage: "rendu-cache/encodage.txt" });
  m.ecrire("rendu-cache/encodage.txt", min(5), "frame=100\nfps=9\nprogress=continue\nframe=600\nfps=10\nprogress=continue\n");
  const f2 = fabrication(m.d);
  assert.ok(Math.abs(f2.part - (5 + 520 + 5 + 63) / 645) < 0.01, `${f2.part}`);
  const a2 = calculer(m.r, m.slug, t);
  assert.ok(a2.pourcentage > a1.pourcentage);
  // La vidéo est fabriquée (rendu.json) : la vérification, presque au bout.
  avancementRendu(m, min(9), { phase: "fini" });
  m.ecrire("rendu.json", min(9));
  const a3 = calculer(m.r, m.slug, t);
  assert.equal(a3.libelle, "Vérification de la vidéo");
  assert.ok(a3.pourcentage >= 90 && a3.pourcentage < 100, `${a3.pourcentage}`);
});

test("fabrication demandée par un message écrit : reconnue dès que le rendu commence", () => {
  const m = media("ecrit");
  for (const f of ["info.json", "filtre.txt", "apercu/apercu.json"]) m.ecrire(f, AVANT);
  assert.equal(calculer(m.r, m.slug, tour()).pourcentage, null);
  avancementRendu(m, min(1), { phase: "son", calques: { nombre: 0, faits: 0, a_rendre: 0, rendues: 0 }, detourage: { nombre: 0, faits: 0 } });
  const a = calculer(m.r, m.slug, tour());
  assert.equal(a.etape, "fabrication");
  assert.ok(a.pourcentage > 0);
});

test("un rendu relancé dans le même tour : le pourcentage montré ne recule pas", () => {
  const m = media("relance");
  for (const f of ["info.json", "filtre.txt", "apercu/apercu.json"]) m.ecrire(f, AVANT);
  const t = tour({ fabrication: true });
  avancementRendu(m, min(1), { phase: "encodage", calques: { nombre: 0, faits: 0, a_rendre: 0, rendues: 0 }, detourage: { nombre: 0, faits: 0 } });
  const haut = avancementMontage(m.r, m.slug, t).pourcentage;
  avancementRendu(m, min(2), { phase: "preparation" });
  assert.ok(calculer(m.r, m.slug, t).pourcentage < haut, "le calcul seul reculerait");
  assert.equal(avancementMontage(m.r, m.slug, t).pourcentage, haut);
  // Un nouveau tour repart de son propre début.
  assert.equal(avancementMontage(m.r, m.slug, { ...t, debut: min(30) }).pourcentage, 0);
});

test("attente d'une place, et montage parti d'un plan rangé dans b-roll/", () => {
  const m = media("attente");
  assert.deepEqual(calculer(m.r, m.slug, { debut: null, attente: "place" }),
    { etape: "attente", libelle: "J'attends qu'un autre montage se termine", detail: null, pourcentage: null });
  const d = path.join(m.r, m.slug, "b-roll", "plan-montage");
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "info.json"), "{}");
  fs.utimesSync(path.join(d, "info.json"), new Date(min(1)), new Date(min(1)));
  assert.equal(calculer(m.r, m.slug, tour()).etape, "transcription");
  assert.equal(calculer(m.r, m.slug, null), null);
});

test("fabrication : la vitesse réelle du rendu remplace les vitesses par défaut dès qu'elle est mesurée", () => {
  const m = media("vitesse");
  const t = 1_800_000_000; // secondes
  // Calques : 500 images sur 1000 en 100 s depuis le début de la phase (0,2 s par image, pas 0,52).
  avancementRendu(m, min(1), { phase: "calques", sons: 10, temps: { preparation: t - 4, calques: t - 100 }, calques: { nombre: 4, faits: 2, a_rendre: 1000, rendues: 500 }, detourage: { nombre: 0, faits: 0 } });
  const f = fabrication(m.d, t * 1000);
  // préparation réelle 4 s, calques 100 faites sur 200, puis son 5 + 2 x 10 sons, encodage 105, contrôle 10 par défaut.
  assert.ok(Math.abs(f.part - 104 / 344) < 0.01, `${f.part}`);
  // Encodage : les phases passées comptent pour leur durée réelle, l'encodage à sa vitesse mesurée.
  avancementRendu(m, min(5), { phase: "encodage", temps: { preparation: t - 300, calques: t - 296, detourage: t - 96, son: t - 96, encodage: t - 60 },
    calques: { nombre: 4, faits: 4, a_rendre: 1000, rendues: 1000 }, detourage: { nombre: 0, faits: 0 }, encodage: "rendu-cache/encodage.txt" });
  m.ecrire("rendu-cache/encodage.txt", min(5), "frame=500\nprogress=continue\n");
  const g = fabrication(m.d, t * 1000);
  // 4 + 200 + 0 + 36 faits, encodage 60 s pour la moitié : 120, contrôle 10.
  assert.ok(Math.abs(g.part - (4 + 200 + 0 + 36 + 60) / (4 + 200 + 0 + 36 + 120 + 10)) < 0.01, `${g.part}`);
});
