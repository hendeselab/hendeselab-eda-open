/**
 * Automatic content of the documentation layers: part bodies with names on
 * F/B.Fab, courtyards on F/B.CrtYd and the edge clearance limit on Margin.
 */
import { resolveFootprintDef } from './edaRules';
import { offsetPolys, type PtMm, unionPolys } from './geometry';
import { nmToMm } from './library';
import { cutoutToPoly, getBoardOutlineMm } from './pcbModel';
import { resolveEffectiveConstraints } from './services';
import { textStrokes, textWidthMm } from './strokeFont';
import type { PcbLayerId, ProjectGraph } from './types';

export interface DrawingStroke {
  points: PtMm[];
  widthMm: number;
  kind: 'body' | 'reference' | 'value' | 'courtyard' | 'margin';
  fpUuid?: string;
}

const box = (x: number, y: number, hw: number, hh: number): PtMm[] => [
  { x: x - hw, y: y - hh },
  { x: x + hw, y: y - hh },
  { x: x + hw, y: y + hh },
  { x: x - hw, y: y + hh },
  { x: x - hw, y: y - hh },
];

export function buildAssemblyDrawing(project: ProjectGraph, layer: PcbLayerId): DrawingStroke[] {
  const out: DrawingStroke[] = [];
  if (layer === 'Margin') {
    const clr = resolveEffectiveConstraints(project, {}).minEdgeClearanceMm;
    const cuts = (project.pcb.cutouts ?? []).map(cutoutToPoly).filter((p) => p !== null);
    for (const p of [
      ...offsetPolys(unionPolys([getBoardOutlineMm(project)]), -clr),
      ...(cuts.length ? offsetPolys(unionPolys(cuts), clr) : []),
    ]) {
      if (p.length >= 3) out.push({ points: [...p, p[0]], widthMm: 0.05, kind: 'margin' });
    }
    return out;
  }
  if (!['F.Fab', 'B.Fab', 'F.CrtYd', 'B.CrtYd'].includes(layer)) return out;
  const side = layer.startsWith('F.') ? 'F.Cu' : 'B.Cu';
  const mirrored = side === 'B.Cu';
  for (const fp of project.pcb.footprints) {
    if (fp.layer !== side) continue;
    const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
    const swap = fp.rotation === 90 || fp.rotation === 270;
    const x = nmToMm(fp.xNm);
    const y = nmToMm(fp.yNm);
    const size = (w: number, h: number): [number, number] => (swap ? [h / 2, w / 2] : [w / 2, h / 2]);
    if (layer.endsWith('CrtYd')) {
      const [hw, hh] = size(def.courtyardW, def.courtyardH);
      out.push({ points: box(x, y, hw, hh), widthMm: 0.05, kind: 'courtyard', fpUuid: fp.uuid });
      continue;
    }
    const [hw, hh] = size(
      def.bodyWMm ?? Math.max(0.4, def.courtyardW - 0.4),
      def.bodyHMm ?? Math.max(0.4, def.courtyardH - 0.4)
    );
    out.push({ points: box(x, y, hw, hh), widthMm: 0.1, kind: 'body', fpUuid: fp.uuid });
    // Names are scaled to stay inside the body, so neighbouring parts never overlap
    const write = (text: string, cy: number, maxH: number, kind: 'reference' | 'value') => {
      if (!text) return;
      const h = Math.min(1, maxH, (hw * 2 * 0.86) / Math.max(0.1, textWidthMm(text, 1)));
      if (h < 0.2) return;
      for (const s of textStrokes(text, x, cy, h, mirrored)) {
        out.push({ points: s.points, widthMm: Math.max(0.04, h * 0.12), kind, fpUuid: fp.uuid });
      }
    };
    write(fp.refdes, y - hh * 0.3, hh * 0.7, 'reference');
    write(fp.value, y + hh * 0.45, hh * 0.45, 'value');
  }
  return out;
}
