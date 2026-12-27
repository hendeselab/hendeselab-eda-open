/**
 * Exact polygon geometry kernel shared by the copper-pour engine, DRC, Gerber
 * verification and autorouter. Wraps Clipper2 with millimetre inputs/outputs and
 * a 10 nm integer grid, so coordinate products stay inside the 2^53 safe range
 * for boards up to several metres.
 */
import {
  ClipType,
  EndType,
  FillRule,
  JoinType,
  PolyTree64,
  type Path64,
  type Paths64,
  type PolyPath64,
  areaPaths,
  booleanOpWithPolyTree,
  difference,
  inflatePaths,
  intersect,
  simplifyPaths,
  union,
} from 'clipper2-ts';

export interface PtMm {
  x: number;
  y: number;
}
export type PolyMm = PtMm[];

/** A connected copper region: one outer contour plus its holes (all in mm) */
export interface PolyIsland {
  outer: PolyMm;
  holes: PolyMm[];
  areaMm2: number;
}

export interface BoxMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const SCALE = 100_000; // 1 unit = 10 nm
const ARC_TOL_MM = 0.004;

const toPath = (poly: PolyMm): Path64 =>
  poly.map((p) => ({ x: Math.round(p.x * SCALE), y: Math.round(p.y * SCALE) })) as Path64;
const toPaths = (polys: PolyMm[]): Paths64 => polys.map(toPath);
const fromPath = (path: Path64): PolyMm => path.map((p) => ({ x: p.x / SCALE, y: p.y / SCALE }));
const fromPaths = (paths: Paths64): PolyMm[] => paths.map(fromPath);

/** Ensures consistent winding so NonZero union never cancels mirrored contours */
function orient(poly: PolyMm): PolyMm {
  return signedArea(poly) < 0 ? [...poly].reverse() : poly;
}

export function signedArea(poly: PolyMm): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return a / 2;
}

// ── Primitive builders ──────────────────────────────────────────────────────

function arcSteps(radiusMm: number): number {
  if (radiusMm <= ARC_TOL_MM) return 8;
  const step = 2 * Math.acos(Math.max(0, 1 - ARC_TOL_MM / radiusMm));
  return Math.min(96, Math.max(16, Math.ceil((2 * Math.PI) / step / 4) * 4));
}

export function circlePoly(cx: number, cy: number, r: number): PolyMm {
  const n = arcSteps(r);
  const out: PolyMm = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

export function rectPoly(minX: number, minY: number, maxX: number, maxY: number): PolyMm {
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

export function polylinePolys(points: PtMm[], widthMm: number): PolyMm[] {
  const clean = points.filter(
    (p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-6
  );
  if (clean.length === 0 || widthMm <= 0) return [];
  if (clean.length === 1) return [circlePoly(clean[0].x, clean[0].y, widthMm / 2)];
  return fromPaths(
    inflatePaths(
      [toPath(clean)],
      (widthMm / 2) * SCALE,
      JoinType.Round,
      EndType.Round,
      2,
      ARC_TOL_MM * SCALE
    )
  );
}

export function shapePoly(
  shape: 'rect' | 'round' | 'oval',
  cx: number,
  cy: number,
  w: number,
  h: number
): PolyMm {
  if (shape === 'round') return circlePoly(cx, cy, Math.max(w, h) / 2);
  if (shape === 'oval' && Math.abs(w - h) > 1e-6) {
    const r = Math.min(w, h) / 2;
    const half = Math.max(w, h) / 2 - r;
    const a = w > h ? { x: cx - half, y: cy } : { x: cx, y: cy - half };
    const b = w > h ? { x: cx + half, y: cy } : { x: cx, y: cy + half };
    return polylinePolys([a, b], r * 2)[0];
  }
  if (shape === 'oval') return circlePoly(cx, cy, w / 2);
  return rectPoly(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
}

// ── Boolean operations ──────────────────────────────────────────────────────

export function unionPolys(polys: PolyMm[]): PolyMm[] {
  if (polys.length === 0) return [];
  return fromPaths(union(toPaths(polys.map(orient)), FillRule.NonZero));
}

/** Union that respects contour winding (use when the input already contains holes) */
export function mergeRegions(a: PolyMm[], b: PolyMm[]): PolyMm[] {
  return fromPaths(union(toPaths(a), toPaths(b), FillRule.NonZero));
}

export function subtractPolys(subject: PolyMm[], clip: PolyMm[]): PolyMm[] {
  if (subject.length === 0) return [];
  if (clip.length === 0) return subject;
  return fromPaths(difference(toPaths(subject), toPaths(clip), FillRule.NonZero));
}

export function intersectPolys(a: PolyMm[], b: PolyMm[]): PolyMm[] {
  if (a.length === 0 || b.length === 0) return [];
  return fromPaths(intersect(toPaths(a), toPaths(b), FillRule.NonZero));
}

export function regionArea(polys: PolyMm[]): number {
  return polys.length === 0 ? 0 : Math.abs(areaPaths(toPaths(polys))) / (SCALE * SCALE);
}

export function offsetPolys(polys: PolyMm[], deltaMm: number): PolyMm[] {
  if (polys.length === 0 || Math.abs(deltaMm) < 1e-9) return polys;
  return fromPaths(
    inflatePaths(
      toPaths(polys),
      deltaMm * SCALE,
      JoinType.Round,
      EndType.Polygon,
      2,
      ARC_TOL_MM * SCALE
    )
  );
}

export function simplifyRegion(polys: PolyMm[], epsMm: number): PolyMm[] {
  return polys.length === 0 ? [] : fromPaths(simplifyPaths(toPaths(polys), epsMm * SCALE, true));
}

/** Splits a region into connected islands with explicit hole ownership */
export function toIslands(polys: PolyMm[]): PolyIsland[] {
  if (polys.length === 0) return [];
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Union, toPaths(polys), null, tree, FillRule.NonZero);
  const out: PolyIsland[] = [];
  const visitOuter = (node: PolyPath64): void => {
    if (!node.poly) return;
    const outer = fromPath(node.poly);
    const holes: PolyMm[] = [];
    for (let i = 0; i < node.count; i++) {
      const holeNode = node.child(i) as PolyPath64;
      if (holeNode.poly) holes.push(fromPath(holeNode.poly));
      for (let k = 0; k < holeNode.count; k++) visitOuter(holeNode.child(k) as PolyPath64);
    }
    const areaMm2 =
      Math.abs(signedArea(outer)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
    out.push({ outer, holes, areaMm2 });
  };
  for (let i = 0; i < tree.count; i++) visitOuter(tree.child(i) as PolyPath64);
  return out.sort((a, b) => b.areaMm2 - a.areaMm2);
}

export function islandToRegion(island: PolyIsland): PolyMm[] {
  return [
    orient(island.outer),
    ...island.holes.map((h) => (signedArea(h) > 0 ? [...h].reverse() : h)),
  ];
}

// ── Predicates & distances ──────────────────────────────────────────────────

export function pointInPoly(x: number, y: number, poly: PolyMm): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInIsland(x: number, y: number, island: PolyIsland): boolean {
  return pointInPoly(x, y, island.outer) && !island.holes.some((h) => pointInPoly(x, y, h));
}

export function polyBox(poly: PolyMm): BoxMm {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function boxesNear(a: BoxMm, b: BoxMm, gap = 0): boolean {
  return (
    a.minX - gap <= b.maxX &&
    b.minX - gap <= a.maxX &&
    a.minY - gap <= b.maxY &&
    b.minY - gap <= a.maxY
  );
}

export interface NearestResult {
  dist: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export function pointSegNearest(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 < 1e-14 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, dist: Math.hypot(px - x, py - y) };
}

export function segSegNearest(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): NearestResult {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) > 1e-12) {
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
    const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      const x = ax + t * rx;
      const y = ay + t * ry;
      return { dist: 0, ax: x, ay: y, bx: x, by: y };
    }
  }
  const c1 = pointSegNearest(ax, ay, cx, cy, dx, dy);
  const c2 = pointSegNearest(bx, by, cx, cy, dx, dy);
  const c3 = pointSegNearest(cx, cy, ax, ay, bx, by);
  const c4 = pointSegNearest(dx, dy, ax, ay, bx, by);
  let best: NearestResult = { dist: c1.dist, ax, ay, bx: c1.x, by: c1.y };
  if (c2.dist < best.dist) best = { dist: c2.dist, ax: bx, ay: by, bx: c2.x, by: c2.y };
  if (c3.dist < best.dist) best = { dist: c3.dist, ax: c3.x, ay: c3.y, bx: cx, by: cy };
  if (c4.dist < best.dist) best = { dist: c4.dist, ax: c4.x, ay: c4.y, bx: dx, by: dy };
  return best;
}

/** Exact copper-to-copper distance between two filled polygons (0 when touching/overlapping) */
export function polyPolyNearest(a: PolyMm, b: PolyMm): NearestResult {
  if (a.length && pointInPoly(a[0].x, a[0].y, b)) {
    return { dist: 0, ax: a[0].x, ay: a[0].y, bx: a[0].x, by: a[0].y };
  }
  if (b.length && pointInPoly(b[0].x, b[0].y, a)) {
    return { dist: 0, ax: b[0].x, ay: b[0].y, bx: b[0].x, by: b[0].y };
  }
  let best: NearestResult = { dist: Infinity, ax: 0, ay: 0, bx: 0, by: 0 };
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    for (let k = 0, l = b.length - 1; k < b.length; l = k++) {
      const r = segSegNearest(a[j].x, a[j].y, a[i].x, a[i].y, b[l].x, b[l].y, b[k].x, b[k].y);
      if (r.dist < best.dist) {
        best = r;
        if (r.dist === 0) return best;
      }
    }
  }
  return best;
}

/** Distance from a polygon to an outline edge loop (used for copper-to-edge rules) */
export function polyToLoopNearest(poly: PolyMm, loop: PolyMm): NearestResult {
  let best: NearestResult = { dist: Infinity, ax: 0, ay: 0, bx: 0, by: 0 };
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    for (let k = 0, l = loop.length - 1; k < loop.length; l = k++) {
      const r = segSegNearest(
        poly[j].x, poly[j].y, poly[i].x, poly[i].y,
        loop[l].x, loop[l].y, loop[k].x, loop[k].y
      );
      if (r.dist < best.dist) best = r;
    }
  }
  return best;
}

export function polyTouchesIsland(poly: PolyMm, island: PolyIsland): boolean {
  if (!boxesNear(polyBox(poly), polyBox(island.outer))) return false;
  return regionArea(intersectPolys([orient(poly)], islandToRegion(island))) > 1e-5;
}
