#!/bin/bash
# La Galerie en ligne d'un client (contrat 18.2 ter) : bucket R2, règles de cycle de vie, Worker d'envoi.
# Usage : r2.sh <r2.env> [--worker <nom>] [--bucket <nom>] [--ia-jours N] [--corbeille-jours N] [--lieu weur]
#   r2.env : R2_COMPTE, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, ENVOI_CODE (posé par cles.sh r2 ;
#            le code d'envoi est créé par deployer.sh s'il manque).
#   --worker : nom du Worker (défaut studio-envoi) ; --bucket : défaut R2_BUCKET du fichier.
#   --ia-jours / --corbeille-jours : réglages ia_apres_jours et corbeille_jours du client (défaut 30).
# Étapes, chacune sans rien créer en double au passage suivant :
#   1. le bucket, créé s'il manque (privé, aucun domaine public) ;
#   2. les règles de cycle de vie : originaux/ en Infrequent Access après N jours, corbeille/ effacé après N jours,
#      compteurs/ (plafond quotidien du Worker) effacé après 7 jours, envois en morceaux inachevés abandonnés après
#      1 jour. Posées en une fois (elles remplacent toutes les règles du bucket), seulement si elles diffèrent ;
#   3. le Worker, déployé par studio/cloud/envoi/deployer.sh (mise à jour du même Worker, secrets reposés) ;
#   4. GET /sante sur l'adresse du Worker.
# Aucun secret n'est lu, affiché ni passé en argument ici : deployer.sh les donne à wrangler par l'entrée standard.
# Compte Cloudflare : celui du r2.env (CLOUDFLARE_ACCOUNT_ID), avec la connexion de wrangler du Mac.
# Sortie : DEJA|CREE bucket <nom> ; DEJA|POSEES regles <nom> ; DEPLOYE worker <nom> ; ADRESSE <url> ; SANTE_OK|SANTE_ECHEC
set -euo pipefail

ENVF="${1:-}"
[ -n "$ENVF" ] && [ "${ENVF#--}" = "$ENVF" ] || { echo "Usage : r2.sh <r2.env> [--worker <nom>] [--bucket <nom>] [--ia-jours N] [--corbeille-jours N] [--lieu weur]" >&2; exit 2; }
shift
NOM="studio-envoi"; BUCKET=""; IA=30; CORB=30; LIEU="weur"
while [ $# -gt 0 ]; do
  case "$1" in
    --worker) NOM="${2:?nom du Worker}"; shift 2;;
    --bucket) BUCKET="${2:?nom du bucket}"; shift 2;;
    --ia-jours) IA="${2:?nombre de jours}"; shift 2;;
    --corbeille-jours) CORB="${2:?nombre de jours}"; shift 2;;
    --lieu) LIEU="${2:?lieu}"; shift 2;;
    *) echo "Option inconnue : $1" >&2; exit 2;;
  esac
done
[ -r "$ENVF" ] || { echo "Fichier de clés illisible : $ENVF" >&2; exit 1; }
case "$NOM$BUCKET" in *[!a-z0-9-]*) echo "Nom de Worker ou de bucket invalide (minuscules, chiffres, tirets)" >&2; exit 2;; esac
case "$IA$CORB" in *[!0-9]*) echo "Nombre de jours invalide" >&2; exit 2;; esac
[ "$IA" -ge 1 ] && [ "$CORB" -ge 1 ] || { echo "Nombre de jours invalide" >&2; exit 2; }

val() { grep -E "^$1=" "$ENVF" | tail -1 | cut -d= -f2- ; }
COMPTE="$(val R2_COMPTE)"
[ -n "$COMPTE" ] || { echo "Clé manquante dans $ENVF : R2_COMPTE" >&2; exit 1; }
BUCKET="${BUCKET:-$(val R2_BUCKET)}"
[ -n "$BUCKET" ] || { echo "Clé manquante dans $ENVF : R2_BUCKET" >&2; exit 1; }
case "$BUCKET" in *[!a-z0-9-]*) echo "Nom de bucket invalide : $BUCKET" >&2; exit 2;; esac
export CLOUDFLARE_ACCOUNT_ID="$COMPTE"

ICI="$(cd "$(dirname "$0")" && pwd)"
DEPLOYER="$ICI/../studio/cloud/envoi/deployer.sh"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
WR() { WRANGLER_HIDE_BANNER=true npx --yes wrangler "$@"; }

# 1. Le bucket.
liste="$(WR r2 bucket list)"
if printf '%s\n' "$liste" | grep -Eq "^name:[[:space:]]+$BUCKET[[:space:]]*$"; then
  echo "DEJA bucket $BUCKET"
else
  WR r2 bucket create "$BUCKET" --location "$LIEU" >/dev/null
  echo "CREE bucket $BUCKET"
fi

# 2. Les règles de cycle de vie (format de l'API Cloudflare, lu par « wrangler r2 bucket lifecycle set »).
J=86400
cat > "$TMP/regles.json" <<JSON
{ "rules": [
  { "id": "studio-originaux-ia", "enabled": true, "conditions": { "prefix": "originaux/" },
    "storageClassTransitions": [ { "condition": { "type": "Age", "maxAge": $((IA * J)) }, "storageClass": "InfrequentAccess" } ] },
  { "id": "studio-corbeille", "enabled": true, "conditions": { "prefix": "corbeille/" },
    "deleteObjectsTransition": { "condition": { "type": "Age", "maxAge": $((CORB * J)) } } },
  { "id": "studio-compteurs", "enabled": true, "conditions": { "prefix": "compteurs/" },
    "deleteObjectsTransition": { "condition": { "type": "Age", "maxAge": $((7 * J)) } } },
  { "id": "studio-morceaux", "enabled": true, "conditions": {},
    "abortMultipartUploadsTransition": { "condition": { "type": "Age", "maxAge": $J } } }
] }
JSON
attendu="$(printf '%s\n' \
  "studio-compteurs|Yes|compteurs/|Expire objects after 7 days" \
  "studio-corbeille|Yes|corbeille/|Expire objects after $CORB days" \
  "studio-morceaux|Yes|(all prefixes)|Abort incomplete multipart uploads after 1 days" \
  "studio-originaux-ia|Yes|originaux/|Transition to Infrequent Access after $IA days" | sort)"
# Lecture du tableau de wrangler : une règle = name, enabled, prefix, action.
regles_lues() {
  WR r2 bucket lifecycle list "$BUCKET" | awk '
    function sortir() { if (n != "") print n "|" e "|" p "|" a; n = e = p = a = "" }
    /^name:/    { sortir(); sub(/^name:[ \t]*/, ""); n = $0; next }
    /^enabled:/ { sub(/^enabled:[ \t]*/, ""); e = $0; next }
    /^prefix:/  { sub(/^prefix:[ \t]*/, ""); p = $0; next }
    /^action:/  { sub(/^action:[ \t]*/, ""); a = $0; next }
    END { sortir() }' | sort
}
if [ "$(regles_lues)" = "$attendu" ]; then
  echo "DEJA regles $BUCKET"
else
  WR r2 bucket lifecycle set "$BUCKET" --file "$TMP/regles.json" --force >/dev/null
  [ "$(regles_lues)" = "$attendu" ] || { echo "Règles de cycle de vie posées mais relues différentes sur $BUCKET" >&2; exit 1; }
  echo "POSEES regles $BUCKET"
fi

# 3. Le Worker (même nom = mise à jour, jamais un second Worker).
/bin/bash "$DEPLOYER" "$ENVF" "$NOM" "$BUCKET" > "$TMP/deploiement.log" 2>&1 || {
  echo "Déploiement du Worker refusé :" >&2; tail -5 "$TMP/deploiement.log" >&2; exit 1; }
echo "DEPLOYE worker $NOM"
ADRESSE="$(grep -Eo "https://$NOM\.[a-z0-9.-]+\.workers\.dev" "$TMP/deploiement.log" | head -1 || true)"
[ -n "$ADRESSE" ] || { echo "Adresse du Worker introuvable dans la sortie du déploiement" >&2; exit 1; }
echo "ADRESSE $ADRESSE"

# 4. /sante (une adresse workers.dev neuve met parfois quelques secondes à répondre).
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -s --max-time 10 "$ADRESSE/sante" | grep -q '"ok":true'; then echo "SANTE_OK $ADRESSE"; exit 0; fi
  sleep 3
done
echo "SANTE_ECHEC $ADRESSE"
exit 1
