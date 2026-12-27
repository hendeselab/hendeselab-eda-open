/**
 * Blocks and other shapes on the schematic sheet: their handles, resizing, and blocks with a free
 * outline. A free block is a section frame that carries its corners in `points`; `x`…`y2` then hold
 * the box around them. Everything is in sheet grid units.
 */
import type { SchematicAnnotation } from './types';

type Pt = { x: number; y: number };

/** `nw`…`w` on boxes, `p3` corner 3 and `m3` the middle of the edge after corner 3, `r` radius, `a`/`b` line ends */
export interface ShapeHandle extends Pt {
  id: string;
  cursor: string;
}

const BOXES = new Set(['section-box', 'sheet-block', 'textbox', 'rect']);
/** Smallest size at which title and border can still be read */
const MIN: Record<string, [number, number]> = { 'section-box': [3, 2], 'sheet-block': [5, 3], textbox: [2, 1], rect: [1, 1] };

export const isBlock = (a: SchematicAnnotation): boolean => a.type === 'section-box' || a.type === 'sheet-block';
export const isFreeBlock = (a: SchematicAnnotation): boolean => a.type === 'section-box' && (a.points?.length ?? 0) >= 3;
export const isResizable = (a: SchematicAnnotation): boolean => BOXES.has(a.type) || a.type === 'circle' || a.type === 'line' || a.type === 'bus';

/** Box of a shape with the corners in order, never smaller than what is drawn */
export function shapeBox(a: SchematicAnnotation): { x: number; y: number; x2: number; y2: number } {
  const pts = a.points?.length ? a.points : [{ x: a.x, y: a.y }, { x: a.x2 ?? a.x + 4, y: a.y2 ?? a.y + 3 }];
  const [x, y] = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y))];
  const [w, h] = a.points?.length ? [0, 0] : (MIN[a.type] ?? [0, 0]);
  return { x, y, x2: Math.max(x + w, ...pts.map((p) => p.x)), y2: Math.max(y + h, ...pts.map((p) => p.y)) };
}

export function shapeHandles(a: SchematicAnnotation): ShapeHandle[] {
  if (isFreeBlock(a) || (a.type === 'bus' && a.points)) {
    const pts = a.points!;
    const corners = pts.map((p, i) => ({ ...p, id: `p${i}`, cursor: 'move' }));
    const edges = pts
      .map((p, i) => ({ p, q: pts[(i + 1) % pts.length], i }))
      .filter(({ i }) => a.type !== 'bus' || i < pts.length - 1)
      .map(({ p, q, i }) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, id: `m${i}`, cursor: 'copy' }));
    return [...corners, ...edges];
  }
  if (BOXES.has(a.type)) {
    const { x, y, x2, y2 } = shapeBox(a);
    const [mx, my] = [(x + x2) / 2, (y + y2) / 2];
    return [
      { id: 'nw', x, y, cursor: 'nwse-resize' },
      { id: 'n', x: mx, y, cursor: 'ns-resize' },
      { id: 'ne', x: x2, y, cursor: 'nesw-resize' },
      { id: 'e', x: x2, y: my, cursor: 'ew-resize' },
      { id: 'se', x: x2, y: y2, cursor: 'nwse-resize' },
      { id: 's', x: mx, y: y2, cursor: 'ns-resize' },
      { id: 'sw', x, y: y2, cursor: 'nesw-resize' },
      { id: 'w', x, y: my, cursor: 'ew-resize' },
    ];
  }
  const end = { x: a.x2 ?? a.x + 4, y: a.y2 ?? a.y + 3 };
  if (a.type === 'circle') return [{ id: 'r', x: a.x + Math.max(0.7, Math.hypot(end.x - a.x, end.y - a.y)), y: a.y, cursor: 'ew-resize' }];
  if (a.type === 'line') return [{ id: 'a', x: a.x, y: a.y, cursor: 'move' }, { id: 'b', ...end, cursor: 'move' }];
  return [];
}

const boxed = (a: SchematicAnnotation, points: Pt[]): SchematicAnnotation => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { ...a, points, x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
};

/** The shape after its handle `id` was dragged to `to`. Dragging the middle of an edge adds a corner there */
export function dragShapeHandle(a: SchematicAnnotation, id: string, to: Pt): SchematicAnnotation {
  if (a.points?.length && /^[pm]\d+$/.test(id)) {
    const i = Number(id.slice(1));
    const pts = id[0] === 'p' ? a.points.map((p, k) => (k === i ? { ...to } : p)) : [...a.points.slice(0, i + 1), { ...to }, ...a.points.slice(i + 1)];
    return a.type === 'bus' ? { ...a, points: pts, x: pts[0].x, y: pts[0].y } : boxed(a, pts);
  }
  if (a.type === 'circle') return { ...a, x2: a.x + Math.max(1, Math.round(Math.hypot(to.x - a.x, to.y - a.y))), y2: a.y };
  if (a.type === 'line') return id === 'a' ? { ...a, x: to.x, y: to.y } : { ...a, x2: to.x, y2: to.y };
  const [w, h] = MIN[a.type] ?? [1, 1];
  const b = shapeBox(a);
  if (id.includes('w')) b.x = Math.min(to.x, b.x2 - w);
  if (id.includes('e')) b.x2 = Math.max(to.x, b.x + w);
  if (id.includes('n')) b.y = Math.min(to.y, b.y2 - h);
  if (id.includes('s')) b.y2 = Math.max(to.y, b.y + h);
  return { ...a, ...b };
}

/** Removes a corner; an outline keeps at least three, a bus two */
export function removeCorner(a: SchematicAnnotation, index: number): SchematicAnnotation {
  const pts = a.points ?? [];
  if (index < 0 || index >= pts.length || pts.length <= (a.type === 'bus' ? 2 : 3)) return a;
  const rest = pts.filter((_, i) => i !== index);
  return a.type === 'bus' ? { ...a, points: rest, x: rest[0].x, y: rest[0].y } : boxed(a, rest);
}

/** Sets place and size of a block by numbers; a free outline is scaled into the new box */
export function placeShape(a: SchematicAnnotation, to: { x: number; y: number; w: number; h: number }): SchematicAnnotation {
  const b = shapeBox(a);
  const [minW, minH] = MIN[a.type] ?? [1, 1];
  const [w, h] = [Math.max(minW, to.w), Math.max(minH, to.h)];
  if (a.points?.length && a.type === 'section-box') {
    const [sx, sy] = [w / Math.max(1e-6, b.x2 - b.x), h / Math.max(1e-6, b.y2 - b.y)];
    return boxed(a, a.points.map((p) => ({ x: Math.round(to.x + (p.x - b.x) * sx), y: Math.round(to.y + (p.y - b.y) * sy) })));
  }
  return { ...a, x: to.x, y: to.y, x2: to.x + w, y2: to.y + h };
}

const same = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;
const straight = (a: Pt, b: Pt, c: Pt) => Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < 1e-9;
const area = (pts: Pt[]) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;

/** Corners of a closed outline without repeats and points on a straight edge; null when it encloses nothing */
export function cleanOutline(points: Pt[]): Pt[] | null {
  let pts = points.filter((p, i) => i === 0 || !same(p, points[i - 1]));
  while (pts.length > 1 && same(pts[0], pts[pts.length - 1])) pts = pts.slice(0, -1);
  for (let i = 0; i < pts.length && pts.length > 2; ) {
    if (straight(pts[(i + pts.length - 1) % pts.length], pts[i], pts[(i + 1) % pts.length])) {
      pts = pts.filter((_, k) => k !== i);
      i = 0;
    } else i++;
  }
  return pts.length >= 3 && area(pts) >= 1 ? pts : null;
}

/** A hand-drawn loop as an outline on the grid: small wobbles are dropped (Douglas-Peucker) */
export function outlineFromStroke(stroke: Pt[], tolerance = 0.7): Pt[] | null {
  if (stroke.length < 3) return null;
  const thin = (pts: Pt[]): Pt[] => {
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let [far, at] = [0, 0];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d = len < 1e-9 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
      if (d > far) [far, at] = [d, i];
    }
    return far > tolerance ? [...thin(pts.slice(0, at + 1)).slice(0, -1), ...thin(pts.slice(at))] : [a, b];
  };
  return cleanOutline(thin([...stroke, stroke[0]]).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })));
}

export function freeBlock(uuid: string, sheetId: string, points: Pt[], text: string, color = '#3B82F6'): SchematicAnnotation {
  return boxed({ uuid, type: 'section-box', sheetId, x: 0, y: 0, text, color }, points);
}

/** Point inside a box or a free outline (border included for boxes) */
export function insideShape(a: SchematicAnnotation, p: Pt): boolean {
  const b = shapeBox(a);
  if (p.x < b.x || p.x > b.x2 || p.y < b.y || p.y > b.y2) return false;
  if (!isFreeBlock(a)) return true;
  let hit = false;
  const pts = a.points!;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [q, r] = [pts[i], pts[j]];
    if (q.y > p.y !== r.y > p.y && p.x < ((r.x - q.x) * (p.y - q.y)) / (r.y - q.y) + q.x) hit = !hit;
  }
  return hit;
}

/** Where the title of a free block starts: the left end of its topmost edge */
export function titleSpot(a: SchematicAnnotation): Pt {
  if (!isFreeBlock(a)) return { x: shapeBox(a).x, y: shapeBox(a).y };
  const pts = a.points!;
  let best: { y: number; x: number; w: number } | null = null;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const w = Math.abs(q.x - p.x);
    const y = Math.max(p.y, q.y);
    if (w >= 1.5 && Math.abs(q.y - p.y) <= w && (!best || y < best.y)) best = { y, x: Math.min(p.x, q.x), w };
  });
  const found = best as { y: number; x: number } | null;
  return found ? { x: found.x, y: found.y } : { x: shapeBox(a).x, y: shapeBox(a).y };
}
