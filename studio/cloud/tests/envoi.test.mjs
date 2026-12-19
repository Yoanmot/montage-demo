import { test } from "node:test";
import assert from "node:assert/strict";
import { presigner } from "../sigv4.mjs";
import worker, { lireTaille, extensionDe, cleObjet, MESSAGES, TAILLE_MAX, _remettreLimite } from "../envoi/worker.mjs";

// Vecteur officiel AWS (« Authenticating Requests: Using Query Parameters », exemple GET).
test("signature : vecteur officiel AWS", async () => {
  const url = await presigner({
    methode: "GET",
    hote: "examplebucket.s3.amazonaws.com",
    chemin: "/test.txt",
    cleId: "AKIAIOSFODNN7EXAMPLE",
    secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    region: "us-east-1",
    expire: 86400,
    date: new Date("2013-05-24T00:00:00Z"),
  });
  assert.equal(
    new URL(url).searchParams.get("X-Amz-Signature"),
    "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
  );
  assert.match(url, /X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request/);
});

test("signature : bornes d'expiration", async () => {
  const base = { methode: "PUT", hote: "h", chemin: "/b/k", cleId: "a", secret: "s" };
  await assert.rejects(presigner({ ...base, expire: 0 }));
  await assert.rejects(presigner({ ...base, expire: 604801 }));
});

test("taille : formats acceptés", () => {
  assert.equal(lireTaille(123), 123);
  assert.equal(lireTaille("1234567"), 1234567);
  assert.equal(lireTaille("1 234 567"), 1234567);
  assert.equal(lireTaille("1 234 567"), 1234567);
  assert.equal(lireTaille("1,234,567"), 1234567);
  assert.equal(lireTaille("1,2 Go"), 1_200_000_000);
  assert.equal(lireTaille("345 MB"), 345_000_000);
  assert.equal(lireTaille("5 Go"), 5_000_000_000);
  assert.equal(lireTaille("12,5"), null);
  assert.equal(lireTaille("beaucoup"), null);
  assert.equal(lireTaille(-1), null);
  assert.equal(lireTaille(undefined), null);
});

test("extension : déduite du nom, jamais d'un chemin", () => {
  assert.equal(extensionDe("IMG_7878.MOV"), "mov");
  assert.equal(extensionDe("../../originaux/x.mp4"), "mp4");
  assert.equal(extensionDe("photo.HEIC"), "heic");
  assert.equal(extensionDe("sans-extension", "video/quicktime"), "mov");
  assert.equal(extensionDe("script.sh"), null);
  assert.equal(extensionDe("x.exe", "application/octet-stream"), null);
});

test("clé : préfixe arrivees/AAAA/MM/, horodatée, sans rien du client", () => {
  const k = cleObjet("mov", new Date("2026-12-19T08:05:03Z"));
  assert.match(k, /^arrivees\/2026\/12\/20261219-080503-[0-9a-f]{8}\.mov$/);
  assert.notEqual(cleObjet("mov"), cleObjet("mov"));
});

const ENV = {
  ENVOI_CODE: "code-de-test-0123456789",
  R2_ACCESS_KEY_ID: "idtest",
  R2_SECRET_ACCESS_KEY: "secrettest",
  R2_COMPTE: "comptetest",
  R2_BUCKET: "bucket-test",
};

function demande(corps, { code = ENV.ENVOI_CODE, methode = "POST", chemin = "/envoi", ip = "1.2.3.4" } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": ip };
  if (code !== null) h.authorization = `Bearer ${code}`;
  return new Request(`https://envoi.test${chemin}`, {
    method: methode,
    headers: h,
    body: methode === "POST" ? (typeof corps === "string" ? corps : JSON.stringify(corps)) : undefined,
  });
}

async function appel(corps, opts, env = ENV) {
  const r = await worker.fetch(demande(corps, opts), env);
  return { statut: r.status, corps: await r.json() };
}

test("worker : sans code, 401 et message clair", async () => {
  _remettreLimite();
  const r = await appel({ nom: "a.mov", taille: 10 }, { code: null });
  assert.equal(r.statut, 401);
  assert.equal(r.corps.erreur, MESSAGES.code);
  assert.equal(r.corps.url, undefined);
});

test("worker : mauvais code, 401", async () => {
  _remettreLimite();
  const r = await appel({ nom: "a.mov", taille: 10 }, { code: "faux" });
  assert.equal(r.statut, 401);
});

test("worker : bon code, URL PUT présignée 1 h vers arrivees/", async () => {
  _remettreLimite();
  const r = await appel({ nom: "../../originaux/IMG_1.MOV", taille: "1 100 000 000" });
  assert.equal(r.statut, 200);
  assert.equal(r.corps.methode, "PUT");
  assert.match(r.corps.cle, /^arrivees\/\d{4}\/\d{2}\/\d{8}-\d{6}-[0-9a-f]{8}\.mov$/);
  const u = new URL(r.corps.url);
  assert.equal(u.host, "comptetest.r2.cloudflarestorage.com");
  assert.equal(u.pathname, `/bucket-test/${r.corps.cle}`);
  assert.equal(u.searchParams.get("X-Amz-Expires"), "3600");
  assert.equal(u.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.ok(!r.corps.url.includes("secrettest"));
  assert.ok(!r.corps.url.includes(ENV.ENVOI_CODE));
});

test("worker : au-delà de 4,9 Go, 413 et message clair", async () => {
  _remettreLimite();
  const r = await appel({ nom: "long.mov", taille: TAILLE_MAX + 1 });
  assert.equal(r.statut, 413);
  assert.equal(r.corps.erreur, "Trop lourde pour l'envoi direct : passe-la par ton Mac.");
  const ok = await appel({ nom: "juste.mov", taille: TAILLE_MAX });
  assert.equal(ok.statut, 200);
});

test("worker : type refusé, 415", async () => {
  _remettreLimite();
  assert.equal((await appel({ nom: "a.zip", taille: 10 })).statut, 415);
  assert.equal((await appel({ nom: "a.mov", taille: 10, type: "application/zip" })).statut, 415);
  assert.equal((await appel({ nom: "a.jpg", taille: 10, type: "image/jpeg" })).statut, 200);
});

test("worker : demande incomplète ou vide, 400", async () => {
  _remettreLimite();
  assert.equal((await appel({ nom: "a.mov" })).statut, 400);
  assert.equal((await appel({ taille: 10 })).statut, 400);
  assert.equal((await appel("pas du json")).statut, 400);
  assert.equal((await appel({ nom: "a.mov", taille: 0 })).corps.erreur, MESSAGES.vide);
  assert.equal((await appel({ nom: "a.mov", taille: 10, x: "y".repeat(5000) })).statut, 400);
});

test("worker : ni lecture, ni liste, ni effacement", async () => {
  _remettreLimite();
  for (const m of ["GET", "DELETE", "PUT"]) {
    const r = await worker.fetch(demande(null, { methode: m }), ENV);
    assert.equal(r.status, 405, m);
  }
  const r = await worker.fetch(demande(null, { methode: "GET", chemin: "/arrivees/" }), ENV);
  assert.equal(r.status, 404);
});

test("worker : limite de débit par adresse", async () => {
  _remettreLimite();
  let dernier;
  for (let i = 0; i < 61; i++) dernier = await appel({ nom: "a.mov", taille: 10 }, { ip: "9.9.9.9" });
  assert.equal(dernier.statut, 429);
  assert.equal(dernier.corps.erreur, MESSAGES.debit);
  assert.equal((await appel({ nom: "a.mov", taille: 10 }, { ip: "8.8.8.8" })).statut, 200);
});

test("worker : liaison de limite Cloudflare utilisée si présente", async () => {
  const env = { ...ENV, LIMITE: { limit: async () => ({ success: false }) } };
  assert.equal((await appel({ nom: "a.mov", taille: 10 }, {}, env)).statut, 429);
});

test("worker : secrets absents, 503 sans rien signer", async () => {
  _remettreLimite();
  const r = await appel({ nom: "a.mov", taille: 10 }, {}, { ...ENV, R2_SECRET_ACCESS_KEY: undefined });
  assert.equal(r.statut, 503);
});

test("worker : /sante", async () => {
  const r = await worker.fetch(new Request("https://envoi.test/sante"), ENV);
  assert.equal(r.status, 200);
});
