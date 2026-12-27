import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { serializeProject } from '../core/edaRules';
import { type SaveRecord, type SaveState, projectFingerprint, saveState } from '../core/projectFiles';
import type { ProjectGraph } from '../core/types';
import { type FolderInfo, type StoredFile, desktopApi, projectStore } from '../platform/projectStore';

const RECORDS_KEY = 'hendeselab_saved_files_v1';

interface Stored {
  records: Record<string, SaveRecord>;
  /** Content of never saved projects when they were opened, to tell a sample from the user's own work */
  opened: Record<string, string>;
}

function readStored(): Stored {
  try {
    const v = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? 'null') as Partial<Stored> | null;
    return { records: v?.records ?? {}, opened: v?.opened ?? {} };
  } catch {
    return { records: {}, opened: {} };
  }
}

export interface ProjectFiles {
  states: Record<string, SaveState>;
  records: Record<string, SaveRecord>;
  folder: FolderInfo | null;
  /** State right now, without waiting for the display to catch up */
  stateOf: (project: ProjectGraph) => SaveState;
  chooseFolder: () => Promise<FolderInfo | null>;
  /** False when nothing was written: the user backed out, or an error that has been reported */
  save: (project: ProjectGraph, as?: boolean) => Promise<boolean>;
  /** The project was read from this file */
  attach: (project: ProjectGraph, file: StoredFile) => void;
  forget: (uuid: string) => void;
}

/** Knows which file belongs to which open project and whether it is up to date */
export function useProjectFiles(projects: ProjectGraph[], onMessage: (tr: string, en: string) => void): ProjectFiles {
  const [stored, setStored] = useState<Stored>(readStored);
  const [folder, setFolder] = useState<FolderInfo | null>(null);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const latest = useRef(stored);
  const open = useRef(projects);
  open.current = projects;
  const say = useRef(onMessage);
  say.current = onMessage;

  const update = useCallback((change: (s: Stored) => Stored) => {
    latest.current = change(latest.current);
    setStored(latest.current);
    try {
      localStorage.setItem(RECORDS_KEY, JSON.stringify(latest.current));
    } catch {
      // Without storage the question at closing comes once more than needed
    }
  }, []);

  useEffect(() => {
    projectStore().folder().then(setFolder, () => setFolder(null));
  }, []);

  // A short pause: the state is not worth computing for every step of a drag
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { records, opened } = latest.current;
      const fresh = projects.filter((p) => !records[p.uuid] && !opened[p.uuid]);
      if (fresh.length > 0) {
        update((s) => ({ ...s, opened: { ...s.opened, ...Object.fromEntries(fresh.map((p) => [p.uuid, projectFingerprint(p)])) } }));
      }
      const next = Object.fromEntries(projects.map((p) => [p.uuid, saveState(p, latest.current.records[p.uuid])]));
      setStates((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
      desktopApi()?.setUnsaved(
        projects
          .filter((p) => next[p.uuid] === 'changed' || (next[p.uuid] === 'new' && latest.current.opened[p.uuid] !== projectFingerprint(p)))
          .map((p) => p.name)
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [projects, stored, update]);

  const attach = useCallback(
    (project: ProjectGraph, file: StoredFile) =>
      update((s) => ({
        ...s,
        records: { ...s.records, [project.uuid]: { ...file, fingerprint: projectFingerprint(project), savedAt: new Date().toISOString() } },
      })),
    [update]
  );

  const save = useCallback(
    async (project: ProjectGraph, as = false): Promise<boolean> => {
      const store = projectStore();
      const file = { name: project.name, uuid: project.uuid, json: serializeProject(project) };
      const ref = latest.current.records[project.uuid]?.ref;
      try {
        const done = as ? await store.saveAs(file) : await store.save({ ...file, ref: ref?.startsWith('download:') ? undefined : ref });
        if (!done) return false;
        attach(project, done);
        store.folder().then(setFolder, () => undefined);
        say.current(`Kaydedildi: ${done.label}`, `Saved: ${done.label}`);
        return true;
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        say.current(`Kaydedilemedi: ${why}`, `Could not save: ${why}`);
        return false;
      }
    },
    [attach]
  );

  const chooseFolder = useCallback(async () => {
    const f = await projectStore().chooseFolder();
    if (f) setFolder(f);
    return f;
  }, []);

  const forget = useCallback(
    (uuid: string) =>
      update((s) => {
        const { [uuid]: _r, ...records } = s.records;
        const { [uuid]: _o, ...opened } = s.opened;
        return { records, opened };
      }),
    [update]
  );

  const stateOf = useCallback((p: ProjectGraph) => saveState(p, latest.current.records[p.uuid]), []);

  // The desktop window asks for this when it closes
  useEffect(
    () =>
      desktopApi()?.onSaveAll(async () => {
        for (const p of open.current) {
          const s = stateOf(p);
          if (s === 'changed' || (s === 'new' && latest.current.opened[p.uuid] !== projectFingerprint(p))) {
            if (!(await save(p))) return false;
          }
        }
        return true;
      }),
    [save, stateOf]
  );

  return useMemo(
    () => ({ states, records: stored.records, folder, stateOf, chooseFolder, save, attach, forget }),
    [states, stored.records, folder, stateOf, chooseFolder, save, attach, forget]
  );
}
