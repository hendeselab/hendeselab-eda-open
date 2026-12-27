/**
 * Silkscreen artwork as real strokes: body outlines, pin-1 marks, reference
 * designators and user drawings, already clipped off solderable copper and the
 * board edge. The canvas, Gerber and CAM checks all draw from this one result.
 */
import { graphicStrokes } from './boardGraphics';
import { resolveFootprintDef } from './edaRules';
import { type BoxMm, type PolyMm, type PtMm, boxesNear, pointInPoly } from './geometry';
import { nmToMm } from './library';
import { type CopperPad, type PcbModel, buildPcbModel } from './pcbModel';
import { textStrokes, textWidthMm } from './strokeFont';
import type { FootprintDefinition, ProjectGraph } from './types';

export const SILK_LINE_MM = 0.15;
export const SILK_TEXT_MM = 1.0;
const PAD_KEEPOUT_MM = 0.15; // ink to mask opening edge
const EDGE_KEEPOUT_MM = 0.2;

export interface SilkStroke {
  points: PtMm[];
  widthMm: number;
  fpUuid?: string;
  kind: 'outline' | 'pin1' | 'refdes' | 'graphic';
  filled?: boolean;
}

const POLARISED = /^(SOD|SMA_DO|SMB|SMC|LED|CP_|D_|TO_|BARREL|TerminalBlock|JST|PinHeader)/i;

/** Parts of segment a→b that stay on the board and off every keepout box */
function clipSegment(
  a: PtMm,
  b: PtMm,
  boxes: BoxMm[],
  outline: PolyMm,
  minLenMm: number
): Array<[PtMm, PtMm]> {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return [];
  const ts = [0, 1];
  const near = boxes.filter((k) =>
    boxesNear(k, {
      minX: Math.min(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxX: Math.max(a.x, b.x),
      maxY: Math.max(a.y, b.y),
    })
  );
  for (const k of near) {
    if (Math.abs(dx) > 1e-12) ts.push((k.minX - a.x) / dx, (k.maxX - a.x) / dx);
    if (Math.abs(dy) > 1e-12) ts.push((k.minY - a.y) / dy, (k.maxY - a.y) / dy);
  }
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const ex = outline[i].x - outline[j].x;
    const ey = outline[i].y - outline[j].y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    ts.push(((outline[j].x - a.x) * ey - (outline[j].y - a.y) * ex) / den);
  }
  const cuts = [...new Set(ts.filter((t) => t >= 0 && t <= 1))].sort((p, q) => p - q);
  const at = (t: number): PtMm => ({ x: a.x + dx * t, y: a.y + dy * t });
  const out: Array<[PtMm, PtMm]> = [];
  let start: number | null = null;
  for (let i = 1; i < cuts.length; i++) {
    const m = at((cuts[i - 1] + cuts[i]) / 2);
    const ok =
      pointInPoly(m.x, m.y, outline) &&
      !near.some((k) => m.x > k.minX && m.x < k.maxX && m.y > k.minY && m.y < k.maxY);
    if (ok && start === null) start = cuts[i - 1];
    if ((!ok || i === cuts.length - 1) && start !== null) {
      const end = ok ? cuts[i] : cuts[i - 1];
      if ((end - start) * len > minLenMm) out.push([at(start), at(end)]);
      start = null;
    }
  }
  return out;
}

function bodyHalfSize(def: FootprintDefinition): { hw: number; hh: number } {
  return {
    hw: (def.bodyWMm ?? Math.max(0.4, def.courtyardW - 0.4)) / 2,
    hh: (def.bodyHMm ?? Math.max(0.4, def.courtyardH - 0.4)) / 2,
  };
}

export function buildSilkscreen(
  project: ProjectGraph,
  side: 'F.SilkS' | 'B.SilkS',
  prebuilt?: PcbModel
): SilkStroke[] {
  const model = prebuilt ?? buildPcbModel(project);
  const cu = side === 'F.SilkS' ? 'F.Cu' : 'B.Cu';
  const outline = model.outline;
  const grow = (b: BoxMm, d: number): BoxMm => ({
    minX: b.minX - d,
    minY: b.minY - d,
    maxX: b.maxX + d,
    maxY: b.maxY + d,
  });
  const margin = PAD_KEEPOUT_MM + SILK_LINE_MM / 2 + 0.05;
  const padBoxes = model.pads.filter((p) => p.layers.includes(cu)).map((p) => grow(p.box, margin));
  // Bare holes and untented vias swallow ink too
  const viaBoxes = project.pcb.vias
    .map((v, i) => ({ v, m: model.vias[i] }))
    .filter(({ v }) => v.protection === 'none')
    .map(({ m }) => grow(m.box, margin));
  const keepouts = [...padBoxes, ...viaBoxes];

  const strokes: SilkStroke[] = [];
  const pushClipped = (
    points: PtMm[],
    widthMm: number,
    kind: SilkStroke['kind'],
    fpUuid?: string,
    boxes = keepouts
  ) => {
    for (let i = 1; i < points.length; i++) {
      for (const [p, q] of clipSegment(
        points[i - 1],
        points[i],
        boxes,
        outline,
        kind === 'outline' ? 0.3 : 0.01 // leftovers of an outline are clutter, letters need every stroke
      )) {
        strokes.push({ points: [p, q], widthMm, kind, fpUuid });
      }
    }
  };

  const parts = project.pcb.footprints.filter((fp) => fp.layer === cu);
  const bodies = parts.map((fp) => {
    const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
    const { hw, hh } = bodyHalfSize(def);
    const swap = fp.rotation === 90 || fp.rotation === 270;
    const cx = nmToMm(fp.xNm);
    const cy = nmToMm(fp.yNm);
    const w = swap ? hh : hw;
    const h = swap ? hw : hh;
    const box: BoxMm = { minX: cx - w, minY: cy - h, maxX: cx + w, maxY: cy + h };
    return { fp, def, cx, cy, box };
  });

  for (const { fp, def, cx, cy, box } of bodies) {
    pushClipped(
      [
        { x: box.minX, y: box.minY },
        { x: box.maxX, y: box.minY },
        { x: box.maxX, y: box.maxY },
        { x: box.minX, y: box.maxY },
        { x: box.minX, y: box.minY },
      ],
      SILK_LINE_MM,
      'outline',
      fp.uuid
    );
    const pad1: CopperPad | undefined = model.pads.find(
      (p) => p.fpUuid === fp.uuid && p.pinNumber === '1'
    );
    if (pad1 && !def.edgeOverhang && (def.pads.length > 2 || POLARISED.test(def.id))) {
      const r = 0.3;
      const sx = pad1.x <= cx ? -1 : 1;
      const sy = pad1.y <= cy ? -1 : 1;
      const spots: PtMm[] = [
        { x: box.minX - r - 0.25, y: pad1.y },
        { x: box.maxX + r + 0.25, y: pad1.y },
        { x: pad1.x, y: box.minY - r - 0.25 },
        { x: pad1.x, y: box.maxY + r + 0.25 },
      ];
      // Prefer the body side that pad 1 faces
      spots.sort((p, q) => {
        const score = (s: PtMm) =>
          Math.hypot(s.x - pad1.x, s.y - pad1.y) - ((s.x - cx) * sx + (s.y - cy) * sy) * 0.01;
        return score(p) - score(q);
      });
      const free = spots.find((s) => {
        const b = { minX: s.x - r, minY: s.y - r, maxX: s.x + r, maxY: s.y + r };
        return (
          !keepouts.some((k) => boxesNear(k, b)) &&
          [
            [b.minX, b.minY],
            [b.maxX, b.maxY],
            [b.minX, b.maxY],
            [b.maxX, b.minY],
          ].every(([x, y]) => pointInPoly(x, y, outline))
        );
      });
      if (free) {
        strokes.push({ points: [free, { x: free.x, y: free.y }], widthMm: r * 2, kind: 'pin1', fpUuid: fp.uuid });
      }
    }
  }

  // Reference designators: first free spot around the body, else over the body
  const placed: BoxMm[] = [];
  const dots = strokes.filter((s) => s.kind === 'pin1').map((s) => ({
    minX: s.points[0].x - s.widthMm / 2,
    minY: s.points[0].y - s.widthMm / 2,
    maxX: s.points[0].x + s.widthMm / 2,
    maxY: s.points[0].y + s.widthMm / 2,
  }));
  for (const { fp, cx, cy, box } of bodies) {
    const text = fp.refdes.trim();
    if (!text) continue;
    const hw = textWidthMm(text, SILK_TEXT_MM) / 2 + SILK_LINE_MM / 2;
    const hh = SILK_TEXT_MM / 2 + SILK_LINE_MM / 2;
    const gap = 0.25;
    const spots: PtMm[] = [
      { x: cx, y: box.minY - hh - gap },
      { x: cx, y: box.maxY + hh + gap },
      { x: box.maxX + hw + gap, y: cy },
      { x: box.minX - hw - gap, y: cy },
      { x: cx, y: cy },
    ];
    const boxAt = (s: PtMm): BoxMm => ({ minX: s.x - hw, minY: s.y - hh, maxX: s.x + hw, maxY: s.y + hh });
    const cost = (s: PtMm, idx: number) => {
      const b = boxAt(s);
      const corners: Array<[number, number]> = [
        [b.minX - EDGE_KEEPOUT_MM, b.minY - EDGE_KEEPOUT_MM],
        [b.maxX + EDGE_KEEPOUT_MM, b.minY - EDGE_KEEPOUT_MM],
        [b.maxX + EDGE_KEEPOUT_MM, b.maxY + EDGE_KEEPOUT_MM],
        [b.minX - EDGE_KEEPOUT_MM, b.maxY + EDGE_KEEPOUT_MM],
      ];
      let c = idx * 0.1;
      if (!corners.every(([x, y]) => pointInPoly(x, y, outline))) c += 100;
      c += keepouts.filter((k) => boxesNear(k, b)).length * 10;
      c += placed.filter((k) => boxesNear(k, b, 0.1)).length * 20;
      c += dots.filter((k) => boxesNear(k, b)).length * 5;
      c += bodies.filter((o) => o.fp.uuid !== fp.uuid && boxesNear(o.box, b)).length * 4;
      return c;
    };
    const best = spots
      .map((s, i) => ({ s, c: cost(s, i) }))
      .reduce((a, b) => (b.c < a.c ? b : a)).s;
    placed.push(boxAt(best));
    for (const st of textStrokes(text, best.x, best.y, SILK_TEXT_MM, side === 'B.SilkS')) {
      pushClipped(st.points, SILK_LINE_MM, 'refdes', fp.uuid);
    }
  }

  // User artwork is exported as drawn; DRC-013 reports it when it crosses a pad
  for (const g of project.pcb.graphics ?? []) {
    if (g.layer !== side) continue;
    for (const st of graphicStrokes(g)) strokes.push({ ...st, kind: 'graphic' });
  }
  return strokes;
}
