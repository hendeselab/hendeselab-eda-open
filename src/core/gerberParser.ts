/**
 * Reads RS-274X / Excellon text back into geometry. It deliberately shares no
 * state with the writers: CAM verification must see only what the fab will see.
 * Coordinates are fabrication space (millimetres, Y up).
 */
import {
  type PolyIsland,
  type PolyMm,
  type PtMm,
  circlePoly,
  mergeRegions,
  polylinePolys,
  shapePoly,
  subtractPolys,
  toIslands,
  unionPolys,
} from './geometry';

export interface ParsedGerber {
  fileFunction: string;
  /** Final image after applying dark and clear polarity in file order */
  region: PolyMm[];
  islands: PolyIsland[];
  /** Centre lines of drawn strokes with their pen width (legend / profile) */
  strokes: Array<{ points: PtMm[]; widthMm: number }>;
  flashes: Array<{ x: number; y: number }>;
  warnings: string[];
}

interface Aperture {
  shape: 'C' | 'R' | 'O';
  w: number;
  h: number;
}

export function parseGerber(text: string): ParsedGerber {
  const warnings: string[] = [];
  const apertures = new Map<number, Aperture>();
  const strokes: ParsedGerber['strokes'] = [];
  const flashes: ParsedGerber['flashes'] = [];
  let fileFunction = '';
  let unit = 1;
  let decimals = 6;
  let image: PolyMm[] = [];
  let batch: PolyMm[] = [];
  let dark = true;
  let cur: Aperture | null = null;
  let mode: 'G01' | 'G02' | 'G03' = 'G01';
  let inRegion = false;
  let contour: PtMm[] = [];
  let stroke: PtMm[] = [];
  let x = 0;
  let y = 0;
  let ended = false;

  const flushBatch = () => {
    if (batch.length === 0) return;
    const merged = unionPolys(batch);
    image = dark ? (image.length ? mergeRegions(image, merged) : merged) : subtractPolys(image, merged);
    batch = [];
  };
  const flushStroke = () => {
    if (stroke.length > 1 && cur) {
      strokes.push({ points: stroke, widthMm: cur.w });
      batch.push(...polylinePolys(stroke, cur.w));
    }
    stroke = [];
  };
  const flushContour = () => {
    if (contour.length >= 3) batch.push(contour);
    contour = [];
  };
  const arc = (ex: number, ey: number, i: number, j: number): PtMm[] => {
    const cx = x + i;
    const cy = y + j;
    const r = Math.hypot(i, j);
    const a0 = Math.atan2(y - cy, x - cx);
    let a1 = Math.atan2(ey - cy, ex - cx);
    if (mode === 'G03' && a1 <= a0 + 1e-9) a1 += 2 * Math.PI;
    if (mode === 'G02' && a1 >= a0 - 1e-9) a1 -= 2 * Math.PI;
    const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) / 0.12));
    return Array.from({ length: n }, (_, k) => {
      const a = a0 + ((a1 - a0) * (k + 1)) / n;
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  };

  const blocks = text.match(/%[^%]*%|[^%*]+\*/g) ?? [];
  for (const raw of blocks) {
    const block = raw.replace(/[\r\n]/g, '').trim();
    if (block.startsWith('%')) {
      for (const cmd of block.slice(1, -1).split('*').filter(Boolean)) {
        if (cmd.startsWith('FS')) decimals = Number(/X\d(\d)/.exec(cmd)?.[1] ?? 6);
        else if (cmd.startsWith('MO')) unit = cmd === 'MOIN' ? 25.4 : 1;
        else if (cmd.startsWith('TF.FileFunction,')) fileFunction = cmd.slice(16);
        else if (cmd.startsWith('LP')) {
          flushStroke();
          flushBatch();
          dark = cmd[2] === 'D';
        } else if (cmd.startsWith('ADD')) {
          const m = /^ADD(\d+)([CRO]),([\d.]+)(?:X([\d.]+))?/.exec(cmd);
          if (!m) warnings.push(`Unsupported aperture: ${cmd}`);
          else {
            const w = Number(m[3]) * unit;
            apertures.set(Number(m[1]), {
              shape: m[2] as Aperture['shape'],
              w,
              h: m[2] === 'C' ? w : Number(m[4]) * unit,
            });
          }
        } else if (/^(AM|SR|AB|LM|LR|LS)/.test(cmd)) warnings.push(`Unsupported command: ${cmd}`);
      }
      continue;
    }
    let cmd = block.slice(0, -1);
    if (cmd.startsWith('G04')) continue;
    if (cmd === 'M02') {
      ended = true;
      break;
    }
    const gm = /^G(\d+)/.exec(cmd);
    if (gm) {
      const code = Number(gm[1]);
      if (code >= 1 && code <= 3) mode = `G0${code}` as typeof mode;
      if (code === 36) {
        flushStroke();
        inRegion = true;
      }
      if (code === 37) {
        flushContour();
        inRegion = false;
      }
      cmd = cmd.slice(gm[0].length);
      if (!cmd) continue;
    }
    const dOnly = /^D(\d+)$/.exec(cmd);
    if (dOnly && Number(dOnly[1]) >= 10) {
      flushStroke();
      cur = apertures.get(Number(dOnly[1])) ?? null;
      if (!cur) warnings.push(`Undefined aperture D${dOnly[1]}`);
      continue;
    }
    const m = /^(?:X(-?\d+))?(?:Y(-?\d+))?(?:I(-?\d+))?(?:J(-?\d+))?D0?([123])$/.exec(cmd);
    if (!m) {
      warnings.push(`Unreadable block: ${cmd}`);
      continue;
    }
    const k = unit / 10 ** decimals;
    const nx = m[1] !== undefined ? Number(m[1]) * k : x;
    const ny = m[2] !== undefined ? Number(m[2]) * k : y;
    const op = m[5];
    if (op === '1') {
      const pts = mode === 'G01' ? [{ x: nx, y: ny }] : arc(nx, ny, Number(m[3] ?? 0) * k, Number(m[4] ?? 0) * k);
      if (inRegion) {
        if (contour.length === 0) contour.push({ x, y });
        contour.push(...pts);
      } else {
        if (stroke.length === 0) stroke.push({ x, y });
        stroke.push(...pts);
      }
    } else if (op === '2') {
      if (inRegion) flushContour();
      else flushStroke();
    } else {
      flushStroke();
      if (cur) {
        flashes.push({ x: nx, y: ny });
        batch.push(shapePoly(cur.shape === 'C' ? 'round' : cur.shape === 'O' ? 'oval' : 'rect', nx, ny, cur.w, cur.h));
      }
    }
    x = nx;
    y = ny;
  }
  flushStroke();
  flushBatch();
  if (!ended) warnings.push('Missing end-of-file (M02)');
  return { fileFunction, region: image, islands: toIslands(image), strokes, flashes, warnings };
}

export interface ParsedHole {
  x: number;
  y: number;
  diaMm: number;
  x2?: number;
  y2?: number;
  poly: PolyMm;
}

export function parseExcellon(text: string): { holes: ParsedHole[]; warnings: string[] } {
  const holes: ParsedHole[] = [];
  const warnings: string[] = [];
  const tools = new Map<number, number>();
  let unit = 1;
  let dia = 0;
  let ended = false;
  for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
    if (!line || line.startsWith(';')) continue;
    if (line.startsWith('INCH')) unit = 25.4;
    else if (line === 'M30') ended = true;
    else {
      const def = /^T(\d+)C([\d.]+)$/.exec(line);
      if (def) {
        tools.set(Number(def[1]), Number(def[2]) * unit);
        continue;
      }
      const sel = /^T(\d+)$/.exec(line);
      if (sel) {
        dia = tools.get(Number(sel[1])) ?? 0;
        if (!dia) warnings.push(`Undefined tool ${line}`);
        continue;
      }
      const hit = /^X(-?[\d.]+)Y(-?[\d.]+)(?:G85X(-?[\d.]+)Y(-?[\d.]+))?$/.exec(line);
      if (hit) {
        const [x, y] = [Number(hit[1]) * unit, Number(hit[2]) * unit];
        if (hit[3] !== undefined) {
          const [x2, y2] = [Number(hit[3]) * unit, Number(hit[4]) * unit];
          holes.push({ x, y, x2, y2, diaMm: dia, poly: polylinePolys([{ x, y }, { x: x2, y: y2 }], dia)[0] });
        } else holes.push({ x, y, diaMm: dia, poly: circlePoly(x, y, dia / 2) });
      } else if (!/^(M48|%|G90|G05|FMAT|METRIC)/.test(line)) warnings.push(`Unreadable line: ${line}`);
    }
  }
  if (!ended) warnings.push('Missing end-of-file (M30)');
  return { holes, warnings };
}
