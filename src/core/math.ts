import type {
  AcPoint,
  AcSimulationResult,
  BoardStackup,
  Complex,
  CopperLayer,
  ExtractedNet,
  ImpedanceMode,
  ImpedanceSynthesisResult,
  ImpedanceTopology,
  MicrostripResult,
  ProjectGraph,
  RfLoadMetrics,
  SchematicComponent,
  TouchstoneDataset,
  TouchstonePoint,
  TransientPoint,
  TransientSimulationResult,
} from './types';
import { DEFAULT_SHEET_ID, getComponentDef, getItemSheetId } from './library';

// ── Complex Arithmetic ──────────────────────────────────────────────────────

export const cAdd = (a: Complex, b: Complex): Complex => ({
  re: a.re + b.re,
  im: a.im + b.im,
});

export const cSub = (a: Complex, b: Complex): Complex => ({
  re: a.re - b.re,
  im: a.im - b.im,
});

export const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});

export const cDiv = (a: Complex, b: Complex): Complex => {
  const denom = b.re * b.re + b.im * b.im;
  if (denom === 0) return { re: Infinity, im: 0 };
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
};

export const cAbs = (a: Complex): number => Math.hypot(a.re, a.im);

export const cArgDeg = (a: Complex): number =>
  (Math.atan2(a.im, a.re) * 180) / Math.PI;

export const cConj = (a: Complex): Complex => ({ re: a.re, im: -a.im });

// ── SI Unit Parsing & Formatting ────────────────────────────────────────────

const SI_PREFIXES: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  m: 1e-3,
  k: 1e3,
  K: 1e3,
  meg: 1e6,
  M: 1e6,
  G: 1e9,
  T: 1e12,
};

export function parseEngineeringValue(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;

  // Strip optional trailing AC/DC tag (e.g. "1V AC", "5V DC") and normalize comma decimal
  const normalized = trimmed
    .replace(/\s+(?:ac|dc)$/i, '')
    .trim()
    .replace(/,/g, '.');

  if (!normalized) return NaN;

  // 1. BS-1852 inline radix-multiplier notation: 4k7 -> 4700, 4n7 -> 4.7e-9, 2R2 -> 2.2, 0R47 -> 0.47, 1M5 -> 1.5e6
  const bsMatch = normalized.match(
    /^([+-]?\d+)(meg|[rRpnuµmkKMGT])(\d+)(?:\s*(?:ohms?|hz|v|a|f|h|Ω))?$/i
  );
  if (bsMatch) {
    const intPart = bsMatch[1];
    const code = bsMatch[2];
    const fracPart = bsMatch[3];
    const mantissa = Number.parseFloat(`${intPart}.${fracPart}`);
    if (!Number.isFinite(mantissa)) return NaN;
    if (code === 'r' || code === 'R') {
      return Number(mantissa.toPrecision(12));
    }
    const mult =
      code.toLowerCase() === 'meg'
        ? 1e6
        : SI_PREFIXES[code] ?? SI_PREFIXES[code.toLowerCase()];
    if (!mult) return NaN;
    return Number((mantissa * mult).toPrecision(12));
  }

  // 1b. Bare R radix without fractional digits (e.g. "10R" -> 10 Ohm)
  const bareRMatch = normalized.match(/^([+-]?\d+)[rR](?:\s*(?:ohms?|Ω))?$/);
  if (bareRMatch) {
    const n = Number.parseFloat(bareRMatch[1]);
    return Number.isFinite(n) ? n : NaN;
  }

  // 2. Standard numeric value with optional SI prefix and optional physical unit
  // Note: distinguish '1F' / '10F' (unit Farad) vs '1f' (femto) cleanly when no separate prefix is present
  const stdMatch = normalized.match(
    /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(?:\s*(meg|[fpnuµmkKMGT]))?(?:\s*(ohms?|hz|v|a|f|h|Ω))?$/i
  );
  if (!stdMatch) {
    return NaN;
  }

  const num = Number.parseFloat(stdMatch[1]);
  if (!Number.isFinite(num)) return NaN;

  const prefixRaw = stdMatch[2];
  const unitRaw = stdMatch[3];
  if (!prefixRaw) return num;

  // If uppercase 'F', 'H', 'V', 'A' appeared alone in prefix capture without another unit, treat as physical unit (e.g. "10F" -> 10)
  if (!unitRaw && (prefixRaw === 'F' || prefixRaw === 'H' || prefixRaw === 'V' || prefixRaw === 'A')) {
    return num;
  }

  if (prefixRaw.toLowerCase() === 'meg') return Number((num * 1e6).toPrecision(12));
  // Preserve case for 'm' (milli) vs 'M' (mega)
  const mult = SI_PREFIXES[prefixRaw] ?? SI_PREFIXES[prefixRaw.toLowerCase()];
  if (!mult) return NaN;
  return Number((num * mult).toPrecision(12));
}

export function formatSi(value: number, unit: string, decimals = 3): string {
  if (!Number.isFinite(value)) return `∞ ${unit}`.trim();
  if (value === 0) return `0 ${unit}`.trim();
  const abs = Math.abs(value);
  const scales: Array<[number, string]> = [
    [1e9, 'G'],
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
    [1e-12, 'p'],
    [1e-15, 'f'],
  ];
  for (const [scale, prefix] of scales) {
    if (abs >= scale) {
      const scaled = value / scale;
      const fixed = Number(scaled.toPrecision(Math.max(3, decimals + 1)));
      return `${fixed} ${prefix}${unit}`.trim();
    }
  }
  return `${value.toExponential(2)} ${unit}`.trim();
}

// ── Schematic Connectivity Graph Extraction ─────────────────────────────────

export function getComponentPinWorldPos(
  comp: SchematicComponent,
  dx: number,
  dy: number
): { x: number; y: number } {
  const mx = comp.mirrored ? -dx : dx;
  let rx = mx;
  let ry = dy;
  if (comp.rotation === 90) {
    rx = -dy;
    ry = mx;
  } else if (comp.rotation === 180) {
    rx = -mx;
    ry = -dy;
  } else if (comp.rotation === 270) {
    rx = dy;
    ry = -mx;
  }
  return { x: comp.x + rx, y: comp.y + ry };
}

function pointOnSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): boolean {
  const cross = (p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y);
  if (Math.abs(cross) > 1e-6) return false;
  const minX = Math.min(a.x, b.x) - 1e-6;
  const maxX = Math.max(a.x, b.x) + 1e-6;
  const minY = Math.min(a.y, b.y) - 1e-6;
  const maxY = Math.max(a.y, b.y) + 1e-6;
  return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
}

/** A net with everything on the sheets that belongs to it; nets without pins are included */
export interface NetGroup {
  /** Name as the netlist and the board use it; empty for a loose wire nobody named */
  name: string;
  /** No wire, label or power symbol names it, the number was given automatically */
  auto: boolean;
  /** Fixed by a ground symbol */
  ground: boolean;
  pins: ExtractedNet['pins'];
  wires: string[];
  labels: string[];
  /** Power symbols whose value names the net */
  ports: string[];
}

export const extractNets = (project: ProjectGraph): ExtractedNet[] => traceNets(project).nets;

export function traceNets(project: ProjectGraph): { nets: ExtractedNet[]; groups: NetGroup[] } {
  // Union-Find over wire vertices & pin locations
  type NodeKey = string;
  const parent = new Map<NodeKey, NodeKey>();
  const preferredName = new Map<NodeKey, string>();

  const find = (k: NodeKey): NodeKey => {
    if (!parent.has(k)) parent.set(k, k);
    let cur = k;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let x = k;
    while (parent.get(x) !== cur) {
      const next = parent.get(x)!;
      parent.set(x, cur);
      x = next;
    }
    return cur;
  };

  const union = (a: NodeKey, b: NodeKey, nameHint?: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
      const na = preferredName.get(ra);
      const nb = preferredName.get(rb);
      const winner =
        na === 'GND' || nb === 'GND'
          ? 'GND'
          : nameHint || na || nb;
      if (winner) preferredName.set(ra, winner);
    } else if (nameHint && preferredName.get(ra) !== 'GND') {
      preferredName.set(ra, nameHint === 'GND' ? 'GND' : preferredName.get(ra) || nameHint);
    }
  };

  const ptKey = (sheetId: string, p: { x: number; y: number }): NodeKey =>
    `${sheetId}:${p.x},${p.y}`;

  // Collect all wire segments scoped per schematic sheet
  const segments: Array<{
    sheetId: string;
    a: { x: number; y: number };
    b: { x: number; y: number };
    netName: string;
  }> = [];

  for (const w of project.wires) {
    const sid = getItemSheetId(w, DEFAULT_SHEET_ID);
    for (let i = 0; i < w.points.length; i++) {
      const k = ptKey(sid, w.points[i]);
      find(k);
      if (w.netName) {
        const root = find(k);
        if (w.netName === 'GND' || !preferredName.has(root)) {
          preferredName.set(root, w.netName);
        }
      }
      if (i > 0) {
        const a = w.points[i - 1];
        const b = w.points[i];
        union(ptKey(sid, a), ptKey(sid, b), w.netName);
        segments.push({ sheetId: sid, a, b, netName: w.netName });
      }
    }
  }

  // Merge wire T-junctions on the same sheet where a vertex lies on another segment
  for (const w of project.wires) {
    const sid = getItemSheetId(w, DEFAULT_SHEET_ID);
    for (const pt of w.points) {
      for (const seg of segments) {
        if (seg.sheetId === sid && pointOnSegment(pt, seg.a, seg.b)) {
          union(ptKey(sid, pt), ptKey(sid, seg.a), seg.netName);
        }
      }
    }
  }

  // Merge wires explicitly sharing the same global netName across ALL sheets (e.g. GND / VOUT / VCC)
  const firstByNetName = new Map<string, NodeKey>();
  for (const w of project.wires) {
    if (!w.netName || w.points.length === 0) continue;
    const sid = getItemSheetId(w, DEFAULT_SHEET_ID);
    const k = ptKey(sid, w.points[0]);
    if (firstByNetName.has(w.netName)) {
      union(firstByNetName.get(w.netName)!, k, w.netName);
    } else {
      firstByNetName.set(w.netName, k);
    }
  }

  // Process placed Net Labels (sheet-local) and Global Labels (cross-sheet)
  const firstLocalLabel = new Map<string, NodeKey>();
  for (const ann of project.annotations ?? []) {
    if (ann.type !== 'net-label' && ann.type !== 'global-label') continue;
    const labelName = (ann.text ?? '').trim();
    if (!labelName) continue;
    const sid = getItemSheetId(ann, DEFAULT_SHEET_ID);
    const k = ptKey(sid, { x: ann.x, y: ann.y });
    find(k);
    const root = find(k);
    if (labelName === 'GND' || !preferredName.has(root)) {
      preferredName.set(root, labelName);
    }
    for (const seg of segments) {
      if (seg.sheetId === sid && pointOnSegment({ x: ann.x, y: ann.y }, seg.a, seg.b)) {
        union(k, ptKey(sid, seg.a), labelName);
      }
    }
    if (ann.type === 'global-label') {
      if (firstByNetName.has(labelName)) {
        union(firstByNetName.get(labelName)!, k, labelName);
      } else {
        firstByNetName.set(labelName, k);
      }
    } else {
      const localKey = `${sid}::${labelName}`;
      if (firstLocalLabel.has(localKey)) {
        union(firstLocalLabel.get(localKey)!, k, labelName);
      } else {
        firstLocalLabel.set(localKey, k);
      }
    }
  }

  // Attach component pins (scoped to their sheet)
  const pinRecords: Array<{
    key: NodeKey;
    componentUuid: string;
    refdes: string;
    pinNumber: string;
    pinName: string;
    role: SchematicComponent['role'];
    isGnd: boolean;
    powerRailName?: string;
  }> = [];

  for (const comp of project.components) {
    const def = getComponentDef(comp.definitionId);
    const sid = getItemSheetId(comp, DEFAULT_SHEET_ID);
    const isPowerPort =
      comp.definitionId === 'vcc_3v3' ||
      comp.definitionId === 'vcc_5v' ||
      def.symbol === 'vcc';
    const powerRailName = isPowerPort
      ? (comp.value || def.defaultValue || 'VCC').trim()
      : undefined;

    for (const pin of def.pins) {
      const pos = getComponentPinWorldPos(comp, pin.dx, pin.dy);
      const key = ptKey(sid, pos);
      find(key);
      if (comp.definitionId === 'gnd') {
        preferredName.set(find(key), 'GND');
      } else if (powerRailName) {
        preferredName.set(find(key), powerRailName);
      }
      for (const seg of segments) {
        if (seg.sheetId === sid && pointOnSegment(pos, seg.a, seg.b)) {
          union(key, ptKey(sid, seg.a), powerRailName ?? seg.netName);
        }
      }
      pinRecords.push({
        key,
        componentUuid: comp.uuid,
        refdes: comp.refdes,
        pinNumber: pin.number,
        pinName: pin.name,
        role: comp.role,
        isGnd: comp.definitionId === 'gnd',
        powerRailName,
      });
    }
  }

  // Ensure all GND symbols share the GND root
  const gndPins = pinRecords.filter((p) => p.isGnd);
  for (let i = 1; i < gndPins.length; i++) {
    union(gndPins[0].key, gndPins[i].key, 'GND');
  }

  // Ensure all global power rail ports (+3V3, +5V, etc.) unite across sheets
  const firstPowerRail = new Map<string, NodeKey>();
  for (const pr of pinRecords) {
    if (!pr.powerRailName) continue;
    const rail = pr.powerRailName;
    if (firstPowerRail.has(rail)) {
      union(firstPowerRail.get(rail)!, pr.key, rail);
    } else {
      firstPowerRail.set(rail, pr.key);
    }
    if (firstByNetName.has(rail)) {
      union(firstByNetName.get(rail)!, pr.key, rail);
    }
  }

  const groups = new Map<NodeKey, ExtractedNet['pins']>();
  for (const pr of pinRecords) {
    const root = find(pr.key);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push({
      componentUuid: pr.componentUuid,
      refdes: pr.refdes,
      pinNumber: pr.pinNumber,
      pinName: pr.pinName,
      role: pr.role,
    });
  }

  // Every explicit name that ended up on a net (more than one = ERC-010)
  const namesByRoot = new Map<NodeKey, string[]>();
  const noteName = (key: NodeKey, raw: string | undefined) => {
    const name = (raw ?? '').trim();
    if (!name) return;
    const root = find(key);
    const list = namesByRoot.get(root) ?? [];
    if (!list.includes(name)) list.push(name);
    namesByRoot.set(root, list);
  };
  for (const w of project.wires) {
    if (w.points.length > 0) noteName(ptKey(getItemSheetId(w, DEFAULT_SHEET_ID), w.points[0]), w.netName);
  }
  for (const ann of project.annotations ?? []) {
    if (ann.type === 'net-label' || ann.type === 'global-label') {
      noteName(ptKey(getItemSheetId(ann, DEFAULT_SHEET_ID), { x: ann.x, y: ann.y }), ann.text);
    }
  }
  for (const pr of pinRecords) noteName(pr.key, pr.isGnd ? 'GND' : pr.powerRailName);

  const nets: ExtractedNet[] = [];
  const nameOfRoot = new Map<NodeKey, string>();
  const usedNames = new Set<string>();
  let autoIdx = 1;
  for (const [root, pins] of groups.entries()) {
    const wanted = preferredName.get(root) || `NET_${autoIdx++}`;
    let name = wanted;
    // Local labels reused on another sheet are different nets; keep them apart on the PCB
    for (let n = 2; usedNames.has(name); n++) name = `${wanted}_${n}`;
    usedNames.add(name);
    nameOfRoot.set(root, name);
    const aliases = namesByRoot.get(root);
    nets.push({
      name,
      pins,
      ...(aliases ? { aliases } : {}),
      ...(name !== wanted ? { localName: wanted } : {}),
    });
  }

  const byRoot = new Map<NodeKey, NetGroup>();
  const member = (key: NodeKey) => {
    const root = find(key);
    let g = byRoot.get(root);
    if (!g) {
      const explicit = namesByRoot.get(root) ?? [];
      g = {
        name: nameOfRoot.get(root) ?? preferredName.get(root) ?? '',
        auto: explicit.length === 0,
        ground: false,
        pins: groups.get(root) ?? [],
        wires: [],
        labels: [],
        ports: [],
      };
      byRoot.set(root, g);
    }
    return g;
  };
  for (const w of project.wires) {
    if (w.points.length > 0) member(ptKey(getItemSheetId(w, DEFAULT_SHEET_ID), w.points[0])).wires.push(w.uuid);
  }
  for (const ann of project.annotations ?? []) {
    if ((ann.type === 'net-label' || ann.type === 'global-label') && (ann.text ?? '').trim()) {
      member(ptKey(getItemSheetId(ann, DEFAULT_SHEET_ID), { x: ann.x, y: ann.y })).labels.push(ann.uuid);
    }
  }
  for (const pr of pinRecords) {
    const g = member(pr.key);
    if (pr.isGnd) g.ground = true;
    else if (pr.powerRailName && !g.ports.includes(pr.componentUuid)) g.ports.push(pr.componentUuid);
  }

  nets.sort((a, b) => {
    if (a.name === 'GND') return 1;
    if (b.name === 'GND') return -1;
    return a.name.localeCompare(b.name);
  });
  return { nets, groups: [...byRoot.values()] };
}

// ── Deterministic Hash for Provenance (Sync FNV/SHA-style 64-char hex) ──────

export function computeDeterministicHash(input: string): string {
  // Deterministic 256-bit digest using four independent 64-bit-style mixing lanes
  // so provenance hashes work synchronously in both browser and Node unit tests.
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    for (let lane = 0; lane < 8; lane++) {
      let v = h[lane] ^ ((ch + lane * 31 + i * 17) >>> 0);
      v = Math.imul(v, 0x01000193) >>> 0;
      v = ((v << ((lane * 3 + 5) % 29)) | (v >>> (32 - ((lane * 3 + 5) % 29)))) >>> 0;
      h[lane] = (v ^ h[(lane + 3) % 8]) >>> 0;
    }
  }
  return Array.from(h)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

// ── SPICE Netlist Generator ─────────────────────────────────────────────────

function formatSpiceFreq(hz: number): string {
  if (hz >= 1e9) return `${Number((hz / 1e9).toPrecision(4))}G`;
  if (hz >= 1e6) return `${Number((hz / 1e6).toPrecision(4))}Meg`;
  if (hz >= 1e3) return `${Number((hz / 1e3).toPrecision(4))}k`;
  return `${Number(hz.toPrecision(4))}`;
}

export function recommendAcSweepBounds(project: ProjectGraph): {
  startHz: number;
  stopHz: number;
  pointsPerDecade: number;
} {
  const resistors: number[] = [];
  const capacitors: number[] = [];
  const inductors: number[] = [];

  for (const comp of project.components) {
    const sym = getComponentDef(comp.definitionId).symbol;
    const val = parseEngineeringValue(comp.value);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (sym === 'resistor') resistors.push(val);
    else if (sym === 'capacitor') capacitors.push(val);
    else if (sym === 'inductor') inductors.push(val);
  }

  let fChar: number | null = null;
  if (inductors.length > 0 && capacitors.length > 0) {
    const minL = Math.min(...inductors);
    const minC = Math.min(...capacitors);
    fChar = 1 / (2 * Math.PI * Math.sqrt(minL * minC));
  } else if (resistors.length > 0 && capacitors.length > 0) {
    fChar = 1 / (2 * Math.PI * resistors[0] * capacitors[0]);
  }

  if (fChar !== null && Number.isFinite(fChar) && fChar > 0) {
    if (fChar > 5e5) {
      const decade = Math.floor(Math.log10(fChar));
      const startHz = Math.max(10, Math.pow(10, decade - 2));
      const stopHz = Math.pow(10, decade + 2);
      return { startHz, stopHz, pointsPerDecade: 100 };
    }
    if (fChar < 50) {
      const decade = Math.floor(Math.log10(fChar));
      const startHz = Math.max(1e-3, Math.pow(10, decade - 2));
      const stopHz = Math.pow(10, decade + 3);
      return { startHz, stopHz, pointsPerDecade: 100 };
    }
  }

  return { startHz: 10, stopHz: 1e6, pointsPerDecade: 100 };
}

export function generateSpiceNetlist(project: ProjectGraph): string {
  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const p of net.pins) {
      pinToNet.set(`${p.componentUuid}:${p.pinNumber}`, net.name === 'GND' ? '0' : net.name);
    }
  }

  const lines: string[] = [
    `* HendeseLab EDA SPICE Netlist (ngspice uyumlu)`,
    `* Proje: ${project.name} | Revizyon: ${project.revision} | UUID: ${project.uuid}`,
    `* Fiziksel ve simülasyon elemanları tek ProjectGraph kaynağından üretildi`,
    ``,
  ];

  for (const comp of project.components) {
    const def = getComponentDef(comp.definitionId);
    const sym = def.symbol;

    if (sym === 'gnd' || sym === 'probe' || sym === 'vcc') {
      continue;
    }
    if (sym === 'header2' || sym === 'connector_multi' || sym === 'sma') {
      const n1 = pinToNet.get(`${comp.uuid}:1`) ?? 'NC1';
      const n2 = pinToNet.get(`${comp.uuid}:2`) ?? '0';
      lines.push(`* Physical Connector ${comp.refdes} (${comp.mpn}) -> SIG:${n1} GND:${n2}`);
      continue;
    }
    const n1 = pinToNet.get(`${comp.uuid}:1`) ?? 'NC1';
    const n2 = pinToNet.get(`${comp.uuid}:2`) ?? 'NC2';
    const val = parseEngineeringValue(comp.value);
    const valStr = Number.isFinite(val) ? val.toExponential(6) : comp.value;

    if (sym === 'vac') {
      lines.push(`${comp.refdes} ${n1} ${n2} DC 0 AC ${Number.isFinite(val) ? val : 1} PULSE(0 ${Number.isFinite(val) ? val : 1} 0 1n 1n 5m 10m)`);
    } else if (sym === 'resistor') {
      lines.push(`${comp.refdes} ${n1} ${n2} ${valStr}`);
    } else if (sym === 'capacitor' || sym === 'cap_pol') {
      lines.push(`${comp.refdes} ${n1} ${n2} ${valStr}`);
    } else if (sym === 'inductor') {
      lines.push(`${comp.refdes} ${n1} ${n2} ${valStr}`);
    } else if (sym === 'diode' || sym === 'led') {
      lines.push(`${comp.refdes} ${n1} ${n2} ${comp.value.replace(/\s+/g, '_')}`);
    } else if (sym === 'nmos') {
      const nD = pinToNet.get(`${comp.uuid}:3`) ?? 'NC3';
      lines.push(`M${comp.refdes} ${nD} ${n1} ${n2} ${n2} ${comp.value.replace(/\s+/g, '_')}`);
    } else {
      const pinNets = def.pins.map((p) => pinToNet.get(`${comp.uuid}:${p.number}`) ?? `NC_${p.number}`).join(' ');
      lines.push(`X${comp.refdes} ${pinNets} ${comp.value.replace(/\s+/g, '_')}`);
    }
  }

  const bounds = recommendAcSweepBounds(project);
  lines.push(``);
  lines.push(`.ac dec ${bounds.pointsPerDecade} ${formatSpiceFreq(bounds.startHz)} ${formatSpiceFreq(bounds.stopHz)}`);
  lines.push(`.tran 2u 1m`);
  lines.push(`.end`);
  return lines.join('\n');
}

// ── Complex Gaussian Elimination Solver (for MNA AC Analysis) ───────────────

function solveComplexLinearSystem(A: Complex[][], b: Complex[]): Complex[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row.map((c) => ({ ...c })), { ...b[i] }]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = cAbs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const mag = cAbs(M[r][col]);
      if (mag > maxAbs) {
        maxAbs = mag;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-18) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = cDiv(M[r][col], pivot);
      for (let c = col; c <= n; c++) {
        M[r][c] = cSub(M[r][c], cMul(factor, M[col][c]));
      }
    }
  }

  const x: Complex[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum = cSub(sum, cMul(M[i][j], x[j]));
    }
    x[i] = cDiv(sum, M[i][i]);
  }
  return x;
}

// ── Analytical First-Order RC Helper ────────────────────────────────────────

export function calculateAnalyticalRcFc(rOhm: number, cFarad: number): number {
  if (rOhm <= 0 || cFarad <= 0) return NaN;
  return 1 / (2 * Math.PI * rOhm * cFarad);
}

export function detectSimpleRcParams(project: ProjectGraph): { rOhm: number; cFarad: number } | null {
  const resistors = project.components.filter((c) => getComponentDef(c.definitionId).symbol === 'resistor');
  const capacitors = project.components.filter((c) => getComponentDef(c.definitionId).symbol === 'capacitor');
  const inductors = project.components.filter((c) => getComponentDef(c.definitionId).symbol === 'inductor');
  if (resistors.length === 1 && capacitors.length === 1 && inductors.length === 0) {
    const rOhm = parseEngineeringValue(resistors[0].value);
    const cFarad = parseEngineeringValue(capacitors[0].value);
    if (rOhm > 0 && cFarad > 0) return { rOhm, cFarad };
  }
  return null;
}

// ── MNA AC Frequency Sweep Solver (10 Hz – 1 MHz, 100 pts/dec = 501 pts) ────

export function runAcSimulation(
  project: ProjectGraph,
  options?: {
    startHz?: number;
    stopHz?: number;
    pointsPerDecade?: number;
    overrideComponent?: { refdes: string; value: number };
  }
): AcSimulationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const startHz = Math.max(1e-3, options?.startHz ?? 10);
  const stopHz = Math.max(startHz * 10, options?.stopHz ?? 1e6);
  const ptsPerDec = Math.max(5, options?.pointsPerDecade ?? 100);

  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const p of net.pins) {
      pinToNet.set(`${p.componentUuid}:${p.pinNumber}`, net.name);
    }
  }

  const netlist = generateSpiceNetlist(project);
  const netlistHash = computeDeterministicHash(netlist);

  // Identify voltage sources and probe net
  const sources = project.components.filter((c) => getComponentDef(c.definitionId).symbol === 'vac');
  const probeComp = project.components.find((c) => getComponentDef(c.definitionId).symbol === 'probe');
  const probeNet = probeComp
    ? pinToNet.get(`${probeComp.uuid}:1`) ?? 'VOUT'
    : nets.find((n) => n.name === 'VOUT')?.name ?? nets[0]?.name ?? '';

  if (sources.length === 0) {
    return {
      engine: 'HendeseLab MNA-AC v1.0 (Deterministic)',
      points: [],
      fcHz: null,
      analyticalFcHz: null,
      maxDeviationDb: null,
      dcGainDb: 0,
      probeNet,
      sourceRefdes: '—',
      netlist,
      netlistHash,
      durationMs: 0,
      converged: false,
      error: 'Devrede AC gerilim kaynağı (V_AC) bulunamadı.',
    };
  }

  const nonGndNets = nets.filter((n) => n.name !== 'GND').map((n) => n.name);
  const nodeIndex = new Map<string, number>();
  nonGndNets.forEach((n, idx) => nodeIndex.set(n, idx));

  const probeIdx = nodeIndex.get(probeNet);
  if (probeIdx === undefined) {
    return {
      engine: 'HendeseLab MNA-AC v1.0 (Deterministic)',
      points: [],
      fcHz: null,
      analyticalFcHz: null,
      maxDeviationDb: null,
      dcGainDb: 0,
      probeNet,
      sourceRefdes: sources[0].refdes,
      netlist,
      netlistHash,
      durationMs: 0,
      converged: false,
      error: `Prob düğümü (${probeNet}) toprak dışı geçerli bir ağa bağlı değil.`,
    };
  }

  const numNodes = nonGndNets.length;
  const numSources = sources.length;
  const dim = numNodes + numSources;

  const decades = Math.log10(stopHz / startHz);
  const totalSteps = Math.max(10, Math.round(decades * ptsPerDec));
  const simpleRc = options?.overrideComponent
    ? null
    : detectSimpleRcParams(project);
  const analyticalFcHz = simpleRc
    ? calculateAnalyticalRcFc(simpleRc.rOhm, simpleRc.cFarad)
    : null;

  const points: AcPoint[] = [];
  let maxDeviationDb = 0;

  const primarySrcVal = parseEngineeringValue(sources[0].value);
  const primarySrcAmp = Number.isFinite(primarySrcVal) && primarySrcVal > 0 ? primarySrcVal : 1;

  for (let i = 0; i <= totalSteps; i++) {
    const freqHz = startHz * Math.pow(10, (i / totalSteps) * decades);
    const omega = 2 * Math.PI * freqHz;

    const A: Complex[][] = Array.from({ length: dim }, () =>
      Array.from({ length: dim }, () => ({ re: 0, im: 0 }))
    );
    const b: Complex[] = Array.from({ length: dim }, () => ({ re: 0, im: 0 }));

    // Tiny Gmin conductance to ground (1e-12 S) for numerical stability like SPICE
    for (let n = 0; n < numNodes; n++) {
      A[n][n].re += 1e-12;
    }

    const stampAdmittance = (n1: number | undefined, n2: number | undefined, Y: Complex) => {
      if (n1 !== undefined) A[n1][n1] = cAdd(A[n1][n1], Y);
      if (n2 !== undefined) A[n2][n2] = cAdd(A[n2][n2], Y);
      if (n1 !== undefined && n2 !== undefined) {
        A[n1][n2] = cSub(A[n1][n2], Y);
        A[n2][n1] = cSub(A[n2][n1], Y);
      }
    };

    for (const comp of project.components) {
      const sym = getComponentDef(comp.definitionId).symbol;
      const isCap = sym === 'capacitor' || sym === 'cap_pol';
      if (sym !== 'resistor' && !isCap && sym !== 'inductor') {
        continue;
      }
      const net1 = pinToNet.get(`${comp.uuid}:1`);
      const net2 = pinToNet.get(`${comp.uuid}:2`);
      const i1 = net1 && net1 !== 'GND' ? nodeIndex.get(net1) : undefined;
      const i2 = net2 && net2 !== 'GND' ? nodeIndex.get(net2) : undefined;

      let val = parseEngineeringValue(comp.value);
      if (options?.overrideComponent && comp.refdes === options.overrideComponent.refdes) {
        val = options.overrideComponent.value;
      }
      if (!Number.isFinite(val) || val <= 0) continue;

      if (sym === 'resistor') {
        stampAdmittance(i1, i2, { re: 1 / val, im: 0 });
      } else if (isCap) {
        stampAdmittance(i1, i2, { re: 0, im: omega * val });
      } else if (sym === 'inductor') {
        // Y = 1 / (j * w * L) = -j / (w * L)
        stampAdmittance(i1, i2, { re: 0, im: -1 / (omega * val) });
      }
    }

    // Stamp independent voltage sources
    sources.forEach((src, sIdx) => {
      const row = numNodes + sIdx;
      const netP = pinToNet.get(`${src.uuid}:1`);
      const netN = pinToNet.get(`${src.uuid}:2`);
      const ip = netP && netP !== 'GND' ? nodeIndex.get(netP) : undefined;
      const ineg = netN && netN !== 'GND' ? nodeIndex.get(netN) : undefined;

      if (ip !== undefined) {
        A[ip][row].re += 1;
        A[row][ip].re += 1;
      }
      if (ineg !== undefined) {
        A[ineg][row].re -= 1;
        A[row][ineg].re -= 1;
      }
      const vamp = parseEngineeringValue(src.value);
      b[row] = { re: Number.isFinite(vamp) && vamp > 0 ? vamp : 1, im: 0 };
    });

    const sol = solveComplexLinearSystem(A, b);
    if (!sol) {
      return {
        engine: 'HendeseLab MNA-AC v1.0 (Deterministic)',
        points: [],
        fcHz: null,
        analyticalFcHz,
        maxDeviationDb: null,
        dcGainDb: 0,
        probeNet,
        sourceRefdes: sources[0].refdes,
        netlist,
        netlistHash,
        durationMs: 0,
        converged: false,
        error: 'Tekil devre matrisi (kısa devre veya yüzer düğüm mevcut).',
      };
    }

    const vOut = sol[probeIdx];
    const magLinear = cAbs(vOut) / primarySrcAmp;
    const magDb = 20 * Math.log10(Math.max(magLinear, 1e-12));
    const phaseDeg = cArgDeg(vOut);

    let analyticalMagDb: number | undefined;
    if (simpleRc) {
      const rc = simpleRc.rOhm * simpleRc.cFarad;
      const idealMag = 1 / Math.hypot(1, omega * rc);
      analyticalMagDb = 20 * Math.log10(Math.max(idealMag, 1e-12));
      maxDeviationDb = Math.max(maxDeviationDb, Math.abs(magDb - analyticalMagDb));
    }

    points.push({ freqHz, magDb, phaseDeg, magLinear, analyticalMagDb });
  }

  const dcGainDb = points.length > 0 ? points[0].magDb : 0;
  const targetDb = dcGainDb - 3.0103;
  let fcHz: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (prev.magDb >= targetDb && curr.magDb <= targetDb) {
      const frac = (prev.magDb - targetDb) / Math.max(prev.magDb - curr.magDb, 1e-9);
      const logF =
        Math.log10(prev.freqHz) +
        frac * (Math.log10(curr.freqHz) - Math.log10(prev.freqHz));
      fcHz = Math.pow(10, logF);
      break;
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    engine: 'HendeseLab MNA-AC v1.0 (Deterministic)',
    points,
    fcHz,
    analyticalFcHz,
    maxDeviationDb: simpleRc ? maxDeviationDb : null,
    dcGainDb,
    probeNet,
    sourceRefdes: sources[0].refdes,
    netlist,
    netlistHash,
    durationMs: Math.max(0.1, Number((t1 - t0).toFixed(2))),
    converged: true,
  };
}

// ── Transient Step Response Solver (Backward Euler MNA) ─────────────────────

export function runTransientSimulation(
  project: ProjectGraph,
  options?: { durationS?: number; steps?: number }
): TransientSimulationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const simpleRc = detectSimpleRcParams(project);
  let tauS = simpleRc ? simpleRc.rOhm * simpleRc.cFarad : 1e-4;
  let defaultDurationS = Math.max(5 * tauS, 5e-4);
  if (!simpleRc) {
    const ls: number[] = [];
    const cs: number[] = [];
    const rs: number[] = [];
    for (const comp of project.components) {
      const sym = getComponentDef(comp.definitionId).symbol;
      const val = parseEngineeringValue(comp.value);
      if (!Number.isFinite(val) || val <= 0) continue;
      if (sym === 'inductor') ls.push(val);
      else if (sym === 'capacitor') cs.push(val);
      else if (sym === 'resistor') rs.push(val);
    }
    if (ls.length > 0 && cs.length > 0) {
      const period = 2 * Math.PI * Math.sqrt(Math.min(...ls) * Math.min(...cs));
      tauS = period / (2 * Math.PI);
      defaultDurationS = Math.max(4 * period, 1e-9);
    } else if (rs.length > 0 && cs.length > 0) {
      tauS = rs[0] * cs[0];
      defaultDurationS = Math.max(5 * tauS, 1e-9);
    }
  }
  const durationS = options?.durationS ?? defaultDurationS;
  const steps = options?.steps ?? 250;
  const dt = durationS / steps;

  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const p of net.pins) {
      pinToNet.set(`${p.componentUuid}:${p.pinNumber}`, net.name);
    }
  }

  const sources = project.components.filter((c) => getComponentDef(c.definitionId).symbol === 'vac');
  const probeComp = project.components.find((c) => getComponentDef(c.definitionId).symbol === 'probe');
  const probeNet = probeComp
    ? pinToNet.get(`${probeComp.uuid}:1`) ?? 'VOUT'
    : 'VOUT';

  const nonGndNets = nets.filter((n) => n.name !== 'GND').map((n) => n.name);
  const nodeIndex = new Map<string, number>();
  nonGndNets.forEach((n, idx) => nodeIndex.set(n, idx));
  const probeIdx = nodeIndex.get(probeNet);

  if (sources.length === 0 || probeIdx === undefined) {
    return {
      engine: 'HendeseLab MNA-Transient (Backward Euler)',
      points: [],
      tauS: null,
      riseTime1090S: null,
      voutSteady: 0,
      durationMs: 0,
      converged: false,
      error: 'Transient analizi için geçerli kaynak ve prob bağlantısı gerekli.',
    };
  }

  const numNodes = nonGndNets.length;
  const numSources = sources.length;
  const dim = numNodes + numSources;

  // Companion models for C (Geq = C/dt, Ieq = Geq * Vprev) and L (Geq = dt/L, Ieq = Iprev)
  const capVoltages = new Map<string, number>();
  const indCurrents = new Map<string, number>();

  const points: TransientPoint[] = [];
  const srcAmp = (() => {
    const v = parseEngineeringValue(sources[0].value);
    return Number.isFinite(v) && v > 0 ? v : 1;
  })();

  for (let step = 0; step <= steps; step++) {
    const timeS = step * dt;
    const vin = step === 0 ? 0 : srcAmp;

    const A: Complex[][] = Array.from({ length: dim }, () =>
      Array.from({ length: dim }, () => ({ re: 0, im: 0 }))
    );
    const b: Complex[] = Array.from({ length: dim }, () => ({ re: 0, im: 0 }));

    for (let n = 0; n < numNodes; n++) A[n][n].re += 1e-12;

    const stampG = (n1: number | undefined, n2: number | undefined, g: number) => {
      if (n1 !== undefined) A[n1][n1].re += g;
      if (n2 !== undefined) A[n2][n2].re += g;
      if (n1 !== undefined && n2 !== undefined) {
        A[n1][n2].re -= g;
        A[n2][n1].re -= g;
      }
    };

    const stampI = (n1: number | undefined, n2: number | undefined, current: number) => {
      // Current entering n1, leaving n2
      if (n1 !== undefined) b[n1].re += current;
      if (n2 !== undefined) b[n2].re -= current;
    };

    for (const comp of project.components) {
      const sym = getComponentDef(comp.definitionId).symbol;
      if (sym !== 'resistor' && sym !== 'capacitor' && sym !== 'inductor') continue;
      const net1 = pinToNet.get(`${comp.uuid}:1`);
      const net2 = pinToNet.get(`${comp.uuid}:2`);
      const i1 = net1 && net1 !== 'GND' ? nodeIndex.get(net1) : undefined;
      const i2 = net2 && net2 !== 'GND' ? nodeIndex.get(net2) : undefined;
      const val = parseEngineeringValue(comp.value);
      if (!Number.isFinite(val) || val <= 0) continue;

      if (sym === 'resistor') {
        stampG(i1, i2, 1 / val);
      } else if (sym === 'capacitor') {
        const geq = val / dt;
        const vPrev = capVoltages.get(comp.uuid) ?? 0;
        stampG(i1, i2, geq);
        stampI(i1, i2, geq * vPrev);
      } else if (sym === 'inductor') {
        const geq = dt / val;
        const iPrev = indCurrents.get(comp.uuid) ?? 0;
        stampG(i1, i2, geq);
        stampI(i1, i2, -iPrev);
      }
    }

    sources.forEach((src, sIdx) => {
      const row = numNodes + sIdx;
      const netP = pinToNet.get(`${src.uuid}:1`);
      const netN = pinToNet.get(`${src.uuid}:2`);
      const ip = netP && netP !== 'GND' ? nodeIndex.get(netP) : undefined;
      const ineg = netN && netN !== 'GND' ? nodeIndex.get(netN) : undefined;
      if (ip !== undefined) {
        A[ip][row].re += 1;
        A[row][ip].re += 1;
      }
      if (ineg !== undefined) {
        A[ineg][row].re -= 1;
        A[row][ineg].re -= 1;
      }
      b[row].re = vin;
    });

    const sol = solveComplexLinearSystem(A, b);
    if (!sol) break;

    // Update capacitor voltages and inductor currents
    for (const comp of project.components) {
      const sym = getComponentDef(comp.definitionId).symbol;
      if (sym !== 'capacitor' && sym !== 'inductor') continue;
      const net1 = pinToNet.get(`${comp.uuid}:1`);
      const net2 = pinToNet.get(`${comp.uuid}:2`);
      const v1 = net1 && net1 !== 'GND' && nodeIndex.has(net1) ? sol[nodeIndex.get(net1)!].re : 0;
      const v2 = net2 && net2 !== 'GND' && nodeIndex.has(net2) ? sol[nodeIndex.get(net2)!].re : 0;
      const vDiff = v1 - v2;
      const val = parseEngineeringValue(comp.value);
      if (sym === 'capacitor') {
        capVoltages.set(comp.uuid, vDiff);
      } else if (sym === 'inductor' && val > 0) {
        const prevI = indCurrents.get(comp.uuid) ?? 0;
        indCurrents.set(comp.uuid, prevI + (dt / val) * vDiff);
      }
    }

    points.push({
      timeS,
      vin,
      vout: sol[probeIdx].re,
    });
  }

  const voutSteady = points.length > 0 ? points[points.length - 1].vout : 0;
  let t10: number | null = null;
  let t90: number | null = null;
  for (const pt of points) {
    if (t10 === null && pt.vout >= 0.1 * voutSteady) t10 = pt.timeS;
    if (t90 === null && pt.vout >= 0.9 * voutSteady) t90 = pt.timeS;
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    engine: 'HendeseLab MNA-Transient (Backward Euler)',
    points,
    tauS: simpleRc ? tauS : null,
    riseTime1090S: t10 !== null && t90 !== null ? t90 - t10 : null,
    voutSteady,
    durationMs: Math.max(0.1, Number((t1 - t0).toFixed(2))),
    converged: points.length > 0,
  };
}

// ── RF Calculations (HLEDA-DOC-001 Section 08) ──────────────────────────────

export function calculateRfLoadMetrics(
  rlOhm: number,
  xlOhm: number,
  z0 = 50
): RfLoadMetrics {
  const safeZ0 = z0 > 0 ? z0 : 50;
  const zl: Complex = { re: rlOhm, im: xlOhm };
  const z0c: Complex = { re: safeZ0, im: 0 };
  const gamma = cDiv(cSub(zl, z0c), cAdd(zl, z0c));
  const gammaMag = cAbs(gamma);
  const gammaPhaseDeg = cArgDeg(gamma);
  const isActive = gammaMag > 1 + 1e-9;

  const vswr =
    gammaMag >= 1 - 1e-12
      ? Infinity
      : (1 + gammaMag) / (1 - gammaMag);

  const clampedMag = Math.max(gammaMag, 1e-12);
  const s11Db = 20 * Math.log10(clampedMag);
  const returnLossDb = -s11Db; // Explicit sign distinction per HLEDA-DOC-001 Section 08

  return {
    z0: safeZ0,
    rlOhm,
    xlOhm,
    gamma,
    gammaMag,
    gammaPhaseDeg,
    vswr,
    returnLossDb,
    s11Db,
    isActive,
  };
}

// ── Touchstone 1.x Parser (.s1p / .s2p, RI / MA / DB) ───────────────────────

function pairToComplex(a: number, b: number, format: 'RI' | 'MA' | 'DB'): Complex {
  if (format === 'RI') return { re: a, im: b };
  const rad = (b * Math.PI) / 180;
  const mag = format === 'DB' ? Math.pow(10, a / 20) : a;
  return { re: mag * Math.cos(rad), im: mag * Math.sin(rad) };
}

export function calculateTwoPortStability(
  s11: Complex,
  s21: Complex,
  s12: Complex,
  s22: Complex
): { kFactor: number; deltaMag: number; muFactor: number } {
  const delta = cSub(cMul(s11, s22), cMul(s12, s21));
  const deltaMag = cAbs(delta);
  const s11m = cAbs(s11);
  const s22m = cAbs(s22);
  const s12s21 = cAbs(cMul(s12, s21));

  const kDenom = 2 * s12s21;
  const kFactor =
    kDenom < 1e-12
      ? Infinity
      : (1 - s11m * s11m - s22m * s22m + deltaMag * deltaMag) / kDenom;

  const muDenom =
    cAbs(cSub(s22, cMul(cConj(s11), delta))) + s12s21;
  const muFactor = muDenom < 1e-12 ? Infinity : (1 - s11m * s11m) / muDenom;

  return { kFactor, deltaMag, muFactor };
}

export function parseTouchstone(content: string, name = 'imported.s2p'): TouchstoneDataset {
  const warnings: string[] = [];
  let freqUnit: 'HZ' | 'KHZ' | 'MHZ' | 'GHZ' = 'GHZ';
  let paramFormat: 'RI' | 'MA' | 'DB' = 'MA';
  let z0 = 50;

  const freqMultMap: Record<'HZ' | 'KHZ' | 'MHZ' | 'GHZ', number> = {
    HZ: 1,
    KHZ: 1e3,
    MHZ: 1e6,
    GHZ: 1e9,
  };

  const numericRows: number[][] = [];
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const noComment = rawLine.split('!')[0].trim();
    if (!noComment) continue;

    if (noComment.startsWith('#')) {
      const tokens = noComment.slice(1).trim().toUpperCase().split(/\s+/);
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok === 'HZ' || tok === 'KHZ' || tok === 'MHZ' || tok === 'GHZ') {
          freqUnit = tok;
        } else if (tok === 'RI' || tok === 'MA' || tok === 'DB') {
          paramFormat = tok;
        } else if (tok === 'R' && tokens[i + 1]) {
          const parsedZ0 = Number.parseFloat(tokens[i + 1]);
          if (Number.isFinite(parsedZ0) && parsedZ0 > 0) z0 = parsedZ0;
          i++;
        }
      }
      continue;
    }

    const nums = noComment
      .split(/\s+/)
      .map((s) => Number.parseFloat(s))
      .filter((n) => Number.isFinite(n));

    if (nums.length >= 3) {
      numericRows.push(nums);
    }
  }

  if (numericRows.length === 0) {
    warnings.push('Geçerli Touchstone sayısal veri satırı bulunamadı.');
    return { name, ports: 1, freqUnit, paramFormat, z0, points: [], warnings };
  }

  const isTwoPort = numericRows[0].length >= 9;
  const ports: 1 | 2 = isTwoPort ? 2 : 1;
  const mult = freqMultMap[freqUnit];

  const points: TouchstonePoint[] = [];
  for (const row of numericRows) {
    const freqHz = row[0] * mult;
    if (ports === 1 && row.length >= 3) {
      const s11 = pairToComplex(row[1], row[2], paramFormat);
      points.push({ freqHz, s11 });
    } else if (ports === 2 && row.length >= 9) {
      const s11 = pairToComplex(row[1], row[2], paramFormat);
      const s21 = pairToComplex(row[3], row[4], paramFormat);
      const s12 = pairToComplex(row[5], row[6], paramFormat);
      const s22 = pairToComplex(row[7], row[8], paramFormat);
      const { kFactor, deltaMag, muFactor } = calculateTwoPortStability(
        s11,
        s21,
        s12,
        s22
      );
      points.push({ freqHz, s11, s21, s12, s22, kFactor, deltaMag, muFactor });
    }
  }

  return { name, ports, freqUnit, paramFormat, z0, points, warnings };
}

// ── Microstrip Line Calculator (Hammerstad-Jensen Closed-Form) ──────────────

export function calculateMicrostrip(params: {
  widthMm: number;
  heightMm: number;
  er: number;
  tanDelta: number;
  freqGHz: number;
  lengthMm: number;
}): MicrostripResult {
  const W = Math.max(0.05, params.widthMm);
  const h = Math.max(0.05, params.heightMm);
  const er = Math.max(1.0, params.er);
  const u = W / h;

  const erEff =
    (er + 1) / 2 +
    ((er - 1) / 2) *
      (1 / Math.sqrt(1 + 12 / u) + (u < 1 ? 0.04 * Math.pow(1 - u, 2) : 0));

  let z0Ohm: number;
  if (u <= 1) {
    z0Ohm = (60 / Math.sqrt(erEff)) * Math.log(8 / u + u / 4);
  } else {
    z0Ohm =
      (120 * Math.PI) /
      (Math.sqrt(erEff) * (u + 1.393 + 0.667 * Math.log(u + 1.444)));
  }

  const c0MmPerNs = 299.792458; // c in mm * GHz
  const freq = Math.max(0.001, params.freqGHz);
  const lambda0Mm = c0MmPerNs / freq;
  const lambdaGMm = lambda0Mm / Math.sqrt(erEff);
  const quarterWaveMm = lambdaGMm / 4;
  const electricalLenDeg = (params.lengthMm / lambdaGMm) * 360;

  // Approximate dielectric and conductor losses (dB/cm)
  const lambda0Cm = lambda0Mm / 10;
  const dielectricLossDbPerCm =
    er <= 1.0001
      ? 0
      : 27.3 *
        (er / (er - 1)) *
        ((erEff - 1) / Math.sqrt(erEff)) *
        (params.tanDelta / lambda0Cm);

  // Surface resistance of copper Rs ≈ 0.00825 * sqrt(f_GHz) Ohm
  const rs = 0.00825 * Math.sqrt(freq);
  const conductorLossDbPerCm = (8.686 * rs) / (z0Ohm * (W / 10));

  return {
    z0Ohm,
    erEff,
    lambdaGMm,
    quarterWaveMm,
    electricalLenDeg,
    conductorLossDbPerCm,
    dielectricLossDbPerCm,
  };
}

// ── Multi-Layer Controlled Impedance Engine (Microstrip + Stripline + Diff) ─

export function getLayerDielectricHeightMm(
  stackup: BoardStackup,
  layer: CopperLayer
): { topology: ImpedanceTopology; heightMm: number } {
  const isOuter = layer === 'F.Cu' || layer === 'B.Cu';
  if (isOuter) {
    const h =
      stackup.prepregHeightMm ??
      (stackup.layers >= 6 ? 0.18 : stackup.layers >= 4 ? 0.21 : stackup.thicknessMm);
    return { topology: 'microstrip', heightMm: Math.max(0.08, h) };
  }
  // Inner copper layer -> symmetric stripline plane-to-plane spacing b
  const b = stackup.layers >= 6 ? 0.72 : 1.06;
  return { topology: 'stripline', heightMm: Math.max(0.15, b) };
}

/**
 * IPC-2141 symmetric stripline characteristic impedance (Z0)
 * b = plane-to-plane dielectric height (mm), W = trace width (mm), t = copper thickness (mm)
 */
export function calculateStriplineZ0(params: {
  widthMm: number;
  planeSpacingMm: number;
  copperThicknessMm: number;
  er: number;
}): { z0Ohm: number; erEff: number } {
  const W = Math.max(0.05, params.widthMm);
  const b = Math.max(0.15, params.planeSpacingMm);
  const t = Math.max(0.008, params.copperThicknessMm);
  const er = Math.max(1.0, params.er);
  const denom = 0.67 * Math.PI * (0.8 * W + t);
  const ratio = Math.max(1.08, (4 * b) / denom);
  const z0Ohm = (60 / Math.sqrt(er)) * Math.log(ratio);
  return { z0Ohm, erEff: er };
}

export function calculateLayerImpedance(params: {
  stackup: BoardStackup;
  layer: CopperLayer;
  widthMm: number;
  mode?: ImpedanceMode;
  spacingMm?: number;
  heightOverrideMm?: number;
}): {
  topology: ImpedanceTopology;
  singleEndedZ0Ohm: number;
  achievedZOhm: number;
  erEff: number;
  dielectricHeightMm: number;
  propagationDelayPsPerCm: number;
} {
  const mode = params.mode ?? 'single-ended';
  const spacingMm = Math.max(0.08, params.spacingMm ?? 0.2);
  const { topology, heightMm: defaultH } = getLayerDielectricHeightMm(
    params.stackup,
    params.layer
  );
  const h = Math.max(0.06, params.heightOverrideMm ?? defaultH);
  const tMm = Math.max(0.0175, params.stackup.copperThicknessUm / 1000);

  let singleEndedZ0Ohm: number;
  let erEff: number;

  if (topology === 'microstrip') {
    const ms = calculateMicrostrip({
      widthMm: params.widthMm,
      heightMm: h,
      er: params.stackup.er,
      tanDelta: params.stackup.tanDelta,
      freqGHz: 1.0,
      lengthMm: 10,
    });
    singleEndedZ0Ohm = ms.z0Ohm;
    erEff = ms.erEff;
  } else {
    const sl = calculateStriplineZ0({
      widthMm: params.widthMm,
      planeSpacingMm: h,
      copperThicknessMm: tMm,
      er: params.stackup.er,
    });
    singleEndedZ0Ohm = sl.z0Ohm;
    erEff = sl.erEff;
  }

  let achievedZOhm = singleEndedZ0Ohm;
  if (mode === 'differential') {
    if (topology === 'microstrip') {
      achievedZOhm = 2 * singleEndedZ0Ohm * (1 - 0.48 * Math.exp(-0.96 * (spacingMm / h)));
    } else {
      achievedZOhm = 2 * singleEndedZ0Ohm * (1 - 0.347 * Math.exp(-2.9 * (spacingMm / h)));
    }
  }

  // Propagation delay in ps/cm = 1000 * sqrt(erEff) / c(cm/ns) where c = 29.9792458 cm/ns
  const propagationDelayPsPerCm = (1000 * Math.sqrt(erEff)) / 29.9792458;

  return {
    topology,
    singleEndedZ0Ohm,
    achievedZOhm,
    erEff,
    dielectricHeightMm: h,
    propagationDelayPsPerCm,
  };
}

/**
 * Inverse controlled-impedance synthesizer: binary searches trace width W in [0.08, 8.0] mm
 * to hit target Z0 (single-ended) or Zdiff (differential pair) for any copper layer.
 */
export function synthesizeTrackWidthForImpedance(params: {
  stackup: BoardStackup;
  layer: CopperLayer;
  targetZOhm: number;
  mode: ImpedanceMode;
  spacingMm?: number;
  heightOverrideMm?: number;
}): ImpedanceSynthesisResult {
  const target = Math.max(15, Math.min(200, params.targetZOhm));
  const spacingMm = Math.max(0.08, params.spacingMm ?? 0.2);

  let lo = 0.08;
  let hi = 8.0;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const evalMid = calculateLayerImpedance({
      stackup: params.stackup,
      layer: params.layer,
      widthMm: mid,
      mode: params.mode,
      spacingMm,
      heightOverrideMm: params.heightOverrideMm,
    });
    // Impedance decreases monotonically as trace width W increases
    if (evalMid.achievedZOhm > target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const widthMm = Number(((lo + hi) / 2).toFixed(3));
  const finalEval = calculateLayerImpedance({
    stackup: params.stackup,
    layer: params.layer,
    widthMm,
    mode: params.mode,
    spacingMm,
    heightOverrideMm: params.heightOverrideMm,
  });

  return {
    topology: finalEval.topology,
    mode: params.mode,
    layer: params.layer,
    widthMm,
    spacingMm,
    targetZOhm: target,
    achievedZOhm: Number(finalEval.achievedZOhm.toFixed(2)),
    singleEndedZ0Ohm: Number(finalEval.singleEndedZ0Ohm.toFixed(2)),
    erEff: Number(finalEval.erEff.toFixed(3)),
    dielectricHeightMm: finalEval.dielectricHeightMm,
    propagationDelayPsPerCm: Number(finalEval.propagationDelayPsPerCm.toFixed(2)),
    withinFabLimits: widthMm >= 0.1 && widthMm <= 5.0,
  };
}
