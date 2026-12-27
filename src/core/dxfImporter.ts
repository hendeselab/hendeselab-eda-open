import { replaceBoardOutline } from './boardOutline';
import { mmToNm, nmToMm } from './library';
import type { PcbBoard, PcbCutout, PcbOutlinePoint } from './types';

const MAX_DXF_BYTES = 5 * 1024 * 1024;
const MAX_DXF_ENTITIES = 25_000;

export type DxfUnitMode = 'auto' | 'mm' | 'in' | 'mil';

export interface DxfImportResult {
  ok: boolean;
  format: 'dxf-ascii' | 'dwg-binary' | 'invalid';
  dwgVersion?: string;
  detectedUnit: 'mm' | 'in' | 'mil';
  scaleToMm: number;
  entityCount: number;
  widthMm: number;
  heightMm: number;
  outlinePolygonMm: PcbOutlinePoint[];
  cutouts: PcbCutout[];
  warnings: string[];
  error?: string;
}

const DWG_VERSION_NAMES: Record<string, string> = {
  AC1012: 'AutoCAD R13 DWG',
  AC1014: 'AutoCAD R14 DWG',
  AC1015: 'AutoCAD 2000–2002 DWG',
  AC1018: 'AutoCAD 2004–2006 DWG',
  AC1021: 'AutoCAD 2007–2009 DWG',
  AC1024: 'AutoCAD 2010–2012 DWG',
  AC1027: 'AutoCAD 2013–2017 DWG',
  AC1032: 'AutoCAD 2018–2026 DWG',
};

interface Segment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Circle2D {
  cx: number;
  cy: number;
  r: number;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function polygonAreaSigned(pts: PcbOutlinePoint[]): number {
  if (pts.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  return area / 2;
}

function boundingBox(pts: PcbOutlinePoint[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.xMm < minX) minX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm > maxY) maxY = p.yMm;
  }
  return { minX, minY, maxX, maxY };
}

function discretizeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  steps = 16
): PcbOutlinePoint[] {
  let sweep = endDeg - startDeg;
  if (sweep <= 0) sweep += 360;
  const count = Math.max(4, Math.min(48, Math.round((sweep / 360) * steps * 2)));
  const pts: PcbOutlinePoint[] = [];
  for (let i = 0; i <= count; i++) {
    const rad = ((startDeg + (sweep * i) / count) * Math.PI) / 180;
    pts.push({
      xMm: cx + r * Math.cos(rad),
      yMm: cy + r * Math.sin(rad),
    });
  }
  return pts;
}

function discretizeCircle(cx: number, cy: number, r: number, segments = 48): PcbOutlinePoint[] {
  const pts: PcbOutlinePoint[] = [];
  for (let i = 0; i < segments; i++) {
    const rad = (2 * Math.PI * i) / segments;
    pts.push({
      xMm: cx + r * Math.cos(rad),
      yMm: cy + r * Math.sin(rad),
    });
  }
  return pts;
}

function dedupePolygon(pts: PcbOutlinePoint[], tol = 1e-3): PcbOutlinePoint[] {
  const out: PcbOutlinePoint[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.xMm - prev.xMm, p.yMm - prev.yMm) > tol) {
      out.push(p);
    }
  }
  if (
    out.length > 2 &&
    Math.hypot(out[0].xMm - out[out.length - 1].xMm, out[0].yMm - out[out.length - 1].yMm) <= tol
  ) {
    out.pop();
  }
  return out;
}

/**
 * Stitches unordered LINE / ARC segments into closed polygon chains.
 */
function stitchSegmentsIntoLoops(segments: Segment2D[], tol = 0.05): PcbOutlinePoint[][] {
  const used = new Array<boolean>(segments.length).fill(false);
  const loops: PcbOutlinePoint[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const chain: PcbOutlinePoint[] = [
      { xMm: segments[i].x1, yMm: segments[i].y1 },
      { xMm: segments[i].x2, yMm: segments[i].y2 },
    ];

    let extended = true;
    while (extended) {
      extended = false;
      const tail = chain[chain.length - 1];
      const head = chain[0];
      if (chain.length >= 3 && Math.hypot(tail.xMm - head.xMm, tail.yMm - head.yMm) <= tol) {
        break;
      }

      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const s = segments[j];
        if (Math.hypot(s.x1 - tail.xMm, s.y1 - tail.yMm) <= tol) {
          used[j] = true;
          chain.push({ xMm: s.x2, yMm: s.y2 });
          extended = true;
          break;
        }
        if (Math.hypot(s.x2 - tail.xMm, s.y2 - tail.yMm) <= tol) {
          used[j] = true;
          chain.push({ xMm: s.x1, yMm: s.y1 });
          extended = true;
          break;
        }
      }
    }

    const cleaned = dedupePolygon(chain);
    if (cleaned.length >= 3) {
      loops.push(cleaned);
    }
  }

  return loops;
}

/**
 * Parses an ASCII DXF string (or detects a binary DWG header) into a normalized
 * PCB board outline polygon (Edge.Cuts) + internal cutouts/mounting holes.
 * Pure deterministic TypeScript — zero DOM/Node dependencies.
 */
export function parseDxfToBoardOutline(
  rawContent: string,
  options?: {
    unitOverride?: DxfUnitMode;
    flipY?: boolean;
  }
): DxfImportResult {
  const warnings: string[] = [];
  if (!rawContent || rawContent.trim().length === 0) {
    return {
      ok: false,
      format: 'invalid',
      detectedUnit: 'mm',
      scaleToMm: 1,
      entityCount: 0,
      widthMm: 0,
      heightMm: 0,
      outlinePolygonMm: [],
      cutouts: [],
      warnings,
      error: 'Dosya içeriği boş.',
    };
  }

  if (rawContent.length > MAX_DXF_BYTES) {
    return {
      ok: false,
      format: 'invalid',
      detectedUnit: 'mm',
      scaleToMm: 1,
      entityCount: 0,
      widthMm: 0,
      heightMm: 0,
      outlinePolygonMm: [],
      cutouts: [],
      warnings,
      error: 'DXF/DWG dosya boyutu 5 MB güvenlik sınırını aşıyor.',
    };
  }

  // Detect native binary AutoCAD DWG signature (AC10xx)
  const headerSig = rawContent.slice(0, 6);
  if (/^AC10\d\d$/.test(headerSig)) {
    const verLabel = DWG_VERSION_NAMES[headerSig] ?? `AutoCAD Binary DWG (${headerSig})`;
    return {
      ok: false,
      format: 'dwg-binary',
      dwgVersion: verLabel,
      detectedUnit: 'mm',
      scaleToMm: 1,
      entityCount: 0,
      widthMm: 0,
      heightMm: 0,
      outlinePolygonMm: [],
      cutouts: [],
      warnings: [
        `${verLabel} ikili (binary) formatı algılandı. Tarayıcı/yerel çekirdekte doğrudan geometri aktarımı için CAD aracınızdan (AutoCAD, SolidWorks, FreeCAD veya LibreCAD) "ASCII DXF (R2000/R2018)" olarak dışa aktarın.`,
      ],
      error: `${verLabel} binary formatı algılandı — lütfen CAD programından ASCII .DXF olarak kaydedip yükleyin.`,
    };
  }

  // Tokenize DXF group-code / value pairs
  const rawLines = rawContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number.parseInt(rawLines[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, value: rawLines[i + 1].trim() });
  }

  if (pairs.length < 4) {
    return {
      ok: false,
      format: 'invalid',
      detectedUnit: 'mm',
      scaleToMm: 1,
      entityCount: 0,
      widthMm: 0,
      heightMm: 0,
      outlinePolygonMm: [],
      cutouts: [],
      warnings,
      error: 'Geçerli ASCII DXF grup kodu çiftleri bulunamadı.',
    };
  }

  // Parse HEADER ($INSUNITS) and ENTITIES
  let detectedUnit: 'mm' | 'in' | 'mil' = 'mm';
  let currentSection = '';
  let inHeaderInsunits = false;
  let entityCount = 0;

  const polygons: PcbOutlinePoint[][] = [];
  const looseSegments: Segment2D[] = [];
  const circles: Circle2D[] = [];

  let i = 0;
  while (i < pairs.length) {
    const { code, value } = pairs[i];

    if (code === 0 && value === 'SECTION') {
      if (i + 1 < pairs.length && pairs[i + 1].code === 2) {
        currentSection = pairs[i + 1].value.toUpperCase();
        i += 2;
        continue;
      }
    }
    if (code === 0 && value === 'ENDSEC') {
      currentSection = '';
      inHeaderInsunits = false;
      i++;
      continue;
    }

    if (currentSection === 'HEADER') {
      if (code === 9 && value === '$INSUNITS') {
        inHeaderInsunits = true;
      } else if (inHeaderInsunits && code === 70) {
        const u = Number.parseInt(value, 10);
        if (u === 1) detectedUnit = 'in';
        else if (u === 4) detectedUnit = 'mm';
        else if (u === 8) detectedUnit = 'mil';
        inHeaderInsunits = false;
      }
      i++;
      continue;
    }

    if (currentSection === 'ENTITIES' && code === 0) {
      const entityType = value.toUpperCase();
      entityCount++;
      if (entityCount > MAX_DXF_ENTITIES) {
        warnings.push(`Varlık sınırı (${MAX_DXF_ENTITIES}) aşıldı; kalan varlıklar atlandı.`);
        break;
      }

      if (entityType === 'LINE') {
        let x1 = 0;
        let y1 = 0;
        let x2 = 0;
        let y2 = 0;
        i++;
        while (i < pairs.length && pairs[i].code !== 0) {
          const c = pairs[i].code;
          const v = Number.parseFloat(pairs[i].value);
          if (c === 10 && Number.isFinite(v)) x1 = v;
          else if (c === 20 && Number.isFinite(v)) y1 = v;
          else if (c === 11 && Number.isFinite(v)) x2 = v;
          else if (c === 21 && Number.isFinite(v)) y2 = v;
          i++;
        }
        looseSegments.push({ x1, y1, x2, y2 });
        continue;
      }

      if (entityType === 'LWPOLYLINE') {
        const pts: PcbOutlinePoint[] = [];
        let pendingX: number | null = null;
        i++;
        while (i < pairs.length && pairs[i].code !== 0) {
          const c = pairs[i].code;
          const v = Number.parseFloat(pairs[i].value);
          if (c === 10 && Number.isFinite(v)) {
            pendingX = v;
          } else if (c === 20 && Number.isFinite(v) && pendingX !== null) {
            pts.push({ xMm: pendingX, yMm: v });
            pendingX = null;
          }
          i++;
        }
        const cleaned = dedupePolygon(pts);
        if (cleaned.length >= 3) {
          polygons.push(cleaned);
        } else if (cleaned.length === 2) {
          looseSegments.push({
            x1: cleaned[0].xMm,
            y1: cleaned[0].yMm,
            x2: cleaned[1].xMm,
            y2: cleaned[1].yMm,
          });
        }
        continue;
      }

      if (entityType === 'POLYLINE') {
        const pts: PcbOutlinePoint[] = [];
        i++;
        while (i < pairs.length) {
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'SEQEND') {
            i++;
            break;
          }
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'VERTEX') {
            let vx = 0;
            let vy = 0;
            let hasX = false;
            let hasY = false;
            i++;
            while (i < pairs.length && pairs[i].code !== 0) {
              const c = pairs[i].code;
              const v = Number.parseFloat(pairs[i].value);
              if (c === 10 && Number.isFinite(v)) {
                vx = v;
                hasX = true;
              } else if (c === 20 && Number.isFinite(v)) {
                vy = v;
                hasY = true;
              }
              i++;
            }
            if (hasX && hasY) pts.push({ xMm: vx, yMm: vy });
            continue;
          }
          i++;
        }
        const cleaned = dedupePolygon(pts);
        if (cleaned.length >= 3) polygons.push(cleaned);
        continue;
      }

      if (entityType === 'CIRCLE') {
        let cx = 0;
        let cy = 0;
        let r = 0;
        i++;
        while (i < pairs.length && pairs[i].code !== 0) {
          const c = pairs[i].code;
          const v = Number.parseFloat(pairs[i].value);
          if (c === 10 && Number.isFinite(v)) cx = v;
          else if (c === 20 && Number.isFinite(v)) cy = v;
          else if (c === 40 && Number.isFinite(v)) r = v;
          i++;
        }
        if (r > 0) circles.push({ cx, cy, r });
        continue;
      }

      if (entityType === 'ARC') {
        let cx = 0;
        let cy = 0;
        let r = 0;
        let a0 = 0;
        let a1 = 90;
        i++;
        while (i < pairs.length && pairs[i].code !== 0) {
          const c = pairs[i].code;
          const v = Number.parseFloat(pairs[i].value);
          if (c === 10 && Number.isFinite(v)) cx = v;
          else if (c === 20 && Number.isFinite(v)) cy = v;
          else if (c === 40 && Number.isFinite(v)) r = v;
          else if (c === 50 && Number.isFinite(v)) a0 = v;
          else if (c === 51 && Number.isFinite(v)) a1 = v;
          i++;
        }
        if (r > 0) {
          const arcPts = discretizeArc(cx, cy, r, a0, a1);
          for (let k = 1; k < arcPts.length; k++) {
            looseSegments.push({
              x1: arcPts[k - 1].xMm,
              y1: arcPts[k - 1].yMm,
              x2: arcPts[k].xMm,
              y2: arcPts[k].yMm,
            });
          }
        }
        continue;
      }
    }

    i++;
  }

  // Unit conversion to mm
  const effectiveUnit =
    options?.unitOverride && options.unitOverride !== 'auto'
      ? options.unitOverride
      : detectedUnit;
  const scaleToMm =
    effectiveUnit === 'in' ? 25.4 : effectiveUnit === 'mil' ? 0.0254 : 1;

  // Stitch loose segments (LINE + discretized ARC) into loops
  const stitchedLoops = stitchSegmentsIntoLoops(looseSegments);
  const allLoops = [...polygons, ...stitchedLoops].map((poly) =>
    poly.map((p) => ({ xMm: p.xMm * scaleToMm, yMm: p.yMm * scaleToMm }))
  );
  const scaledCircles = circles.map((c) => ({
    cx: c.cx * scaleToMm,
    cy: c.cy * scaleToMm,
    r: c.r * scaleToMm,
  }));

  // Determine primary board outline: largest polygon or largest circle if no polygons
  let outlineRaw: PcbOutlinePoint[] = [];
  const innerPolygons: PcbOutlinePoint[][] = [];
  const cutoutCircles: Circle2D[] = [];

  if (allLoops.length > 0) {
    const ranked = allLoops
      .map((poly) => ({ poly, area: Math.abs(polygonAreaSigned(poly)) }))
      .sort((a, b) => b.area - a.area);
    outlineRaw = ranked[0].poly;
    for (let k = 1; k < ranked.length; k++) {
      if (ranked[k].area > 0.25) innerPolygons.push(ranked[k].poly);
    }
    cutoutCircles.push(...scaledCircles);
  } else if (scaledCircles.length > 0) {
    const ranked = [...scaledCircles].sort((a, b) => b.r - a.r);
    outlineRaw = discretizeCircle(ranked[0].cx, ranked[0].cy, ranked[0].r, 56);
    for (let k = 1; k < ranked.length; k++) {
      cutoutCircles.push(ranked[k]);
    }
  } else {
    return {
      ok: false,
      format: 'dxf-ascii',
      detectedUnit,
      scaleToMm,
      entityCount,
      widthMm: 0,
      heightMm: 0,
      outlinePolygonMm: [],
      cutouts: [],
      warnings,
      error: 'DXF dosyasında kapalı kart sınırı (LINE, LWPOLYLINE, POLYLINE, CIRCLE veya ARC) bulunamadı.',
    };
  }

  // Normalize coordinate system so board bounding box starts cleanly at (0, 0)
  // CAD Y-axis points up while PCB SVG Y-axis points down -> flip Y by default
  const flipY = options?.flipY !== false;
  const bb = boundingBox(outlineRaw);
  const widthMm = round3(Math.max(5, bb.maxX - bb.minX));
  const heightMm = round3(Math.max(5, bb.maxY - bb.minY));

  const normPt = (p: PcbOutlinePoint): PcbOutlinePoint => ({
    xMm: round3(p.xMm - bb.minX),
    yMm: round3(flipY ? bb.maxY - p.yMm : p.yMm - bb.minY),
  });

  const outlinePolygonMm = outlineRaw.map(normPt);
  const cutouts: PcbCutout[] = [];

  innerPolygons.forEach((poly, idx) => {
    cutouts.push({
      uuid: `cut-poly-${idx + 1}`,
      shape: 'polygon',
      label: `Slot ${idx + 1}`,
      points: poly.map(normPt),
    });
  });

  cutoutCircles.forEach((c, idx) => {
    const center = normPt({ xMm: c.cx, yMm: c.cy });
    cutouts.push({
      uuid: `cut-hole-${idx + 1}`,
      shape: 'circle',
      label: `Ø${(c.r * 2).toFixed(1)}mm`,
      cxMm: center.xMm,
      cyMm: center.yMm,
      radiusMm: round3(c.r),
    });
  });

  return {
    ok: true,
    format: 'dxf-ascii',
    detectedUnit,
    scaleToMm,
    entityCount,
    widthMm,
    heightMm,
    outlinePolygonMm,
    cutouts,
    warnings,
  };
}

/**
 * Exports the current PCB board perimeter (polygon or rectangle) + all cutouts
 * to a clean, AutoCAD/KiCad/FreeCAD-compatible ASCII R12 DXF file.
 */
export function exportBoardOutlineToDxf(pcb: PcbBoard): string {
  const w = nmToMm(pcb.widthNm);
  const h = nmToMm(pcb.heightNm);
  const poly: PcbOutlinePoint[] =
    pcb.outlinePolygonMm && pcb.outlinePolygonMm.length >= 3
      ? pcb.outlinePolygonMm
      : [
          { xMm: 0, yMm: 0 },
          { xMm: w, yMm: 0 },
          { xMm: w, yMm: h },
          { xMm: 0, yMm: h },
        ];

  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '4', // 4 = Millimeters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  // Emit board outline as closed LWPOLYLINE (flipping Y back to CAD Y-up)
  lines.push('0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', String(poly.length), '70', '1');
  for (const pt of poly) {
    lines.push('10', round3(pt.xMm).toFixed(3), '20', round3(h - pt.yMm).toFixed(3));
  }

  // Emit internal cutouts & mounting holes
  for (const cut of pcb.cutouts ?? []) {
    if (cut.shape === 'circle' && cut.cxMm !== undefined && cut.cyMm !== undefined && cut.radiusMm) {
      lines.push(
        '0',
        'CIRCLE',
        '8',
        'Edge.Cuts',
        '10',
        round3(cut.cxMm).toFixed(3),
        '20',
        round3(h - cut.cyMm).toFixed(3),
        '40',
        round3(cut.radiusMm).toFixed(3)
      );
    } else if (cut.shape === 'rect' && cut.xMm !== undefined && cut.yMm !== undefined && cut.wMm && cut.hMm) {
      const rPts = [
        { xMm: cut.xMm, yMm: cut.yMm },
        { xMm: cut.xMm + cut.wMm, yMm: cut.yMm },
        { xMm: cut.xMm + cut.wMm, yMm: cut.yMm + cut.hMm },
        { xMm: cut.xMm, yMm: cut.yMm + cut.hMm },
      ];
      lines.push('0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', '4', '70', '1');
      for (const p of rPts) {
        lines.push('10', round3(p.xMm).toFixed(3), '20', round3(h - p.yMm).toFixed(3));
      }
    } else if (cut.shape === 'polygon' && cut.points && cut.points.length >= 3) {
      lines.push('0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', String(cut.points.length), '70', '1');
      for (const p of cut.points) {
        lines.push('10', round3(p.xMm).toFixed(3), '20', round3(h - p.yMm).toFixed(3));
      }
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

/**
 * Helper to apply a parsed DXF result directly onto a PcbBoard object.
 */
export function applyDxfOutlineToBoard(pcb: PcbBoard, parsed: DxfImportResult): PcbBoard {
  if (!parsed.ok || parsed.outlinePolygonMm.length < 3) return pcb;
  return replaceBoardOutline(pcb, {
    widthNm: mmToNm(parsed.widthMm),
    heightNm: mmToNm(parsed.heightMm),
    outlinePolygonMm: parsed.outlinePolygonMm,
    cutouts: parsed.cutouts,
  });
}

// ── Built-in Real ASCII DXF Mechanical Enclosure Profiles ───────────────────

export interface SampleDxfProfile {
  id: string;
  nameTr: string;
  nameEn: string;
  descTr: string;
  descEn: string;
  dxfContent: string;
}

function buildRoundedRectDxf(w: number, h: number, r: number, holes: Array<{ x: number; y: number; r: number }>): string {
  const pts: Array<{ x: number; y: number }> = [];
  const corners = [
    { cx: w - r, cy: h - r, a0: 0, a1: 90 },
    { cx: r, cy: h - r, a0: 90, a1: 180 },
    { cx: r, cy: r, a0: 180, a1: 270 },
    { cx: w - r, cy: r, a0: 270, a1: 360 },
  ];
  for (const c of corners) {
    for (let s = 0; s <= 5; s++) {
      const deg = c.a0 + ((c.a1 - c.a0) * s) / 5;
      const rad = (deg * Math.PI) / 180;
      pts.push({ x: c.cx + r * Math.cos(rad), y: c.cy + r * Math.sin(rad) });
    }
  }
  const lines = [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', String(pts.length), '70', '1',
  ];
  for (const p of pts) {
    lines.push('10', p.x.toFixed(3), '20', p.y.toFixed(3));
  }
  for (const hole of holes) {
    lines.push('0', 'CIRCLE', '8', 'Edge.Cuts', '10', hole.x.toFixed(3), '20', hole.y.toFixed(3), '40', hole.r.toFixed(3));
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

export const SAMPLE_DXF_PROFILES: SampleDxfProfile[] = [
  {
    id: 'iot-rounded-4holes',
    nameTr: 'IoT Muhafaza (70×45 mm · R4 + 4×M3 Montaj)',
    nameEn: 'IoT Enclosure (70×45 mm · R4 + 4×M3 Mount)',
    descTr: 'Yuvarlatılmış köşeli standart mekanik kart ve 4 adet Ø3.2 mm M3 montaj deliği.',
    descEn: 'Rounded-corner mechanical board profile with 4× Ø3.2 mm M3 mounting holes.',
    dxfContent: buildRoundedRectDxf(70, 45, 4, [
      { x: 4.5, y: 4.5, r: 1.6 },
      { x: 65.5, y: 4.5, r: 1.6 },
      { x: 65.5, y: 40.5, r: 1.6 },
      { x: 4.5, y: 40.5, r: 1.6 },
    ]),
  },
  {
    id: 'l-shaped-industrial',
    nameTr: 'L-Tipi Endüstriyel Kart (80×55 mm + İç Slot)',
    nameEn: 'L-Shaped Industrial Board (80×55 mm + Slot)',
    descTr: 'Mekanik kasa oyuntulu L-form kart sınırı, 3 montaj deliği ve izolasyon yarığı.',
    descEn: 'L-shaped contour for enclosure clearance with 3 mounting holes and isolation slot.',
    dxfContent: [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', '6', '70', '1',
      '10', '0', '20', '0',
      '10', '80', '20', '0',
      '10', '80', '20', '30',
      '10', '48', '20', '30',
      '10', '48', '20', '55',
      '10', '0', '20', '55',
      // Internal HV isolation slot cutout
      '0', 'LWPOLYLINE', '8', 'Edge.Cuts', '90', '4', '70', '1',
      '10', '54', '20', '8',
      '10', '66', '20', '8',
      '10', '66', '20', '12',
      '10', '54', '20', '12',
      // Mounting holes
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '5', '20', '5', '40', '1.6',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '75', '20', '5', '40', '1.6',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '5', '20', '50', '40', '1.6',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n'),
  },
  {
    id: 'circular-sensor-54mm',
    nameTr: 'Dairesel Sensör / Anten Kartı (Ø54 mm)',
    nameEn: 'Circular Sensor / Antenna PCB (Ø54 mm)',
    descTr: 'Dairesel Edge.Cuts konturu ve merkez kablo geçiş deliği (Ø6 mm).',
    descEn: 'Circular Edge.Cuts outline with center Ø6 mm cable pass-through hole.',
    dxfContent: [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '27', '20', '27', '40', '27',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '27', '20', '27', '40', '3.0',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '10', '20', '27', '40', '1.5',
      '0', 'CIRCLE', '8', 'Edge.Cuts', '10', '44', '20', '27', '40', '1.5',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n'),
  },
];
