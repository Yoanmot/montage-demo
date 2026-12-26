import { test, after } from "node:test";
import assert from "node:assert/strict";
import { Pont, PHRASE_FOND_COUPE, PHRASE_SANS_FIN } from "../pont.mjs";
import { Normaliseur } from "../normalisation.mjs";
import { superposition } from "../stades.mjs";
import { monde, attendreQue } from "./aide.mjs";

const mondes = [];
after(() => mondes.forEach((m) => m.nettoyer()));

// Bug du 06/12/2026 (« tu-as-ecrit-commente-guide-maintenant ») : le rendu final passe en arrière-plan, le monteur
// finit son tour (« je la vérifie dès qu'elle est finie »). Le chat disait « À toi de répondre », la carte restait
// sans « en cours », mais « Fabrique la vidéo » répondait « Ton monteur travaille encore ».

function preparer(slug, fond) {
  const m = monde();
  mondes.push(m);
  m.contenu(slug);
  m.ecrire(`Contenu/${slug}/face/.garde`, "");
  const journal = [];
  const env = { ...m.env, FAUX_CLAUDE_SCENARIO: "fond", FAUX_CLAUDE_ATTENTE: "1500", ...(fond ? { FAUX_CLAUDE_FOND: fond } : {}) };
  const pont = new Pont({ config: m.config, envBase: env, journal: (evenement, d) => journal.push({ evenement, ...d }) });
  return { m, pont, journal, chat: `${slug}:monteur` };
}

const etats = (pont, chat) => pont.historique(chat).filter((x) => x.type === "etat").map((x) => x.etat);
const textes = (pont, chat) => pont.historique(chat).filter((x) => x.type === "texte" && x.role === "studio").map((x) => x.texte);

test("travail en arrière-plan après la fin du tour : chat, carte et action restent en cours, puis la vraie fin", async () => {
  const slug = "rendu-en-fond";
  const { m, pont, journal, chat } = preparer(slug);
  const fins = [];
  pont.on("fin", (e) => fins.push(e));
  pont.envoyer(chat, { texte: "fabrique la vidéo", parFile: true });
  await attendreQue(() => textes(pont, chat).some((t) => /en cours de fabrication/.test(t)));
  // Pendant le rendu : rien ne dit « à toi ».
  assert.equal(pont.etat(chat), "en_cours");
  assert.ok(pont.actives().includes(chat));
  assert.deepEqual(superposition(slug, { actives: pont.actives(), actions: [] }), { activite: "en_cours", a_toi: false });
  assert.deepEqual(etats(pont, chat), ["en_cours"]);
  assert.equal(fins.length, 0, "l'action de la file n'est pas close pendant le rendu");
  assert.ok(pont.historique(chat).some((x) => x.type === "activite" && /je reviens dès que c'est fini/.test(x.texte)));
  assert.ok(journal.some((x) => x.evenement === "attente_tache_de_fond" && x.taches === 1));
  // Le rendu finit, l'agent reparle : un seul état de fin, après sa réponse.
  await attendreQue(() => m.lancements().some((x) => x.evenement === "fin"), { delaiMs: 8000 });
  await attendreQue(() => etats(pont, chat).length >= 2);
  assert.deepEqual(etats(pont, chat), ["en_cours", "a_toi"]);
  assert.ok(textes(pont, chat).includes("Ta vidéo est prête et vérifiée."));
  assert.equal(fins.length, 1);
  assert.equal(fins[0].parFile, true);
  await attendreQue(() => !pont.actif(chat));
  assert.ok(!pont.actives().includes(chat));
});

test("travail en arrière-plan : la session sort sans reparler, le chat le dit (26/12/2026, jamais le silence)", async () => {
  const { pont, chat } = preparer("rendu-muet", "muet");
  pont.envoyer(chat, { texte: "fabrique la vidéo" });
  await attendreQue(() => textes(pont, chat).some((t) => /en cours de fabrication/.test(t)));
  assert.equal(pont.etat(chat), "en_cours");
  await attendreQue(() => !pont.actif(chat), { delaiMs: 8000 });
  assert.deepEqual(etats(pont, chat), ["en_cours", "erreur"]);
  assert.equal(pont.historique(chat).at(-1).texte, PHRASE_SANS_FIN);
});

test("travail en arrière-plan coupé par Claude (plafond d'attente) : le chat reçoit la phrase claire", async () => {
  const { pont, journal, chat } = preparer("ton-prenom-coupe", "coupe");
  const fins = [];
  pont.on("fin", (e) => fins.push(e));
  pont.envoyer(chat, { texte: "crée la ressource" });
  await attendreQue(() => textes(pont, chat).some((t) => /en cours de fabrication/.test(t)));
  await attendreQue(() => !pont.actif(chat), { delaiMs: 8000 });
  assert.deepEqual(etats(pont, chat), ["en_cours", "erreur"]);
  const dernier = pont.historique(chat).at(-1);
  assert.equal(dernier.texte, PHRASE_FOND_COUPE);
  assert.doesNotMatch(dernier.texte, /Background|CLAUDE_|sous-agent|\u2014/);
  assert.ok(journal.some((x) => x.evenement === "taches_de_fond_coupees" && x.attendait === true));
  assert.equal(fins.length, 1);
  assert.equal(fins[0].etat, "erreur");
});

test("une tâche finie avant la fin du tour ne retient rien", async () => {
  const { pont, journal, chat } = preparer("rendu-direct", "premier-plan");
  pont.envoyer(chat, { texte: "fabrique la vidéo" });
  await attendreQue(() => etats(pont, chat).length >= 2);
  assert.deepEqual(etats(pont, chat), ["en_cours", "a_toi"]);
  assert.ok(!journal.some((x) => x.evenement === "attente_tache_de_fond"));
  assert.ok(!pont.historique(chat).some((x) => x.type === "activite" && /je reviens/.test(x.texte)));
});

test("un tour discret garde son comportement : fini au résultat, la suite après la fin s'en charge", async () => {
  const { pont, journal, chat } = preparer("rendu-discret");
  pont.envoyer(chat, { texte: "j'ai validé", romain: false, discret: true });
  await attendreQue(() => journal.some((x) => x.evenement === "suite_apres_fin") || !pont.processus.has(chat));
  assert.ok(!pont.processus.has(chat), "le tour discret finit à son résultat");
  assert.ok(!journal.some((x) => x.evenement === "attente_tache_de_fond"));
  assert.ok(!pont.actives().includes(chat));
  await attendreQue(() => !pont.actif(chat), { delaiMs: 8000 });
});

test("normaliseur : les tâches encore en cours à la fin du tour sont comptées", () => {
  const n = new Normaliseur(() => 1);
  const res = { type: "result", subtype: "success", is_error: false, result: "ok" };
  n.traiter({ type: "system", subtype: "task_started", task_id: "a", task_type: "local_bash", is_backgrounded: false });
  n.traiter({ type: "system", subtype: "task_notification", task_id: "a", status: "failed" });
  n.traiter({ type: "system", subtype: "task_started", task_id: "b", task_type: "local_bash", is_backgrounded: true });
  assert.equal(n.traiter(res).find((e) => e.genre === "fin").enFond, 1);
  n.traiter({ type: "system", subtype: "task_updated", task_id: "b", patch: { status: "completed" } });
  assert.equal(n.traiter(res).find((e) => e.genre === "fin").enFond, 0);
  n.traiter({ type: "system", subtype: "task_started", task_id: "c" });
  n.traiter({ type: "system", subtype: "task_updated", task_id: "c", patch: { description: "autre" } });
  assert.equal(n.traiter(res).find((e) => e.genre === "fin").enFond, 1);
});
