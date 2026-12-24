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

echo "==> 1/5 Kontroluji a stavím frontend (tsc + vite)..."
(cd web/frontend && npm run build)

echo "==> 2/5 Spouštím backend + E2E testy (tests/) přes $PYTHON..."
"$PYTHON" -m unittest discover -s tests -v

echo "==> 3/5 Všechny testy prošly, vytvářím commit..."
git add -A
git commit -m "$MSG"

echo "==> 4/5 Pushuji na GitHub..."
git push

echo "==> 5/5 Stavím APK a instaluji na telefon..."
(cd app && npm run apk && adb -s RFCY114KEDR install -r android/app/build/outputs/apk/debug/app-debug.apk)

echo "Hotovo: commit '$MSG' vytvořen, pushnutý a nainstalovaný na telefon."
