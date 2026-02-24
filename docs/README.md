# 🐧 Gestionnaire de Tâches Linux

> Application de monitoring système élégante pour Linux, construite avec Electron.js

---

## 📋 Table des matières

1. [Présentation](#présentation)
2. [Fonctionnalités](#fonctionnalités)
3. [Installation](#installation)
4. [Utilisation](#utilisation)
5. [Architecture du projet](#architecture-du-projet)
6. [Signaux Linux](#signaux-linux)
7. [Raccourcis clavier](#raccourcis-clavier)
8. [FAQ](#faq)
9. [Contribuer](#contribuer)

---

## Présentation

**Gestionnaire de Tâches Linux** est une application de bureau moderne et élégante qui remplace l'absence d'un gestionnaire de tâches natif unifié sur Linux. Elle offre une interface graphique intuitive pour surveiller et gérer tous les processus en cours d'exécution sur votre système.

### Pourquoi cette application ?

Contrairement à Windows (qui a son Gestionnaire des tâches) ou macOS (qui a Activity Monitor), Linux n'intègre pas par défaut une interface graphique unifiée et moderne pour gérer les processus. Les alternatives existantes (`htop`, `top`, `ps`) sont des outils en ligne de commande puissants mais peu accessibles.

---

## Fonctionnalités

### 🖥️ Onglet Processus

| Fonctionnalité | Description |
|---|---|
| **Liste en temps réel** | Affichage de tous les processus avec mise à jour toutes les 2.5 secondes |
| **Informations détaillées** | PID, utilisateur, CPU%, RAM%, RSS, état du processus |
| **Barres visuelles** | Barres de progression couleur pour CPU et RAM |
| **Recherche instantanée** | Filtrer par nom, PID ou utilisateur |
| **Filtre utilisateur** | Voir uniquement les processus d'un utilisateur spécifique |
| **Tri par colonne** | Cliquer sur n'importe quelle colonne pour trier |
| **Icônes intelligentes** | Icônes dynamiques selon le type de processus |
| **États colorés** | Badges colorés pour chaque état (Actif, Veille, Zombie, etc.) |
| **Terminer proprement** | Envoyer SIGTERM pour une fermeture gracieuse |
| **Forcer la fermeture** | Envoyer SIGKILL pour terminer immédiatement |
| **Détails processus** | Voir les informations détaillées depuis `/proc/{pid}/status` |

### ⚡ Onglet Performances

| Fonctionnalité | Description |
|---|---|
| **Graphique CPU** | Historique 60 secondes de l'utilisation CPU |
| **Graphique RAM** | Historique 60 secondes de l'utilisation mémoire |
| **Température CPU** | Température en temps réel (si disponible) |
| **Cœurs individuels** | Charge de chaque cœur CPU séparément |
| **Décomposition RAM** | Vue visuelle de la RAM (active / cache / libre) |
| **Swap** | Utilisation de la mémoire d'échange |
| **Informations OS** | Distro, version, architecture, hostname, uptime |

### 🌐 Onglet Réseau

| Fonctionnalité | Description |
|---|---|
| **Interfaces actives** | Toutes les interfaces réseau (filaire et Wi-Fi) |
| **Adresses IPv4/IPv6** | Adresses IP actuelles |
| **Adresse MAC** | Adresse physique de chaque interface |
| **Trafic total** | Données reçues et envoyées |
| **État** | Actif / Inactif |

### 💾 Onglet Disques

| Fonctionnalité | Description |
|---|---|
| **Partitions montées** | Tous les systèmes de fichiers montés |
| **Utilisation visuelle** | Barre de progression avec alertes (jaune > 70%, rouge > 90%) |
| **Espace libre/utilisé** | Détail en format lisible (GB, MB) |
| **Type de système de fichiers** | ext4, btrfs, xfs, ntfs, etc. |

---

## Installation

### Prérequis

- **Node.js** ≥ 18.x
- **npm** ≥ 9.x
- **Système d'exploitation** : Linux (toutes distributions)

Vérifiez votre installation :
```bash
node --version  # doit afficher v18.x.x ou supérieur
npm --version   # doit afficher 9.x.x ou supérieur
```

### Étape 1 : Cloner ou télécharger le projet

```bash
# Si vous avez le code source
cd /chemin/vers/GestionnaireTask

# Ou cloner depuis Git
git clone https://github.com/votre-repo/gestionnaire-taches-linux.git
cd gestionnaire-taches-linux
```

### Étape 2 : Installer les dépendances

```bash
npm install
```

Cette commande installera :
- `electron` — Framework desktop
- `systeminformation` — Informations système détaillées
- `pidusage` — Statistiques par processus
- `chart.js` — Graphiques

### Étape 3 : Lancer l'application

```bash
npm start
```

Ou en mode développement (avec DevTools) :
```bash
npm run dev
```

---

## Utilisation

### Démarrage rapide

1. Lancez l'application avec `npm start`
2. L'onglet **Processus** s'affiche par défaut avec la liste de tous les processus
3. Cliquez sur les onglets à gauche pour naviguer entre les vues
4. Utilisez la **barre de recherche** pour filtrer rapidement

### Terminer un processus

**Méthode 1 : Via le bouton ✕ (rapide)**
1. Survolez une ligne de processus avec la souris
2. Cliquez sur le bouton rouge ✕ à droite
3. Choisissez **SIGTERM** (propre) ou **SIGKILL** (force)

**Méthode 2 : Via les détails**
1. Cliquez sur le bouton ℹ️ pour voir les détails du processus
2. Cliquez sur "Terminer le processus" dans la popup

### Comprendre les états des processus

| Badge | Signification | Que faire ? |
|---|---|---|
| 🟢 **Actif (R)** | Processus en cours d'exécution sur le CPU | Normal |
| 🔵 **Veille (S)** | En attente d'un événement (I/O, timer...) | Normal |
| 🟡 **Disque (D)** | Bloqué en attente d'I/O disque | Peut indiquer un problème disque |
| 🔴 **Zombie (Z)** | Processus mort mais non nettoyé par son parent | Peut être supprimé si persistant |
| 🟣 **Stoppé (T)** | Processus suspendu (Ctrl+Z) | Reprendre ou terminer |
| ⚫ **Idle (I)** | Thread du noyau inactif | Normal, système |

### Interpréter les colonnes

| Colonne | Description | Alert si... |
|---|---|---|
| **CPU %** | Pourcentage d'un cœur CPU utilisé | > 70% = orange, > 90% = rouge |
| **Mém. %** | Pourcentage de RAM physique utilisé | > 70% = orange |
| **RSS** | Resident Set Size = RAM réellement occupée en mémoire physique | Valeur élevée = consommation réelle |

> **Note :** La somme des CPU% peut dépasser 100% sur les systèmes multicœurs. Un processus à 200% utilise 2 cœurs complets.

---

## Architecture du projet

```
GestionnaireTask/
│
├── package.json              ← Configuration npm et Electron
│
├── src/
│   ├── main.js               ← Processus principal Electron (Node.js)
│   │                           Gère les fenêtres, IPC, et appels système
│   └── preload.js            ← Bridge sécurisé main ↔ renderer
│                               Expose l'API via contextBridge
│
├── renderer/
│   ├── index.html            ← Structure HTML de l'interface
│   ├── styles.css            ← Styles CSS (design system complet)
│   └── app.js                ← Logique JavaScript du renderer
│                               Gère l'UI, les graphiques, les événements
│
├── assets/
│   └── icon.png              ← Icône de l'application
│
└── docs/
    └── README.md             ← Cette documentation
```

### Flux de données

```
[Système Linux]
     │  ps aux, /proc, systeminformation
     ▼
[main.js] ─── IPC (invoke) ──→ [preload.js] ──→ [app.js (renderer)]
     ▲                                                     │
     └─────── IPC (handle) ───────────────────────────────┘
              kill, details, network, system
```

### Sécurité Electron

L'application suit les meilleures pratiques de sécurité Electron :
- `nodeIntegration: false` — Le renderer n'a pas accès direct à Node.js
- `contextIsolation: true` — Isolation stricte des contextes
- `contextBridge` — Seule l'API définie dans `preload.js` est exposée
- CSP (Content Security Policy) — Limites sur les ressources chargées

---

## Signaux Linux

Lorsque vous terminez un processus, vous avez deux options :

### SIGTERM (Signal 15) — Recommandé
```
Comportement : Demande poliment au processus de se terminer
Avantage     : Permet au processus de sauvegarder ses données
Inconvénient : Le processus peut ignorer ce signal
Usage        : À utiliser en premier
```

### SIGKILL (Signal 9) — Force
```
Comportement : Le noyau Linux tue immédiatement le processus
Avantage     : Toujours efficace, impossible à ignorer
Inconvénient : Aucune sauvegarde des données, risque de fichiers corrompus
Usage        : Si SIGTERM ne suffit pas
```

### Autres signaux disponibles (ligne de commande)

```bash
# Suspendre un processus (comme Ctrl+Z)
kill -SIGSTOP <PID>

# Reprendre un processus suspendu
kill -SIGCONT <PID>

# Recharger la configuration (ex: nginx)
kill -SIGHUP <PID>

# Afficher tous les signaux disponibles
kill -l
```

---

## Raccourcis clavier

| Raccourci | Action |
|---|---|
| `R` | Actualiser la liste des processus |
| `Echap` | Fermer la fenêtre modale |
| `Clic sur en-tête` | Trier par cette colonne |
| `Clic sur ligne` | Sélectionner/désélectionner un processus |

---

## Compiler en package distribuable

### AppImage (universel, recommandé)
```bash
npm run build:appimage
```
Génère un fichier `.AppImage` dans `dist/` utilisable sur toutes les distributions Linux.

### Paquet Debian/Ubuntu (.deb)
```bash
npm run build:deb
```
Installation :
```bash
sudo dpkg -i dist/gestionnaire-taches-linux_1.0.0_amd64.deb
```

### Build complet (toutes cibles)
```bash
npm run build
```

---

## FAQ

### Q: Pourquoi certains processus ne peuvent pas être tués ?

**R:** Certains processus système appartiennent à `root`. Pour les tuer, il faudrait lancer l'application avec `sudo` — ce qui est déconseillé pour des raisons de sécurité. Vous pouvez terminer ces processus manuellement :
```bash
sudo kill -9 <PID>
```

### Q: L'application n'affiche pas la température CPU ?

**R:** La lecture de température nécessite que les modules kernel `lm_sensors` soient installés :
```bash
sudo apt install lm-sensors    # Debian/Ubuntu
sudo dnf install lm_sensors    # Fedora
sudo sensors-detect            # Détection des capteurs
sensors                        # Vérification
```

### Q: Comment modifier l'intervalle de rafraîchissement ?

**R:** Dans `renderer/app.js`, modifiez la valeur `refreshMs` :
```javascript
const state = {
  refreshMs: 2500,  // Changer cette valeur (en ms)
  // ...
};
```

### Q: L'application consomme trop de ressources ?

**R:** Augmentez l'intervalle de rafraîchissement dans `app.js` :
- `2500` ms = 2.5 secondes (par défaut)
- `5000` ms = 5 secondes (économique)
- `10000` ms = 10 secondes (minimal)

### Q: Comment ajouter l'application au lanceur système ?

**R:** Créez un fichier `.desktop` :
```bash
cat > ~/.local/share/applications/gestionnaire-taches.desktop << EOF
[Desktop Entry]
Name=Gestionnaire de Tâches Linux
Comment=Moniteur de processus système
Exec=/chemin/vers/GestionnaireTask/node_modules/.bin/electron /chemin/vers/GestionnaireTask
Icon=/chemin/vers/GestionnaireTask/assets/icon.png
Terminal=false
Type=Application
Categories=System;Monitor;
EOF
```

---

## Dépendances

| Paquet | Version | Rôle |
|---|---|---|
| `electron` | ^28.0.0 | Framework desktop multi-plateforme |
| `systeminformation` | ^5.21.0 | Informations CPU, RAM, réseau, disques |
| `pidusage` | ^3.0.2 | Utilisation CPU/RAM par PID |
| `chart.js` | ^4.4.0 | Graphiques en temps réel |
| `electron-builder` | ^24.0.0 | Packaging et distribution |

---

## Contribuer

Les contributions sont les bienvenues !

```bash
# Fork & clone
git clone https://github.com/votre-username/gestionnaire-taches-linux.git

# Créer une branche
git checkout -b feature/ma-fonctionnalite

# Développer et tester
npm run dev

# Commit et push
git commit -m "feat: ajouter ma fonctionnalité"
git push origin feature/ma-fonctionnalite

# Ouvrir une Pull Request
```

---

## Licence

MIT — Libre d'utilisation, modification et distribution.

---

*Construit avec ❤️ pour la communauté Linux*
