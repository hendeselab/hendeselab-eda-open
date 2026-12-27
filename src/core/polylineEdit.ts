/**
 * Pulling a drawn path into another shape. Used for board tracks (45° legs), schematic wires
 * (square legs) and a path that is still being drawn. Units do not matter as long as they agree.
 *
 * A point is "held" when something else sits on it (a pad, a via, another track): it never moves,
 * and a leg is added next to it instead.
 */
export type Pt = { x: number; y: number };
/** Direction of the legs added at a held point: `45` diagonal, `ortho` square */
export type LegStyle = '45' | 'ortho' | 'free';
type Held = (p: Pt) => boolean;

const EPS = 1e-6;
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
const len = (a: Pt) => Math.hypot(a.x, a.y);
const along = (p: Pt, d: Pt, k: number): Pt => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const same = (a: Pt, b: Pt, tol = EPS) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
const unit = (v: Pt): Pt => {
  const l = len(v);
  return l < EPS ? { x: 1, y: 0 } : { x: v.x / l, y: v.y / l };
};

/** Drops repeated points and points on a straight run (a run that turns back is kept) */
export function tidyPath(points: Pt[], tol = EPS, keep: Held = () => false): Pt[] {
  let pts = points.filter((p, i) => i === 0 || !same(p, points[i - 1], tol));
  if (pts.length === 1 && points.length > 1) pts = [points[0], points[points.length - 1]];
  for (let i = 1; i < pts.length - 1; ) {
    const u = sub(pts[i], pts[i - 1]);
    const v = sub(pts[i + 1], pts[i]);
    if (!keep(pts[i]) && Math.abs(cross(u, v)) <= Math.max(tol, EPS) * Math.max(len(u), len(v)) && dot(u, v) > 0) pts = pts.filter((_, k) => k !== i);
    else i++;
  }
  return pts;
}

export function nearestSegment(points: Pt[], p: Pt): { index: number; dist: number; at: Pt } {
  let best = { index: 0, dist: Infinity, at: points[0] };
  for (let i = 0; i < points.length - 1; i++) {
    const d = sub(points[i + 1], points[i]);
    const t = Math.max(0, Math.min(1, dot(sub(p, points[i]), d) / (dot(d, d) || 1)));
    const at = along(points[i], d, t);
    const dist = len(sub(p, at));
    if (dist < best.dist) best = { index: i, dist, at };
  }
  return best;
}

/**
 * Where a line through `on` with direction `d` meets the rest of the path. `chain` starts at the end
 * of the pulled segment and runs outwards; `inward` points from that end into the segment.
 */
function connect(chain: Pt[], on: Pt, d: Pt, inward: Pt, legs: LegStyle, held: Held): Pt[] {
  const leg = (from: Pt): Pt => {
    const foot = along(on, d, dot(sub(from, on), d));
    const h = len(sub(from, foot));
    if (h < EPS || legs !== '45') return foot;
    // A slanted segment leaves the held point straight, a straight one at 45°: both give 135° corners
    return along(foot, inward, h);
  };
  if (held(chain[0])) return [leg(chain[0]), ...chain];
  for (let k = 0; k < chain.length - 1; k++) {
    const [a, b] = [chain[k], chain[k + 1]];
    const v = sub(a, b);
    const c = cross(v, d);
    if (Math.abs(c) > EPS * len(v)) {
      const t = cross(sub(on, b), d) / c;
      if (t >= -1e-9) return [along(b, v, Math.max(0, t)), ...chain.slice(k + 1)];
    } else if (k === 0) return [leg(a), ...chain];
    // The segment was pulled past this corner: the corner disappears, unless something holds it
    if (held(b) || k === chain.length - 2) return [leg(b), ...chain.slice(k + 1)];
  }
  return [leg(chain[chain.length - 1]), chain[chain.length - 1]];
}

/** The path after its segment `index` was pulled so that it runs through `to`; it keeps its direction */
export function pullSegment(points: Pt[], index: number, to: Pt, legs: LegStyle, held: Held = () => false): Pt[] {
  const [a, b] = [points[index], points[index + 1]];
  if (!a || !b || same(a, b)) return points;
  const d = unit(sub(b, a));
  const back = { x: -d.x, y: -d.y };
  const before = points.slice(0, index + 1).reverse();
  const after = points.slice(index + 1);
  const n = { x: -d.y, y: d.x };
  const full = dot(sub(to, a), n);
  if (Math.abs(full) < EPS) return points;
  // Both ends of the path stay where they are
  const holds: Held = (p) => same(p, points[0]) || same(p, points[points.length - 1]) || held(p);
  const at = (offset: number) => {
    const on = along(a, n, offset);
    const left = connect(before, on, d, d, legs, holds);
    const right = connect(after, on, d, back, legs, holds);
    return { path: [...left.reverse(), ...right], ok: dot(sub(right[0], left[left.length - 1]), d) >= -EPS, left, right };
  };
  const whole = at(full);
  if (whole.ok) return whole.path;
  // Pulled so far that the neighbours meet: stop there
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (at(full * mid).ok) lo = mid;
    else hi = mid;
  }
  return at(full * lo).path;
}

/** The end of the path went to `to`. The last leg keeps its direction where the leg before it can give way */
function pullEnd(points: Pt[], to: Pt, legs: LegStyle, held: Held, turned = false): Pt[] {
  const n = points.length;
  if (n === 1) return [to];
  const [end, p] = [points[n - 1], points[n - 2]];
  if (legs !== 'free' && n >= 3 && !held(p) && !same(end, p)) {
    const d = unit(sub(end, p));
    const v = sub(p, points[n - 3]);
    const c = cross(v, d);
    if (Math.abs(c) > EPS * len(v)) {
      const t = cross(sub(to, points[n - 3]), d) / c;
      const x = along(points[n - 3], v, t);
      if (t > EPS && dot(sub(to, x), d) > EPS) return [...points.slice(0, n - 2), x, to];
    }
  }
  return [...points.slice(0, n - 1), ...bend(p, to, legs, same(end, p) ? { x: 1, y: 0 } : unit(sub(end, p)), turned), to];
}

/** Corner between two points: starts in the old direction when it can */
function bend(a: Pt, b: Pt, legs: LegStyle, prefer: Pt, turned: boolean): Pt[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const [ax, ay] = [Math.abs(dx), Math.abs(dy)];
  if (legs === 'free' || ax < EPS || ay < EPS) return [];
  if (legs === 'ortho') return [Math.abs(prefer.x) >= Math.abs(prefer.y) !== turned ? { x: b.x, y: a.y } : { x: a.x, y: b.y }];
  if (Math.abs(ax - ay) < EPS) return [];
  const m = Math.min(ax, ay);
  const diagonal = Math.abs(Math.abs(prefer.x) - Math.abs(prefer.y)) < 0.4;
  return [
    diagonal !== turned
      ? { x: a.x + Math.sign(dx) * m, y: a.y + Math.sign(dy) * m }
      : { x: b.x - Math.sign(dx) * m, y: b.y - Math.sign(dy) * m },
  ];
}

/** The path after its point `index` was pulled to `to`; its neighbours give way where they can */
export function pullPoint(points: Pt[], index: number, to: Pt, legs: LegStyle, held: Held = () => false): Pt[] {
  if (!points[index] || same(points[index], to)) return points;
  const holds: Held = (p) => same(p, points[0]) || same(p, points[points.length - 1]) || held(p);
  const left = (turned: boolean) => (index > 0 ? pullEnd(points.slice(0, index + 1), to, legs, holds, turned) : [to]);
  const right = (turned: boolean) => (index < points.length - 1 ? pullEnd(points.slice(index).reverse(), to, legs, holds, turned).reverse() : [to]);
  // Both sides must not reach the point along the same line: the path would run back over itself
  const back = (l: Pt[], q: Pt[]) => {
    if (l.length < 2 || q.length < 2) return false;
    const [u, v] = [sub(l[l.length - 2], to), sub(q[1], to)];
    return Math.abs(cross(u, v)) <= EPS * len(u) * len(v) && dot(u, v) > 0;
  };
  const tries: Array<[boolean, boolean]> = [[false, false], [false, true], [true, false], [true, true]];
  const [a, b] = tries.map(([p, q]) => [left(p), right(q)] as const).find(([l, q]) => !back(l, q)) ?? [left(false), right(false)];
  return [...a, ...b.slice(1)];
}
