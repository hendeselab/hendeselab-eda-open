/** Reshaping copper zones and rule areas: corners, edges, openings, merging, conversion from drawings */
import { keepoutPoly, graphicHandles } from './boardGraphics';
import { editGraphics, getBoardGraphics } from './boardOutline';
import { type PolyIsland, type PolyMm, type PtMm, circlePoly, intersectPolys, regionArea, subtractPolys, signedArea, toIslands, unionPolys } from './geometry';
import { areaBox } from './pcbSelection';
import { nearestSegment, pullSegment, tidyPath } from './polylineEdit';
import type { CopperLayer, PcbBoard, PcbCopperZone, PcbGraphicItem, PcbOutlinePoint } from './types';

/** `gfx`: a drawn polygon, on any layer */
export type AreaKind = 'zone' | 'keepout' | 'gfx';
const r4 = (v: number) => Number(v.toFixed(4));
const toMm = (p: PtMm): PcbOutlinePoint => ({ xMm: r4(p.x), yMm: r4(p.y) });
const toPt = (p: PcbOutlinePoint): PtMm => ({ x: p.xMm, y: p.yMm });

/** Outline first, then the openings; empty for a zone that covers the whole board */
export function areaRings(pcb: PcbBoard, kind: AreaKind, uuid: string): PolyMm[] {
  if (kind === 'gfx') {
    const g = getBoardGraphics(pcb).find((q) => q.uuid === uuid);
    return g?.kind === 'polygon' ? [(g.points ?? []).map(toPt)] : [];
  }
  if (kind === 'keepout') {
    const k = pcb.keepoutZones?.find((q) => q.uuid === uuid);
    return k ? [keepoutPoly(k)] : [];
  }
  const z = pcb.zones?.find((q) => q.uuid === uuid);
  return z?.polygonMm && z.polygonMm.length >= 3 ? [z.polygonMm.map(toPt), ...(z.holesMm ?? []).map((h) => h.map(toPt))] : [];
}

function withRings(pcb: PcbBoard, kind: AreaKind, uuid: string, rings: PolyMm[]): PcbBoard {
  const [outline, ...holes] = rings.map((r) => r.map(toMm));
  if (!outline || outline.length < 3) return pcb;
  if (kind === 'gfx') return editGraphics(pcb, (items) => items.map((g) => (g.uuid === uuid ? { ...g, points: outline, x1Mm: outline[0].xMm, y1Mm: outline[0].yMm } : g)));
  if (kind === 'keepout') return { ...pcb, keepoutZones: (pcb.keepoutZones ?? []).map((k) => (k.uuid === uuid ? { ...k, ...areaBox(outline), polygonMm: outline } : k)) };
  const kept = holes.filter((h) => h.length >= 3);
  return {
    ...pcb,
    zones: (pcb.zones ?? []).map((z) => {
      if (z.uuid !== uuid) return z;
      const { holesMm: _old, ...rest } = z;
      return { ...rest, polygonMm: outline, ...(kept.length ? { holesMm: kept } : {}) };
    }),
  };
}

const editRing = (pcb: PcbBoard, kind: AreaKind, uuid: string, ring: number, edit: (r: PolyMm) => PolyMm): PcbBoard => {
  const rings = areaRings(pcb, kind, uuid);
  return rings[ring] ? withRings(pcb, kind, uuid, rings.map((r, i) => (i === ring ? edit(r) : r))) : pcb;
};

export const dragAreaCorner = (pcb: PcbBoard, kind: AreaKind, uuid: string, ring: number, index: number, to: PtMm): PcbBoard =>
  editRing(pcb, kind, uuid, ring, (r) => r.map((p, i) => (i === index ? { ...to } : p)));

/** Slides an edge sideways; the edges next to it get longer or shorter */
export const dragAreaEdge = (pcb: PcbBoard, kind: AreaKind, uuid: string, ring: number, index: number, to: PtMm): PcbBoard =>
  editRing(pcb, kind, uuid, ring, (r) => {
    const n = r.length;
    // The ring opened on the far side of the edge
    const path = Array.from({ length: 4 }, (_, k) => r[(index - 1 + k + n) % n]);
    const moved = pullSegment(path, 1, to, 'ortho');
    const rest = Array.from({ length: Math.max(0, n - 4) }, (_, k) => r[(index + 3 + k) % n]);
    const ringPts = tidyPath([...moved, ...rest], 1e-4);
    const last = ringPts[ringPts.length - 1];
    const closed = Math.hypot(last.x - ringPts[0].x, last.y - ringPts[0].y) < 1e-4 ? ringPts.slice(0, -1) : ringPts;
    if (closed.length < 3 || Math.abs(signedArea(closed)) <= 1e-3) return r;
    // Start where the old ring started, so that corners keep their numbers
    const start = Math.max(0, closed.length === n ? (n + 1 - index) % n : 0);
    return [...closed.slice(start), ...closed.slice(0, start)];
  });

/** Adds a corner on the edge nearest to `at`; returns which one */
export function addAreaCorner(pcb: PcbBoard, kind: AreaKind, uuid: string, at: PtMm): { pcb: PcbBoard; ring: number; index: number } | null {
  let best: { ring: number; index: number; dist: number; at: PtMm } | null = null;
  areaRings(pcb, kind, uuid).forEach((r, ring) => {
    const s = nearestSegment([...r, r[0]], at);
    if (!best || s.dist < best.dist) best = { ring, index: s.index + 1, dist: s.dist, at: s.at };
  });
  const b = best as { ring: number; index: number; at: PtMm } | null;
  return b && { ring: b.ring, index: b.index, pcb: editRing(pcb, kind, uuid, b.ring, (r) => [...r.slice(0, b.index), b.at, ...r.slice(b.index)]) };
}

/** Removes a corner; an opening that loses its third corner disappears */
export const removeAreaCorner = (pcb: PcbBoard, kind: AreaKind, uuid: string, ring: number, index: number): PcbBoard =>
  editRing(pcb, kind, uuid, ring, (r) => (ring === 0 && r.length <= 3 ? r : r.filter((_, i) => i !== index)));

export const removeOpening = (pcb: PcbBoard, uuid: string, ring: number): PcbBoard =>
  ring > 0 ? editRing(pcb, 'zone', uuid, ring, () => []) : pcb;

const regionOf = (z: PcbCopperZone): PolyMm[] =>
  z.polygonMm ? subtractPolys(unionPolys([z.polygonMm.map(toPt)]), unionPolys((z.holesMm ?? []).map((h) => h.map(toPt)))) : [];
const shapeFrom = (i: PolyIsland): Pick<PcbCopperZone, 'polygonMm' | 'holesMm'> => ({
  polygonMm: tidyPath(i.outer, 1e-4).map(toMm),
  holesMm: i.holes.length ? i.holes.map((h) => tidyPath(h, 1e-4).map(toMm)) : undefined,
});

/** Takes `cut` out of a zone: an opening inside it, a bite at its border, or two zones when it is cut through */
export function cutZone(pcb: PcbBoard, uuid: string, cut: PolyMm): PcbBoard {
  const zone = pcb.zones?.find((z) => z.uuid === uuid);
  if (!zone?.polygonMm || cut.length < 3) return pcb;
  const region = regionOf(zone);
  if (regionArea(intersectPolys(region, unionPolys([cut]))) < 1e-4) return pcb;
  const parts = toIslands(subtractPolys(region, unionPolys([cut])));
  if (parts.length === 0) return pcb;
  const made = parts.sort((a, b) => b.areaMm2 - a.areaMm2).map((p, i) => ({ ...zone, ...shapeFrom(p), uuid: i === 0 ? zone.uuid : `${zone.uuid}-${i + 1}` }));
  return { ...pcb, zones: (pcb.zones ?? []).flatMap((z) => (z.uuid === uuid ? made : [z])) };
}

/** One zone from several of the same layer; net and settings come from the first */
export function mergeZones(pcb: PcbBoard, uuids: string[]): { pcb: PcbBoard; uuid: string } | null {
  const list = (pcb.zones ?? []).filter((z) => uuids.includes(z.uuid) && z.polygonMm);
  const first = list.find((z) => z.uuid === uuids[0]) ?? list[0];
  if (!first || list.length < 2 || list.some((z) => z.layer !== first.layer || z.netName !== first.netName)) return null;
  const parts = toIslands(unionPolys(list.flatMap((z) => toIslands(regionOf(z)).map((i) => i.outer))));
  if (parts.length !== 1) return null; // they do not touch
  // An opening stays open only where no other zone covers it
  const open = subtractPolys(
    unionPolys(list.flatMap((z) => (z.holesMm ?? []).map((h) => h.map(toPt)))),
    unionPolys(list.flatMap((z) => (z.holesMm?.length ? [] : [z.polygonMm!.map(toPt)])))
  );
  const merged = toIslands(subtractPolys(unionPolys([parts[0].outer]), unionPolys([...parts[0].holes, ...open])))[0];
  const gone = new Set(list.map((z) => z.uuid));
  return { uuid: first.uuid, pcb: { ...pcb, zones: (pcb.zones ?? []).flatMap((z) => (z.uuid === first.uuid ? [{ ...first, ...shapeFrom(merged) }] : gone.has(z.uuid) ? [] : [z])) } };
}

/** Closed outline of a drawing, if it has one */
export function closedOutline(g: PcbGraphicItem): PolyMm | null {
  if (g.kind === 'polygon') return (g.points ?? []).map(toPt);
  if (g.kind === 'rect') {
    const [x1, y1, x2, y2] = [g.x1Mm, g.y1Mm, g.x2Mm ?? g.x1Mm, g.y2Mm ?? g.y1Mm];
    return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
  }
  if (g.kind === 'circle') {
    const c = graphicHandles(g)[0];
    return circlePoly(c.x, c.y, g.radiusMm ?? 0);
  }
  return null;
}

/** Turns a closed drawing into a copper zone or a rule area */
export function areaFromGraphic(pcb: PcbBoard, uuid: string, to: { kind: 'zone'; netName: string; layer: CopperLayer } | { kind: 'keepout' }, id: string): PcbBoard {
  const g = getBoardGraphics(pcb).find((q) => q.uuid === uuid);
  const poly = g && closedOutline(g);
  if (!poly || poly.length < 3) return pcb;
  const outline = poly.map(toMm);
  const rest = editGraphics(pcb, (items) => items.filter((q) => q.uuid !== uuid));
  if (to.kind === 'keepout') return { ...rest, keepoutZones: [...(rest.keepoutZones ?? []), { uuid: id, reason: `KO_${(rest.keepoutZones?.length ?? 0) + 1}`, layer: 'All', ...areaBox(outline), polygonMm: outline }] };
  return addZone(rest, { uuid: id, netName: to.netName, layer: to.layer, polygonMm: outline });
}

/**
 * Adds a zone at the priority its shape calls for: above the zones it is drawn into, below the
 * smaller ones it encloses. Otherwise a ground area drawn over the board would swallow them.
 */
export function addZone(pcb: PcbBoard, zone: PcbCopperZone): PcbBoard {
  const own = zone.polygonMm ? regionOf(zone) : null;
  const under: number[] = [];
  const inside = new Map<string, number>();
  for (const z of pcb.zones ?? []) {
    if (z.layer !== zone.layer || z.netName === zone.netName) continue;
    const priority = z.priority ?? 0;
    if (!z.polygonMm) {
      if (own) under.push(priority);
      continue;
    }
    const region = regionOf(z);
    const shared = own ? regionArea(intersectPolys(region, own)) : regionArea(region);
    if (shared <= 1e-6) continue;
    if (shared >= regionArea(region) * 0.98) inside.set(z.uuid, priority);
    else under.push(priority);
  }
  const priority = under.length ? Math.max(...under) + 1 : 0;
  const lift = inside.size ? Math.max(0, priority + 1 - Math.min(...inside.values())) : 0;
  return { ...pcb, zones: [...(pcb.zones ?? []).map((z) => (lift && inside.has(z.uuid) ? { ...z, priority: (z.priority ?? 0) + lift } : z)), { ...zone, priority }] };
}
