import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type PanelId,
  type WorkspaceLayout,
  PANEL_IDS,
  activate,
  activePanel,
  parseLayout,
  presetLayout,
  setPanelMode,
} from '../../core/workspaceLayout';

const LAYOUT_KEY = 'hendeselab_panel_layout_v1';
const SAVED_KEY = 'hendeselab_saved_layouts_v1';
/** Below this width the side panels would leave no room to draw, so they wait at the edge */
const NARROW_PX = 1024;

export type SavedLayouts = Record<string, WorkspaceLayout>;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the layout lasts for this session */
  }
}

export interface LayoutApi {
  /** Layout as the user set it */
  stored: WorkspaceLayout;
  /** Layout as shown now: narrow windows and hidden panels applied */
  shown: WorkspaceLayout;
  update: (f: (l: WorkspaceLayout) => WorkspaceLayout) => void;
  saved: SavedLayouts;
  saveAs: (name: string) => void;
  removeSaved: (name: string) => void;
  /** Panel opened over the drawing; `sticky` ones stay until something else is clicked */
  flyout: { id: PanelId; sticky: boolean } | null;
  setFlyout: React.Dispatch<React.SetStateAction<{ id: PanelId; sticky: boolean } | null>>;
  /** F4: panels out of the way for now */
  panelsHidden: boolean;
  setPanelsHidden: React.Dispatch<React.SetStateAction<boolean>>;
  /** F11: only the drawing and its tools */
  focus: boolean;
  setFocus: React.Dispatch<React.SetStateAction<boolean>>;
  isVisible: (id: PanelId, available: readonly PanelId[]) => boolean;
  /** Brings a panel into view wherever it is */
  reveal: (id: PanelId) => void;
  /** Shows the panel, or closes it when it is already open */
  toggle: (id: PanelId, available: readonly PanelId[]) => void;
}

export function useWorkspaceLayout(): LayoutApi {
  const [stored, setStored] = useState<WorkspaceLayout>(() => parseLayout(read(LAYOUT_KEY) ?? presetLayout('standard')));
  const [saved, setSaved] = useState<SavedLayouts>(() => {
    const raw = read(SAVED_KEY);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).map(([name, l]) => [name, parseLayout(l)]));
  });
  const [flyout, setFlyout] = useState<LayoutApi['flyout']>(null);
  const [panelsHidden, setPanelsHidden] = useState(false);
  const [focus, setFocus] = useState(false);
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW_PX);

  useEffect(() => write(LAYOUT_KEY, stored), [stored]);
  useEffect(() => write(SAVED_KEY, saved), [saved]);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < NARROW_PX);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const shown = useMemo<WorkspaceLayout>(() => {
    if (!narrow) return stored;
    const panels = { ...stored.panels };
    for (const id of PANEL_IDS) if (panels[id].mode === 'pinned' && panels[id].side !== 'bottom') panels[id] = { ...panels[id], mode: 'auto' };
    return { ...stored, panels };
  }, [narrow, stored]);

  const update = useCallback((f: (l: WorkspaceLayout) => WorkspaceLayout) => setStored(f), []);
  const covered = panelsHidden || focus;

  const isVisible = useCallback(
    (id: PanelId, available: readonly PanelId[]) => {
      if (flyout?.id === id) return true;
      const p = shown.panels[id];
      if (covered || p.mode !== 'pinned' || !available.includes(id)) return false;
      return shown.split[p.side] || activePanel(shown, p.side, available) === id;
    },
    [covered, flyout, shown]
  );

  const reveal = useCallback(
    (id: PanelId) => {
      if (covered || shown.panels[id].mode === 'auto') setFlyout({ id, sticky: true });
      else setStored((l) => (l.panels[id].mode === 'closed' ? setPanelMode(l, id, 'pinned') : activate(l, id)));
    },
    [covered, shown]
  );

  const toggle = useCallback(
    (id: PanelId, available: readonly PanelId[]) => {
      if (!isVisible(id, available)) reveal(id);
      else if (flyout?.id === id) setFlyout(null);
      else setStored((l) => setPanelMode(l, id, 'closed'));
    },
    [flyout, isVisible, reveal]
  );

  return {
    stored,
    shown,
    update,
    saved,
    saveAs: (name) => setSaved((s) => ({ ...s, [name]: stored })),
    removeSaved: (name) => setSaved((s) => Object.fromEntries(Object.entries(s).filter(([n]) => n !== name))),
    flyout,
    setFlyout,
    panelsHidden,
    setPanelsHidden,
    focus,
    setFocus,
    isVisible,
    reveal,
    toggle,
  };
}

