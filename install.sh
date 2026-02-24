#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════
#  install.sh — Installe le Gestionnaire de Tâches Linux
#  • Crée un .desktop visible dans GNOME, KDE, XFCE, Albert, Ulauncher
#  • Crée un lien symbolique dans /usr/local/bin (optionnel)
# ═══════════════════════════════════════════════════════════════════
set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="Gestionnaire de Tâches Linux"
EXEC="$APP_DIR/gestionnaire-taches.sh"
ICON="$APP_DIR/assets/icon.png"
DESKTOP_DIR="$HOME/.local/share/applications"
DESKTOP_FILE="$DESKTOP_DIR/gestionnaire-taches-linux.desktop"

echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║      Installation — Gestionnaire de Tâches Linux     ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

# ── 1. Vérifier Node.js ──────────────────────────────────────
if ! command -v node &>/dev/null; then
  echo "✗ Node.js introuvable. Installez Node.js ≥ 18 et relancez."
  exit 1
fi
echo "✓ Node.js $(node --version)"

# ── 2. Installer les dépendances npm ─────────────────────────
echo "→ Installation des dépendances npm..."
cd "$APP_DIR"
npm install --silent
echo "✓ Dépendances installées"

# ── 3. Rendre le lanceur exécutable ──────────────────────────
chmod +x "$EXEC"
echo "✓ Lanceur rendu exécutable : $EXEC"

# ── 4. Créer le dossier .desktop si nécessaire ───────────────
mkdir -p "$DESKTOP_DIR"

# ── 5. Écrire le fichier .desktop ────────────────────────────
cat > "$DESKTOP_FILE" << EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Gestionnaire de Tâches
GenericName=Moniteur système
Comment=Gestionnaire de tâches Linux — surveiller et gérer les processus
Exec=$EXEC
Icon=$ICON
Terminal=false
Categories=System;Monitor;Utility;
Keywords=processus;process;cpu;ram;systeme;moniteur;task;manager;linux;
StartupNotify=true
StartupWMClass=gestionnaire-taches-linux
EOF

echo "✓ Fichier .desktop créé : $DESKTOP_FILE"

# ── 6. Mettre à jour la base de données des applications ─────
if command -v update-desktop-database &>/dev/null; then
  update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true
  echo "✓ Base de données des applications mise à jour"
fi

# ── 7. Lien symbolique optionnel dans /usr/local/bin ─────────
if [ -d /usr/local/bin ] && [ -w /usr/local/bin ]; then
  ln -sf "$EXEC" /usr/local/bin/gestionnaire-taches
  echo "✓ Lien symbolique créé : gestionnaire-taches"
else
  # Créer un lien dans ~/.local/bin à la place
  mkdir -p "$HOME/.local/bin"
  ln -sf "$EXEC" "$HOME/.local/bin/gestionnaire-taches"
  echo "✓ Lien symbolique créé : ~/.local/bin/gestionnaire-taches"
  # S'assurer que ~/.local/bin est dans le PATH
  if [[ ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
    echo ""
    echo "  ⚠  Ajoutez cette ligne à votre ~/.bashrc ou ~/.zshrc :"
    echo "     export PATH=\"\$HOME/.local/bin:\$PATH\""
  fi
fi

echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║  ✓  Installation terminée avec succès !              ║"
echo "║                                                      ║"
echo "║  Ouvrez votre lanceur d'apps et cherchez :           ║"
echo "║  → \"Gestionnaire de Tâches\"                         ║"
echo "║                                                      ║"
echo "║  Ou lancez depuis le terminal :                      ║"
echo "║  → gestionnaire-taches                               ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""
