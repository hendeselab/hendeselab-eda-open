/**
 * Shape-aware maze router with rip-up and reroute.
 *
 * Every connection is searched on a grid whose blocked cells come from exact
 * pad / track / via distances and the same scoped rules the DRC applies, so a
 * routed board is clean by construction rather than by luck. When a net cannot
 * get through, it may push aside earlier autorouted copper; the evicted net is
 * queued again and that spot becomes more expensive each time.
 *
 * Nets with a copper pour are dropped into their plane with a via instead of
 * being dragged across the board; inner plane layers are never used for tracks.
 */
import { itemsTouch } from './connectivity';
import { type FilledZone, fillCopperZones } from './copperPour';
import { keepoutPoly } from './boardGraphics';
import {
  type BoxMm,
  type PtMm,
  circlePoly,
  pointInIsland,
  pointInPoly,
  pointSegNearest,
  polyBox,
  polyTouchesIsland,
  polylinePolys,
  segSegNearest,
} from './geometry';
import { mmToNm, nmToMm } from './library';
import { NECK_MAX_LENGTH_MM, isFinePad, isNeckDown } from './neckdown';
import {
  type CopperItem,
  type CopperPad,
  type CopperTrack,
  type CopperVia,
  type PcbModel,
  buildPcbModel,
  itemPolys,
  netKey,
} from './pcbModel';
import { resolveEffectiveConstraints, resolveNetClassForNet } from './services';
import type { CopperLayer, PcbTrack, PcbVia, ProjectGraph } from './types';

export interface AutoRouteOptions {
  /** If true, clears existing tracks and vias before routing from scratch */
  ripUpExisting?: boolean;
  /** Routing grid pitch in mm (chosen from the finest pad pitch when omitted) */
  gridStepMm?: number;
  /** Upper bound on search time; unfinished nets are reported, never forced */
  timeBudgetMs?: number;
}

export interface AutoRouteResult {
  project: ProjectGraph;
  routedConnections: number;
  totalAttempted: number;
  failedNets: string[];
  addedTracks: number;
  addedVias: number;
  /** Times an autorouted net was evicted to let another one through */
  ripUps: number;
}

const HOLE_TO_HOLE_MM = 0.25;
const NECK_REACH_MM = 1.6;
/** Slack for cell-to-cell sampling, so grid approximations never cost clearance */
const GUARD_MM = 0.012;
const MAX_EVICTIONS = 12;

interface Routed {
  id: number;
  net: string;
  tracks: CopperTrack[];
  vias: CopperVia[];
  /** Holds a thin piece the design rules would not accept */
  badNeck?: boolean;
}

function distToItem(x: number, y: number, it: CopperItem): number {
  if (it.kind === 'via') return Math.max(0, Math.hypot(x - it.x, y - it.y) - it.diaMm / 2);
  if (it.kind === 'track') {
    if (it.region && pointInPoly(x, y, it.points)) return 0;
    let d = Infinity;
    for (let i = 1; i < it.points.length; i++) {
      const a = it.points[i - 1];
      const b = it.points[i];
      d = Math.min(d, pointSegNearest(x, y, a.x, a.y, b.x, b.y).dist);
    }
    return Math.max(0, d - it.widthMm / 2);
  }
  const hw = it.w / 2;
  const hh = it.h / 2;
  if (it.shape === 'round') return Math.max(0, Math.hypot(x - it.x, y - it.y) - Math.max(hw, hh));
  if (it.shape === 'oval') {
    const r = Math.min(hw, hh);
    const ex = hw - r;
    const ey = hh - r;
    return Math.max(0, pointSegNearest(x, y, it.x - ex, it.y - ey, it.x + ex, it.y + ey).dist - r);
  }
  return Math.hypot(Math.max(0, Math.abs(x - it.x) - hw), Math.max(0, Math.abs(y - it.y) - hh));
}

class Heap {
  private readonly k: number[] = [];
  private readonly v: number[] = [];
  get size(): number {
    return this.k.length;
  }
  push(key: number, val: number): void {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const { k, v } = this;
    const top = v[0];
    const lk = k.pop() as number;
    const lv = v.pop() as number;
    const n = k.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

function pickGridStep(model: PcbModel): number {
  const area = model.boardW * model.boardH;
  let pitch = Infinity;
  const byFp = new Map<string, CopperPad[]>();
  for (const p of model.pads) byFp.set(p.fpUuid, [...(byFp.get(p.fpUuid) ?? []), p]);
  for (const pads of byFp.values()) {
    for (let i = 1; i < pads.length; i++) {
      const d = Math.hypot(pads[i].x - pads[i - 1].x, pads[i].y - pads[i - 1].y);
      if (d > 0.05) pitch = Math.min(pitch, d);
    }
  }
  if (pitch < 1.0 && area <= 12_000) return 0.125;
  return area > 25_000 ? 0.5 : 0.25;
}

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [1, 1, Math.SQRT2],
  [0, 1, 1],
  [-1, 1, Math.SQRT2],
  [-1, 0, 1],
  [-1, -1, Math.SQRT2],
  [0, -1, 1],
  [1, -1, Math.SQRT2],
];

export function autoRouteProject(input: ProjectGraph, options: AutoRouteOptions = {}): AutoRouteResult {
  const started = Date.now();
  const budget = options.timeBudgetMs ?? 20_000;
  const base: ProjectGraph = options.ripUpExisting
    ? { ...input, pcb: { ...input.pcb, tracks: [], vias: [] } }
    : input;
  const model = buildPcbModel(base);
  const step = options.gridStepMm ?? pickGridStep(model);
  const half = step / 2; // blocked maps are kept at half pitch so diagonal moves are sampled mid-way

  // ── Layers ────────────────────────────────────────────────────────────────
  let zones: FilledZone[] = fillCopperZones(base, model);
  const isBoardPlane = (l: CopperLayer) =>
    l !== 'F.Cu' && l !== 'B.Cu' && zones.some((z) => z.layer === l && !z.zone.polygonMm);
  const layers = model.layers.filter((l) => !isBoardPlane(l));
  const L = layers.length;
  const pourLayer = layers.map((l) => zones.some((z) => z.layer === l));

  // ── Grid ──────────────────────────────────────────────────────────────────
  const box = polyBox(model.outline);
  const ox = Math.floor(box.minX / step) * step;
  const oy = Math.floor(box.minY / step) * step;
  const cols = Math.ceil((box.maxX - ox) / step) + 1;
  const rows = Math.ceil((box.maxY - oy) / step) + 1;
  const hc = cols * 2 - 1;
  const hr = rows * 2 - 1;
  const plane = cols * rows;
  const px = (c: number) => ox + c * step;
  const py = (r: number) => oy + r * step;

  // Distance to the nearest milled edge (only exact near the edge), −1 outside the board
  const edge = new Float32Array(hc * hr).fill(-1);
  {
    const EDGE_REACH = 4;
    const loops = [model.outline, ...model.cutouts];
    for (let r = 0; r < hr; r++) {
      // Even-odd scanline: board area minus cutouts
      const y = oy + r * half + 1e-7;
      const xs: number[] = [];
      for (const loop of loops) {
        for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
          const a = loop[j];
          const b = loop[i];
          if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - ox) / half));
        const c1 = Math.min(hc - 1, Math.floor((xs[k + 1] - ox) / half));
        if (c1 >= c0) edge.fill(EDGE_REACH, r * hc + c0, r * hc + c1 + 1);
      }
    }
    for (const loop of loops) {
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[j];
        const b = loop[i];
        const c0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - EDGE_REACH - ox) / half));
        const c1 = Math.min(hc - 1, Math.floor((Math.max(a.x, b.x) + EDGE_REACH - ox) / half));
        const r0 = Math.max(0, Math.ceil((Math.min(a.y, b.y) - EDGE_REACH - oy) / half));
        const r1 = Math.min(hr - 1, Math.floor((Math.max(a.y, b.y) + EDGE_REACH - oy) / half));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const k = r * hc + c;
            if (edge[k] <= 0) continue;
            const d = pointSegNearest(ox + c * half, oy + r * half, a.x, a.y, b.x, b.y).dist;
            if (d < edge[k]) edge[k] = d;
          }
        }
      }
    }
  }

  // ── Rules per net ─────────────────────────────────────────────────────────
  const boardMinW = nmToMm(base.pcb.minTrackWidthNm);
  const boardMinClr = Math.max(0.08, nmToMm(base.pcb.minClearanceNm));
  interface NetRules {
    /** Width the design rules ask for; `width` can be larger through the net class */
    ruleWidth: number;
    width: number;
    neck: number;
    clr: number;
    edgeClr: number;
    viaDia: number;
    viaDrill: number;
    viaOk: boolean;
  }
  const ruleCache = new Map<string, NetRules>();
  const rules = (net: string | null): NetRules => {
    const key = netKey(net);
    let r = ruleCache.get(key);
    if (!r) {
      let width = boardMinW;
      let clr = boardMinClr;
      let edgeClr = 0.2;
      let ring = 0.15;
      let viaOk = true;
      for (const layer of layers) {
        const c = resolveEffectiveConstraints(base, { netName: net ?? undefined, layer });
        width = Math.max(width, c.minWidthMm);
        clr = Math.max(clr, c.minClearanceMm);
        edgeClr = Math.max(edgeClr, c.minEdgeClearanceMm);
        ring = Math.max(ring, c.minAnnularRingMm);
        viaOk = viaOk && c.viaAllowed;
      }
      const cls = resolveNetClassForNet(base, net ?? undefined);
      const viaDrill = Math.max(0.2, cls.viaDrillMm);
      r = {
        ruleWidth: Math.max(boardMinW, width),
        width: Number(Math.max(width, cls.minWidthMm).toFixed(3)),
        neck: boardMinW,
        clr,
        edgeClr,
        viaDrill,
        viaDia: Math.max(cls.viaDiameterMm, viaDrill + 2 * ring),
        viaOk,
      };
      ruleCache.set(key, r);
    }
    return r;
  };

  // ── Copper state ──────────────────────────────────────────────────────────
  const fixed: CopperItem[] = [...model.pads.filter((p) => p.plated), ...model.tracks, ...model.vias];
  const bare = model.pads.filter((p) => !p.plated);
  const routed = new Map<number, Routed>();
  let nextId = 1;
  const heat = new Float32Array(plane * L); // grows where nets fight over the same cells

  // Blocked maps: 0 free, 1 occupied by rip-able copper, 2 hard
  const wide = Array.from({ length: L }, () => new Uint8Array(hc * hr));
  const neck = Array.from({ length: L }, () => new Uint8Array(hc * hr));
  const viaMap = new Uint8Array(hc * hr);

  const stamp = (map: Uint8Array, it: CopperItem, reach: number, value: 1 | 2) => {
    const segs: BoxMm[] =
      it.kind === 'track' && !it.region
        ? it.points.slice(1).map((b, i) => {
            const a = it.points[i];
            const w = it.widthMm / 2;
            return {
              minX: Math.min(a.x, b.x) - w,
              minY: Math.min(a.y, b.y) - w,
              maxX: Math.max(a.x, b.x) + w,
              maxY: Math.max(a.y, b.y) + w,
            };
          })
        : [it.box];
    for (const s of segs) {
      const c0 = Math.max(0, Math.ceil((s.minX - reach - ox) / half));
      const c1 = Math.min(hc - 1, Math.floor((s.maxX + reach - ox) / half));
      const r0 = Math.max(0, Math.ceil((s.minY - reach - oy) / half));
      const r1 = Math.min(hr - 1, Math.floor((s.maxY + reach - oy) / half));
      for (let r = r0; r <= r1; r++) {
        const y = oy + r * half;
        for (let c = c0; c <= c1; c++) {
          const i = r * hc + c;
          if (map[i] >= value) continue;
          if (distToItem(ox + c * half, y, it) < reach) map[i] = value;
        }
      }
    }
  };

  const allRouted = (): CopperItem[] => [...routed.values()].flatMap((r) => [...r.tracks, ...r.vias]);

  /** Rebuilds the blocked maps as seen by one net */
  const buildMaps = (net: string, R: NetRules) => {
    const key = netKey(net);
    const wReach = R.width / 2;
    const nReach = R.neck / 2;
    const vReach = R.viaDia / 2;
    for (let i = 0; i < edge.length; i++) {
      const w = edge[i] < R.edgeClr + wReach + 1e-3 ? 2 : 0;
      const nk = edge[i] < R.edgeClr + nReach + 1e-3 ? 2 : 0;
      for (let l = 0; l < L; l++) {
        wide[l][i] = w;
        neck[l][i] = nk;
      }
      viaMap[i] = edge[i] < R.edgeClr + vReach + 1e-3 ? 2 : 0;
    }
    for (const kz of base.pcb.keepoutZones ?? []) {
      const poly = keepoutPoly(kz);
      const pad: CopperTrack = {
        kind: 'track', uuid: kz.uuid, netName: null, layers, points: [...poly, poly[0]], widthMm: 0,
        polys: [poly], box: polyBox(poly), region: true,
      };
      layers.forEach((l, i) => {
        if (kz.layer !== 'All' && kz.layer !== l) return;
        if (kz.allow?.tracks) return;
        stamp(wide[i], pad, wReach + GUARD_MM, 2);
        stamp(neck[i], pad, nReach + GUARD_MM, 2);
      });
      if (!kz.allow?.vias) stamp(viaMap, pad, vReach + GUARD_MM, 2);
    }
    const put = (it: CopperItem, value: 1 | 2) => {
      const own = netKey(it.netName) === key && key !== '';
      if (!own) {
        const clr = Math.max(boardMinClr, R.clr, rules(it.netName).clr);
        const neckClr = it.kind === 'pad' ? boardMinClr : clr;
        layers.forEach((l, i) => {
          if (!it.layers.includes(l)) return;
          stamp(wide[i], it, clr + wReach + GUARD_MM, value);
          stamp(neck[i], it, neckClr + nReach + GUARD_MM, value);
        });
        stamp(viaMap, it, clr + vReach + GUARD_MM, value);
      } else if (it.kind === 'pad' && it.drillMm <= 0) {
        // No via-in-pad: solder would wick down an unfilled barrel
        stamp(viaMap, it, vReach, 2);
      }
      if (it.kind !== 'track' && it.drillMm > 0) {
        const slot = it.kind === 'pad' ? Math.max(it.slotLenMm, it.drillMm) : it.drillMm;
        const hole = { ...it, kind: 'via', diaMm: slot } as CopperVia;
        stamp(viaMap, hole, HOLE_TO_HOLE_MM + R.viaDrill / 2 + GUARD_MM, value);
      }
    };
    fixed.forEach((it) => put(it, 2));
    bare.forEach((it) => {
      const wall = { ...it, kind: 'via', diaMm: Math.max(it.drillMm, it.slotLenMm) } as unknown as CopperVia;
      layers.forEach((_, i) => {
        stamp(wide[i], wall, R.edgeClr + wReach, 2);
        stamp(neck[i], wall, R.edgeClr + nReach, 2);
      });
      stamp(viaMap, wall, R.edgeClr + vReach, 2);
    });
    allRouted().forEach((it) => put(it, 1));
  };

  // ── Net clustering ────────────────────────────────────────────────────────
  interface Cluster {
    items: CopperItem[];
    /** The net's pour already reaches this cluster */
    plane: boolean;
    pads: number;
  }
  // The first pass may aim at pour copper that only becomes live once a via lands on it.
  // Later passes trust just the refilled islands, so a pour cut in two counts as open.
  let trustPour = true;
  const pourIslands = (net: string) =>
    zones
      .filter((z) => netKey(z.netName) === netKey(net))
      .flatMap((z) =>
        (trustPour ? [...z.islands, ...z.removedIslands] : z.islands).map((island) => ({ layer: z.layer, island }))
      );
  const clustersOf = (net: string): Cluster[] => {
    const key = netKey(net);
    const items = [...fixed, ...allRouted()].filter((i) => netKey(i.netName) === key);
    const islands = pourIslands(net);
    const group = items.map((_, i) => i);
    const find = (i: number): number => {
      while (group[i] !== i) i = group[i] = group[group[i]];
      return i;
    };
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (find(i) !== find(j) && itemsTouch(items[i], items[j])) group[find(j)] = find(i);
      }
    }
    const onPlane = items.map(() => false);
    let anchor = -1;
    for (const isl of islands) {
      if (!trustPour) anchor = -1;
      items.forEach((it, i) => {
        if (!it.layers.includes(isl.layer)) return;
        if (!itemPolys(it).some((p) => polyTouchesIsland(p, isl.island))) return;
        onPlane[i] = true;
        if (anchor < 0) anchor = i;
        else group[find(i)] = find(anchor);
      });
    }
    const out = new Map<number, Cluster>();
    items.forEach((it, i) => {
      const k = find(i);
      const c = out.get(k) ?? { items: [], plane: false, pads: 0 };
      c.items.push(it);
      c.plane = c.plane || onPlane[i];
      if (it.kind === 'pad') c.pads++;
      out.set(k, c);
    });
    return [...out.values()].filter((c) => c.pads > 0);
  };

  // ── Search ────────────────────────────────────────────────────────────────
  const N = plane * L;
  const g = new Float32Array(N);
  const from = new Int32Array(N);
  const gen = new Int32Array(N);
  const done = new Int32Array(N);
  const target = new Int32Array(N);
  let epoch = 0;

  const cellsInside = (it: CopperItem, visit: (l: number, c: number, r: number) => void) => {
    const b = it.box;
    const c0 = Math.max(0, Math.ceil((b.minX - ox) / step - 1e-6));
    const c1 = Math.min(cols - 1, Math.floor((b.maxX - ox) / step + 1e-6));
    const r0 = Math.max(0, Math.ceil((b.minY - oy) / step - 1e-6));
    const r1 = Math.min(rows - 1, Math.floor((b.maxY - oy) / step + 1e-6));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (distToItem(px(c), py(r), it) > 1e-6) continue;
        it.layers.forEach((name) => {
          const l = layers.indexOf(name);
          if (l >= 0) visit(l, c, r);
        });
      }
    }
  };

  interface PathNode {
    l: number;
    c: number;
    r: number;
  }

  /** Tells whether a spot is close enough to a fine pad of this connection for thin copper */
  const finePadZone = (R: NetRules, src: Cluster, dst: Cluster[]): ((l: number, x: number, y: number) => boolean) | null => {
    const finePads = [...src.items, ...dst.flatMap((d) => d.items)].filter(
      (it): it is CopperPad => it.kind === 'pad' && isFinePad(it, R.ruleWidth, model)
    );
    if (finePads.length === 0) return null;
    return (l, x, y) =>
      finePads.some((p) => p.layers.includes(layers[l]) && Math.abs(x - p.x) <= p.w / 2 + NECK_REACH_MM && Math.abs(y - p.y) <= p.h / 2 + NECK_REACH_MM);
  };

  const search = (
    net: string,
    R: NetRules,
    src: Cluster,
    dst: Cluster[],
    allowSoft: boolean,
    allowNeck = true
  ): { path: PathNode[]; viaToPlane: boolean } | null => {
    epoch++;
    const nearFine = allowNeck ? finePadZone(R, src, dst) : null;
    /** 0 passable, 1 passable by evicting, 2 blocked */
    const blocked = (l: number, hcIdx: number, hrIdx: number): number => {
      const i = hrIdx * hc + hcIdx;
      const w = wide[l][i];
      if (w === 0 || !nearFine) return w;
      const k = neck[l][i];
      return k < w && nearFine(l, ox + hcIdx * half, oy + hrIdx * half) ? k : w;
    };
    const canVia = (i: number) => R.viaOk && (viaMap[i] === 0 || (allowSoft && viaMap[i] === 1));

    // Goals
    const goalBoxes: BoxMm[] = [];
    for (const d of dst) {
      for (const it of d.items) {
        goalBoxes.push(it.box);
        cellsInside(it, (l, c, r) => {
          target[l * plane + r * cols + c] = epoch;
        });
      }
    }
    const planes = src.plane ? [] : pourIslands(net);
    const planeAt = (l: number, x: number, y: number): 'here' | 'via' | null => {
      let via = false;
      for (const p of planes) {
        if (p.layer !== layers[l] && via) continue;
        if (!pointInIsland(x, y, p.island)) continue;
        if (p.layer === layers[l]) return 'here';
        via = true;
      }
      return via ? 'via' : null;
    };
    // Octile distance to the nearest goal; zero when a plane can be hit anywhere
    const h = (c: number, r: number): number => {
      if (planes.length > 0) return 0;
      const x = px(c);
      const y = py(r);
      let best = Infinity;
      for (const b of goalBoxes) {
        const dx = Math.max(b.minX - x, 0, x - b.maxX);
        const dy = Math.max(b.minY - y, 0, y - b.maxY);
        const d = Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
        if (d < best) best = d;
      }
      return best / step;
    };

    const heap = new Heap();
    for (const it of src.items) {
      cellsInside(it, (l, c, r) => {
        const i = l * plane + r * cols + c;
        if (gen[i] === epoch) return;
        const b = blocked(l, c * 2, r * 2);
        if (b === 2 || (b === 1 && !allowSoft)) return;
        gen[i] = epoch;
        // Leaving from the pad centre looks and solders better than from a corner
        g[i] = it.kind === 'pad' ? (Math.hypot(px(c) - it.x, py(r) - it.y) / step) * 0.6 : 0;
        from[i] = -1;
        heap.push(g[i] + h(c, r), i);
      });
    }

    const viaCost = 3 / step;
    let end = -1;
    let viaToPlane = false;
    let pops = 0;
    while (heap.size > 0) {
      const cur = heap.pop();
      if (done[cur] === epoch) continue;
      done[cur] = epoch;
      if ((++pops & 4095) === 0 && Date.now() - started > budget) return null;
      const l = Math.floor(cur / plane);
      const rem = cur - l * plane;
      const r = Math.floor(rem / cols);
      const c = rem - r * cols;
      if (target[cur] === epoch) {
        end = cur;
        break;
      }
      if (planes.length > 0 && from[cur] !== -1) {
        const p = planeAt(l, px(c), py(r));
        if (p === 'here' || (p === 'via' && canVia(r * 2 * hc + c * 2))) {
          end = cur;
          viaToPlane = p === 'via';
          break;
        }
      }
      const prev = from[cur];
      let pdc = 0;
      let pdr = 0;
      if (prev >= 0 && Math.floor(prev / plane) === l) {
        const prem = prev - l * plane;
        const pr = Math.floor(prem / cols);
        pdc = c - (prem - pr * cols);
        pdr = r - pr;
      }
      const layerCost = pourLayer[l] ? 1.35 : 1;
      for (const [dc, dr, len] of DIRS) {
        // No acute corners: the next step may turn at most 90°
        if ((pdc || pdr) && dc * pdc + dr * pdr < 0) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const ni = l * plane + nr * cols + nc;
        if (done[ni] === epoch) continue;
        const b = Math.max(blocked(l, nc * 2, nr * 2), blocked(l, c * 2 + dc, r * 2 + dr));
        if (b === 2 || (b === 1 && !allowSoft)) continue;
        const across = L > 1 && (l % 2 === 0 ? dr !== 0 && dc === 0 : dc !== 0 && dr === 0) ? 0.12 : 0;
        const bend = (pdc || pdr) && (dc !== pdc || dr !== pdr) ? (dc * pdc + dr * pdr === 0 ? 2.5 : 0.8) : 0;
        const ng = g[cur] + len * (layerCost + across) + bend + (b === 1 ? 6 / step / 4 + heat[ni] : 0);
        if (gen[ni] !== epoch || ng < g[ni] - 1e-4) {
          gen[ni] = epoch;
          g[ni] = ng;
          from[ni] = cur;
          heap.push(ng + h(nc, nr), ni);
        }
      }
      if (L > 1 && canVia(r * 2 * hc + c * 2)) {
        const soft = viaMap[r * 2 * hc + c * 2] === 1;
        for (let nl = 0; nl < L; nl++) {
          const ni = nl * plane + r * cols + c;
          if (nl === l || done[ni] === epoch) continue;
          const b = blocked(nl, c * 2, r * 2);
          if (b === 2 || (b === 1 && !allowSoft)) continue;
          const ng = g[cur] + viaCost + (soft ? 8 / step / 2 + heat[ni] : 0);
          if (gen[ni] !== epoch || ng < g[ni] - 1e-4) {
            gen[ni] = epoch;
            g[ni] = ng;
            from[ni] = cur;
            heap.push(ng + h(c, r), ni);
          }
        }
      }
    }
    if (end < 0) return null;
    const path: PathNode[] = [];
    for (let i = end; i >= 0; i = from[i]) {
      const l = Math.floor(i / plane);
      const rem = i - l * plane;
      const r = Math.floor(rem / cols);
      path.push({ l, c: rem - r * cols, r });
    }
    return { path: path.reverse(), viaToPlane };
  };

  // ── Path → copper ─────────────────────────────────────────────────────────
  const makeTrack = (net: string, l: number, pts: PtMm[], widthMm: number, uuid: string): CopperTrack => {
    const b = polyBox(pts);
    const w = widthMm / 2;
    return {
      kind: 'track',
      uuid,
      netName: net,
      layers: [layers[l]],
      points: pts,
      widthMm,
      polys: polylinePolys(pts, widthMm),
      box: { minX: b.minX - w, minY: b.minY - w, maxX: b.maxX + w, maxY: b.maxY + w },
    };
  };
  const runTag = input.revision + 1;
  const emit = (net: string, R: NetRules, path: PathNode[], viaToPlane: boolean, src: Cluster, dst: Cluster[], allowNeck = true): Routed => {
    const id = nextId++;
    const out: Routed = { id, net, tracks: [], vias: [] };
    const addVia = (n: PathNode) => {
      const x = px(n.c);
      const y = py(n.r);
      // A plated through-hole pad already joins the layers
      const pads = [...src.items, ...dst.flatMap((d) => d.items)];
      if (pads.some((p) => p.kind === 'pad' && p.drillMm > 0 && distToItem(x, y, p) === 0)) return;
      const poly = circlePoly(x, y, R.viaDia / 2);
      out.vias.push({
        kind: 'via', uuid: `via-auto-${runTag}-${id}-${out.vias.length}`, netName: net, layers: model.layers,
        x, y, diaMm: R.viaDia, drillMm: R.viaDrill, poly, box: polyBox(poly),
      });
    };
    // Split into runs of constant layer and width class
    type Run = { l: number; neck: boolean; nodes: PathNode[] };
    const runs: Run[] = [];
    // A step that pushes other copper aside keeps its full width
    const nearFine = allowNeck ? finePadZone(R, src, dst) : null;
    const isNeck = (a: PathNode, b: PathNode) =>
      nearFine !== null &&
      nearFine(a.l, (px(a.c) + px(b.c)) / 2, (py(a.r) + py(b.r)) / 2) &&
      Math.max(
        wide[a.l][a.r * 2 * hc + a.c * 2],
        wide[a.l][b.r * 2 * hc + b.c * 2],
        wide[a.l][(a.r + b.r) * hc + a.c + b.c]
      ) >
      Math.max(
        neck[a.l][a.r * 2 * hc + a.c * 2],
        neck[a.l][b.r * 2 * hc + b.c * 2],
        neck[a.l][(a.r + b.r) * hc + a.c + b.c]
      );
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      if (a.l !== b.l) {
        addVia(a);
        continue;
      }
      const nk = isNeck(a, b);
      const last = runs[runs.length - 1];
      const tail = last?.nodes[last.nodes.length - 1];
      if (last && last.l === a.l && last.neck === nk && tail === a) last.nodes.push(b);
      else runs.push({ l: a.l, neck: nk, nodes: [a, b] });
    }
    if (viaToPlane) addVia(path[path.length - 1]);

    // A thin piece counts as a neck-down only when it starts at the pad, so a short wide piece
    // between the pad and the thin one is narrowed as well
    const runLength = (r: Run) =>
      r.nodes.reduce((sum, n, i) => (i === 0 ? 0 : sum + Math.hypot(px(n.c) - px(r.nodes[i - 1].c), py(n.r) - py(r.nodes[i - 1].r))), 0);
    for (const fromEnd of [false, true]) {
      if (fromEnd) runs.reverse();
      let len = 0;
      let joined = 0;
      for (let i = 0; i < runs.length && runs[i].l === runs[0].l; i++) {
        const [a, b] = fromEnd ? [runs[i], runs[i - 1]] : [runs[i - 1], runs[i]];
        if (i > 0 && a.nodes[a.nodes.length - 1] !== b.nodes[0]) break;
        len += runLength(runs[i]);
        if (len > NECK_MAX_LENGTH_MM - 0.3) break;
        if (runs[i].neck) joined = i;
      }
      if (joined > 0) {
        const part = runs.splice(0, joined + 1);
        if (fromEnd) part.reverse();
        runs.unshift({ l: part[0].l, neck: true, nodes: part.flatMap((r, i) => (i === 0 ? r.nodes : r.nodes.slice(1))) });
      }
      if (fromEnd) runs.reverse();
    }

    // Finish on the exact pad centre when the grid only came close to it
    const centre = (n: PathNode, items: CopperItem[]): PtMm | null => {
      const x = px(n.c);
      const y = py(n.r);
      const pad = items.find(
        (it): it is CopperPad =>
          it.kind === 'pad' && it.layers.includes(layers[n.l]) && distToItem(x, y, it) === 0
      );
      if (!pad) return null;
      const d = Math.hypot(pad.x - x, pad.y - y);
      return d > 1e-6 && d <= step ? { x: pad.x, y: pad.y } : null;
    };
    runs.forEach((run, ri) => {
      const pts: PtMm[] = [];
      run.nodes.forEach((n, i) => {
        const p = { x: px(n.c), y: py(n.r) };
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        if (i > 1 && a && b && Math.abs((b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)) < 1e-9) pts[pts.length - 1] = p;
        else pts.push(p);
      });
      if (ri === 0 && run.nodes[0] === path[0]) {
        const s = centre(path[0], src.items);
        if (s) pts.unshift(s);
      }
      const tail = path[path.length - 1];
      if (ri === runs.length - 1 && run.nodes[run.nodes.length - 1] === tail && !viaToPlane) {
        const e = centre(tail, dst.flatMap((d) => d.items));
        if (e) pts.push(e);
      }
      const track = makeTrack(net, run.l, pts, run.neck ? R.neck : R.width, `trk-auto-${runTag}-${id}-${ri}`);
      out.tracks.push(track);
      // The design rule check judges necks by the same function
      if (run.neck && !isNeckDown(track, model, R.ruleWidth)) out.badNeck = true;
    });
    return out;
  };

  /** Autorouted nets whose copper is now too close to the new route */
  const conflicts = (n: Routed): number[] => {
    const hit: number[] = [];
    const Rn = rules(n.net);
    for (const o of routed.values()) {
      if (o.id === n.id || netKey(o.net) === netKey(n.net)) continue;
      const clr = Math.max(boardMinClr, Rn.clr, rules(o.net).clr) - 1e-3;
      const near = (a: BoxMm, b: BoxMm) =>
        a.minX - clr < b.maxX && b.minX - clr < a.maxX && a.minY - clr < b.maxY && b.minY - clr < a.maxY;
      const viaTrack = (v: CopperVia, t: CopperTrack) =>
        near(v.box, t.box) && distToItem(v.x, v.y, t) - v.diaMm / 2 < clr;
      const trackTrack = (a: CopperTrack, b: CopperTrack) => {
        if (a.layers[0] !== b.layers[0] || !near(a.box, b.box)) return false;
        const need = clr + (a.widthMm + b.widthMm) / 2;
        for (let i = 1; i < a.points.length; i++) {
          for (let j = 1; j < b.points.length; j++) {
            const [p, q, s, t] = [a.points[i - 1], a.points[i], b.points[j - 1], b.points[j]];
            if (segSegNearest(p.x, p.y, q.x, q.y, s.x, s.y, t.x, t.y).dist < need) return true;
          }
        }
        return false;
      };
      const clash =
        n.tracks.some((t) => o.tracks.some((u) => trackTrack(t, u)) || o.vias.some((v) => viaTrack(v, t))) ||
        n.vias.some(
          (v) =>
            o.tracks.some((t) => viaTrack(v, t)) ||
            o.vias.some((w) => Math.hypot(v.x - w.x, v.y - w.y) - (v.diaMm + w.diaMm) / 2 < clr)
        );
      if (clash) hit.push(o.id);
    }
    return hit;
  };

  // ── Main loop ─────────────────────────────────────────────────────────────
  const netNames = model.nets.map((n) => n.name);
  const openCount = (net: string) => Math.max(0, clustersOf(net).length - 1);
  const opensAtStart = new Map(netNames.map((n) => [n, openCount(n)] as const));
  const totalAttempted = [...opensAtStart.values()].reduce((a, b) => a + b, 0);
  const spread = (net: string) => {
    const pads = model.pads.filter((p) => netKey(p.netName) === netKey(net));
    if (pads.length === 0) return 0;
    const b = polyBox(pads);
    return b.maxX - b.minX + b.maxY - b.minY;
  };
  const planeNets = new Set(zones.map((z) => netKey(z.netName)));
  // Controlled nets first, then short signals; plane nets only need stubs, so they go early
  const order = (net: string) =>
    (planeNets.has(netKey(net)) ? 0 : rules(net).viaOk ? 1000 : 500) + spread(net);
  let queue = netNames.filter((n) => (opensAtStart.get(n) ?? 0) > 0).sort((a, b) => order(a) - order(b));
  const evictions = new Map<string, number>();
  const failed = new Set<string>();
  let ripUps = 0;

  const routeNet = (net: string): void => {
    const R = rules(net);
    buildMaps(net, R);
    const stuck = new Set<string>(); // clusters that found no way out this time
    const idOf = (c: Cluster) => c.items.map((i) => i.uuid).sort()[0];
    for (let guard = 0; guard < 200; guard++) {
      const clusters = clustersOf(net).sort((a, b) => a.items.length - b.items.length);
      if (clusters.length < 2) return;
      const open = clusters.filter((c) => !stuck.has(idOf(c)));
      const src = open.find((c) => !c.plane) ?? open[0];
      if (!src) return;
      const dst = clusters.filter((c) => c !== src);
      let found = search(net, R, src, dst, false);
      let made = found && emit(net, R, found.path, found.viaToPlane, src, dst);
      let evict = false;
      if (made?.badNeck) {
        // Thin copper away from the pad that asks for it: look for a way at full width
        const full = search(net, R, src, dst, false, false);
        if (full) {
          found = full;
          made = emit(net, R, full.path, full.viaToPlane, src, dst, false);
        }
      }
      if ((!found || made?.badNeck) && (evictions.get(net) ?? 0) < MAX_EVICTIONS) {
        const thin = !made?.badNeck;
        const pushed = search(net, R, src, dst, true, thin);
        if (pushed) {
          found = pushed;
          made = emit(net, R, pushed.path, pushed.viaToPlane, src, dst, thin);
          evict = true;
        }
      }
      if (!found || !made) {
        failed.add(net);
        stuck.add(idOf(src));
        continue;
      }
      routed.set(made.id, made);
      // Own copper never blocks its net, but the new drill hits need their web of laminate
      for (const v of made.vias) {
        stamp(viaMap, { ...v, diaMm: v.drillMm }, HOLE_TO_HOLE_MM + R.viaDrill / 2 + GUARD_MM, 1);
      }
      if (!evict) continue;
      evictions.set(net, (evictions.get(net) ?? 0) + 1);
      for (const n of found.path) heat[n.l * plane + n.r * cols + n.c] += 4;
      for (const id of conflicts(made)) {
        const loser = routed.get(id);
        if (!loser) continue;
        routed.delete(id);
        ripUps++;
        failed.delete(loser.net);
        if (!queue.includes(loser.net)) queue.push(loser.net);
      }
      buildMaps(net, R);
    }
  };

  const project = (): ProjectGraph => ({
    ...base,
    pcb: {
      ...base.pcb,
      tracks: [
        ...base.pcb.tracks,
        ...[...routed.values()].flatMap((r) =>
          r.tracks.map(
            (t): PcbTrack => ({
              uuid: t.uuid,
              netName: r.net,
              layer: t.layers[0],
              widthNm: mmToNm(t.widthMm),
              points: t.points.map((p) => ({ xNm: mmToNm(p.x), yNm: mmToNm(p.y) })),
            })
          )
        ),
      ],
      vias: [
        ...base.pcb.vias,
        ...[...routed.values()].flatMap((r) =>
          r.vias.map(
            (v): PcbVia => ({
              uuid: v.uuid,
              netName: r.net,
              xNm: mmToNm(v.x),
              yNm: mmToNm(v.y),
              diameterNm: mmToNm(v.diaMm),
              drillNm: mmToNm(v.drillMm),
              protection: 'tented',
            })
          )
        ),
      ],
    },
  });

  // Tracks laid on a pour layer cut the pour, so refill and re-check until stable
  for (let pass = 0; pass < 4; pass++) {
    while (queue.length > 0 && Date.now() - started < budget) {
      const net = queue.shift() as string;
      routeNet(net);
    }
    queue.forEach((n) => failed.add(n));
    if (zones.length === 0) break;
    zones = fillCopperZones(project());
    trustPour = false;
    const reopened = netNames.filter((n) => planeNets.has(netKey(n)) && openCount(n) > 0);
    if (reopened.length === 0 || Date.now() - started > budget) break;
    queue = reopened;
    reopened.forEach((n) => failed.delete(n));
  }

  const result = project();
  const stillOpen = netNames.filter((n) => openCount(n) > 0);
  const openNow = stillOpen.reduce((s, n) => s + openCount(n), 0);
  const addedTracks = result.pcb.tracks.length - base.pcb.tracks.length;
  const addedVias = result.pcb.vias.length - base.pcb.vias.length;
  const routedConnections = Math.max(0, totalAttempted - openNow);
  const now = new Date().toISOString();
  return {
    project: {
      ...result,
      revision: input.revision + 1,
      updatedAt: now,
      auditLog: [
        {
          id: `aud-autoroute-${started}`,
          timestamp: now,
          action: 'Otomatik Yönlendirme (Auto-Route)',
          module: 'PCB',
          detail: `${routedConnections}/${totalAttempted} bağlantı yönlendirildi (+${addedTracks} yol, +${addedVias} via, ${ripUps} söküp yeniden çizme).`,
        },
        ...input.auditLog,
      ],
    },
    routedConnections,
    totalAttempted,
    failedNets: stillOpen,
    addedTracks,
    addedVias,
    ripUps,
  };
}
