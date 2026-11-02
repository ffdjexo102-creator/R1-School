"""Parse every SQL migration with pglast (PostgreSQL's real parser).

Note: pglast validates top-level SQL syntax. PL/pgSQL function *bodies* are
opaque string literals to the parser (and to PostgreSQL's own parser at CREATE
time without check_function_bodies), so body-level errors are not caught here —
those require applying the migration to a live server.
"""
import sys
from pathlib import Path

import pglast
from pglast import parse_sql

targets = sorted(Path("supabase/migrations").glob("*.sql"))
selected = [t for t in targets if t.name >= "20261031000001"]

total = 0
errors = []
for path in targets:
    sql = path.read_text(encoding="utf-8")
    try:
        stmts = parse_sql(sql)
        total += len(stmts)
        if path in selected:
            print(f"OK  {path.name}: {len(stmts)} statements")
    except Exception as exc:  # noqa: BLE001
        errors.append((path.name, str(exc)[:300]))

print(f"\nParsed {len(targets)} migration files, {total} top-level statements.")
if errors:
    print("\nSYNTAX ERRORS:")
    for name, err in errors:
        print(f"  {name}: {err}")
    sys.exit(1)
print("No syntax errors in any migration file.")
