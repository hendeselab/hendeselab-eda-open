/**
 * Earlier builds kept the same data under other key prefixes. On the first start of this
 * build the values are copied once, so open projects, layout and language are not lost.
 * Import this module before anything that reads the storage.
 */
const PREFIX = 'devre_eda_';
const KNOWN = /^[a-z]+_(?:eda_)?((?:ai_control|custom_libraries|lang|panel_layout|pinned_projects|project|saved_layouts|pcb_view|pcb_viewports)_v1|(?:theme|workspace)_v2)$/;

export function upgradeStorage(storage: Storage): void {
  if (Object.keys(storage).some((k) => k.startsWith(PREFIX))) return;
  for (const key of Object.keys(storage)) {
    const name = KNOWN.exec(key)?.[1];
    if (name) storage.setItem(PREFIX + name, storage.getItem(key)!);
  }
}

try {
  upgradeStorage(window.localStorage);
} catch {
  // No storage available: the app starts with the sample projects
}
