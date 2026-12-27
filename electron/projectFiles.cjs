'use strict';

/**
 * Project files for the desktop app. The page never touches the disk itself: it may write into the
 * default folder and to files the user picked in a dialog, nothing else.
 */
const { app, dialog, ipcMain, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');

const EXT = '.hleda.json';
const MAX_BYTES = 64 * 1024 * 1024;

const settingsFile = () => path.join(app.getPath('userData'), 'project-files.json');
let settings = null;

async function load() {
  if (settings) return settings;
  let saved = {};
  try {
    saved = JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
  } catch {
    // First start, or a damaged file: the defaults are used
  }
  settings = {
    folder: typeof saved.folder === 'string' ? saved.folder : path.join(app.getPath('documents'), 'HendeseLab EDA'),
    // Files outside the folder that the user chose in a dialog
    files: Array.isArray(saved.files) ? saved.files.filter((f) => typeof f === 'string').slice(-200) : [],
  };
  return settings;
}

async function store(patch) {
  settings = { ...(await load()), ...patch };
  await fs.mkdir(path.dirname(settingsFile()), { recursive: true });
  await fs.writeFile(settingsFile(), JSON.stringify(settings, null, 2));
}

const isProject = (file) => file.toLowerCase().endsWith('.json') || file.toLowerCase().endsWith('.hleda');

async function allowed(file) {
  const s = await load();
  const full = path.resolve(String(file));
  const inFolder = path.dirname(full) === path.resolve(s.folder);
  if (!isProject(full) || !(inFolder || s.files.includes(full))) throw new Error('Bu dosyaya erişim izni yok: ' + path.basename(full));
  return full;
}

async function allow(file) {
  const full = path.resolve(file);
  const s = await load();
  if (!s.files.includes(full)) await store({ files: [...s.files, full] });
  return full;
}

/** Writes next to the file and swaps it in, so a crash cannot leave half a project behind */
async function write(file, json) {
  if (typeof json !== 'string' || Buffer.byteLength(json) > MAX_BYTES) throw new Error('Proje dosyası çok büyük.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temp, json, 'utf8');
    await fs.rename(temp, file);
  } catch (e) {
    await fs.rm(temp, { force: true });
    throw e;
  }
  return { ref: file, label: file };
}

async function read(file) {
  const { size } = await fs.stat(file);
  if (size > MAX_BYTES) throw new Error('Proje dosyası çok büyük.');
  return fs.readFile(file, 'utf8');
}

const cleanFileName = (name) => {
  const base = String(name).replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80);
  return base || 'Proje';
};

/** The project's own file if it is already in the folder, otherwise the first free name */
async function placeFor(folder, name, uuid) {
  const base = cleanFileName(name);
  for (let n = 1; ; n++) {
    const file = path.join(folder, `${n === 1 ? base : `${base} ${n}`}${EXT}`);
    let content;
    try {
      content = await read(file);
    } catch (e) {
      if (e.code === 'ENOENT') return file;
      throw e;
    }
    try {
      if (JSON.parse(content).uuid === uuid) return file;
    } catch {
      // Not readable as a project: leave it alone
    }
  }
}

const filters = [{ name: 'HendeseLab EDA', extensions: ['json', 'hleda'] }];

function registerProjectFiles(getWindow) {
  const handle = (name, run) => ipcMain.handle(`projects:${name}`, (_e, arg) => run(arg));

  handle('folder', async () => ({ label: (await load()).folder, ready: true }));

  handle('chooseFolder', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { defaultPath: (await load()).folder, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    await store({ folder: r.filePaths[0] });
    return { label: r.filePaths[0], ready: true };
  });

  handle('showFolder', async () => {
    const { folder } = await load();
    await fs.mkdir(folder, { recursive: true });
    await shell.openPath(folder);
  });

  handle('list', async () => {
    const { folder } = await load();
    let names = [];
    try {
      names = await fs.readdir(folder);
    } catch {
      return []; // Nothing was saved yet
    }
    const out = [];
    for (const name of names.filter((n) => n.toLowerCase().endsWith(EXT))) {
      const file = path.join(folder, name);
      const st = await fs.stat(file).catch(() => null);
      if (st?.isFile()) out.push({ ref: file, label: file, modified: st.mtimeMs, size: st.size });
    }
    return out;
  });

  handle('save', async ({ ref, name, uuid, json }) => write(ref ? await allowed(ref) : await placeFor((await load()).folder, name, uuid), json));

  handle('saveAs', async ({ name, json }) => {
    const { folder } = await load();
    await fs.mkdir(folder, { recursive: true });
    const r = await dialog.showSaveDialog(getWindow(), { defaultPath: path.join(folder, cleanFileName(name) + EXT), filters });
    if (r.canceled || !r.filePath) return null;
    const file = isProject(r.filePath) ? r.filePath : r.filePath + EXT;
    return write(await allow(file), json);
  });

  handle('open', async (ref) => {
    let file;
    if (ref) file = await allowed(ref);
    else {
      const r = await dialog.showOpenDialog(getWindow(), { defaultPath: (await load()).folder, filters, properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return null;
      file = await allow(r.filePaths[0]);
    }
    return { ref: file, label: file, json: await read(file) };
  });
}

module.exports = { registerProjectFiles };
