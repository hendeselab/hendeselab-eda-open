/**
 * Geometry of board drawings. Every kind resolves to the same thing — strokes
 * and filled areas in board millimetres — which the canvas, Gerber, KiCad
 * export, DRC and hit testing all share.
 */
import { type BoxMm, type PolyMm, type PtMm, pointInPoly, pointSegNearest, polylinePolys } from './geometry';
import { isBackLayer } from './pcbLayers';
import { textStrokes, textWidthMm } from './strokeFont';
import type { PcbGraphicItem, PcbKeepoutZone, PcbOutlinePoint } from './types';

export const DEFAULT_LINE_MM = 0.15;
/** Largest distance between a curve and its polyline */
const CHORD_ERROR_MM = 0.005;

export interface GraphicStroke {
  points: PtMm[];
  widthMm: number;
  /** The stroke outlines a filled area */
  filled?: boolean;
}

const pt = (p: PcbOutlinePoint): PtMm => ({ x: p.xMm, y: p.yMm });
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

export interface ArcGeometry {
  cx: number;
  cy: number;
  r: number;
  start: number;
  /** Signed sweep in radians; positive is clockwise on screen (Y grows downwards) */
  sweep: number;
}

/** Circle through three points, or null when they are on one line */
export function arcThrough(a: PtMm, m: PtMm, b: PtMm): ArcGeometry | null {
  const d = 2 * (a.x * (m.y - b.y) + m.x * (b.y - a.y) + b.x * (a.y - m.y));
  if (Math.abs(d) < 1e-9) return null;
  const sa = a.x * a.x + a.y * a.y;
  const sm = m.x * m.x + m.y * m.y;
  const sb = b.x * b.x + b.y * b.y;
  const cx = (sa * (m.y - b.y) + sm * (b.y - a.y) + sb * (a.y - m.y)) / d;
  const cy = (sa * (b.x - m.x) + sm * (a.x - b.x) + sb * (m.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  const ang = (p: PtMm) => Math.atan2(p.y - cy, p.x - cx);
  const turn = (v: number) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const start = ang(a);
  const toMid = turn(ang(m) - start);
  const toEnd = turn(ang(b) - start);
  return { cx, cy, r, start, sweep: toMid <= toEnd ? toEnd : toEnd - 2 * Math.PI };
}

function arcPoints(a: PtMm, m: PtMm, b: PtMm): PtMm[] {
  const g = arcThrough(a, m, b);
  if (!g) return [a, b];
  const step = 2 * Math.acos(Math.max(0, 1 - CHORD_ERROR_MM / Math.max(g.r, CHORD_ERROR_MM * 2)));
  const n = Math.min(360, Math.max(4, Math.ceil(Math.abs(g.sweep) / step)));
  return Array.from({ length: n + 1 }, (_, i) => {
    if (i === 0) return a;
    if (i === n) return b;
    const t = g.start + (g.sweep * i) / n;
    return { x: r4(g.cx + g.r * Math.cos(t)), y: r4(g.cy + g.r * Math.sin(t)) };
  });
}

export function circlePoints(cx: number, cy: number, r: number): PtMm[] {
  const step = 2 * Math.acos(Math.max(0, 1 - CHORD_ERROR_MM / Math.max(r, CHORD_ERROR_MM * 2)));
  // A multiple of four puts vertices on the extremes, so the size comes out exact
  const n = 4 * Math.min(90, Math.max(4, Math.ceil(Math.PI / 2 / step)));
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: r4(cx + r * Math.cos((2 * Math.PI * (i % n)) / n)),
    y: r4(cy + r * Math.sin((2 * Math.PI * (i % n)) / n)),
  }));
}

function bezierPoints(p: PtMm[]): PtMm[] {
  const n = 40;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    const mix = (a: number, b: number, c: number, d: number) =>
      r4(u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d);
    return { x: mix(p[0].x, p[1].x, p[2].x, p[3].x), y: mix(p[0].y, p[1].y, p[2].y, p[3].y) };
  });
}

const rotateAbout = (p: PtMm, cx: number, cy: number, deg: number): PtMm => {
  if (!deg) return p;
  const a = (deg * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
};

const LINE_PITCH = 1.6;

/** Lines of text centred on (cx, cy); back-side layers come out mirrored */
function textBlock(
  lines: string[],
  cx: number,
  cy: number,
  h: number,
  widthMm: number,
  mirrored: boolean,
  rotation = 0,
  align: 'center' | 'left' = 'center',
  boxW = 0
): GraphicStroke[] {
  const pitch = h * LINE_PITCH;
  return lines.flatMap((line, i) => {
    const y = cy + (i - (lines.length - 1) / 2) * pitch;
    const shift = align === 'left' ? (mirrored ? 1 : -1) * (boxW / 2 - textWidthMm(line, h) / 2) : 0;
    return textStrokes(line, cx + shift, y, h, mirrored).map((s) => ({
      points: s.points.map((p) => rotateAbout(p, cx, cy, rotation)),
      widthMm,
    }));
  });
}

/** Break text into lines that fit a box; words longer than the box stay whole */
export function wrapText(text: string, heightMm: number, maxWidthMm: number): string[] {
  return text.split('\n').flatMap((para) => {
    const out: string[] = [];
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidthMm(next, heightMm) > maxWidthMm) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
    return out;
  });
}

export interface DimensionGeometry {
  /** Ends of the dimension line */
  a: PtMm;
  b: PtMm;
  valueMm: number;
  label: string;
  textAt: PtMm;
  angleDeg: number;
}

export function dimensionGeometry(g: PcbGraphicItem): DimensionGeometry {
  const p1 = { x: g.x1Mm, y: g.y1Mm };
  const p2 = { x: g.x2Mm ?? g.x1Mm, y: g.y2Mm ?? g.y1Mm };
  const off = g.offsetMm ?? 3;
  let a: PtMm;
  let b: PtMm;
  if (g.dimAxis === 'horizontal') {
    a = { x: p1.x, y: p1.y + off };
    b = { x: p2.x, y: p1.y + off };
  } else if (g.dimAxis === 'vertical') {
    a = { x: p1.x + off, y: p1.y };
    b = { x: p1.x + off, y: p2.y };
  } else {
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const nx = -(p2.y - p1.y) / len;
    const ny = (p2.x - p1.x) / len;
    a = { x: p1.x + nx * off, y: p1.y + ny * off };
    b = { x: p2.x + nx * off, y: p2.y + ny * off };
  }
  const valueMm = Math.hypot(b.x - a.x, b.y - a.y);
  const unit = g.dimUnit ?? 'mm';
  const label =
    unit === 'mil'
      ? `${(valueMm / 0.0254).toFixed(1)} mil`
      : unit === 'in'
        ? `${(valueMm / 25.4).toFixed(4)} in`
        : `${valueMm.toFixed(2)} mm`;
  let angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (angleDeg > 90 || angleDeg <= -90) angleDeg += 180;
  const h = g.textHeightMm ?? 1;
  const rad = (angleDeg * Math.PI) / 180;
  return {
    a,
    b,
    valueMm,
    label,
    // Text sits above the line in reading direction
    textAt: { x: (a.x + b.x) / 2 + Math.sin(rad) * h, y: (a.y + b.y) / 2 - Math.cos(rad) * h },
    angleDeg,
  };
}

export function tableLayout(g: PcbGraphicItem): { cols: number[]; rowH: number; w: number; h: number } {
  const th = g.textHeightMm ?? 1;
  const rows = g.rows ?? [];
  const n = Math.max(1, ...rows.map((r) => r.length));
  const cols = Array.from({ length: n }, (_, c) =>
    Math.max(th * 2, ...rows.map((r) => textWidthMm(r[c] ?? '', th))) + th * 1.2
  );
  const rowH = th * 2;
  return { cols, rowH, w: cols.reduce((a, b) => a + b, 0), h: rowH * rows.length };
}

/** Everything the item draws, in board millimetres */
export function graphicStrokes(g: PcbGraphicItem): GraphicStroke[] {
  const widthMm = g.widthMm ?? DEFAULT_LINE_MM;
  const p1 = { x: g.x1Mm, y: g.y1Mm };
  const p2 = { x: g.x2Mm ?? g.x1Mm, y: g.y2Mm ?? g.y1Mm };
  const pts = (g.points ?? []).map(pt);
  const h = g.textHeightMm ?? 1;
  const mirrored = isBackLayer(g.layer);
  const ring = (points: PtMm[]): GraphicStroke[] => [{ points, widthMm, filled: g.filled }];
  const box = (a: PtMm, b: PtMm) => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
  switch (g.kind) {
    case 'line':
      return [{ points: [p1, p2], widthMm }];
    case 'arc':
      return pts.length === 3 ? [{ points: arcPoints(pts[0], pts[1], pts[2]), widthMm }] : [];
    case 'bezier':
      return pts.length === 4 ? [{ points: bezierPoints(pts), widthMm }] : [];
    case 'rect':
      return ring(box(p1, p2));
    case 'circle':
      return g.radiusMm ? ring(circlePoints(p1.x, p1.y, g.radiusMm)) : [];
    case 'polygon':
      return pts.length >= 3 ? ring([...pts, pts[0]]) : [];
    case 'text':
      return textBlock((g.text ?? '').split('\n'), p1.x, p1.y, h, widthMm, mirrored, g.rotation ?? 0);
    case 'textbox': {
      const w = Math.abs(p2.x - p1.x);
      const pad = h * 0.6;
      const lines = wrapText(g.text ?? '', h, w - pad * 2);
      return [
        { points: box(p1, p2), widthMm },
        ...textBlock(lines, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, h, widthMm, mirrored, 0, 'left', w - pad * 2),
      ];
    }
    case 'table': {
      const { cols, rowH, w, h: th } = tableLayout(g);
      const rows = g.rows ?? [];
      const out: GraphicStroke[] = [];
      for (let r = 0; r <= rows.length; r++) {
        out.push({ points: [{ x: p1.x, y: p1.y + r * rowH }, { x: p1.x + w, y: p1.y + r * rowH }], widthMm });
      }
      let x = p1.x;
      for (let c = 0; c <= cols.length; c++) {
        out.push({ points: [{ x, y: p1.y }, { x, y: p1.y + th }], widthMm });
        if (c < cols.length) {
          rows.forEach((row, r) => {
            const cell = row[mirrored ? cols.length - 1 - c : c];
            if (cell) out.push(...textBlock([cell], x + cols[c] / 2, p1.y + (r + 0.5) * rowH, h, widthMm, mirrored));
          });
          x += cols[c];
        }
      }
      return out;
    }
    case 'dimension': {
      const d = dimensionGeometry(g);
      const out: GraphicStroke[] = [
        { points: [p1, d.a], widthMm },
        { points: [p2, d.b], widthMm },
        { points: [d.a, d.b], widthMm },
        ...textBlock([d.label], d.textAt.x, d.textAt.y, h, widthMm, mirrored, d.angleDeg),
      ];
      const dir = Math.atan2(d.b.y - d.a.y, d.b.x - d.a.x);
      const head = Math.min(1.2, d.valueMm / 3);
      if (head > 0.05) {
        for (const [tip, a] of [[d.a, dir], [d.b, dir + Math.PI]] as const) {
          for (const s of [0.45, -0.45]) {
            out.push({
              points: [tip, { x: tip.x + head * Math.cos(a + s), y: tip.y + head * Math.sin(a + s) }],
              widthMm,
            });
          }
        }
      }
      return out;
    }
  }
}

/** Physical area covered by the item */
export function graphicPolys(g: PcbGraphicItem): PolyMm[] {
  return graphicStrokes(g).flatMap((s) => [
    ...polylinePolys(s.points, s.widthMm),
    ...(s.filled && s.points.length > 3 ? [s.points.slice(0, -1)] : []),
  ]);
}

export function graphicBox(g: PcbGraphicItem): BoxMm {
  const b: BoxMm = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of graphicStrokes(g)) {
    const h = s.widthMm / 2;
    for (const p of s.points) {
      b.minX = Math.min(b.minX, p.x - h);
      b.minY = Math.min(b.minY, p.y - h);
      b.maxX = Math.max(b.maxX, p.x + h);
      b.maxY = Math.max(b.maxY, p.y + h);
    }
  }
  return Number.isFinite(b.minX) ? b : { minX: g.x1Mm, minY: g.y1Mm, maxX: g.x1Mm, maxY: g.y1Mm };
}

/** Distance from a point to the drawn item; 0 on the ink or inside a filled area */
export function graphicDistance(g: PcbGraphicItem, x: number, y: number): number {
  if (g.kind === 'text' || g.kind === 'textbox' || g.kind === 'table') {
    const b = graphicBox(g);
    return Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minY - y, 0, y - b.maxY));
  }
  let best = Infinity;
  for (const s of graphicStrokes(g)) {
    if (s.filled && pointInPoly(x, y, s.points)) return 0;
    for (let i = 1; i < s.points.length; i++) {
      const n = pointSegNearest(x, y, s.points[i - 1].x, s.points[i - 1].y, s.points[i].x, s.points[i].y);
      best = Math.min(best, Math.max(0, n.dist - s.widthMm / 2));
    }
  }
  return best;
}

export function translateGraphic(g: PcbGraphicItem, dx: number, dy: number): PcbGraphicItem {
  return {
    ...g,
    x1Mm: r4(g.x1Mm + dx),
    y1Mm: r4(g.y1Mm + dy),
    ...(g.x2Mm !== undefined ? { x2Mm: r4(g.x2Mm + dx) } : {}),
    ...(g.y2Mm !== undefined ? { y2Mm: r4(g.y2Mm + dy) } : {}),
    ...(g.points ? { points: g.points.map((p) => ({ xMm: r4(p.xMm + dx), yMm: r4(p.yMm + dy) })) } : {}),
  };
}

/** Quarter turn (clockwise on screen) about a point */
export function rotateGraphic90(g: PcbGraphicItem, cx: number, cy: number): PcbGraphicItem {
  const turn = (x: number, y: number) => ({ x: r4(cx - (y - cy)), y: r4(cy + (x - cx)) });
  const a = turn(g.x1Mm, g.y1Mm);
  const b = g.x2Mm !== undefined && g.y2Mm !== undefined ? turn(g.x2Mm, g.y2Mm) : null;
  const next: PcbGraphicItem = {
    ...g,
    x1Mm: a.x,
    y1Mm: a.y,
    ...(b ? { x2Mm: b.x, y2Mm: b.y } : {}),
    ...(g.points
      ? {
          points: g.points.map((p) => {
            const q = turn(p.xMm, p.yMm);
            return { xMm: q.x, yMm: q.y };
          }),
        }
      : {}),
  };
  if (g.kind === 'text') next.rotation = ((g.rotation ?? 0) + 90) % 360;
  if (g.kind === 'dimension' && g.dimAxis === 'horizontal') {
    next.dimAxis = 'vertical';
    next.offsetMm = -(g.offsetMm ?? 3);
  } else if (g.kind === 'dimension' && g.dimAxis === 'vertical') next.dimAxis = 'horizontal';
  return next;
}

/** Points the user can drag to reshape the item */
export function graphicHandles(g: PcbGraphicItem): PtMm[] {
  const p1 = { x: g.x1Mm, y: g.y1Mm };
  const p2 = { x: g.x2Mm ?? g.x1Mm, y: g.y2Mm ?? g.y1Mm };
  switch (g.kind) {
    case 'line':
      return [p1, p2];
    case 'rect':
    case 'textbox':
      return [p1, { x: p2.x, y: p1.y }, p2, { x: p1.x, y: p2.y }];
    case 'circle':
      return [p1, { x: p1.x + (g.radiusMm ?? 0), y: p1.y }];
    case 'arc':
    case 'bezier':
    case 'polygon':
      return (g.points ?? []).map(pt);
    case 'dimension': {
      const d = dimensionGeometry(g);
      return [p1, p2, { x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2 }];
    }
    default:
      return [p1];
  }
}

export function moveGraphicHandle(g: PcbGraphicItem, index: number, to: PtMm): PcbGraphicItem {
  const x = r4(to.x);
  const y = r4(to.y);
  switch (g.kind) {
    case 'line':
      return index === 0 ? { ...g, x1Mm: x, y1Mm: y } : { ...g, x2Mm: x, y2Mm: y };
    case 'rect':
    case 'textbox':
      return {
        ...g,
        ...(index === 0 || index === 3 ? { x1Mm: x } : { x2Mm: x }),
        ...(index === 0 || index === 1 ? { y1Mm: y } : { y2Mm: y }),
      };
    case 'circle':
      return index === 0 ? { ...g, x1Mm: x, y1Mm: y } : { ...g, radiusMm: r4(Math.hypot(x - g.x1Mm, y - g.y1Mm)) };
    case 'arc':
    case 'bezier':
    case 'polygon': {
      const points = (g.points ?? []).map((p, i) => (i === index ? { xMm: x, yMm: y } : p));
      return { ...g, points, x1Mm: points[0].xMm, y1Mm: points[0].yMm };
    }
    case 'dimension': {
      if (index === 0) return { ...g, x1Mm: x, y1Mm: y };
      if (index === 1) return { ...g, x2Mm: x, y2Mm: y };
      return { ...g, offsetMm: dimensionOffsetAt(g, to) };
    }
    default:
      return { ...g, x1Mm: x, y1Mm: y };
  }
}

export function dimensionOffsetAt(g: PcbGraphicItem, to: PtMm): number {
  if (g.dimAxis === 'horizontal') return r4(to.y - g.y1Mm);
  if (g.dimAxis === 'vertical') return r4(to.x - g.x1Mm);
  const dx = (g.x2Mm ?? g.x1Mm) - g.x1Mm;
  const dy = (g.y2Mm ?? g.y1Mm) - g.y1Mm;
  const len = Math.hypot(dx, dy) || 1;
  return r4(((to.x - g.x1Mm) * -dy + (to.y - g.y1Mm) * dx) / len);
}

/** Outline of a rule area, whether it was drawn as a rectangle or freely */
export function keepoutPoly(kz: PcbKeepoutZone): PolyMm {
  if (kz.polygonMm && kz.polygonMm.length >= 3) return kz.polygonMm.map(pt);
  return [
    { x: kz.xMm, y: kz.yMm },
    { x: kz.xMm + kz.wMm, y: kz.yMm },
    { x: kz.xMm + kz.wMm, y: kz.yMm + kz.hMm },
    { x: kz.xMm, y: kz.yMm + kz.hMm },
  ];
}
