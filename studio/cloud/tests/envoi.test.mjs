import { test } from "node:test";
import assert from "node:assert/strict";
import { presigner } from "../sigv4.mjs";
import worker, {
  lireTaille, extensionDe, nouvelId, heureZurich, nomNettoye, MESSAGES, TAILLE_MAX, PLAFOND_JOUR, _remettreLimite,
} from "../envoi/worker.mjs";

// Fausse liaison R2 (API des Workers : get, head, put avec onlyIf.etagMatches, list, delete), en mémoire.
function fausseGalerie() {
  const objets = new Map();
  let n = 0;
  const meta = (cle, o) => ({ key: cle, size: o.corps.length, etag: o.etag, uploaded: o.le });
  return {
    objets,
    async get(cle) {
      const o = objets.get(cle);
      if (!o) return null;
      return { ...meta(cle, o), text: async () => new TextDecoder().decode(o.corps) };
    },
    async head(cle) {
      const o = objets.get(cle);
      return o ? meta(cle, o) : null;
    },
    async put(cle, valeur, opts = {}) {
      const avant = objets.get(cle);
      if (opts.onlyIf?.etagMatches !== undefined && (!avant || avant.etag !== opts.onlyIf.etagMatches)) return null;
      const corps = typeof valeur === "string" ? new TextEncoder().encode(valeur) : new Uint8Array(valeur);
      const o = { corps, etag: `e${++n}`, le: new Date() };
      objets.set(cle, o);
      return meta(cle, o);
    },
    async list({ prefix = "", limit = 1000 } = {}) {
      const cles = [...objets.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit);
      return { objects: cles.map((k) => meta(k, objets.get(k))), truncated: false };
    },
    async delete(cle) {
      objets.delete(cle);
    },
    lire(cle) {
      const o = objets.get(cle);
      return o ? JSON.parse(new TextDecoder().decode(o.corps)) : null;
    },
  };
}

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

test("id : format de la Galerie, heure de Zurich (hiver et été, passage de minuit)", () => {
  assert.match(nouvelId(new Date("2026-12-19T08:05:03Z")), /^20261219-090503-[a-z0-9]{4}$/);
  assert.match(nouvelId(new Date("2026-07-01T22:30:00Z")), /^20260702-003000-[a-z0-9]{4}$/);
  assert.deepEqual(heureZurich(new Date("2026-12-31T23:00:00Z")), { jour: "20270101", heure: "000000" });
  const ids = new Set(Array.from({ length: 200 }, () => nouvelId()));
  assert.ok(ids.size > 190);
});

test("nom : sans chemin, caractères sûrs, extension gardée", () => {
  assert.equal(nomNettoye("IMG_7878.MOV", "mov"), "IMG_7878.MOV");
  assert.equal(nomNettoye("../../originaux/x.mp4", "mp4"), "x.mp4");
  assert.equal(nomNettoye("..\\..\\a.mov", "mov"), "a.mov");
  assert.equal(nomNettoye("..", "mov"), "fichier.mov");
  assert.equal(nomNettoye("/etc/passwd", "mov"), "passwd.mov");
  assert.equal(nomNettoye("Été à la plage (2).heic", "heic"), "Ete_a_la_plage_2.heic");
  assert.equal(nomNettoye("a..b...mov", "mov"), "a_b.mov");
  assert.equal(nomNettoye("sans-extension", "mov"), "sans-extension.mov");
  assert.equal(nomNettoye("x".repeat(300) + ".mov", "mov"), "x".repeat(80) + ".mov");
  for (const n of ["../a.mov", "a/../../b.mov", "%2e%2e/c.mov", "\u0000.mov", "  .mov"]) {
    assert.match(nomNettoye(n, "mov"), /^[A-Za-z0-9][A-Za-z0-9_-]*\.mov$/, n);
  }
});

const BASE_ENV = {
  ENVOI_CODE: "code-de-test-0123456789",
  R2_ACCESS_KEY_ID: "idtest",
  R2_SECRET_ACCESS_KEY: "secrettest",
  R2_COMPTE: "comptetest",
  R2_BUCKET: "bucket-test",
};
let ENV = { ...BASE_ENV, GALERIE: fausseGalerie() };
const neuf = (ajout = {}) => (ENV = { ...BASE_ENV, GALERIE: fausseGalerie(), ...ajout });

function demande(corps, { code = ENV.ENVOI_CODE, methode = "POST", chemin = "/envoi", ip = "1.2.3.4" } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": ip };
  if (code !== null) h.authorization = `Bearer ${code}`;
  return new Request(`https://envoi.test${chemin}`, {
    method: methode,
    headers: h,
    body: methode === "POST" ? (typeof corps === "string" ? corps : JSON.stringify(corps)) : undefined,
  });
}

async function appel(corps, opts, env) {
  const r = await worker.fetch(demande(corps, opts), env || ENV);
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

test("worker : bon code, id de la Galerie, billet en_cours, URL PUT présignée 1 h vers originaux/<id>/", async () => {
  _remettreLimite();
  neuf();
  const r = await appel({ nom: "../../originaux/IMG_1.MOV", taille: "1 100 000 000" });
  assert.equal(r.statut, 200);
  assert.equal(r.corps.ok, true);
  assert.equal(r.corps.methode, "PUT");
  assert.equal(r.corps.type, "video/quicktime");
  assert.equal(r.corps.expire_dans, 3600);
  assert.match(r.corps.id, /^\d{8}-\d{6}-[a-z0-9]{4}$/);
  assert.equal(r.corps.cle, `originaux/${r.corps.id}/IMG_1.MOV`);
  const billet = ENV.GALERIE.lire(`arrivees/${r.corps.id}.json`);
  assert.deepEqual(Object.keys(billet).sort(), ["cle", "cree_le", "etat", "id", "nom", "taille", "type", "version"]);
  assert.equal(billet.version, 1);
  assert.equal(billet.etat, "en_cours");
  assert.equal(billet.cle, r.corps.cle);
  assert.equal(billet.nom, "IMG_1.MOV");
  assert.equal(billet.taille, 1_100_000_000);
  assert.equal(billet.type, "video/quicktime");
  assert.ok(!Number.isNaN(Date.parse(billet.cree_le)));
  const u = new URL(r.corps.url);
  assert.equal(u.host, "comptetest.r2.cloudflarestorage.com");
  assert.equal(u.pathname, `/bucket-test/${r.corps.cle}`);
  assert.equal(u.searchParams.get("X-Amz-Expires"), "3600");
  assert.equal(u.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.ok(!r.corps.url.includes("secrettest"));
  assert.ok(!r.corps.url.includes(ENV.ENVOI_CODE));
});

test("worker : nom piégé, la clé reste sous originaux/<id>/ en un seul segment", async () => {
  _remettreLimite();
  neuf();
  for (const nom of ["../../../arrivees/x.mov", "..\\..\\corbeille\\y.mov", "/originaux/autre/z.mov", "a/b/../../c.mp4", "..mov"]) {
    const r = await appel({ nom, taille: 10 });
    assert.equal(r.statut, 200, nom);
    const reste = r.corps.cle.slice(`originaux/${r.corps.id}/`.length);
    assert.ok(r.corps.cle.startsWith(`originaux/${r.corps.id}/`), nom);
    assert.match(reste, /^[A-Za-z0-9][A-Za-z0-9_-]*\.[A-Za-z0-9]{1,5}$/, nom);
    assert.ok(!reste.includes("..") && !reste.includes("/"), nom);
    const u = new URL(r.corps.url);
    assert.equal(u.pathname, `/bucket-test/${r.corps.cle}`);
  }
  // Rien d'écrit hors d'arrivees/ et du compteur.
  for (const k of ENV.GALERIE.objets.keys()) assert.match(k, /^(arrivees\/\d{8}-\d{6}-[a-z0-9]{4}\.json|compteurs\/envois-\d{8}\.json)$/);
});

test("worker : /fini avant l'objet (404 propre), après l'objet (billet recu, taille)", async () => {
  _remettreLimite();
  neuf();
  const r = await appel({ nom: "IMG_2.MOV", taille: 1234 });
  const id = r.corps.id;
  const avant = await appel({ id }, { chemin: "/fini" });
  assert.equal(avant.statut, 404);
  assert.equal(avant.corps.erreur, MESSAGES.absent);
  assert.equal(ENV.GALERIE.lire(`arrivees/${id}.json`).etat, "en_cours");
  // L'iPhone envoie l'objet par l'URL présignée (ici : posé directement dans la fausse liaison).
  await ENV.GALERIE.put(r.corps.cle, new Uint8Array(1500));
  const apres = await appel({ id }, { chemin: "/fini" });
  assert.equal(apres.statut, 200);
  assert.deepEqual(apres.corps, { ok: true, taille: 1500 });
  const billet = ENV.GALERIE.lire(`arrivees/${id}.json`);
  assert.equal(billet.etat, "recu");
  assert.equal(billet.taille, 1500);
  assert.ok(!Number.isNaN(Date.parse(billet.recu_le)));
  // Billet déjà lu et effacé par le Mac : l'objet se retrouve sous originaux/<id>/.
  await ENV.GALERIE.delete(`arrivees/${id}.json`);
  assert.deepEqual((await appel({ id }, { chemin: "/fini" })).corps, { ok: true, taille: 1500 });
  assert.equal(ENV.GALERIE.lire(`arrivees/${id}.json`), null);
});

test("worker : /fini sans code 401, id mal formé 400, inconnu 404", async () => {
  _remettreLimite();
  neuf();
  assert.equal((await appel({ id: "20261219-090503-abcd" }, { chemin: "/fini", code: null })).statut, 401);
  assert.equal((await appel({ id: "20261219-090503-abcd" }, { chemin: "/fini", code: "faux" })).statut, 401);
  for (const id of ["../x", "20261219-090503-ABCD", "", 12, "20261219-090503-abcd/../../y"]) {
    assert.equal((await appel({ id }, { chemin: "/fini" })).statut, 400, String(id));
  }
  assert.equal((await appel({ id: "20261219-090503-abcd" }, { chemin: "/fini" })).statut, 404);
  const r = await worker.fetch(demande(null, { methode: "GET", chemin: "/fini" }), ENV);
  assert.equal(r.status, 405);
});

test("worker : plafond de 200 envois par jour (heure de Zurich), message clair", async () => {
  _remettreLimite();
  neuf();
  const ip = (i) => `10.0.${Math.floor(i / 50)}.${i % 50}`; // sous la limite par minute
  for (let i = 0; i < PLAFOND_JOUR; i++) {
    const r = await appel({ nom: "a.mov", taille: 10 }, { ip: ip(i) });
    assert.equal(r.statut, 200, `envoi ${i + 1}`);
  }
  const trop = await appel({ nom: "a.mov", taille: 10 }, { ip: "10.9.9.9" });
  assert.equal(trop.statut, 429);
  assert.equal(trop.corps.erreur, MESSAGES.plafond);
  assert.equal(trop.corps.url, undefined);
  const { jour } = heureZurich();
  assert.deepEqual(ENV.GALERIE.lire(`compteurs/envois-${jour}.json`), { n: PLAFOND_JOUR });
  assert.equal([...ENV.GALERIE.objets.keys()].filter((k) => k.startsWith("arrivees/")).length, PLAFOND_JOUR);
  // Plafond réglable par variable du Worker ; refusé sans code avant même de compter.
  _remettreLimite();
  neuf({ PLAFOND_JOUR: "2" });
  assert.equal((await appel({ nom: "a.mov", taille: 10 }, { code: null })).statut, 401);
  assert.equal((await appel({ nom: "a.mov", taille: 10 })).statut, 200);
  assert.equal((await appel({ nom: "a.mov", taille: 10 })).statut, 200);
  assert.equal((await appel({ nom: "a.mov", taille: 10 })).statut, 429);
});

test("worker : deux envois simultanés comptent pour deux (écriture sous condition)", async () => {
  _remettreLimite();
  neuf({ PLAFOND_JOUR: "50" });
  await appel({ nom: "a.mov", taille: 10 });
  const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => appel({ nom: "a.mov", taille: 10 }, { ip: `7.7.7.${i}` })));
  const ok = rs.filter((r) => r.statut === 200).length;
  const { jour } = heureZurich();
  assert.equal(ENV.GALERIE.lire(`compteurs/envois-${jour}.json`).n, 1 + ok);
});

test("worker : refusé (401, 413, 415, 400), aucun billet écrit", async () => {
  _remettreLimite();
  neuf();
  await appel({ nom: "a.mov", taille: 10 }, { code: null });
  await appel({ nom: "a.mov", taille: TAILLE_MAX + 1 });
  await appel({ nom: "a.zip", taille: 10 });
  await appel({ taille: 10 });
  assert.equal([...ENV.GALERIE.objets.keys()].filter((k) => k.startsWith("arrivees/")).length, 0);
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
  // Taille absente ou illisible : l'envoi part quand même, la vraie taille est lue à /fini (30/12/2026).
  const sans = await appel({ nom: "a.mov" });
  assert.equal(sans.statut, 200);
  const bizarre = await appel({ nom: "b.mov", taille: "environ 2 Go" });
  assert.equal(bizarre.statut, 200);
  const billet = ENV.GALERIE.lire(`arrivees/${bizarre.corps.id}.json`);
  assert.equal(billet.taille, null);
  assert.equal(billet.taille_annoncee, "environ 2 Go");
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
  const sansLiaison = await appel({ nom: "a.mov", taille: 10 }, {}, { ...ENV, GALERIE: undefined });
  assert.equal(sansLiaison.statut, 503);
});

test("worker : /sante", async () => {
  const r = await worker.fetch(new Request("https://envoi.test/sante"), ENV);
  assert.equal(r.status, 200);
});
