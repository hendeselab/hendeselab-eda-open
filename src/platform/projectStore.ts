/**
 * Writes and reads project files. Three ways, one interface:
 *  - desktop: files in a folder of the computer, through the Electron main process
 *  - folder:  the same in browsers that let a page use a folder (Chrome, Edge)
 *  - download: other browsers; saving downloads a file, opening asks for one
 */
import { PROJECT_FILE_EXT, freeName, projectFileName } from '../core/projectFiles';

export interface StoredFile {
  ref: string;
  label: string;
}
export interface ListedFile extends StoredFile {
  modified: number;
  size: number;
}
export interface OpenedFile extends Partial<StoredFile> {
  json: string;
}
export interface FolderInfo {
  label: string;
  /** False when the browser asks for permission again at the next use */
  ready: boolean;
}

export interface ProjectStore {
  kind: 'desktop' | 'folder' | 'download';
  folder(): Promise<FolderInfo | null>;
  /** Lets the user pick the default folder; null when the user closed the dialog */
  chooseFolder(): Promise<FolderInfo | null>;
  /** Opens the folder in the file manager, where that is possible */
  showFolder?: () => Promise<void>;
  list(): Promise<ListedFile[]>;
  /** Writes to `ref`, or to a new file in the default folder; null when the user backed out */
  save(file: { ref?: string; name: string; uuid: string; json: string }): Promise<StoredFile | null>;
  saveAs(file: { name: string; json: string }): Promise<StoredFile | null>;
  /** Without `ref` the user picks a file */
  open(ref?: string): Promise<OpenedFile | null>;
}

/** What electron/preload.cjs offers */
export interface DesktopApi {
  isElectron: true;
  projects: {
    folder(): Promise<FolderInfo>;
    chooseFolder(): Promise<FolderInfo | null>;
    showFolder(): Promise<void>;
    list(): Promise<ListedFile[]>;
    save(file: { ref?: string; name: string; uuid: string; json: string }): Promise<StoredFile>;
    saveAs(file: { name: string; json: string }): Promise<StoredFile | null>;
    open(ref?: string): Promise<OpenedFile | null>;
  };
  /** Projects with changes that are not in a file yet; asked about when the window closes */
  setUnsaved(names: string[]): void;
  /** The window closes and the user chose to save: save everything, then answer whether it worked */
  onSaveAll(run: () => Promise<boolean>): () => void;
}

interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
interface FolderHandle {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  values(): AsyncIterable<FileHandle & { kind: string }>;
  queryPermission(o: { mode: string }): Promise<string>;
  requestPermission(o: { mode: string }): Promise<string>;
}
interface PickerWindow {
  hendeseDesktop?: DesktopApi;
  showDirectoryPicker?: (o: object) => Promise<FolderHandle>;
  showSaveFilePicker?: (o: object) => Promise<FileHandle>;
  showOpenFilePicker?: (o: object) => Promise<FileHandle[]>;
}
const win = () => window as unknown as PickerWindow;

export const desktopApi = (): DesktopApi | undefined => win().hendeseDesktop;

/** Closing a picker is an answer, not an error */
async function orNull<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

// Handles survive a restart only in IndexedDB
const DB = 'hendeselab-eda-files';
function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('handles', mode);
      const req = run(tx.objectStore('handles'));
      tx.oncomplete = () => {
        open.result.close();
        resolve(req.result);
      };
      tx.onerror = () => {
        open.result.close();
        reject(tx.error);
      };
    };
  });
}

const TYPES = [{ description: 'HendeseLab EDA', accept: { 'application/json': ['.json'] } }];
const uuidIn = (json: string): string | undefined => {
  try {
    return (JSON.parse(json) as { uuid?: string }).uuid;
  } catch {
    return undefined;
  }
};

function folderStore(w: PickerWindow): ProjectStore {
  const RW = { mode: 'readwrite' };
  const current = () => db<FolderHandle | undefined>('readonly', (s) => s.get('folder')).catch(() => undefined);
  const granted = async (h: FolderHandle) => (await h.queryPermission(RW)) === 'granted' || (await h.requestPermission(RW)) === 'granted';
  const choose = async (): Promise<FolderHandle | null> => {
    const h = await orNull(() => w.showDirectoryPicker!({ id: 'projects', startIn: 'documents', ...RW }));
    if (h) await db('readwrite', (s) => s.put(h, 'folder'));
    return h;
  };
  const write = async (h: FileHandle, json: string) => {
    // The old content stays until close() has written everything
    const out = await h.createWritable();
    await out.write(json);
    await out.close();
  };
  const single = (ref: string) => db<FileHandle | undefined>('readonly', (s) => s.get(ref));

  return {
    kind: 'folder',
    async folder() {
      const h = await current();
      return h ? { label: h.name, ready: (await h.queryPermission(RW)) === 'granted' } : null;
    },
    async chooseFolder() {
      const h = await choose();
      return h && { label: h.name, ready: true };
    },
    async list() {
      const h = await current();
      if (!h || !(await granted(h))) return [];
      const out: ListedFile[] = [];
      for await (const f of h.values()) {
        if (f.kind !== 'file' || !f.name.endsWith(PROJECT_FILE_EXT)) continue;
        const file = await f.getFile();
        out.push({ ref: f.name, label: `${h.name}/${f.name}`, modified: file.lastModified, size: file.size });
      }
      return out;
    },
    async save({ ref, name, uuid, json }) {
      if (ref?.startsWith('file:')) {
        const h = await single(ref);
        if (h) {
          await write(h, json);
          return { ref, label: h.name };
        }
      }
      const dir = (await current()) ?? (await choose());
      if (!dir || !(await granted(dir))) return null;
      let target = ref && !ref.startsWith('file:') ? ref : projectFileName(name);
      if (target !== ref) {
        // Never write over the file of another project
        const taken: string[] = [];
        for await (const f of dir.values()) {
          if (f.kind === 'file' && f.name.endsWith(PROJECT_FILE_EXT) && uuidIn(await (await f.getFile()).text()) !== uuid) taken.push(f.name.slice(0, -PROJECT_FILE_EXT.length));
        }
        target = `${freeName(target.slice(0, -PROJECT_FILE_EXT.length), taken)}${PROJECT_FILE_EXT}`;
      }
      await write(await dir.getFileHandle(target, { create: true }), json);
      return { ref: target, label: `${dir.name}/${target}` };
    },
    async saveAs({ name, json }) {
      const h = await orNull(() => w.showSaveFilePicker!({ id: 'projects', suggestedName: projectFileName(name), types: TYPES }));
      if (!h) return null;
      await write(h, json);
      const ref = `file:${Date.now().toString(36)}`;
      await db('readwrite', (s) => s.put(h, ref));
      return { ref, label: h.name };
    },
    async open(ref) {
      if (ref && !ref.startsWith('file:')) {
        const dir = await current();
        if (!dir || !(await granted(dir))) return null;
        return { ref, label: `${dir.name}/${ref}`, json: await (await (await dir.getFileHandle(ref)).getFile()).text() };
      }
      const known = ref ? await single(ref) : undefined;
      const h = known ?? (await orNull(() => w.showOpenFilePicker!({ id: 'projects', types: TYPES })))?.[0];
      if (!h) return null;
      const key = ref ?? `file:${Date.now().toString(36)}`;
      if (!known) await db('readwrite', (s) => s.put(h, key));
      return { ref: key, label: h.name, json: await (await h.getFile()).text() };
    },
  };
}

function downloadStore(): ProjectStore {
  const save: ProjectStore['saveAs'] = async ({ name, json }) => {
    const file = projectFileName(name);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { ref: `download:${file}`, label: file };
  };
  return {
    kind: 'download',
    folder: async () => null,
    chooseFolder: async () => null,
    list: async () => [],
    save,
    saveAs: save,
    open: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.hleda';
        input.onchange = async () => {
          const f = input.files?.[0];
          resolve(f ? { json: await f.text() } : null);
        };
        input.oncancel = () => resolve(null);
        input.click();
      }),
  };
}

let store: ProjectStore | null = null;
export function projectStore(): ProjectStore {
  if (store) return store;
  const w = win();
  if (w.hendeseDesktop?.projects) store = { kind: 'desktop', ...w.hendeseDesktop.projects };
  else if (w.showDirectoryPicker && w.showSaveFilePicker && w.showOpenFilePicker) store = folderStore(w);
  else store = downloadStore();
  return store;
}
