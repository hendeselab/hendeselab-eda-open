/**
 * Flattened copper model of a board: every pad, track segment and via with its
 * net, layer span and exact polygon. DRC, pours, ratsnest, autorouter and
 * fabrication verification all start from this one representation.
 */
import { getFootprintPadsWorldMm } from './edaRules';
import {
  type BoxMm,
  type PolyMm,
  type PtMm,
  circlePoly,
  polyBox,
  polylinePolys,
  rectPoly,
  shapePoly,
} from './geometry';
import { graphicStrokes } from './boardGraphics';
import { getActiveCopperLayers, nmToMm } from './library';
import { isCopperLayer } from './pcbLayers';
import { extractNets } from './math';
import type { CopperLayer, ExtractedNet, PcbCutout, ProjectGraph } from './types';

export interface CopperPad {
  kind: 'pad';
  uuid: string;
  fpUuid: string;
  refdes: string;
  pinNumber: string;
  netName: string | null;
  layers: CopperLayer[];
  x: number;
  y: number;
  w: number;
  h: number;
  shape: 'rect' | 'round' | 'oval';
  drillMm: number;
  slotLenMm: number;
  /** False for mounting holes whose copper does not extend past the drill */
  plated: boolean;
  poly: PolyMm;
  box: BoxMm;
}

export interface CopperTrack {
  /** Copper drawing (text, logo, line); belongs to no net */
  graphic?: boolean;
  /** Written as a filled region instead of a line */
  region?: boolean;
  kind: 'track';
  uuid: string;
  netName: string | null;
  layers: CopperLayer[];
  points: PtMm[];
  widthMm: number;
  polys: PolyMm[];
  box: BoxMm;
}

export interface CopperVia {
  kind: 'via';
  uuid: string;
  netName: string | null;
  layers: CopperLayer[];
  x: number;
  y: number;
  diaMm: number;
  drillMm: number;
  poly: PolyMm;
  box: BoxMm;
}

export type CopperItem = CopperPad | CopperTrack | CopperVia;

export interface PcbModel {
  boardW: number;
  boardH: number;
  layers: CopperLayer[];
  outline: PolyMm;
  cutouts: PolyMm[];
  nets: ExtractedNet[];
  pads: CopperPad[];
  tracks: CopperTrack[];
  vias: CopperVia[];
}

export const netKey = (name: string | null | undefined): string => (name ?? '').trim().toUpperCase();

export function getBoardOutlineMm(project: ProjectGraph): PolyMm {
  const poly = project.pcb.outlinePolygonMm;
  if (poly && poly.length >= 3) return poly.map((p) => ({ x: p.xMm, y: p.yMm }));
  return rectPoly(0, 0, nmToMm(project.pcb.widthNm), nmToMm(project.pcb.heightNm));
}

export function cutoutToPoly(cut: PcbCutout): PolyMm | null {
  if (cut.shape === 'circle' && cut.cxMm !== undefined && cut.cyMm !== undefined && cut.radiusMm) {
    return circlePoly(cut.cxMm, cut.cyMm, cut.radiusMm);
  }
  if (cut.shape === 'rect' && cut.xMm !== undefined && cut.yMm !== undefined && cut.wMm && cut.hMm) {
    return rectPoly(cut.xMm, cut.yMm, cut.xMm + cut.wMm, cut.yMm + cut.hMm);
  }
  if (cut.shape === 'polygon' && cut.points && cut.points.length >= 3) {
    return cut.points.map((p) => ({ x: p.xMm, y: p.yMm }));
  }
  return null;
}

export function itemPolys(item: CopperItem): PolyMm[] {
  return item.kind === 'track' ? item.polys : [item.poly];
}

export function buildPcbModel(project: ProjectGraph): PcbModel {
  const layers = getActiveCopperLayers(project.pcb.stackup);
  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const p of net.pins) pinToNet.set(`${p.componentUuid}:${p.pinNumber}`, net.name);
  }

  const pads: CopperPad[] = [];
  for (const fp of project.pcb.footprints) {
    getFootprintPadsWorldMm(fp, project.pcb.customFootprints).forEach((p, idx) => {
      const poly = shapePoly(p.shape, p.xMm, p.yMm, p.widthMm, p.heightMm);
      const slotLenMm = p.slotLenMm ?? 0;
      const plated =
        p.drillMm <= 0 ||
        Math.min(p.widthMm, p.heightMm) > p.drillMm + 0.02;
      pads.push({
        kind: 'pad',
        uuid: `${fp.uuid}:${p.pinNumber}:${idx}`,
        fpUuid: fp.uuid,
        refdes: fp.refdes,
        pinNumber: p.pinNumber,
        netName: pinToNet.get(`${fp.uuid}:${p.pinNumber}`) ?? null,
        layers: p.layer === 'All' ? layers : [p.layer],
        x: p.xMm,
        y: p.yMm,
        w: p.widthMm,
        h: p.heightMm,
        shape: p.shape,
        drillMm: p.drillMm,
        slotLenMm,
        plated,
        poly,
        box: polyBox(poly),
      });
    });
  }

  const tracks: CopperTrack[] = [];
  for (const t of project.pcb.tracks) {
    if (t.points.length < 2) continue;
    const points = t.points.map((p) => ({ x: nmToMm(p.xNm), y: nmToMm(p.yNm) }));
    const widthMm = nmToMm(t.widthNm);
    const polys = polylinePolys(points, widthMm);
    const half = widthMm / 2;
    const b = polyBox(points);
    tracks.push({
      kind: 'track',
      uuid: t.uuid,
      netName: t.netName || null,
      layers: [t.layer],
      points,
      widthMm,
      polys,
      box: { minX: b.minX - half, minY: b.minY - half, maxX: b.maxX + half, maxY: b.maxY + half },
    });
  }

  // Drawings on copper layers are real copper without a net
  for (const g of project.pcb.graphics ?? []) {
    if (!isCopperLayer(g.layer) || !layers.includes(g.layer)) continue;
    for (const s of graphicStrokes(g)) {
      const add = (polys: PolyMm[], region: boolean) => {
        if (polys.length === 0) return;
        const box = polyBox(polys.flat());
        tracks.push({
          kind: 'track', uuid: g.uuid, netName: null, layers: [g.layer as CopperLayer],
          points: s.points, widthMm: s.widthMm, polys, box, graphic: true, region,
        });
      };
      add(polylinePolys(s.points, s.widthMm), false);
      if (s.filled && s.points.length > 3) add([s.points.slice(0, -1)], true);
    }
  }

  const vias: CopperVia[] = project.pcb.vias.map((v) => {
    const x = nmToMm(v.xNm);
    const y = nmToMm(v.yNm);
    const diaMm = nmToMm(v.diameterNm);
    const poly = circlePoly(x, y, diaMm / 2);
    return {
      kind: 'via',
      uuid: v.uuid,
      netName: v.netName || null,
      layers,
      x,
      y,
      diaMm,
      drillMm: nmToMm(v.drillNm),
      poly,
      box: polyBox(poly),
    };
  });

  return {
    boardW: nmToMm(project.pcb.widthNm),
    boardH: nmToMm(project.pcb.heightNm),
    layers,
    outline: getBoardOutlineMm(project),
    cutouts: (project.pcb.cutouts ?? [])
      .map(cutoutToPoly)
      .filter((p): p is PolyMm => p !== null),
    nets,
    pads,
    tracks,
    vias,
  };
}
