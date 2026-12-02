#!/usr/bin/env bash
# Spins up a throwaway PostgreSQL 16 cluster, applies all migrations + seed, runs SQL assertions.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
DIR="$(mktemp -d)"; PORT=55432
"$PGBIN/initdb" -D "$DIR" -U postgres >/dev/null
"$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR" -l "$DIR/log" start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$DIR" stop >/dev/null' EXIT
PSQL=(psql -h "$DIR" -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$ROOT/scripts/supabase-stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do echo "→ $(basename "$f")"; "${PSQL[@]}" -f "$f"; done
echo "→ seed.sql"; "${PSQL[@]}" -f "$ROOT/supabase/seed.sql"
echo "→ seed-demo.sql"; "${PSQL[@]}" -f "$ROOT/supabase/seed-demo.sql"
echo "→ assertions"; "${PSQL[@]}" -f "$ROOT/scripts/test-assertions.sql"
echo "✔ database checks passed"
