import type {
  ComponentDefinition,
  CopperLayer,
  FootprintDefinition,
  ProjectGraph,
  BoardStackup,
  SheetOrientation,
  SheetSize,
  SchematicSheet,
  SchematicSheetConfig,
} from './types';
import { EXTENDED_COMPONENTS, EXTENDED_FOOTPRINTS } from './libraryCatalog';
import {
  BASE_SUPPLIER_ENRICHMENT,
  PRO_SUPPLIER_COMPONENTS,
  PRO_SUPPLIER_FOOTPRINTS,
} from './librarySupplierCatalog';
import {
  getRegisteredCustomComponents,
  getRegisteredCustomFootprints,
  lookupCustomComponent,
  lookupCustomFootprint,
} from './libraryRegistry';

export const DEFAULT_SHEET_ID = 'sheet-1';

export const MM_TO_NM = 1_000_000;
export const mmToNm = (mm: number): number => Math.round(mm * MM_TO_NM);
export const nmToMm = (nm: number): number => nm / MM_TO_NM;

export const COPPER_LAYER_COLORS: Record<CopperLayer, string> = {
  'F.Cu': '#E6A444',
  'In1.Cu': '#10B981',
  'In2.Cu': '#A855F7',
  'In3.Cu': '#F59E0B',
  'In4.Cu': '#F43F5E',
  'In5.Cu': '#38BDF8',
  'In6.Cu': '#EC4899',
  'B.Cu': '#20B1C8',
};

export const COPPER_LAYER_LABELS: Record<CopperLayer, string> = {
  'F.Cu': 'F.Cu (Üst Bakır)',
  'In1.Cu': 'In1.Cu (İç Katman 1 / GND)',
  'In2.Cu': 'In2.Cu (İç Katman 2 / PWR)',
  'In3.Cu': 'In3.Cu (İç Katman 3 / Sinyal)',
  'In4.Cu': 'In4.Cu (İç Katman 4 / Güç)',
  'In5.Cu': 'In5.Cu (İç Katman 5 / Sinyal)',
  'In6.Cu': 'In6.Cu (İç Katman 6 / GND)',
  'B.Cu': 'B.Cu (Alt Bakır)',
};

export const COPPER_LAYER_SHORT: Record<CopperLayer, string> = {
  'F.Cu': 'F.Cu',
  'In1.Cu': 'In1',
  'In2.Cu': 'In2',
  'In3.Cu': 'In3',
  'In4.Cu': 'In4',
  'In5.Cu': 'In5',
  'In6.Cu': 'In6',
  'B.Cu': 'B.Cu',
};

export function getActiveCopperLayers(stackup: BoardStackup): CopperLayer[] {
  if (stackup.layers >= 8) {
    return ['F.Cu', 'In1.Cu', 'In2.Cu', 'In3.Cu', 'In4.Cu', 'In5.Cu', 'In6.Cu', 'B.Cu'];
  }
  if (stackup.layers >= 6) {
    return ['F.Cu', 'In1.Cu', 'In2.Cu', 'In3.Cu', 'In4.Cu', 'B.Cu'];
  }
  if (stackup.layers >= 4) {
    return ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu'];
  }
  return ['F.Cu', 'B.Cu'];
}

export interface SheetSpec {
  size: SheetSize;
  widthMm: number; // landscape width
  heightMm: number; // landscape height
  gridCols: number; // schematic grid units (1 unit = 24px)
  gridRows: number;
  zoneCols: number;
  zoneRows: number;
}

export const SHEET_SPECS: Record<SheetSize, SheetSpec> = {
  A4: { size: 'A4', widthMm: 297, heightMm: 210, gridCols: 36, gridRows: 24, zoneCols: 6, zoneRows: 4 },
  A3: { size: 'A3', widthMm: 420, heightMm: 297, gridCols: 50, gridRows: 34, zoneCols: 8, zoneRows: 6 },
  A2: { size: 'A2', widthMm: 594, heightMm: 420, gridCols: 70, gridRows: 48, zoneCols: 10, zoneRows: 8 },
  A1: { size: 'A1', widthMm: 841, heightMm: 594, gridCols: 96, gridRows: 66, zoneCols: 12, zoneRows: 8 },
};

export const DEFAULT_SHEET_CONFIG: SchematicSheetConfig = {
  size: 'A4',
  orientation: 'landscape',
  company: 'HendeseLab EDA · Circuit Studio',
  date: '2026-12-09',
};

export function getProjectSheets(project: ProjectGraph): SchematicSheet[] {
  if (project.sheets && project.sheets.length > 0) {
    return project.sheets;
  }
  const base = project.sheet ?? DEFAULT_SHEET_CONFIG;
  return [
    {
      id: DEFAULT_SHEET_ID,
      name: 'Ana Sayfa',
      ...base,
    },
  ];
}

export function getActiveSheet(project: ProjectGraph): SchematicSheet {
  const sheets = getProjectSheets(project);
  if (project.activeSheetId) {
    const found = sheets.find((s) => s.id === project.activeSheetId);
    if (found) return found;
  }
  return sheets[0];
}

export function getItemSheetId(item: { sheetId?: string }, fallbackId = DEFAULT_SHEET_ID): string {
  return item.sheetId || fallbackId;
}

export function getSheetDimensions(
  size: SheetSize,
  orientation: SheetOrientation
): {
  widthMm: number;
  heightMm: number;
  gridCols: number;
  gridRows: number;
  zoneCols: number;
  zoneRows: number;
} {
  const spec = SHEET_SPECS[size] ?? SHEET_SPECS.A4;
  if (orientation === 'portrait') {
    return {
      widthMm: spec.heightMm,
      heightMm: spec.widthMm,
      gridCols: spec.gridRows,
      gridRows: spec.gridCols,
      zoneCols: spec.zoneRows,
      zoneRows: spec.zoneCols,
    };
  }
  return {
    widthMm: spec.widthMm,
    heightMm: spec.heightMm,
    gridCols: spec.gridCols,
    gridRows: spec.gridRows,
    zoneCols: spec.zoneCols,
    zoneRows: spec.zoneRows,
  };
}

export const STACKUP_PRESETS: BoardStackup[] = [
  {
    name: 'Standart FR-4 (2 Katman, 1.6 mm)',
    material: 'FR-4 TG150',
    thicknessMm: 1.6,
    copperThicknessUm: 35,
    er: 4.4,
    tanDelta: 0.02,
    layers: 2,
    prepregHeightMm: 1.53,
    layerStack: [
      { id: 'l-fcu', name: 'F.Cu (Sinyal)', copperLayer: 'F.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#E6A444' },
      { id: 'l-core', name: 'FR-4 Çekirdek', role: 'dielectric', material: 'FR-4 TG150', thicknessMm: 1.53, er: 4.4, color: '#1E3A2F' },
      { id: 'l-bcu', name: 'B.Cu (GND / Sinyal)', copperLayer: 'B.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#20B1C8' },
    ],
  },
  {
    name: 'RF Rogers RO4350B (2 Katman, 0.508 mm)',
    material: 'Rogers RO4350B',
    thicknessMm: 0.508,
    copperThicknessUm: 35,
    er: 3.48,
    tanDelta: 0.0037,
    layers: 2,
    prepregHeightMm: 0.508,
    layerStack: [
      { id: 'r-fcu', name: 'F.Cu (RF 50Ω)', copperLayer: 'F.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#E6A444' },
      { id: 'r-core', name: 'RO4350B Dielektrik', role: 'dielectric', material: 'Rogers RO4350B', thicknessMm: 0.508, er: 3.48, color: '#334155' },
      { id: 'r-bcu', name: 'B.Cu (RF GND)', copperLayer: 'B.Cu', role: 'plane', material: '1 oz Cu', thicknessMm: 0.035, color: '#20B1C8' },
    ],
  },
  {
    name: '4 Katmanlı Yüksek Hız FR-4 (1.6 mm)',
    material: 'FR-4 High-Tg (JLC04161H-7628)',
    thicknessMm: 1.6,
    copperThicknessUm: 35,
    er: 4.3,
    tanDelta: 0.018,
    layers: 4,
    prepregHeightMm: 0.21,
    layerStack: [
      { id: '4-fcu', name: 'F.Cu (Sinyal / RF)', copperLayer: 'F.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#E6A444' },
      { id: '4-pp1', name: 'Prepreg 7628', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.21, er: 4.3, color: '#1E3A2F' },
      { id: '4-in1', name: 'In1.Cu (GND Düzlemi)', copperLayer: 'In1.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#10B981' },
      { id: '4-core', name: 'FR-4 Merkez Çekirdek', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 1.06, er: 4.4, color: '#142921' },
      { id: '4-in2', name: 'In2.Cu (Güç / Sinyal)', copperLayer: 'In2.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#A855F7' },
      { id: '4-pp2', name: 'Prepreg 7628', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.21, er: 4.3, color: '#1E3A2F' },
      { id: '4-bcu', name: 'B.Cu (Alt Sinyal)', copperLayer: 'B.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#20B1C8' },
    ],
  },
  {
    name: '6 Katmanlı RF/MCU FR-4 (1.6 mm)',
    material: 'FR-4 TG170 (6L Empedans Kontrollü)',
    thicknessMm: 1.6,
    copperThicknessUm: 35,
    er: 4.2,
    tanDelta: 0.016,
    layers: 6,
    prepregHeightMm: 0.18,
    layerStack: [
      { id: '6-fcu', name: 'F.Cu (Üst Sinyal)', copperLayer: 'F.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#E6A444' },
      { id: '6-pp1', name: 'Prepreg 2116', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.18, er: 4.2, color: '#1E3A2F' },
      { id: '6-in1', name: 'In1.Cu (GND Düzlemi 1)', copperLayer: 'In1.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#10B981' },
      { id: '6-c1', name: 'Çekirdek 1', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 0.36, er: 4.3, color: '#142921' },
      { id: '6-in2', name: 'In2.Cu (İç Sinyal / Stripline)', copperLayer: 'In2.Cu', role: 'signal', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#A855F7' },
      { id: '6-pp2', name: 'Orta Prepreg', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.36, er: 4.2, color: '#1E3A2F' },
      { id: '6-in3', name: 'In3.Cu (İç Sinyal / Diff)', copperLayer: 'In3.Cu', role: 'signal', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#F59E0B' },
      { id: '6-c2', name: 'Çekirdek 2', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 0.36, er: 4.3, color: '#142921' },
      { id: '6-in4', name: 'In4.Cu (Güç / GND 2)', copperLayer: 'In4.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#F43F5E' },
      { id: '6-pp3', name: 'Prepreg 2116', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.18, er: 4.2, color: '#1E3A2F' },
      { id: '6-bcu', name: 'B.Cu (Alt Sinyal)', copperLayer: 'B.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#20B1C8' },
    ],
  },
  {
    name: '8 Katmanlı Yüksek Hız / HDI FR-4 (1.6 mm)',
    material: 'FR-4 TG170 (8L Empedans Kontrollü)',
    thicknessMm: 1.6,
    copperThicknessUm: 35,
    er: 4.1,
    tanDelta: 0.015,
    layers: 8,
    prepregHeightMm: 0.14,
    layerStack: [
      { id: '8-fcu', name: 'F.Cu (Üst Sinyal / RF)', copperLayer: 'F.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#E6A444' },
      { id: '8-pp1', name: 'Prepreg 1080', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.14, er: 4.1, color: '#1E3A2F' },
      { id: '8-in1', name: 'In1.Cu (GND Düzlemi 1)', copperLayer: 'In1.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#10B981' },
      { id: '8-c1', name: 'Çekirdek 1', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 0.22, er: 4.2, color: '#142921' },
      { id: '8-in2', name: 'In2.Cu (İç Sinyal 1 / Diff)', copperLayer: 'In2.Cu', role: 'signal', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#A855F7' },
      { id: '8-pp2', name: 'Prepreg 2116', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.22, er: 4.1, color: '#1E3A2F' },
      { id: '8-in3', name: 'In3.Cu (Güç Düzlemi 3V3)', copperLayer: 'In3.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#F59E0B' },
      { id: '8-c2', name: 'Merkez Çekirdek', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 0.28, er: 4.2, color: '#142921' },
      { id: '8-in4', name: 'In4.Cu (GND Düzlemi 2)', copperLayer: 'In4.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#F43F5E' },
      { id: '8-pp3', name: 'Prepreg 2116', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.22, er: 4.1, color: '#1E3A2F' },
      { id: '8-in5', name: 'In5.Cu (İç Sinyal 2 / Bus)', copperLayer: 'In5.Cu', role: 'signal', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#38BDF8' },
      { id: '8-c3', name: 'Çekirdek 3', role: 'dielectric', material: 'FR-4 Core', thicknessMm: 0.22, er: 4.2, color: '#142921' },
      { id: '8-in6', name: 'In6.Cu (GND Düzlemi 3)', copperLayer: 'In6.Cu', role: 'plane', material: '0.5 oz Cu', thicknessMm: 0.0175, color: '#EC4899' },
      { id: '8-pp4', name: 'Prepreg 1080', role: 'dielectric', material: 'FR-4 Prepreg', thicknessMm: 0.14, er: 4.1, color: '#1E3A2F' },
      { id: '8-bcu', name: 'B.Cu (Alt Sinyal)', copperLayer: 'B.Cu', role: 'signal', material: '1 oz Cu', thicknessMm: 0.035, color: '#20B1C8' },
    ],
  },
];

/** IPC-7351 nominal courtyard excess around the outermost pad edge */
const COURTYARD_EXCESS_MM = 0.25;

/**
 * Grows a declared courtyard so it always encloses every pad plus the IPC excess;
 * a courtyard smaller than its own pads lets neighbouring parts short together.
 */
export function normalizeCourtyard(def: FootprintDefinition): FootprintDefinition {
  let halfW = 0;
  let halfH = 0;
  for (const p of def.pads) {
    halfW = Math.max(halfW, Math.abs(p.xMm) + p.widthMm / 2);
    halfH = Math.max(halfH, Math.abs(p.yMm) + p.heightMm / 2);
  }
  const grow = (declared: number, half: number) =>
    declared >= half * 2 - 1e-6 ? declared : Number(((half + COURTYARD_EXCESS_MM) * 2).toFixed(3));
  const courtyardW = grow(def.courtyardW, halfW);
  const courtyardH = grow(def.courtyardH, halfH);
  if (courtyardW === def.courtyardW && courtyardH === def.courtyardH) return def;
  return { ...def, courtyardW, courtyardH };
}

const RAW_FOOTPRINTS: Record<string, FootprintDefinition> = {
  R_0805: {
    id: 'R_0805',
    name: 'Resistor_SMD:R_0805_2012Metric',
    packageType: 'SMD',
    courtyardW: 3.4,
    courtyardH: 1.8,
    pads: [
      { pinNumber: '1', xMm: -0.95, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0.95, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  C_0805: {
    id: 'C_0805',
    name: 'Capacitor_SMD:C_0805_2012Metric',
    packageType: 'SMD',
    courtyardW: 3.4,
    courtyardH: 1.8,
    pads: [
      { pinNumber: '1', xMm: -0.95, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0.95, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  L_1210: {
    id: 'L_1210',
    name: 'Inductor_SMD:L_1210_3225Metric',
    packageType: 'SMD',
    courtyardW: 4.4,
    courtyardH: 3.1,
    pads: [
      { pinNumber: '1', xMm: -1.45, yMm: 0, widthMm: 1.1, heightMm: 2.5, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 1.45, yMm: 0, widthMm: 1.1, heightMm: 2.5, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  PinHeader_1x02: {
    id: 'PinHeader_1x02',
    name: 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm',
    packageType: 'THT',
    courtyardW: 3.2,
    courtyardH: 5.8,
    pads: [
      { pinNumber: '1', xMm: 0, yMm: -1.27, widthMm: 1.7, heightMm: 1.7, shape: 'rect', drillMm: 1.0, layer: 'All' },
      { pinNumber: '2', xMm: 0, yMm: 1.27, widthMm: 1.7, heightMm: 1.7, shape: 'round', drillMm: 1.0, layer: 'All' },
    ],
  },
  SMA_Edge: {
    id: 'SMA_Edge',
    name: 'Connector_Coaxial:SMA_Amphenol_132289_EdgeMount',
    packageType: 'RF-EDGE',
    courtyardW: 6.0,
    courtyardH: 10.5,
    edgeOverhang: true,
    description:
      'Edge-launch 50 Ω SMA: centre pad on the component side, ground legs soldered on both sides. Mates towards −X.',
    pads: [
      { pinNumber: '1', xMm: 0, yMm: 0, widthMm: 5.08, heightMm: 1.5, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0, yMm: -4.25, widthMm: 5.08, heightMm: 1.5, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0, yMm: 4.25, widthMm: 5.08, heightMm: 1.5, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0, yMm: -4.25, widthMm: 5.08, heightMm: 1.5, shape: 'rect', drillMm: 0, layer: 'B.Cu' },
      { pinNumber: '2', xMm: 0, yMm: 4.25, widthMm: 5.08, heightMm: 1.5, shape: 'rect', drillMm: 0, layer: 'B.Cu' },
    ],
  },
  R_0603: {
    id: 'R_0603',
    name: 'Resistor_SMD:R_0603_1608Metric',
    packageType: 'SMD',
    courtyardW: 2.8,
    courtyardH: 1.4,
    pads: [
      { pinNumber: '1', xMm: -0.8, yMm: 0, widthMm: 0.85, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0.8, yMm: 0, widthMm: 0.85, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  C_0603: {
    id: 'C_0603',
    name: 'Capacitor_SMD:C_0603_1608Metric',
    packageType: 'SMD',
    courtyardW: 2.8,
    courtyardH: 1.4,
    pads: [
      { pinNumber: '1', xMm: -0.8, yMm: 0, widthMm: 0.85, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 0.8, yMm: 0, widthMm: 0.85, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  SOD_123: {
    id: 'SOD_123',
    name: 'Diode_SMD:D_SOD-123',
    packageType: 'SMD',
    courtyardW: 4.5,
    courtyardH: 2.2,
    pads: [
      { pinNumber: '1', xMm: -1.65, yMm: 0, widthMm: 0.95, heightMm: 1.25, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 1.65, yMm: 0, widthMm: 0.95, heightMm: 1.25, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  LED_0805: {
    id: 'LED_0805',
    name: 'LED_SMD:LED_0805_2012Metric',
    packageType: 'SMD',
    courtyardW: 3.4,
    courtyardH: 1.8,
    pads: [
      { pinNumber: '1', xMm: -1.0, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 1.0, yMm: 0, widthMm: 1.0, heightMm: 1.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  SOT_23_3: {
    id: 'SOT_23_3',
    name: 'Package_TO_SOT_SMD:SOT-23',
    packageType: 'SMD',
    courtyardW: 3.7,
    courtyardH: 3.4,
    pads: [
      { pinNumber: '1', xMm: -1.1, yMm: -0.95, widthMm: 1.0, heightMm: 0.65, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: -1.1, yMm: 0.95, widthMm: 1.0, heightMm: 0.65, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '3', xMm: 1.1, yMm: 0, widthMm: 1.0, heightMm: 0.65, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  SOT_223: {
    id: 'SOT_223',
    name: 'Package_TO_SOT_SMD:SOT-223-3_TabPin2',
    packageType: 'SMD',
    courtyardW: 8.2,
    courtyardH: 7.4,
    pads: [
      { pinNumber: '1', xMm: -3.15, yMm: -2.3, widthMm: 2.0, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: -3.15, yMm: 0, widthMm: 2.0, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '3', xMm: -3.15, yMm: 2.3, widthMm: 2.0, heightMm: 0.95, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 3.15, yMm: 0, widthMm: 2.0, heightMm: 3.3, shape: 'rect', drillMm: 0, layer: 'F.Cu' }, // tab = pin 2
    ],
  },
  XTAL_3225: {
    id: 'XTAL_3225',
    name: 'Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm',
    packageType: 'SMD',
    courtyardW: 4.2,
    courtyardH: 3.5,
    pads: [
      { pinNumber: '1', xMm: -1.1, yMm: 0.85, widthMm: 1.2, heightMm: 1.0, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: 1.1, yMm: 0.85, widthMm: 1.2, heightMm: 1.0, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '3', xMm: 1.1, yMm: -0.85, widthMm: 1.2, heightMm: 1.0, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '4', xMm: -1.1, yMm: -0.85, widthMm: 1.2, heightMm: 1.0, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  SW_TACT_6mm: {
    id: 'SW_TACT_6mm',
    name: 'Button_Switch_THT:SW_PUSH_6mm',
    packageType: 'THT',
    courtyardW: 8.2,
    courtyardH: 7.2,
    pads: [
      { pinNumber: '1', xMm: -3.25, yMm: -2.25, widthMm: 1.8, heightMm: 1.8, shape: 'round', drillMm: 1.0, layer: 'All' },
      { pinNumber: '1', xMm: 3.25, yMm: -2.25, widthMm: 1.8, heightMm: 1.8, shape: 'round', drillMm: 1.0, layer: 'All' }, // same internal strip as the pad beside it
      { pinNumber: '2', xMm: -3.25, yMm: 2.25, widthMm: 1.8, heightMm: 1.8, shape: 'round', drillMm: 1.0, layer: 'All' },
      { pinNumber: '2', xMm: 3.25, yMm: 2.25, widthMm: 1.8, heightMm: 1.8, shape: 'round', drillMm: 1.0, layer: 'All' },
    ],
  },
  SOIC_8: {
    id: 'SOIC_8',
    name: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
    packageType: 'SMD',
    courtyardW: 6.4,
    courtyardH: 5.6,
    pads: [
      { pinNumber: '1', xMm: -2.4, yMm: -1.905, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '2', xMm: -2.4, yMm: -0.635, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '3', xMm: -2.4, yMm: 0.635, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '4', xMm: -2.4, yMm: 1.905, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '5', xMm: 2.4, yMm: 1.905, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '6', xMm: 2.4, yMm: 0.635, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '7', xMm: 2.4, yMm: -0.635, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
      { pinNumber: '8', xMm: 2.4, yMm: -1.905, widthMm: 1.5, heightMm: 0.6, shape: 'rect', drillMm: 0, layer: 'F.Cu' },
    ],
  },
  ...EXTENDED_FOOTPRINTS,
  ...PRO_SUPPLIER_FOOTPRINTS,
};

export const FOOTPRINT_LIBRARY: Record<string, FootprintDefinition> = Object.fromEntries(
  Object.entries(RAW_FOOTPRINTS).map(([id, def]) => [id, normalizeCourtyard(def)])
);

const BASE_AND_SUPPLIER_COMPONENTS: ComponentDefinition[] = [
  {
    id: 'resistor',
    name: 'Resistor',
    nameTr: 'Direnç (SMD 0805)',
    refPrefix: 'R',
    category: 'passive',
    defaultRole: 'physical',
    symbol: 'resistor',
    defaultValue: '1k',
    unit: 'Ω',
    mpn: 'RC0805FR-071KL',
    manufacturer: 'YAGEO',
    footprintId: 'R_0805',
    spicePrefix: 'R',
    spicePinOrder: ['1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'YAGEO_RC0805_Rev12.pdf',
    descriptionTr: 'Hassas kalın film SMD direnç, %1 tolerans, 0.125 W.',
    pins: [
      { number: '1', name: 'P1', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'P2', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'capacitor',
    name: 'Capacitor',
    nameTr: 'Kapasitör (SMD 0805)',
    refPrefix: 'C',
    category: 'passive',
    defaultRole: 'physical',
    symbol: 'capacitor',
    defaultValue: '100n',
    unit: 'F',
    mpn: 'GRM21BR71H104KA01L',
    manufacturer: 'Murata',
    footprintId: 'C_0805',
    spicePrefix: 'C',
    spicePinOrder: ['1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'Murata_GRM21_X7R.pdf',
    descriptionTr: 'Çok katmanlı seramik kapasitör (MLCC), X7R dielektrik, 50 V.',
    pins: [
      { number: '1', name: 'P1', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'P2', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'inductor',
    name: 'Inductor',
    nameTr: 'İndüktör (SMD 1210)',
    refPrefix: 'L',
    category: 'passive',
    defaultRole: 'physical',
    symbol: 'inductor',
    defaultValue: '10u',
    unit: 'H',
    mpn: 'NLCV32T-100K-EF',
    manufacturer: 'TDK',
    footprintId: 'L_1210',
    spicePrefix: 'L',
    spicePinOrder: ['1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'TDK_NLCV32_Series.pdf',
    descriptionTr: 'Yüksek Q değerli RF / filtre uygulamalarına uygun sargılı indüktör.',
    pins: [
      { number: '1', name: 'P1', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'P2', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'header2',
    name: 'Pin Header 1x2',
    nameTr: '2 Pin Konnektör (2.54 mm)',
    refPrefix: 'J',
    category: 'connector',
    defaultRole: 'physical',
    symbol: 'header2',
    defaultValue: 'Conn_1x02',
    unit: '',
    mpn: '61300211121',
    manufacturer: 'Würth Elektronik',
    footprintId: 'PinHeader_1x02',
    spicePrefix: 'X',
    spicePinOrder: ['1', '2'],
    license: 'MIT',
    datasheet: 'WE_6130xx11121.pdf',
    descriptionTr: 'Fiziksel giriş/çıkış test başlığı; simülasyonda net bağlantısını korur.',
    pins: [
      { number: '1', name: 'SIG', type: 'passive', dx: 2, dy: -1 },
      { number: '2', name: 'GND', type: 'power', dx: 2, dy: 1 },
    ],
  },
  {
    id: 'sma',
    name: 'SMA Edge Connector',
    nameTr: 'SMA 50 Ω RF Konnektör',
    refPrefix: 'J',
    category: 'connector',
    defaultRole: 'physical',
    symbol: 'sma',
    defaultValue: '50Ω SMA',
    unit: 'Ω',
    mpn: '132289',
    manufacturer: 'Amphenol RF',
    footprintId: 'SMA_Edge',
    spicePrefix: 'X',
    spicePinOrder: ['1', '2'],
    license: 'MIT',
    datasheet: 'Amphenol_132289_SMA.pdf',
    descriptionTr: '50 Ω kenar montajlı koaksiyel RF konnektör (DC – 18 GHz).',
    pins: [
      { number: '1', name: 'RF', type: 'rf', dx: 2, dy: 0 },
      { number: '2', name: 'SHLD', type: 'power', dx: 0, dy: 2 },
    ],
  },
  {
    id: 'opamp',
    name: 'Precision Op-Amp',
    nameTr: 'Op-Amp (SOIC-8)',
    refPrefix: 'U',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'opamp',
    defaultValue: 'OPA2134',
    unit: '',
    mpn: 'OPA2134UA',
    manufacturer: 'Texas Instruments',
    footprintId: 'SOIC_8',
    spicePrefix: 'X',
    spicePinOrder: ['3', '2', '8', '4', '1'],
    license: 'Vendor-Model-Notice',
    datasheet: 'TI_OPA2134.pdf',
    descriptionTr: 'Düşük gürültülü FET girişli işlemsel yükselteç.',
    pins: [
      // Amplifier A of the standard dual pinout (OPA2134, TL072, LM358 …)
      { number: '3', name: 'IN+', type: 'input', dx: -2, dy: -1 },
      { number: '2', name: 'IN-', type: 'input', dx: -2, dy: 1 },
      { number: '4', name: 'GND', type: 'power', dx: 0, dy: 2 },
      { number: '8', name: 'V+', type: 'power', dx: 0, dy: -2 },
      { number: '1', name: 'OUT', type: 'output', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'vac',
    name: 'AC/Step Voltage Source',
    nameTr: 'AC / Darbe Gerilim Kaynağı',
    refPrefix: 'V',
    category: 'source',
    defaultRole: 'simulation-only',
    symbol: 'vac',
    defaultValue: '1V AC',
    unit: 'V',
    mpn: 'SIM-ONLY',
    manufacturer: 'HendeseLab Sim',
    footprintId: null,
    spicePrefix: 'V',
    spicePinOrder: ['1', '2'],
    license: 'BSD-3-Clause',
    datasheet: 'Internal SPICE Stimulus',
    descriptionTr: 'Yalnızca simülasyon elemanı: fiziksel PCB ve BOM listesine aktarılmaz.',
    pins: [
      { number: '1', name: '+', type: 'output', dx: 0, dy: -2 },
      { number: '2', name: '-', type: 'power', dx: 0, dy: 2 },
    ],
  },
  {
    id: 'probe',
    name: 'Voltage Probe',
    nameTr: 'Gerilim Probu (V_OUT)',
    refPrefix: 'PRB',
    category: 'probe',
    defaultRole: 'simulation-only',
    symbol: 'probe',
    defaultValue: 'V(out)',
    unit: 'V',
    mpn: 'SIM-ONLY',
    manufacturer: 'HendeseLab Sim',
    footprintId: null,
    spicePrefix: 'P',
    spicePinOrder: ['1'],
    license: 'BSD-3-Clause',
    datasheet: 'Internal Measurement Probe',
    descriptionTr: 'AC Bode ve Transient çıkış gözlem noktası; fiziksel PCB’ye dahil edilmez.',
    pins: [{ number: '1', name: 'IN', type: 'input', dx: -1, dy: 0 }],
  },
  {
    id: 'diode',
    name: 'Schottky Diode',
    nameTr: 'Schottky Diyot (SOD-123)',
    refPrefix: 'D',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'diode',
    defaultValue: '1N5819W',
    unit: 'V',
    mpn: '1N5819W-7-F',
    manufacturer: 'Diodes Inc.',
    footprintId: 'SOD_123',
    spicePrefix: 'D',
    spicePinOrder: ['1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'Diodes_1N5819W.pdf',
    descriptionTr: '40 V / 1 A düşük iletim gerilimli (Vf ≈ 0.45 V) SMD Schottky koruma diyodu.',
    pins: [
      { number: '1', name: 'A', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'K', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'led',
    name: 'SMD LED (0805)',
    nameTr: 'Durum LED (SMD 0805)',
    refPrefix: 'D',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'led',
    defaultValue: 'LED_GREEN',
    unit: 'V',
    mpn: '150080GS75000',
    manufacturer: 'Würth Elektronik',
    footprintId: 'LED_0805',
    spicePrefix: 'D',
    spicePinOrder: ['1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'WE_WL-SMCW_0805.pdf',
    descriptionTr: '525 nm yeşil SMD 0805 gösterge LED (Vf = 2.1 V, If = 20 mA).',
    pins: [
      { number: '1', name: 'A', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'K', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'nmos',
    name: 'N-Channel MOSFET',
    nameTr: 'N-Kanal MOSFET (SOT-23)',
    refPrefix: 'Q',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'nmos',
    defaultValue: '2N7002',
    unit: '',
    mpn: '2N7002K-T1-GE3',
    manufacturer: 'Vishay',
    footprintId: 'SOT_23_3',
    spicePrefix: 'M',
    spicePinOrder: ['3', '1', '2'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'Vishay_2N7002K.pdf',
    descriptionTr: '60 V / 300 mA lojik seviye anahtarlama N-MOSFET (Gate/Source/Drain).',
    pins: [
      { number: '1', name: 'G', type: 'input', dx: -2, dy: 0 },
      { number: '2', name: 'S', type: 'passive', dx: 1, dy: 2 },
      { number: '3', name: 'D', type: 'passive', dx: 1, dy: -2 },
    ],
  },
  {
    id: 'ldo',
    name: '3.3V LDO Regulator',
    nameTr: '3.3V LDO Regülatör (SOT-223)',
    refPrefix: 'U',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'ldo',
    defaultValue: 'AMS1117-3.3',
    unit: 'V',
    mpn: 'AMS1117-3.3',
    manufacturer: 'Advanced Monolithic',
    footprintId: 'SOT_223',
    spicePrefix: 'X',
    spicePinOrder: ['3', '2', '1'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'AMS1117_Series.pdf',
    descriptionTr: '1 A sabit 3.3 V lineer düşük düşümlü (LDO) gerilim regülatörü.',
    pins: [
      { number: '3', name: 'VIN', type: 'power', dx: -3, dy: -1 },
      { number: '2', name: 'VOUT', type: 'power', dx: 3, dy: -1 },
      { number: '1', name: 'GND', type: 'power', dx: 0, dy: 2 },
    ],
  },
  {
    id: 'ic8',
    name: '8-Pin MCU / Timer IC',
    nameTr: '8 Pin MCU / Zamanlayıcı (SOIC-8)',
    refPrefix: 'U',
    category: 'semiconductor',
    defaultRole: 'physical',
    symbol: 'ic8',
    defaultValue: 'ATtiny85',
    unit: '',
    mpn: 'ATTINY85-20SU',
    manufacturer: 'Microchip',
    footprintId: 'SOIC_8',
    spicePrefix: 'X',
    spicePinOrder: ['1', '2', '3', '4', '5', '6', '7', '8'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'Microchip_ATtiny85.pdf',
    descriptionTr: '8-bit AVR mikrodenetleyici (8 KB Flash, SPI/I2C/ADC, SOIC-8).',
    pins: [
      { number: '1', name: 'RST', type: 'input', dx: -3, dy: -2 },
      { number: '2', name: 'PB3', type: 'passive', dx: -3, dy: -1 },
      { number: '3', name: 'PB4', type: 'passive', dx: -3, dy: 1 },
      { number: '4', name: 'GND', type: 'power', dx: -3, dy: 2 },
      { number: '5', name: 'MOSI', type: 'passive', dx: 3, dy: 2 },
      { number: '6', name: 'MISO', type: 'passive', dx: 3, dy: 1 },
      { number: '7', name: 'SCK', type: 'input', dx: 3, dy: -1 },
      { number: '8', name: 'VCC', type: 'power', dx: 3, dy: -2 },
    ],
  },
  {
    id: 'crystal',
    name: 'Quartz Crystal (16 MHz)',
    nameTr: 'Kuvars Kristal (16 MHz SMD)',
    refPrefix: 'Y',
    category: 'passive',
    defaultRole: 'physical',
    symbol: 'crystal',
    defaultValue: '16MHz',
    unit: 'Hz',
    mpn: 'ABM8G-16.000MHZ-B4Y-T',
    manufacturer: 'Abracon',
    footprintId: 'XTAL_3225',
    spicePrefix: 'X',
    spicePinOrder: ['1', '3'],
    license: 'CC-BY-SA-4.0',
    datasheet: 'Abracon_ABM8G_3225.pdf',
    descriptionTr: '16 MHz ±10 ppm, 18 pF yük kapasiteli SMD 3225 kristal rezonatör.',
    pins: [
      { number: '1', name: 'X1', type: 'passive', dx: -2, dy: 0 },
      { number: '3', name: 'X2', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'switch',
    name: 'Tactile Switch (6x6mm)',
    nameTr: 'Taktil Buton (6x6 mm THT)',
    refPrefix: 'SW',
    category: 'connector',
    defaultRole: 'physical',
    symbol: 'switch',
    defaultValue: 'SW_PUSH',
    unit: '',
    mpn: '430182043816',
    manufacturer: 'Würth Elektronik',
    footprintId: 'SW_TACT_6mm',
    spicePrefix: 'S',
    spicePinOrder: ['1', '2'],
    license: 'MIT',
    datasheet: 'WE_WS-TASV_6mm.pdf',
    descriptionTr: 'Anlık basmalı reset/kullanıcı butonu (SPST, 50 mA / 12 V).',
    pins: [
      { number: '1', name: 'A', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: 'B', type: 'passive', dx: 2, dy: 0 },
    ],
  },
  {
    id: 'vcc_3v3',
    name: '+3V3 Power Rail',
    nameTr: '+3V3 Güç Portu (Global)',
    refPrefix: 'PWR',
    category: 'power',
    defaultRole: 'simulation-only',
    symbol: 'vcc',
    defaultValue: '+3V3',
    unit: 'V',
    mpn: 'NET-REF',
    manufacturer: 'HendeseLab Core',
    footprintId: null,
    spicePrefix: 'V',
    spicePinOrder: ['1'],
    license: 'MIT',
    datasheet: 'Global Power Port +3V3',
    descriptionTr: 'Tüm sayfalar arasında +3V3 güç hattını otomatik bağlayan global güç sembolü.',
    pins: [{ number: '1', name: '+3V3', type: 'power', dx: 0, dy: 1 }],
  },
  {
    id: 'vcc_5v',
    name: '+5V Power Rail',
    nameTr: '+5V Güç Portu (Global)',
    refPrefix: 'PWR',
    category: 'power',
    defaultRole: 'simulation-only',
    symbol: 'vcc',
    defaultValue: '+5V',
    unit: 'V',
    mpn: 'NET-REF',
    manufacturer: 'HendeseLab Core',
    footprintId: null,
    spicePrefix: 'V',
    spicePinOrder: ['1'],
    license: 'MIT',
    datasheet: 'Global Power Port +5V',
    descriptionTr: 'Tüm sayfalar arasında +5V güç hattını otomatik bağlayan global güç sembolü.',
    pins: [{ number: '1', name: '+5V', type: 'power', dx: 0, dy: 1 }],
  },
  {
    id: 'gnd',
    name: 'Ground Reference',
    nameTr: 'Toprak Referansı (GND)',
    refPrefix: 'GND',
    category: 'power',
    defaultRole: 'simulation-only',
    symbol: 'gnd',
    defaultValue: '0V',
    unit: 'V',
    mpn: 'NET-REF',
    manufacturer: 'HendeseLab Core',
    footprintId: null,
    spicePrefix: '0',
    spicePinOrder: ['1'],
    license: 'MIT',
    datasheet: 'Node 0 Reference',
    descriptionTr: 'SPICE düğüm 0 referansı ve şematik GND sembolü.',
    pins: [{ number: '1', name: 'GND', type: 'power', dx: 0, dy: -1 }],
  },
  ...EXTENDED_COMPONENTS,
  ...PRO_SUPPLIER_COMPONENTS,
];

export const COMPONENT_LIBRARY: ComponentDefinition[] = BASE_AND_SUPPLIER_COMPONENTS.map((comp) => {
  const enrich = BASE_SUPPLIER_ENRICHMENT[comp.id];
  if (!enrich) return comp;
  return {
    ...comp,
    specs: comp.specs ?? enrich.specs,
    jlcpcbClass: comp.jlcpcbClass ?? enrich.jlcpcbClass,
    supplierCodes: { ...enrich.supplierCodes, ...comp.supplierCodes },
  };
});

export function getAllComponents(): ComponentDefinition[] {
  const custom = getRegisteredCustomComponents();
  if (custom.length === 0) return COMPONENT_LIBRARY;
  const seen = new Set<string>();
  const merged: ComponentDefinition[] = [];
  for (const c of custom) {
    seen.add(c.id);
    merged.push(c);
  }
  for (const c of COMPONENT_LIBRARY) {
    if (!seen.has(c.id)) merged.push(c);
  }
  return merged;
}

export function getAllFootprints(
  projectCustomFootprints?: Record<string, FootprintDefinition>
): Record<string, FootprintDefinition> {
  return {
    ...FOOTPRINT_LIBRARY,
    ...getRegisteredCustomFootprints(),
    ...(projectCustomFootprints ?? {}),
  };
}

export function getFootprintDef(
  id: string,
  projectCustomFootprints?: Record<string, FootprintDefinition>
): FootprintDefinition | undefined {
  return projectCustomFootprints?.[id] ?? lookupCustomFootprint(id) ?? FOOTPRINT_LIBRARY[id];
}

export function getComponentDef(id: string): ComponentDefinition {
  return (
    lookupCustomComponent(id) ??
    COMPONENT_LIBRARY.find((item) => item.id === id) ??
    COMPONENT_LIBRARY[0]
  );
}

export function createRcReferenceProject(): ProjectGraph {
  const now = '2026-12-09T14:00:00Z';
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: 'hleda-proj-rc-lpf-001',
    revision: 1,
    name: 'RC_Alcak_Geciren_Filtre',
    description:
      'HLEDA-DOC-001 FR-04 referans devresi: 1 kΩ, 100 nF birinci dereceden RC alçak geçiren filtre (fc = 1591.55 Hz).',
    updatedAt: now,
    components: [
      {
        uuid: 'cmp-j1',
        refdes: 'J1',
        definitionId: 'header2',
        value: 'IN_HDR',
        x: 5,
        y: 9,
        rotation: 0,
        role: 'physical',
        footprintId: 'PinHeader_1x02',
        mpn: '61300211121',
      },
      {
        uuid: 'cmp-v1',
        refdes: 'V1',
        definitionId: 'vac',
        value: '1',
        x: 10,
        y: 11,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-r1',
        refdes: 'R1',
        definitionId: 'resistor',
        value: '1k',
        x: 16,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'R_0805',
        mpn: 'RC0805FR-071KL',
      },
      {
        uuid: 'cmp-c1',
        refdes: 'C1',
        definitionId: 'capacitor',
        value: '100n',
        x: 21,
        y: 11,
        rotation: 90,
        role: 'physical',
        footprintId: 'C_0805',
        mpn: 'GRM21BR71H104KA01L',
      },
      {
        uuid: 'cmp-j2',
        refdes: 'J2',
        definitionId: 'header2',
        value: 'OUT_HDR',
        x: 27,
        y: 9,
        rotation: 0,
        mirrored: true,
        role: 'physical',
        footprintId: 'PinHeader_1x02',
        mpn: '61300211121',
      },
      {
        uuid: 'cmp-prb1',
        refdes: 'PRB1',
        definitionId: 'probe',
        value: 'V(out)',
        x: 25,
        y: 5,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-gnd1',
        refdes: 'GND1',
        definitionId: 'gnd',
        value: '0V',
        x: 16,
        y: 16,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'NET-REF',
      },
    ],
    wires: [
      {
        uuid: 'wire-vin-1',
        netName: 'VIN',
        points: [
          { x: 7, y: 8 },
          { x: 10, y: 8 },
          { x: 14, y: 8 },
        ],
      },
      {
        uuid: 'wire-vin-v1',
        netName: 'VIN',
        points: [
          { x: 10, y: 9 },
          { x: 10, y: 8 },
        ],
      },
      {
        uuid: 'wire-vout-1',
        netName: 'VOUT',
        points: [
          { x: 18, y: 8 },
          { x: 21, y: 8 },
          { x: 21, y: 9 },
        ],
      },
      {
        uuid: 'wire-vout-2',
        netName: 'VOUT',
        points: [
          { x: 21, y: 8 },
          { x: 25, y: 8 },
        ],
      },
      {
        uuid: 'wire-vout-probe',
        netName: 'VOUT',
        points: [
          { x: 21, y: 8 },
          { x: 21, y: 5 },
          { x: 24, y: 5 },
        ],
      },
      {
        uuid: 'wire-gnd-1',
        netName: 'GND',
        points: [
          { x: 7, y: 10 },
          { x: 7, y: 15 },
          { x: 10, y: 15 },
          { x: 16, y: 15 },
          { x: 21, y: 15 },
          { x: 21, y: 13 },
        ],
      },
      {
        uuid: 'wire-gnd-v1',
        netName: 'GND',
        points: [
          { x: 10, y: 13 },
          { x: 10, y: 15 },
        ],
      },
      {
        uuid: 'wire-gnd-j2',
        netName: 'GND',
        points: [
          { x: 25, y: 10 },
          { x: 25, y: 15 },
          { x: 21, y: 15 },
        ],
      },
    ],
    pcb: {
      widthNm: mmToNm(52),
      heightNm: mmToNm(34),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup: STACKUP_PRESETS[0],
      footprints: [
        {
          uuid: 'cmp-j1',
          refdes: 'J1',
          value: 'IN_HDR',
          footprintId: 'PinHeader_1x02',
          xNm: mmToNm(8),
          yNm: mmToNm(17),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-r1',
          refdes: 'R1',
          value: '1k',
          footprintId: 'R_0805',
          xNm: mmToNm(21),
          yNm: mmToNm(15.73),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-c1',
          refdes: 'C1',
          value: '100n',
          footprintId: 'C_0805',
          xNm: mmToNm(32),
          yNm: mmToNm(19),
          rotation: 90,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-j2',
          refdes: 'J2',
          value: 'OUT_HDR',
          footprintId: 'PinHeader_1x02',
          xNm: mmToNm(44),
          yNm: mmToNm(17),
          rotation: 180,
          layer: 'F.Cu',
        },
      ],
      tracks: [
        {
          uuid: 'trk-vin',
          netName: 'VIN',
          layer: 'F.Cu',
          widthNm: mmToNm(0.5),
          points: [
            { xNm: mmToNm(8), yNm: mmToNm(15.73) },
            { xNm: mmToNm(20.05), yNm: mmToNm(15.73) },
          ],
        },
        {
          uuid: 'trk-vout-1',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(0.5),
          points: [
            { xNm: mmToNm(21.95), yNm: mmToNm(15.73) },
            { xNm: mmToNm(32), yNm: mmToNm(15.73) },
            { xNm: mmToNm(32), yNm: mmToNm(18.05) },
          ],
        },
        {
          uuid: 'trk-vout-2',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(0.5),
          points: [
            { xNm: mmToNm(32), yNm: mmToNm(18.05) },
            { xNm: mmToNm(44), yNm: mmToNm(18.27) },
          ],
        },
        {
          uuid: 'trk-gnd-1',
          netName: 'GND',
          layer: 'B.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(8), yNm: mmToNm(18.27) },
            { xNm: mmToNm(8), yNm: mmToNm(24) },
            { xNm: mmToNm(32), yNm: mmToNm(24) },
            { xNm: mmToNm(32), yNm: mmToNm(21.8) },
          ],
        },
        {
          uuid: 'trk-gnd-2',
          netName: 'GND',
          layer: 'B.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(32), yNm: mmToNm(24) },
            { xNm: mmToNm(47.5), yNm: mmToNm(24) },
            { xNm: mmToNm(47.5), yNm: mmToNm(15.73) },
            { xNm: mmToNm(44), yNm: mmToNm(15.73) },
          ],
        },
        {
          uuid: 'trk-gnd-c1-fcu',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(32), yNm: mmToNm(19.95) },
            { xNm: mmToNm(32), yNm: mmToNm(21.8) },
          ],
        },
      ],
      vias: [
        {
          uuid: 'via-gnd-c1',
          netName: 'GND',
          xNm: mmToNm(32),
          yNm: mmToNm(21.8),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
      ],
    },
    auditLog: [
      {
        id: 'aud-init',
        timestamp: now,
        action: 'Proje Yüklendi',
        module: 'Project',
        detail: 'RC_Alcak_Geciren_Filtre (ProjectGraph v1, 1 kΩ / 100 nF) başlatıldı.',
      },
    ],
  };
}

export function createRlcMvpProject(): ProjectGraph {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: 'hleda-proj-rlc-mvp-002',
    revision: 1,
    name: 'RLC_Rezonans_Filtre_Karti',
    description:
      'MVP 2. dereceden seri RLC alçak geçiren filtre (R=50 Ω, L=10 µH, C=100 nF, f0 ≈ 159.15 kHz).',
    updatedAt: now,
    components: [
      {
        uuid: 'cmp-rlc-v1',
        refdes: 'V1',
        definitionId: 'vac',
        value: '1',
        x: 5,
        y: 10,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-rlc-j1',
        refdes: 'J1',
        definitionId: 'sma',
        value: '50Ω SMA',
        x: 8,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'SMA_Edge',
        mpn: '132289',
      },
      {
        uuid: 'cmp-rlc-r1',
        refdes: 'R1',
        definitionId: 'resistor',
        value: '50',
        x: 13,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0750RL',
      },
      {
        uuid: 'cmp-rlc-l1',
        refdes: 'L1',
        definitionId: 'inductor',
        value: '10u',
        x: 19,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'L_1210',
        mpn: 'NLCV32T-100K-EF',
      },
      {
        uuid: 'cmp-rlc-c1',
        refdes: 'C1',
        definitionId: 'capacitor',
        value: '100n',
        x: 24,
        y: 11,
        rotation: 90,
        role: 'physical',
        footprintId: 'C_0805',
        mpn: 'GRM21BR71H104KA01L',
      },
      {
        uuid: 'cmp-rlc-j2',
        refdes: 'J2',
        definitionId: 'sma',
        value: '50Ω SMA',
        x: 29,
        y: 8,
        rotation: 180,
        role: 'physical',
        footprintId: 'SMA_Edge',
        mpn: '132289',
      },
      {
        uuid: 'cmp-rlc-prb',
        refdes: 'PRB1',
        definitionId: 'probe',
        value: 'V(out)',
        x: 27,
        y: 5,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-rlc-gnd',
        refdes: 'GND1',
        definitionId: 'gnd',
        value: '0V',
        x: 16,
        y: 16,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'NET-REF',
      },
    ],
    wires: [
      {
        uuid: 'w-rlc-1',
        netName: 'VIN',
        points: [
          { x: 5, y: 8 },
          { x: 10, y: 8 },
          { x: 11, y: 8 },
        ],
      },
      {
        uuid: 'w-rlc-2',
        netName: 'N_RL',
        points: [
          { x: 15, y: 8 },
          { x: 17, y: 8 },
        ],
      },
      {
        uuid: 'w-rlc-3',
        netName: 'VOUT',
        points: [
          { x: 21, y: 8 },
          { x: 24, y: 8 },
          { x: 24, y: 9 },
        ],
      },
      {
        uuid: 'w-rlc-4',
        netName: 'VOUT',
        points: [
          { x: 24, y: 8 },
          { x: 27, y: 8 },
        ],
      },
      {
        uuid: 'w-rlc-5',
        netName: 'VOUT',
        points: [
          { x: 24, y: 8 },
          { x: 24, y: 5 },
          { x: 26, y: 5 },
        ],
      },
      {
        uuid: 'w-rlc-gnd',
        netName: 'GND',
        points: [
          { x: 5, y: 12 },
          { x: 5, y: 15 },
          { x: 8, y: 15 },
          { x: 16, y: 15 },
          { x: 24, y: 15 },
          { x: 24, y: 13 },
        ],
      },
      {
        uuid: 'w-rlc-gnd-j1',
        netName: 'GND',
        points: [
          { x: 8, y: 10 },
          { x: 8, y: 15 },
        ],
      },
      {
        uuid: 'w-rlc-gnd-j2',
        netName: 'GND',
        points: [
          { x: 29, y: 6 },
          { x: 29, y: 15 },
          { x: 24, y: 15 },
        ],
      },
    ],
    pcb: {
      widthNm: mmToNm(60),
      heightNm: mmToNm(36),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup: STACKUP_PRESETS[1],
      gndPourEnabled: true,
      gndPourLayer: 'B.Cu',
      footprints: [
        {
          uuid: 'cmp-rlc-j1',
          refdes: 'J1',
          value: '50Ω SMA',
          footprintId: 'SMA_Edge',
          xNm: mmToNm(3),
          yNm: mmToNm(18),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rlc-r1',
          refdes: 'R1',
          value: '50',
          footprintId: 'R_0805',
          xNm: mmToNm(19),
          yNm: mmToNm(18),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rlc-l1',
          refdes: 'L1',
          value: '10u',
          footprintId: 'L_1210',
          xNm: mmToNm(31),
          yNm: mmToNm(18),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rlc-c1',
          refdes: 'C1',
          value: '100n',
          footprintId: 'C_0805',
          xNm: mmToNm(41),
          yNm: mmToNm(22),
          rotation: 90,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rlc-j2',
          refdes: 'J2',
          value: '50Ω SMA',
          footprintId: 'SMA_Edge',
          xNm: mmToNm(57),
          yNm: mmToNm(18),
          rotation: 180,
          layer: 'F.Cu',
        },
      ],
      tracks: [
        {
          uuid: 'trk-rlc-1',
          netName: 'VIN',
          layer: 'F.Cu',
          widthNm: mmToNm(1.1),
          points: [
            { xNm: mmToNm(3), yNm: mmToNm(18) },
            { xNm: mmToNm(18.05), yNm: mmToNm(18) },
          ],
        },
        {
          uuid: 'trk-rlc-2',
          netName: 'N_RL',
          layer: 'F.Cu',
          widthNm: mmToNm(1.1),
          points: [
            { xNm: mmToNm(19.95), yNm: mmToNm(18) },
            { xNm: mmToNm(29.55), yNm: mmToNm(18) },
          ],
        },
        {
          uuid: 'trk-rlc-3',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(1.1),
          points: [
            { xNm: mmToNm(32.45), yNm: mmToNm(18) },
            { xNm: mmToNm(41), yNm: mmToNm(18) },
            { xNm: mmToNm(57), yNm: mmToNm(18) },
          ],
        },
        {
          uuid: 'trk-rlc-4',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(0.6),
          points: [
            { xNm: mmToNm(41), yNm: mmToNm(18) },
            { xNm: mmToNm(41), yNm: mmToNm(21.05) },
          ],
        },
        {
          uuid: 'trk-rlc-gnd-j1',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(3), yNm: mmToNm(13.75) },
            { xNm: mmToNm(3), yNm: mmToNm(11.3) },
          ],
        },
        {
          uuid: 'trk-rlc-gnd-j1b',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(3), yNm: mmToNm(22.25) },
            { xNm: mmToNm(3), yNm: mmToNm(24.7) },
          ],
        },
        {
          uuid: 'trk-rlc-gnd-c1',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(41), yNm: mmToNm(22.95) },
            { xNm: mmToNm(41), yNm: mmToNm(26) },
          ],
        },
        {
          uuid: 'trk-rlc-gnd-j2',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(57), yNm: mmToNm(22.25) },
            { xNm: mmToNm(57), yNm: mmToNm(24.7) },
          ],
        },
        {
          uuid: 'trk-rlc-gnd-j2b',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(57), yNm: mmToNm(13.75) },
            { xNm: mmToNm(57), yNm: mmToNm(11.3) },
          ],
        },
      ],
      vias: [
        {
          uuid: 'via-rlc-gnd-1',
          netName: 'GND',
          xNm: mmToNm(3),
          yNm: mmToNm(11.3),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-rlc-gnd-2',
          netName: 'GND',
          xNm: mmToNm(41),
          yNm: mmToNm(26),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-rlc-gnd-3',
          netName: 'GND',
          xNm: mmToNm(57),
          yNm: mmToNm(24.7),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-rlc-gnd-4',
          netName: 'GND',
          xNm: mmToNm(3),
          yNm: mmToNm(24.7),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-rlc-gnd-5',
          netName: 'GND',
          xNm: mmToNm(57),
          yNm: mmToNm(11.3),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
      ],
    },
    auditLog: [
      {
        id: 'aud-rlc-init',
        timestamp: now,
        action: 'Referans Devre Yüklendi',
        module: 'Project',
        detail: 'RLC_Rezonans_Filtre_Karti (50 Ω / 10 µH / 100 nF) açıldı.',
      },
    ],
  };
}

export function create50MhzRfFilterProject(): ProjectGraph {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: 'hleda-proj-rf-lpf-50mhz',
    revision: 1,
    name: 'RF_50MHz_Butterworth_LPF',
    description:
      'HLEDA-DOC-001 Bölüm 16 referansı: 50 Ω kaynak ve yük arasında 50 MHz 3. derece Pi/T LC Alçak Geçiren Filtre.',
    updatedAt: now,
    components: [
      {
        uuid: 'cmp-rf-v1',
        refdes: 'V1',
        definitionId: 'vac',
        value: '1',
        x: 5,
        y: 10,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-rf-rs',
        refdes: 'R1',
        definitionId: 'resistor',
        value: '50',
        x: 11,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0750RL',
      },
      {
        uuid: 'cmp-rf-l1',
        refdes: 'L1',
        definitionId: 'inductor',
        value: '225n',
        x: 17,
        y: 8,
        rotation: 0,
        role: 'physical',
        footprintId: 'L_1210',
        mpn: 'Coilcraft_1210CS-221',
      },
      {
        uuid: 'cmp-rf-c1',
        refdes: 'C1',
        definitionId: 'capacitor',
        value: '90p',
        x: 22,
        y: 11,
        rotation: 90,
        role: 'physical',
        footprintId: 'C_0805',
        mpn: 'Murata_GQM2195C1H900J',
      },
      {
        uuid: 'cmp-rf-rl',
        refdes: 'R2',
        definitionId: 'resistor',
        value: '50',
        x: 27,
        y: 11,
        rotation: 90,
        role: 'physical',
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0750RL',
      },
      {
        uuid: 'cmp-rf-prb',
        refdes: 'PRB1',
        definitionId: 'probe',
        value: 'V(out)',
        x: 28,
        y: 6,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
      },
      {
        uuid: 'cmp-rf-gnd',
        refdes: 'GND1',
        definitionId: 'gnd',
        value: '0V',
        x: 17,
        y: 16,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'NET-REF',
      },
    ],
    wires: [
      {
        uuid: 'w-rf-1',
        netName: 'VIN',
        points: [
          { x: 5, y: 8 },
          { x: 9, y: 8 },
        ],
      },
      {
        uuid: 'w-rf-2',
        netName: 'N1',
        points: [
          { x: 13, y: 8 },
          { x: 15, y: 8 },
        ],
      },
      {
        uuid: 'w-rf-3',
        netName: 'VOUT',
        points: [
          { x: 19, y: 8 },
          { x: 22, y: 8 },
          { x: 22, y: 9 },
        ],
      },
      {
        uuid: 'w-rf-4',
        netName: 'VOUT',
        points: [
          { x: 22, y: 8 },
          { x: 27, y: 8 },
          { x: 27, y: 9 },
        ],
      },
      {
        uuid: 'w-rf-5',
        netName: 'VOUT',
        points: [
          { x: 22, y: 8 },
          { x: 22, y: 6 },
          { x: 27, y: 6 },
        ],
      },
      {
        uuid: 'w-rf-gnd',
        netName: 'GND',
        points: [
          { x: 5, y: 12 },
          { x: 5, y: 15 },
          { x: 17, y: 15 },
          { x: 22, y: 15 },
          { x: 22, y: 13 },
        ],
      },
      {
        uuid: 'w-rf-gnd2',
        netName: 'GND',
        points: [
          { x: 22, y: 15 },
          { x: 27, y: 15 },
          { x: 27, y: 13 },
        ],
      },
    ],
    pcb: {
      widthNm: mmToNm(50),
      heightNm: mmToNm(30),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup: STACKUP_PRESETS[1],
      footprints: [
        {
          uuid: 'cmp-rf-rs',
          refdes: 'R1',
          value: '50',
          footprintId: 'R_0805',
          xNm: mmToNm(12),
          yNm: mmToNm(15),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rf-l1',
          refdes: 'L1',
          value: '225n',
          footprintId: 'L_1210',
          xNm: mmToNm(23),
          yNm: mmToNm(15),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rf-c1',
          refdes: 'C1',
          value: '90p',
          footprintId: 'C_0805',
          xNm: mmToNm(32),
          yNm: mmToNm(19),
          rotation: 90,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-rf-rl',
          refdes: 'R2',
          value: '50',
          footprintId: 'R_0805',
          xNm: mmToNm(40),
          yNm: mmToNm(19),
          rotation: 90,
          layer: 'F.Cu',
        },
      ],
      tracks: [
        {
          uuid: 'trk-rf-1',
          netName: 'N1',
          layer: 'F.Cu',
          widthNm: mmToNm(1.1),
          points: [
            { xNm: mmToNm(12.95), yNm: mmToNm(15) },
            { xNm: mmToNm(21.55), yNm: mmToNm(15) },
          ],
        },
        {
          uuid: 'trk-rf-2',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(1.1),
          points: [
            { xNm: mmToNm(24.45), yNm: mmToNm(15) },
            { xNm: mmToNm(32), yNm: mmToNm(15) },
            { xNm: mmToNm(40), yNm: mmToNm(15) },
            { xNm: mmToNm(40), yNm: mmToNm(18.05) },
          ],
        },
        {
          uuid: 'trk-rf-3',
          netName: 'VOUT',
          layer: 'F.Cu',
          widthNm: mmToNm(0.6),
          points: [
            { xNm: mmToNm(32), yNm: mmToNm(15) },
            { xNm: mmToNm(32), yNm: mmToNm(18.05) },
          ],
        },
        {
          uuid: 'trk-rf-4',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.8),
          points: [
            { xNm: mmToNm(32), yNm: mmToNm(19.95) },
            { xNm: mmToNm(32), yNm: mmToNm(24) },
            { xNm: mmToNm(40), yNm: mmToNm(24) },
            { xNm: mmToNm(40), yNm: mmToNm(19.95) },
          ],
        },
      ],
      vias: [],
    },
    auditLog: [
      {
        id: 'aud-rf-init',
        timestamp: now,
        action: 'RF Filtre Yüklendi',
        module: 'Project',
        detail: 'RF_50MHz_Butterworth_LPF referans devresi açıldı.',
      },
    ],
  };
}

/**
 * Acceptance Board B (PRD Section 22): 4-Layer MCU Control & USB Interface Board
 * - 4L High-Speed FR-4 stackup (F.Cu / In1.Cu GND / In2.Cu PWR / B.Cu)
 * - Scoped NetClasses (Power, USB_DIFF_90) and Design Variants (Standard vs Low-Cost DNP)
 * - Deterministic 0 ERC / 0 DRC reference board
 */
export function createMcuControlBoardProject(): ProjectGraph {
  const now = new Date().toISOString();
  const stack4 = STACKUP_PRESETS.find((s) => s.layers === 4) ?? STACKUP_PRESETS[2];
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: 'hleda-proj-mcu-4l-board-b',
    revision: 1,
    name: 'MCU_Kontrol_Karti_4L',
    description:
      'PRD Bölüm 22 Kabul Kartı B: 4 katmanlı güç/GND düzlemli, USB 90Ω diferansiyel çift ve varyant (DNP) destekli MCU kontrol kartı.',
    updatedAt: now,
    sheets: [
      {
        id: 'sheet-mcu-main',
        name: '1. MCU & USB Arayüz',
        size: 'A3',
        orientation: 'landscape',
        company: 'HendeseLab EDA · Kart B (P1)',
        date: '2026-12-10',
      },
      {
        id: 'sheet-mcu-pwr',
        name: '2. 3V3 Regülatör & Filtre',
        size: 'A4',
        orientation: 'landscape',
        company: 'HendeseLab EDA · Kart B (P1)',
        date: '2026-12-10',
      },
    ],
    activeSheetId: 'sheet-mcu-main',
    netClasses: [
      {
        id: 'nc-default',
        name: 'Default',
        minWidthMm: 0.2,
        clearanceMm: 0.2,
        viaDiameterMm: 0.8,
        viaDrillMm: 0.4,
        nets: [],
      },
      {
        id: 'nc-power',
        name: 'Power',
        minWidthMm: 0.45,
        clearanceMm: 0.25,
        viaDiameterMm: 0.8,
        viaDrillMm: 0.4,
        nets: ['GND', '3V3', 'VBUS'],
      },
      {
        id: 'nc-usb90',
        name: 'USB_DIFF_90',
        minWidthMm: 0.22,
        clearanceMm: 0.2,
        viaDiameterMm: 0.6,
        viaDrillMm: 0.3,
        diffPairGapMm: 0.18,
        targetImpedanceOhm: 90,
        nets: ['USB_DP', 'USB_DN'],
      },
    ],
    variants: [
      {
        id: 'var-standard',
        name: 'Standard (Tam Montaj)',
        description: 'ESD koruma ve ek dekuplaj kondansatörü dahil tam montaj.',
        dnpComponentUuids: [],
      },
      {
        id: 'var-cost-opt',
        name: 'Low-Cost (C2 DNP)',
        description: 'Maliyet optimizasyonu: yardımcı filtre kapasitörü C2 montaj dışı (DNP).',
        dnpComponentUuids: ['cmp-mcu-c2'],
      },
    ],
    activeVariantId: 'var-standard',
    components: [
      {
        uuid: 'cmp-mcu-j1',
        refdes: 'J1',
        definitionId: 'header2',
        value: 'USB_CONN',
        x: 6,
        y: 10,
        rotation: 0,
        role: 'physical',
        footprintId: 'PinHeader_1x02',
        mpn: '61300211121',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-r1',
        refdes: 'R1',
        definitionId: 'resistor',
        value: '22',
        x: 14,
        y: 9,
        rotation: 0,
        role: 'physical',
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0722RL',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-c1',
        refdes: 'C1',
        definitionId: 'capacitor',
        value: '100n',
        x: 20,
        y: 12,
        rotation: 90,
        role: 'physical',
        footprintId: 'C_0805',
        mpn: 'GRM21BR71H104KA01L',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-c2',
        refdes: 'C2',
        definitionId: 'capacitor',
        value: '10u',
        x: 25,
        y: 12,
        rotation: 90,
        role: 'physical',
        footprintId: 'C_0805',
        mpn: 'GRM21BR61C106KE15L',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-j2',
        refdes: 'J2',
        definitionId: 'header2',
        value: 'SWD_DBG',
        x: 31,
        y: 10,
        rotation: 0,
        mirrored: true,
        role: 'physical',
        footprintId: 'PinHeader_1x02',
        mpn: '61300211121',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-v1',
        refdes: 'V1',
        definitionId: 'vac',
        value: '3.3',
        x: 10,
        y: 12,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-prb1',
        refdes: 'PRB1',
        definitionId: 'probe',
        value: 'V(USB_DP)',
        x: 29,
        y: 6,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-ONLY',
        sheetId: 'sheet-mcu-main',
      },
      {
        uuid: 'cmp-mcu-gnd',
        refdes: 'GND1',
        definitionId: 'gnd',
        value: '0V',
        x: 18,
        y: 17,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'NET-REF',
        sheetId: 'sheet-mcu-main',
      },
    ],
    wires: [
      {
        uuid: 'w-mcu-vbus',
        netName: '3V3',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 8, y: 9 },
          { x: 10, y: 9 },
          { x: 12, y: 9 },
        ],
      },
      {
        uuid: 'w-mcu-v1-pos',
        netName: '3V3',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 10, y: 10 },
          { x: 10, y: 9 },
        ],
      },
      {
        uuid: 'w-mcu-usbdp',
        netName: 'USB_DP',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 16, y: 9 },
          { x: 20, y: 9 },
          { x: 25, y: 9 },
          { x: 29, y: 9 },
        ],
      },
      {
        uuid: 'w-mcu-c1-top',
        netName: 'USB_DP',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 20, y: 9 },
          { x: 20, y: 10 },
        ],
      },
      {
        uuid: 'w-mcu-c2-top',
        netName: 'USB_DP',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 25, y: 9 },
          { x: 25, y: 10 },
        ],
      },
      {
        uuid: 'w-mcu-prb',
        netName: 'USB_DP',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 25, y: 9 },
          { x: 25, y: 6 },
          { x: 28, y: 6 },
        ],
      },
      {
        uuid: 'w-mcu-gnd',
        netName: 'GND',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 8, y: 11 },
          { x: 8, y: 16 },
          { x: 10, y: 16 },
          { x: 18, y: 16 },
          { x: 20, y: 16 },
          { x: 25, y: 16 },
          { x: 29, y: 16 },
          { x: 29, y: 11 },
        ],
      },
      {
        uuid: 'w-mcu-gnd-v1',
        netName: 'GND',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 10, y: 14 },
          { x: 10, y: 16 },
        ],
      },
      {
        uuid: 'w-mcu-gnd-c1',
        netName: 'GND',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 20, y: 14 },
          { x: 20, y: 16 },
        ],
      },
      {
        uuid: 'w-mcu-gnd-c2',
        netName: 'GND',
        sheetId: 'sheet-mcu-main',
        points: [
          { x: 25, y: 14 },
          { x: 25, y: 16 },
        ],
      },
    ],
    annotations: [
      {
        uuid: 'ann-mcu-sec1',
        type: 'section-box',
        sheetId: 'sheet-mcu-main',
        x: 3,
        y: 4,
        x2: 34,
        y2: 19,
        text: 'USB 90Ω ARAYÜZ & DEKUPLAJ BLOĞU (4L)',
        color: '#20B1C8',
      },
    ],
    pcb: {
      widthNm: mmToNm(72),
      heightNm: mmToNm(44),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup: stack4,
      gndPourEnabled: true,
      gndPourLayer: 'In1.Cu',
      footprints: [
        {
          uuid: 'cmp-mcu-j1',
          refdes: 'J1',
          value: 'USB_CONN',
          footprintId: 'PinHeader_1x02',
          xNm: mmToNm(10),
          yNm: mmToNm(22),
          rotation: 0,
          layer: 'F.Cu',
          locked: true,
        },
        {
          uuid: 'cmp-mcu-r1',
          refdes: 'R1',
          value: '22',
          footprintId: 'R_0805',
          xNm: mmToNm(24),
          yNm: mmToNm(20.73),
          rotation: 0,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-mcu-c1',
          refdes: 'C1',
          value: '100n',
          footprintId: 'C_0805',
          xNm: mmToNm(37),
          yNm: mmToNm(24),
          rotation: 90,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-mcu-c2',
          refdes: 'C2',
          value: '10u',
          footprintId: 'C_0805',
          xNm: mmToNm(48),
          yNm: mmToNm(24),
          rotation: 90,
          layer: 'F.Cu',
        },
        {
          uuid: 'cmp-mcu-j2',
          refdes: 'J2',
          value: 'SWD_DBG',
          footprintId: 'PinHeader_1x02',
          xNm: mmToNm(62),
          yNm: mmToNm(22),
          rotation: 180,
          layer: 'F.Cu',
          locked: true,
        },
      ],
      tracks: [
        {
          uuid: 'trk-mcu-3v3',
          netName: '3V3',
          layer: 'In2.Cu',
          widthNm: mmToNm(0.55),
          points: [
            { xNm: mmToNm(10), yNm: mmToNm(20.73) },
            { xNm: mmToNm(20), yNm: mmToNm(20.73) },
          ],
        },
        {
          uuid: 'trk-mcu-usbdp-1',
          netName: 'USB_DP',
          layer: 'F.Cu',
          widthNm: mmToNm(0.26),
          points: [
            { xNm: mmToNm(24.95), yNm: mmToNm(20.73) },
            { xNm: mmToNm(37), yNm: mmToNm(20.73) },
            { xNm: mmToNm(37), yNm: mmToNm(23.05) },
          ],
        },
        {
          uuid: 'trk-mcu-usbdp-2',
          netName: 'USB_DP',
          layer: 'F.Cu',
          widthNm: mmToNm(0.26),
          points: [
            { xNm: mmToNm(37), yNm: mmToNm(20.73) },
            { xNm: mmToNm(48), yNm: mmToNm(20.73) },
            { xNm: mmToNm(48), yNm: mmToNm(23.05) },
          ],
        },
        {
          uuid: 'trk-mcu-usbdp-3',
          netName: 'USB_DP',
          layer: 'F.Cu',
          widthNm: mmToNm(0.26),
          points: [
            { xNm: mmToNm(48), yNm: mmToNm(20.73) },
            { xNm: mmToNm(59.46), yNm: mmToNm(20.73) },
            { xNm: mmToNm(62), yNm: mmToNm(23.27) },
          ],
        },
        {
          uuid: 'trk-mcu-gnd',
          netName: 'GND',
          layer: 'In1.Cu',
          widthNm: mmToNm(0.65),
          points: [
            { xNm: mmToNm(10), yNm: mmToNm(23.27) },
            { xNm: mmToNm(10), yNm: mmToNm(30) },
            { xNm: mmToNm(37), yNm: mmToNm(30) },
            { xNm: mmToNm(37), yNm: mmToNm(24.95) },
          ],
        },
        {
          uuid: 'trk-mcu-gnd-2',
          netName: 'GND',
          layer: 'In1.Cu',
          widthNm: mmToNm(0.65),
          points: [
            { xNm: mmToNm(37), yNm: mmToNm(30) },
            { xNm: mmToNm(48), yNm: mmToNm(30) },
            { xNm: mmToNm(48), yNm: mmToNm(24.95) },
          ],
        },
        {
          uuid: 'trk-mcu-gnd-3',
          netName: 'GND',
          layer: 'In1.Cu',
          widthNm: mmToNm(0.65),
          points: [
            { xNm: mmToNm(48), yNm: mmToNm(30) },
            { xNm: mmToNm(66), yNm: mmToNm(30) },
            { xNm: mmToNm(66), yNm: mmToNm(20.73) },
            { xNm: mmToNm(62), yNm: mmToNm(20.73) },
          ],
        },
        {
          uuid: 'trk-mcu-3v3-fcu',
          netName: '3V3',
          layer: 'F.Cu',
          widthNm: mmToNm(0.55),
          points: [
            { xNm: mmToNm(20), yNm: mmToNm(20.73) },
            { xNm: mmToNm(23.05), yNm: mmToNm(20.73) },
          ],
        },
        {
          uuid: 'trk-mcu-gnd-c1-fcu',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.65),
          points: [
            { xNm: mmToNm(37), yNm: mmToNm(24.95) },
            { xNm: mmToNm(37), yNm: mmToNm(27.5) },
          ],
        },
        {
          uuid: 'trk-mcu-gnd-c2-fcu',
          netName: 'GND',
          layer: 'F.Cu',
          widthNm: mmToNm(0.65),
          points: [
            { xNm: mmToNm(48), yNm: mmToNm(24.95) },
            { xNm: mmToNm(48), yNm: mmToNm(27.5) },
          ],
        },
      ],
      vias: [
        {
          uuid: 'via-mcu-3v3',
          netName: '3V3',
          xNm: mmToNm(20),
          yNm: mmToNm(20.73),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-mcu-gnd-1',
          netName: 'GND',
          xNm: mmToNm(37),
          yNm: mmToNm(27.5),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-mcu-gnd-2',
          netName: 'GND',
          xNm: mmToNm(48),
          yNm: mmToNm(27.5),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
      ],
    },
    auditLog: [
      {
        id: 'aud-mcu-init',
        timestamp: now,
        action: 'Kabul Kartı B Yüklendi',
        module: 'Project',
        detail: 'MCU_Kontrol_Karti_4L (4L, USB_DIFF_90, Power netclass, DNP varyant) başlatıldı.',
      },
    ],
  };
}

export const TOUCHSTONE_FIXTURES: Record<string, { label: string; content: string }> = {
  demo_lpf_50mhz: {
    label: 'demo_lpf_50mhz.s2p (50 MHz Butterworth LPF · DB)',
    content: `! HendeseLab EDA Synthetic Golden Reference: 50 MHz 3rd-Order LPF
! Reference impedance Z0 = 50 Ohm
# MHZ S DB R 50
5.0   -26.4 -101.5  -0.06  -11.5  -0.06  -11.5  -26.4 -101.5
10.0  -20.8 -113.1  -0.11  -23.1  -0.11  -23.1  -20.8 -113.1
20.0  -15.1 -136.8  -0.25  -46.8  -0.25  -46.8  -15.1 -136.8
30.0  -11.2 -161.4  -0.58  -71.4  -0.58  -71.4  -11.2 -161.4
40.0   -7.4  171.9  -1.26  -98.1  -1.26  -98.1   -7.4  171.9
45.0   -5.1  156.5  -2.05 -113.5  -2.05 -113.5   -5.1  156.5
50.0   -3.15 139.0  -3.15 -131.0  -3.15 -131.0   -3.15 139.0
55.0   -1.85 120.8  -4.95 -149.2  -4.95 -149.2   -1.85 120.8
60.0   -1.05 103.5  -7.25 -166.5  -7.25 -166.5   -1.05 103.5
75.0   -0.32  62.0 -14.80  152.0 -14.80  152.0   -0.32  62.0
100.0  -0.12  28.4 -24.10  118.4 -24.10  118.4   -0.12  28.4
150.0  -0.05  -5.0 -36.50   85.0 -36.50   85.0   -0.05  -5.0
200.0  -0.04 -25.8 -45.20   64.2 -45.20   64.2   -0.04 -25.8
`,
  },
  wilkinson_2400mhz: {
    label: 'wilkinson_2400mhz.s2p (2.4 GHz Wilkinson · MA)',
    content: `! HendeseLab EDA Reference: 2.4 GHz Wilkinson Power Divider (Port 1 -> Port 2)
# GHZ S MA R 50
1.4  0.340  -42.0  0.655  -52.0  0.655  -52.0  0.320  -45.0
1.6  0.265  -58.0  0.678  -60.5  0.678  -60.5  0.250  -61.0
1.8  0.190  -75.0  0.692  -69.0  0.692  -69.0  0.180  -77.0
2.0  0.115  -92.0  0.701  -77.5  0.701  -77.5  0.110  -94.0
2.2  0.052 -118.0  0.705  -84.0  0.705  -84.0  0.048 -120.0
2.4  0.018 -172.0  0.707  -90.0  0.707  -90.0  0.021 -168.0
2.6  0.055  132.0  0.704  -96.5  0.704  -96.5  0.051  128.0
2.8  0.122  105.0  0.698 -104.0  0.698 -104.0  0.118  101.0
3.0  0.198   85.0  0.686 -112.5  0.686 -112.5  0.190   82.0
3.2  0.275   68.0  0.668 -121.0  0.668 -121.0  0.268   65.0
3.4  0.352   52.0  0.642 -129.5  0.642 -129.5  0.342   49.0
`,
  },
  lna_5800mhz: {
    label: 'lna_5800mhz.s2p (5.8 GHz LNA Active Stage · DB)',
    content: `! HendeseLab EDA Reference: 5.8 GHz Low Noise Amplifier (Active 2-Port)
# GHZ S DB R 50
5.0  -10.2  -145.0  15.8  110.0  -24.5  42.0  -11.5  -132.0
5.2  -12.4  -156.0  16.4   96.0  -24.2  36.0  -13.1  -144.0
5.4  -15.1  -168.0  16.9   82.0  -23.8  30.0  -15.0  -158.0
5.6  -18.5   176.0  17.2   68.0  -23.5  24.0  -17.2  -172.0
5.8  -21.4   160.0  17.4   54.0  -23.2  18.0  -19.6   170.0
6.0  -18.0   142.0  17.1   40.0  -23.0  12.0  -16.8   152.0
6.2  -14.2   125.0  16.5   26.0  -22.8   6.0  -13.9   135.0
6.4  -11.0   110.0  15.7   12.0  -22.6   0.0  -11.2   118.0
`,
  },
};
