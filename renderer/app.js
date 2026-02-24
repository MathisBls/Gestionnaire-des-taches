/**
 * Gestionnaire de Tâches Linux — app.js v4
 * - Settings persistés en JSON (via Electron IPC)
 * - Graphe CPU multi-cœurs coloré (comme GNOME System Monitor)
 * - Graphe réseau RX/TX en temps réel
 * - Stats disque I/O
 */
'use strict';

/* ═══════════════════ PALETTE COULEURS PAR CŒUR CPU ══ */
const CORE_COLORS = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4',
    '#3b82f6', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b',
    '#84cc16', '#14b8a6', '#6366f1', '#d946ef', '#0ea5e9', '#fb923c',
    '#a3e635', '#34d399', '#818cf8', '#f472b6', '#38bdf8', '#fbbf24',
    '#4ade80', '#c084fc',
];

/* ═══════════════════ THÈMES ══ */
const THEMES = {
    nebula: { name: 'Nebula', '--bg-base': '#0b0b16', '--bg-surface': '#12121f', '--bg-elevated': '#1a1a2e', '--bg-hover': '#1f1f35', '--accent': '#7c6ef7', '--accent-dim': '#5a4fd4', '--accent-glow': 'rgba(124,110,247,0.25)', '--text-primary': '#f0f0ff', '--text-secondary': '#9898b8', '--text-muted': '#5a5a7a', '--border': 'rgba(255,255,255,0.06)', '--border-accent': 'rgba(124,110,247,0.35)' },
    ocean: { name: 'Ocean', '--bg-base': '#e8f4fd', '--bg-surface': '#ffffff', '--bg-elevated': '#f0f9ff', '--bg-hover': '#dbeafe', '--accent': '#0ea5e9', '--accent-dim': '#0284c7', '--accent-glow': 'rgba(14,165,233,0.25)', '--text-primary': '#0c1a2e', '--text-secondary': '#334155', '--text-muted': '#94a3b8', '--border': 'rgba(0,0,0,0.08)', '--border-accent': 'rgba(14,165,233,0.4)' },
    midnight: { name: 'Midnight', '--bg-base': '#000008', '--bg-surface': '#05050f', '--bg-elevated': '#0a0a1a', '--bg-hover': '#0f0f22', '--accent': '#a78bfa', '--accent-dim': '#7c3aed', '--accent-glow': 'rgba(167,139,250,0.2)', '--text-primary': '#e2e8f0', '--text-secondary': '#94a3b8', '--text-muted': '#475569', '--border': 'rgba(255,255,255,0.04)', '--border-accent': 'rgba(167,139,250,0.3)' },
    ember: { name: 'Ember', '--bg-base': '#0f0804', '--bg-surface': '#1a100a', '--bg-elevated': '#231510', '--bg-hover': '#2c1a12', '--accent': '#f97316', '--accent-dim': '#ea580c', '--accent-glow': 'rgba(249,115,22,0.25)', '--text-primary': '#fff7ed', '--text-secondary': '#fdba74', '--text-muted': '#92400e', '--border': 'rgba(249,115,22,0.08)', '--border-accent': 'rgba(249,115,22,0.35)' },
    matrix: { name: 'Matrix', '--bg-base': '#000d00', '--bg-surface': '#001400', '--bg-elevated': '#001a00', '--bg-hover': '#002200', '--accent': '#00ff41', '--accent-dim': '#00cc33', '--accent-glow': 'rgba(0,255,65,0.2)', '--text-primary': '#b3ffb3', '--text-secondary': '#00cc33', '--text-muted': '#006600', '--border': 'rgba(0,255,65,0.08)', '--border-accent': 'rgba(0,255,65,0.3)' },
};

let settings = { theme: 'nebula', refreshMs: 2500, showKernelProcs: true, cpuAlertThreshold: 70 };

async function loadSettings() {
    try {
        const saved = await window.electronAPI.settings.get();
        settings = { ...settings, ...saved };
    } catch { }
}

async function saveSettings() {
    try { await window.electronAPI.settings.set(settings); } catch { }
}

function applyTheme(key) {
    const t = THEMES[key]; if (!t) return;
    settings.theme = key;
    const root = document.documentElement;
    Object.entries(t).forEach(([k, v]) => { if (k.startsWith('--')) root.style.setProperty(k, v); });
    // Couleurs fixes
    const light = key === 'ocean';
    root.style.setProperty('--accent-red', light ? '#dc2626' : '#ef4444');
    root.style.setProperty('--accent-green', light ? '#059669' : '#10b981');
    root.style.setProperty('--accent-amber', light ? '#d97706' : '#f59e0b');
    root.style.setProperty('--accent-blue', light ? '#2563eb' : '#3b82f6');
    root.style.setProperty('--accent-pink', '#ec4899');
    document.querySelectorAll('.theme-btn').forEach(b => b.classList.toggle('active', b.dataset.theme === key));
    saveSettings();
}

/* ═══════════════════ STATE ══ */
const state = {
    processes: [], filteredProcesses: [],
    sortKey: 'cpu', sortDir: 'desc',
    searchQuery: '', userFilter: '',
    selectedPid: null, selectedProcessName: '',
    charts: {}, rowCache: new Map(),
    isLoaded: false,
    // Historiques
    cpuHistory: Array(60).fill(0),
    ramHistory: Array(60).fill(0),
    coreHistories: [],   // tableau de tableaux pour chaque cœur
    netRxHistory: Array(60).fill(0),
    netTxHistory: Array(60).fill(0),
    diskRHistory: Array(60).fill(0),
    diskWHistory: Array(60).fill(0),
    // Stats réseau cumulatives
    netTotalRx: 0, netTotalTx: 0,
    netRxSec: 0, netTxSec: 0,
    diskTotalR: 0, diskTotalW: 0,
    diskRSec: 0, diskWSec: 0,
    currentTab: 'processes',
};

/* ═══════════════════ UTILS ══ */
function formatBytes(b, d = 1) {
    if (!b || b === 0) return '0 B';
    const k = 1024, s = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return parseFloat((b / Math.pow(k, i)).toFixed(d)) + ' ' + s[i];
}
function formatBytesPerSec(b) { return formatBytes(b) + '/s'; }
function formatUptime(sec) {
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    const p = []; if (d) p.push(d + 'j'); if (h) p.push(h + 'h'); p.push(m + 'm'); return p.join(' ');
}
function cpuColor(v) { if (v > settings.cpuAlertThreshold) return 'var(--accent-red)'; if (v > 50) return 'var(--accent-amber)'; return 'var(--accent)'; }

/* ═══════════════════ ICONS ══ */
const ICONS = {
    chrome: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><line x1="21.17" y1="8" x2="12" y2="8"/><line x1="3.95" y1="6.06" x2="8.54" y2="14"/><line x1="10.88" y1="21.94" x2="15.46" y2="14"/></svg>',
    firefox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10"/></svg>',
    bash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
    python: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2C8 2 6 4 6 7v2h6v1H4.5C3 10 2 11 2 13s1 3 2.5 3H6v2c0 3 2 4 6 4s6-1 6-4v-2h1.5C21 16 22 15 22 13s-1-3-2.5-3H18V9c0-3-2-7-6-7z"/></svg>',
    node: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/></svg>',
    docker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="10" width="3" height="3"/><rect x="7" y="10" width="3" height="3"/><rect x="12" y="10" width="3" height="3"/><rect x="7" y="5" width="3" height="3"/><rect x="12" y="5" width="3" height="3"/><path d="M22 12s-2-1-5-1c-2 0-5 2-10 2C3 13 2 12 2 12"/></svg>',
    ssh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    default: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
};
function getIcon(n) { const l = n.toLowerCase(); for (const [k, v] of Object.entries(ICONS)) { if (k !== 'default' && l.includes(k)) return v; } return ICONS.default; }
function getStateBadge(s) { return ({ S: 'Veille', R: 'Actif', D: 'Disque', Z: 'Zombie', T: 'Stoppé', I: 'Idle' })[s?.[0]] || s || '?'; }
function getStateClass(s) { return ({ S: 'state-S', R: 'state-R', D: 'state-D', Z: 'state-Z', T: 'state-T', I: 'state-I' })[s?.[0]] || 'state-I'; }

/* ═══════════════════ TITLEBAR ══ */
document.getElementById('btn-minimize').onclick = () => window.electronAPI.window.minimize();
document.getElementById('btn-maximize').onclick = () => window.electronAPI.window.maximize();
document.getElementById('btn-close').onclick = () => window.electronAPI.window.close();

/* ═══════════════════ NAVIGATION ══ */
document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
        const tab = item.dataset.tab;
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
        item.classList.add('active');
        document.getElementById('tab-' + tab).classList.add('active');
        state.currentTab = tab;
        hideContextMenu();
        if (tab === 'network') renderNetwork();
        if (tab === 'disks') renderDisks();
    });
});

/* ═══════════════════ GRAPHIQUES ══ */
const HIST_LEN = 60;

function mkLineChart(canvasId, datasets, maxY = 100) {
    const ctx = document.getElementById(canvasId).getContext('2d');
    return new Chart(ctx, {
        type: 'line',
        data: { labels: Array(HIST_LEN).fill(''), datasets },
        options: {
            responsive: true, maintainAspectRatio: false,
            animation: { duration: 300 },
            scales: {
                x: { display: false },
                y: {
                    display: true, min: 0, max: maxY,
                    ticks: { color: 'rgba(255,255,255,0.2)', font: { size: 9 }, callback: v => v + '%' },
                    grid: { color: 'rgba(255,255,255,0.04)' },
                    border: { display: false }
                },
            },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            elements: { point: { radius: 0 } },
        },
    });
}

function mkSpeedChart(canvasId) {
    const ctx = document.getElementById(canvasId).getContext('2d');
    return new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array(HIST_LEN).fill(''), datasets: [
                { label: 'RX', data: Array(HIST_LEN).fill(0), borderColor: '#06b6d4', backgroundColor: 'rgba(6,182,212,0.15)', borderWidth: 2, fill: true, tension: 0.4 },
                { label: 'TX', data: Array(HIST_LEN).fill(0), borderColor: '#f97316', backgroundColor: 'rgba(249,115,22,0.15)', borderWidth: 2, fill: true, tension: 0.4 },
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            animation: { duration: 300 },
            scales: {
                x: { display: false },
                y: {
                    display: true, min: 0,
                    ticks: { color: 'rgba(255,255,255,0.2)', font: { size: 9 }, callback: v => formatBytes(v) + '/s' },
                    grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false }
                },
            },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            elements: { point: { radius: 0 } },
        },
    });
}

function initCharts() {
    // Graphe RAM (simple)
    const c2 = document.getElementById('chart-ram').getContext('2d');
    const rg = c2.createLinearGradient(0, 0, 0, 90);
    rg.addColorStop(0, 'rgba(245,158,11,0.5)'); rg.addColorStop(1, 'rgba(245,158,11,0)');
    state.charts.ram = new Chart(c2, { type: 'line', data: { labels: Array(HIST_LEN).fill(''), datasets: [{ data: [...state.ramHistory], borderColor: '#f59e0b', backgroundColor: rg, borderWidth: 2, fill: true, tension: 0.4 }] }, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, scales: { x: { display: false }, y: { display: false, min: 0, max: 100 } }, plugins: { legend: { display: false }, tooltip: { enabled: false } }, elements: { point: { radius: 0 } } } });

    // Canal CPU multi-lignes — sera peuplé lors du premier fetch
    state.charts.cpuMulti = null;

    // Réseau
    state.charts.net = mkSpeedChart('chart-network');

    // Disque
    const diskCtx = document.getElementById('chart-disk').getContext('2d');
    state.charts.disk = new Chart(diskCtx, {
        type: 'line', data: {
            labels: Array(HIST_LEN).fill(''), datasets: [
                { label: 'Lecture', data: Array(HIST_LEN).fill(0), borderColor: '#22c55e', backgroundColor: 'rgba(34,197,94,0.15)', borderWidth: 2, fill: true, tension: 0.4 },
                { label: 'Écriture', data: Array(HIST_LEN).fill(0), borderColor: '#f43f5e', backgroundColor: 'rgba(244,63,94,0.15)', borderWidth: 2, fill: true, tension: 0.4 },
            ]
        }, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, scales: { x: { display: false }, y: { display: true, min: 0, ticks: { color: 'rgba(255,255,255,0.2)', font: { size: 9 }, callback: v => formatBytes(v) + '/s' }, grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false } } }, plugins: { legend: { display: false }, tooltip: { enabled: false } }, elements: { point: { radius: 0 } } }
    });
}

function buildCpuMultiChart(numCores) {
    if (state.charts.cpuMulti) { state.charts.cpuMulti.destroy(); }
    // Init historiques
    state.coreHistories = Array(numCores).fill(null).map(() => Array(HIST_LEN).fill(0));
    const datasets = Array(numCores).fill(null).map((_, i) => ({
        label: 'C' + i,
        data: [...state.coreHistories[i]],
        borderColor: CORE_COLORS[i % CORE_COLORS.length],
        backgroundColor: 'transparent',
        borderWidth: 1.5,
        fill: false,
        tension: 0.4,
    }));
    const ctx = document.getElementById('chart-cpu-multi').getContext('2d');
    state.charts.cpuMulti = new Chart(ctx, {
        type: 'line',
        data: { labels: Array(HIST_LEN).fill(''), datasets },
        options: {
            responsive: true, maintainAspectRatio: false, animation: { duration: 300 },
            scales: {
                x: { display: false },
                y: {
                    display: true, min: 0, max: 100,
                    ticks: { color: 'rgba(255,255,255,0.2)', font: { size: 9 }, callback: v => v + '%' },
                    grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false }
                },
            },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            elements: { point: { radius: 0 } },
        },
    });
}

/* ═══════════════════ SYSTÈME ══ */
async function fetchSystemInfo() {
    const info = await window.electronAPI.system.getInfo();
    if (!info) return;
    const { cpu, memory, os, disk } = info;

    // Sidebar
    document.getElementById('hostname-label').textContent = os.hostname || 'Linux';
    document.getElementById('uptime-label').textContent = formatUptime(os.uptime);
    const cp = cpu.load, rp = memory.percent;
    document.getElementById('sb-cpu-bar').style.width = cp + '%';
    document.getElementById('sb-cpu-val').textContent = cp + '%';
    document.getElementById('sb-ram-bar').style.width = rp + '%';
    document.getElementById('sb-ram-val').textContent = rp + '%';

    // Perf - en-tête
    document.getElementById('perf-cpu-brand').textContent = `${cpu.manufacturer} ${cpu.brand}`;
    document.getElementById('perf-cpu-info').textContent = `${cpu.manufacturer} ${cpu.brand}`;
    document.getElementById('perf-cpu-avg').textContent = cp + '%';
    document.getElementById('perf-cores').textContent = `${cpu.physicalCores}P / ${cpu.cores}L`;
    document.getElementById('perf-speed').textContent = cpu.speed + ' GHz';
    document.getElementById('perf-temp').textContent = cpu.temperature ? cpu.temperature + '°C' : 'N/A';

    // Graphe CPU multi-cœurs
    if (cpu.coresLoad.length > 0) {
        if (!state.charts.cpuMulti || state.coreHistories.length !== cpu.coresLoad.length) {
            buildCpuMultiChart(cpu.coresLoad.length);
            renderCpuLegend(cpu.coresLoad);
        }
        // Mettre à jour les historiques
        cpu.coresLoad.forEach((load, i) => {
            state.coreHistories[i].push(load);
            state.coreHistories[i].shift();
            state.charts.cpuMulti.data.datasets[i].data = [...state.coreHistories[i]];
            // Mettre à jour la légende
            const lv = document.getElementById('core-legend-val-' + i);
            if (lv) lv.textContent = load.toFixed(1) + '%';
        });
        state.charts.cpuMulti.update('none');
    }

    // Globale CPU history (pour la barre sidebar)
    state.cpuHistory.push(cp); state.cpuHistory.shift();

    // RAM
    state.ramHistory.push(rp); state.ramHistory.shift();
    state.charts.ram.data.datasets[0].data = [...state.ramHistory];
    state.charts.ram.update('none');

    document.getElementById('perf-mem-total').textContent = formatBytes(memory.total);
    document.getElementById('perf-mem-load').textContent = rp + '%';
    document.getElementById('perf-mem-used').textContent = formatBytes(memory.used);
    document.getElementById('perf-mem-avail').textContent = formatBytes(memory.available);
    document.getElementById('perf-mem-cache').textContent = formatBytes(memory.total - memory.active - memory.free);
    document.getElementById('perf-swap').textContent = memory.swapTotal > 0
        ? `${formatBytes(memory.swapUsed)} / ${formatBytes(memory.swapTotal)}` : 'N/A';

    // Breakdown RAM
    const t = memory.total, aW = (memory.active / t * 100).toFixed(1), bW = ((memory.used - memory.active) / t * 100).toFixed(1), fW = (memory.free / t * 100).toFixed(1);
    document.getElementById('mem-breakdown').innerHTML = `<div class="mem-seg" style="width:${aW}%;background:var(--accent-amber)" title="Active ${formatBytes(memory.active)}"></div><div class="mem-seg" style="width:${bW}%;background:var(--accent);opacity:.5" title="Cache ${formatBytes(memory.used - memory.active)}"></div><div class="mem-seg" style="width:${fW}%;background:rgba(255,255,255,.06)" title="Libre ${formatBytes(memory.free)}"></div>`;

    // OS info
    document.getElementById('os-info-grid').innerHTML = [
        { k: 'Distro', v: os.distro }, { k: 'Version', v: os.release }, { k: 'Arch', v: os.arch },
        { k: 'Hôte', v: os.hostname }, { k: 'Uptime', v: formatUptime(os.uptime) },
        { k: 'Cœurs', v: `${cpu.physicalCores}P / ${cpu.cores}L` }, { k: 'RAM', v: formatBytes(memory.total) },
        { k: 'Swap', v: memory.swapTotal > 0 ? formatBytes(memory.swapTotal) : 'Désactivé' },
    ].map(({ k, v }) => `<div class="os-info-item"><span class="os-info-key">${k}</span><span class="os-info-val">${v || 'N/A'}</span></div>`).join('');

    if (state.currentTab === 'disks') renderDisksData(disk);
}

function renderCpuLegend(coresLoad) {
    const grid = document.getElementById('cpu-cores-legend');
    if (!grid) return;
    grid.innerHTML = coresLoad.map((load, i) => `
    <div class="core-legend-item">
      <span class="core-legend-dot" style="background:${CORE_COLORS[i % CORE_COLORS.length]}"></span>
      <span class="core-legend-name">CPU${i + 1}</span>
      <span class="core-legend-val" id="core-legend-val-${i}">${load.toFixed(1)}%</span>
    </div>`).join('');
}

// Stats réseau (appelé cycliquement)
async function fetchNetworkStats() {
    const data = await window.electronAPI.network.stats();
    if (!data) return;
    const { stats, speeds } = data;

    // Sommer toutes les interfaces
    let rxSec = 0, txSec = 0, totalRx = 0, totalTx = 0;
    (stats || []).forEach(s => {
        totalRx += s.rx_bytes || 0;
        totalTx += s.tx_bytes || 0;
        if (speeds?.[s.iface]) { rxSec += speeds[s.iface].rxSec; txSec += speeds[s.iface].txSec; }
    });
    state.netRxSec = rxSec; state.netTxSec = txSec;
    state.netTotalRx = totalRx; state.netTotalTx = totalTx;

    // Historiques vitesse
    state.netRxHistory.push(rxSec); state.netRxHistory.shift();
    state.netTxHistory.push(txSec); state.netTxHistory.shift();

    // Graphe réseau
    if (state.charts.net) {
        state.charts.net.data.datasets[0].data = [...state.netRxHistory];
        state.charts.net.data.datasets[1].data = [...state.netTxHistory];
        // Adapter le max de l'axe Y — plancher à 10 Ko/s pour avoir une ligne visible
        const maxVal = Math.max(...state.netRxHistory, ...state.netTxHistory);
        state.charts.net.options.scales.y.max = Math.max(maxVal * 1.2, 10240);
        state.charts.net.update('none');
    }

    // Stats texte
    const rx = document.getElementById('net-rx-speed'); if (rx) rx.textContent = formatBytesPerSec(rxSec);
    const tx = document.getElementById('net-tx-speed'); if (tx) tx.textContent = formatBytesPerSec(txSec);
    const tr = document.getElementById('net-total-rx'); if (tr) tr.textContent = formatBytes(totalRx);
    const tt = document.getElementById('net-total-tx'); if (tt) tt.textContent = formatBytes(totalTx);

    if (state.currentTab === 'network') renderNetworkCards(data);
}

// Stats disque I/O
async function fetchDiskIO() {
    const io = await window.electronAPI.disk.io();
    if (!io) return;
    state.diskRSec = io.rSec || 0; state.diskWSec = io.wSec || 0;
    state.diskTotalR = io.rBytes || 0; state.diskTotalW = io.wBytes || 0;

    state.diskRHistory.push(state.diskRSec); state.diskRHistory.shift();
    state.diskWHistory.push(state.diskWSec); state.diskWHistory.shift();

    if (state.charts.disk) {
        state.charts.disk.data.datasets[0].data = [...state.diskRHistory];
        state.charts.disk.data.datasets[1].data = [...state.diskWHistory];
        // Plancher à 10 Ko/s pour avoir une ligne plate visible au démarrage
        const maxD = Math.max(...state.diskRHistory, ...state.diskWHistory);
        state.charts.disk.options.scales.y.max = Math.max(maxD * 1.2, 10240);
        state.charts.disk.update('none');
    }

    const dr = document.getElementById('disk-read-speed'); if (dr) dr.textContent = formatBytesPerSec(state.diskRSec);
    const dw = document.getElementById('disk-write-speed'); if (dw) dw.textContent = formatBytesPerSec(state.diskWSec);
    const dtr = document.getElementById('disk-total-read'); if (dtr) dtr.textContent = formatBytes(state.diskTotalR);
    const dtw = document.getElementById('disk-total-write'); if (dtw) dtw.textContent = formatBytes(state.diskTotalW);
}

/* ═══════════════════ PROCESSUS ══ */
async function fetchProcesses() {
    const procs = await window.electronAPI.process.list();
    if (!procs || procs.length === 0) return;
    state.processes = procs;
    applyFilters();
    populateUserFilter();
    if (!state.isLoaded) { state.isLoaded = true; document.getElementById('empty-placeholder').classList.add('hidden'); }
}

function populateUserFilter() {
    const sel = document.getElementById('user-filter'), cur = sel.value;
    sel.innerHTML = '<option value="">Tous les utilisateurs</option>';
    [...new Set(state.processes.map(p => p.user))].sort().forEach(u => { const o = document.createElement('option'); o.value = u; o.textContent = u; if (u === cur) o.selected = true; sel.appendChild(o); });
}

function applyFilters() {
    let list = [...state.processes];
    if (!settings.showKernelProcs) list = list.filter(p => p.user !== 'root' || p.cpu > 0 || p.mem > 0);
    if (state.searchQuery) { const q = state.searchQuery.toLowerCase(); list = list.filter(p => p.name.toLowerCase().includes(q) || String(p.pid).includes(q) || p.user.toLowerCase().includes(q)); }
    if (state.userFilter) list = list.filter(p => p.user === state.userFilter);
    list.sort((a, b) => { let va = a[state.sortKey], vb = b[state.sortKey]; if (typeof va === 'string') { va = va.toLowerCase(); vb = vb.toLowerCase(); } if (va < vb) return state.sortDir === 'asc' ? -1 : 1; if (va > vb) return state.sortDir === 'asc' ? 1 : -1; return 0; });
    state.filteredProcesses = list;
    renderProcessTable();
    document.getElementById('proc-count').textContent = `${list.length} processus · ${state.processes.length} total`;
}

function renderProcessTable() {
    const tbody = document.getElementById('process-tbody');
    const ph = document.getElementById('empty-placeholder');
    if (state.filteredProcesses.length === 0 && state.isLoaded) { ph.classList.remove('hidden'); } else { ph.classList.add('hidden'); }
    const seenPids = new Set();
    state.filteredProcesses.forEach(proc => {
        seenPids.add(proc.pid);
        if (state.rowCache.has(proc.pid)) updateRow(state.rowCache.get(proc.pid), proc);
        else { const tr = createRow(proc); state.rowCache.set(proc.pid, tr); tbody.appendChild(tr); }
    });
    state.rowCache.forEach((tr, pid) => {
        if (!seenPids.has(pid)) { tr.classList.add('row-exit'); setTimeout(() => { if (tr.parentNode) tr.remove(); state.rowCache.delete(pid); }, 250); }
    });
    state.filteredProcesses.forEach(proc => { const tr = state.rowCache.get(proc.pid); if (tr && !tr.classList.contains('row-exit')) tbody.appendChild(tr); });
}

function createRow(proc) {
    const tr = document.createElement('tr'); tr.dataset.pid = proc.pid;
    tr.innerHTML = buildRowHTML(proc); bindRowEvents(tr, proc.pid, proc.name); return tr;
}

function updateRow(tr, proc) {
    const q = s => tr.querySelector(s);
    const cf = q('.bar-cpu-fill'), cv = q('.cpu-val'), mf = q('.bar-mem-fill'), mv = q('.mem-val'), bd = q('.state-badge');
    if (cf) { cf.style.width = Math.min(proc.cpu, 100) + '%'; cf.style.background = cpuColor(proc.cpu); }
    if (cv) { cv.textContent = proc.cpu.toFixed(1); cv.style.color = cpuColor(proc.cpu); }
    if (mf) { const mh = proc.mem > 70; mf.style.width = Math.min(proc.mem, 100) + '%'; mf.style.background = mh ? 'var(--accent-red)' : 'var(--accent-amber)'; }
    if (mv) { const mh = proc.mem > 70; mv.textContent = proc.mem.toFixed(1); mv.style.color = mh ? 'var(--accent-red)' : 'var(--accent-amber)'; }
    if (bd) { bd.className = `state-badge ${getStateClass(proc.stat)}`; bd.textContent = getStateBadge(proc.stat); }
}

function buildRowHTML(proc) {
    const cb = Math.min(proc.cpu, 100), mb = Math.min(proc.mem, 100), mh = proc.mem > 70;
    return `<td><div class="cell-name"><div class="process-icon">${getIcon(proc.name)}</div><span class="process-name" title="${proc.name}">${proc.name}</span></div></td>
    <td><span class="cell-pid">${proc.pid}</span></td>
    <td><span class="text-muted">${proc.user}</span></td>
    <td><div class="cell-bar"><div class="inline-bar-track"><div class="inline-bar-fill bar-cpu-fill" style="width:${cb}%;background:${cpuColor(proc.cpu)}"></div></div><span class="cell-val cpu-val" style="color:${cpuColor(proc.cpu)}">${proc.cpu.toFixed(1)}</span></div></td>
    <td><div class="cell-bar"><div class="inline-bar-track"><div class="inline-bar-fill bar-mem-fill" style="width:${mb}%;background:${mh ? 'var(--accent-red)' : 'var(--accent-amber)'}"></div></div><span class="cell-val mem-val" style="color:${mh ? 'var(--accent-red)' : 'var(--accent-amber)'}">${proc.mem.toFixed(1)}</span></div></td>
    <td><span class="mono text-muted" style="font-size:11px">${formatBytes(proc.rss)}</span></td>
    <td><span class="state-badge ${getStateClass(proc.stat)}">${getStateBadge(proc.stat)}</span></td>
    <td><div class="cell-actions">
      <button class="action-btn btn-info" data-action="info" title="Détails"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></button>
      <button class="action-btn" data-action="kill" title="Terminer"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
    </div></td>`;
}

function bindRowEvents(tr, pid, name) {
    tr.addEventListener('click', e => {
        if (e.target.closest('.action-btn')) return;
        document.querySelectorAll('#process-tbody tr').forEach(r => r.classList.remove('selected'));
        state.selectedPid = pid; state.selectedProcessName = name; tr.classList.add('selected'); hideContextMenu();
    });
    tr.addEventListener('contextmenu', e => {
        e.preventDefault(); e.stopPropagation();
        const p = state.processes.find(x => x.pid === pid) || { pid, name };
        state.selectedPid = p.pid; state.selectedProcessName = p.name;
        showContextMenu(e.clientX, e.clientY, p);
    });
    tr.querySelectorAll('.action-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation(); const p = state.processes.find(x => x.pid === pid) || { pid, name };
            if (btn.dataset.action === 'kill') openKillModal(p.pid, p.name);
            if (btn.dataset.action === 'info') showProcessInfo(p.pid, p.name);
        });
    });
}

/* ═══════════════════ CONTEXT MENU ══ */
const ctxMenu = document.getElementById('context-menu');
function showContextMenu(x, y, proc) {
    document.getElementById('ctx-proc-icon').innerHTML = getIcon(proc.name);
    document.getElementById('ctx-proc-name').textContent = proc.name;
    document.getElementById('ctx-proc-pid').textContent = 'PID ' + proc.pid;
    ctxMenu.classList.remove('hidden');
    ctxMenu.style.left = Math.min(x, window.innerWidth - ctxMenu.offsetWidth - 8) + 'px';
    ctxMenu.style.top = Math.min(y, window.innerHeight - ctxMenu.offsetHeight - 8) + 'px';
}
function hideContextMenu() { ctxMenu.classList.add('hidden'); }
document.addEventListener('click', hideContextMenu);
document.addEventListener('scroll', hideContextMenu, true);

async function sendSignal(sig, isKill = false) {
    hideContextMenu();
    const res = isKill ? await window.electronAPI.process.killForce(state.selectedPid) : await window.electronAPI.process.kill(state.selectedPid, sig);
    showToast(res.success ? `Signal ${sig} → ${state.selectedProcessName}` : `Erreur : ${res.error}`, res.success ? 'success' : 'error');
    if (res.success) setTimeout(fetchProcesses, 600);
}

document.getElementById('ctx-details').onclick = () => { hideContextMenu(); showProcessInfo(state.selectedPid, state.selectedProcessName); };
document.getElementById('ctx-sigterm').onclick = () => sendSignal('SIGTERM');
document.getElementById('ctx-sigkill').onclick = () => sendSignal('SIGKILL', true);
document.getElementById('ctx-sigstop').onclick = () => sendSignal('SIGSTOP');
document.getElementById('ctx-sigcont').onclick = () => sendSignal('SIGCONT');

/* ═══════════════════ MODAL ══ */
const W_ICON = `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--accent-amber)" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

function openKillModal(pid, name) {
    state.selectedPid = pid; state.selectedProcessName = name;
    document.getElementById('modal-body').textContent = `Terminer "${name}" (PID ${pid}) ?`;
    document.getElementById('modal-process-info').innerHTML = '';
    document.getElementById('modal-overlay').classList.remove('hidden');
}
document.getElementById('modal-cancel').onclick = () => document.getElementById('modal-overlay').classList.add('hidden');
document.getElementById('modal-overlay').onclick = e => { if (e.target === document.getElementById('modal-overlay')) document.getElementById('modal-overlay').classList.add('hidden'); };
document.getElementById('modal-sigterm').onclick = async () => { document.getElementById('modal-overlay').classList.add('hidden'); await sendSignal('SIGTERM'); };
document.getElementById('modal-sigkill').onclick = async () => { document.getElementById('modal-overlay').classList.add('hidden'); await sendSignal('SIGKILL', true); };

async function showProcessInfo(pid, name) {
    const d = await window.electronAPI.process.details(pid);
    const keys = ['Name', 'State', 'Pid', 'PPid', 'VmRSS', 'VmSize', 'Threads', 'VmPeak', 'VmSwap'];
    const grid = d ? keys.filter(k => d[k]).map(k => `<div class="detail-row"><span>${k}</span><strong>${d[k]}</strong></div>`).join('') : '<span style="color:var(--text-muted)">Détails indisponibles</span>';
    document.getElementById('modal-icon').innerHTML = `<div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:var(--bg-surface);border:1px solid var(--border);border-radius:10px;color:var(--accent)">${getIcon(name)}</div>`;
    document.getElementById('modal-title').textContent = name;
    document.getElementById('modal-body').innerHTML = `<div class="detail-grid">${grid}</div>`;
    document.getElementById('modal-process-info').innerHTML = '';
    const ac = document.getElementById('modal-actions');
    ac.innerHTML = `<button class="btn btn-ghost" id="mi-close">Fermer</button><button class="btn btn-danger" id="mi-kill">Terminer</button>`;
    document.getElementById('mi-close').onclick = () => { document.getElementById('modal-overlay').classList.add('hidden'); restoreModal(); };
    document.getElementById('mi-kill').onclick = () => { document.getElementById('modal-overlay').classList.add('hidden'); restoreModal(); openKillModal(pid, name); };
    document.getElementById('modal-overlay').classList.remove('hidden');
}

function restoreModal() {
    document.getElementById('modal-icon').innerHTML = W_ICON;
    document.getElementById('modal-title').textContent = 'Terminer le processus';
    document.getElementById('modal-body').textContent = 'Voulez-vous terminer ce processus ?';
    document.getElementById('modal-actions').innerHTML = `
    <button id="modal-cancel" class="btn btn-ghost">Annuler</button>
    <button id="modal-sigterm" class="btn btn-warning"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>SIGTERM</button>
    <button id="modal-sigkill" class="btn btn-danger"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>SIGKILL</button>`;
    document.getElementById('modal-cancel').onclick = () => document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-sigterm').onclick = async () => { document.getElementById('modal-overlay').classList.add('hidden'); await sendSignal('SIGTERM'); };
    document.getElementById('modal-sigkill').onclick = async () => { document.getElementById('modal-overlay').classList.add('hidden'); await sendSignal('SIGKILL', true); };
}

/* ═══════════════════ RÉSEAU (onglet) ══ */
async function renderNetwork() {
    const data = await window.electronAPI.network.stats();
    if (!data) return;
    renderNetworkCards(data);
}

function renderNetworkCards(data) {
    const c = document.getElementById('network-interface-cards');
    if (!c) return;
    const ifaces = (data.interfaces || []).filter(i => !i.internal);
    if (!ifaces.length) { c.innerHTML = '<div class="loading-placeholder">Aucune interface</div>'; return; }
    const wifiSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`;
    const ethSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="8" width="20" height="8" rx="2"/><line x1="6" y1="8" x2="6" y2="16"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="18" y1="8" x2="18" y2="16"/></svg>`;
    c.innerHTML = ifaces.map(i => {
        const st = (data.stats || []).find(s => s.iface === i.iface) || {};
        const up = i.operstate === 'up';
        const sp = data.speeds?.[i.iface] || { rxSec: 0, txSec: 0 };
        const ico = (i.type === 'wireless' || i.iface?.startsWith('wl')) ? wifiSvg : ethSvg;
        return `<div class="net-card">
      <div class="net-card-header"><div class="net-card-icon">${ico}</div>
        <div><div class="net-card-name">${i.iface}</div><div class="net-card-type">${i.type || 'ethernet'}</div></div>
        <span class="net-badge ${up ? 'up' : 'down'}">${up ? '● Actif' : '○ Inactif'}</span>
      </div>
      <div class="net-info-grid">
        <div class="net-info-item"><div class="net-info-key">IPv4</div><div class="net-info-val">${i.ip4 || 'N/A'}</div></div>
        <div class="net-info-item"><div class="net-info-key">MAC</div><div class="net-info-val">${i.mac || 'N/A'}</div></div>
        <div class="net-info-item"><div class="net-info-key">Vitesse nom.</div><div class="net-info-val">${i.speed ? i.speed + ' Mbps' : 'N/A'}</div></div>
        <div class="net-info-item"><div class="net-info-key">IPv6</div><div class="net-info-val">${i.ip6 ? i.ip6.substring(0, 16) + '…' : 'N/A'}</div></div>
      </div>
      <div class="net-traffic">
        <div class="net-traffic-item"><div class="net-traffic-label traffic-rx">▼ Réception</div><div class="net-traffic-val traffic-rx">${formatBytesPerSec(sp.rxSec)}</div><div style="font-size:10px;color:var(--text-muted)">Total: ${formatBytes(st.rx_bytes || 0)}</div></div>
        <div class="net-traffic-item"><div class="net-traffic-label traffic-tx">▲ Envoi</div><div class="net-traffic-val traffic-tx">${formatBytesPerSec(sp.txSec)}</div><div style="font-size:10px;color:var(--text-muted)">Total: ${formatBytes(st.tx_bytes || 0)}</div></div>
      </div>
    </div>`;
    }).join('');
}

/* ═══════════════════ DISQUES ══ */
async function renderDisks() {
    const info = await window.electronAPI.system.getInfo();
    if (info?.disk) renderDisksData(info.disk);
}
function renderDisksData(disks) {
    const c = document.getElementById('disk-cards');
    const list = disks.filter(d => d.size > 0 && !d.fs.startsWith('tmpfs') && !d.fs.startsWith('udev'));
    if (!list.length) { c.innerHTML = '<div class="loading-placeholder">Aucun disque</div>'; return; }
    const dico = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`;
    c.innerHTML = list.map(d => {
        const p = Math.round(d.use) || 0, cl = p > 90 ? 'var(--accent-red)' : p > 70 ? 'var(--accent-amber)' : 'var(--accent-green)';
        return `<div class="disk-card">
      <div class="disk-card-header"><div class="disk-card-icon">${dico}</div><div><div class="disk-card-name">${d.fs}</div><div class="disk-card-mount">${d.mount}</div></div><span class="net-badge" style="margin-left:auto">${d.type || 'ext4'}</span></div>
      <div class="disk-usage-bar-track"><div class="disk-usage-bar-fill" style="width:${p}%;background:${cl}"></div></div>
      <div class="disk-usage-labels"><span>${formatBytes(d.used)} utilisés</span><span style="color:${cl};font-weight:700">${p}%</span><span>${formatBytes(d.available)} libres</span></div>
      <div class="disk-info-grid">
        <div class="disk-info-item"><div class="disk-info-key">Total</div><div class="disk-info-val">${formatBytes(d.size)}</div></div>
        <div class="disk-info-item"><div class="disk-info-key">Utilisé</div><div class="disk-info-val" style="color:${cl}">${formatBytes(d.used)}</div></div>
        <div class="disk-info-item"><div class="disk-info-key">Libre</div><div class="disk-info-val" style="color:var(--accent-green)">${formatBytes(d.available)}</div></div>
      </div>
    </div>`;
    }).join('');
}

/* ═══════════════════ SETTINGS ══ */
function initSettings() {
    document.querySelectorAll('.theme-btn').forEach(btn => btn.addEventListener('click', () => applyTheme(btn.dataset.theme)));
    const slider = document.getElementById('refresh-slider'), slv = document.getElementById('refresh-val');
    slider.value = settings.refreshMs; slv.textContent = (settings.refreshMs / 1000).toFixed(1) + 's';
    slider.addEventListener('input', () => { settings.refreshMs = parseInt(slider.value); slv.textContent = (settings.refreshMs / 1000).toFixed(1) + 's'; saveSettings(); });
    const kt = document.getElementById('toggle-kernel');
    kt.checked = settings.showKernelProcs;
    kt.addEventListener('change', () => { settings.showKernelProcs = kt.checked; saveSettings(); applyFilters(); });
    const ct = document.getElementById('cpu-threshold'), ctv = document.getElementById('cpu-threshold-val');
    ct.value = settings.cpuAlertThreshold; ctv.textContent = settings.cpuAlertThreshold + '%';
    ct.addEventListener('input', () => { settings.cpuAlertThreshold = parseInt(ct.value); ctv.textContent = settings.cpuAlertThreshold + '%'; saveSettings(); });
}

/* ═══════════════════ TOAST ══ */
function showToast(msg, type = 'info') {
    const icons = { success: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-green)" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`, error: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-red)" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`, info: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>` };
    const t = document.createElement('div'); t.className = `toast toast-${type}`;
    t.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span>${msg}</span>`;
    document.getElementById('toast-container').appendChild(t);
    setTimeout(() => { t.classList.add('toast-fade'); t.addEventListener('animationend', () => t.remove()); }, 3000);
}

/* ═══════════════════ CONTRÔLES ══ */
const si = document.getElementById('search-input'), sc = document.getElementById('search-clear');
si.addEventListener('input', () => { state.searchQuery = si.value.trim(); sc.style.opacity = state.searchQuery ? '1' : '0'; applyFilters(); });
sc.addEventListener('click', () => { si.value = ''; state.searchQuery = ''; sc.style.opacity = '0'; applyFilters(); });
sc.style.opacity = '0';
document.getElementById('user-filter').addEventListener('change', e => { state.userFilter = e.target.value; applyFilters(); });
document.getElementById('btn-refresh').addEventListener('click', () => { fetchProcesses(); showToast('Actualisation forcée', 'info'); });
document.querySelectorAll('.col-sortable').forEach(th => {
    th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc'; else { state.sortKey = k; state.sortDir = 'desc'; }
        document.querySelectorAll('.col-sortable').forEach(t => { t.classList.remove('active-sort'); t.querySelector('.sort-arrow').textContent = '↕'; });
        th.classList.add('active-sort'); th.querySelector('.sort-arrow').textContent = state.sortDir === 'asc' ? '↑' : '↓';
        applyFilters();
    });
});
document.addEventListener('keydown', e => {
    if (e.key === 'r' && !e.ctrlKey && document.activeElement.tagName !== 'INPUT') fetchProcesses();
    if (e.key === 'Escape') { document.getElementById('modal-overlay').classList.add('hidden'); hideContextMenu(); }
});

/* ═══════════════════ BOUCLE ══ */
async function refreshLoop() {
    await Promise.all([fetchProcesses(), fetchSystemInfo(), fetchNetworkStats(), fetchDiskIO()]);
}

/* ═══════════════════ INIT ══ */
(async function init() {
    await loadSettings();
    applyTheme(settings.theme);
    initCharts();
    initSettings();
    await refreshLoop();
    setInterval(refreshLoop, settings.refreshMs);
})();
