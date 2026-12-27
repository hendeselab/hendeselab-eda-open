/** Rows of vias that tie planes together: a grid inside a zone, or a fence along a track */
import { type PtMm, boxesNear, circlePoly, offsetPolys, pointInIsland, pointInPoly, polyBox, polyPolyNearest, unionPolys } from './geometry';
import { keepoutPoly } from './boardGraphics';
import { mmToNm, nmToMm } from './library';
import { getPcbAnalysis } from './pcbAnalysis';
import { type CopperItem, itemPolys, netKey } from './pcbModel';
import { resolveEffectiveConstraints, resolveNetClassForNet } from './services';
import type { PcbTrack, PcbVia, ProjectGraph } from './types';

const HOLE_TO_HOLE_MM = 0.25;
const MAX_VIAS = 4000;

/** Via size of the net's class, never below the ring the rules ask for */
export function viaSizeFor(project: ProjectGraph, netName?: string): { diameterMm: number; drillMm: number } {
  const cls = resolveNetClassForNet(project, netName);
  const drillMm = Math.max(0.2, cls.viaDrillMm);
  const ring = resolveEffectiveConstraints(project, { netName }).minAnnularRingMm;
  return { drillMm, diameterMm: Number(Math.max(cls.viaDiameterMm, drillMm + 2 * ring).toFixed(3)) };
}

/** Track width of the net's class */
export const trackWidthFor = (project: ProjectGraph, netName?: string): number =>
  Number(Math.max(resolveNetClassForNet(project, netName).minWidthMm, resolveEffectiveConstraints(project, { netName }).minWidthMm).toFixed(3));

export interface StitchResult {
  vias: PcbVia[];
  /** Places that a rule, another part or a missing second plane ruled out */
  skipped: number;
  /** No layer besides this one carries the net here */
  noSecondLayer: boolean;
}

function place(project: ProjectGraph, netName: string, spots: PtMm[], size: { diameterMm: number; drillMm: number }, tag: string): StitchResult {
  const { model, zones } = getPcbAnalysis(project);
  const net = netKey(netName);
  const own = resolveEffectiveConstraints(project, { netName });
  const clearance = new Map<string, number>();
  const clr = (name: string | null) => {
    const k = netKey(name);
    if (!clearance.has(k)) clearance.set(k, Math.max(own.minClearanceMm, resolveEffectiveConstraints(project, { netName: name ?? undefined }).minClearanceMm));
    return clearance.get(k)!;
  };
  const usable = offsetPolys(unionPolys([model.outline]), -(own.minEdgeClearanceMm + size.diameterMm / 2));
  const blocked = (project.pcb.keepoutZones ?? []).filter((k) => !k.allow?.vias).map(keepoutPoly);
  const items: CopperItem[] = [...model.pads, ...model.tracks, ...model.vias];
  const holes = [
    ...model.vias.map((v) => ({ x: v.x, y: v.y, r: v.drillMm / 2 })),
    ...model.pads.filter((p) => p.drillMm > 0).map((p) => ({ x: p.x, y: p.y, r: Math.max(p.drillMm, p.plated ? 0 : Math.max(p.w, p.h)) / 2 })),
  ];
  const planes = zones.filter((z) => netKey(z.netName) === net);
  const vias: PcbVia[] = [];
  let skipped = 0;
  let single = 0;
  for (const s of spots.slice(0, MAX_VIAS)) {
    const ring = circlePoly(s.x, s.y, size.diameterMm / 2);
    const box = polyBox(ring);
    const probes = ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 8)) === 0);
    const onLayers = new Set(planes.filter((z) => z.islands.some((i) => pointInIsland(s.x, s.y, i) && probes.every((p) => pointInIsland(p.x, p.y, i)))).map((z) => z.layer));
    if (onLayers.size < 2) {
      if (onLayers.size === 1) single++;
      skipped++;
      continue;
    }
    const legal =
      usable.some((u) => pointInPoly(s.x, s.y, u)) &&
      !blocked.some((b) => polyPolyNearest(ring, b).dist <= 0) &&
      holes.every((h) => Math.hypot(h.x - s.x, h.y - s.y) >= h.r + size.drillMm / 2 + HOLE_TO_HOLE_MM) &&
      items.every((it) => {
        const mine = netKey(it.netName) === net;
        // On a pad of the same net the solder would run into the hole
        if (mine && it.kind !== 'pad') return true;
        const gap = mine ? 0.05 : it.kind === 'pad' && !it.plated ? own.minEdgeClearanceMm : clr(it.netName);
        return !boxesNear(it.box, box, gap) || itemPolys(it).every((p) => polyPolyNearest(ring, p).dist >= gap);
      });
    if (!legal) {
      skipped++;
      continue;
    }
    holes.push({ x: s.x, y: s.y, r: size.drillMm / 2 });
    vias.push({ uuid: `via-${tag}-${vias.length}`, netName, xNm: mmToNm(s.x), yNm: mmToNm(s.y), diameterNm: mmToNm(size.diameterMm), drillNm: mmToNm(size.drillMm), protection: 'tented' });
  }
  return { vias, skipped, noSecondLayer: vias.length === 0 && single > 0 };
}

/** A grid of vias inside a filled zone, wherever the net has copper on a second layer */
export function stitchZone(project: ProjectGraph, zoneUuid: string, pitchMm: number, tag: string): StitchResult {
  const z = getPcbAnalysis(project).zones.find((q) => q.zone.uuid === zoneUuid);
  if (!z || z.islands.length === 0 || pitchMm < 0.5) return { vias: [], skipped: 0, noSecondLayer: false };
  const box = polyBox(z.islands.flatMap((i) => i.outer));
  const spots: PtMm[] = [];
  let row = 0;
  for (let y = Math.ceil(box.minY / pitchMm) * pitchMm; y <= box.maxY && spots.length < MAX_VIAS; y += pitchMm, row++) {
    // Every other row is shifted by half a step, which leaves smaller openings
    for (let x = Math.ceil(box.minX / pitchMm) * pitchMm + (row % 2 ? pitchMm / 2 : 0); x <= box.maxX; x += pitchMm) {
      const p = { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
      if (z.islands.some((i) => pointInIsland(p.x, p.y, i))) spots.push(p);
    }
  }
  return place(project, z.netName, spots, viaSizeFor(project, z.netName), tag);
}

/** Two rows of ground vias beside a track, as used around RF lines */
export function fenceTrack(project: ProjectGraph, track: PcbTrack, netName: string, pitchMm: number, gapMm: number, tag: string): StitchResult {
  const size = viaSizeFor(project, netName);
  const pts = track.points.map((p) => ({ x: nmToMm(p.xNm), y: nmToMm(p.yNm) }));
  const off = nmToMm(track.widthNm) / 2 + gapMm + size.diameterMm / 2;
  const spots: PtMm[] = [];
  if (pitchMm >= 0.5) {
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 1e-6) continue;
      const d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
      let s = carry;
      for (; s <= l; s += pitchMm) for (const k of [1, -1]) spots.push({ x: Number((a.x + d.x * s - d.y * off * k).toFixed(4)), y: Number((a.y + d.y * s + d.x * off * k).toFixed(4)) });
      carry = s - l;
    }
  }
  return place(project, netName, spots, size, tag);
}
