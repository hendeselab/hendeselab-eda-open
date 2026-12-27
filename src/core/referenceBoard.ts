/**
 * Builds a complete project from one part table: every row holds a part, its place on the sheet
 * and on the board, and the net of each pin. Pins that face each other are joined with a wire,
 * the others get a short named stub, a ground symbol or a supply symbol.
 */
import { DEFAULT_SHEET_ID, STACKUP_PRESETS, getComponentDef, mmToNm } from './library';
import { getComponentPinWorldPos } from './math';
import { SHEET_GRID_PX, componentLabelSpots } from './schematicLabels';
import type {
  CopperLayer, NetClass, PcbCopperZone, PcbCutout, PcbKeepoutZone, PcbTrack, PcbVia, ProjectGraph,
  SchematicAnnotation, SchematicComponent, SchematicWire, SheetSize,
} from './types';

export type Rot = 0 | 90 | 180 | 270;

export interface ReferencePart {
  ref: string;
  def: string;
  value: string;
  /** Order code when it differs from the library part, or cannot be derived from the value */
  mpn?: string;
  /** Schematic grid position and rotation */
  sch: [number, number, Rot?];
  /** Board position (mm) and rotation */
  pcb: [number, number, Rot?];
  /** Pin number → net; pins left out get a no-connect flag */
  nets: Record<string, string>;
}

export interface BoardRoutes {
  /** net, layer, width, then x/y pairs (mm) */
  tracks: Array<[string, CopperLayer, number, ...number[]]>;
  /** net, x, y, diameter, drill (mm) */
  vias: Array<[string, number, number, number, number]>;
}

export interface ReferenceBoardSpec {
  /** Short prefix of all ids */
  key: string;
  uuid: string;
  name: string;
  description: string;
  sheetName: string;
  sheetSize: SheetSize;
  date: string;
  parts: ReferencePart[];
  /** Schematic-only ground symbol that names the net when no pin has room for one */
  groundAt?: [number, number];
  /** Titled frames on the sheet: id, title, x, y, x2, y2, colour */
  boxes: Array<[string, string, number, number, number, number, string]>;
  netClasses: NetClass[];
  board: {
    w: number;
    h: number;
    holes: Array<[number, number]>;
    zones: Array<Omit<PcbCopperZone, 'uuid'>>;
    keepouts?: Array<Omit<PcbKeepoutZone, 'uuid'>>;
  };
  /** Draw every pin as a named stub, without joining wires and without supply symbols */
  stubsOnly?: boolean;
}

/** One framed block of the sheet; its parts are placed relative to the block */
export interface SheetSection {
  title: string;
  color: string;
  /** Design notes under the circuit */
  notes?: string[];
  parts: ReferencePart[];
}

export interface SectionBoardSpec extends Omit<ReferenceBoardSpec, 'parts' | 'boxes' | 'groundAt' | 'stubsOnly' | 'sheetSize'> {
  sections: SheetSection[];
}

const RAIL_SYMBOLS: Record<string, string> = { '+3V3': 'vcc_3v3', '+5V': 'vcc_5v', '+12V': 'vcc_12v' };

/** 1 % thick-film resistor of the Yageo RC series, whose order code follows from size and value */
function resistorMpn(def: string, value: string): string | undefined {
  const size = getComponentDef(def).footprintId?.match(/^R_(0402|0603|0805)$/)?.[1];
  const m = value.match(/^(\d+)(?:\.(\d+))?([kKM]?)(\d*)$/);
  if (!size || !m) return undefined;
  const [, whole, dec, unit, tail] = m;
  return `RC${size}FR-07${whole}${unit ? unit.toUpperCase() : 'R'}${dec ?? tail}L`;
}

const CAP_MPN: Record<string, string> = {
  'C_0603:10n': 'CL10B103KB8NNNC',
  'C_0603:100n': 'CL10B104KB8NNNC',
  'C_0603:1u': 'CL10A105KA8NNNC',
  'C_0603:2u2': 'CL10A225KO8NNNC',
  'C_0603:10u': 'CL10A106KP8NNNC',
  'C_0603:22u': 'CL10A226MQ8NRNC',
  'C_0805:22u': 'CL21A226MAYNNNE',
  'C_1206:10u': 'CL31A106KAHNNNE',
};

interface Pt {
  x: number;
  y: number;
}
interface Rect extends Pt {
  x2: number;
  y2: number;
}
/** Room something takes on the sheet, used to frame blocks and to keep drawings free of overlaps */
export interface SheetItem extends Rect {
  kind: 'body' | 'name' | 'symbol' | 'label';
  of: string;
}
interface PinAt extends Pt {
  uuid: string;
  pin: string;
  net: string;
  dx: number;
  dy: number;
  done?: boolean;
}
interface Drawing {
  components: SchematicComponent[];
  wires: SchematicWire[];
  annotations: SchematicAnnotation[];
  items: SheetItem[];
}

const onSeg = (p: Pt, a: Pt, b: Pt) =>
  p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y) &&
  (a.x === b.x ? p.x === a.x : p.y === a.y);
const meet = (a: Rect, b: Rect) => a.x < b.x2 - 0.01 && a.x2 > b.x + 0.01 && a.y < b.y2 - 0.01 && a.y2 > b.y + 0.01;
const wireRect = (a: Pt, b: Pt): Rect => ({
  x: Math.min(a.x, b.x) - 0.05, y: Math.min(a.y, b.y) - 0.05, x2: Math.max(a.x, b.x) + 0.05, y2: Math.max(a.y, b.y) + 0.05,
});
const textWidth = (s: string) => s.length * 0.33;

/** Draws a group of parts with the wires, names and symbols that belong to it */
function drawParts(parts: ReferencePart[], key: string, stubsOnly: boolean, count: { gnd: number; rail: number }): Drawing {
  const components: SchematicComponent[] = [];
  const wires: SchematicWire[] = [];
  const annotations: SchematicAnnotation[] = [];
  const pins: PinAt[] = [];
  const items: SheetItem[] = [];

  for (const part of parts) {
    const def = getComponentDef(part.def);
    const uuid = `${key}-${part.ref.toLowerCase()}`;
    const [x, y, rotation = 0] = part.sch;
    const mpn = part.mpn ?? (def.symbol === 'resistor' ? resistorMpn(part.def, part.value) : CAP_MPN[`${def.footprintId}:${part.value}`]) ?? def.mpn;
    const comp: SchematicComponent = {
      uuid, refdes: part.ref, definitionId: part.def, value: part.value, x, y, rotation,
      role: 'physical', footprintId: def.footprintId, mpn, sheetId: DEFAULT_SHEET_ID,
    };
    components.push(comp);
    const at = def.pins.map((p) => getComponentPinWorldPos(comp, p.dx, p.dy));
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    const mid = { x: xs.reduce((s, v) => s + v, 0) / xs.length, y: ys.reduce((s, v) => s + v, 0) / ys.length };
    const turned = rotation === 90 || rotation === 270;
    const body: Rect = {
      x: Math.min(x - (turned ? 0.7 : 1.2), ...xs), y: Math.min(y - 0.7, ...ys),
      x2: Math.max(x + (turned ? 0.7 : 1.2), ...xs), y2: Math.max(y + 0.7, ...ys),
    };
    const block = def.pins.length > 2 || def.symbol === 'header2' || def.symbol === 'connector_multi';
    if (block) {
      body.y = Math.min(body.y, y - 1) - 0.6;
      body.y2 = Math.max(body.y2, y + 1) + 0.6;
    }
    items.push({ ...body, kind: 'body', of: part.ref });
    const spots = componentLabelSpots(comp);
    for (const [text, spot, size] of [[part.ref, spots.ref, 11.5], [part.value + (def.unit || ''), spots.value, 10.5]] as const) {
      const w = (text.length * size * 0.61) / SHEET_GRID_PX;
      const x0 = x + spot.x / SHEET_GRID_PX - (spot.anchor === 'start' ? 0 : spot.anchor === 'end' ? w : w / 2);
      const y0 = y + spot.y / SHEET_GRID_PX;
      items.push({ x: x0, y: y0 - (size * 0.8) / SHEET_GRID_PX, x2: x0 + w, y2: y0 + 0.08, kind: 'name', of: part.ref });
    }
    def.pins.forEach((pin, i) => {
      const p = at[i];
      const net = part.nets[pin.number];
      if (!net) {
        annotations.push({ uuid: `${uuid}-nc-${pin.number}`, type: 'no-connect', sheetId: DEFAULT_SHEET_ID, x: p.x, y: p.y });
        return;
      }
      const upright = stubsOnly
        ? turned || (pin.dx === 0 && pin.dy !== 0)
        : (pin.dx === 0 || (Math.abs(pin.dx) < 3 && Math.abs(pin.dy) > Math.abs(pin.dx))) !== turned;
      const dir = upright ? Math.sign(p.y - (stubsOnly ? mid.y : y)) || 1 : Math.sign(p.x - (def.pins.length > 2 || !stubsOnly ? x : mid.x)) || 1;
      pins.push({ uuid, pin: pin.number, net, x: p.x, y: p.y, dx: upright ? 0 : dir, dy: upright ? dir : 0 });
    });
  }

  const wire = (p: PinAt, ...points: Pt[]) => {
    wires.push({ uuid: `${p.uuid}-w-${p.pin}`, netName: p.net, sheetId: DEFAULT_SHEET_ID, points });
    p.done = true;
  };
  const bodies = items.filter((i) => i.kind === 'body');
  const names = items.filter((i) => i.kind === 'name');
  /** The straight line touches no other net and no part */
  const free = (a: Pt, b: Pt, net: string) => {
    if (bodies.some((r) => meet(wireRect(a, b), { x: r.x + 0.1, y: r.y + 0.1, x2: r.x2 - 0.1, y2: r.y2 - 0.1 }))) return false;
    if (names.some((r) => meet(wireRect(a, b), r))) return false;
    if (annotations.some((n) => n.type === 'no-connect' && onSeg(n, a, b))) return false;
    if (pins.some((p) => p.net !== net && (onSeg(p, a, b) || (!p.done && onSeg({ x: p.x + p.dx, y: p.y + p.dy }, a, b))))) return false;
    return !wires.some(
      (w) => w.netName !== net && w.points.some((p, i) => onSeg(p, a, b) || (i > 0 && (onSeg(a, w.points[i - 1], p) || onSeg(b, w.points[i - 1], p))))
    );
  };

  if (!stubsOnly) {
    // Pins that look at each other
    for (const a of pins) {
      let best: PinAt | null = null;
      for (const b of pins) {
        if (a === b || a.net !== b.net || b.dx !== -a.dx || b.dy !== -a.dy || a.dx + a.dy < 0) continue;
        const along = (b.x - a.x) * a.dx + (b.y - a.y) * a.dy;
        const off = (b.x - a.x) * a.dy + (b.y - a.y) * a.dx;
        if (off !== 0 || along < 1 || along > 18 || !free(a, b, a.net)) continue;
        if (!best || along < Math.abs(best.x - a.x) + Math.abs(best.y - a.y)) best = b;
      }
      if (!best || best.done) continue;
      wire(a, { x: a.x, y: a.y }, { x: best.x, y: best.y });
      best.done = true;
    }
    // Rails: a level pin runs past every upright pin of its net that ends just above or below
    for (const a of pins) {
      if (a.done || a.dx === 0) continue;
      const taps = pins
        .filter((b) => b.net === a.net && b.dy !== 0 && !b.done && (b.x - a.x) * a.dx >= 1 && Math.abs(b.x - a.x) <= 30 && (a.y - b.y) * b.dy >= 1 && (a.y - b.y) * b.dy <= 4)
        .sort((p, q) => (p.x - q.x) * a.dx);
      let end: number | null = null;
      for (const b of taps) {
        const corner = { x: b.x, y: a.y };
        if (!free(a, corner, a.net)) break;
        if (free(b, corner, a.net)) end = b.x;
      }
      if (end !== null) wire(a, { x: a.x, y: a.y }, { x: end, y: a.y });
    }
    // Pins that look at a wire of their own net
    for (const a of pins) {
      for (let d = 1; d <= 8 && !a.done; d++) {
        const end = { x: a.x + a.dx * d, y: a.y + a.dy * d };
        const hit = wires.some((w) => w.netName === a.net && w.points.some((p, i) => i > 0 && onSeg(end, w.points[i - 1], p)));
        if (hit && free(a, end, a.net)) wire(a, { x: a.x, y: a.y }, end);
      }
    }
  }

  const labelOf = (p: PinAt): Rect => {
    const [x, y] = [p.x + p.dx, p.y + p.dy];
    const w = textWidth(p.net) + 0.25;
    if (p.dx !== 0) return { x: p.dx > 0 ? x : x - w, y: y - 0.35, x2: p.dx > 0 ? x + w : x, y2: y + 0.35 };
    return { x: x - w / 2, y: p.dy > 0 ? y : y - 0.8, x2: x + w / 2, y2: p.dy > 0 ? y + 0.8 : y };
  };
  const symbol = (definitionId: string, refdes: string, value: string, at: Pt, rect: Rect) => {
    components.push({
      uuid: `${key}-${refdes.toLowerCase()}`, refdes, definitionId, value, x: at.x, y: at.y, rotation: 0,
      role: 'simulation-only', footprintId: null, mpn: 'NET-REF', sheetId: DEFAULT_SHEET_ID,
    });
    items.push({ ...rect, kind: 'symbol', of: refdes });
  };
  /** Nothing stands where a symbol would go */
  const room = (r: Rect, own: PinAt) =>
    !items.some((i) => meet(r, i)) &&
    !pins.some((p) => p !== own && !p.done && (meet(r, labelOf(p)) || meet(r, wireRect(p, { x: p.x + p.dx, y: p.y + p.dy })))) &&
    !wires.some((w) => w.points.some((p, i) => i > 0 && meet(r, wireRect(w.points[i - 1], p))));

  for (const p of pins) {
    if (p.done) continue;
    const end = { x: p.x + p.dx, y: p.y + p.dy };
    if (!stubsOnly) {
      const low = { x: end.x - 0.8, y: end.y + 0.1, x2: end.x + 0.8, y2: end.y + 1.7 };
      if (p.net === 'GND' && p.dy !== -1 && room(low, p)) {
        wire(p, { x: p.x, y: p.y }, end);
        symbol('gnd', `GND${++count.gnd}`, '0V', { x: end.x, y: end.y + 1 }, low);
        continue;
      }
      const high = { x: end.x - 0.8, y: end.y - 2, x2: end.x + 0.8, y2: end.y - 0.1 };
      if (RAIL_SYMBOLS[p.net] && p.dy !== 1 && room(high, p)) {
        wire(p, { x: p.x, y: p.y }, end);
        symbol(RAIL_SYMBOLS[p.net], `PWR${++count.rail}`, p.net, { x: end.x, y: end.y - 1 }, high);
        continue;
      }
    }
    items.push({ ...labelOf(p), kind: 'label', of: `${p.uuid}.${p.pin}` });
    wire(p, { x: p.x, y: p.y }, end);
  }
  return { components, wires, annotations, items };
}

/** Sheets from small to large, with the usable grid size */
const SHEETS: Array<[SheetSize, number, number]> = [['A4', 36, 24], ['A3', 50, 34], ['A2', 70, 48], ['A1', 96, 66]];

/** Places the blocks in reading order, in the rows that suit a sheet best, frames them and picks the smallest sheet that holds them */
export function layoutSections(spec: SectionBoardSpec): Drawing & { sheetSize: SheetSize } {
  const count = { gnd: 0, rail: 0 };
  const half = (v: number) => Math.round(v * 2) / 2;
  const blocks = spec.sections.map((section) => {
    const d = drawParts(section.parts, spec.key, false, count);
    const ext = [...d.items, ...d.wires.flatMap((w) => w.points.map((p) => ({ x: p.x, y: p.y, x2: p.x, y2: p.y })))];
    const notes = section.notes ?? [];
    const x = Math.floor(Math.min(...ext.map((r) => r.x)) - 0.5);
    const y = Math.floor(Math.min(...ext.map((r) => r.y)) - 1.4);
    const x2 = Math.max(Math.max(...ext.map((r) => r.x2)) + 0.6, x + 1.2 + Math.max(0, ...notes.map((n) => n.length * 0.3)), x + 2.5 + section.title.length * 0.33);
    const y2 = Math.max(...ext.map((r) => r.y2)) + 0.5;
    return { section, d, x, y, w: Math.ceil(x2 - x), h: Math.ceil(y2 - y + notes.length * 0.9 + (notes.length ? 0.3 : 0)), notes };
  });
  type Row = typeof blocks;
  const width = (row: Row) => row.reduce((sum, b) => sum + b.w + 1, -1);
  // The title block takes the lower right corner
  const fits = (w: number, bottom: number) => SHEETS.findIndex(([, cols, gridRows]) => w + 3 <= cols && bottom <= gridRows - (w > cols - 14 ? 4 : 1));
  let best: { rows: Row[]; total: number; sheet: number; waste: number } | null = null;
  // Every way to break the blocks into rows; there are only a handful of blocks
  for (let breaks = 0; breaks < 2 ** (blocks.length - 1); breaks++) {
    const rows: Row[] = [[blocks[0]]];
    for (let i = 1; i < blocks.length; i++) {
      if (breaks & (1 << (i - 1))) rows.push([blocks[i]]);
      else rows[rows.length - 1].push(blocks[i]);
    }
    const total = Math.max(...rows.map(width));
    const height = rows.reduce((sum, row) => sum + Math.max(...row.map((b) => b.h)) + 1, 1);
    const sheet = fits(total, height);
    const rank = sheet < 0 ? SHEETS.length : sheet;
    const waste = rows.reduce((sum, row) => sum + (total - width(row)) * Math.max(...row.map((b) => b.h)), 0) + 0.05 * total * height;
    if (!best || rank < best.sheet || (rank === best.sheet && waste < best.waste)) best = { rows, total, sheet: rank, waste };
  }
  const { rows, total, sheet } = best!;
  const out: Drawing = { components: [], wires: [], annotations: [], items: [] };
  let y = 2;
  for (const row of rows) {
    const h = Math.max(...row.map((b) => b.h));
    let x = 2;
    row.forEach((b, i) => {
      // The last block of a row reaches the common right edge
      const w = i === row.length - 1 ? 2 + total - x : b.w;
      const [ox, oy] = [x - b.x, y - b.y];
      const move = <T extends Pt>(p: T): T => ({ ...p, x: p.x + ox, y: p.y + oy });
      out.components.push(...b.d.components.map(move));
      out.wires.push(...b.d.wires.map((v) => ({ ...v, points: v.points.map(move) })));
      const id = `${spec.key}-box-${out.annotations.filter((a) => a.type === 'section-box').length + 1}`;
      out.annotations.push(
        { uuid: id, type: 'section-box', sheetId: DEFAULT_SHEET_ID, x, y, x2: x + w, y2: half(y + h), text: b.section.title, color: b.section.color },
        ...b.d.annotations.map(move),
        ...b.notes.map((text, k): SchematicAnnotation => ({
          uuid: `${id}-note-${k + 1}`, type: 'text', sheetId: DEFAULT_SHEET_ID, x: x + 0.6, y: y + h - 0.5 - (b.notes.length - 1 - k) * 0.9, text,
        }))
      );
      out.items.push(...b.d.items.map((r) => ({ ...r, x: r.x + ox, x2: r.x2 + ox, y: r.y + oy, y2: r.y2 + oy })));
      x += w + 1;
    });
    y += h + 1;
  }
  return { ...out, sheetSize: SHEETS[Math.min(sheet, SHEETS.length - 1)][0] };
}

export function buildSectionBoard(spec: SectionBoardSpec, routes: BoardRoutes | null): ProjectGraph {
  const { sheetSize, ...drawing } = layoutSections(spec);
  return assemble({ ...spec, sheetSize, boxes: [], parts: spec.sections.flatMap((s) => s.parts) }, drawing, routes);
}

export function buildReferenceBoard(spec: ReferenceBoardSpec, routes: BoardRoutes | null): ProjectGraph {
  const d = drawParts(spec.parts, spec.key, spec.stubsOnly ?? false, { gnd: 0, rail: 0 });
  if (spec.groundAt) {
    const [x, y] = spec.groundAt;
    d.components.push({
      uuid: `${spec.key}-gnd1`, refdes: 'GND1', definitionId: 'gnd', value: '0V', x, y, rotation: 0,
      role: 'simulation-only', footprintId: null, mpn: 'NET-REF', sheetId: DEFAULT_SHEET_ID,
    });
    d.wires.push({ uuid: `${spec.key}-gnd-w`, netName: 'GND', sheetId: DEFAULT_SHEET_ID, points: [{ x, y: y - 1 }, { x: x + 1, y: y - 1 }] });
  }
  for (const [id, text, x, y, x2, y2, color] of spec.boxes) {
    d.annotations.push({ uuid: `${spec.key}-box-${id}`, type: 'section-box', sheetId: DEFAULT_SHEET_ID, x, y, x2, y2, text, color });
  }
  return assemble(spec, d, routes);
}

/** Puts sheet, board and copper together */
function assemble(spec: ReferenceBoardSpec, { components, wires, annotations }: Omit<Drawing, 'items'>, routes: BoardRoutes | null): ProjectGraph {
  const { key } = spec;
  const now = `${spec.date}T00:00:00Z`;
  const tracks: PcbTrack[] = (routes?.tracks ?? []).map(([netName, layer, w, ...pts], i) => ({
    uuid: `${key}-t${i + 1}`,
    netName,
    layer,
    widthNm: mmToNm(w),
    points: Array.from({ length: pts.length / 2 }, (_, k) => ({ xNm: mmToNm(pts[k * 2]), yNm: mmToNm(pts[k * 2 + 1]) })),
  }));
  const vias: PcbVia[] = (routes?.vias ?? []).map(([netName, x, y, dia, drill], i) => ({
    uuid: `${key}-v${i + 1}`, netName, xNm: mmToNm(x), yNm: mmToNm(y),
    diameterNm: mmToNm(dia), drillNm: mmToNm(drill), protection: 'tented',
  }));
  const cutouts: PcbCutout[] = spec.board.holes.map(([cxMm, cyMm], i) => ({
    uuid: `${key}-hole-${'abcdefgh'[i]}`, shape: 'circle', label: 'M3', cxMm, cyMm, radiusMm: 1.6,
  }));

  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: spec.uuid,
    revision: 1,
    name: spec.name,
    description: spec.description,
    updatedAt: now,
    sheets: [{ id: DEFAULT_SHEET_ID, name: spec.sheetName, size: spec.sheetSize, orientation: 'landscape', company: 'HendeseLab', date: spec.date }],
    activeSheetId: DEFAULT_SHEET_ID,
    components,
    wires,
    annotations,
    netClasses: spec.netClasses,
    pcb: {
      widthNm: mmToNm(spec.board.w),
      heightNm: mmToNm(spec.board.h),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup: STACKUP_PRESETS[0],
      zones: spec.board.zones.map((z, i) => ({ uuid: `${key}-zone-${i + 1}`, ...z })),
      ...(spec.board.keepouts ? { keepoutZones: spec.board.keepouts.map((k, i) => ({ uuid: `${key}-keepout-${i + 1}`, ...k })) } : {}),
      cutouts,
      footprints: spec.parts.map((p) => ({
        uuid: `${key}-${p.ref.toLowerCase()}`,
        refdes: p.ref,
        value: p.value,
        footprintId: getComponentDef(p.def).footprintId ?? '',
        xNm: mmToNm(p.pcb[0]),
        yNm: mmToNm(p.pcb[1]),
        rotation: p.pcb[2] ?? 0,
        layer: 'F.Cu' as const,
      })),
      tracks,
      vias,
    },
    auditLog: [{ id: `${key}-init`, timestamp: now, action: 'PROJECT_INIT', module: 'Project', detail: `${spec.sheetName} örneği oluşturuldu.` }],
  };
}
