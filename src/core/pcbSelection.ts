/**
 * Picking and group editing on the board. Items are addressed as "kind:uuid",
 * so one selection can hold parts, tracks, vias, drawings, zones and rule areas.
 */
import {
  graphicDistance,
  graphicPolys,
  keepoutPoly,
  moveGraphicHandle,
  graphicHandles,
  rotateGraphic90,
  translateGraphic,
} from './boardGraphics';
import { type FilledZone, getEffectiveZones, withBoardPourAsZone } from './copperPour';
import { EDGE_JOIN_MM, editGraphics, getBoardGraphics } from './boardOutline';
import { getFootprintPadsWorldMm, movePcbTracksForFootprintDrag, resolveFootprintDef } from './edaRules';
import { type BoxMm, type PolyMm, type PtMm, boxesNear, pointInIsland, pointInPoly, polyBox, polyPolyNearest, rectPoly, shapePoly } from './geometry';
import { getActiveCopperLayers, mmToNm, nmToMm } from './library';
import { buildPcbModel, itemPolys, type PcbModel } from './pcbModel';
import type { CopperLayer, PcbBoard, PcbCopperZone, PcbGraphicItem, PcbLayerId, PcbOutlinePoint, PcbTrack, ProjectGraph, RoutePosture } from './types';

export type PcbItemKind = 'fp' | 'track' | 'via' | 'pad' | 'gfx' | 'zone' | 'keepout';
export type PcbItemKey = `${PcbItemKind}:${string}`;

export const itemKey = (kind: PcbItemKind, uuid: string): PcbItemKey => `${kind}:${uuid}`;
export const keyKind = (key: PcbItemKey): PcbItemKind => key.slice(0, key.indexOf(':')) as PcbItemKind;
export const keyUuid = (key: PcbItemKey): string => key.slice(key.indexOf(':') + 1);
export const uuidsOf = (sel: Iterable<PcbItemKey>, kind: PcbItemKind): Set<string> =>
  new Set([...sel].filter((k) => keyKind(k) === kind).map(keyUuid));

export interface SelectionFilter {
  footprints: boolean;
  tracks: boolean;
  vias: boolean;
  pads: boolean;
  text: boolean;
  graphics: boolean;
  zones: boolean;
  ruleAreas: boolean;
  dimensions: boolean;
  lockedItems: boolean;
  otherItems: boolean;
}

export const DEFAULT_SELECTION_FILTER: SelectionFilter = {
  footprints: true,
  tracks: true,
  vias: true,
  pads: true,
  text: true,
  graphics: true,
  zones: true,
  ruleAreas: true,
  dimensions: true,
  lockedItems: true,
  otherItems: true,
};

export interface PickContext {
  filter: SelectionFilter;
  layerVisible: (layer: PcbLayerId) => boolean;
  /** Object classes hidden in the appearance panel cannot be picked either */
  objectVisible?: (kind: PcbItemKind, side?: 'front' | 'back') => boolean;
  activeLayer: PcbLayerId;
}

export const graphicFilterKey = (g: PcbGraphicItem): keyof SelectionFilter =>
  g.kind === 'text' || g.kind === 'textbox'
    ? 'text'
    : g.kind === 'dimension'
      ? 'dimensions'
      : g.kind === 'table'
        ? 'otherItems'
        : 'graphics';

interface Candidate {
  key: PcbItemKey;
  polys: PolyMm[];
  box: BoxMm;
  layers: PcbLayerId[];
  /** Lower comes first when several items lie under the pointer */
  rank: number;
  distance: (x: number, y: number) => number;
}

const polyDistance = (polys: PolyMm[], x: number, y: number): number => {
  const dot: PolyMm = [{ x, y }, { x: x + 1e-6, y }, { x, y: y + 1e-6 }];
  let best = Infinity;
  for (const p of polys) {
    if (pointInPoly(x, y, p)) return 0;
    best = Math.min(best, polyPolyNearest(dot, p).dist);
  }
  return best;
};

export function footprintCourtyard(project: ProjectGraph, fpUuid: string): PolyMm | null {
  const fp = project.pcb.footprints.find((f) => f.uuid === fpUuid);
  if (!fp) return null;
  const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
  const swap = fp.rotation === 90 || fp.rotation === 270;
  const w = (swap ? def.courtyardH : def.courtyardW) / 2;
  const h = (swap ? def.courtyardW : def.courtyardH) / 2;
  const x = nmToMm(fp.xNm);
  const y = nmToMm(fp.yNm);
  return rectPoly(x - w, y - h, x + w, y + h);
}

const candidateCache = new WeakMap<ProjectGraph, Array<Candidate & { filterKey: keyof SelectionFilter; locked: boolean; side?: 'front' | 'back' }>>();

function allCandidates(project: ProjectGraph) {
  const hit = candidateCache.get(project);
  if (hit) return hit;
  const model: PcbModel = buildPcbModel(project);
  const out: Array<Candidate & { filterKey: keyof SelectionFilter; locked: boolean; side?: 'front' | 'back' }> = [];
  const push = (
    key: PcbItemKey,
    polys: PolyMm[],
    layers: PcbLayerId[],
    rank: number,
    filterKey: keyof SelectionFilter,
    locked = false,
    distance?: (x: number, y: number) => number,
    side?: 'front' | 'back'
  ) => {
    if (polys.length === 0) return;
    const boxes = polys.map(polyBox);
    out.push({
      key,
      polys,
      box: {
        minX: Math.min(...boxes.map((b) => b.minX)),
        minY: Math.min(...boxes.map((b) => b.minY)),
        maxX: Math.max(...boxes.map((b) => b.maxX)),
        maxY: Math.max(...boxes.map((b) => b.maxY)),
      },
      layers,
      rank,
      filterKey,
      locked,
      side,
      distance: distance ?? ((x, y) => polyDistance(polys, x, y)),
    });
  };
  for (const v of model.vias) push(itemKey('via', v.uuid), itemPolys(v), v.layers, 0, 'vias');
  for (const t of model.tracks) {
    if (!t.graphic) push(itemKey('track', t.uuid), t.polys, t.layers, 2, 'tracks');
  }
  for (const g of getBoardGraphics(project.pcb)) {
    push(itemKey('gfx', g.uuid), graphicPolys(g), [g.layer], 3, graphicFilterKey(g), g.locked, (x, y) =>
      graphicDistance(g, x, y)
    );
  }
  for (const fp of project.pcb.footprints) {
    const cy = footprintCourtyard(project, fp.uuid);
    if (!cy) continue;
    const b = polyBox(cy);
    push(itemKey('fp', fp.uuid), [cy], [fp.layer], 4 + Math.min(0.9, ((b.maxX - b.minX) * (b.maxY - b.minY)) / 1e4), 'footprints', fp.locked, undefined, fp.layer === 'F.Cu' ? 'front' : 'back');
  }
  for (const p of model.pads) {
    push(itemKey('pad', p.uuid), [p.poly], p.layers, 5, 'pads');
  }
  for (const k of project.pcb.keepoutZones ?? []) {
    push(
      itemKey('keepout', k.uuid),
      [keepoutPoly(k)],
      k.layer === 'All' ? getActiveCopperLayers(project.pcb.stackup) : [k.layer],
      6,
      'ruleAreas',
      k.locked
    );
  }
  for (const z of getEffectiveZones(project)) {
    const poly = z.polygonMm && z.polygonMm.length >= 3 ? z.polygonMm.map((p) => ({ x: p.xMm, y: p.yMm })) : model.outline;
    const rings = [poly, ...(z.holesMm ?? []).map((h) => h.map((p) => ({ x: p.xMm, y: p.yMm })))];
    // Zones are picked at their border so that a board-wide pour does not swallow every click
    push(itemKey('zone', z.uuid), [poly], [z.layer], 7, 'zones', z.locked, (x, y) => {
      let best = Infinity;
      for (const poly of rings) for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1e-12;
        const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len2));
        best = Math.min(best, Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y)));
      }
      return best;
    });
  }
  candidateCache.set(project, out);
  return out;
}

function pickable(project: ProjectGraph, ctx: PickContext) {
  return allCandidates(project).filter(
    (c) =>
      ctx.filter[c.filterKey] &&
      (ctx.filter.lockedItems || !c.locked) &&
      c.layers.some(ctx.layerVisible) &&
      (ctx.objectVisible?.(keyKind(c.key), c.side) ?? true)
  );
}

/** Items under a point, best match first */
export function pickAt(project: ProjectGraph, at: PtMm, tolMm: number, ctx: PickContext): PcbItemKey[] {
  const dot: BoxMm = { minX: at.x, minY: at.y, maxX: at.x, maxY: at.y };
  return pickable(project, ctx)
    .filter((c) => boxesNear(c.box, dot, tolMm))
    .map((c) => ({ c, d: c.distance(at.x, at.y) }))
    .filter(({ d }) => d <= tolMm)
    .sort(
      (a, b) =>
        // Exact hits beat near misses, then the class, then the active layer
        Number(a.d > 1e-6) - Number(b.d > 1e-6) ||
        Math.floor(a.c.rank) - Math.floor(b.c.rank) ||
        Number(!a.c.layers.includes(ctx.activeLayer)) - Number(!b.c.layers.includes(ctx.activeLayer)) ||
        a.c.rank - b.c.rank ||
        a.d - b.d
    )
    .map(({ c }) => c.key);
}

/**
 * Zones whose poured copper lies under a point, the active layer first. Kept apart from pickAt:
 * a pour covers most of the board, so it is only meant when nothing else is there.
 */
export function pourAt(filled: FilledZone[], at: PtMm, ctx: PickContext): PcbItemKey[] {
  if (!ctx.filter.zones || ctx.objectVisible?.('zone') === false) return [];
  return filled
    .filter((z) => ctx.layerVisible(z.layer) && (ctx.filter.lockedItems || !z.zone.locked) && z.islands.some((i) => pointInIsland(at.x, at.y, i)))
    .sort((a, b) => Number(a.layer !== ctx.activeLayer) - Number(b.layer !== ctx.activeLayer))
    .map((z) => itemKey('zone', z.zone.uuid));
}

/**
 * Drag selection. Dragging to the right takes items that lie completely inside
 * the box; dragging to the left also takes everything the box touches.
 */
export function pickInBox(project: ProjectGraph, from: PtMm, to: PtMm, ctx: PickContext): PcbItemKey[] {
  const touching = to.x < from.x;
  const box: BoxMm = {
    minX: Math.min(from.x, to.x),
    minY: Math.min(from.y, to.y),
    maxX: Math.max(from.x, to.x),
    maxY: Math.max(from.y, to.y),
  };
  const area = rectPoly(box.minX, box.minY, box.maxX, box.maxY);
  const hits = pickable(project, ctx).filter((c) => {
    if (!boxesNear(c.box, box)) return false;
    const inside = c.box.minX >= box.minX && c.box.maxX <= box.maxX && c.box.minY >= box.minY && c.box.maxY <= box.maxY;
    if (inside || !touching) return inside;
    if (keyKind(c.key) === 'zone' || keyKind(c.key) === 'keepout') {
      // Only the border counts, otherwise every box on a poured board would grab the pour
      const contained = area.every((p) => pointInPoly(p.x, p.y, c.polys[0]));
      return !contained && c.polys.some((p) => polyPolyNearest(p, area).dist <= 0);
    }
    return c.polys.some((p) => polyPolyNearest(p, area).dist <= 0);
  });
  // Pads are only offered when their part is not being selected as a whole
  const parts = new Set(hits.filter((c) => keyKind(c.key) === 'fp').map((c) => keyUuid(c.key)));
  return hits
    .filter((c) => keyKind(c.key) !== 'pad' || (!ctx.filter.footprints && !parts.has(keyUuid(c.key).split(':')[0])))
    .map((c) => c.key);
}

export function selectionBox(project: ProjectGraph, sel: Iterable<PcbItemKey>): BoxMm | null {
  const keys = new Set(sel);
  const boxes = allCandidates(project).filter((c) => keys.has(c.key)).map((c) => c.box);
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

const near = (a: PtMm, b: PtMm) => Math.hypot(a.x - b.x, a.y - b.y) <= EDGE_JOIN_MM;
const isChainKind = (g: PcbGraphicItem) => g.kind === 'line' || g.kind === 'arc' || g.kind === 'bezier';
const chainEnds = (g: PcbGraphicItem): Array<{ index: number; at: PtMm }> => {
  if (!isChainKind(g)) return [];
  const h = graphicHandles(g);
  return [
    { index: 0, at: h[0] },
    { index: h.length - 1, at: h[h.length - 1] },
  ];
};

/** Move one end of a profile segment and keep its neighbours attached */
export function dragGraphicHandle(pcb: PcbBoard, uuid: string, index: number, to: PtMm): PcbBoard {
  return editGraphics(pcb, (items) => {
    const g = items.find((i) => i.uuid === uuid);
    if (!g || g.locked) return items;
    const from = graphicHandles(g)[index];
    const isEnd = g.layer === 'Edge.Cuts' && chainEnds(g).some((e) => e.index === index);
    return items.map((it) => {
      if (it.uuid === uuid) return moveGraphicHandle(it, index, to);
      if (!isEnd || it.layer !== 'Edge.Cuts' || it.locked) return it;
      const joined = chainEnds(it).find((e) => near(e.at, from));
      return joined ? moveGraphicHandle(it, joined.index, to) : it;
    });
  });
}

/** A zone with every point of its outline and openings changed; a board-wide zone has none */
export const mapZone = (z: PcbCopperZone, f: (p: PcbOutlinePoint) => PcbOutlinePoint): PcbCopperZone => ({
  ...z,
  ...(z.polygonMm ? { polygonMm: z.polygonMm.map(f) } : {}),
  ...(z.holesMm ? { holesMm: z.holesMm.map((h) => h.map(f)) } : {}),
});

/** Move a group. Tracks between moved and fixed parts stay connected unless `detach` is set. */
export function moveItems(
  project: ProjectGraph,
  sel: Iterable<PcbItemKey>,
  dxMm: number,
  dyMm: number,
  options: { detach?: boolean; posture?: RoutePosture } = {}
): PcbBoard {
  const keys = [...sel];
  const pcb = project.pcb;
  if (Math.abs(dxMm) < 1e-9 && Math.abs(dyMm) < 1e-9) return pcb;
  const dx = mmToNm(dxMm);
  const dy = mmToNm(dyMm);
  const fps = uuidsOf(keys, 'fp');
  const trackIds = uuidsOf(keys, 'track');
  const vias = uuidsOf(keys, 'via');
  const gfx = uuidsOf(keys, 'gfx');
  const keepouts = uuidsOf(keys, 'keepout');
  const zones = uuidsOf(keys, 'zone');
  const movable = pcb.footprints.filter((f) => fps.has(f.uuid) && !f.locked);

  // Copper hanging on a moved pad follows it; selected copper moves as a whole
  let tracks = pcb.tracks;
  if (!options.detach && movable.length > 0) {
    const free = tracks.filter((t) => !trackIds.has(t.uuid));
    const stretched = stretchTracks(movable, free, dx, dy, project, options.posture ?? '45-deg');
    tracks = tracks.map((t) => stretched.get(t.uuid) ?? t);
  }
  tracks = tracks.map((t) =>
    trackIds.has(t.uuid) ? { ...t, points: t.points.map((p) => ({ xNm: p.xNm + dx, yNm: p.yNm + dy })) } : t
  );
  const mv = (p: { xMm: number; yMm: number }) => ({ xMm: Number((p.xMm + dxMm).toFixed(4)), yMm: Number((p.yMm + dyMm).toFixed(4)) });
  let next: PcbBoard = {
    ...pcb,
    footprints: movable.length
      ? pcb.footprints.map((f) => (fps.has(f.uuid) && !f.locked ? { ...f, xNm: f.xNm + dx, yNm: f.yNm + dy } : f))
      : pcb.footprints,
    tracks,
    vias: vias.size ? pcb.vias.map((v) => (vias.has(v.uuid) ? { ...v, xNm: v.xNm + dx, yNm: v.yNm + dy } : v)) : pcb.vias,
    ...(keepouts.size
      ? {
          keepoutZones: (pcb.keepoutZones ?? []).map((k) =>
            keepouts.has(k.uuid) && !k.locked
              ? {
                  ...k,
                  xMm: Number((k.xMm + dxMm).toFixed(4)),
                  yMm: Number((k.yMm + dyMm).toFixed(4)),
                  ...(k.polygonMm ? { polygonMm: k.polygonMm.map(mv) } : {}),
                }
              : k
          ),
        }
      : {}),
    ...(zones.size
      ? { zones: (pcb.zones ?? []).map((z) => (zones.has(z.uuid) && !z.locked ? mapZone(z, mv) : z)) }
      : {}),
  };
  if (gfx.size) {
    next = editGraphics(next, (items) => {
      const moved = items.filter((g) => gfx.has(g.uuid) && !g.locked);
      const pulled = moved.filter((g) => g.layer === 'Edge.Cuts').flatMap((g) => chainEnds(g).map((e) => e.at));
      return items.map((g) => {
        if (gfx.has(g.uuid)) return g.locked ? g : translateGraphic(g, dxMm, dyMm);
        // Neighbours of a moved profile segment stretch along, so the board stays closed
        if (g.layer !== 'Edge.Cuts' || g.locked) return g;
        return chainEnds(g)
          .filter((e) => pulled.some((p) => near(p, e.at)))
          .reduce((acc, e) => moveGraphicHandle(acc, e.index, { x: e.at.x + dxMm, y: e.at.y + dyMm }), g);
      });
    });
  }
  return next;
}

function stretchTracks(
  parts: PcbBoard['footprints'],
  tracks: PcbTrack[],
  dx: number,
  dy: number,
  project: ProjectGraph,
  posture: RoutePosture
): Map<string, PcbTrack> {
  if (parts.length === 1) {
    const moved = movePcbTracksForFootprintDrag(parts[0], tracks, parts[0].xNm + dx, parts[0].yNm + dy, false, posture);
    return new Map(moved.map((t) => [t.uuid, t]));
  }
  // Tracks with both ends on moved parts translate; the others stretch from the moved end
  const pads = parts.flatMap((f) => getFootprintPadsWorldMm(f, project.pcb.customFootprints));
  const onPad = (p: { xNm: number; yNm: number }, layer: CopperLayer) =>
    pads.some(
      (pad) =>
        (pad.layer === 'All' || pad.layer === layer) &&
        Math.hypot(nmToMm(p.xNm) - pad.xMm, nmToMm(p.yNm) - pad.yMm) <= 0.55
    );
  const out = new Map<string, PcbTrack>();
  let rest: PcbTrack[] = [];
  for (const t of tracks) {
    if (t.points.length < 2) continue;
    if (onPad(t.points[0], t.layer) && onPad(t.points[t.points.length - 1], t.layer)) {
      out.set(t.uuid, { ...t, points: t.points.map((p) => ({ xNm: p.xNm + dx, yNm: p.yNm + dy })) });
    } else rest.push(t);
  }
  for (const f of parts) rest = movePcbTracksForFootprintDrag(f, rest, f.xNm + dx, f.yNm + dy, false, posture);
  for (const t of rest) out.set(t.uuid, t);
  return out;
}

export function deleteItems(board: PcbBoard, sel: Iterable<PcbItemKey>): PcbBoard {
  const keys = [...sel];
  const ids = (k: PcbItemKind) => uuidsOf(keys, k);
  const pcb = ids('zone').size ? withBoardPourAsZone(board) : board;
  const [fps, tracks, vias, gfx, zones, keepouts] = (['fp', 'track', 'via', 'gfx', 'zone', 'keepout'] as const).map(ids);
  let next: PcbBoard = {
    ...pcb,
    footprints: fps.size ? pcb.footprints.filter((f) => !fps.has(f.uuid) || f.locked) : pcb.footprints,
    tracks: tracks.size ? pcb.tracks.filter((t) => !tracks.has(t.uuid)) : pcb.tracks,
    vias: vias.size ? pcb.vias.filter((v) => !vias.has(v.uuid)) : pcb.vias,
    ...(zones.size ? { zones: (pcb.zones ?? []).filter((z) => !zones.has(z.uuid) || z.locked) } : {}),
    ...(keepouts.size ? { keepoutZones: (pcb.keepoutZones ?? []).filter((k) => !keepouts.has(k.uuid) || k.locked) } : {}),
  };
  if (gfx.size) next = editGraphics(next, (items) => items.filter((g) => !gfx.has(g.uuid) || g.locked));
  return next;
}

/** Quarter turn of a group about its centre (snapped to the grid) */
export function rotateItems90(project: ProjectGraph, sel: Iterable<PcbItemKey>, centre: PtMm): PcbBoard {
  const keys = [...sel];
  const cx = mmToNm(centre.x);
  const cy = mmToNm(centre.y);
  const turn = <T extends { xNm: number; yNm: number }>(p: T): T => ({ ...p, xNm: cx - (p.yNm - cy), yNm: cy + (p.xNm - cx) });
  const turnMm = (p: { xMm: number; yMm: number }) => ({
    xMm: Number((centre.x - (p.yMm - centre.y)).toFixed(4)),
    yMm: Number((centre.y + (p.xMm - centre.x)).toFixed(4)),
  });
  const ids = (k: PcbItemKind) => uuidsOf(keys, k);
  const [fps, tracks, vias, gfx, zones, keepouts] = (['fp', 'track', 'via', 'gfx', 'zone', 'keepout'] as const).map(ids);
  const pcb = project.pcb;
  const next: PcbBoard = {
    ...pcb,
    footprints: pcb.footprints.map((f) =>
      fps.has(f.uuid) && !f.locked ? { ...turn(f), rotation: ((f.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : f
    ),
    tracks: pcb.tracks.map((t) => (tracks.has(t.uuid) ? { ...t, points: t.points.map(turn) } : t)),
    vias: pcb.vias.map((v) => (vias.has(v.uuid) ? turn(v) : v)),
    ...(pcb.zones
      ? { zones: pcb.zones.map((z) => (zones.has(z.uuid) && !z.locked ? mapZone(z, turnMm) : z)) }
      : {}),
    ...(pcb.keepoutZones
      ? {
          keepoutZones: pcb.keepoutZones.map((k) => {
            if (!keepouts.has(k.uuid) || k.locked) return k;
            const poly = keepoutPoly(k).map((p) => turnMm({ xMm: p.x, yMm: p.y }));
            const b = polyBox(poly.map((p) => ({ x: p.xMm, y: p.yMm })));
            return { ...k, xMm: b.minX, yMm: b.minY, wMm: b.maxX - b.minX, hMm: b.maxY - b.minY, ...(k.polygonMm ? { polygonMm: poly } : {}) };
          }),
        }
      : {}),
  };
  return gfx.size
    ? editGraphics(next, (items) => items.map((g) => (gfx.has(g.uuid) && !g.locked ? rotateGraphic90(g, centre.x, centre.y) : g)))
    : next;
}

/** Area of a pad for highlighting */
export function padPoly(project: ProjectGraph, padUuid: string): PolyMm | null {
  const p = buildPcbModel(project).pads.find((q) => q.uuid === padUuid);
  return p ? shapePoly(p.shape, p.x, p.y, p.w, p.h) : null;
}

/** Copies of the selected items, shifted; `source` is the board they were copied from */
export function duplicateItems(
  target: PcbBoard,
  source: PcbBoard,
  sel: Iterable<PcbItemKey>,
  dxMm: number,
  dyMm: number,
  stamp: string
): { pcb: PcbBoard; keys: PcbItemKey[] } {
  const keys = [...sel];
  const dx = mmToNm(dxMm);
  const dy = mmToNm(dyMm);
  const ids = (k: PcbItemKind) => uuidsOf(keys, k);
  const [fps, tracks, vias, gfx, zones, keepouts] = (['fp', 'track', 'via', 'gfx', 'zone', 'keepout'] as const).map(ids);
  const out: PcbItemKey[] = [];
  const id = (kind: PcbItemKind, i: number) => {
    const u = `${kind}-copy-${stamp}-${i}`;
    out.push(itemKey(kind, u));
    return u;
  };
  const newFps = source.footprints
    .filter((f) => fps.has(f.uuid))
    .map((f, i) => ({ ...f, uuid: id('fp', i), refdes: f.boardOnly ? f.refdes : `${f.refdes}_COPY`, xNm: f.xNm + dx, yNm: f.yNm + dy, locked: false }));
  const newTracks = source.tracks
    .filter((t) => tracks.has(t.uuid))
    .map((t, i) => ({ ...t, uuid: id('track', i), points: t.points.map((p) => ({ xNm: p.xNm + dx, yNm: p.yNm + dy })) }));
  const newVias = source.vias
    .filter((v) => vias.has(v.uuid))
    .map((v, i) => ({ ...v, uuid: id('via', i), xNm: v.xNm + dx, yNm: v.yNm + dy }));
  const newGfx = getBoardGraphics(source)
    // A copied outline would sit half on the board, so the profile itself is not duplicated
    .filter((g) => gfx.has(g.uuid) && !(g.layer === 'Edge.Cuts' && isChainKind(g)))
    .map((g, i) => ({ ...translateGraphic(g, dxMm, dyMm), uuid: id('gfx', i), locked: false }));
  const mv = (p: PcbOutlinePoint) => ({ xMm: Number((p.xMm + dxMm).toFixed(4)), yMm: Number((p.yMm + dyMm).toFixed(4)) });
  const newZones = (source.zones ?? [])
    // A second board-wide pour on the same layer would change nothing
    .filter((z) => zones.has(z.uuid) && z.polygonMm)
    .map((z, i) => ({ ...mapZone(z, mv), uuid: id('zone', i), locked: false }));
  const newKeepouts = (source.keepoutZones ?? [])
    .filter((k) => keepouts.has(k.uuid))
    .map((k, i) => ({ ...k, ...mv(k), ...(k.polygonMm ? { polygonMm: k.polygonMm.map(mv) } : {}), uuid: id('keepout', i), locked: false }));
  let pcb: PcbBoard = {
    ...target,
    ...(newZones.length ? { zones: [...(target.zones ?? []), ...newZones] } : {}),
    ...(newKeepouts.length ? { keepoutZones: [...(target.keepoutZones ?? []), ...newKeepouts] } : {}),
    footprints: [...target.footprints, ...newFps],
    tracks: [...target.tracks, ...newTracks],
    vias: [...target.vias, ...newVias],
  };
  if (newGfx.length) pcb = editGraphics(pcb, (items) => [...items, ...newGfx]);
  return { pcb, keys: out };
}

/** Tracks, vias and zones of one net */
export function netItems(pcb: PcbBoard, netName: string): PcbItemKey[] {
  const n = netName.toUpperCase();
  const same = (x: { netName: string }) => (x.netName ?? '').toUpperCase() === n;
  return [
    ...pcb.tracks.filter(same).map((t) => itemKey('track', t.uuid)),
    ...pcb.vias.filter(same).map((v) => itemKey('via', v.uuid)),
    ...(pcb.zones ?? []).filter(same).map((z) => itemKey('zone', z.uuid)),
  ];
}

/** Bounding box fields stored next to a free-form rule area */
export function areaBox(poly: Array<{ xMm: number; yMm: number }>): { xMm: number; yMm: number; wMm: number; hMm: number } {
  const b = polyBox(poly.map((p) => ({ x: p.xMm, y: p.yMm })));
  return { xMm: b.minX, yMm: b.minY, wMm: Number((b.maxX - b.minX).toFixed(4)), hMm: Number((b.maxY - b.minY).toFixed(4)) };
}
