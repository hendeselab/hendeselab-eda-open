'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (arg) => ipcRenderer.invoke(`projects:${name}`, arg);

contextBridge.exposeInMainWorld('hendeseDesktop', {
  isElectron: true,
  platform: process.platform,
  versions: {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node,
  },
  projects: {
    folder: call('folder'),
    chooseFolder: call('chooseFolder'),
    showFolder: call('showFolder'),
    list: call('list'),
    save: call('save'),
    saveAs: call('saveAs'),
    open: call('open'),
  },
  setUnsaved: (names) => ipcRenderer.send('app:unsaved', names),
  onSaveAll: (run) => {
    const listener = async () => {
      let ok = false;
      try {
        ok = (await run()) === true;
      } catch {
        ok = false;
      }
      ipcRenderer.send('app:saved-all', ok);
    };
    ipcRenderer.on('app:save-all', listener);
    return () => ipcRenderer.removeListener('app:save-all', listener);
  },
});
