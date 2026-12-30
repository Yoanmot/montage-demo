#!/bin/bash
# Pose les clés du Mac d'un client, sans qu'elles passent jamais par la conversation avec Claude.
# Chemins tirés du client (studio/lancement/client.sh) : <racine> = ~/.montage-yoan chez Romain.
#   /bin/bash <racine>/montage-demo/installation/cles.sh            les clés qui manquent
#   /bin/bash <racine>/montage-demo/installation/cles.sh elevenlabs  une seule (la remplace si elle existe)
#   (noms : elevenlabs, zernio, code, claude ; zernio-lecture pour une installation d'essai à stats_reelles ;
#    openai, openrouter et r2 seulement sur demande, jamais avec « les clés qui manquent »)
#   ... | cles.sh --stdin <nom>   la valeur lue sur l'entrée standard (une ligne, jamais affichée) au lieu
#                                 de la fenêtre : jeton de « claude setup-token » collé dans le Terminal,
#                                 clé lue d'un .env (cles.sh --stdin zernio < <(sed -n 's/^ZERNIO_API_KEY=//p' .env))
# Pour chaque clé, une fenêtre du Mac s'ouvre avec un champ masqué : on y colle la clé, OK. Le script l'écrit dans
# son fichier (droits 600), la vérifie par un appel en lecture, et n'affiche jamais sa valeur.
#   elevenlabs -> <sons>/.env (Romain : ~/.config/monteur-romain/.env ; client isolé : <racine>/monteur/.env)
#                                                  ELEVENLABS_API_KEY=...  (sons du monteur)
#   zernio     -> <racine>/zernio.env              ZERNIO_API_KEY=...      (clé « Mac » : publication seulement)
#   zernio-lecture -> <racine>/zernio-lecture.env  ZERNIO_API_KEY=...      (installation d'essai dont le client porte
#                 stats_reelles, ex. romain-test : la clé qui lit les vrais chiffres du compte. Le studio ne la passe
#                 qu'à `zernio.py stats` ; la publication reste simulée ; jamais demandée sans le nom)
#   openai     -> <racine>/openai.env              OPENAI_API_KEY=...      (images sur demande du head of content,
#                 outils/image.py ; vérifiée par la lecture du modèle d'images, sans rien générer)
#   openrouter -> <racine>/openrouter.env          OPENROUTER_API_KEY=...  (ouvertures des versions d'essai refaites sous
#                 un autre angle, brique angles du monteur ; vérifiée par la lecture de la clé, sans rien générer)
#   r2         -> <racine>/r2.env                  R2_COMPTE, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
#                 (Galerie en ligne, contrat 18.2 ter : clé S3 « Object Read & Write » limitée au bucket du client ;
#                 deux champs masqués, l'identifiant puis la clé secrète ; compte et bucket tirés du réglage
#                 `stockage` du client, sinon gardés du fichier. Les autres lignes, dont ENVOI_CODE, sont gardées.
#                 Vérifiée par une liste d'un objet du bucket. Refusée pour un client sans stockage en ligne.)
#                 En --stdin : deux lignes, l'identifiant puis la clé secrète.
#   code       -> <racine>/config                  CODE=...                (serveur de coupe, via couper.mjs code)
#   claude     -> <racine>/claude.env              CLAUDE_CODE_OAUTH_TOKEN=...  (connexion du studio sans personne
#                 devant : le jeton d'un an affiché par « claude setup-token », lancé avant dans le Terminal ;
#                 vérifié par une session d'essai, puis le studio redémarre dès qu'il est au repos ; la date de pose,
#                 jamais la valeur, est notée dans <racine>/connexion-claude.json pour prévenir avant l'expiration)
# Sortie : CLE_OK <nom> | CLE_REFUSEE <nom> | CLE_LIMITEE zernio sans droit : <quoi> (reconnue, mais pas assez de droits) | CLE_ANNULEE <nom> | CLE_NON_VERIFIEE <nom> <raison> | DEJA <nom>
#          | CLE_INTERDITE zernio (client à simulation forcée : installation d'essai, aucune clé de publication)
#          | CLE_INTERDITE zernio-lecture (client sans stats_reelles ou sans simulation forcée)

main() {
  set -u
  # shellcheck source=../studio/lancement/client.sh
  . "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../studio/lancement/client.sh"
  studio_client_charger || { echo "ECHEC client : $CLIENT_ERREUR"; return 1; }
  local BASE="$CLIENT_RACINE"
  local CLONE="$BASE/montage-demo"
  local HOC="$BASE/head-of-content"
  local PY=/usr/bin/python3
  local ENV_EL="$CLIENT_SONS/.env"
  local ENV_ZE="$BASE/zernio.env"
  local ENV_ZL="$BASE/zernio-lecture.env"
  local CONF="$BASE/config"
  local ENV_CL="$BASE/claude.env"
  local ENV_OA="$BASE/openai.env"
  local ENV_OR="$BASE/openrouter.env"
  local ENV_R2="$BASE/r2.env"
  local SIGV4; SIGV4="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../studio/cloud/sigv4.mjs"
  umask 077
  mkdir -p "$BASE" "$CLIENT_SONS"
  # Client isolé : la session d'essai de la connexion lit sa config Claude à lui.
  studio_client_env_claude

  local DEPUIS_STDIN=""
  if [ "${1:-}" = "--stdin" ]; then DEPUIS_STDIN=1; shift; fi

  demander() { # $1 titre, $2 texte ; rend la valeur sur stdout (vide si annulé)
    if [ -n "$DEPUIS_STDIN" ]; then local l=""; IFS= read -r l || true; printf '%s' "$l" | tr -d '[:space:]'; return; fi
    osascript - "$1" "$2" <<'OSA' 2>/dev/null
on run argv
  try
    set r to display dialog (item 2 of argv) with title (item 1 of argv) default answer "" with hidden answer buttons {"Annuler", "OK"} default button "OK" cancel button "Annuler" giving up after 600
    if gave up of r then return ""
    return text returned of r
  on error
    return ""
  end try
end run
OSA
  }

  ecrire_cle() { # $1 fichier, $2 nom de variable, $3 valeur : remplace la ligne, garde les autres
    local tmp="$1.tmp.$$"
    { [ -f "$1" ] && grep -v "^$2=" "$1"; printf '%s=%s\n' "$2" "$3"; } > "$tmp"
    mv "$tmp" "$1"; chmod 600 "$1"
  }

  statut_http() { # $1 url, $2 en-tête (lu sur stdin pour ne jamais apparaître dans la liste des processus)
    curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H @- "$1"
  }

  verifier_elevenlabs() {
    local v; v="$(sed -n 's/^ELEVENLABS_API_KEY=//p' "$ENV_EL" | tail -1 | tr -d "\"'")"
    # Une clé limitée aux sons n'a pas le droit de lire le compte : « missing_permissions » = clé reconnue.
    local corps; corps="$(printf 'xi-api-key: %s\n' "$v" | curl -s --max-time 20 -w '\n%{http_code}' -H @- "https://api.elevenlabs.io/v1/user")"
    local s="${corps##*$'\n'}"
    case "$s" in
      200) echo "CLE_OK elevenlabs";;
      401|403) if echo "$corps" | grep -q "missing_permissions"; then echo "CLE_OK elevenlabs (clé limitée)"; else echo "CLE_REFUSEE elevenlabs"; fi;;
      *) echo "CLE_NON_VERIFIEE elevenlabs http=$s";;
    esac
  }

  verifier_zernio() {
    local v; v="$(sed -n 's/^ZERNIO_API_KEY=//p' "$ENV_ZE" | tail -1 | tr -d "\"'")"
    local compte="" api="https://zernio.com/api"
    # Tests seulement : un faux Zernio local (même règle que zernio.py, variable ZERNIO_API_TEST).
    case "${ZERNIO_API_TEST:-}" in http://127.0.0.1:*|http://localhost:*) api="${ZERNIO_API_TEST%/}";; esac
    if [ -f "$HOC/outils/zernio.py" ]; then
      compte="$("$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import zernio; print((getattr(zernio, "COMPTES", {}).get(sys.argv[2]) or {}).get("compte") or "")' "$HOC/outils" "$CLIENT_ID" 2>/dev/null)"
    fi
    local url="$api/v1/posts?limit=1"
    [ -n "$compte" ] && url="$api/v1/accounts/$compte/posts?limit=1"
    local s; s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "$url")"
    case "$s" in
      200) ;;
      401) v=""; echo "CLE_REFUSEE zernio"; return;;
      *) v=""; echo "CLE_NON_VERIFIEE zernio http=$s"; return;;
    esac
    # Lire les publications ne suffit pas (21/11 : une clé sans « comptes » ni « statistiques » passait ici).
    # Ce que le studio fait avec cette clé, vérifié sans rien publier ni rien créer : les comptes (GET /v1/accounts),
    # les chiffres (GET /v1/analytics) et l'écriture (POST /v1/media/presign sans fichier : 400 « filename is
    # required » pour une clé qui peut écrire, 403 « read-only » pour une clé de lecture).
    local manque="" corps
    s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "$api/v1/accounts")"
    case "$s" in 401|403) manque="comptes";; esac
    s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "$api/v1/analytics?limit=1${compte:+&accountId=$compte}")"
    case "$s" in 401|403) manque="${manque:+$manque, }statistiques";; esac
    corps="$(printf 'Authorization: Bearer %s\nContent-Type: application/json\n' "$v" | curl -s --max-time 20 -X POST -d '{}' -w '\n%{http_code}' -H @- "$api/v1/media/presign")"
    v=""
    case "${corps##*$'\n'}" in 401|403) echo "$corps" | grep -qi "read-only" && manque="${manque:+$manque, }publication (clé en lecture seule)";; esac
    if [ -n "$manque" ]; then echo "CLE_LIMITEE zernio sans droit : $manque"; else echo "CLE_OK zernio"; fi
  }

  # La clé de lecture : un GET des publications du compte lu par le studio (COMPTES[stats_reelles.compte]).
  verifier_zernio_lecture() {
    local v; v="$(sed -n 's/^ZERNIO_API_KEY=//p' "$ENV_ZL" | tail -1 | tr -d "\"'")"
    local compte=""
    if [ -f "$HOC/outils/zernio.py" ]; then
      compte="$("$PY" -c 'import sys; sys.path.insert(0, sys.argv[1]); import zernio; print((getattr(zernio, "COMPTES", {}).get(sys.argv[2]) or {}).get("compte") or "")' "$HOC/outils" "$CLIENT_STATS_REELLES" 2>/dev/null)"
    fi
    [ -n "$compte" ] || { v=""; echo "CLE_NON_VERIFIEE zernio-lecture compte $CLIENT_STATS_REELLES introuvable dans zernio.py"; return; }
    local s; s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "https://zernio.com/api/v1/accounts/$compte/posts?limit=1")"
    v=""
    case "$s" in
      200) echo "CLE_OK zernio-lecture (lecture du compte $CLIENT_STATS_REELLES ; publication toujours simulée)";;
      401) echo "CLE_REFUSEE zernio-lecture";;
      *) echo "CLE_NON_VERIFIEE zernio-lecture http=$s";;
    esac
  }

  # La clé des images : lire la fiche du modèle (gratuit, rien n'est généré).
  verifier_openai() {
    local v; v="$(sed -n 's/^OPENAI_API_KEY=//p' "$ENV_OA" | tail -1 | tr -d "\"'")"
    local s; s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "https://api.openai.com/v1/models/gpt-image-2.6-flare")"
    v=""
    case "$s" in
      200) echo "CLE_OK openai";;
      401) echo "CLE_REFUSEE openai";;
      403|404) echo "CLE_LIMITEE openai sans droit : modèle d'images";;
      *) echo "CLE_NON_VERIFIEE openai http=$s";;
    esac
  }

  # La clé des ouvertures refaites : lire la fiche de la clé (gratuit, rien n'est généré).
  verifier_openrouter() {
    local v; v="$(sed -n 's/^OPENROUTER_API_KEY=//p' "$ENV_OR" | tail -1 | tr -d "\"'")"
    local s; s="$(printf 'Authorization: Bearer %s\n' "$v" | statut_http "https://openrouter.ai/api/v1/key")"
    v=""
    case "$s" in
      200) echo "CLE_OK openrouter";;
      401|403) echo "CLE_REFUSEE openrouter";;
      *) echo "CLE_NON_VERIFIEE openrouter http=$s";;
    esac
  }

  # Réglage `stockage` du client (compte, bucket), vide s'il n'y en a pas.
  r2_reglage() { # $1 compte | bucket
    [ -f "${CLIENT_FICHIER:-}" ] || return 0
    "$PY" -c 'import json, sys
s = (json.load(open(sys.argv[1], encoding="utf-8")).get("stockage") or {})
v = s.get(sys.argv[2]) if isinstance(s, dict) and s.get("fournisseur") == "r2" else None
print(v if isinstance(v, str) and v.replace("-", "").isalnum() else "")' "$CLIENT_FICHIER" "$1" 2>/dev/null || true
  }

  # La clé du Mac : une liste d'un objet du bucket (rien n'est écrit). Le secret ne quitte pas node.
  verifier_r2() {
    local r
    r="$(node --input-type=module -e '
      import fs from "node:fs";
      import { pathToFileURL } from "node:url";
      const { presigner } = await import(pathToFileURL(process.argv[2]).href);
      const k = Object.fromEntries(fs.readFileSync(process.argv[1], "utf8").split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
      const e = process.env.STUDIO_R2_ENDPOINT ? new URL(process.env.STUDIO_R2_ENDPOINT) : null;
      try {
        const url = await presigner({ methode: "GET", hote: e ? e.host : `${k.R2_COMPTE}.r2.cloudflarestorage.com`,
          protocole: e ? e.protocol.replace(":", "") : "https", chemin: `/${k.R2_BUCKET}`, cleId: k.R2_ACCESS_KEY_ID,
          secret: k.R2_SECRET_ACCESS_KEY, expire: 60, requete: { "list-type": "2", "max-keys": "1" } });
        const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
        console.log(r.status);
      } catch { console.log("reseau"); }
    ' "$ENV_R2" "$SIGV4" 2>/dev/null)"
    case "$r" in
      200) echo "CLE_OK r2";;
      401|403) echo "CLE_REFUSEE r2";;
      *) echo "CLE_NON_VERIFIEE r2 ${r:-node}";;
    esac
  }

  verifier_code() {
    local r; r="$(node "$CLONE/skills/couper-silences/scripts/couper.mjs" code "$(sed -n 's/^CODE=//p' "$CONF" | tail -1)" 2>&1)"
    case "$r" in
      *"Code enregistré"*) echo "CLE_OK code";;
      *"CODE_REFUSÉ"*) echo "CLE_REFUSEE code";;
      *) echo "CLE_NON_VERIFIEE code $(echo "$r" | head -1 | cut -c1-80)";;
    esac
  }

  verifier_claude() { # $1 « sans-redemarrage » : simple contrôle d'un jeton déjà posé (connexion-claude.sh)
    local v cl="" c d r pid i=0 redemarrer=1
    [ "${1:-}" = "sans-redemarrage" ] && redemarrer=""
    v="$(sed -n 's/^CLAUDE_CODE_OAUTH_TOKEN=//p' "$ENV_CL" | tail -1 | tr -d "\"' ")"
    case "$v" in sk-ant-*) ;; *) echo "CLE_REFUSEE claude (ce n'est pas un code de connexion de Claude)"; return;; esac
    for c in "$BASE/bin/claude" "$HOME/.local/bin/claude" /opt/homebrew/bin/claude /usr/local/bin/claude "$HOME/.claude/local/claude" "$(command -v claude 2>/dev/null)"; do
      [ -n "$c" ] && [ -x "$c" ] && { cl="$c"; break; }
    done
    [ -n "$cl" ] || { echo "CLE_NON_VERIFIEE claude programme claude introuvable"; return; }
    d="$(mktemp -d)"
    # Le jeton passe par l'environnement du sous-shell, jamais par la ligne de commande (visible dans ps).
    ( unset ANTHROPIC_API_KEY; export CLAUDE_CODE_OAUTH_TOKEN="$v"; cd "$d" && "$cl" -p "Réponds seulement le mot PRET, rien d'autre." --max-turns 1 --output-format text </dev/null > "$d/r" 2>&1 ) &
    pid=$!
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 180 ]; do sleep 0.5; i=$((i + 1)); done
    kill -0 "$pid" 2>/dev/null && { kill "$pid" 2>/dev/null; sleep 1; kill -9 "$pid" 2>/dev/null; }
    wait "$pid" 2>/dev/null
    r="$(cat "$d/r" 2>/dev/null)"; rm -rf "$d"; v=""
    case "$r" in
      *PRET*)
        echo "CLE_OK claude"
        # Le studio relit la connexion à son prochain démarrage : demandé, fait dès qu'il est au repos.
        if [ -n "$redemarrer" ] && [ -d "$BASE/studio" ] && [ -f "$CLONE/installation/studio.sh" ]; then
          date '+%Y-%m-%d %H:%M:%S connexion' > "$BASE/studio/redemarrage-demande"
          /bin/bash "$CLONE/installation/studio.sh" redemarrer-si-libre >/dev/null 2>&1 || true
        fi;;
      *[Ll]ogin*|*"Invalid"*|*authenticat*|*OAuth*|*401*|*expired*) echo "CLE_REFUSEE claude";;
      *) echo "CLE_NON_VERIFIEE claude $(echo "$r" | tail -1 | cut -c1-80)";;
    esac
  }

  poser() { # $1 nom
    local v
    nettoie() { printf '%s' "$1" | tr -d '[:space:]'; }
    case "$1" in
      elevenlabs)
        v="$(demander "Monteur : clé des sons" "Colle ici la clé des sons que Yoan t'a donnée, puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE elevenlabs"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_EL" ELEVENLABS_API_KEY "$v"; verifier_elevenlabs;;
      zernio)
        # Installation d'essai : aucune clé de publication, jamais (la publication y reste une simulation).
        if [ -n "${CLIENT_SIMULATION_FORCEE:-}" ]; then echo "CLE_INTERDITE zernio (installation d'essai : publication toujours simulée)"; return; fi
        v="$(demander "Publication Instagram : clé du Mac" "Colle ici la clé de publication que Yoan t'a donnée, puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE zernio"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_ZE" ZERNIO_API_KEY "$v"; verifier_zernio;;
      zernio-lecture)
        # Installation d'essai qui lit les vrais chiffres : jamais ailleurs (une vraie installation a zernio.env).
        if [ -z "${CLIENT_SIMULATION_FORCEE:-}" ] || [ -z "${CLIENT_STATS_REELLES:-}" ]; then
          echo "CLE_INTERDITE zernio-lecture (réservée à une installation d'essai qui lit les vrais chiffres : stats_reelles)"; return
        fi
        v="$(demander "Studio de test : lecture des chiffres Instagram" "Colle ici la clé Zernio de $CLIENT_PRENOM, puis clique sur OK. Le studio de test ne s'en sert que pour lire ses chiffres : la publication reste simulée.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE zernio-lecture"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_ZL" ZERNIO_API_KEY "$v"; v=""; chmod 600 "$ENV_ZL"; verifier_zernio_lecture;;
      code)
        v="$(demander "Monteur : code d'accès" "Colle ici le code d'accès du montage que Yoan t'a donné, puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE code"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$CONF" CODE "$v"; verifier_code;;
      claude)
        v="$(demander "Studio : connexion à Claude" "Colle ici le long code de connexion que le Terminal t'a affiché (il commence par sk-ant), puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE claude"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_CL" CLAUDE_CODE_OAUTH_TOKEN "$v"; v=""
        # La date de pose (un an de validité), pour que le studio prévienne avant l'expiration.
        /bin/bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/studio.sh" date-connexion cles.sh >/dev/null 2>&1 || true
        verifier_claude;;
      openai)
        v="$(demander "Images : clé OpenAI" "Colle ici la clé OpenAI (elle commence par sk-), puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE openai"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_OA" OPENAI_API_KEY "$v"; v=""; verifier_openai;;
      openrouter)
        v="$(demander "Montage : clé OpenRouter" "Colle ici la clé OpenRouter (elle commence par sk-or-), puis clique sur OK.")"
        [ -n "$v" ] || { echo "CLE_ANNULEE openrouter"; return; }
        v="$(nettoie "$v")"; ecrire_cle "$ENV_OR" OPENROUTER_API_KEY "$v"; v=""; verifier_openrouter;;
      r2)
        local compte bucket id
        compte="$(r2_reglage compte)"; bucket="$(r2_reglage bucket)"
        [ -n "$compte" ] || compte="$(sed -n 's/^R2_COMPTE=//p' "$ENV_R2" 2>/dev/null | tail -1)"
        [ -n "$bucket" ] || bucket="$(sed -n 's/^R2_BUCKET=//p' "$ENV_R2" 2>/dev/null | tail -1)"
        if [ -z "$compte" ] || [ -z "$bucket" ]; then echo "CLE_INTERDITE r2 (pas de stockage en ligne réglé pour ce client)"; return; fi
        id="$(demander "Stockage en ligne : clé, 1 sur 2" "Colle ici l'identifiant de la clé (Access Key ID) que Yoan t'a donné, puis clique sur OK.")"
        [ -n "$id" ] || { echo "CLE_ANNULEE r2"; return; }
        v="$(demander "Stockage en ligne : clé, 2 sur 2" "Colle ici la clé secrète (Secret Access Key) qui va avec, puis clique sur OK.")"
        [ -n "$v" ] || { id=""; echo "CLE_ANNULEE r2"; return; }
        ecrire_cle "$ENV_R2" R2_COMPTE "$compte"
        ecrire_cle "$ENV_R2" R2_BUCKET "$bucket"
        ecrire_cle "$ENV_R2" R2_ACCESS_KEY_ID "$(nettoie "$id")"
        ecrire_cle "$ENV_R2" R2_SECRET_ACCESS_KEY "$(nettoie "$v")"
        id=""; v=""; verifier_r2;;
      *) echo "NOM_INCONNU $1 (elevenlabs, zernio, code, claude, zernio-lecture, openai, openrouter, r2)";;
    esac
    v=""
  }

  # Contrôle seul du jeton posé (connexion-claude.sh) : rien n'est demandé ni réécrit.
  if [ "${1:-}" = "claude-verifier" ]; then
    if grep -qs '^CLAUDE_CODE_OAUTH_TOKEN=..*' "$ENV_CL"; then verifier_claude sans-redemarrage; else echo "CLE_ABSENTE claude"; fi
    return 0
  fi
  if [ $# -gt 0 ]; then
    for n in "$@"; do poser "$n"; done
    return 0
  fi
  if grep -qs '^ELEVENLABS_API_KEY=..*' "$ENV_EL"; then echo "DEJA elevenlabs"; verifier_elevenlabs; else poser elevenlabs; fi
  if [ -n "${CLIENT_SIMULATION_FORCEE:-}" ]; then echo "SANS zernio (installation d'essai : publication toujours simulée)"
  elif grep -qs '^ZERNIO_API_KEY=..*' "$ENV_ZE"; then echo "DEJA zernio"; verifier_zernio; else poser zernio; fi
  if grep -qs '^CODE=..*' "$CONF"; then echo "DEJA code"; verifier_code; else poser code; fi
  if grep -qs '^CLAUDE_CODE_OAUTH_TOKEN=..*' "$ENV_CL"; then echo "DEJA claude"; verifier_claude; else poser claude; fi
  for f in "$ENV_EL" "$ENV_ZE" "$ENV_ZL" "$CONF" "$ENV_CL" "$ENV_OA" "$ENV_R2"; do [ -f "$f" ] && chmod 600 "$f"; done
  return 0
}

main "$@"; exit $?
