/**
 * Physical connectivity: which pads of a net are really joined by copper that
 * touches (tracks, plated barrels, filled zones). Produces the ratsnest as a
 * minimum spanning tree over the remaining open clusters.
 */
import { type FilledZone, fillCopperZones } from './copperPour';
import { boxesNear, polyBox, polyPolyNearest, polyTouchesIsland } from './geometry';
import {
  type CopperItem,
  type CopperPad,
  type PcbModel,
  buildPcbModel,
  itemPolys,
  netKey,
} from './pcbModel';
import type { CopperLayer, ProjectGraph } from './types';

export interface RatsnestLine {
  netName: string;
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  routed: boolean;
}

export interface NetCluster {
  pads: CopperPad[];
  items: CopperItem[];
}

export interface NetConnectivity {
  netName: string;
  /** Pads grouped by copper that actually touches; 1 cluster = fully connected */
  clusters: NetCluster[];
}

class Dsu {
  private readonly p: number[];
  constructor(n: number) {
    this.p = Array.from({ length: n }, (_, i) => i);
  }
  find(x: number): number {
    while (this.p[x] !== x) {
      this.p[x] = this.p[this.p[x]];
      x = this.p[x];
    }
    return x;
  }
  unite(a: number, b: number): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.p[rb] = ra;
    return true;
  }
}

export function itemsTouch(a: CopperItem, b: CopperItem): boolean {
  if (!a.layers.some((l: CopperLayer) => b.layers.includes(l))) return false;
  if (!boxesNear(a.box, b.box, 1e-4)) return false;
  return itemPolys(a).some((pa) =>
    itemPolys(b).some((pb) => polyPolyNearest(pa, pb).dist <= 1e-4)
  );
}

export function computeNetConnectivity(
  project: ProjectGraph,
  prebuilt?: { model?: PcbModel; zones?: FilledZone[] }
): NetConnectivity[] {
  const model = prebuilt?.model ?? buildPcbModel(project);
  const zones = prebuilt?.zones ?? fillCopperZones(project, model);

  const byNet = new Map<string, CopperItem[]>();
  for (const it of [...model.pads, ...model.tracks, ...model.vias]) {
    const k = netKey(it.netName);
    if (!k) continue;
    const list = byNet.get(k);
    if (list) list.push(it);
    else byNet.set(k, [it]);
  }

  const out: NetConnectivity[] = [];
  for (const net of model.nets) {
    const items = byNet.get(netKey(net.name)) ?? [];
    if (!items.some((i) => i.kind === 'pad')) continue;
    const islands = zones
      .filter((z) => netKey(z.netName) === netKey(net.name))
      .flatMap((z) =>
        z.islands.map((island) => ({ layer: z.layer, island, box: polyBox(island.outer) }))
      );
    const dsu = new Dsu(items.length + islands.length);
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (dsu.find(i) !== dsu.find(j) && itemsTouch(items[i], items[j])) dsu.unite(i, j);
      }
      for (let k = 0; k < islands.length; k++) {
        const isl = islands[k];
        const node = items.length + k;
        if (!items[i].layers.includes(isl.layer) || dsu.find(i) === dsu.find(node)) continue;
        if (!boxesNear(items[i].box, isl.box)) continue;
        if (itemPolys(items[i]).some((p) => polyTouchesIsland(p, isl.island))) dsu.unite(i, node);
      }
    }
    for (let a = 0; a < islands.length; a++) {
      for (let b = a + 1; b < islands.length; b++) {
        if (islands[a].layer !== islands[b].layer) continue;
        if (polyTouchesIsland(islands[a].island.outer, islands[b].island)) {
          dsu.unite(items.length + a, items.length + b);
        }
      }
    }
    const clusters = new Map<number, NetCluster>();
    items.forEach((it, i) => {
      const r = dsu.find(i);
      let c = clusters.get(r);
      if (!c) {
        c = { pads: [], items: [] };
        clusters.set(r, c);
      }
      c.items.push(it);
      if (it.kind === 'pad') c.pads.push(it);
    });
    out.push({
      netName: net.name,
      clusters: [...clusters.values()].filter((c) => c.pads.length > 0),
    });
  }
  return out;
}

/** Prim MST over pad centres; returns index pairs */
function mst(pads: CopperPad[]): Array<[number, number]> {
  const n = pads.length;
  const edges: Array<[number, number]> = [];
  if (n < 2) return edges;
  const dist = new Array<number>(n).fill(Infinity);
  const from = new Array<number>(n).fill(0);
  const used = new Array<boolean>(n).fill(false);
  let cur = 0;
  used[0] = true;
  for (let step = 1; step < n; step++) {
    let next = -1;
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const d = Math.hypot(pads[i].x - pads[cur].x, pads[i].y - pads[cur].y);
      if (d < dist[i]) {
        dist[i] = d;
        from[i] = cur;
      }
      if (next < 0 || dist[i] < dist[next]) next = i;
    }
    edges.push([from[next], next]);
    used[next] = true;
    cur = next;
  }
  return edges;
}

/**
 * One line per connection of each net (pads − 1): `routed` lines lie inside a
 * copper cluster, the others are the shortest links still needed to close the net.
 */
export function ratsnestFromConnectivity(nets: NetConnectivity[]): RatsnestLine[] {
  const lines: RatsnestLine[] = [];
  const push = (netName: string, a: CopperPad, b: CopperPad, routed: boolean) =>
    lines.push({ netName, x1Mm: a.x, y1Mm: a.y, x2Mm: b.x, y2Mm: b.y, routed });

  for (const net of nets) {
    const { clusters } = net;
    for (const c of clusters) for (const [a, b] of mst(c.pads)) push(net.netName, c.pads[a], c.pads[b], true);
    if (clusters.length < 2) continue;

    const candidates: Array<{ i: number; j: number; a: CopperPad; b: CopperPad; d: number }> = [];
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        let best = { a: clusters[i].pads[0], b: clusters[j].pads[0], d: Infinity };
        for (const a of clusters[i].pads) {
          for (const b of clusters[j].pads) {
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < best.d) best = { a, b, d };
          }
        }
        candidates.push({ i, j, ...best });
      }
    }
    candidates.sort((x, y) => x.d - y.d);
    const dsu = new Dsu(clusters.length);
    for (const c of candidates) if (dsu.unite(c.i, c.j)) push(net.netName, c.a, c.b, false);
  }
  return lines;
}
