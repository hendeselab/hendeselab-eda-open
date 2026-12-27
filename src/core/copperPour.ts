/*X*//**
 * Copper pour engine: turns zone definitions into the real manufactured copper.
 *
 * For every zone: board outline − edge clearance − cutouts − keepouts − foreign
 * copper (each inflated by its own rule clearance) − thermal moats, then a
 * minimum-width opening, then thermal spokes that actually reach the plane, and
 * finally removal of islands that touch no pad/via/track of the zone net.
 * The result feeds the canvas, Gerber, KiCad, ratsnest, DRC and verification.
 */
import {
  type PolyIsland,
  type PolyMm,
  boxesNear,
  intersectPolys,
  islandToRegion,
  mergeRegions,
  offsetPolys,
  pointInIsland,
  polyBox,
  polyTouchesIsland,
  rectPoly,
  regionArea,
  simplifyRegion,
  subtractPolys,
  toIslands,
  unionPolys,
} from './geometry';
import { type CopperPad, type PcbModel, buildPcbModel, itemPolys, netKey } from './pcbModel';
import { keepoutPoly } from './boardGraphics';
import { getProjectPourConfig, resolveEffectiveConstraints } from './services';
import type { CopperLayer, CopperPourConfig, PcbCopperZone, ProjectGraph } from './types';

/** Narrowest copper neck the pour may contain (acid-trap / sliver guard) */
export const POUR_MIN_THICKNESS_MM = 0.2;

export interface PourPadConnection {
  pad: CopperPad;
  mode: 'thermal' | 'solid' | 'none';
  /** Spokes that really land on zone copper (max 4) */
  spokes: number;
  requestedSpokes: number;
}

export interface FilledZone {
  zone: PcbCopperZone;
  config: CopperPourConfig;
  layer: CopperLayer;
  netName: string;
  islands: PolyIsland[];
  /** Copper fragments dropped because nothing of the zone net reaches them */
  removedIslands: PolyIsland[];
  padConnections: PourPadConnection[];
  areaMm2: number;
}

/** Legacy single pour + user zones, normalised and ordered by priority (highest first) */
export function getEffectiveZones(project: ProjectGraph): PcbCopperZone[] {
  const zones: PcbCopperZone[] = [...(project.pcb.zones ?? [])];
  if (project.pcb.gndPourEnabled) {
    zones.push({
      uuid: 'zone-board-pour',
      name: 'Board pour',
      netName: getProjectPourConfig(project).netName ?? 'GND',
      layer: project.pcb.gndPourLayer ?? 'B.Cu',
      priority: 0,
    });
  }
  return zones
    .map((z, i) => ({ z, i }))
    .sort((a, b) => (b.z.priority ?? 0) - (a.z.priority ?? 0) || a.i - b.i)
    .map((e) => e.z);
}

function zoneOutline(zone: PcbCopperZone, model: PcbModel): PolyMm[] {
  const board = unionPolys([model.outline]);
  if (!zone.polygonMm || zone.polygonMm.length < 3) return board;
  return intersectPolys(board, unionPolys([zone.polygonMm.map((p) => ({ x: p.xMm, y: p.yMm }))]));
}

export function fillCopperZones(project: ProjectGraph, prebuilt?: PcbModel): FilledZone[] {
  const zones = getEffectiveZones(project);
  if (zones.length === 0) return [];
  const model = prebuilt ?? buildPcbModel(project);
  const baseConfig = getProjectPourConfig(project);

  const ruleCache = new Map<string, ReturnType<typeof resolveEffectiveConstraints>>();
  const rulesFor = (net: string | null, layer: CopperLayer) => {
    const k = `${netKey(net)}|${layer}`;
    let r = ruleCache.get(k);
    if (!r) {
      r = resolveEffectiveConstraints(project, { netName: net ?? undefined, layer });
      ruleCache.set(k, r);
    }
    return r;
  };

  const filled: FilledZone[] = [];

  for (const zone of zones) {
    const layer = zone.layer;
    if (!model.layers.includes(layer)) continue;
    const config: CopperPourConfig = { ...baseConfig, ...zone.config, netName: zone.netName };
    const zoneNet = netKey(zone.netName);
    const own = rulesFor(zone.netName, layer);
    const edgeClr = Math.max(0.2, own.minEdgeClearanceMm);

    // 1. Usable area: board/zone outline pulled back from every milled edge
    let area = intersectPolys(
      zoneOutline(zone, model),
      offsetPolys(unionPolys([model.outline]), -edgeClr)
    );
    const blocked: PolyMm[] = [];
    if (model.cutouts.length) blocked.push(...offsetPolys(unionPolys(model.cutouts), edgeClr));
    for (const kz of project.pcb.keepoutZones ?? []) {
      if (kz.layer === 'All' || kz.layer === layer) {
        blocked.push(keepoutPoly(kz));
      }
    }

    // 2. Foreign copper isolation, grouped by clearance so each group is one offset
    const byClearance = new Map<number, PolyMm[]>();
    const ownPads: CopperPad[] = [];
    const push = (clr: number, polys: PolyMm[]) => {
      const k = Number(clr.toFixed(4));
      const list = byClearance.get(k);
      if (list) list.push(...polys);
      else byClearance.set(k, [...polys]);
    };
    for (const item of [...model.pads, ...model.tracks, ...model.vias]) {
      if (!item.layers.includes(layer)) continue;
      const isOwn = item.netName !== null && netKey(item.netName) === zoneNet;
      if (isOwn) {
        if (item.kind === 'pad') ownPads.push(item);
        continue;
      }
      const clr =
        item.kind === 'pad' && !item.plated
          ? edgeClr // bare milled hole: treat its wall like a board edge
          : Math.max(config.clearanceMm, rulesFor(item.netName, layer).minPourClearanceMm);
      push(clr, itemPolys(item));
    }
    // Higher-priority zones already filled on this layer
    for (const f of filled) {
      if (f.layer !== layer) continue;
      if (netKey(f.netName) === zoneNet) continue; // same net simply merges
      const clr = Math.max(config.clearanceMm, f.config.clearanceMm);
      for (const isl of f.islands) push(clr, [isl.outer]);
    }
    for (const [clr, polys] of byClearance) blocked.push(...offsetPolys(unionPolys(polys), clr));
    const forbidden = unionPolys(blocked);

    // 3. Thermal moats around own pads
    const moats: PolyMm[] = [];
    if (config.connectionType !== 'solid') {
      const gap = config.connectionType === 'none' ? config.clearanceMm : config.thermalGapMm;
      for (const pad of ownPads) moats.push(...offsetPolys([pad.poly], Math.max(0.05, gap)));
    }

    area = subtractPolys(area, unionPolys([...forbidden, ...moats]));
    // 4. Minimum-width opening removes slivers no fab can etch
    const half = POUR_MIN_THICKNESS_MM / 2;
    area = offsetPolys(offsetPolys(area, -half), half);
    area = simplifyRegion(area, 0.002);
    let islands = toIslands(area);

    // 5. Thermal spokes: only those that reach surviving plane copper
    const padConnections: PourPadConnection[] = [];
    if (config.connectionType === 'thermal') {
      const spokeW = Math.max(0.1, config.thermalSpokeWidthMm);
      const spokes: PolyMm[] = [];
      for (const pad of ownPads) {
        const sw = Math.min(spokeW, pad.w, pad.h);
        const reach = config.thermalGapMm + POUR_MIN_THICKNESS_MM;
        const rx = pad.w / 2 + reach;
        const ry = pad.h / 2 + reach;
        const dirs: Array<[number, number]> =
          config.thermalSpokeCount === 2
            ? pad.w >= pad.h
              ? [[1, 0], [-1, 0]]
              : [[0, 1], [0, -1]]
            : [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let landed = 0;
        for (const [dx, dy] of dirs) {
          const ex = pad.x + dx * rx;
          const ey = pad.y + dy * ry;
          const hw = sw / 2;
          const probes: Array<[number, number]> = [
            [ex, ey],
            [ex + Math.abs(dy) * hw * 0.95, ey + Math.abs(dx) * hw * 0.95],
            [ex - Math.abs(dy) * hw * 0.95, ey - Math.abs(dx) * hw * 0.95],
          ];
          if (!islands.some((isl) => probes.every(([px, py]) => pointInIsland(px, py, isl)))) {
            continue;
          }
          const spoke = rectPoly(
            Math.min(pad.x, ex) - (dx === 0 ? hw : 0),
            Math.min(pad.y, ey) - (dy === 0 ? hw : 0),
            Math.max(pad.x, ex) + (dx === 0 ? hw : 0),
            Math.max(pad.y, ey) + (dy === 0 ? hw : 0)
          );
          if (forbidden.length && regionArea(intersectPolys([spoke], forbidden)) > 1e-5) continue;
          spokes.push(spoke);
          landed++;
        }
        padConnections.push({
          pad,
          mode: 'thermal',
          spokes: landed,
          requestedSpokes: config.thermalSpokeCount,
        });
      }
      if (spokes.length) {
        islands = toIslands(mergeRegions(area, unionPolys(spokes)));
      }
    } else {
      for (const pad of ownPads) {
        const solid = config.connectionType === 'solid';
        padConnections.push({
          pad,
          mode: solid ? 'solid' : 'none',
          spokes: solid ? 4 : 0,
          requestedSpokes: solid ? 4 : 0,
        });
      }
    }

    // 6. Drop dead copper
    const anchors = [
      ...ownPads,
      ...model.vias.filter((v) => netKey(v.netName) === zoneNet),
      ...model.tracks.filter((t) => t.layers.includes(layer) && netKey(t.netName) === zoneNet),
    ];
    const kept: PolyIsland[] = [];
    const removed: PolyIsland[] = [];
    for (const isl of islands) {
      const box = polyBox(isl.outer);
      const live = anchors.some(
        (a) => boxesNear(a.box, box) && itemPolys(a).some((p) => polyTouchesIsland(p, isl))
      );
      (live ? kept : removed).push(isl);
    }

    filled.push({
      zone,
      config,
      layer,
      netName: zone.netName,
      islands: kept,
      removedIslands: removed,
      padConnections,
      areaMm2: kept.reduce((s, i) => s + i.areaMm2, 0),
    });
  }

  return filled;
}

/** SVG path (even-odd) for one island, scaled to canvas units */
export function islandToSvgPath(island: PolyIsland, scale = 1): string {
  const ring = (poly: PolyMm) =>
    `M${poly.map((p) => `${(p.x * scale).toFixed(2)},${(p.y * scale).toFixed(2)}`).join('L')}Z`;
  return [island.outer, ...island.holes].map(ring).join('');
}

export { islandToRegion };
