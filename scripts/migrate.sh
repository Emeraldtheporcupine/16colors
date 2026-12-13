#!/bin/sh
# Apply every file in migrations/ against D1, in filename order.
# Each file is wrapped in a transaction by wrangler, and files that were
# already applied fail with "duplicate column"/"already exists" errors —
# those are skipped so this script is safe to re-run.
# Usage: sh scripts/migrate.sh --local|--remote
set -u
flag=${1:---local}

for f in migrations/*.sql; do
  out=$(npx wrangler d1 execute 16_colors "$flag" --file "$f" 2>&1)
  if [ $? -eq 0 ]; then
    echo "applied: $f"
  elif echo "$out" | grep -qiE "duplicate column|already exists"; then
    echo "skipped (already applied): $f"
  else
    echo "$out"
    echo "FAILED: $f"
    exit 1
  fi
done
