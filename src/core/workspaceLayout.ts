/**
 * Arrangement of the panels and bars around the drawing area: which side a panel is docked to,
 * whether it is pinned, tucked away at the edge or closed, how big the sides are, and the
 * ready-made and saved layouts. Pure state; the components in `components/layout` draw it.
 */

export const PANEL_IDS = ['projects', 'navigator', 'properties', 'view', 'messages'] as const;
export type PanelId = (typeof PANEL_IDS)[number];
export type DockSide = 'left' | 'right' | 'bottom';
/** pinned: always visible · auto: a tab at the edge that opens over the drawing · closed: gone */
export type PanelMode = 'pinned' | 'auto' | 'closed';
export type RailMode = 'full' | 'icons' | 'hidden';

export interface WorkspaceLayout {
  panels: Record<PanelId, { side: DockSide; mode: PanelMode }>;
  /** Order of the panels within their side */
  order: PanelId[];
  /** Panel in front where a side shows its panels as tabs */
  active: Record<DockSide, PanelId | null>;
  /** Panels of a side below one another (next to one another at the bottom) instead of as tabs */
  split: Record<DockSide, boolean>;
  /** Width of the sides, height of the bottom, in px */
  size: Record<DockSide, number>;
  /** Share of a panel in its split side */
  weight: Record<PanelId, number>;
  bars: { rail: RailMode; tools: boolean; draw: boolean; display: boolean; status: boolean };
}

export const SIDES: DockSide[] = ['left', 'right', 'bottom'];
export const SIZE_LIMITS: Record<DockSide, [number, number]> = { left: [170, 520], right: [210, 560], bottom: [90, 520] };

const base = (): WorkspaceLayout => ({
  panels: {
    projects: { side: 'left', mode: 'pinned' },
    navigator: { side: 'left', mode: 'pinned' },
    properties: { side: 'right', mode: 'pinned' },
    view: { side: 'right', mode: 'pinned' },
    messages: { side: 'bottom', mode: 'pinned' },
  },
  order: [...PANEL_IDS],
  active: { left: 'projects', right: 'properties', bottom: 'messages' },
  split: { left: true, right: true, bottom: false },
  size: { left: 232, right: 264, bottom: 132 },
  weight: { projects: 0.42, navigator: 0.58, properties: 0.42, view: 0.58, messages: 1 },
  bars: { rail: 'icons', tools: true, draw: true, display: true, status: true },
});

const withModes = (l: WorkspaceLayout, modes: Partial<Record<PanelId, PanelMode>>): WorkspaceLayout => ({
  ...l,
  panels: Object.fromEntries(PANEL_IDS.map((id) => [id, { ...l.panels[id], mode: modes[id] ?? l.panels[id].mode }])) as WorkspaceLayout['panels'],
});

export type PresetId = 'standard' | 'schematic' | 'pcb' | 'review' | 'minimal';
export const PRESET_IDS: PresetId[] = ['standard', 'schematic', 'pcb', 'review', 'minimal'];

export function presetLayout(id: PresetId): WorkspaceLayout {
  const l = base();
  switch (id) {
    case 'schematic':
      return { ...withModes(l, { projects: 'auto', view: 'auto', messages: 'auto' }), size: { ...l.size, left: 210 } };
    case 'pcb':
      return withModes(l, { projects: 'auto', navigator: 'auto', messages: 'auto' });
    case 'review':
      return {
        ...withModes(l, { projects: 'auto', view: 'auto' }),
        size: { ...l.size, bottom: 260 },
      };
    case 'minimal':
      return withModes(l, { projects: 'auto', navigator: 'auto', properties: 'auto', view: 'auto', messages: 'auto' });
    default:
      return l;
  }
}

const clamp = (v: number, [lo, hi]: [number, number]) => Math.round(Math.min(hi, Math.max(lo, v)));

/** Panels of a side in display order, restricted to the ones the current screen offers */
export const panelsOf = (l: WorkspaceLayout, side: DockSide, mode: PanelMode, available: readonly PanelId[]): PanelId[] =>
  l.order.filter((id) => available.includes(id) && l.panels[id].side === side && l.panels[id].mode === mode);

/** Front tab of a side; falls back to the first panel when the remembered one is not there */
export function activePanel(l: WorkspaceLayout, side: DockSide, available: readonly PanelId[]): PanelId | null {
  const shown = panelsOf(l, side, 'pinned', available);
  const a = l.active[side];
  return a && shown.includes(a) ? a : (shown[0] ?? null);
}

export function setPanelMode(l: WorkspaceLayout, id: PanelId, mode: PanelMode): WorkspaceLayout {
  if (l.panels[id].mode === mode) return mode === 'pinned' ? activate(l, id) : l;
  const next = { ...l, panels: { ...l.panels, [id]: { ...l.panels[id], mode } } };
  return mode === 'pinned' ? activate(next, id) : next;
}

export function activate(l: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  const { side } = l.panels[id];
  return l.active[side] === id ? l : { ...l, active: { ...l.active, [side]: id } };
}

/** Docks a panel to a side, as the last one there or in front of `before` */
export function movePanel(l: WorkspaceLayout, id: PanelId, side: DockSide, before?: PanelId): WorkspaceLayout {
  const rest = l.order.filter((p) => p !== id);
  const at = before && before !== id ? rest.indexOf(before) : -1;
  const order = at >= 0 ? [...rest.slice(0, at), id, ...rest.slice(at)] : [...rest, id];
  return activate({ ...l, order, panels: { ...l.panels, [id]: { side, mode: 'pinned' } } }, id);
}

export const resizeSide = (l: WorkspaceLayout, side: DockSide, px: number): WorkspaceLayout => ({
  ...l,
  size: { ...l.size, [side]: clamp(px, SIZE_LIMITS[side]) },
});

/** Moves the divider between two neighbouring panels by `delta`, a share of their common space */
export function shiftDivider(l: WorkspaceLayout, a: PanelId, b: PanelId, delta: number): WorkspaceLayout {
  const sum = l.weight[a] + l.weight[b];
  const first = Math.min(0.88, Math.max(0.12, l.weight[a] / sum + delta)) * sum;
  return { ...l, weight: { ...l.weight, [a]: first, [b]: sum - first } };
}

export const toggleSplit = (l: WorkspaceLayout, side: DockSide): WorkspaceLayout => ({
  ...l,
  split: { ...l.split, [side]: !l.split[side] },
});

/** Tucks the pinned panels of a side away; when none is pinned, brings the tucked ones back */
export function toggleSide(l: WorkspaceLayout, side: DockSide, available: readonly PanelId[]): WorkspaceLayout {
  const pinned = panelsOf(l, side, 'pinned', available);
  const ids = pinned.length > 0 ? pinned : PANEL_IDS.filter((id) => available.includes(id) && l.panels[id].side === side);
  return withModes(l, Object.fromEntries(ids.map((id) => [id, pinned.length > 0 ? 'auto' : 'pinned'])));
}

/** Reads stored data; anything unknown or missing falls back to the standard layout */
export function parseLayout(raw: unknown): WorkspaceLayout {
  const l = base();
  if (!raw || typeof raw !== 'object') return l;
  const r = raw as { [K in keyof WorkspaceLayout]?: Record<string, unknown> };
  const oneOf = <T extends string>(v: unknown, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or);
  const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
  const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
  for (const id of PANEL_IDS) {
    const p = r.panels?.[id] as { side?: unknown; mode?: unknown } | undefined;
    l.panels[id] = {
      side: oneOf(p?.side, SIDES, l.panels[id].side),
      mode: oneOf(p?.mode, ['pinned', 'auto', 'closed'] as const, l.panels[id].mode),
    };
    l.weight[id] = Math.min(20, Math.max(0.02, num(r.weight?.[id], l.weight[id])));
  }
  const stored = Array.isArray(r.order) ? (r.order as unknown[]) : [];
  l.order = [...new Set([...PANEL_IDS.filter((id) => stored.includes(id)).sort((a, b) => stored.indexOf(a) - stored.indexOf(b)), ...PANEL_IDS])];
  for (const side of SIDES) {
    l.active[side] = oneOf(r.active?.[side], PANEL_IDS, l.active[side] as PanelId);
    l.split[side] = flag(r.split?.[side], l.split[side]);
    l.size[side] = clamp(num(r.size?.[side], l.size[side]), SIZE_LIMITS[side]);
  }
  l.bars = {
    rail: oneOf(r.bars?.rail, ['full', 'icons', 'hidden'] as const, l.bars.rail),
    tools: flag(r.bars?.tools, true),
    draw: flag(r.bars?.draw, true),
    display: flag(r.bars?.display, true),
    status: flag(r.bars?.status, true),
  };
  return l;
}
