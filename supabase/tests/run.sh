#!/usr/bin/env bash
# Runs the migration + security tests on a throwaway database.
# Usage: PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-vaadai_test}"
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -X -d "$DB" -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do
  psql -q -X -d "$DB" -v ON_ERROR_STOP=1 -f "$f"
done
# Test files share one session-independent DB; each prints PASS lines or fails.
for f in tests/0[1-9]_*_tests.sql; do
  psql -q -X -t -d "$DB" -v ON_ERROR_STOP=1 -o /dev/null -f "$f" 2>&1 \
    | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR): +//'
  test "${PIPESTATUS[0]}" -eq 0
done
