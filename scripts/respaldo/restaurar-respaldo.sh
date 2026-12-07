#!/usr/bin/env bash
# Regresa un respaldo cifrado a una base de datos NUEVA (por ejemplo, una rama nueva de Neon).
# Lo corre GitHub cuando tú se lo pides (.github/workflows/restaurar-respaldo.yml).
#
# Necesita:
#   ARCHIVO                  el respaldo cifrado (.dump.gpg)
#   RESPALDO_CLAVE           la misma contraseña con la que se cifró
#   RESTAURAR_DATABASE_URL   la base donde se va a poner (NO la que usa la app)
# Opcional:
#   RESPALDO_DATABASE_URL    la base que usa la app; si es la misma, no se hace nada (para no pisarla)
#   PG_BIN                   carpeta de pg_restore/psql, terminada en "/"
set -euo pipefail

: "${ARCHIVO:?Falta el archivo del respaldo}"
: "${RESPALDO_CLAVE:?Falta el secreto RESPALDO_CLAVE}"
: "${RESTAURAR_DATABASE_URL:?Falta el secreto RESTAURAR_DATABASE_URL: la base nueva donde se va a poner el respaldo}"
PG_BIN="${PG_BIN:-}"

servidor() { local u="${1/-pooler./.}"; u="${u#*@}"; u="${u%%/*}"; echo "${u%%:*}"; }
basedatos() { local u="${1%%\?*}"; echo "${u##*/}"; }
DESTINO="${RESTAURAR_DATABASE_URL/-pooler./.}"

if [ -n "${RESPALDO_DATABASE_URL:-}" ] \
  && [ "$(servidor "$RESPALDO_DATABASE_URL")" = "$(servidor "$RESTAURAR_DATABASE_URL")" ] \
  && [ "$(basedatos "$RESPALDO_DATABASE_URL")" = "$(basedatos "$RESTAURAR_DATABASE_URL")" ]; then
  echo "No se restaura encima de la base que usa la app. Crea una rama nueva en Neon y pon su conexión en RESTAURAR_DATABASE_URL." >&2
  exit 1
fi

dump="${ARCHIVO%.gpg}"
if ! gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
  --decrypt --output "$dump" "$ARCHIVO" 3<<<"$RESPALDO_CLAVE"; then
  echo "No se pudo abrir el respaldo: la contraseña RESPALDO_CLAVE no es la misma con la que se hizo." >&2
  exit 1
fi

# Borra lo que haya en esa base y pone el respaldo, todo o nada.
"${PG_BIN}pg_restore" --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error \
  --dbname="$DESTINO" "$dump"
rm -f "$dump"

cuenta() { "${PG_BIN}psql" "$DESTINO" -tAc "select count(*) from $1" 2>/dev/null || echo "?"; }
resumen="Farmacias: $(cuenta farmacias), productos: $(cuenta productos), ventas: $(cuenta ventas), pacientes: $(cuenta pacientes)"
echo "Respaldo restaurado. $resumen"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Respaldo restaurado"
    echo ""
    echo "$resumen"
    echo ""
    echo "Revísalo en Neon. Si está bien y quieres que la app lo use, cambia DATABASE_URL en Vercel por esta conexión y vuelve a publicar (Redeploy)."
  } >> "$GITHUB_STEP_SUMMARY"
fi
