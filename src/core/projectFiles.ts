/**
 * Project files: how they are named, and whether a project has changes that are not in its file.
 * Writing to the disk itself is the job of `src/platform/projectStore.ts`.
 */
import type { ProjectGraph } from './types';

export const PROJECT_FILE_EXT = '.hleda.json';
/** Endings the open dialog offers; the format inside the file decides, not the ending */
export const PROJECT_OPEN_ACCEPT = '.json,.hleda';

/** Where a project was last saved and what it looked like then */
export interface SaveRecord {
  /** Address of the file for the platform: a path on the desktop, a file name in the chosen folder */
  ref: string;
  /** Shown to the user */
  label: string;
  fingerprint: string;
  savedAt: string;
}

/** `new`: never saved, `changed`: the file is older than the project, `saved`: both are the same */
export type SaveState = 'new' | 'changed' | 'saved';

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Project name that every operating system accepts as a file name; letters of any language stay */
export function cleanProjectName(raw: string): string {
  const name = raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|[. ]+$/g, '')
    .slice(0, 80)
    .trim();
  return RESERVED.test(name) ? `${name}_` : name;
}

export const projectFileName = (name: string): string => `${cleanProjectName(name) || 'Proje'}${PROJECT_FILE_EXT}`;

/** First free name of the form "Name", "Name 2", "Name 3"; case is ignored as on Windows */
export function freeName(wanted: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLocaleLowerCase('en')));
  if (!used.has(wanted.toLocaleLowerCase('en'))) return wanted;
  for (let n = 2; ; n++) {
    const next = `${wanted} ${n}`;
    if (!used.has(next.toLocaleLowerCase('en'))) return next;
  }
}

const prints = new WeakMap<ProjectGraph, string>();

/**
 * Short hash of everything worth saving. Counters, times, the log and the open sheet are left out,
 * so looking around or undoing a change does not make a project "changed".
 */
export function projectFingerprint(project: ProjectGraph): string {
  const known = prints.get(project);
  if (known) return known;
  const { revision: _r, updatedAt: _u, auditLog: _a, activeSheetId: _s, ...content } = project;
  const text = JSON.stringify(content);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const print = `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}-${text.length.toString(36)}`;
  prints.set(project, print);
  return print;
}

export function saveState(project: ProjectGraph, record: SaveRecord | undefined): SaveState {
  if (!record) return 'new';
  return record.fingerprint === projectFingerprint(project) ? 'saved' : 'changed';
}
