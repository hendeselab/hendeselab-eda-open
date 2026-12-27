/**
 * Selecting and editing groups of schematic items: box selection, connected moves, rotation,
 * deletion and copying. Everything is in sheet grid units.
 */
import { pullPoint, tidyPath } from './polylineEdit';
import { cloneComponentWithOffset } from './edaRules';
import { DEFAULT_SHEET_ID, getComponentDef, getItemSheetId } from './library';
import { extractNets, getComponentPinWorldPos } from './math';
import type { ProjectGraph, SchematicAnnotation, SchematicComponent, SchematicPreferences, SchematicWire } from './types';

export type SchItemKey = `comp:${string}` | `wire:${string}` | `ann:${string}`;
export type GridPt = { x: number; y: number };
export interface SchFilter {
  symbols: boolean;
  wires: boolean;
  labels: boolean;
  graphics: boolean;
}
type SchItems = Pick<ProjectGraph, 'components' | 'wires' | 'annotations'>;

const LABELS = new Set(['net-label', 'global-label', 'no-connect', 'junction']);
export const isLabelAnnotation = (a: SchematicAnnotation) => LABELS.has(a.type);

const idsOf = (keys: Iterable<SchItemKey>, kind: 'comp' | 'wire' | 'ann') =>
  new Set([...keys].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1)));

export function splitSchKeys(keys: Iterable<SchItemKey>) {
  const all = [...keys];
  return { comps: [...idsOf(all, 'comp')], wires: [...idsOf(all, 'wire')], anns: [...idsOf(all, 'ann')] };
}

const same = (a: GridPt, b: GridPt) => a.x === b.x && a.y === b.y;
const keyOf = (p: GridPt) => `${p.x},${p.y}`;

function onSegment(p: GridPt, a: GridPt, b: GridPt): boolean {
  const cross = (p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y);
  return (
    Math.abs(cross) < 1e-6 &&
    p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
    p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
  );
}

const onWire = (p: GridPt, pts: GridPt[]) => pts.some((q, i) => (i === 0 ? same(p, q) : onSegment(p, pts[i - 1], q)));

const pinsOf = (c: SchematicComponent) =>
  getComponentDef(c.definitionId).pins.map((p) => getComponentPinWorldPos(c, p.dx, p.dy));

/** Drops repeated points and points in the middle of a straight run */
function tidy(pts: GridPt[]): GridPt[] {
  const out: GridPt[] = [];
  for (const p of pts) {
    if (out.length && same(out[out.length - 1], p)) continue;
    const a = out[out.length - 2];
    const b = out[out.length - 1];
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
    if (!out.length || !same(out[out.length - 1], p)) out.push(p);
  }
  return out;
}

const dedupe = (pts: GridPt[]) => pts.filter((p, i) => i === 0 || !same(p, pts[i - 1]));

/** Corner points of a wire drawn from a to b, both included */
export function wirePath(a: GridPt, b: GridPt, mode: SchematicPreferences['wireMode']): GridPt[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (mode === 'free' || dx === 0 || dy === 0) return tidy([a, b]);
  if (mode === '45-deg') {
    const straight = Math.abs(dx) - Math.abs(dy);
    const mid =
      straight >= 0
        ? { x: a.x + Math.sign(dx) * straight, y: a.y }
        : { x: a.x, y: a.y - Math.sign(dy) * straight };
    return tidy([a, mid, b]);
  }
  return tidy([a, { x: b.x, y: a.y }, b]);
}

export const joinWirePath = (points: GridPt[]) => tidy(points);

/** A pin or an existing wire at the point: a wire drawn to it is finished */
export function isConnectionPoint(project: SchItems, sheetId: string, p: GridPt): boolean {
  return (
    project.components.some((c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sheetId && pinsOf(c).some((q) => same(p, q))) ||
    project.wires.some((w) => getItemSheetId(w, DEFAULT_SHEET_ID) === sheetId && onWire(p, w.points))
  );
}

/** Pin within `tol` grid units of a (fractional) point */
export function pinNear(project: SchItems, sheetId: string, p: GridPt, tol: number): GridPt | null {
  let best: GridPt | null = null;
  let bestD = tol;
  for (const c of project.components) {
    if (getItemSheetId(c, DEFAULT_SHEET_ID) !== sheetId) continue;
    for (const q of pinsOf(c)) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= bestD) {
        bestD = d;
        best = q;
      }
    }
  }
  return best;
}

export interface SchBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const boxOf = (pts: GridPt[], pad = 0): SchBox => ({
  minX: Math.min(...pts.map((p) => p.x)) - pad,
  minY: Math.min(...pts.map((p) => p.y)) - pad,
  maxX: Math.max(...pts.map((p) => p.x)) + pad,
  maxY: Math.max(...pts.map((p) => p.y)) + pad,
});

export const componentBox = (c: SchematicComponent): SchBox => boxOf([{ x: c.x - 0.6, y: c.y - 0.6 }, { x: c.x + 0.6, y: c.y + 0.6 }, ...pinsOf(c)]);

function annotationBox(a: SchematicAnnotation): SchBox {
  if (a.points?.length) return boxOf(a.points);
  const at = { x: a.x, y: a.y };
  const chars = (a.text ?? '').length;
  switch (a.type) {
    case 'no-connect':
    case 'junction':
      return boxOf([at], 0.2);
    case 'net-label':
    case 'global-label':
    case 'text':
      return { minX: a.x, minY: a.y - 0.6, maxX: a.x + Math.max(1.5, chars * 0.31), maxY: a.y + 0.2 };
    case 'circle':
      return boxOf([at], Math.max(0.7, Math.hypot((a.x2 ?? a.x) - a.x, (a.y2 ?? a.y) - a.y)));
    default:
      return boxOf([at, { x: a.x2 ?? a.x + 4, y: a.y2 ?? a.y + 3 }]);
  }
}

const inside = (b: SchBox, box: SchBox) => b.minX >= box.minX && b.maxX <= box.maxX && b.minY >= box.minY && b.maxY <= box.maxY;
const overlaps = (b: SchBox, box: SchBox) => b.minX <= box.maxX && b.maxX >= box.minX && b.minY <= box.maxY && b.maxY >= box.minY;

function segmentTouches(a: GridPt, b: GridPt, box: SchBox): boolean {
  let t0 = 0;
  let t1 = 1;
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const [p, q] of [
    [-d.x, a.x - box.minX],
    [d.x, box.maxX - a.x],
    [-d.y, a.y - box.minY],
    [d.y, box.maxY - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

const pathTouches = (pts: GridPt[], box: SchBox) => pts.some((p, i) => i > 0 && segmentTouches(pts[i - 1], p, box));

/** Frames are open in the middle: only their border counts as touched */
function annotationTouches(a: SchematicAnnotation, box: SchBox): boolean {
  if (a.points?.length) return pathTouches(a.type === 'section-box' ? [...a.points, a.points[0]] : a.points, box);
  const b = annotationBox(a);
  if (a.type === 'line') return segmentTouches({ x: a.x, y: a.y }, { x: a.x2 ?? a.x, y: a.y2 ?? a.y }, box);
  if (a.type === 'rect' || a.type === 'circle' || a.type === 'section-box' || a.type === 'sheet-block' || a.type === 'textbox') {
    return overlaps(b, box) && !(box.minX > b.minX && box.maxX < b.maxX && box.minY > b.minY && box.maxY < b.maxY);
  }
  return overlaps(b, box);
}

/**
 * Items of a sheet caught by a box drawn from `from` to `to`.
 * Left to right takes what is completely inside, right to left everything it touches.
 */
export function pickSchInBox(project: SchItems, sheetId: string, from: GridPt, to: GridPt, filter?: SchFilter): SchItemKey[] {
  const box = boxOf([from, to]);
  const whole = to.x >= from.x;
  const here = (i: { sheetId?: string }) => getItemSheetId(i, DEFAULT_SHEET_ID) === sheetId;
  const out: SchItemKey[] = [];
  if (!filter || filter.symbols) {
    for (const c of project.components) {
      if (!here(c)) continue;
      const b = componentBox(c);
      if (whole ? inside(b, box) : overlaps(b, box)) out.push(`comp:${c.uuid}`);
    }
  }
  if (!filter || filter.wires) {
    for (const w of project.wires) {
      if (!here(w) || w.points.length < 2) continue;
      if (whole ? inside(boxOf(w.points), box) : pathTouches(w.points, box)) out.push(`wire:${w.uuid}`);
    }
  }
  for (const a of project.annotations ?? []) {
    if (!here(a) || (filter && !(isLabelAnnotation(a) ? filter.labels : filter.graphics))) continue;
    if (whole ? inside(annotationBox(a), box) : annotationTouches(a, box)) out.push(`ann:${a.uuid}`);
  }
  return out;
}

export const allSchItems = (project: SchItems, sheetId: string, filter?: SchFilter) =>
  pickSchInBox(project, sheetId, { x: -1e6, y: -1e6 }, { x: 1e6, y: 1e6 }, filter);

export function schSelectionBox(project: SchItems, keys: Iterable<SchItemKey>): SchBox | null {
  const all = [...keys];
  const comps = idsOf(all, 'comp');
  const wires = idsOf(all, 'wire');
  const anns = idsOf(all, 'ann');
  const boxes = [
    ...project.components.filter((c) => comps.has(c.uuid)).map(componentBox),
    ...project.wires.filter((w) => wires.has(w.uuid) && w.points.length).map((w) => boxOf(w.points)),
    ...(project.annotations ?? []).filter((a) => anns.has(a.uuid)).map(annotationBox),
  ];
  if (!boxes.length) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

const mapAnnotation = (a: SchematicAnnotation, f: (p: GridPt) => GridPt): SchematicAnnotation => {
  const at = f({ x: a.x, y: a.y });
  const out: SchematicAnnotation = { ...a, x: at.x, y: at.y };
  if (a.x2 !== undefined && a.y2 !== undefined) {
    const q = f({ x: a.x2, y: a.y2 });
    out.x2 = q.x;
    out.y2 = q.y;
  }
  if (a.points) out.points = a.points.map(f);
  return out;
};

/** The first point of a wire went to `np`; keep the rest where it is and the corners square */
function stretchStart(points: GridPt[], np: GridPt): GridPt[] {
  const [first, p1] = points;
  const rest = points.slice(1);
  const horizontal = first.y === p1.y;
  // Slanted wires just follow
  if (np.x === p1.x || np.y === p1.y || (!horizontal && first.x !== p1.x)) return dedupe([np, ...rest]);
  if (rest.length >= 2) return dedupe([np, horizontal ? { x: p1.x, y: np.y } : { x: np.x, y: p1.y }, ...rest.slice(1)]);
  return dedupe([np, horizontal ? { x: np.x, y: p1.y } : { x: p1.x, y: np.y }, ...rest]);
}

/** Grid point of a wire closest to `p` */
function nearestOnWire(points: GridPt[], p: GridPt): GridPt {
  let best = points[0];
  for (const [i, q] of points.entries()) {
    if (i === 0) continue;
    const o = points[i - 1];
    const steps = Math.max(1, Math.abs(q.x - o.x), Math.abs(q.y - o.y));
    for (let s = 0; s <= steps; s++) {
      const c = { x: o.x + ((q.x - o.x) * s) / steps, y: o.y + ((q.y - o.y) * s) / steps };
      if (Number.isInteger(c.x) && Number.isInteger(c.y) && Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y)) best = c;
    }
  }
  return { x: best.x, y: best.y };
}

/**
 * Move a group. Wires that hang on a moved pin or on a moved wire stretch and stay connected, and
 * where the group touched something that stays, a short wire keeps the two joined.
 * `detach` moves the group alone; `tag` keeps the ids of those short wires unique.
 */
export function moveSchItems(
  project: SchItems,
  keys: Iterable<SchItemKey>,
  dx: number,
  dy: number,
  options: { detach?: boolean; tag?: string } = {}
): SchItems {
  const all = [...keys];
  if (!options.detach && dx !== 0 && dy !== 0 && all.length === 1 && all[0].startsWith('wire:')) {
    // A straight run held at both ends only slides sideways
    const w = project.wires.find((q) => `wire:${q.uuid}` === all[0]);
    const rest = { ...project, wires: project.wires.filter((q) => q !== w) };
    if (w?.points.length === 2 && w.points.every((p) => isConnectionPoint(rest, getItemSheetId(w, DEFAULT_SHEET_ID), p))) {
      if (w.points[0].y === w.points[1].y) return moveSchItems(project, all, 0, dy, options);
      if (w.points[0].x === w.points[1].x) return moveSchItems(project, all, dx, 0, options);
    }
  }
  const comps = idsOf(all, 'comp');
  const wires = idsOf(all, 'wire');
  const anns = idsOf(all, 'ann');
  const shift = (p: GridPt) => ({ x: p.x + dx, y: p.y + dy });
  const sheetOf = (i: { sheetId?: string }) => getItemSheetId(i, DEFAULT_SHEET_ID);
  const annotations = project.annotations;
  const moveComps = () => project.components.map((c) => (comps.has(c.uuid) ? { ...c, x: c.x + dx, y: c.y + dy } : c));

  if ((dx === 0 && dy === 0) || options.detach) {
    return {
      components: moveComps(),
      wires: project.wires.map((w) => (wires.has(w.uuid) ? { ...w, points: w.points.map(shift) } : w)),
      annotations: annotations?.map((a) => (anns.has(a.uuid) ? mapAnnotation(a, shift) : a)),
    };
  }

  const at = (sheet: string, p: GridPt) => `${sheet}|${keyOf(p)}`;
  const isEnd = (w: SchematicWire, p: GridPt) => same(p, w.points[0]) || same(p, w.points[w.points.length - 1]);
  const pins = project.components.flatMap((c) => pinsOf(c).map((p) => ({ sheet: sheetOf(c), p, moves: comps.has(c.uuid) })));
  const movedPins = new Set(pins.filter((q) => q.moves).map((q) => at(q.sheet, q.p)));
  const fixedPins = new Set(pins.filter((q) => !q.moves).map((q) => at(q.sheet, q.p)));
  const usable = project.wires.filter((w) => w.points.length >= 2);

  // A selected wire from a moved part to a fixed one stretches like an unselected wire would
  for (const w of usable.filter((q) => wires.has(q.uuid))) {
    const sheet = sheetOf(w);
    const [a, b] = [w.points[0], w.points[w.points.length - 1]].map((p) => at(sheet, p));
    const spans = (movedPins.has(a) && fixedPins.has(b)) || (movedPins.has(b) && fixedPins.has(a));
    const shared = usable.some((o) => o !== w && sheetOf(o) === sheet && o.points.some((p) => onWire(p, w.points) && !movedPins.has(at(sheet, p)) && !fixedPins.has(at(sheet, p))));
    if (spans && !shared) wires.delete(w.uuid);
  }
  const movedWires = usable.filter((w) => wires.has(w.uuid));
  const fixedWires = usable.filter((w) => !wires.has(w.uuid));

  /** Does the end of an unselected wire at this point go along? */
  const follows = (sheet: string, p: GridPt) => {
    const k = at(sheet, p);
    if (fixedPins.has(k)) return false;
    return movedPins.has(k) || movedWires.some((w) => sheetOf(w) === sheet && onWire(p, w.points));
  };

  // Where the group touches something that stays
  const joints = new Map<string, { sheet: string; p: GridPt; net: SchematicWire | null }>();
  const joint = (sheet: string, p: GridPt) => {
    if (joints.has(at(sheet, p))) return;
    const host = fixedWires.find((w) => sheetOf(w) === sheet && !isEnd(w, p) && onWire(p, w.points)) ?? null;
    if (host || fixedPins.has(at(sheet, p))) joints.set(at(sheet, p), { sheet, p, net: host });
  };
  for (const q of pins) if (q.moves) joint(q.sheet, q.p);
  for (const w of movedWires) {
    const sheet = sheetOf(w);
    for (const p of w.points) joint(sheet, p);
    for (const q of pins) if (!q.moves && q.sheet === sheet && onWire(q.p, w.points)) joint(sheet, q.p);
    for (const o of fixedWires) if (sheetOf(o) === sheet) for (const p of o.points) if (!isEnd(o, p) && onWire(p, w.points)) joint(sheet, p);
  }

  // Points of an unselected wire, other than its ends, that have to stay where they are
  const holds = (w: SchematicWire, sheet: string): GridPt[] => {
    const pts = [
      ...pins.filter((q) => !q.moves && q.sheet === sheet).map((q) => q.p),
      ...[...joints.values()].filter((j) => j.sheet === sheet).map((j) => j.p),
    ];
    for (const o of fixedWires) {
      if (o.uuid === w.uuid || sheetOf(o) !== sheet) continue;
      for (const p of o.points) if (!(isEnd(o, p) && follows(sheet, p))) pts.push(p);
    }
    return pts.filter((p) => !isEnd(w, p) && onWire(p, w.points));
  };
  /** Stretch the run between a moving start and the first held point after it */
  const pull = (points: GridPt[], held: GridPt[]): GridPt[] => {
    for (let i = 1; i < points.length; i++) {
      const [o, q] = [points[i - 1], points[i]];
      const first = held
        .filter((p) => onSegment(p, o, q) && !same(p, points[0]))
        .sort((m, n) => Math.hypot(m.x - o.x, m.y - o.y) - Math.hypot(n.x - o.x, n.y - o.y))[0];
      if (!first) continue;
      const run = stretchStart(dedupe([...points.slice(0, i), first]), shift(points[0]));
      return dedupe([...run, ...points.slice(i)]);
    }
    return stretchStart(points, shift(points[0]));
  };

  const changed = new Map<string, { before: GridPt[]; after: GridPt[]; sheet: string }>();
  const nextWires = project.wires.map((w) => {
    if (w.points.length < 2) return w;
    const sheet = sheetOf(w);
    const start = wires.has(w.uuid) || follows(sheet, w.points[0]);
    const end = wires.has(w.uuid) || follows(sheet, w.points[w.points.length - 1]);
    if (!start && !end) return w;
    const held = wires.has(w.uuid) ? [] : holds(w, sheet);
    let points = w.points;
    if (start && end && held.length === 0) {
      points = points.map(shift);
    } else {
      if (start) points = pull(points, held);
      if (end) points = pull([...points].reverse(), held).reverse();
    }
    changed.set(w.uuid, { before: w.points, after: points, sheet });
    return { ...w, points };
  });
  for (const { sheet, p, net } of joints.values()) {
    nextWires.push({
      uuid: `${net?.uuid ?? 'wire'}-t${p.x}-${p.y}-${options.tag ?? 'j'}`,
      netName: net?.netName ?? '',
      sheetId: sheet,
      points: wirePath(p, shift(p), 'ortho'),
    });
  }

  // Labels, junctions and no-connect flags keep sitting on their pin or wire
  const nextAnnotations = annotations?.map((a) => {
    if (anns.has(a.uuid)) return mapAnnotation(a, shift);
    if (!isLabelAnnotation(a)) return a;
    const sheet = sheetOf(a);
    const p = { x: a.x, y: a.y };
    if (movedPins.has(at(sheet, p))) return mapAnnotation(a, shift);
    if (fixedPins.has(at(sheet, p))) return a;
    const host = [...changed.values()].find((c) => c.sheet === sheet && onWire(p, c.before));
    if (!host || onWire(p, host.after)) return a;
    if (onWire(shift(p), host.after)) return mapAnnotation(a, shift);
    return { ...a, ...nearestOnWire(host.after, p) };
  });
  return { components: moveComps(), wires: nextWires, annotations: nextAnnotations };
}

/** Quarter turn (clockwise on screen) of the group around its middle */
export function rotateSchItems90<T extends SchItems>(project: T, keys: Iterable<SchItemKey>): T {
  const all = [...keys];
  const b = schSelectionBox(project, all);
  if (!b) return project;
  const c = { x: Math.round((b.minX + b.maxX) / 2), y: Math.round((b.minY + b.maxY) / 2) };
  const turn = (p: GridPt) => ({ x: c.x - (p.y - c.y), y: c.y + (p.x - c.x) });
  const comps = idsOf(all, 'comp');
  const wires = idsOf(all, 'wire');
  const anns = idsOf(all, 'ann');
  return {
    ...project,
    components: project.components.map((q) =>
      comps.has(q.uuid) ? { ...q, ...turn(q), rotation: ((q.rotation + 90) % 360) as SchematicComponent['rotation'] } : q
    ),
    wires: project.wires.map((w) => (wires.has(w.uuid) ? { ...w, points: w.points.map(turn) } : w)),
    annotations: project.annotations?.map((a) => (anns.has(a.uuid) ? mapAnnotation(a, turn) : a)),
  };
}

export function deleteSchItems<T extends SchItems>(project: T, keys: Iterable<SchItemKey>): T {
  const all = [...keys];
  const comps = idsOf(all, 'comp');
  const wires = idsOf(all, 'wire');
  const anns = idsOf(all, 'ann');
  return {
    ...project,
    components: project.components.filter((c) => !comps.has(c.uuid)),
    wires: project.wires.filter((w) => !wires.has(w.uuid)),
    annotations: project.annotations?.filter((a) => !anns.has(a.uuid)),
  };
}

/** Copies items of `source` onto a sheet of `project` with new reference designators */
export function duplicateSchItems<T extends SchItems>(
  project: T,
  source: SchItems,
  keys: Iterable<SchItemKey>,
  sheetId: string,
  dx: number,
  dy: number,
  tag: string
): { project: T; keys: SchItemKey[] } {
  const all = [...keys];
  const comps = idsOf(all, 'comp');
  const wires = idsOf(all, 'wire');
  const anns = idsOf(all, 'ann');
  const made: SchItemKey[] = [];
  const components = [...project.components];
  for (const c of source.components.filter((q) => comps.has(q.uuid))) {
    const copy = { ...cloneComponentWithOffset(c, components, sheetId, false, { dx, dy }), uuid: `cmp-${tag}-${made.length}` };
    components.push(copy);
    made.push(`comp:${copy.uuid}`);
  }
  const shift = (p: GridPt) => ({ x: p.x + dx, y: p.y + dy });
  const newWires = source.wires
    .filter((w) => wires.has(w.uuid))
    .map((w, i) => ({ ...w, uuid: `wire-${tag}-${i}`, sheetId, points: w.points.map(shift) }));
  const newAnns = (source.annotations ?? [])
    .filter((a) => anns.has(a.uuid))
    .map((a, i) => ({ ...mapAnnotation(a, shift), uuid: `ann-${tag}-${i}`, sheetId }));
  made.push(...newWires.map((w): SchItemKey => `wire:${w.uuid}`), ...newAnns.map((a): SchItemKey => `ann:${a.uuid}`));
  return {
    project: {
      ...project,
      components,
      wires: [...project.wires, ...newWires],
      annotations: [...(project.annotations ?? []), ...newAnns],
    },
    keys: made,
  };
}

// ── Pulling one wire into another shape ─────────────────────────────────────

/** End-to-end pieces as one path; null when they do not meet */
function chain(pieces: GridPt[][]): GridPt[] | null {
  let path: GridPt[] | null = null;
  for (const p of pieces) {
    if (!path) path = [...p];
    else if (same(path[path.length - 1], p[0])) path = [...path, ...p.slice(1)];
    else if (same(path[path.length - 1], p[p.length - 1])) path = [...path, ...[...p].reverse().slice(1)];
    else return null;
  }
  return path;
}

/**
 * Slides one straight run of a wire sideways. Pins, branches and labels on it stay connected:
 * branches stretch, and a run that ends on a pin gets a corner there.
 */
export function dragWireSegment(project: SchItems, uuid: string, index: number, dx: number, dy: number, tag = 'w'): SchItems {
  const wire = project.wires.find((w) => w.uuid === uuid);
  const [a, b] = [wire?.points[index], wire?.points[index + 1]];
  if (!wire || !a || !b) return project;
  if (a.y === b.y) dx = 0;
  else if (a.x === b.x) dy = 0;
  if (dx === 0 && dy === 0) return project;
  const pre = wire.points.slice(0, index + 1);
  const post = wire.points.slice(index + 1);
  const [A, B] = [`${uuid}~a`, `${uuid}~b`];
  const parts = [
    ...(pre.length > 1 ? [{ ...wire, uuid: A, points: pre }] : []),
    { ...wire, points: [a, b] },
    ...(post.length > 1 ? [{ ...wire, uuid: B, points: post }] : []),
  ];
  const moved = moveSchItems({ ...project, wires: project.wires.flatMap((w) => (w.uuid === uuid ? parts : [w])) }, [`wire:${uuid}`], dx, dy, { tag });
  const get = (id: string) => moved.wires.find((w) => w.uuid === id)?.points;
  // Short wires that hold a pin at one end belong to this wire
  const [na, nb] = [{ x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy }];
  const used = new Set([A, B]);
  const tail = (piece: string, from: GridPt, to: GridPt): GridPt[] | undefined => {
    const own = get(piece);
    if (own) return own;
    const t = moved.wires.find((w) => w.uuid !== uuid && !project.wires.some((o) => o.uuid === w.uuid) && w.uuid !== A && w.uuid !== B && w.points.length > 1 && same(w.points[0], from) && same(w.points[w.points.length - 1], to));
    if (t) used.add(t.uuid);
    return t?.points;
  };
  const left = tail(A, a, na);
  const right = tail(B, b, nb);
  const whole = chain([...(left ? [left] : []), get(uuid)!, ...(right ? [same(right[0], nb) ? right : [...right].reverse()] : [])]);
  if (!whole) return moved;
  return {
    ...moved,
    wires: moved.wires.flatMap((w) => (w.uuid === uuid ? [{ ...w, points: tidy(whole) }] : used.has(w.uuid) ? [] : [w])),
  };
}

/**
 * Pulls a corner or an end of a wire. Other wires that end on a pulled corner come along;
 * an end is taken off whatever it was connected to.
 */
export function dragWireCorner(project: SchItems, uuid: string, index: number, to: GridPt): SchItems {
  const wire = project.wires.find((w) => w.uuid === uuid);
  const at = wire?.points[index];
  if (!wire || !at || same(at, to)) return project;
  const sheet = getItemSheetId(wire, DEFAULT_SHEET_ID);
  const inner = index > 0 && index < wire.points.length - 1;
  // A corner on a pin is that pin's connection
  if (inner && project.components.some((c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sheet && pinsOf(c).some((q) => same(q, at)))) return project;
  const wires = project.wires.map((w) => {
    if (getItemSheetId(w, DEFAULT_SHEET_ID) !== sheet || w.points.length < 2) return w;
    const i = w.uuid === uuid ? index : inner ? [0, w.points.length - 1].find((k) => same(w.points[k], at)) : undefined;
    if (i === undefined) return w;
    const rest = { ...project, wires: project.wires.filter((o) => o.uuid !== w.uuid) };
    const held = (p: GridPt) => !same(p, at) && isConnectionPoint(rest, sheet, p);
    // Pins and branches on the runs next to the corner keep their place
    const spots = [
      ...rest.components.filter((c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sheet).flatMap(pinsOf),
      ...rest.wires.filter((o) => getItemSheetId(o, DEFAULT_SHEET_ID) === sheet).flatMap((o) => o.points),
    ];
    const pts: GridPt[] = [];
    let k = 0;
    w.points.forEach((p, n) => {
      if (n > 0) {
        const o = w.points[n - 1];
        const on = spots.filter((s) => onSegment(s, o, p) && !same(s, o) && !same(s, p));
        on.sort((s, r) => Math.hypot(s.x - o.x, s.y - o.y) - Math.hypot(r.x - o.x, r.y - o.y));
        pts.push(...on.filter((s, m) => m === 0 || !same(s, on[m - 1])));
      }
      if (n === i) k = pts.length;
      pts.push(p);
    });
    return { ...w, points: tidyPath(pullPoint(pts, k, to, 'ortho', held)) };
  });
  // Labels stay on their wire
  const carried = project.annotations?.map((q) => {
    if (!isLabelAnnotation(q) || getItemSheetId(q, DEFAULT_SHEET_ID) !== sheet) return q;
    if (inner && same(q, at)) return { ...q, x: to.x, y: to.y };
    const n = project.wires.findIndex((w, m) => wires[m] !== w && onWire(q, w.points));
    if (n < 0 || onWire(q, wires[n].points) || project.wires.some((w, m) => wires[m] === w && getItemSheetId(w, DEFAULT_SHEET_ID) === sheet && onWire(q, w.points))) return q;
    return { ...q, ...nearestOnWire(wires[n].points, q) };
  });
  return { components: project.components, wires, annotations: carried };
}

/** Lines the selected symbols up; their wires stretch along */
export function alignSchItems(project: SchItems, keys: Iterable<SchItemKey>, mode: 'left' | 'right' | 'top' | 'bottom' | 'spread-h' | 'spread-v'): SchItems {
  const ids = idsOf([...keys], 'comp');
  const list = project.components.filter((c) => ids.has(c.uuid));
  if (list.length < 2) return project;
  const across = mode === 'left' || mode === 'right' || mode === 'spread-h';
  const pos = (c: SchematicComponent) => (across ? c.x : c.y);
  const sorted = [...list].sort((a, b) => pos(a) - pos(b));
  const [lo, hi] = [pos(sorted[0]), pos(sorted[sorted.length - 1])];
  return sorted.reduce<SchItems>((p, c, i) => {
    const want = mode === 'left' || mode === 'top' ? lo : mode === 'right' || mode === 'bottom' ? hi : Math.round(lo + ((hi - lo) * i) / (sorted.length - 1));
    const d = want - pos(c);
    return d === 0 ? p : moveSchItems(p, [`comp:${c.uuid}`], across ? d : 0, across ? 0 : d, { tag: `al${i}` });
  }, project);
}

/** Names of nets that were separate before a change and are one afterwards */
export function joinedNets(before: ProjectGraph, after: ProjectGraph): string[][] {
  const was = new Map<string, string>();
  for (const n of extractNets(before)) for (const p of n.pins) was.set(`${p.componentUuid}:${p.pinNumber}`, n.name);
  return extractNets(after)
    .map((n) => [...new Set(n.pins.map((p) => was.get(`${p.componentUuid}:${p.pinNumber}`)).filter((v): v is string => Boolean(v)))])
    .filter((names) => names.length > 1);
}
