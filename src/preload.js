const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    window: {
        minimize: () => ipcRenderer.invoke('window:minimize'),
        maximize: () => ipcRenderer.invoke('window:maximize'),
        close: () => ipcRenderer.invoke('window:close'),
        isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    },
    system: { getInfo: () => ipcRenderer.invoke('system:getInfo') },
    process: {
        list: () => ipcRenderer.invoke('process:list'),
        kill: (pid, signal) => ipcRenderer.invoke('process:kill', { pid, signal }),
        killForce: (pid) => ipcRenderer.invoke('process:killForce', { pid }),
        details: (pid) => ipcRenderer.invoke('process:details', { pid }),
    },
    network: { stats: () => ipcRenderer.invoke('network:stats') },
    disk: { io: () => ipcRenderer.invoke('disk:io') },
    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (data) => ipcRenderer.invoke('settings:set', data),
    },
});
