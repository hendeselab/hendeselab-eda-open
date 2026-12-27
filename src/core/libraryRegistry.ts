import type {
  ComponentCategory,
  ComponentDefinition,
  CustomLibraryPack,
  FootprintDefinition,
  PadDefinition,
  PinDefinition,
  SymbolType,
} from './types';

export const CUSTOM_LIBRARIES_STORAGE_KEY = 'devre_eda_custom_libraries_v1';

// Runtime in-memory lookup registries synced by App/tests when custom library packs change.
let runtimePacks: CustomLibraryPack[] = [];
const runtimeComponentMap = new Map<string, ComponentDefinition>();
const runtimeFootprintMap = new Map<string, FootprintDefinition>();

let registryVersion = 0;
/** Changes whenever custom parts or footprints change, so cached analyses can be dropped */
export const getLibraryRegistryVersion = (): number => registryVersion;

export function registerCustomLibraryPacks(packs: CustomLibraryPack[]): void {
  registryVersion++;
  runtimePacks = packs;
  runtimeComponentMap.clear();
  runtimeFootprintMap.clear();
  for (const pack of packs) {
    if (!pack.enabled) continue;
    for (const fp of pack.footprints) {
      runtimeFootprintMap.set(fp.id, { ...fp, libraryId: fp.libraryId ?? pack.id });
    }
    for (const comp of pack.components) {
      runtimeComponentMap.set(comp.id, { ...comp, libraryId: comp.libraryId ?? pack.id });
    }
  }
}

export function getRegisteredLibraryPacks(): CustomLibraryPack[] {
  return runtimePacks;
}

export function getRegisteredCustomComponents(): ComponentDefinition[] {
  return Array.from(runtimeComponentMap.values());
}

export function getRegisteredCustomFootprints(): Record<string, FootprintDefinition> {
  const out: Record<string, FootprintDefinition> = {};
  for (const [id, fp] of runtimeFootprintMap.entries()) {
    out[id] = fp;
  }
  return out;
}

export function lookupCustomComponent(id: string): ComponentDefinition | undefined {
  return runtimeComponentMap.get(id);
}

export function lookupCustomFootprint(id: string): FootprintDefinition | undefined {
  return runtimeFootprintMap.get(id);
}

export function loadCustomLibrariesFromStorage(): CustomLibraryPack[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_LIBRARIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (p): p is CustomLibraryPack =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.components) && Array.isArray(p.footprints))
    );
    registerCustomLibraryPacks(valid);
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomLibrariesToStorage(packs: CustomLibraryPack[]): void {
  registerCustomLibraryPacks(packs);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUSTOM_LIBRARIES_STORAGE_KEY, JSON.stringify(packs));
    }
  } catch {
    // Ignore quota or storage restriction errors cleanly
  }
}

export function sanitizeLibraryId(input: string, fallback = 'custom_item'): string {
  const cleaned = input
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}

export function exportLibraryPackJson(pack: CustomLibraryPack): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      format: 'devrelib-v1',
      pack,
    },
    null,
    2
  );
}

// ── Lightweight KiCad S-Expression Tokenizer & Tree Parser ──────────────────

type SExpr = string | SExpr[];

function parseSExpr(input: string): SExpr[] {
  const tokens: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push(ch);
      i++;
      continue;
    }
    if (ch === '"') {
      let str = '';
      i++;
      while (i < len && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < len) {
          str += input[i + 1];
          i += 2;
        } else {
          str += input[i++];
        }
      }
      i++; // closing quote
      tokens.push(str);
      continue;
    }
    let atom = '';
    while (i < len && !/[\s()]/.test(input[i])) {
      atom += input[i++];
    }
    tokens.push(atom);
  }

  const root: SExpr[] = [];
  const stack: SExpr[][] = [root];
  for (const tok of tokens) {
    if (tok === '(') {
      const node: SExpr[] = [];
      stack[stack.length - 1].push(node);
      stack.push(node);
    } else if (tok === ')') {
      if (stack.length > 1) stack.pop();
    } else {
      stack[stack.length - 1].push(tok);
    }
  }
  return root;
}

function findChildList(node: SExpr[], key: string): SExpr[] | undefined {
  for (const item of node) {
    if (Array.isArray(item) && item[0] === key) return item;
  }
  return undefined;
}

function findAllChildLists(node: SExpr[], key: string): SExpr[][] {
  const result: SExpr[][] = [];
  for (const item of node) {
    if (Array.isArray(item) && item[0] === key) result.push(item);
  }
  return result;
}

// ── KiCad .kicad_mod Footprint Importer ─────────────────────────────────────

export function parseKicadModFootprint(
  raw: string,
  fallbackName = 'Imported_Footprint'
): { ok: true; footprint: FootprintDefinition } | { ok: false; error: string } {
  const tree = parseSExpr(raw);
  const fpNode = tree.find(
    (n): n is SExpr[] => Array.isArray(n) && (n[0] === 'footprint' || n[0] === 'module')
  );
  if (!fpNode) {
    return {
      ok: false,
      error: 'Geçerli KiCad .kicad_mod (footprint / module) bloğu bulunamadı.',
    };
  }

  const rawName = typeof fpNode[1] === 'string' ? fpNode[1] : fallbackName;
  const cleanId = sanitizeLibraryId(rawName.split(':').pop() || rawName, fallbackName);
  const padNodes = findAllChildLists(fpNode, 'pad');

  const pads: PadDefinition[] = [];
  let hasTht = false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let idx = 0; idx < padNodes.length; idx++) {
    const p = padNodes[idx];
    const pinNumber = typeof p[1] === 'string' && p[1].trim() ? p[1] : String(idx + 1);
    const padKind = typeof p[2] === 'string' ? p[2] : 'smd';
    const rawShape = typeof p[3] === 'string' ? p[3] : 'rect';

    const atNode = findChildList(p, 'at');
    const sizeNode = findChildList(p, 'size');
    const drillNode = findChildList(p, 'drill');
    const layersNode = findChildList(p, 'layers');

    const xMm = atNode ? Number(atNode[1]) || 0 : 0;
    const yMm = atNode ? Number(atNode[2]) || 0 : 0;
    const rotDeg = atNode && atNode.length > 3 ? Number(atNode[3]) || 0 : 0;
    let widthMm = sizeNode ? Math.abs(Number(sizeNode[1])) || 1.0 : 1.0;
    let heightMm = sizeNode ? Math.abs(Number(sizeNode[2])) || widthMm : widthMm;
    if (Math.abs(rotDeg % 180) === 90) {
      [widthMm, heightMm] = [heightMm, widthMm];
    }

    let drillMm = 0;
    if (drillNode) {
      const drillCandidate = drillNode[1] === 'oval' ? Number(drillNode[2]) : Number(drillNode[1]);
      if (Number.isFinite(drillCandidate) && drillCandidate > 0) {
        drillMm = drillCandidate;
      }
    }

    const isTht =
      padKind === 'thru_hole' ||
      padKind === 'np_thru_hole' ||
      drillMm > 0 ||
      Boolean(layersNode && layersNode.some((l) => typeof l === 'string' && l.includes('*.Cu')));

    if (isTht) {
      hasTht = true;
      if (drillMm <= 0) drillMm = Number(Math.min(widthMm, heightMm) * 0.6);
    }

    const shape: PadDefinition['shape'] =
      rawShape === 'circle' ? 'round' : rawShape === 'oval' ? 'oval' : 'rect';

    pads.push({
      pinNumber,
      xMm: Number(xMm.toFixed(3)),
      yMm: Number(yMm.toFixed(3)),
      widthMm: Number(widthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      shape,
      drillMm: Number(drillMm.toFixed(3)),
      layer: isTht ? 'All' : 'F.Cu',
    });

    minX = Math.min(minX, xMm - widthMm / 2);
    maxX = Math.max(maxX, xMm + widthMm / 2);
    minY = Math.min(minY, yMm - heightMm / 2);
    maxY = Math.max(maxY, yMm + heightMm / 2);
  }

  if (pads.length === 0) {
    return {
      ok: false,
      error: 'KiCad .kicad_mod dosyasında hiç bakır pad tanımı bulunamadı.',
    };
  }

  const courtyardW = Number(Math.max(2.0, maxX - minX + 1.0).toFixed(2));
  const courtyardH = Number(Math.max(2.0, maxY - minY + 1.0).toFixed(2));
  const descrNode = findChildList(fpNode, 'descr');

  return {
    ok: true,
    footprint: {
      id: cleanId,
      name: `Imported:${rawName}`,
      packageType: hasTht ? 'THT' : 'SMD',
      courtyardW,
      courtyardH,
      pads,
      description:
        descrNode && typeof descrNode[1] === 'string'
          ? descrNode[1]
          : `KiCad .kicad_mod içe aktarılan footprint (${pads.length} pad).`,
    },
  };
}

// ── KiCad .kicad_sym Symbol Importer ────────────────────────────────────────

export function parseKicadSymLibrary(
  raw: string,
  fallbackName = 'KiCad_Symbols'
): { ok: true; components: ComponentDefinition[] } | { ok: false; error: string } {
  const tree = parseSExpr(raw);
  const libNode = tree.find((n): n is SExpr[] => Array.isArray(n) && n[0] === 'kicad_symbol_lib');
  const symbolNodes = libNode
    ? findAllChildLists(libNode, 'symbol')
    : tree.filter((n): n is SExpr[] => Array.isArray(n) && n[0] === 'symbol');

  if (symbolNodes.length === 0) {
    return {
      ok: false,
      error: 'Geçerli KiCad .kicad_sym (symbol) tanımı bulunamadı.',
    };
  }

  const components: ComponentDefinition[] = [];

  for (const symNode of symbolNodes) {
    const symName = typeof symNode[1] === 'string' ? symNode[1] : fallbackName;
    const props = findAllChildLists(symNode, 'property');
    const getProp = (key: string) => {
      const hit = props.find((p) => p[1] === key);
      return hit && typeof hit[2] === 'string' ? hit[2] : '';
    };

    const refPrefix = getProp('Reference') || 'U';
    const value = getProp('Value') || symName;
    const rawFootprint = getProp('Footprint');
    const datasheet = getProp('Datasheet') || 'KiCad_Symbol_Import';
    const descr = getProp('Description') || getProp('ki_description') || `KiCad .kicad_sym içe aktarılan bileşen (${symName}).`;

    // Collect pins from top-level and sub-unit symbol blocks (e.g. Name_1_1)
    const pinNodes: SExpr[][] = [...findAllChildLists(symNode, 'pin')];
    for (const sub of findAllChildLists(symNode, 'symbol')) {
      pinNodes.push(...findAllChildLists(sub, 'pin'));
    }

    const pins: PinDefinition[] = [];
    if (pinNodes.length > 0) {
      for (let idx = 0; idx < pinNodes.length; idx++) {
        const pn = pinNodes[idx];
        const rawType = typeof pn[1] === 'string' ? pn[1] : 'passive';
        const atNode = findChildList(pn, 'at');
        const nameNode = findChildList(pn, 'name');
        const numNode = findChildList(pn, 'number');

        const kx = atNode ? Number(atNode[1]) || 0 : 0;
        const ky = atNode ? Number(atNode[2]) || 0 : 0;
        // KiCad uses 2.54 mm schematic grid with Y pointing UP; Devre EDA grid has Y pointing DOWN
        const dx = Math.max(-6, Math.min(6, Math.round(kx / 2.54)));
        const dy = Math.max(-8, Math.min(8, Math.round(-ky / 2.54)));

        const pinType: PinDefinition['type'] =
          rawType.includes('power')
            ? 'power'
            : rawType === 'input'
            ? 'input'
            : rawType === 'output'
            ? 'output'
            : 'passive';

        pins.push({
          number: numNode && typeof numNode[1] === 'string' ? numNode[1] : String(idx + 1),
          name:
            nameNode && typeof nameNode[1] === 'string' && nameNode[1] !== '~'
              ? nameNode[1]
              : `P${idx + 1}`,
          type: pinType,
          dx: dx === 0 && dy === 0 ? (idx % 2 === 0 ? -3 : 3) : dx,
          dy,
        });
      }
    } else {
      pins.push(
        { number: '1', name: 'P1', type: 'passive', dx: -2, dy: 0 },
        { number: '2', name: 'P2', type: 'passive', dx: 2, dy: 0 }
      );
    }

    const footprintId = rawFootprint
      ? sanitizeLibraryId(rawFootprint.split(':').pop() || rawFootprint, 'SOIC_8')
      : pins.length <= 2
      ? 'R_0805'
      : pins.length <= 3
      ? 'SOT_23_3'
      : pins.length <= 8
      ? 'SOIC_8'
      : 'SOIC_16';

    const compId = sanitizeLibraryId(`kicad_${symName}`, `kicad_sym_${components.length + 1}`);
    components.push({
      id: compId,
      name: symName,
      nameTr: `${symName} (KiCad Sembol)`,
      refPrefix: refPrefix.replace(/[^A-Za-z]/g, '') || 'U',
      category: refPrefix === 'R' || refPrefix === 'C' || refPrefix === 'L' ? 'passive' : refPrefix === 'J' ? 'connector' : 'ic',
      defaultRole: 'physical',
      symbol: pins.length <= 2 && refPrefix === 'R' ? 'resistor' : 'ic_generic',
      defaultValue: value,
      unit: '',
      mpn: value,
      manufacturer: 'KiCad Library Import',
      footprintId,
      spicePrefix: refPrefix === 'R' || refPrefix === 'C' || refPrefix === 'L' ? refPrefix : 'X',
      spicePinOrder: pins.map((p) => p.number),
      license: 'CC-BY-SA-4.0',
      datasheet,
      descriptionTr: descr,
      pins,
      tags: ['kicad', 'imported'],
    });
  }

  return { ok: true, components };
}

// ── Universal External Library File Importer (.devrelib.json / .kicad_mod / .kicad_sym) ─

export function parseExternalLibraryFile(
  filename: string,
  raw: string
): { ok: true; pack: CustomLibraryPack; summary: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Boş kütüphane dosyası içe aktarılamaz.' };
  }
  if (trimmed.length > 4 * 1024 * 1024) {
    return { ok: false, error: 'Kütüphane dosyası 4 MB güvenlik sınırını aşıyor.' };
  }

  const lower = filename.toLowerCase();
  const baseName = filename.replace(/\.[^.]+$/, '').replace(/\.devrelib$/i, '') || 'Custom_Library';
  const now = new Date().toISOString();

  // 1. Native Devre EDA Library Pack (.devrelib.json / .json)
  if (lower.endsWith('.json') || lower.endsWith('.devrelib') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const packObj = parsed.pack ?? parsed;
      const components: ComponentDefinition[] = Array.isArray(packObj.components)
        ? packObj.components
        : [];
      const footprints: FootprintDefinition[] = Array.isArray(packObj.footprints)
        ? packObj.footprints
        : [];
      if (components.length === 0 && footprints.length === 0) {
        return {
          ok: false,
          error: 'JSON kütüphane paketinde en az 1 sembol veya footprint bulunmalıdır.',
        };
      }
      const packId = sanitizeLibraryId(packObj.id || `lib_${baseName}_${Date.now()}`, 'custom_lib');
      const pack: CustomLibraryPack = {
        id: packId,
        name: String(packObj.name || baseName),
        description: String(packObj.description || 'İçe aktarılan Devre EDA kütüphane paketi.'),
        author: String(packObj.author || 'User Import'),
        version: String(packObj.version || '1.0.0'),
        sourceFormat: 'devrelib',
        createdAt: packObj.createdAt || now,
        enabled: true,
        components: components.map((c) => ({ ...c, libraryId: packId })),
        footprints: footprints.map((f) => ({ ...f, libraryId: packId })),
      };
      return {
        ok: true,
        pack,
        summary: `"${pack.name}" paketi yüklendi (${pack.components.length} şematik sembol, ${pack.footprints.length} PCB ayak kalıbı).`,
      };
    } catch {
      return { ok: false, error: 'JSON kütüphane dosyası ayrıştırılamadı (geçersiz sözdizimi).' };
    }
  }

  // 2. KiCad Footprint (.kicad_mod)
  if (lower.endsWith('.kicad_mod') || trimmed.startsWith('(footprint') || trimmed.startsWith('(module')) {
    const res = parseKicadModFootprint(trimmed, baseName);
    if (!res.ok) return res;
    const packId = sanitizeLibraryId(`kicad_mod_${res.footprint.id}_${Date.now()}`);
    const pack: CustomLibraryPack = {
      id: packId,
      name: `${res.footprint.id} (KiCad Footprint)`,
      description: `KiCad .kicad_mod dosyasından içe aktarıldı (${res.footprint.pads.length} pad).`,
      author: 'KiCad .kicad_mod',
      version: '1.0',
      sourceFormat: 'kicad_mod',
      createdAt: now,
      enabled: true,
      components: [],
      footprints: [{ ...res.footprint, libraryId: packId }],
    };
    return {
      ok: true,
      pack,
      summary: `KiCad footprint "${res.footprint.id}" (${res.footprint.pads.length} pad) kütüphaneye eklendi.`,
    };
  }

  // 3. KiCad Symbol Library (.kicad_sym)
  if (lower.endsWith('.kicad_sym') || trimmed.startsWith('(kicad_symbol_lib') || trimmed.startsWith('(symbol')) {
    const res = parseKicadSymLibrary(trimmed, baseName);
    if (!res.ok) return res;
    const packId = sanitizeLibraryId(`kicad_sym_${baseName}_${Date.now()}`);
    const pack: CustomLibraryPack = {
      id: packId,
      name: `${baseName} (KiCad Sembol)`,
      description: `KiCad .kicad_sym kütüphanesinden içe aktarıldı (${res.components.length} sembol).`,
      author: 'KiCad .kicad_sym',
      version: '1.0',
      sourceFormat: 'kicad_sym',
      createdAt: now,
      enabled: true,
      components: res.components.map((c) => ({ ...c, libraryId: packId })),
      footprints: [],
    };
    return {
      ok: true,
      pack,
      summary: `KiCad sembol kütüphanesi "${pack.name}" (${pack.components.length} bileşen) eklendi.`,
    };
  }

  return {
    ok: false,
    error: 'Desteklenmeyen kütüphane biçimi. Lütfen .devrelib.json, .kicad_sym veya .kicad_mod seçin.',
  };
}

// ── Interactive Custom Component Builder Helper ─────────────────────────────

export interface CustomComponentInput {
  name: string;
  refPrefix: string;
  category: ComponentCategory;
  symbol: SymbolType;
  defaultValue: string;
  mpn: string;
  manufacturer: string;
  footprintId: string | null;
  descriptionTr: string;
  pins: Array<{
    number: string;
    name: string;
    type: PinDefinition['type'];
    side: 'left' | 'right' | 'top' | 'bottom';
  }>;
  libraryId?: string;
}

export function buildCustomComponentDefinition(input: CustomComponentInput): ComponentDefinition {
  const cleanName = input.name.trim() || 'Custom_IC';
  const id = sanitizeLibraryId(`usr_${cleanName}_${Date.now().toString(36)}`, 'usr_part');

  const leftPins = input.pins.filter((p) => p.side === 'left');
  const rightPins = input.pins.filter((p) => p.side === 'right');
  const topPins = input.pins.filter((p) => p.side === 'top');
  const bottomPins = input.pins.filter((p) => p.side === 'bottom');

  const maxSide = Math.max(leftPins.length, rightPins.length, 2);
  const halfW = maxSide >= 6 ? 4 : 3;
  const halfH = Math.max(2, Math.ceil(maxSide / 2) + 1);

  const placedPins: PinDefinition[] = [];
  leftPins.forEach((p, i) => {
    const dy = Math.round(i - (leftPins.length - 1) / 2);
    placedPins.push({ number: p.number, name: p.name, type: p.type, dx: -halfW, dy });
  });
  rightPins.forEach((p, i) => {
    const dy = Math.round(i - (rightPins.length - 1) / 2);
    placedPins.push({ number: p.number, name: p.name, type: p.type, dx: halfW, dy });
  });
  topPins.forEach((p, i) => {
    const dx = Math.round(i - (topPins.length - 1) / 2);
    placedPins.push({ number: p.number, name: p.name, type: p.type, dx, dy: -halfH });
  });
  bottomPins.forEach((p, i) => {
    const dx = Math.round(i - (bottomPins.length - 1) / 2);
    placedPins.push({ number: p.number, name: p.name, type: p.type, dx, dy: halfH });
  });

  if (placedPins.length === 0) {
    placedPins.push(
      { number: '1', name: 'P1', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'P2', type: 'passive', dx: 2, dy: 0 }
    );
  }

  return {
    id,
    name: cleanName,
    nameTr: cleanName,
    refPrefix: (input.refPrefix.trim().replace(/[^A-Za-z]/g, '') || 'U').toUpperCase(),
    category: input.category,
    defaultRole: input.footprintId ? 'physical' : 'simulation-only',
    symbol: input.symbol,
    defaultValue: input.defaultValue.trim() || cleanName,
    unit: '',
    mpn: input.mpn.trim() || cleanName.toUpperCase(),
    manufacturer: input.manufacturer.trim() || 'User Custom Library',
    footprintId: input.footprintId,
    spicePrefix: 'X',
    spicePinOrder: placedPins.map((p) => p.number),
    license: 'User-Custom',
    datasheet: 'Custom_Part_Spec',
    descriptionTr: input.descriptionTr.trim() || `${cleanName} özel kullanıcı bileşeni.`,
    pins: placedPins,
    libraryId: input.libraryId,
    tags: ['custom'],
  };
}

// ── Ready-to-Import Sample External Libraries (KiCad & Native Pack) ─────────

export const SAMPLE_EXTERNAL_LIBRARIES = {
  motorPowerPack: {
    filename: 'DevreEDA_Motor_Power_Pack.devrelib.json',
    labelTr: 'Örnek Paket: Motor Sürücü & Akım Sensörü (.devrelib.json)',
    labelEn: 'Sample Pack: Motor Driver & Current Sensor (.devrelib.json)',
    content: JSON.stringify(
      {
        schemaVersion: 1,
        format: 'devrelib-v1',
        pack: {
          id: 'pack_motor_power_demo',
          name: 'Motor_Ve_Guc_Kutuphanesi',
          description: 'DRV8833 Çift H-Köprü Motor Sürücü, INA219 I2C Akım Sensörü ve XT30 Güç Konnektörü.',
          author: 'Devre EDA Community',
          version: '1.2.0',
          sourceFormat: 'devrelib',
          enabled: true,
          footprints: [
            {
              id: 'XT30_2P_THT',
              name: 'Connector_AMASS:AMASS_XT30U-M_1x02_P5.0mm',
              packageType: 'THT',
              courtyardW: 11.4,
              courtyardH: 6.2,
              description: '30A yüksek akım LiPo/DC besleme konnektörü (5.0 mm pin aralığı).',
              pads: [
                { pinNumber: '1', xMm: -2.5, yMm: 0, widthMm: 3.4, heightMm: 3.4, shape: 'rect', drillMm: 2.0, layer: 'All' },
                { pinNumber: '2', xMm: 2.5, yMm: 0, widthMm: 3.4, heightMm: 3.4, shape: 'round', drillMm: 2.0, layer: 'All' },
              ],
            },
          ],
          components: [
            {
              id: 'drv8833_driver',
              name: 'DRV8833 Dual H-Bridge Motor Driver',
              nameTr: 'DRV8833 Çift H-Köprü Motor Sürücü',
              refPrefix: 'U',
              category: 'power_mgmt',
              defaultRole: 'physical',
              symbol: 'ic_generic',
              defaultValue: 'DRV8833PWPR',
              unit: '',
              mpn: 'DRV8833PWPR',
              manufacturer: 'Texas Instruments',
              footprintId: 'TSSOP_16',
              spicePrefix: 'X',
              spicePinOrder: ['1', '2', '3', '4', '12', '13', '15', '16'],
              license: 'CC-BY-SA-4.0',
              datasheet: 'TI_DRV8833.pdf',
              descriptionTr: '2.7–10.8 V, kanal başı 1.5 A RMS çift DC/step motor sürücü entegresi.',
              pins: [
                { number: '12', name: 'VM', type: 'power', dx: -4, dy: -2 },
                { number: '13', name: 'GND', type: 'power', dx: -4, dy: -1 },
                { number: '16', name: 'AIN1', type: 'input', dx: -4, dy: 0 },
                { number: '15', name: 'AIN2', type: 'input', dx: -4, dy: 1 },
                { number: '1', name: 'nSLEEP', type: 'input', dx: -4, dy: 2 },
                { number: '2', name: 'AOUT1', type: 'output', dx: 4, dy: -2 },
                { number: '4', name: 'AOUT2', type: 'output', dx: 4, dy: -1 },
                { number: '7', name: 'BOUT2', type: 'output', dx: 4, dy: 1 },
                { number: '5', name: 'BOUT1', type: 'output', dx: 4, dy: 2 },
              ],
            },
            {
              id: 'ina219_sensor',
              name: 'INA219 I2C Current/Power Monitor',
              nameTr: 'INA219 I2C Akım & Güç Sensörü',
              refPrefix: 'U',
              category: 'sensor',
              defaultRole: 'physical',
              symbol: 'ic_generic',
              defaultValue: 'INA219AIDR',
              unit: '',
              mpn: 'INA219AIDR',
              manufacturer: 'Texas Instruments',
              footprintId: 'SOIC_8',
              spicePrefix: 'X',
              spicePinOrder: ['1', '2', '3', '4', '5', '6', '7', '8'],
              license: 'CC-BY-SA-4.0',
              datasheet: 'TI_INA219.pdf',
              descriptionTr: '26 V yüksek taraf I2C şönt akım, gerilim ve güç ölçüm entegresi.',
              pins: [
                { number: '1', name: 'IN+', type: 'input', dx: -3, dy: -2 },
                { number: '2', name: 'IN-', type: 'input', dx: -3, dy: -1 },
                { number: '3', name: 'GND', type: 'power', dx: -3, dy: 2 },
                { number: '4', name: 'VS', type: 'power', dx: 3, dy: -2 },
                { number: '5', name: 'SCL', type: 'input', dx: 3, dy: -1 },
                { number: '6', name: 'SDA', type: 'passive', dx: 3, dy: 1 },
              ],
            },
            {
              id: 'xt30_power_conn',
              name: 'XT30 30A Battery Power Connector',
              nameTr: 'XT30 30A Batarya Güç Konnektörü',
              refPrefix: 'J',
              category: 'connector',
              defaultRole: 'physical',
              symbol: 'header2',
              defaultValue: 'XT30_30A',
              unit: '',
              mpn: 'XT30PW-M',
              manufacturer: 'AMASS',
              footprintId: 'XT30_2P_THT',
              spicePrefix: 'X',
              spicePinOrder: ['1', '2'],
              license: 'MIT',
              datasheet: 'AMASS_XT30PW.pdf',
              descriptionTr: '30 A sürekli akımlı ters takılma korumalı PCB güç konnektörü.',
              pins: [
                { number: '1', name: 'VBAT+', type: 'power', dx: 2, dy: -1 },
                { number: '2', name: 'GND', type: 'power', dx: 2, dy: 1 },
              ],
            },
          ],
        },
      },
      null,
      2
    ),
  },
  kicadSymCan: {
    filename: 'MCP2551_CAN.kicad_sym',
    labelTr: 'Örnek KiCad Sembol (.kicad_sym · MCP2551 CAN)',
    labelEn: 'Sample KiCad Symbol (.kicad_sym · MCP2551 CAN)',
    content: `(kicad_symbol_lib (version 20231120) (generator kicad_symbol_editor)
  (symbol "MCP2551_CAN" (in_bom yes) (on_board yes)
    (property "Reference" "U")
    (property "Value" "MCP2551-I/SN")
    (property "Footprint" "Package_SO:SOIC_8")
    (property "Datasheet" "Microchip_MCP2551.pdf")
    (property "Description" "High-Speed 1 Mbps CAN Bus Transceiver (SOIC-8)")
    (symbol "MCP2551_CAN_1_1"
      (pin input line (at -7.62 5.08 0) (length 2.54) (name "TXD") (number "1"))
      (pin output line (at -7.62 2.54 0) (length 2.54) (name "RXD") (number "4"))
      (pin power_in line (at -7.62 -2.54 0) (length 2.54) (name "VSS") (number "2"))
      (pin power_in line (at 7.62 5.08 180) (length 2.54) (name "VDD") (number "3"))
      (pin bidirectional line (at 7.62 2.54 180) (length 2.54) (name "CANH") (number "7"))
      (pin bidirectional line (at 7.62 0 180) (length 2.54) (name "CANL") (number "6"))
      (pin passive line (at 7.62 -2.54 180) (length 2.54) (name "RS") (number "8"))
    )
  )
)`,
  },
  kicadModSot89: {
    filename: 'SOT_89_Power.kicad_mod',
    labelTr: 'Örnek KiCad Footprint (.kicad_mod · SOT-89)',
    labelEn: 'Sample KiCad Footprint (.kicad_mod · SOT-89)',
    content: `(footprint "SOT_89_3_Power" (version 20240108) (layer "F.Cu")
  (descr "SOT-89 3-Pin SMD Power Transistor / LDO Footprint")
  (pad "1" smd rect (at -1.5 1.8) (size 0.8 1.5) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "2" smd rect (at 0 1.8) (size 0.8 1.5) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "3" smd rect (at 1.5 1.8) (size 0.8 1.5) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "2" smd rect (at 0 -1.35) (size 2.0 2.6) (layers "F.Cu" "F.Paste" "F.Mask"))
)`,
  },
};
