#!/usr/bin/env bash
# Instala pg_dump, pg_restore y psql de la MISMA versión que la base (Neon puede estar en 16, 17, 18...).
# Lo usan los dos flujos de respaldo en GitHub. Deja la carpeta en PG_BIN para los pasos siguientes.
#
# Necesita:
#   BASE_URL   conexión a la base cuya versión se va a usar
set -euo pipefail

: "${BASE_URL:?Falta el secreto con la conexión a la base (revisa Settings > Secrets and variables > Actions en GitHub)}"
URL="${BASE_URL/-pooler./.}"

if ! command -v psql >/dev/null; then
  sudo apt-get update -qq
  sudo apt-get install -y -qq postgresql-client >/dev/null
fi

if ! version=$(psql "$URL" -tAc "show server_version_num"); then
  echo "No me pude conectar a la base. Revisa que el secreto tenga la conexión completa de Neon." >&2
  exit 1
fi
mayor=$((version / 10000))

if [ ! -x "/usr/lib/postgresql/$mayor/bin/pg_dump" ]; then
  # Repositorio oficial de PostgreSQL, para tener la versión exacta.
  sudo install -d /usr/share/postgresql-common/pgdg
  sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
    | sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
  sudo apt-get update -qq
  sudo apt-get install -y -qq "postgresql-client-$mayor" >/dev/null
fi

echo "La base está en PostgreSQL $mayor."
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "PG_BIN=/usr/lib/postgresql/$mayor/bin/" >> "$GITHUB_ENV"
fi
