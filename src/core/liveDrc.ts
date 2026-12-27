/** Clearance check for copper that is still being drawn (interactive routing) */
import { type PtMm, boxesNear, polyBox, polyPolyNearest, polylinePolys } from './geometry';
import { type PcbModel, itemPolys, netKey } from './pcbModel';
import { resolveEffectiveConstraints } from './services';
import type { CopperLayer, ProjectGraph } from './types';

export interface LiveConflict {
  x: number;
  y: number;
  gapMm: number;
  requiredMm: number;
  label: string;
}

/** Closest foreign copper that the unfinished track would violate, or null when it is legal */
export function findRouteConflict(
  project: ProjectGraph,
  model: PcbModel,
  route: { netName: string; layer: CopperLayer; widthMm: number; points: PtMm[] }
): LiveConflict | null {
  if (route.points.length < 2) return null;
  const polys = polylinePolys(route.points, route.widthMm);
  if (polys.length === 0) return null;
  const boxes = polys.map(polyBox);
  const clr = (net: string | null) =>
    resolveEffectiveConstraints(project, { netName: net ?? undefined, layer: route.layer }).minClearanceMm;
  const own = clr(route.netName);
  let worst: LiveConflict | null = null;
  for (const item of [...model.pads, ...model.tracks, ...model.vias]) {
    if (!item.layers.includes(route.layer) || netKey(item.netName) === netKey(route.netName)) continue;
    if (!boxes.some((b) => boxesNear(b, item.box, 1))) continue;
    const requiredMm = Math.max(own, clr(item.netName));
    for (const other of itemPolys(item)) {
      for (const poly of polys) {
        const n = polyPolyNearest(poly, other);
        if (n.dist >= requiredMm - 2e-3 || (worst && worst.gapMm <= n.dist)) continue;
        worst = {
          x: n.bx,
          y: n.by,
          gapMm: n.dist,
          requiredMm,
          label: item.kind === 'pad' ? `${item.refdes}.${item.pinNumber}` : (item.netName ?? '?'),
        };
      }
    }
  }
  return worst;
}
