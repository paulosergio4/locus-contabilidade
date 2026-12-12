#!/usr/bin/env bash
# Cria bancos temporários, aplica todas as migrações e roda os testes de acesso:
# um banco para o escritório (supabase/) e outro para o Ecossistema (ecossistema/supabase/).
# Uso: npm run test:banco   (precisa de um Postgres local; no CI o GitHub fornece um)
set -euo pipefail
cd "$(dirname "$0")/../.."
BANCO="locus_teste_$$"
ECO="locus_eco_teste_$$"
export PGUSER="${PGUSER:-postgres}"
export PGOPTIONS="-c client_min_messages=warning"
createdb "$BANCO"
trap 'dropdb --if-exists "$BANCO"; dropdb --if-exists "$ECO"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -f testes/banco/simular-supabase.sql
for arquivo in supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -f "$arquivo"
done
psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -o /dev/null -f testes/banco/testes.sql
echo "Banco: todas as migrações e testes de acesso passaram."

createdb "$ECO"
psql -q -v ON_ERROR_STOP=1 -d "$ECO" -f testes/banco/simular-supabase.sql
for arquivo in ecossistema/supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$ECO" -f "$arquivo"
done
psql -q -v ON_ERROR_STOP=1 -d "$ECO" -o /dev/null -f testes/banco/ecossistema.sql
echo "Ecossistema: todas as migrações e testes de acesso passaram."
