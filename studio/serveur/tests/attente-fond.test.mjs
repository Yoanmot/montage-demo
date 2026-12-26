// Attente des tâches de fond (26/12/2026) : Claude en mode -p coupe les sous-agents encore en cours 10 min après le dernier
// tour (ressource « Ton prénom écrit sur ton clavier », 25/12). Le fichier du client allonge cette attente, bornée
// (« claude.attente_fond_minutes » : 60 chez Yoan) ; sans réglage (Romain), rien n'est posé.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.STUDIO_CLIENT = "yoan";
const { chargerClient } = await import("../client.mjs");
const { attenteFondDuClient } = await import("../config.mjs");
const { reglagesChat } = await import("../reglages.mjs");
const { FOND_COUPE } = await import("../pont.mjs");

test("plafond d'attente : 60 min chez Yoan pour chaque session de chat, rien chez Romain", () => {
  assert.equal(attenteFondDuClient(chargerClient({ id: "yoan" })), 60);
  for (const id of ["romain", "romain-test"]) assert.equal(attenteFondDuClient(chargerClient({ id })), null, id);
  const base = { depot: "/tmp/depot", media: "/tmp/media", skills: "/tmp/skills", agents: {} };
  for (const id of ["general", "un-reel:hoc", "un-reel:monteur", "tournage:2026-11-19-1200"]) {
    const r = reglagesChat(id, { ...base, client: chargerClient({ id: "yoan" }), claude: { modele: "opus", attenteFondMinutes: 60 } });
    assert.equal(r.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS, "3600000", id);
  }
  const r = reglagesChat("un-reel:hoc", { ...base, client: chargerClient({ id: "romain" }), claude: { modele: "opus", attenteFondMinutes: null } });
  assert.equal(r.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS, undefined);
});

test("plafond d'attente : valeurs refusées (zéro = attente sans fin, trop long, pas un entier)", () => {
  for (const v of [0, -5, 241, 12.5, "60", null, undefined]) {
    assert.equal(attenteFondDuClient({ claude: { attente_fond_minutes: v } }), v === "60" ? 60 : null, String(v));
  }
});

test("la phrase de Claude quand il coupe les tâches de fond (relevée sur 2.1.328, journal du 25/12/2026)", () => {
  assert.match('Background tasks still running 10m after the last turn (subagent "Test du prompt effet clavier"); stopping them. Set CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0 to wait indefinitely.', FOND_COUPE);
  assert.match('Background tasks still running 20s after the last turn (subagent "Attente test"); stopping them.', FOND_COUPE);
  assert.doesNotMatch("API Error: 529 overloaded", FOND_COUPE);
});
