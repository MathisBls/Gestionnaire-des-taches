#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Gestionnaire de Tâches Linux — Lanceur
# ─────────────────────────────────────────────────────────────
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ELECTRON="$APP_DIR/node_modules/.bin/electron"

if [ ! -f "$ELECTRON" ]; then
  echo "[Gestionnaire] Dépendances manquantes. Installation..."
  cd "$APP_DIR" && npm install --silent
fi

exec "$ELECTRON" "$APP_DIR" "$@"
