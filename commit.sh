#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
  echo "Použití: ./commit.sh \"tvoje commit message\"" >&2
  exit 1
fi

MSG="$1"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

PYTHON="python3"
if [ -x "$ROOT/.venv/bin/python" ]; then
  PYTHON="$ROOT/.venv/bin/python"
elif [ -x "$ROOT/venv/bin/python" ]; then
  PYTHON="$ROOT/venv/bin/python"
fi

echo "==> 1/3 Kontroluji a stavím frontend (tsc + vite)..."
(cd web/frontend && npm run build)

echo "==> 2/3 Spouštím backend + E2E testy (tests/) přes $PYTHON..."
"$PYTHON" -m unittest discover -s tests -v

echo "==> 3/3 Všechny testy prošly, vytvářím commit..."
git add -A
git commit -m "$MSG"
echo "Hotovo: commit '$MSG' vytvořen."
