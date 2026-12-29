// Tests du skill carrousel-yoan : node --test skills/carrousel-yoan/tests/*.test.mjs
// La conversion du texte (format du head of content) et la coupe des titres ; un rendu réel si Chrome est là.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { versSpec, meilleureCoupe, mots } from "../scripts/carrousel.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));

test("versSpec : chaque gabarit du head of content devient la slide du moteur, sans changer un mot", () => {
  const { spec, ignores } = versSpec({ slides: [
    { gabarit: "hook", titre: "Un titre", texte: "La sous-ligne." },
    { gabarit: "corps", titre: "Corps", texte: "Le **lead**.\n\nUn support.", punch: "Court." },
    { gabarit: "steps", titre: "Étapes", texte: "", etapes: [{ texte: "Une", icone: "loupe" }, { texte: "Deux" }], closer: "Fin." },
    { gabarit: "cta", titre: "Appel", texte: "Une ligne.", action: "Enregistre ce post." },
  ] }, "/tmp/x", { slides: { 1: { titre: "UN\nTITRE" }, 2: { titre: "Autre titre" }, 3: { icones: ["loupe"] } } });
  assert.deepEqual(spec.slides[0], { k: 1, type: "hook", titre: "UN\nTITRE", sous: "La sous-ligne." });
  assert.deepEqual(spec.slides[1], { k: 2, type: "corps", titre: "Corps", corps: ["Le **lead**.", "Un support.", "!!Court."] });
  assert.deepEqual(spec.slides[2].etapes, [{ txt: "Une", icon: "loupe" }, "Deux"]);
  assert.deepEqual(spec.slides[2].apres, ["Fin."]);
  assert.deepEqual(spec.slides[3], { k: 4, type: "cta", titre: "Appel", sous: "Une ligne.", apres: ["!!Enregistre ce post."] });
  assert.match(ignores[0], /IGNORE mise-en-page slide 2/);
});

test("coupe des titres : moins de lignes possible, équilibrées, jamais un petit mot en fin de ligne", () => {
  const m = mots("Tu crées tes **meilleures idées** de contenu");
  assert.deepEqual(m, ["Tu", "crées", "tes", "**meilleures idées**", "de", "contenu"]);
  // Tout tient sur une ligne : une seule ligne.
  assert.deepEqual(meilleureCoupe([100, 100, 100], 10, ["a", "b", "c"], 500, 3), []);
  // Deux lignes équilibrées, sans finir sur « de ».
  const ms = ["Le", "contenu", "de", "ton", "coaching", "vaut", "de", "l'or"];
  const c = meilleureCoupe([80, 200, 80, 90, 260, 120, 80, 100], 20, ms, 800, 3);
  assert.equal(c.length, 1);
  assert.ok(!["de", "ton"].includes(ms[c[0] - 1]), `coupe après « ${ms[c[0] - 1]} »`);
});

const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
  .find((p) => fs.existsSync(p));

test("essai : une slide 1080 × 1350 rendue dans la DA", { skip: !CHROME && "pas de navigateur" }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "carrousel-yoan-test-"));
  try {
    const r = spawnSync(process.execPath, [path.join(ICI, "../scripts/carrousel.mjs"), "essai", d],
      { encoding: "utf8", env: { ...process.env, STUDIO_RACINE: d } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /SLIDE 1 OK/);
    const png = fs.readFileSync(path.join(d, "slide-01.png"));
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1350);
    assert.ok(fs.existsSync(path.join(d, "planche.jpg")));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

import { STYLES, aDesStyles, morceaux, pageStyle } from "../scripts/styles.mjs";
const DA = path.join(ICI, "../da");
const TEXTE = { slides: [
  { gabarit: "hook", titre: "Un **titre** ?", texte: "Une ligne." },
  { gabarit: "steps", titre: "Compte.", texte: "", etapes: [{ texte: "0 ou 1 : rien" }, "2 ou 3 : un peu"], closer: "Et __fin__." },
  { gabarit: "cta", titre: "Appel", texte: "Deux.\n\nTrois.", action: "Commente." },
] };

test("styles : choisis en tête ou par slide ; sans style ou en charte, l'ancien rendu", () => {
  assert.ok(!aDesStyles(TEXTE));
  assert.ok(!aDesStyles({ ...TEXTE, style: "charte" }));
  assert.ok(aDesStyles({ ...TEXTE, style: "notes" }));
  assert.ok(aDesStyles({ slides: [{ titre: "x", style: "tweet" }] }));
});

test("styles : le texte exact, rien d'ajouté, aucun signe visible, aucun chiffre devant une étape qui en a déjà un", () => {
  for (const style of STYLES) {
    TEXTE.slides.forEach((s, i) => {
      const h = pageStyle({ ...TEXTE, style }, i, { da: DA, src: os.tmpdir(), hauteur: 1350 });
      const vu = h.split("<div class=z>")[1].split("<script>")[0].replace(/<[^>]*>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, "");
      const m = morceaux(s);
      const attendu = [m.titre, ...m.avant, ...m.etapes, ...m.apres].join("").replace(/\*\*|__/g, "").replace(/\s+/g, "");
      assert.equal(vu.replace(/^Yoan@ia\.yoan/, ""), attendu, `${style} slide ${i + 1}`);
    });
  }
});

test("styles : rendu réel des quatre, mélange, trop long refusé, style inconnu refusé", { skip: !CHROME && "pas de navigateur" }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "carrousel-yoan-styles-test-"));
  const rendre = (c) => { fs.writeFileSync(path.join(d, "carrousel.json"), JSON.stringify(c));
    return spawnSync(process.execPath, [path.join(ICI, "../scripts/carrousel.mjs"), "rendre", d], { encoding: "utf8" }); };
  try {
    const r = rendre({ format: "3:4", slides: STYLES.map((style) => ({ style, titre: "Titre", texte: "Texte." })) });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (let k = 1; k <= 4; k++) assert.equal(fs.readFileSync(path.join(d, `slide-0${k}.png`)).readUInt32BE(20), 1440);
    const long = rendre({ style: "tweet", slides: [{ titre: "Titre", texte: "mot ".repeat(900) }] });
    assert.equal(long.status, 3);
    assert.match(long.stdout, /DEBORDE slide 1/);
    assert.ok(!fs.existsSync(path.join(d, "slide-01.png")));
    assert.equal(rendre({ style: "affiche", slides: [{ titre: "x" }] }).status, 2);
    assert.match(rendre({ style: "photo", slides: [{ titre: "x", photo: "/nulle/part.jpg" }] }).stdout, /PHOTO_ILLISIBLE/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// Zoom par slide en style photo (29/12/2026, même réglage que le carrousel de Romain) : sans « zoom », la page est
// exactement celle d'avant ; avec, la photo se resserre autour du point de cadrage.
test("style photo : zoom autour du cadrage, rien de changé sans zoom", async () => {
  const { pageStyle } = await import("../scripts/styles.mjs");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "carrousel-yoan-zoom-unit-"));
  try {
    const img = path.join(d, "p.png");
    fs.writeFileSync(img, "");
    const page = (en_plus) => pageStyle({ style: "photo", slides: [{ titre: "Titre", photo: img, cadrage: "20% 30%", ...en_plus }] }, 0,
      { da: path.join(ICI, "../da"), src: d, hauteur: 1350 });
    assert.ok(!/transform/.test(page({})), "sans zoom, aucune transformation");
    assert.equal(page({}), page({ zoom: 1 }));
    assert.equal(page({}), page({ zoom: 0.5 }));
    assert.equal(page({}), page({ zoom: "beaucoup" }));
    assert.match(page({ zoom: 1.3 }), /body::before\{[^}]*transform:scale\(1\.3\);transform-origin:20% 30%\}/);
    assert.match(page({ zoom: 9 }), /transform:scale\(3\)/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("style photo : rendu réel du zoom", { skip: !CHROME && "pas de navigateur" }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "carrousel-yoan-zoom-test-"));
  try {
    // Mire 4:5 : moitié gauche rouge, moitié droite bleue.
    const mire = path.join(d, "mire.png");
    const r0 = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0xd02020:s=200x500", "-f", "lavfi", "-i",
      "color=c=0x2040d0:s=200x500", "-filter_complex", "[0][1]hstack", "-frames:v", "1", mire], { encoding: "utf8" });
    assert.equal(r0.status, 0, r0.stderr);
    fs.writeFileSync(path.join(d, "carrousel.json"), JSON.stringify({ style: "photo", slides: [
      { titre: "Titre", photo: mire, position: "bas", voile: 0 },
      { titre: "Titre", photo: mire, position: "bas", voile: 0, cadrage: "0% 50%", zoom: 2 }] }));
    const r = spawnSync(process.execPath, [path.join(ICI, "../scripts/carrousel.mjs"), "rendre", d], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const px = (n, x, y) => [...spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", path.join(d, `slide-0${n}.png`), "-vf", `crop=1:1:${x}:${y}`,
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout.subarray(0, 3)];
    const rouge = (p) => p[0] > p[2] + 60, bleu = (p) => p[2] > p[0] + 60;
    assert.ok(rouge(px(1, 80, 200)) && bleu(px(1, 1000, 200)), `sans zoom : ${px(1, 80, 200)} / ${px(1, 1000, 200)}`);
    assert.ok(rouge(px(2, 80, 200)) && rouge(px(2, 1000, 200)), `zoom à gauche : ${px(2, 80, 200)} / ${px(2, 1000, 200)}`);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
