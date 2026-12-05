// Les plateformes « bientôt » (05/12/2026, demande de Romain) : LinkedIn montré grisé là où l'on choisit où part un
// contenu, jamais choisissable ni envoyé. Réglage `plateformes_bientot` du fichier du client : Romain et son studio d'essai
// ["linkedin"] ; Yoan et le témoin [] (rien ne change chez eux). Le serveur ne laisse passer que les plateformes qu'il
// connaît, une seule fois chacune, avec leur nom. Le clic dans un vrai Chrome : plateformes-bientot-clic.test.mjs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const { demarrer } = await import("../studio.mjs");
const { monde } = await import("./aide.mjs");
const { chargerClient } = await import("../client.mjs");
const { plateformesBientot } = await import("../poster.mjs");

const nettoyages = [];
after(async () => { for (const f of nettoyages.reverse()) await f(); });

function requete(port, cookie, chemin) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: chemin, method: "GET", agent: false, headers: { Host: `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}) } }, (res) => {
      const morceaux = [];
      res.on("data", (x) => morceaux.push(x));
      res.on("end", () => { const texte = Buffer.concat(morceaux).toString("utf8"); let json = null; try { json = JSON.parse(texte); } catch { /* pas du JSON */ } resolve({ statut: res.statusCode, json, entetes: res.headers }); });
    });
    req.on("error", reject);
    req.end();
  });
}

test("réglage par client : LinkedIn chez Romain et son studio d'essai ; rien chez Yoan ni chez le témoin", () => {
  for (const id of ["romain", "romain-test"]) assert.deepEqual(chargerClient({ id }).plateformes_bientot, ["linkedin"], id);
  for (const id of ["yoan", "temoin"]) assert.deepEqual(chargerClient({ id }).plateformes_bientot, [], id);
});

test("seules les plateformes connues passent, une fois chacune, avec leur nom", () => {
  assert.deepEqual(plateformesBientot({ client: { plateformes_bientot: ["linkedin"] } }), [{ id: "linkedin", nom: "LinkedIn" }]);
  assert.deepEqual(plateformesBientot({ client: { plateformes_bientot: ["linkedin", "inconnue", "linkedin", "instagram"] } }), [{ id: "linkedin", nom: "LinkedIn" }]);
  for (const v of [undefined, null, "linkedin", {}, []]) assert.deepEqual(plateformesBientot({ client: { plateformes_bientot: v } }), []);
  assert.deepEqual(plateformesBientot({}), []);
});

test("/api/etat : LinkedIn chez Romain, rien chez Yoan ni chez le témoin", async () => {
  for (const [client, attendu] of [["romain", [{ id: "linkedin", nom: "LinkedIn" }]], ["yoan", []], ["temoin", []]]) {
    const m = monde();
    nettoyages.push(() => m.nettoyer());
    const s = await demarrer({ env: { ...m.env, STUDIO_CLIENT: client }, silencieux: true });
    nettoyages.push(() => s.arreter("fin"));
    const r = await requete(s.config.port, null, `/?t=${s.jeton}`);
    const cookie = r.entetes["set-cookie"][0].split(";")[0];
    const e = (await requete(s.config.port, cookie, "/api/etat")).json;
    assert.deepEqual(e.config.plateformes_bientot, attendu, client);
  }
});
