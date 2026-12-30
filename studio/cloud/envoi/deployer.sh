#!/bin/bash
# Déploie le Worker d'envoi d'un client et pose ses secrets depuis son fichier r2.env.
# Usage : deployer.sh <chemin/r2.env> [nom-du-worker] [bucket]
#   bucket : par défaut R2_BUCKET du fichier (variable du Worker et liaison GALERIE).
# r2.env : R2_COMPTE, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, ENVOI_CODE (créé ici s'il manque).
# Aucun secret n'est affiché ni passé en argument : ils vont à wrangler par l'entrée standard.
set -euo pipefail
ENVF="${1:?chemin du fichier r2.env}"
NOM="${2:-studio-envoi}"
BUCKET_FORCE="${3:-}"
ICI="$(cd "$(dirname "$0")" && pwd)"
[ -r "$ENVF" ] || { echo "Fichier de clés illisible : $ENVF" >&2; exit 1; }

val() { grep -E "^$1=" "$ENVF" | tail -1 | cut -d= -f2- ; }
for k in R2_COMPTE R2_BUCKET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  [ -n "$(val $k)" ] || { echo "Clé manquante dans $ENVF : $k" >&2; exit 1; }
done
if [ -z "$(val ENVOI_CODE)" ]; then
  umask 077
  printf 'ENVOI_CODE=%s\n' "$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')" >> "$ENVF"
  echo "Code d'envoi créé dans $ENVF"
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
sed -e "s#__NOM__#$NOM#" -e "s#__COMPTE__#$(val R2_COMPTE)#g" -e "s#__BUCKET__#${BUCKET_FORCE:-$(val R2_BUCKET)}#g" \
    -e "s#__MAIN__#$ICI/worker.mjs#" "$ICI/wrangler.modele.toml" > "$TMP/wrangler.toml"

W() { WRANGLER_HIDE_BANNER=true npx --yes wrangler "$@" --config "$TMP/wrangler.toml"; }
W deploy
for k in R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY ENVOI_CODE; do
  val $k | tr -d '\n' | W secret put "$k" >/dev/null
  echo "Secret posé : $k"
done
