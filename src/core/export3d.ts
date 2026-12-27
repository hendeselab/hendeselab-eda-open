import type { ProjectGraph } from './types';
import { getActiveCopperLayers, nmToMm } from './library';
import { getFootprintPadsWorldMm, resolveFootprintDef } from './edaRules';
import { packageBody } from './packageBodies';

export type Pcb3DMaskFinish = 'green' | 'black' | 'blue' | 'red' | 'white';
export type Pcb3DSurfaceFinish = 'enig' | 'hasl';

export interface Pcb3DExportOptions {
  maskFinish?: Pcb3DMaskFinish;
  surfaceFinish?: Pcb3DSurfaceFinish;
  includeComponents?: boolean;
  includeCopper?: boolean;
  includeVias?: boolean;
}

export interface Pcb3DMaterialSpec {
  id: string;
  name: string;
  colorHex: string;
  rgb: [number, number, number];
  metallic: number;
  roughness: number;
  opacity?: number;
}

export interface Pcb3DPrimitiveBox {
  kind: 'box';
  name: string;
  materialId: string;
  group: 'substrate' | 'copper' | 'pad' | 'via' | 'component';
  componentUuid?: string;
  refdes?: string;
  cxMm: number;
  cyMm: number; // height axis (+Y up)
  czMm: number; // board Y axis (centered)
  sxMm: number;
  syMm: number;
  szMm: number;
  rotYRad: number;
}

export interface Pcb3DPrimitiveCylinder {
  kind: 'cylinder';
  name: string;
  materialId: string;
  group: 'substrate' | 'copper' | 'pad' | 'via' | 'component';
  componentUuid?: string;
  refdes?: string;
  cxMm: number;
  cyMm: number;
  czMm: number;
  radiusTopMm: number;
  radiusBottomMm: number;
  heightMm: number;
  segments: number;
  rotZRad?: number;
  rotYRad?: number;
  rotXRad?: number;
}

export type Pcb3DPrimitive = Pcb3DPrimitiveBox | Pcb3DPrimitiveCylinder;

export interface Pcb3DAssemblySpec {
  projectName: string;
  revision: number;
  boardWidthMm: number;
  boardHeightMm: number;
  boardThicknessMm: number;
  outlineCenteredMm: Array<{ xMm: number; zMm: number }>;
  cutoutsCenteredMm: Array<
    | { shape: 'circle'; cxMm: number; czMm: number; radiusMm: number }
    | { shape: 'rect'; xMm: number; zMm: number; wMm: number; hMm: number }
    | { shape: 'polygon'; pointsMm: Array<{ xMm: number; zMm: number }> }
  >;
  materials: Record<string, Pcb3DMaterialSpec>;
  primitives: Pcb3DPrimitive[];
}

export interface MeshTriangles {
  materialId: string;
  groupName: string;
  positions: number[]; // flat xyz triplets
  normals: number[]; // flat xyz triplets
  indices: number[]; // triangle indices
}

export const MASK_3D_PALETTES: Record<
  Pcb3DMaskFinish,
  {
    labelTr: string;
    labelEn: string;
    topHex: string;
    coreHex: string;
    copperTintHex: string;
    silkHex: string;
    swatch: string;
  }
> = {
  green: {
    labelTr: 'Zümrüt Yeşil',
    labelEn: 'Emerald Green',
    topHex: '#0F593D',
    coreHex: '#59633B',
    copperTintHex: '#238C5E',
    silkHex: '#F1F5F9',
    swatch: '#0F593D',
  },
  black: {
    labelTr: 'Mat Siyah',
    labelEn: 'Matte Black',
    topHex: '#10141B',
    coreHex: '#2E343E',
    copperTintHex: '#252D38',
    silkHex: '#E2E8F0',
    swatch: '#141923',
  },
  blue: {
    labelTr: 'Kraliyet Mavi',
    labelEn: 'Royal Blue',
    topHex: '#144482',
    coreHex: '#3A4F63',
    copperTintHex: '#286BB8',
    silkHex: '#F8FAFC',
    swatch: '#144482',
  },
  red: {
    labelTr: 'Kızıl Kırmızı',
    labelEn: 'Crimson Red',
    topHex: '#7E1722',
    coreHex: '#593730',
    copperTintHex: '#AA2C3B',
    silkHex: '#F8FAFC',
    swatch: '#7E1722',
  },
  white: {
    labelTr: 'Kutup Beyaz',
    labelEn: 'Arctic White',
    topHex: '#E2E8EF',
    coreHex: '#929E8A',
    copperTintHex: '#C5D0DB',
    silkHex: '#1E293B',
    swatch: '#E2E8EF',
  },
};

export function hexToNormalizedRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.5,
    Number.isFinite(g) ? g : 0.5,
    Number.isFinite(b) ? b : 0.5,
  ];
}

function makeMat(
  id: string,
  name: string,
  colorHex: string,
  metallic: number,
  roughness: number,
  opacity = 1
): Pcb3DMaterialSpec {
  return {
    id,
    name,
    colorHex,
    rgb: hexToNormalizedRgb(colorHex),
    metallic,
    roughness,
    opacity,
  };
}

export function buildPcb3DAssemblySpec(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): Pcb3DAssemblySpec {
  const maskFinish = options.maskFinish ?? 'green';
  const surfaceFinish = options.surfaceFinish ?? 'enig';
  const includeComponents = options.includeComponents !== false;
  const includeCopper = options.includeCopper !== false;
  const includeVias = options.includeVias !== false;

  const palette = MASK_3D_PALETTES[maskFinish];
  const boardW = Math.max(5, nmToMm(project.pcb.widthNm));
  const boardH = Math.max(5, nmToMm(project.pcb.heightNm));
  const boardT = Math.max(0.6, project.pcb.stackup.thicknessMm || 1.6);

  const rawOutline =
    project.pcb.outlinePolygonMm && project.pcb.outlinePolygonMm.length >= 3
      ? project.pcb.outlinePolygonMm
      : [
          { xMm: 0, yMm: 0 },
          { xMm: boardW, yMm: 0 },
          { xMm: boardW, yMm: boardH },
          { xMm: 0, yMm: boardH },
        ];

  const outlineCenteredMm = rawOutline.map((p) => ({
    xMm: p.xMm - boardW / 2,
    zMm: p.yMm - boardH / 2,
  }));

  const cutoutsCenteredMm: Pcb3DAssemblySpec['cutoutsCenteredMm'] = [];
  for (const cut of project.pcb.cutouts ?? []) {
    if (
      cut.shape === 'circle' &&
      cut.cxMm !== undefined &&
      cut.cyMm !== undefined &&
      cut.radiusMm
    ) {
      cutoutsCenteredMm.push({
        shape: 'circle',
        cxMm: cut.cxMm - boardW / 2,
        czMm: cut.cyMm - boardH / 2,
        radiusMm: cut.radiusMm,
      });
    } else if (
      cut.shape === 'rect' &&
      cut.xMm !== undefined &&
      cut.yMm !== undefined &&
      cut.wMm &&
      cut.hMm
    ) {
      cutoutsCenteredMm.push({
        shape: 'rect',
        xMm: cut.xMm - boardW / 2,
        zMm: cut.yMm - boardH / 2,
        wMm: cut.wMm,
        hMm: cut.hMm,
      });
    } else if (cut.shape === 'polygon' && cut.points && cut.points.length >= 3) {
      cutoutsCenteredMm.push({
        shape: 'polygon',
        pointsMm: cut.points.map((p) => ({ xMm: p.xMm - boardW / 2, zMm: p.yMm - boardH / 2 })),
      });
    }
  }

  const materials: Record<string, Pcb3DMaterialSpec> = {
    solder_mask: makeMat('solder_mask', 'SolderMask', palette.topHex, 0.06, 0.36),
    fr4_core: makeMat('fr4_core', 'FR4_Core', palette.coreHex, 0.02, 0.78),
    copper_trace: makeMat('copper_trace', 'Copper_Trace', palette.copperTintHex, 0.72, 0.34),
    pad_metal: makeMat(
      'pad_metal',
      surfaceFinish === 'enig' ? 'ENIG_Gold' : 'HASL_Tin',
      surfaceFinish === 'enig' ? '#E4B84D' : '#CBD5E1',
      0.92,
      surfaceFinish === 'enig' ? 0.2 : 0.28
    ),
    ic_epoxy: makeMat('ic_epoxy', 'IC_Epoxy', '#20252E', 0.04, 0.72),
    res_body: makeMat('res_body', 'Resistor_Film', '#1F2630', 0.05, 0.65),
    cap_ceramic: makeMat('cap_ceramic', 'MLCC_Ceramic', '#B48453', 0.06, 0.48),
    ferrite_core: makeMat('ferrite_core', 'Ferrite_Core', '#3C4654', 0.14, 0.62),
    metal_lead: makeMat('metal_lead', 'Tin_Lead', '#D8E0EA', 0.9, 0.22),
    gold_pin: makeMat('gold_pin', 'Gold_Contact', '#F0C554', 0.95, 0.18),
    brass_rf: makeMat('brass_rf', 'SMA_Brass', '#D7AA42', 0.93, 0.22),
    ptfe_white: makeMat('ptfe_white', 'PTFE_Dielectric', '#E9EDF2', 0.02, 0.45),
    plastic_dark: makeMat('plastic_dark', 'Nylon_Black', '#181C23', 0.04, 0.68),
    led_lens: makeMat('led_lens', 'LED_Lens', '#2DD48D', 0.05, 0.15, 0.85),
    aluminium: makeMat('aluminium', 'Aluminium_Can', '#C9CED6', 0.85, 0.34),
    tantalum: makeMat('tantalum', 'Tantalum_Yellow', '#D9A441', 0.04, 0.5),
    plastic_blue: makeMat('plastic_blue', 'Plastic_Blue', '#2563B0', 0.04, 0.5),
    plastic_green: makeMat('plastic_green', 'Plastic_Green', '#3E8E4F', 0.04, 0.55),
    marking: makeMat('marking', 'Package_Marking', '#D5DBE3', 0.02, 0.6),
    steel_cover: makeMat('steel_cover', 'Steel_Shell', '#B9C3D1', 0.88, 0.28),
  };

  const primitives: Pcb3DPrimitive[] = [];
  const halfT = boardT / 2;
  const activeLayers = getActiveCopperLayers(project.pcb.stackup);

  // Copper tracks on all active layers
  if (includeCopper) {
    const cuThick = 0.04;
    for (const trk of project.pcb.tracks) {
      const layerIdx = activeLayers.indexOf(trk.layer);
      let yLayer = halfT + 0.02;
      if (trk.layer === 'B.Cu') {
        yLayer = -halfT - 0.02;
      } else if (layerIdx > 0 && activeLayers.length > 2) {
        const frac = layerIdx / (activeLayers.length - 1);
        yLayer = halfT - frac * boardT;
      }
      const wMm = Math.max(0.12, nmToMm(trk.widthNm));
      for (let i = 1; i < trk.points.length; i++) {
        const a = trk.points[i - 1];
        const b = trk.points[i];
        const x1 = nmToMm(a.xNm) - boardW / 2;
        const z1 = nmToMm(a.yNm) - boardH / 2;
        const x2 = nmToMm(b.xNm) - boardW / 2;
        const z2 = nmToMm(b.yNm) - boardH / 2;
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        // Positive rotation around +Y maps local +X toward (cos(a), 0, -sin(a)), so angle = atan2(-dz, dx)
        const angle = Math.atan2(-dz, dx);
        primitives.push({
          kind: 'box',
          name: `Track_${trk.uuid}_${i}`,
          materialId: 'copper_trace',
          group: 'copper',
          cxMm: (x1 + x2) / 2,
          cyMm: yLayer,
          czMm: (z1 + z2) / 2,
          sxMm: len,
          syMm: cuThick,
          szMm: wMm,
          rotYRad: angle,
        });
        primitives.push({
          kind: 'cylinder',
          name: `TrackCap_${trk.uuid}_${i}`,
          materialId: 'copper_trace',
          group: 'copper',
          cxMm: x1,
          cyMm: yLayer,
          czMm: z1,
          radiusTopMm: wMm / 2,
          radiusBottomMm: wMm / 2,
          heightMm: cuThick,
          segments: 12,
        });
      }
      if (trk.points.length > 0) {
        const last = trk.points[trk.points.length - 1];
        primitives.push({
          kind: 'cylinder',
          name: `TrackEnd_${trk.uuid}`,
          materialId: 'copper_trace',
          group: 'copper',
          cxMm: nmToMm(last.xNm) - boardW / 2,
          cyMm: yLayer,
          czMm: nmToMm(last.yNm) - boardH / 2,
          radiusTopMm: wMm / 2,
          radiusBottomMm: wMm / 2,
          heightMm: cuThick,
          segments: 12,
        });
      }
    }
  }

  // Pads
  if (includeCopper) {
    for (const fp of project.pcb.footprints) {
      const pads = getFootprintPadsWorldMm(fp, project.pcb.customFootprints);
      for (const pad of pads) {
        const cx = pad.xMm - boardW / 2;
        const cz = pad.yMm - boardH / 2;
        const isTht = pad.layer === 'All' || pad.drillMm > 0;
        if (isTht) {
          const rOuter = Math.max(pad.widthMm, pad.heightMm) / 2;
          primitives.push({
            kind: 'cylinder',
            name: `PadTHT_${fp.refdes}_${pad.pinNumber}`,
            materialId: 'pad_metal',
            group: 'pad',
            componentUuid: fp.uuid,
            refdes: fp.refdes,
            cxMm: cx,
            cyMm: 0,
            czMm: cz,
            radiusTopMm: rOuter,
            radiusBottomMm: rOuter,
            heightMm: boardT + 0.09,
            segments: 16,
          });
        } else {
          const isTop = pad.layer === 'F.Cu';
          const yPad = isTop ? halfT + 0.03 : -halfT - 0.03;
          primitives.push({
            kind: 'box',
            name: `PadSMD_${fp.refdes}_${pad.pinNumber}`,
            materialId: 'pad_metal',
            group: 'pad',
            componentUuid: fp.uuid,
            refdes: fp.refdes,
            cxMm: cx,
            cyMm: yPad,
            czMm: cz,
            sxMm: pad.widthMm,
            syMm: 0.05,
            szMm: pad.heightMm,
            rotYRad: -(fp.rotation * Math.PI) / 180,
          });
        }
      }
    }
  }

  // Vias
  if (includeVias) {
    for (const via of project.pcb.vias) {
      const rOuter = Math.max(0.25, nmToMm(via.diameterNm) / 2);
      const isTented = via.protection === 'tented' || via.protection === 'capped';
      primitives.push({
        kind: 'cylinder',
        name: `Via_${via.uuid}`,
        materialId: isTented ? 'solder_mask' : 'pad_metal',
        group: 'via',
        cxMm: nmToMm(via.xNm) - boardW / 2,
        cyMm: 0,
        czMm: nmToMm(via.yNm) - boardH / 2,
        radiusTopMm: rOuter,
        radiusBottomMm: rOuter,
        heightMm: boardT + 0.07,
        segments: 14,
      });
    }
  }

  // 3D Composite Electronic Components
  if (includeComponents) {
    for (const fp of project.pcb.footprints) {
      const isBot = fp.layer === 'B.Cu';
      const dir = isBot ? -1 : 1;
      const ySurf = isBot ? -halfT - 0.055 : halfT + 0.055;
      const cx = nmToMm(fp.xNm) - boardW / 2;
      const cz = nmToMm(fp.yNm) - boardH / 2;
      const rotY = -(fp.rotation * Math.PI) / 180;
      const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);

      const mirror = isBot ? -1 : 1; // seen from the other side
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);

      for (const part of packageBody(def, boardT)) {
        const lx = part.x * mirror;
        const common = {
          name: `${fp.refdes}_${part.name}`,
          materialId: part.mat,
          group: 'component' as const,
          componentUuid: fp.uuid,
          refdes: fp.refdes,
          cxMm: cx + lx * c + part.z * s,
          czMm: cz - lx * s + part.z * c,
        };
        if (part.shape === 'box') {
          primitives.push({ kind: 'box', ...common, cyMm: ySurf + dir * (part.h0 + part.h / 2), sxMm: part.w, syMm: part.h, szMm: part.d, rotYRad: rotY });
        } else if (part.shape === 'cyl') {
          const top = part.rTop ?? part.r;
          primitives.push({
            kind: 'cylinder',
            ...common,
            cyMm: ySurf + dir * (part.h0 + part.h / 2),
            radiusTopMm: isBot ? part.r : top,
            radiusBottomMm: isBot ? top : part.r,
            heightMm: part.h,
            segments: part.r > 1.5 ? 32 : 16,
            rotYRad: rotY,
          });
        } else {
          primitives.push({
            kind: 'cylinder',
            ...common,
            cyMm: ySurf + dir * part.y,
            radiusTopMm: part.r,
            radiusBottomMm: part.r,
            heightMm: part.len,
            segments: part.r > 1.5 ? 32 : 16,
            rotZRad: Math.PI / 2,
            rotYRad: rotY + (part.axis === 'z' ? Math.PI / 2 : 0),
          });
        }
      }
    }
  }

  return {
    projectName: project.name,
    revision: project.revision,
    boardWidthMm: boardW,
    boardHeightMm: boardH,
    boardThicknessMm: boardT,
    outlineCenteredMm,
    cutoutsCenteredMm,
    materials,
    primitives,
  };
}

// ── Pure Headless Mesh Triangulation Engine ────────────────────────────────

function signedPolygonAreaXZ(poly: Array<{ xMm: number; zMm: number }>): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.xMm * b.zMm - b.xMm * a.zMm;
  }
  return area * 0.5;
}

function pointInTriXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): boolean {
  const cross = (x1: number, z1: number, x2: number, z2: number) => x1 * z2 - z1 * x2;
  const c1 = cross(bx - ax, bz - az, px - ax, pz - az);
  const c2 = cross(cx - bx, cz - bz, px - bx, pz - bz);
  const c3 = cross(ax - cx, az - cz, px - cx, pz - cz);
  return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
}

/**
 * Deterministic ear-clipping triangulation in XZ plane (returns triangles with CCW winding in XZ, i.e. +Y normal).
 */
export function triangulatePolygonXZ(
  rawPoly: Array<{ xMm: number; zMm: number }>
): Array<[number, number, number]> {
  const n = rawPoly.length;
  if (n < 3) return [];
  const ccwIndices =
    signedPolygonAreaXZ(rawPoly) >= 0
      ? rawPoly.map((_, i) => i)
      : rawPoly.map((_, i) => n - 1 - i);

  const verts = [...ccwIndices];
  const tris: Array<[number, number, number]> = [];
  let guard = 0;
  while (verts.length > 3 && guard < n * n + 10) {
    guard++;
    let earFound = false;
    for (let i = 0; i < verts.length; i++) {
      const iPrev = verts[(i - 1 + verts.length) % verts.length];
      const iCurr = verts[i];
      const iNext = verts[(i + 1) % verts.length];
      const a = rawPoly[iPrev];
      const b = rawPoly[iCurr];
      const c = rawPoly[iNext];
      const cross = (b.xMm - a.xMm) * (c.zMm - a.zMm) - (b.zMm - a.zMm) * (c.xMm - a.xMm);
      if (cross <= 1e-8) continue;

      let containsAny = false;
      for (let k = 0; k < verts.length; k++) {
        const vi = verts[k];
        if (vi === iPrev || vi === iCurr || vi === iNext) continue;
        const p = rawPoly[vi];
        if (pointInTriXZ(p.xMm, p.zMm, a.xMm, a.zMm, b.xMm, b.zMm, c.xMm, c.zMm)) {
          containsAny = true;
          break;
        }
      }
      if (!containsAny) {
        tris.push([iPrev, iCurr, iNext]);
        verts.splice(i, 1);
        earFound = true;
        break;
      }
    }
    if (!earFound) break;
  }
  if (verts.length === 3) {
    tris.push([verts[0], verts[1], verts[2]]);
  } else if (tris.length === 0) {
    for (let i = 1; i + 1 < n; i++) {
      tris.push([0, i, i + 1]);
    }
  }
  return tris;
}

function appendBoxMesh(bucket: MeshTriangles, box: Pcb3DPrimitiveBox): void {
  const hx = box.sxMm / 2;
  const hy = box.syMm / 2;
  const hz = box.szMm / 2;
  const c = Math.cos(box.rotYRad);
  const s = Math.sin(box.rotYRad);

  const tx = (lx: number, ly: number, lz: number): [number, number, number] => [
    box.cxMm + lx * c + lz * s,
    box.cyMm + ly,
    box.czMm - lx * s + lz * c,
  ];
  const tn = (nx: number, ny: number, nz: number): [number, number, number] => [
    nx * c + nz * s,
    ny,
    -nx * s + nz * c,
  ];

  // 6 quads (+Y, -Y, +X, -X, +Z, -Z) with outward CCW winding
  const faces: Array<{
    n: [number, number, number];
    pts: Array<[number, number, number]>;
  }> = [
    {
      n: tn(0, 1, 0),
      pts: [tx(-hx, hy, hz), tx(hx, hy, hz), tx(hx, hy, -hz), tx(-hx, hy, -hz)],
    },
    {
      n: tn(0, -1, 0),
      pts: [tx(-hx, -hy, -hz), tx(hx, -hy, -hz), tx(hx, -hy, hz), tx(-hx, -hy, hz)],
    },
    {
      n: tn(1, 0, 0),
      pts: [tx(hx, -hy, hz), tx(hx, -hy, -hz), tx(hx, hy, -hz), tx(hx, hy, hz)],
    },
    {
      n: tn(-1, 0, 0),
      pts: [tx(-hx, -hy, -hz), tx(-hx, -hy, hz), tx(-hx, hy, hz), tx(-hx, hy, -hz)],
    },
    {
      n: tn(0, 0, 1),
      pts: [tx(-hx, -hy, hz), tx(hx, -hy, hz), tx(hx, hy, hz), tx(-hx, hy, hz)],
    },
    {
      n: tn(0, 0, -1),
      pts: [tx(hx, -hy, -hz), tx(-hx, -hy, -hz), tx(-hx, hy, -hz), tx(hx, hy, -hz)],
    },
  ];

  for (const face of faces) {
    const base = bucket.positions.length / 3;
    for (const pt of face.pts) {
      bucket.positions.push(pt[0], pt[1], pt[2]);
      bucket.normals.push(face.n[0], face.n[1], face.n[2]);
    }
    bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function appendCylinderMesh(bucket: MeshTriangles, cyl: Pcb3DPrimitiveCylinder): void {
  const seg = Math.max(8, cyl.segments);
  const hh = cyl.heightMm / 2;
  const rz = cyl.rotZRad ?? 0;
  const ry = cyl.rotYRad ?? 0;
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);

  const transformVec = (vx: number, vy: number, vz: number, translate: boolean): [number, number, number] => {
    // Rotate Z first, then Rotate Y
    const x1 = vx * cz - vy * sz;
    const y1 = vx * sz + vy * cz;
    const z1 = vz;
    const x2 = x1 * cy + z1 * sy;
    const y2 = y1;
    const z2 = -x1 * sy + z1 * cy;
    return translate ? [cyl.cxMm + x2, cyl.cyMm + y2, cyl.czMm + z2] : [x2, y2, z2];
  };

  // Top & Bottom caps
  const topCenterIdx = bucket.positions.length / 3;
  const tc = transformVec(0, hh, 0, true);
  const tn = transformVec(0, 1, 0, false);
  bucket.positions.push(tc[0], tc[1], tc[2]);
  bucket.normals.push(tn[0], tn[1], tn[2]);

  for (let i = 0; i < seg; i++) {
    const a = (2 * Math.PI * i) / seg;
    const p = transformVec(cyl.radiusTopMm * Math.cos(a), hh, -cyl.radiusTopMm * Math.sin(a), true);
    bucket.positions.push(p[0], p[1], p[2]);
    bucket.normals.push(tn[0], tn[1], tn[2]);
  }
  for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg;
    bucket.indices.push(topCenterIdx, topCenterIdx + 1 + i, topCenterIdx + 1 + n);
  }

  const botCenterIdx = bucket.positions.length / 3;
  const bc = transformVec(0, -hh, 0, true);
  const bn = transformVec(0, -1, 0, false);
  bucket.positions.push(bc[0], bc[1], bc[2]);
  bucket.normals.push(bn[0], bn[1], bn[2]);

  for (let i = 0; i < seg; i++) {
    const a = (2 * Math.PI * i) / seg;
    const p = transformVec(cyl.radiusBottomMm * Math.cos(a), -hh, -cyl.radiusBottomMm * Math.sin(a), true);
    bucket.positions.push(p[0], p[1], p[2]);
    bucket.normals.push(bn[0], bn[1], bn[2]);
  }
  for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg;
    bucket.indices.push(botCenterIdx, botCenterIdx + 1 + n, botCenterIdx + 1 + i);
  }

  // Side walls
  for (let i = 0; i < seg; i++) {
    const a0 = (2 * Math.PI * i) / seg;
    const a1 = (2 * Math.PI * ((i + 1) % seg)) / seg;
    const c0 = Math.cos(a0);
    const s0 = -Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = -Math.sin(a1);
    const p0b = transformVec(cyl.radiusBottomMm * c0, -hh, cyl.radiusBottomMm * s0, true);
    const p1b = transformVec(cyl.radiusBottomMm * c1, -hh, cyl.radiusBottomMm * s1, true);
    const p1t = transformVec(cyl.radiusTopMm * c1, hh, cyl.radiusTopMm * s1, true);
    const p0t = transformVec(cyl.radiusTopMm * c0, hh, cyl.radiusTopMm * s0, true);
    const n0 = transformVec(c0, 0, s0, false);
    const n1 = transformVec(c1, 0, s1, false);
    const base = bucket.positions.length / 3;
    bucket.positions.push(...p0b, ...p1b, ...p1t, ...p0t);
    bucket.normals.push(...n0, ...n1, ...n1, ...n0);
    bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function appendBoardSubstrateMesh(
  maskBucket: MeshTriangles,
  coreBucket: MeshTriangles,
  spec: Pcb3DAssemblySpec
): void {
  const poly = spec.outlineCenteredMm;
  const tris = triangulatePolygonXZ(poly);
  const halfT = spec.boardThicknessMm / 2;

  // Top solder-mask skin (+Y) & Bottom solder-mask skin (-Y)
  const topOffset = maskBucket.positions.length / 3;
  for (const pt of poly) {
    maskBucket.positions.push(pt.xMm, halfT, pt.zMm);
    maskBucket.normals.push(0, 1, 0);
  }
  for (const [i0, i1, i2] of tris) {
    // Note: XZ CCW has cross (x1-x0)*(z2-z0) - (z1-z0)*(x2-x0) > 0, which points -Y in right-handed (X,Y,Z).
    // Swap winding (i0, i2, i1) so top normal points +Y outward!
    maskBucket.indices.push(topOffset + i0, topOffset + i2, topOffset + i1);
  }

  const botOffset = maskBucket.positions.length / 3;
  for (const pt of poly) {
    maskBucket.positions.push(pt.xMm, -halfT, pt.zMm);
    maskBucket.normals.push(0, -1, 0);
  }
  for (const [i0, i1, i2] of tris) {
    maskBucket.indices.push(botOffset + i0, botOffset + i1, botOffset + i2);
  }

  // FR-4 edge walls around outer perimeter
  const isCcw = signedPolygonAreaXZ(poly) >= 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.xMm - a.xMm;
    const dz = b.zMm - a.zMm;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    // Outward normal in XZ for CCW polygon is (-dz, dx) when +Z is down; check sign:
    const nx = (isCcw ? -dz : dz) / len;
    const nz = (isCcw ? dx : -dx) / len;
    const base = coreBucket.positions.length / 3;
    const p0 = isCcw ? a : b;
    const p1 = isCcw ? b : a;
    coreBucket.positions.push(
      p0.xMm, -halfT, p0.zMm,
      p1.xMm, -halfT, p1.zMm,
      p1.xMm, halfT, p1.zMm,
      p0.xMm, halfT, p0.zMm
    );
    coreBucket.normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    coreBucket.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
}

export function buildMergedMeshBuckets(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): MeshTriangles[] {
  const spec = buildPcb3DAssemblySpec(project, options);
  const buckets = new Map<string, MeshTriangles>();
  const getBucket = (materialId: string, groupName: string): MeshTriangles => {
    const key = `${materialId}::${groupName}`;
    let b = buckets.get(key);
    if (!b) {
      b = { materialId, groupName, positions: [], normals: [], indices: [] };
      buckets.set(key, b);
    }
    return b;
  };

  appendBoardSubstrateMesh(
    getBucket('solder_mask', 'PCB_SolderMask'),
    getBucket('fr4_core', 'PCB_FR4_Core'),
    spec
  );

  for (const prim of spec.primitives) {
    const groupName =
      prim.group === 'component'
        ? `Comp_${prim.refdes ?? 'Part'}`
        : prim.group === 'copper'
        ? 'PCB_Copper'
        : prim.group === 'pad'
        ? 'PCB_Pads'
        : 'PCB_Vias';
    const bucket = getBucket(prim.materialId, groupName);
    if (prim.kind === 'box') {
      appendBoxMesh(bucket, prim);
    } else {
      appendCylinderMesh(bucket, prim);
    }
  }

  return Array.from(buckets.values()).filter((b) => b.indices.length > 0);
}

// ── 1. Binary STL Exporter (.stl) ─────────────────────────────────────────

export function exportPcbToStl(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): Uint8Array {
  const buckets = buildMergedMeshBuckets(project, options);
  let totalTris = 0;
  for (const b of buckets) {
    totalTris += Math.floor(b.indices.length / 3);
  }

  const byteLength = 84 + totalTris * 50;
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  const headerText = `HendeseLab EDA 3D PCB STL | ${project.name} r${project.revision} (mm, Y-up)`;
  for (let i = 0; i < Math.min(80, headerText.length); i++) {
    out[i] = headerText.charCodeAt(i) & 0x7f;
  }
  view.setUint32(80, totalTris, true);

  let offset = 84;
  for (const b of buckets) {
    const p = b.positions;
    const idx = b.indices;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i0 = idx[t] * 3;
      const i1 = idx[t + 1] * 3;
      const i2 = idx[t + 2] * 3;

      const ax = p[i0], ay = p[i0 + 1], az = p[i0 + 2];
      const bx = p[i1], by = p[i1 + 1], bz = p[i1 + 2];
      const cx = p[i2], cy = p[i2 + 1], cz = p[i2 + 2];

      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);
      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);
      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);
      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);
      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }
  }

  return out;
}

// ── 2. Wavefront OBJ Exporter (.obj) ───────────────────────────────────────

export function exportPcbToObj(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): string {
  const buckets = buildMergedMeshBuckets(project, options);
  const lines: string[] = [
    `# HendeseLab EDA Wavefront 3D PCB Export`,
    `# Project: ${project.name} | Revision: ${project.revision} | Units: millimeters`,
    ``,
  ];

  let vOffset = 1;
  for (const b of buckets) {
    lines.push(`o ${b.groupName}_${b.materialId}`);
    for (let i = 0; i < b.positions.length; i += 3) {
      lines.push(
        `v ${b.positions[i].toFixed(4)} ${b.positions[i + 1].toFixed(4)} ${b.positions[i + 2].toFixed(4)}`
      );
    }
    for (let i = 0; i < b.normals.length; i += 3) {
      lines.push(
        `vn ${b.normals[i].toFixed(4)} ${b.normals[i + 1].toFixed(4)} ${b.normals[i + 2].toFixed(4)}`
      );
    }
    for (let t = 0; t + 2 < b.indices.length; t += 3) {
      const a = b.indices[t] + vOffset;
      const c1 = b.indices[t + 1] + vOffset;
      const c2 = b.indices[t + 2] + vOffset;
      lines.push(`f ${a}//${a} ${c1}//${c1} ${c2}//${c2}`);
    }
    vOffset += b.positions.length / 3;
    lines.push(``);
  }
  return lines.join('\n');
}

// ── 3. KiCad / FreeCAD VRML97 Exporter (.wrl) ──────────────────────────────

export function exportPcbToWrl(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): string {
  const spec = buildPcb3DAssemblySpec(project, options);
  const buckets = buildMergedMeshBuckets(project, options);
  const lines: string[] = [
    `#VRML V2.0 utf8`,
    `# HendeseLab EDA 3D PCB Export (KiCad / FreeCAD compatible, millimeters)`,
    `# Project: ${spec.projectName} r${spec.revision}`,
    `Transform {`,
    `  children [`,
  ];

  for (const b of buckets) {
    const mat = spec.materials[b.materialId];
    const [r, g, bl] = mat?.rgb ?? [0.6, 0.6, 0.6];
    const shininess = mat ? Math.max(0.05, 1 - mat.roughness).toFixed(2) : '0.40';
    const specVal = mat ? (mat.metallic * 0.8 + 0.15).toFixed(2) : '0.20';

    lines.push(`    Shape {`);
    lines.push(`      appearance Appearance {`);
    lines.push(`        material Material {`);
    lines.push(`          diffuseColor ${r.toFixed(3)} ${g.toFixed(3)} ${bl.toFixed(3)}`);
    lines.push(`          specularColor ${specVal} ${specVal} ${specVal}`);
    lines.push(`          shininess ${shininess}`);
    if (mat?.opacity !== undefined && mat.opacity < 1) {
      lines.push(`          transparency ${(1 - mat.opacity).toFixed(2)}`);
    }
    lines.push(`        }`);
    lines.push(`      }`);
    lines.push(`      geometry IndexedFaceSet {`);
    lines.push(`        coord Coordinate { point [`);
    for (let i = 0; i < b.positions.length; i += 3) {
      lines.push(
        `          ${b.positions[i].toFixed(4)} ${b.positions[i + 1].toFixed(4)} ${b.positions[i + 2].toFixed(4)},`
      );
    }
    lines.push(`        ] }`);
    lines.push(`        coordIndex [`);
    for (let t = 0; t + 2 < b.indices.length; t += 3) {
      lines.push(`          ${b.indices[t]}, ${b.indices[t + 1]}, ${b.indices[t + 2]}, -1,`);
    }
    lines.push(`        ]`);
    lines.push(`      }`);
    lines.push(`    }`);
  }

  lines.push(`  ]`);
  lines.push(`}`);
  return lines.join('\n');
}

// ── 4. Binary glTF 2.0 (.glb) Exporter ─────────────────────────────────────

function pad4(n: number): number {
  return (n + 3) & ~3;
}

export function exportPcbToGlb(
  project: ProjectGraph,
  options: Pcb3DExportOptions = {}
): Uint8Array {
  const spec = buildPcb3DAssemblySpec(project, options);
  const buckets = buildMergedMeshBuckets(project, options);

  // Merge buckets by materialId so each material has clean draw calls in glTF
  const byMat = new Map<string, MeshTriangles>();
  for (const b of buckets) {
    let target = byMat.get(b.materialId);
    if (!target) {
      target = {
        materialId: b.materialId,
        groupName: b.materialId,
        positions: [],
        normals: [],
        indices: [],
      };
      byMat.set(b.materialId, target);
    }
    const baseVertex = target.positions.length / 3;
    target.positions.push(...b.positions);
    target.normals.push(...b.normals);
    for (const idx of b.indices) {
      target.indices.push(baseVertex + idx);
    }
  }

  const matBuckets = Array.from(byMat.values()).filter((b) => b.indices.length > 0);

  // Calculate total binary buffer size
  let binSize = 0;
  for (const b of matBuckets) {
    binSize = pad4(binSize) + b.positions.length * 4;
    binSize = pad4(binSize) + b.normals.length * 4;
    binSize = pad4(binSize) + b.indices.length * 4;
  }
  const paddedBinSize = pad4(binSize);
  const binBytes = new Uint8Array(paddedBinSize);
  const binView = new DataView(binBytes.buffer);

  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const materialsJson: Array<Record<string, unknown>> = [];
  const primitivesJson: Array<Record<string, unknown>> = [];

  let byteCursor = 0;
  matBuckets.forEach((b, matIdx) => {
    const mat = spec.materials[b.materialId];
    const [r, g, bl] = mat?.rgb ?? [0.6, 0.6, 0.6];
    const alpha = mat?.opacity ?? 1;
    materialsJson.push({
      name: mat?.name ?? b.materialId,
      pbrMetallicRoughness: {
        baseColorFactor: [Number(r.toFixed(4)), Number(g.toFixed(4)), Number(bl.toFixed(4)), alpha],
        metallicFactor: mat?.metallic ?? 0.2,
        roughnessFactor: mat?.roughness ?? 0.5,
      },
      ...(alpha < 1 ? { alphaMode: 'BLEND' } : {}),
    });

    const vertCount = b.positions.length / 3;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    byteCursor = pad4(byteCursor);
    const posOffset = byteCursor;
    for (let i = 0; i < b.positions.length; i += 3) {
      const x = b.positions[i];
      const y = b.positions[i + 1];
      const z = b.positions[i + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
      binView.setFloat32(byteCursor, x, true);
      binView.setFloat32(byteCursor + 4, y, true);
      binView.setFloat32(byteCursor + 8, z, true);
      byteCursor += 12;
    }
    const posLen = vertCount * 12;
    const posViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: posOffset, byteLength: posLen, target: 34962 });
    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posViewIdx,
      componentType: 5126, // FLOAT
      count: vertCount,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });

    byteCursor = pad4(byteCursor);
    const normOffset = byteCursor;
    for (let i = 0; i < b.normals.length; i += 3) {
      binView.setFloat32(byteCursor, b.normals[i], true);
      binView.setFloat32(byteCursor + 4, b.normals[i + 1], true);
      binView.setFloat32(byteCursor + 8, b.normals[i + 2], true);
      byteCursor += 12;
    }
    const normLen = vertCount * 12;
    const normViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: normOffset, byteLength: normLen, target: 34962 });
    const normAccIdx = accessors.length;
    accessors.push({
      bufferView: normViewIdx,
      componentType: 5126,
      count: vertCount,
      type: 'VEC3',
    });

    byteCursor = pad4(byteCursor);
    const idxOffset = byteCursor;
    for (let i = 0; i < b.indices.length; i++) {
      binView.setUint32(byteCursor, b.indices[i], true);
      byteCursor += 4;
    }
    const idxLen = b.indices.length * 4;
    const idxViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: idxOffset, byteLength: idxLen, target: 34963 });
    const idxAccIdx = accessors.length;
    accessors.push({
      bufferView: idxViewIdx,
      componentType: 5125, // UNSIGNED_INT
      count: b.indices.length,
      type: 'SCALAR',
    });

    primitivesJson.push({
      attributes: { POSITION: posAccIdx, NORMAL: normAccIdx },
      indices: idxAccIdx,
      material: matIdx,
    });
  });

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'HendeseLab EDA 3D Exporter',
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: `${spec.projectName}_r${spec.revision}` }],
    meshes: [{ name: `${spec.projectName}_PCB_3D`, primitives: primitivesJson }],
    materials: materialsJson,
    bufferViews,
    accessors,
    buffers: [{ byteLength: paddedBinSize }],
  };

  const rawJsonBytes = new TextEncoder().encode(JSON.stringify(gltfJson));
  const paddedJsonLen = pad4(rawJsonBytes.byteLength);
  const totalBytes = 12 + 8 + paddedJsonLen + 8 + paddedBinSize;

  const glb = new Uint8Array(totalBytes);
  const glbView = new DataView(glb.buffer);

  // GLB Header
  glbView.setUint32(0, 0x46546c67, true); // 'glTF'
  glbView.setUint32(4, 2, true); // version 2
  glbView.setUint32(8, totalBytes, true);

  // JSON Chunk (0x4E4F534A)
  glbView.setUint32(12, paddedJsonLen, true);
  glbView.setUint32(16, 0x4e4f534a, true);
  glb.set(rawJsonBytes, 20);
  for (let i = rawJsonBytes.byteLength; i < paddedJsonLen; i++) {
    glb[20 + i] = 0x20; // JSON spec requires space padding
  }

  // BIN Chunk (0x004E4942)
  const binChunkStart = 20 + paddedJsonLen;
  glbView.setUint32(binChunkStart, paddedBinSize, true);
  glbView.setUint32(binChunkStart + 4, 0x004e4942, true);
  glb.set(binBytes, binChunkStart + 8);

  return glb;
}
