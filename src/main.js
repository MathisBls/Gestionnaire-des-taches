const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const si = require('systeminformation');
const { exec } = require('child_process');
const os = require('os');
const fs = require('fs');

let mainWindow;
const isDev = process.argv.includes('--dev');

// ─── Config JSON persistante ───────────────────────────────────────────────────
function getConfigPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}
function readConfig() {
  try { return JSON.parse(fs.readFileSync(getConfigPath(), 'utf8')); }
  catch { return {}; }
}
function writeConfig(data) {
  try { fs.writeFileSync(getConfigPath(), JSON.stringify(data, null, 2), 'utf8'); }
  catch (e) { console.error('writeConfig:', e); }
}

ipcMain.handle('settings:get', () => readConfig());
ipcMain.handle('settings:set', (_, data) => { writeConfig(data); return true; });

// ─── Suivi réseau (pour calculer les vitesses) ─────────────────────────────────
let lastNetStats = null;
let lastNetTime = null;

// ─── Création de la fenêtre principale ────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,          // Fenêtre sans bordure native
    transparent: false,
    backgroundColor: '#0f0f1a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    icon: path.join(__dirname, '../assets/icon.png'),
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Menu minimal
  Menu.setApplicationMenu(null);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ─── IPC : contrôle de la fenêtre ─────────────────────────────────────────────
ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});
ipcMain.handle('window:close', () => { app.quit(); });
ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

// ─── IPC : informations système en temps réel ─────────────────────────────────
ipcMain.handle('system:getInfo', async () => {
  try {
    const [cpu, mem, cpuLoad, temps, battery, osInfo, disk] = await Promise.all([
      si.cpu(),
      si.mem(),
      si.currentLoad(),
      si.cpuTemperature(),
      si.battery(),
      si.osInfo(),
      si.fsSize(),
    ]);

    return {
      cpu: {
        manufacturer: cpu.manufacturer,
        brand: cpu.brand,
        cores: cpu.cores,
        physicalCores: cpu.physicalCores,
        speed: cpu.speed,
        load: Math.round(cpuLoad.currentLoad * 10) / 10,
        coresLoad: cpuLoad.cpus?.map(c => Math.round(c.load * 10) / 10) || [],
        temperature: temps.main || null,
      },
      memory: {
        total: mem.total,
        used: mem.used,
        free: mem.free,
        active: mem.active,
        available: mem.available,
        swapTotal: mem.swaptotal,
        swapUsed: mem.swapused,
        percent: Math.round((mem.used / mem.total) * 100 * 10) / 10,
      },
      os: {
        platform: osInfo.platform,
        distro: osInfo.distro,
        release: osInfo.release,
        arch: osInfo.arch,
        hostname: osInfo.hostname,
        uptime: os.uptime(),
      },
      disk: disk.map(d => ({
        fs: d.fs,
        type: d.type,
        size: d.size,
        used: d.used,
        available: d.available,
        use: d.use,
        mount: d.mount,
      })),
      battery: battery.hasBattery ? {
        percent: battery.percent,
        isCharging: battery.isCharging,
        timeRemaining: battery.timeRemaining,
      } : null,
    };
  } catch (err) {
    console.error('Erreur system:getInfo', err);
    return null;
  }
});

// ─── IPC : liste des processus ────────────────────────────────────────────────
ipcMain.handle('process:list', async () => {
  return new Promise((resolve) => {
    // Utilise ps -eo (POSIX standard) au lieu de ps aux + -o (conflit BSD/POSIX)
    // Le séparateur "|" dans le nom est remplacé pour éviter les ambiguités
    const cmd = 'ps -eo pid,ppid,user:20,%cpu,%mem,vsz,rss,stat,lstart,time,comm --no-headers --sort=-%cpu';

    exec(cmd, { maxBuffer: 1024 * 1024 * 20 }, (err, stdout, stderr) => {
      if (err) {
        console.error('[process:list] Erreur ps:', err.message, stderr);
        // Fallback : commande minimale garantie de fonctionner
        exec('ps -eo pid,user,%cpu,%mem,comm --no-headers', { maxBuffer: 1024 * 1024 * 10 }, (err2, out2) => {
          if (err2) { resolve([]); return; }
          const procs = out2.trim().split('\n').map(line => {
            const parts = line.trim().split(/\s+/);
            if (parts.length < 5) return null;
            return {
              pid: parseInt(parts[0]),
              ppid: 0,
              user: parts[1],
              cpu: parseFloat(parts[2]) || 0,
              mem: parseFloat(parts[3]) || 0,
              vsz: 0,
              rss: 0,
              stat: 'S',
              start: '--',
              time: '--',
              name: parts.slice(4).join(' '),
            };
          }).filter(p => p && !isNaN(p.pid));
          console.log(`[process:list] Fallback OK: ${procs.length} processus`);
          resolve(procs);
        });
        return;
      }

      const processes = [];
      const lines = stdout.trim().split('\n');

      for (const line of lines) {
        if (!line.trim()) continue;
        const parts = line.trim().split(/\s+/);
        // Format: pid ppid user %cpu %mem vsz rss stat lstart(5 champs) time comm
        // lstart = "Mon Feb 23 10:00:00 2026" = 5 tokens
        if (parts.length < 12) continue;

        const pid = parseInt(parts[0]);
        const ppid = parseInt(parts[1]);
        const user = parts[2];
        const cpu = parseFloat(parts[3]) || 0;
        const mem = parseFloat(parts[4]) || 0;
        const vsz = parseInt(parts[5]) || 0;
        const rss = (parseInt(parts[6]) || 0) * 1024;
        const stat = parts[7];
        // lstart a 5 tokens (ex: "Mon Feb 23 10:00:00 2026")
        const start = parts.slice(8, 13).join(' ');
        const time = parts[13] || '--';
        const name = parts.slice(14).join(' ') || 'unknown';

        if (isNaN(pid)) continue;

        processes.push({ pid, ppid, user, cpu, mem, vsz, rss, stat, start, time, name });
      }

      console.log(`[process:list] OK: ${processes.length} processus trouvés`);
      resolve(processes);
    });
  });
});

// ─── IPC : tuer un processus ──────────────────────────────────────────────────
ipcMain.handle('process:kill', async (_, { pid, signal }) => {
  const sig = signal || 'SIGTERM';
  return new Promise((resolve) => {
    exec(`kill -${sig} ${pid}`, (err) => {
      if (err) resolve({ success: false, error: err.message });
      else resolve({ success: true });
    });
  });
});

// Tuer avec sudo si nécessaire
ipcMain.handle('process:killForce', async (_, { pid }) => {
  return new Promise((resolve) => {
    exec(`kill -9 ${pid}`, (err) => {
      if (err) resolve({ success: false, error: err.message });
      else resolve({ success: true });
    });
  });
});

// ─── IPC : détails d'un processus ─────────────────────────────────────────────
ipcMain.handle('process:details', async (_, { pid }) => {
  return new Promise((resolve) => {
    exec(`cat /proc/${pid}/status 2>/dev/null && echo "---" && ls -la /proc/${pid}/fd 2>/dev/null | wc -l`, (err, stdout) => {
      if (err) { resolve(null); return; }
      const lines = stdout.split('\n');
      const info = {};
      lines.forEach(line => {
        const [key, ...vals] = line.split(':');
        if (key && vals.length) info[key.trim()] = vals.join(':').trim();
      });
      resolve(info);
    });
  });
});

// ─── IPC : réseau avec vitesses ───────────────────────────────────────────────
ipcMain.handle('network:stats', async () => {
  try {
    const now = Date.now();
    const [netStats, netInterfaces] = await Promise.all([
      si.networkStats(),
      si.networkInterfaces(),
    ]);

    let speeds = {};
    if (lastNetStats && lastNetTime) {
      const dt = (now - lastNetTime) / 1000; // secondes
      netStats.forEach(s => {
        const prev = lastNetStats.find(p => p.iface === s.iface);
        if (prev && dt > 0) {
          speeds[s.iface] = {
            rxSec: Math.max(0, (s.rx_bytes - prev.rx_bytes) / dt),
            txSec: Math.max(0, (s.tx_bytes - prev.tx_bytes) / dt),
          };
        }
      });
    }

    lastNetStats = netStats;
    lastNetTime = now;

    return { stats: netStats, interfaces: netInterfaces, speeds };
  } catch { return null; }
});

// ─── IPC : vitesses disque I/O ────────────────────────────────────────────────
let lastDiskStats = null;
let lastDiskTime = null;

ipcMain.handle('disk:io', async () => {
  try {
    const now = Date.now();
    const stats = await si.disksIO();
    let rSec = 0, wSec = 0;
    if (lastDiskStats && lastDiskTime) {
      const dt = (now - lastDiskTime) / 1000;
      if (dt > 0) {
        rSec = Math.max(0, (stats.rIO_sec ?? ((stats.rIO - lastDiskStats.rIO) / dt)));
        wSec = Math.max(0, (stats.wIO_sec ?? ((stats.wIO - lastDiskStats.wIO) / dt)));
        // En bytes
        rSec = Math.max(0, ((stats.rBytes || 0) - (lastDiskStats.rBytes || 0)) / dt);
        wSec = Math.max(0, ((stats.wBytes || 0) - (lastDiskStats.wBytes || 0)) / dt);
      }
    }
    lastDiskStats = stats;
    lastDiskTime = now;
    return { ...stats, rSec, wSec };
  } catch { return null; }
});

