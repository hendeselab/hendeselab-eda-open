/**
 * Board profile drawn on Edge.Cuts. Lines, arcs, curves and closed shapes are
 * chained into loops: the largest loop is the board, loops inside it are
 * cutouts. The rest of the program keeps reading outlinePolygonMm / cutouts /
 * widthNm / heightNm, which are derived here after every edit.
 */
import { type PolyMm, type PtMm, pointInPoly, polyBox, signedArea } from './geometry';
import { graphicStrokes, translateGraphic } from './boardGraphics';
import { mmToNm, nmToMm } from './library';
import type { PcbBoard, PcbCutout, PcbGraphicItem, PcbOutlinePoint } from './types';

/** Ends closer than this are treated as joined */
export const EDGE_JOIN_MM = 0.01;
const EDGE_LINE_MM = 0.15;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const pt = (p: PcbOutlinePoint): PtMm => ({ x: p.xMm, y: p.yMm });

export interface EdgeProblem {
  kind: 'open' | 'branch' | 'crossing' | 'separate';
  x: number;
  y: number;
  uuid: string;
}

export interface ResolvedProfile {
  outline: PolyMm | null;
  /** Drawings that make up the outer contour */
  outerUuids: string[];
  /** Loops inside the outline with the drawing they came from (null when chained from several) */
  cutouts: Array<{ poly: PolyMm; source: PcbGraphicItem | null; key: string }>;
  problems: EdgeProblem[];
}

export function resolveBoardProfile(edges: PcbGraphicItem[]): ResolvedProfile {
  const loops: Array<ResolvedProfile['cutouts'][number] & { uuids: string[] }> = [];
  const problems: EdgeProblem[] = [];
  const open: Array<{ pts: PtMm[]; uuid: string }> = [];
  for (const g of edges) {
    for (const s of graphicStrokes(g)) {
      if (s.points.length < 2) continue;
      const a = s.points[0];
      const b = s.points[s.points.length - 1];
      if (['rect', 'circle', 'polygon'].includes(g.kind)) {
        loops.push({ poly: s.points.slice(0, -1), source: g, key: g.uuid, uuids: [g.uuid] });
      } else if (Math.hypot(a.x - b.x, a.y - b.y) > EDGE_JOIN_MM || s.points.length > 3) {
        open.push({ pts: s.points, uuid: g.uuid });
      }
    }
  }

  // Join segment ends into nodes, then walk every node that has exactly two ends
  const nodes: Array<{ x: number; y: number; ends: Array<{ seg: number; end: 0 | 1 }> }> = [];
  const nodeOf = open.map(() => [0, 0] as [number, number]);
  open.forEach((seg, i) => {
    ([0, 1] as const).forEach((end) => {
      const p = end === 0 ? seg.pts[0] : seg.pts[seg.pts.length - 1];
      let n = nodes.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) <= EDGE_JOIN_MM);
      if (n < 0) {
        n = nodes.length;
        nodes.push({ x: p.x, y: p.y, ends: [] });
      }
      nodes[n].ends.push({ seg: i, end });
      nodeOf[i][end] = n;
    });
  });
  for (const n of nodes) {
    if (n.ends.length === 1) problems.push({ kind: 'open', x: n.x, y: n.y, uuid: open[n.ends[0].seg].uuid });
    else if (n.ends.length > 2) problems.push({ kind: 'branch', x: n.x, y: n.y, uuid: open[n.ends[0].seg].uuid });
  }
  const used = new Set<number>();
  for (let i = 0; i < open.length; i++) {
    if (used.has(i)) continue;
    const chain: PtMm[] = [];
    const uuids: string[] = [];
    let seg = i;
    let enter: 0 | 1 = 0;
    let closed = false;
    for (;;) {
      used.add(seg);
      uuids.push(open[seg].uuid);
      const pts = enter === 0 ? open[seg].pts : [...open[seg].pts].reverse();
      chain.push(...pts.slice(0, -1));
      const exit: number = nodeOf[seg][enter === 0 ? 1 : 0];
      if (exit === nodeOf[i][0]) {
        closed = nodes[exit].ends.length === 2;
        break;
      }
      const next: { seg: number; end: 0 | 1 } | undefined = nodes[exit].ends.length === 2 ? nodes[exit].ends.find((e) => !used.has(e.seg)) : undefined;
      if (!next) break;
      seg = next.seg;
      enter = next.end;
    }
    if (closed && chain.length >= 3) loops.push({ poly: chain, source: null, key: open[i].uuid, uuids });
  }

  const valid = loops.filter((l) => Math.abs(signedArea(l.poly)) > 1e-3);
  for (const l of valid) {
    const x = selfCrossing(l.poly);
    if (x) problems.push({ kind: 'crossing', x: x.x, y: x.y, uuid: l.key });
  }
  valid.sort((a, b) => Math.abs(signedArea(b.poly)) - Math.abs(signedArea(a.poly)));
  const board = valid[0];
  if (!board) return { outline: null, outerUuids: [], cutouts: [], problems };
  const cutouts: ResolvedProfile['cutouts'] = [];
  for (const l of valid.slice(1)) {
    if (pointInPoly(l.poly[0].x, l.poly[0].y, board.poly)) cutouts.push(l);
    else problems.push({ kind: 'separate', x: l.poly[0].x, y: l.poly[0].y, uuid: l.key });
  }
  return { outline: board.poly, outerUuids: board.uuids, cutouts, problems };
}

function selfCrossing(poly: PolyMm): PtMm | null {
  const n = poly.length;
  if (n > 1500) return null;
  const cross = (o: PtMm, a: PtMm, b: PtMm) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      const d1 = cross(a, b, c);
      const d2 = cross(a, b, d);
      const d3 = cross(c, d, a);
      const d4 = cross(c, d, b);
      if (d1 * d2 < -1e-12 && d3 * d4 < -1e-12) {
        const t = d3 / (d3 - d4);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
  }
  return null;
}

const boardW = (pcb: PcbBoard) => nmToMm(pcb.widthNm);
const boardH = (pcb: PcbBoard) => nmToMm(pcb.heightNm);

const edgeLine = (uuid: string, a: PcbOutlinePoint, b: PcbOutlinePoint): PcbGraphicItem => ({
  uuid,
  kind: 'line',
  layer: 'Edge.Cuts',
  x1Mm: a.xMm,
  y1Mm: a.yMm,
  x2Mm: b.xMm,
  y2Mm: b.yMm,
  widthMm: EDGE_LINE_MM,
});

/** Edge.Cuts drawings of the board; older boards without any get them from their stored outline */
export function getEdgeGraphics(pcb: PcbBoard): PcbGraphicItem[] {
  const drawn = (pcb.graphics ?? []).filter((g) => g.layer === 'Edge.Cuts');
  if (drawn.length > 0) return drawn;
  const corners =
    pcb.outlinePolygonMm && pcb.outlinePolygonMm.length >= 3
      ? pcb.outlinePolygonMm
      : [
          { xMm: 0, yMm: 0 },
          { xMm: boardW(pcb), yMm: 0 },
          { xMm: boardW(pcb), yMm: boardH(pcb) },
          { xMm: 0, yMm: boardH(pcb) },
        ];
  const out = corners.map((c, i) => edgeLine(`edge-${i + 1}`, c, corners[(i + 1) % corners.length]));
  for (const cut of pcb.cutouts ?? []) {
    const base = { uuid: cut.uuid, layer: 'Edge.Cuts' as const, widthMm: EDGE_LINE_MM };
    if (cut.shape === 'circle' && cut.cxMm !== undefined && cut.cyMm !== undefined && cut.radiusMm) {
      out.push({ ...base, kind: 'circle', x1Mm: cut.cxMm, y1Mm: cut.cyMm, radiusMm: cut.radiusMm });
    } else if (cut.shape === 'rect' && cut.xMm !== undefined && cut.yMm !== undefined && cut.wMm && cut.hMm) {
      out.push({ ...base, kind: 'rect', x1Mm: cut.xMm, y1Mm: cut.yMm, x2Mm: cut.xMm + cut.wMm, y2Mm: cut.yMm + cut.hMm });
    } else if (cut.points && cut.points.length >= 3) {
      out.push({ ...base, kind: 'polygon', x1Mm: cut.points[0].xMm, y1Mm: cut.points[0].yMm, points: cut.points });
    }
  }
  return out;
}

/** Every drawing on the board, including the profile */
export function getBoardGraphics(pcb: PcbBoard): PcbGraphicItem[] {
  return [...(pcb.graphics ?? []).filter((g) => g.layer !== 'Edge.Cuts'), ...getEdgeGraphics(pcb)];
}

/** Move everything on the board, e.g. when the profile's corner is brought back to (0, 0) */
function translateBoard(pcb: PcbBoard, dx: number, dy: number): PcbBoard {
  const nx = mmToNm(dx);
  const ny = mmToNm(dy);
  const mv = (p: PcbOutlinePoint) => ({ xMm: r4(p.xMm + dx), yMm: r4(p.yMm + dy) });
  return {
    ...pcb,
    footprints: pcb.footprints.map((f) => ({ ...f, xNm: f.xNm + nx, yNm: f.yNm + ny })),
    tracks: pcb.tracks.map((t) => ({ ...t, points: t.points.map((p) => ({ xNm: p.xNm + nx, yNm: p.yNm + ny })) })),
    vias: pcb.vias.map((v) => ({ ...v, xNm: v.xNm + nx, yNm: v.yNm + ny })),
    ...(pcb.graphics ? { graphics: pcb.graphics.map((g) => translateGraphic(g, dx, dy)) } : {}),
    ...(pcb.zones
      ? { zones: pcb.zones.map((z) => ({ ...z, ...(z.polygonMm ? { polygonMm: z.polygonMm.map(mv) } : {}), ...(z.holesMm ? { holesMm: z.holesMm.map((h) => h.map(mv)) } : {}) })) }
      : {}),
    ...(pcb.keepoutZones
      ? {
          keepoutZones: pcb.keepoutZones.map((k) => ({
            ...k,
            xMm: r4(k.xMm + dx),
            yMm: r4(k.yMm + dy),
            ...(k.polygonMm ? { polygonMm: k.polygonMm.map(mv) } : {}),
          })),
        }
      : {}),
    ...(pcb.gridConfig
      ? {
          gridConfig: {
            ...pcb.gridConfig,
            originXMm: r4(pcb.gridConfig.originXMm + dx),
            originYMm: r4(pcb.gridConfig.originYMm + dy),
          },
        }
      : {}),
    outlineShiftMm: { x: r4((pcb.outlineShiftMm?.x ?? 0) + dx), y: r4((pcb.outlineShiftMm?.y ?? 0) + dy) },
  };
}

/**
 * Recompute the board shape from the Edge.Cuts drawings. While the profile is
 * open the last valid shape stays in force and DRC-018 blocks the release.
 */
export function syncBoardOutline(pcb: PcbBoard): PcbBoard {
  const edges = (pcb.graphics ?? []).filter((g) => g.layer === 'Edge.Cuts');
  if (edges.length === 0) return pcb;
  const first = resolveBoardProfile(edges);
  if (!first.outline) return pcb;
  const b0 = polyBox(first.outline);
  const shifted = Math.abs(b0.minX) > 1e-6 || Math.abs(b0.minY) > 1e-6;
  const base = shifted ? translateBoard(pcb, -r4(b0.minX), -r4(b0.minY)) : pcb;
  const { outline, cutouts } = shifted
    ? resolveBoardProfile((base.graphics ?? []).filter((g) => g.layer === 'Edge.Cuts'))
    : first;
  if (!outline) return pcb;
  const b = polyBox(outline);
  const w = r4(b.maxX);
  const h = r4(b.maxY);
  const isRect =
    outline.length === 4 &&
    outline.every(
      (p) =>
        (Math.abs(p.x) < 1e-6 || Math.abs(p.x - w) < 1e-6) && (Math.abs(p.y) < 1e-6 || Math.abs(p.y - h) < 1e-6)
    );
  const cuts: PcbCutout[] = cutouts.map(({ poly, source, key }) => {
    if (source?.kind === 'circle' && source.radiusMm) {
      return { uuid: key, shape: 'circle', cxMm: source.x1Mm, cyMm: source.y1Mm, radiusMm: source.radiusMm };
    }
    if (source?.kind === 'rect') {
      const c = polyBox(poly);
      return { uuid: key, shape: 'rect', xMm: c.minX, yMm: c.minY, wMm: r4(c.maxX - c.minX), hMm: r4(c.maxY - c.minY) };
    }
    return { uuid: key, shape: 'polygon', points: poly.map((p) => ({ xMm: p.x, yMm: p.y })) };
  });
  return {
    ...base,
    widthNm: mmToNm(w),
    heightNm: mmToNm(h),
    outlinePolygonMm: isRect ? undefined : outline.map((p) => ({ xMm: r4(p.x), yMm: r4(p.y) })),
    cutouts: cuts,
  };
}

/**
 * Edit the board drawings. The callback sees the profile as ordinary items even
 * on boards that never had Edge.Cuts drawings; the board shape follows.
 */
export function editGraphics(pcb: PcbBoard, edit: (items: PcbGraphicItem[]) => PcbGraphicItem[]): PcbBoard {
  const before = getBoardGraphics(pcb);
  const after = edit(before);
  const edgesOf = (list: PcbGraphicItem[]) => list.filter((g) => g.layer === 'Edge.Cuts');
  const eb = edgesOf(before);
  const ea = edgesOf(after);
  const edgesChanged = ea.length !== eb.length || ea.some((g, i) => g !== eb[i]);
  if (!edgesChanged) {
    const stored = (pcb.graphics ?? []).some((g) => g.layer === 'Edge.Cuts');
    return { ...pcb, graphics: stored ? after : after.filter((g) => g.layer !== 'Edge.Cuts') };
  }
  return syncBoardOutline({ ...pcb, graphics: after });
}

/**
 * Add drawings to the board. A closed shape on Edge.Cuts that surrounds the
 * present board is taken as the new outer contour instead of turning the old
 * one into a cutout.
 */
export function addGraphics(pcb: PcbBoard, added: PcbGraphicItem[]): PcbBoard {
  if (!added.some((g) => g.layer === 'Edge.Cuts')) return editGraphics(pcb, (items) => [...items, ...added]);
  const edges = getEdgeGraphics(pcb);
  const old = resolveBoardProfile(edges);
  const next = resolveBoardProfile([...edges, ...added]);
  const replaced =
    next.outerUuids.length > 0 && old.outerUuids.length > 0 && !next.outerUuids.some((u) => old.outerUuids.includes(u));
  const drop = new Set(replaced ? old.outerUuids : []);
  return editGraphics(pcb, (items) => [...items.filter((g) => !drop.has(g.uuid)), ...added]);
}

/** Swap the outer contour for a newly drawn one of any size; cutouts inside it stay */
export function replaceOuterProfile(pcb: PcbBoard, contour: PcbGraphicItem[]): PcbBoard {
  const drop = new Set(resolveBoardProfile(getEdgeGraphics(pcb)).outerUuids);
  return editGraphics(pcb, (items) => [...items.filter((g) => !drop.has(g.uuid)), ...contour]);
}

// ── Ready-made profiles ─────────────────────────────────────────────────────

export type BoardShape = 'rect' | 'rounded' | 'chamfer' | 'circle' | 'l-shape';

export interface BoardShapeSpec {
  shape: BoardShape;
  widthMm: number;
  heightMm: number;
  /** Corner radius / chamfer length */
  cornerMm?: number;
  /** Size of the corner removed from an L-shaped board */
  notchWMm?: number;
  notchHMm?: number;
}

export function boardShapeGraphics(spec: BoardShapeSpec): PcbGraphicItem[] {
  const w = r4(spec.widthMm);
  const h = r4(spec.heightMm);
  const c = r4(Math.max(0, Math.min(spec.cornerMm ?? 0, Math.min(w, h) / 2)));
  const p = (x: number, y: number) => ({ xMm: r4(x), yMm: r4(y) });
  const base = { layer: 'Edge.Cuts' as const, widthMm: EDGE_LINE_MM };
  if (spec.shape === 'circle') {
    const r = w / 2;
    return [{ ...base, uuid: 'edge-1', kind: 'circle', x1Mm: r4(r), y1Mm: r4(r), radiusMm: r4(r) }];
  }
  const chain = (pts: PcbOutlinePoint[]) => {
    const u = pts.filter((q, i) => {
      const n = pts[(i + 1) % pts.length];
      return Math.hypot(q.xMm - n.xMm, q.yMm - n.yMm) > EDGE_JOIN_MM;
    });
    return u.map((q, i) => edgeLine(`edge-${i + 1}`, q, u[(i + 1) % u.length]));
  };
  if (spec.shape === 'l-shape') {
    const nw = r4(Math.min(spec.notchWMm ?? w / 2, w - 1));
    const nh = r4(Math.min(spec.notchHMm ?? h / 2, h - 1));
    return chain([p(0, 0), p(w - nw, 0), p(w - nw, nh), p(w, nh), p(w, h), p(0, h)]);
  }
  if (spec.shape === 'rect' || c < EDGE_JOIN_MM) return chain([p(0, 0), p(w, 0), p(w, h), p(0, h)]);
  if (spec.shape === 'chamfer') {
    return chain([p(c, 0), p(w - c, 0), p(w, c), p(w, h - c), p(w - c, h), p(c, h), p(0, h - c), p(0, c)]);
  }
  const k = c * (1 - Math.SQRT1_2);
  const arcs: Array<[PcbOutlinePoint, PcbOutlinePoint, PcbOutlinePoint]> = [
    [p(w - c, 0), p(w - k, k), p(w, c)],
    [p(w, h - c), p(w - k, h - k), p(w - c, h)],
    [p(c, h), p(k, h - k), p(0, h - c)],
    [p(0, c), p(k, k), p(c, 0)],
  ];
  const out: PcbGraphicItem[] = [];
  arcs.forEach((a, i) => {
    const prevEnd = arcs[(i + 3) % 4][2];
    if (Math.hypot(prevEnd.xMm - a[0].xMm, prevEnd.yMm - a[0].yMm) > EDGE_JOIN_MM) {
      out.push(edgeLine(`edge-${out.length + 1}`, prevEnd, a[0]));
    }
    out.push({ ...base, uuid: `edge-${out.length + 1}`, kind: 'arc', x1Mm: a[0].xMm, y1Mm: a[0].yMm, points: a });
  });
  return out;
}

/** Replace the outer profile; cutouts that still fall inside the new board are kept */
export function setBoardShape(pcb: PcbBoard, spec: BoardShapeSpec): PcbBoard {
  const next = boardShapeGraphics(spec);
  const { outline } = resolveBoardProfile(next);
  return editGraphics(pcb, (items) => {
    const edges = items.filter((g) => g.layer === 'Edge.Cuts');
    const keep = new Set(resolveBoardProfile(edges).cutouts.map((c) => c.source?.uuid).filter(Boolean));
    const holes = edges.filter((g) => {
      if (!keep.has(g.uuid) || !outline) return false;
      const s = graphicStrokes(g)[0]?.points ?? [];
      return s.length > 0 && s.every((q) => pointInPoly(q.x, q.y, outline));
    });
    return [...items.filter((g) => g.layer !== 'Edge.Cuts'), ...next, ...holes.map((g) => (g.uuid.startsWith('edge-') ? { ...g, uuid: `cut-${g.uuid}` } : g))];
  });
}

/** Store a complete outline (DXF import, reset) as the only source of the profile */
export function replaceBoardOutline(
  pcb: PcbBoard,
  next: Pick<PcbBoard, 'widthNm' | 'heightNm' | 'outlinePolygonMm' | 'cutouts'>
): PcbBoard {
  return { ...pcb, ...next, graphics: (pcb.graphics ?? []).filter((g) => g.layer !== 'Edge.Cuts') };
}

/** Corner points of the profile as an editable table */
export function profileCorners(pcb: PcbBoard): PtMm[] {
  const { outline } = resolveBoardProfile(getEdgeGraphics(pcb));
  return outline ?? (pcb.outlinePolygonMm ?? []).map(pt);
}
