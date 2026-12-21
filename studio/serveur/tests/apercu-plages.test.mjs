// Les plages d'un aperçu à versions (test d'accroches) : position dans la version jouée <-> image du maître, quand les
// plages ne sont pas rangées dans l'ordre du maître (accroche 2 après le corps dans le maître, avant lui dans la version).
// 21/12/2026 : pendant tout le corps de l'accroche 2, la barre restait à 0 et le temps à 0:00.00.
import { test } from "node:test";
import assert from "node:assert/strict";
import { indexPlage, dansLesPlages, versVirtuel, versMaitre } from "../../interface/app/apercu-calcul.js";

// Le vrai maître du 21/12 (pov-tu-voulais-juste-tester-un-petit) : a1 0-322, corps 322-433, a2 433-755, a3 755-1077,
// fin essai 1077-1107, fin normale 1107-1137.
const V1 = [{ partie: "a1", debut: 0, fin: 322 }, { partie: "corps", debut: 322, fin: 433 }, { partie: "fin-essai", debut: 1077, fin: 1107 }];
const V2 = [{ partie: "a2", debut: 433, fin: 755 }, { partie: "corps", debut: 322, fin: 433 }, { partie: "fin-essai", debut: 1077, fin: 1107 }];

test("plages rangées (accroche 1) : rien ne change", () => {
  assert.equal(versVirtuel(V1, 0), 0);
  assert.equal(versVirtuel(V1, 400), 400);
  assert.equal(versVirtuel(V1, 1080), 436);
  assert.equal(versMaitre(V1, 436), 1080);
});

test("plages pas rangées (accroche 2) : le corps compte après l'accroche", () => {
  assert.equal(versVirtuel(V2, 433), 0);
  assert.equal(versVirtuel(V2, 754), 321);
  assert.equal(versVirtuel(V2, 322), 322, "premier image du corps");
  assert.equal(versVirtuel(V2, 400), 400);
  assert.equal(versVirtuel(V2, 1077), 433);
  assert.equal(versVirtuel(V2, 1106), 462);
  for (let v = 0; v <= 462; v++) assert.equal(versVirtuel(V2, versMaitre(V2, v)), v, `aller-retour ${v}`);
});

test("une image hors de la version jouée tombe au début de la première plage qui la suit dans le maître", () => {
  assert.equal(indexPlage(V2, 200), -1);
  assert.equal(dansLesPlages(V2, 200), 433);
  assert.equal(versVirtuel(V2, 200), 0);
  assert.equal(dansLesPlages(V2, 800), 1077);
  assert.equal(versVirtuel(V2, 1120), 462);
});
