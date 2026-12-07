#!/usr/bin/env bash
# Hace un respaldo cifrado de toda la base de datos.
# Lo corre GitHub cada noche (.github/workflows/respaldo-diario.yml).
#
# Necesita:
#   RESPALDO_DATABASE_URL  conexión a la base (la misma que usa la app en Vercel)
#   RESPALDO_CLAVE         contraseña para cifrar el respaldo (sin ella no se puede abrir)
# Opcional:
#   PG_BIN   carpeta de pg_dump/pg_restore/psql, terminada en "/" (de la misma versión que la base)
#   SALIDA   carpeta donde queda el archivo (por defecto: respaldo)
set -euo pipefail

: "${RESPALDO_DATABASE_URL:?Falta el secreto RESPALDO_DATABASE_URL}"
: "${RESPALDO_CLAVE:?Falta el secreto RESPALDO_CLAVE}"
PG_BIN="${PG_BIN:-}"
SALIDA="${SALIDA:-respaldo}"

# En Neon el respaldo va por la conexión directa; la del "pooler" no sirve para pg_dump.
URL="${RESPALDO_DATABASE_URL/-pooler./.}"

fecha=$(TZ=America/Mexico_City date +%F)
mkdir -p "$SALIDA"
dump="$SALIDA/farmagestor-$fecha.dump"

"${PG_BIN}pg_dump" --format=custom --compress=9 --no-owner --no-privileges --dbname="$URL" --file="$dump"

# Antes de guardarlo, se revisa que el respaldo se pueda leer.
tablas=$("${PG_BIN}pg_restore" --list "$dump" | grep -c " TABLE DATA " || true)
if [ "$tablas" -lt 5 ]; then
  echo "El respaldo salió incompleto: solo trae $tablas tablas." >&2
  exit 1
fi

# Se cifra: trae datos de pacientes y de ventas.
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
  --symmetric --cipher-algo AES256 --output "$dump.gpg" "$dump" 3<<<"$RESPALDO_CLAVE"
rm -f "$dump"

tamano=$(du -h "$dump.gpg" | cut -f1)
cuenta() { "${PG_BIN}psql" "$URL" -tAc "select count(*) from $1" 2>/dev/null || echo "?"; }
farmacias=$(cuenta farmacias)
productos=$(cuenta productos)
ventas=$(cuenta ventas)
pacientes=$(cuenta pacientes)

echo "Respaldo listo: $dump.gpg ($tamano, $tablas tablas)"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "fecha=$fecha" >> "$GITHUB_OUTPUT"
fi
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Respaldo del $fecha"
    echo ""
    echo "| Tamaño | Tablas | Farmacias | Productos | Ventas | Pacientes |"
    echo "| --- | --- | --- | --- | --- | --- |"
    echo "| $tamano | $tablas | $farmacias | $productos | $ventas | $pacientes |"
    echo ""
    echo "Queda guardado 30 días con el nombre **respaldo-$fecha**."
  } >> "$GITHUB_STEP_SUMMARY"
fi
