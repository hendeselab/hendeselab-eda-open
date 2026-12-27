/** What the board editor shows and lets the user pick; kept per browser, not in the project */
import { useCallback, useEffect, useState } from 'react';
import type { LayerPresetId } from '../../core/pcbLayers';
import { DEFAULT_SELECTION_FILTER, type SelectionFilter } from '../../core/pcbSelection';
import type { PcbLayerId } from '../../core/types';

export type PcbObjectKey =
  | 'tracks'
  | 'vias'
  | 'pads'
  | 'zones'
  | 'shapes'
  | 'footprintsFront'
  | 'footprintsBack'
  | 'references'
  | 'values'
  | 'ratsnest'
  | 'drcErrors'
  | 'drcWarnings'
  | 'drcExclusions'
  | 'anchors'
  | 'lockedShadow'
  | 'boardBody'
  | 'netNames'
  | 'origin';

export type OpacityKey = 'tracks' | 'vias' | 'pads' | 'zones' | 'shapes';

export interface PcbView {
  hidden: PcbLayerId[];
  objects: Record<PcbObjectKey, boolean>;
  opacity: Record<OpacityKey, number>;
  inactive: 'normal' | 'dim' | 'hide';
  inactiveOpacity: number;
  zoneOutlines: boolean;
  sketchPads: boolean;
  sketchVias: boolean;
  sketchTracks: boolean;
  curvedRatsnest: boolean;
  polar: boolean;
  fullCrosshair: boolean;
  constrain45: boolean;
  dimOtherNets: boolean;
  netColorMode: 'all' | 'ratsnest' | 'off';
  netColors: Record<string, string>;
  hiddenRatsnest: string[];
  userPresets: Array<{ name: string; hidden: PcbLayerId[] }>;
  filter: SelectionFilter;
  propertiesOpen: boolean;
}

export const DEFAULT_VIEW: PcbView = {
  // Artwork that would cover the copper starts hidden, exactly one click away
  hidden: ['F.Mask', 'B.Mask', 'F.Paste', 'B.Paste', 'F.Fab', 'B.Fab', 'Margin'],
  objects: {
    tracks: true,
    vias: true,
    pads: true,
    zones: true,
    shapes: true,
    footprintsFront: true,
    footprintsBack: true,
    references: true,
    values: true,
    ratsnest: true,
    drcErrors: true,
    drcWarnings: true,
    drcExclusions: false,
    anchors: false,
    lockedShadow: true,
    boardBody: true,
    netNames: true,
    origin: true,
  },
  opacity: { tracks: 1, vias: 1, pads: 1, zones: 0.42, shapes: 1 },
  inactive: 'normal',
  inactiveOpacity: 0.18,
  zoneOutlines: false,
  sketchPads: false,
  sketchVias: false,
  sketchTracks: false,
  curvedRatsnest: false,
  polar: false,
  fullCrosshair: false,
  constrain45: false,
  dimOtherNets: true,
  netColorMode: 'all',
  netColors: {},
  hiddenRatsnest: [],
  userPresets: [],
  filter: DEFAULT_SELECTION_FILTER,
  propertiesOpen: true,
};

export interface SavedViewport {
  name: string;
  /** Board point at the centre of the canvas (mm) */
  xMm: number;
  yMm: number;
  zoom: number;
}

const VIEW_KEY = 'devre_eda_pcb_view_v1';
const VIEWPORT_KEY = 'devre_eda_pcb_viewports_v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A full or blocked store only costs the remembered view
  }
}

const NET_RENAMED = 'devre-net-renamed';

/** Colour and visibility of a net are remembered by its name */
function withNetRenamed<T extends Pick<PcbView, 'netColors' | 'hiddenRatsnest'>>(v: T, from: string, to: string): T {
  const { [from]: color, ...rest } = v.netColors;
  return {
    ...v,
    netColors: color && to ? { ...rest, [to]: color } : rest,
    hiddenRatsnest: [...new Set(v.hiddenRatsnest.map((n) => (n === from && to ? to : n)))],
  };
}

/** Keeps the remembered view in step with a renamed net, whether the board is open or not */
export function announceNetRename(from: string, to: string): void {
  const s = read<Partial<PcbView>>(VIEW_KEY, {});
  if (s.netColors && s.hiddenRatsnest) write(VIEW_KEY, withNetRenamed(s as PcbView, from, to));
  window.dispatchEvent(new CustomEvent(NET_RENAMED, { detail: [from, to] }));
}

export function usePcbView(): [PcbView, (patch: Partial<PcbView> | ((v: PcbView) => Partial<PcbView>)) => void] {
  const [view, setView] = useState<PcbView>(() => {
    const s = read<Partial<PcbView>>(VIEW_KEY, {});
    return {
      ...DEFAULT_VIEW,
      ...s,
      objects: { ...DEFAULT_VIEW.objects, ...s.objects },
      opacity: { ...DEFAULT_VIEW.opacity, ...s.opacity },
      filter: { ...DEFAULT_VIEW.filter, ...s.filter },
    };
  });
  useEffect(() => write(VIEW_KEY, view), [view]);
  useEffect(() => {
    const onRename = (e: Event) => setView((v) => withNetRenamed(v, ...(e as CustomEvent<[string, string]>).detail));
    window.addEventListener(NET_RENAMED, onRename);
    return () => window.removeEventListener(NET_RENAMED, onRename);
  }, []);
  const patch = useCallback(
    (p: Partial<PcbView> | ((v: PcbView) => Partial<PcbView>)) =>
      setView((v) => ({ ...v, ...(typeof p === 'function' ? p(v) : p) })),
    []
  );
  return [view, patch];
}

/** Named views of one project */
export function useViewports(projectUuid: string): [SavedViewport[], (next: SavedViewport[]) => void] {
  const [all, setAll] = useState<Record<string, SavedViewport[]>>(() => read(VIEWPORT_KEY, {}));
  useEffect(() => write(VIEWPORT_KEY, all), [all]);
  const set = useCallback((next: SavedViewport[]) => setAll((a) => ({ ...a, [projectUuid]: next })), [projectUuid]);
  return [all[projectUuid] ?? [], set];
}

export type { LayerPresetId };
