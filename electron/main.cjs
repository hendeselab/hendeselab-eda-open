'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const { registerProjectFiles } = require('./projectFiles.cjs');

const isDev = process.env.ELECTRON_DEV === 'true';

let mainWindow = null;
/** Names of the projects whose changes are not in a file yet */
let unsaved = [];

ipcMain.on('app:unsaved', (_e, names) => {
  unsaved = Array.isArray(names) ? names.map(String).slice(0, 100) : [];
});
registerProjectFiles(() => mainWindow);

/** Asks about unsaved projects before the window closes */
function guardClose(win) {
  let sure = false;
  let asking = false;
  win.on('close', async (event) => {
    if (sure || unsaved.length === 0) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    const shown = unsaved.slice(0, 8).map((n) => `• ${n}`).join('\n') + (unsaved.length > 8 ? '\n…' : '');
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'HendeseLab EDA',
      message: 'Kaydedilmemiş değişiklikler var. Çıkmadan önce kaydedilsin mi?\nSave your changes before closing?',
      detail: shown,
      buttons: ['Kaydet / Save', 'Kaydetme / Don’t save', 'Vazgeç / Cancel'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    if (response === 0) {
      const saved = await new Promise((resolve) => {
        ipcMain.once('app:saved-all', (_e, ok) => resolve(ok));
        win.webContents.send('app:save-all');
      });
      sure = saved;
      if (!saved) dialog.showErrorBox('HendeseLab EDA', 'Bazı projeler kaydedilemedi, pencere açık kalıyor.\nSome projects could not be saved.');
    } else if (response === 1) sure = true;
    asking = false;
    if (sure) win.close();
  });
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: 'HendeseLab EDA — Circuit Studio',
    backgroundColor: '#0B121F',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Otherwise Chromium downloads a dictionary at the first start, and net names are not words
      spellcheck: false,
    },
  });

  mainWindow = win;
  guardClose(win);
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  // Links open in the browser of the user, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    win.loadURL('http://localhost:3000');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Minimal native Windows menu bar (Alt toggles visibility; app has its own EDA ribbon)
  const menuTemplate = [
    {
      label: 'Dosya',
      submenu: [{ role: 'reload', label: 'Yenile' }, { type: 'separator' }, { role: 'quit', label: 'Çıkış' }],
    },
    {
      label: 'Düzenle',
      submenu: [
        { role: 'undo', label: 'Geri Al' },
        { role: 'redo', label: 'İleri Al' },
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        { role: 'resetZoom', label: 'Varsayılan Yakınlaştırma' },
        { role: 'zoomIn', label: 'Yakınlaştır' },
        { role: 'zoomOut', label: 'Uzaklaştır' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tam Ekran' },
        { role: 'toggleDevTools', label: 'Geliştirici Araçları' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
