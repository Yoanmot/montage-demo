// Zoom par slide (Romain, 28/12/2026 : « une photo où il y a pas mal d'espace, tu peux faire un zoom ») :
// node --test skills/carrousel/tests/zoom.test.mjs. Un vrai rendu (PowerShell, ffmpeg, Chrome) ; sauté s'il en manque un.
// Mire 400 x 500 (4:5, exactement la slide) : moitié gauche A, moitié droite B. Sans zoom, la slide montre les deux
// moitiés ; « zoom » resserre la photo autour du point de « cadrage », qui reste en place ; en dessous de 1, rien ne
// change (jamais de bords vides).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(ICI, "..", "scripts", "carrousel.ps1");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const EDGE = "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";
const existe = (cmd) => spawnSync("/bin/sh", ["-c", `command -v ${cmd}`]).status === 0;
const manque = !existe("pwsh") ? "pwsh absent" : !existe("ffmpeg") ? "ffmpeg absent"
  : !fs.existsSync(CHROME) && !fs.existsSync(EDGE) ? "navigateur absent" : false;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
function pixel(f, x, y) {
  const r = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", f, "-vf", `crop=1:1:${x}:${y}`, "-frames:v", "1",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  assert.equal(r.status, 0, String(r.stderr));
  return [...r.stdout.subarray(0, 3)];
}
const proche = (a, b) => a.every((v, k) => Math.abs(v - b[k]) <= 4);
const hex = (c) => "0x" + c.map((v) => v.toString(16).padStart(2, "0")).join("");

test("zoom par slide : la photo se resserre autour du cadrage, jamais en dessous de 1, aussi en photo du haut",
  { skip: manque, timeout: 240000 }, () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "carrousel-zoom-"));
    try {
      const A = [60, 160, 90], B = [200, 120, 60];
      const mire = path.join(d, "mire.png");
      run("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${hex(A)}:s=200x500`, "-f", "lavfi", "-i",
        `color=c=${hex(B)}:s=200x500`, "-filter_complex", "[0][1]hstack", "-frames:v", "1", "-pix_fmt", "rgb24", mire]);
      const c = path.join(d, "carrousel");
      fs.mkdirSync(c);
      const slide = (en_plus) => ({ photo: mire, titre: "Essai", position: "bas", ...en_plus });
      fs.writeFileSync(path.join(c, "carrousel.json"), JSON.stringify({ style: "etiquettes", format: "4:5", pied: false, slides: [
        slide({}),
        slide({ zoom: 2, cadrage: "0% 50%" }),
        slide({ zoom: 2, cadrage: "100% 50%" }),
        slide({ zoom: 0.5, cadrage: "0% 50%" }),
        slide({ zoom: "beaucoup" }),
        slide({ style: "affiche", fond: "photo-haut", zoom: 2, cadrage: "0% 50%" }),
      ] }));
      run("pwsh", ["-NoProfile", "-File", SCRIPT, "rendre", c], { env: { ...process.env, STUDIO_RACINE: d }, timeout: 200000 });
      const s = (n) => path.join(c, `slide-0${n}.png`);
      const voit = (n, x, y, e, quoi) => { const p = pixel(s(n), x, y); assert.ok(proche(p, e), `slide ${n}, ${quoi} : ${p} au lieu de ${e}`); };
      // Sans zoom : les deux moitiés.
      voit(1, 80, 200, A, "gauche sans zoom"); voit(1, 1000, 200, B, "droite sans zoom");
      // Zoom 2 sur le bord gauche : la moitié gauche remplit la slide.
      voit(2, 80, 200, A, "gauche, zoom à gauche"); voit(2, 1000, 200, A, "droite, zoom à gauche");
      // Zoom 2 sur le bord droit : la moitié droite remplit la slide.
      voit(3, 80, 200, B, "gauche, zoom à droite"); voit(3, 1000, 200, B, "droite, zoom à droite");
      // Zoom sous 1 ou illisible : la photo entière, comme sans zoom.
      for (const n of [4, 5]) { voit(n, 80, 200, A, "gauche, zoom ignoré"); voit(n, 1000, 200, B, "droite, zoom ignoré"); }
      // Photo du haut (bloc coupé en biais) : zoomée de même, le bas reste le fond noir.
      voit(6, 1000, 100, A, "photo du haut, zoom à gauche");
      assert.deepEqual(pixel(s(6), 5, 1340), [17, 17, 17]);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
