// Un bloc de slides avec de vrais retours à la ligne se lit (01/12/2026) ; illisible, il ne s'affiche jamais en code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { monde } from "./aide.mjs";
import { blocJson, briefDe } from "../lecture.mjs";

const bloc = (t) => "# Sujet\n\n```json\n" + t + "\n```\n\n## Légende (pour la publication)\n\nMa légende.\n";
test("slides : retours à la ligne bruts, guillemets échappés, et illisible", () => {
  const ok = '{\n "slides": [\n {"titre": "Dire \\"non\\"", "texte": "un\n\ndeux\ttrois"}\n ]\n}';
  assert.deepEqual(blocJson(bloc(ok)), { slides: [{ titre: 'Dire "non"', texte: "un\n\ndeux\ttrois" }] });
  const m = monde();
  m.contenu("c-a", { titre: "C", format: "carrousel" });
  m.ecrire("depot/contenus/c-a/carrousel.md", bloc(ok));
  const b = briefDe(m.config, "c-a", "carrousel");
  assert.deepEqual([b.modifiable, b.slides.length, b.illisible], [true, 1, false]);
  m.ecrire("depot/contenus/c-a/carrousel.md", bloc('{"slides": [{"titre" "x"}]}'));
  const k = briefDe(m.config, "c-a", "carrousel");
  assert.deepEqual([k.modifiable, k.illisible], [false, true]);
  assert.doesNotMatch(k.brut, /json|\{/);
  m.nettoyer();
});
