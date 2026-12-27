import {
  DEFAULT_SHEET_ID,
  FOOTPRINT_LIBRARY,
  getActiveCopperLayers,
  getComponentDef,
  getItemSheetId,
  getProjectSheets,
  mmToNm,
  nmToMm,
  STACKUP_PRESETS,
} from './library';
import { lookupCustomFootprint } from './libraryRegistry';
import {
  extractNets,
  generateSpiceNetlist,
  parseEngineeringValue,
} from './math';
import { type RatsnestLine, computeNetConnectivity, ratsnestFromConnectivity } from './connectivity';
import { type FilledZone, fillCopperZones } from './copperPour';
import { type CamReport, verifyFabrication } from './camVerify';
import { runErc } from './erc';
import { keepoutPoly } from './boardGraphics';
import {
  buildFabContext,
  collectDrillHits,
  generateDocumentationFiles,
  generateExcellonDrill,
  generateGerberCopper,
  generateGerberJob,
  generateGerberOutline,
  generateGerberSilkscreen,
  generateGerberSolderMask,
  generateGerberSolderPaste,
  generateIpc356,
} from './gerber';
import { evaluateGeometricDrc } from './drcGeometry';
import {
  boxesNear,
  pointInPoly,
  polyPolyNearest,
  rectPoly,
} from './geometry';
import { isNeckDown } from './neckdown';
import { type PcbModel, buildPcbModel, itemPolys } from './pcbModel';
import { generateKicadPcbSExpr } from './kicadExport';
import { computeSha256Hex } from './sha256';
import {
  applyWaiversToIssues,
  getActiveVariant,
  getEffectiveComponentState,
  getProjectPourConfig,
  resolveEffectiveConstraints,
  resolveNetClassForNet,
  validateImportSecurity,
} from './services';
import type {
  CopperLayer,
  EcoChange,
  LegacyAitiumProject,
  PcbFootprintInstance,
  PcbTrack,
  ProjectGraph,
  RoutePosture,
  RuleIssue,
  SchematicAnnotation,
  SchematicComponent,
  SchematicSheet,
  SchematicWire,
} from './types';

// ── ERC (Electrical Rules Check) ────────────────────────────────────────────

export { runErc } from './erc';

// ── Pad World Coordinates Helper (mm) ───────────────────────────────────────

export function resolveFootprintDef(
  footprintId: string,
  customFootprints?: Record<string, import('./types').FootprintDefinition>
): import('./types').FootprintDefinition {
  return (
    customFootprints?.[footprintId] ??
    lookupCustomFootprint(footprintId) ??
    FOOTPRINT_LIBRARY[footprintId] ??
    FOOTPRINT_LIBRARY.R_0805
  );
}

export function getFootprintPadsWorldMm(
  fp: PcbFootprintInstance,
  customFootprints?: Record<string, import('./types').FootprintDefinition>
): Array<{
  pinNumber: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  drillMm: number;
  slotLenMm?: number;
  shape: 'rect' | 'round' | 'oval';
  layer: 'F.Cu' | 'B.Cu' | 'All';
}> {
  const def = resolveFootprintDef(fp.footprintId, customFootprints);
  const cx = nmToMm(fp.xNm);
  const cy = nmToMm(fp.yNm);
  const rad = (fp.rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const isBack = fp.layer === 'B.Cu';

  return def.pads.map((pad) => {
    const localX = isBack ? -pad.xMm : pad.xMm;
    const rx = localX * cos - pad.yMm * sin;
    const ry = localX * sin + pad.yMm * cos;
    const swapped = fp.rotation === 90 || fp.rotation === 270;
    const padLayer: 'F.Cu' | 'B.Cu' | 'All' =
      pad.layer === 'All' ? 'All' : (pad.layer === 'B.Cu') !== isBack ? 'B.Cu' : 'F.Cu';
    return {
      pinNumber: pad.pinNumber,
      xMm: cx + rx,
      yMm: cy + ry,
      widthMm: swapped ? pad.heightMm : pad.widthMm,
      heightMm: swapped ? pad.widthMm : pad.heightMm,
      drillMm: pad.drillMm,
      slotLenMm: pad.drillSlotLenMm,
      shape: pad.shape,
      layer: padLayer,
    };
  });
}

// ── Ratsnest (Unrouted Net Connections) ─────────────────────────────────────

export type { RatsnestLine } from './connectivity';

/**
 * Ratsnest over real copper: exact pad/track/via/zone contact, reported as the
 * shortest missing links (minimum spanning tree) instead of pad-order chains.
 */
export function computeRatsnest(project: ProjectGraph): RatsnestLine[] {
  return ratsnestFromConnectivity(computeNetConnectivity(project));
}

// ── Power Pin Thermal Relief & Copper Pour Clearance DRC (DRC-008 / DRC-009) ─

export interface PowerPourPadInspection {
  fpUuid: string;
  refdes: string;
  pinNumber: string;
  netName: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  isPowerPin: boolean;
  isPourNet: boolean;
  isThroughHole: boolean;
  spokeAmpacityA: number;
  status: 'ok' | 'warning' | 'error';
  issueRuleIds: Array<'DRC-008' | 'DRC-009'>;
}

const POWER_RAIL_NAME_RE =
  /^(GND|AGND|DGND|PGND|VCC|VDD|VBUS|VBAT|VSYS|PWR|\+?\d+(\.\d+)?V\d*|V\d+V\d*)$/i;

/**
 * IPC-2221 / IPC-2152 thermal relief spoke current capacity estimate (ΔT = 10°C).
 * Internal planes apply the standard 0.5× internal thermal derating factor.
 */
export function computeThermalSpokeAmpacityA(
  spokeWidthMm: number,
  spokeCount: number,
  copperThicknessUm: number = 35,
  isInternalLayer: boolean = false,
  tempRiseC: number = 10
): number {
  const totalWidthMil = (Math.max(0, spokeWidthMm) * Math.max(0, spokeCount)) / 0.0254;
  const thicknessMil = Math.max(1, copperThicknessUm) / 25.4;
  const areaMil2 = totalWidthMil * thicknessMil;
  if (areaMil2 <= 0) return 0;
  const k = isInternalLayer ? 0.024 : 0.048;
  return Number((k * Math.pow(tempRiseC, 0.44) * Math.pow(areaMil2, 0.725)).toFixed(2));
}

export function isHighCurrentPowerPin(
  project: ProjectGraph,
  comp: SchematicComponent | undefined,
  pinNumber: string,
  netName: string | null
): boolean {
  if (comp) {
    const def = getComponentDef(comp.definitionId);
    const pinDef = def.pins.find((p) => p.number === pinNumber);
    if (pinDef?.type === 'power') return true;
  }
  if (!netName) return false;
  const nc = resolveNetClassForNet(project, netName);
  if (nc.name.toLowerCase() === 'power') return true;
  return POWER_RAIL_NAME_RE.test(netName.trim());
}

export function evaluatePowerPourAndThermalDrc(project: ProjectGraph): {
  issues: RuleIssue[];
  inspections: PowerPourPadInspection[];
  spokeAmpacityA: number;
  pourLayer: CopperLayer;
  pourNetName: string;
} {
  const pourLayer = project.pcb.gndPourLayer ?? 'B.Cu';
  const pourConfig = getProjectPourConfig(project);
  const pourNetName = (pourConfig.netName ?? 'GND').trim() || 'GND';
  const isInternalPour = pourLayer !== 'F.Cu' && pourLayer !== 'B.Cu';
  const cuUm = project.pcb.stackup.copperThicknessUm || 35;
  const effectiveSpokes =
    pourConfig.connectionType === 'none'
      ? 0
      : pourConfig.connectionType === 'solid'
      ? 4
      : pourConfig.thermalSpokeCount;
  const spokeAmpacityA =
    pourConfig.connectionType === 'solid'
      ? computeThermalSpokeAmpacityA(1.2, 4, cuUm, isInternalPour)
      : computeThermalSpokeAmpacityA(
          pourConfig.thermalSpokeWidthMm,
          effectiveSpokes,
          cuUm,
          isInternalPour
        );

  if (!project.pcb.gndPourEnabled) {
    return { issues: [], inspections: [], spokeAmpacityA, pourLayer, pourNetName };
  }

  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins) {
      pinToNet.set(`${pin.componentUuid}:${pin.pinNumber}`, net.name);
    }
  }
  const compByUuid = new Map(project.components.map((c) => [c.uuid, c]));
  const issues: RuleIssue[] = [];
  const inspections: PowerPourPadInspection[] = [];

  for (const fp of project.pcb.footprints) {
    const comp = compByUuid.get(fp.uuid);
    const pads = getFootprintPadsWorldMm(fp, project.pcb.customFootprints);

    for (const pad of pads) {
      // Only pads physically present on the copper pour layer (or through-hole traversing all layers) interact with the pour
      const hitsPourLayer = pad.layer === 'All' || pad.layer === pourLayer;
      if (!hitsPourLayer) continue;

      const netName = pinToNet.get(`${fp.uuid}:${pad.pinNumber}`) ?? 'UNCONNECTED';
      const isPourNet = netName.toUpperCase() === pourNetName.toUpperCase();
      const isPower = isHighCurrentPowerPin(project, comp, pad.pinNumber, netName);
      const isThroughHole = pad.drillMm > 0 || pad.layer === 'All';
      const resolved = resolveEffectiveConstraints(project, {
        netName: netName === 'UNCONNECTED' ? undefined : netName,
        layer: pourLayer,
      });

      const padRuleIds: Array<'DRC-008' | 'DRC-009'> = [];
      let padSeverity: 'ok' | 'warning' | 'error' = 'ok';

      if (isPourNet && isPower) {
        // DRC-008: Thermal relief integrity on power pins connected to the copper pour plane
        if (pourConfig.connectionType === 'none') {
          padRuleIds.push('DRC-008');
          padSeverity = 'error';
          issues.push({
            id: `drc-thermal-none-${fp.uuid}-${pad.pinNumber}`,
            ruleId: 'DRC-008',
            domain: 'DRC',
            severity: 'error',
            message: `Yüksek akım güç pini ${fp.refdes}.${pad.pinNumber} (${netName}), ${pourLayer} bakır dolgusuna bağlı değil (bağlantı modu: Yok / izole).`,
            messageEn: `High-current power pin ${fp.refdes}.${pad.pinNumber} (${netName}) is not connected to the ${pourLayer} pour (connection mode: none / isolated).`,
            location: `${fp.refdes}.${pad.pinNumber} (${pad.xMm.toFixed(1)}, ${pad.yMm.toFixed(1)} mm · ${pourLayer})`,
            targetUuid: fp.uuid,
            winningRuleId: resolved.winningRuleId,
          });
        } else if (pourConfig.connectionType === 'solid') {
          padRuleIds.push('DRC-008');
          padSeverity = 'warning';
          issues.push({
            id: `drc-thermal-solid-${fp.uuid}-${pad.pinNumber}`,
            ruleId: 'DRC-008',
            domain: 'DRC',
            severity: 'warning',
            message: `${fp.refdes}.${pad.pinNumber} (${netName}) güç pininde termal rahatlatma (thermal relief) yok — doğrudan katı dolgu bağlantısı soğuk lehim / söküm riski oluşturur.`,
            messageEn: `${fp.refdes}.${pad.pinNumber} (${netName}) has no thermal relief: a solid pour connection risks cold joints and hard rework.`,
            location: `${fp.refdes}.${pad.pinNumber} (${pad.xMm.toFixed(1)}, ${pad.yMm.toFixed(1)} mm · ${pourLayer})`,
            targetUuid: fp.uuid,
            winningRuleId: resolved.winningRuleId,
          });
        } else {
          const violations: string[] = [];
          const violationsEn: string[] = [];
          if (pourConfig.thermalSpokeWidthMm < resolved.minThermalSpokeWidthMm - 1e-6) {
            violations.push(
              `köprü genişliği ${pourConfig.thermalSpokeWidthMm.toFixed(2)} mm < ${resolved.minThermalSpokeWidthMm.toFixed(2)} mm`
            );
            violationsEn.push(`spoke width ${pourConfig.thermalSpokeWidthMm.toFixed(2)} mm < ${resolved.minThermalSpokeWidthMm.toFixed(2)} mm`);
          }
          if (pourConfig.thermalSpokeCount < resolved.minThermalSpokeCount) {
            violations.push(
              `köprü sayısı ${pourConfig.thermalSpokeCount} < ${resolved.minThermalSpokeCount}`
            );
            violationsEn.push(`spoke count ${pourConfig.thermalSpokeCount} < ${resolved.minThermalSpokeCount}`);
          }
          if (pourConfig.thermalGapMm < resolved.minThermalGapMm - 1e-6) {
            violations.push(
              `termal boşluk ${pourConfig.thermalGapMm.toFixed(2)} mm < ${resolved.minThermalGapMm.toFixed(2)} mm`
            );
            violationsEn.push(`thermal gap ${pourConfig.thermalGapMm.toFixed(2)} mm < ${resolved.minThermalGapMm.toFixed(2)} mm`);
          }

          if (violations.length > 0) {
            padRuleIds.push('DRC-008');
            padSeverity = 'error';
            issues.push({
              id: `drc-thermal-spoke-${fp.uuid}-${pad.pinNumber}`,
              ruleId: 'DRC-008',
              domain: 'DRC',
              severity: 'error',
              message: `Güç pini termal rahatlatma ihlali (${fp.refdes}.${pad.pinNumber} · ${netName}): ${violations.join(', ')} (IPC-2152 ≈ ${spokeAmpacityA.toFixed(2)} A @ ΔT=10°C · ${resolved.winningRuleId}).`,
              messageEn: `Power pin thermal relief violation (${fp.refdes}.${pad.pinNumber} · ${netName}): ${violationsEn.join(', ')} (IPC-2152 ≈ ${spokeAmpacityA.toFixed(2)} A @ ΔT=10°C · ${resolved.winningRuleId}).`,
              location: `${fp.refdes}.${pad.pinNumber} (${pad.xMm.toFixed(1)}, ${pad.yMm.toFixed(1)} mm · ${pourLayer})`,
              targetUuid: fp.uuid,
              winningRuleId: resolved.winningRuleId,
            });
          }
        }
      } else if (!isPourNet) {
        // DRC-009: Copper pour anti-pad isolation clearance around foreign-net pads (stricter for high-current power pins)
        const reqPourClr = Math.max(resolved.minClearanceMm, resolved.minPourClearanceMm);
        if (pourConfig.clearanceMm < reqPourClr - 1e-6) {
          padRuleIds.push('DRC-009');
          padSeverity = 'error';
          const pinClassLabel = isPower
            ? `Yüksek akım güç pini ${fp.refdes}.${pad.pinNumber} (${netName})`
            : `${fp.refdes}.${pad.pinNumber} (${netName})`;
          issues.push({
            id: `drc-pour-clr-${fp.uuid}-${pad.pinNumber}`,
            ruleId: 'DRC-009',
            domain: 'DRC',
            severity: 'error',
            message: `${pinClassLabel} için ${pourLayer} (${pourNetName}) bakır dolgu izolasyon boşluğu (${pourConfig.clearanceMm.toFixed(2)} mm) kural sınırının (${reqPourClr.toFixed(2)} mm · ${resolved.winningRuleId}) altında.`,
            location: `${fp.refdes}.${pad.pinNumber} (${pad.xMm.toFixed(1)}, ${pad.yMm.toFixed(1)} mm · ${pourLayer})`,
            messageEn: `${fp.refdes}.${pad.pinNumber} (${netName}): ${pourLayer} (${pourNetName}) pour clearance ${pourConfig.clearanceMm.toFixed(2)} mm is below the rule (${reqPourClr.toFixed(2)} mm · ${resolved.winningRuleId}).`,
            targetUuid: fp.uuid,
            winningRuleId: resolved.winningRuleId,
          });
        }
      }

      if (isPower || padRuleIds.length > 0) {
        inspections.push({
          fpUuid: fp.uuid,
          refdes: fp.refdes,
          pinNumber: pad.pinNumber,
          netName,
          xMm: pad.xMm,
          yMm: pad.yMm,
          widthMm: pad.widthMm,
          heightMm: pad.heightMm,
          isPowerPin: isPower,
          isPourNet,
          isThroughHole,
          spokeAmpacityA,
          status: padSeverity,
          issueRuleIds: padRuleIds,
        });
      }
    }
  }

  return { issues, inspections, spokeAmpacityA, pourLayer, pourNetName };
}

// ── Same-Layer Copper-to-Copper Clearance & Short-Circuit Engine (DRC-010) ──

export interface CopperClearanceViolation {
  id: string;
  layer: CopperLayer;
  netA: string;
  netB: string;
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  actualGapMm: number;
  requiredGapMm: number;
  isShort: boolean;
  kind: 'track-track' | 'track-pad' | 'via-track' | 'via-via' | 'pad-pad' | 'via-pad';
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) {
    return { x: ax, y: ay, dist: Math.hypot(px - ax, py - ay) };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, dist: Math.hypot(px - x, py - y) };
}

function segmentsIntersectPoint(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { x: number; y: number } | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-10) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, y: ay + t * rY };
  }
  return null;
}

function closestPointsBetweenSegments(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { x1: number; y1: number; x2: number; y2: number; dist: number } {
  const hit = segmentsIntersectPoint(ax, ay, bx, by, cx, cy, dx, dy);
  if (hit) return { x1: hit.x, y1: hit.y, x2: hit.x, y2: hit.y, dist: 0 };

  const c1 = closestPointOnSegment(ax, ay, cx, cy, dx, dy);
  const c2 = closestPointOnSegment(bx, by, cx, cy, dx, dy);
  const c3 = closestPointOnSegment(cx, cy, ax, ay, bx, by);
  const c4 = closestPointOnSegment(dx, dy, ax, ay, bx, by);

  let best = { x1: ax, y1: ay, x2: c1.x, y2: c1.y, dist: c1.dist };
  if (c2.dist < best.dist) best = { x1: bx, y1: by, x2: c2.x, y2: c2.y, dist: c2.dist };
  if (c3.dist < best.dist) best = { x1: c3.x, y1: c3.y, x2: cx, y2: cy, dist: c3.dist };
  if (c4.dist < best.dist) best = { x1: c4.x, y1: c4.y, x2: dx, y2: dy, dist: c4.dist };
  return best;
}

/** Same-footprint pads are fixed by the library; only a real etching gap is enforced there */
const INTRA_FOOTPRINT_MIN_GAP_MM = 0.1;

export function evaluateCopperClearanceDrc(
  project: ProjectGraph,
  prebuiltModel?: PcbModel
): {
  issues: RuleIssue[];
  violations: CopperClearanceViolation[];
} {
  const issues: RuleIssue[] = [];
  const violations: CopperClearanceViolation[] = [];
  const boardMinClr = Math.max(0.08, nmToMm(project.pcb.minClearanceNm));

  const nets = extractNets(project);
  const pinToNet = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins) {
      pinToNet.set(`${pin.componentUuid}:${pin.pinNumber}`, net.name);
    }
  }

  const clearanceCache = new Map<string, number>();
  const getReqClearance = (netA: string, netB: string, layer: CopperLayer): number => {
    const kA = `${netA}|${layer}`;
    const kB = `${netB}|${layer}`;
    let cA = clearanceCache.get(kA);
    if (cA === undefined) {
      cA = resolveEffectiveConstraints(project, {
        netName: netA === 'UNCONNECTED' ? undefined : netA,
        layer,
      }).minClearanceMm;
      clearanceCache.set(kA, cA);
    }
    let cB = clearanceCache.get(kB);
    if (cB === undefined) {
      cB = resolveEffectiveConstraints(project, {
        netName: netB === 'UNCONNECTED' ? undefined : netB,
        layer,
      }).minClearanceMm;
      clearanceCache.set(kB, cB);
    }
    return Math.max(boardMinClr, cA, cB);
  };

  interface TrackSeg {
    trackUuid: string;
    netName: string;
    layer: CopperLayer;
    halfW: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }

  const trackSegs: TrackSeg[] = [];
  for (const trk of project.pcb.tracks) {
    const halfW = nmToMm(trk.widthNm) / 2;
    for (let i = 0; i < trk.points.length - 1; i++) {
      const x1 = nmToMm(trk.points[i].xNm);
      const y1 = nmToMm(trk.points[i].yNm);
      const x2 = nmToMm(trk.points[i + 1].xNm);
      const y2 = nmToMm(trk.points[i + 1].yNm);
      trackSegs.push({
        trackUuid: trk.uuid,
        netName: trk.netName,
        layer: trk.layer,
        halfW,
        x1,
        y1,
        x2,
        y2,
        minX: Math.min(x1, x2) - halfW,
        maxX: Math.max(x1, x2) + halfW,
        minY: Math.min(y1, y2) - halfW,
        maxY: Math.max(y1, y2) + halfW,
      });
    }
  }

  const seenPair = new Set<string>();
  // Escape stubs in front of fine-pitch pads follow the board minimum, not the net class
  const model = prebuiltModel ?? buildPcbModel(project);
  const neckTracks = new Set(
    model.tracks
      .filter((t) => {
        const w = resolveEffectiveConstraints(project, {
          netName: t.netName ?? undefined,
          layer: t.layers[0],
        }).minWidthMm;
        return t.widthMm <= nmToMm(project.pcb.minTrackWidthNm) + 1e-6 && isNeckDown(t, model, w);
      })
      .map((t) => t.uuid)
  );

  // 1. Track-to-Track clearance on the same copper layer
  for (let i = 0; i < trackSegs.length; i++) {
    const a = trackSegs[i];
    for (let j = i + 1; j < trackSegs.length; j++) {
      const b = trackSegs[j];
      if (a.layer !== b.layer) continue;
      if (a.netName.toUpperCase() === b.netName.toUpperCase()) continue;

      const reqClr = getReqClearance(a.netName, b.netName, a.layer);
      // Fast AABB reject
      if (
        a.maxX + reqClr < b.minX ||
        b.maxX + reqClr < a.minX ||
        a.maxY + reqClr < b.minY ||
        b.maxY + reqClr < a.minY
      ) {
        continue;
      }

      const cp = closestPointsBetweenSegments(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
      const gap = cp.dist - a.halfW - b.halfW;
      if (gap < reqClr - 1e-4) {
        const pairKey = [a.trackUuid, b.trackUuid].sort().join('|');
        if (seenPair.has(pairKey)) continue;
        seenPair.add(pairKey);

        const isShort = gap <= 0.005;
        const id = `drc-clr-tt-${a.trackUuid}-${b.trackUuid}`;
        violations.push({
          id,
          layer: a.layer,
          netA: a.netName,
          netB: b.netName,
          x1Mm: cp.x1,
          y1Mm: cp.y1,
          x2Mm: cp.x2,
          y2Mm: cp.y2,
          actualGapMm: Number(Math.max(0, gap).toFixed(3)),
          requiredGapMm: Number(reqClr.toFixed(3)),
          isShort,
          kind: 'track-track',
        });
        issues.push({
          id,
          ruleId: 'DRC-010',
          domain: 'DRC',
          severity: 'error',
          message: isShort
            ? `Bakır KISA DEVRE (${a.layer}): ${a.netName} ve ${b.netName} yolları çakışıyor!`
            : `Bakır boşluk (Clearance) ihlali (${a.layer}): ${a.netName} ↔ ${b.netName} arası ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          messageEn: isShort
            ? `Copper SHORT (${a.layer}): ${a.netName} and ${b.netName} tracks overlap!`
            : `Clearance violation (${a.layer}): ${a.netName} ↔ ${b.netName} ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          location: `${a.netName} ↔ ${b.netName} (${cp.x1.toFixed(1)}, ${cp.y1.toFixed(1)} mm · ${a.layer})`,
          targetUuid: a.trackUuid,
        });
      }
    }
  }

  // 2. Track-to-Foreign-Pad clearance on the exact pad outline (round, oval and slotted pads included)
  for (const trk of model.tracks) {
    if (trk.graphic) continue; // checked against all copper in drcGeometry
    const layer = trk.layers[0];
    const trkNet = trk.netName ?? 'UNCONNECTED';
    for (const pad of model.pads) {
      if (!pad.plated || !pad.layers.includes(layer)) continue;
      const padNet = pad.netName ?? 'UNCONNECTED';
      if (padNet !== 'UNCONNECTED' && padNet.toUpperCase() === trkNet.toUpperCase()) continue;
      if (!boxesNear(trk.box, pad.box, 1)) continue;
      const reqClr = neckTracks.has(trk.uuid) ? boardMinClr : getReqClearance(trkNet, padNet, layer);
      let near = { dist: Infinity, ax: 0, ay: 0, bx: 0, by: 0 };
      for (const poly of trk.polys) {
        const n = polyPolyNearest(poly, pad.poly);
        if (n.dist < near.dist) near = n;
      }
      if (near.dist >= reqClr - 2e-3) continue;
      const isShort = near.dist <= 0.005;
      const id = `drc-clr-tp-${trk.uuid}-${pad.uuid}`;
      violations.push({
        id,
        layer,
        netA: trkNet,
        netB: `${pad.refdes}.${pad.pinNumber} (${padNet})`,
        x1Mm: near.ax,
        y1Mm: near.ay,
        x2Mm: near.bx,
        y2Mm: near.by,
        actualGapMm: Number(near.dist.toFixed(3)),
        requiredGapMm: Number(reqClr.toFixed(3)),
        isShort,
        kind: 'track-pad',
      });
      issues.push({
        id,
        ruleId: 'DRC-010',
        domain: 'DRC',
        severity: 'error',
        message: isShort
          ? `Bakır KISA DEVRE (${layer}): ${trkNet} yolu ${pad.refdes}.${pad.pinNumber} (${padNet}) padine temas ediyor!`
          : `Yol-Pad boşluk ihlali (${layer}): ${trkNet} ↔ ${pad.refdes}.${pad.pinNumber} (${padNet}) arası ${near.dist.toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
        messageEn: isShort
          ? `Copper SHORT (${layer}): ${trkNet} track touches pad ${pad.refdes}.${pad.pinNumber} (${padNet})!`
          : `Track-pad clearance violation (${layer}): ${trkNet} ↔ ${pad.refdes}.${pad.pinNumber} (${padNet}) ${near.dist.toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
        location: `${trkNet} ↔ ${pad.refdes}.${pad.pinNumber} (${near.ax.toFixed(1)}, ${near.ay.toFixed(1)} mm · ${layer})`,
        targetUuid: trk.uuid,
      });
    }
  }

  // 3. Via-to-Foreign-Via and Via-to-Foreign-Track clearance (through-hole vias traverse all copper layers)
  for (let i = 0; i < project.pcb.vias.length; i++) {
    const va = project.pcb.vias[i];
    const ax = nmToMm(va.xNm);
    const ay = nmToMm(va.yNm);
    const ar = nmToMm(va.diameterNm) / 2;

    for (let j = i + 1; j < project.pcb.vias.length; j++) {
      const vb = project.pcb.vias[j];
      if (va.netName.toUpperCase() === vb.netName.toUpperCase()) continue;
      const bx = nmToMm(vb.xNm);
      const by = nmToMm(vb.yNm);
      const br = nmToMm(vb.diameterNm) / 2;
      const reqClr = getReqClearance(va.netName, vb.netName, 'F.Cu');
      const gap = Math.hypot(ax - bx, ay - by) - ar - br;
      if (gap < reqClr - 1e-4) {
        const isShort = gap <= 0.005;
        const id = `drc-clr-vv-${va.uuid}-${vb.uuid}`;
        violations.push({
          id,
          layer: 'F.Cu',
          netA: va.netName,
          netB: vb.netName,
          x1Mm: ax,
          y1Mm: ay,
          x2Mm: bx,
          y2Mm: by,
          actualGapMm: Number(Math.max(0, gap).toFixed(3)),
          requiredGapMm: Number(reqClr.toFixed(3)),
          isShort,
          kind: 'via-via',
        });
        issues.push({
          id,
          ruleId: 'DRC-010',
          domain: 'DRC',
          severity: 'error',
          message: isShort
            ? `Via KISA DEVRE: ${va.netName} ve ${vb.netName} via'ları çakışıyor!`
            : `Via-Via boşluk ihlali: ${va.netName} ↔ ${vb.netName} arası ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          messageEn: isShort
            ? `Via SHORT: ${va.netName} and ${vb.netName} vias overlap!`
            : `Via-via clearance violation: ${va.netName} ↔ ${vb.netName} ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          location: `Via ${va.netName} ↔ ${vb.netName} (${ax.toFixed(1)}, ${ay.toFixed(1)} mm)`,
          targetUuid: va.uuid,
        });
      }
    }

    for (const seg of trackSegs) {
      if (va.netName.toUpperCase() === seg.netName.toUpperCase()) continue;
      const reqClr = getReqClearance(va.netName, seg.netName, seg.layer);
      const cp = closestPointOnSegment(ax, ay, seg.x1, seg.y1, seg.x2, seg.y2);
      const gap = cp.dist - ar - seg.halfW;
      if (gap < reqClr - 1e-4) {
        const pairKey = `vt|${va.uuid}|${seg.trackUuid}`;
        if (seenPair.has(pairKey)) continue;
        seenPair.add(pairKey);

        const isShort = gap <= 0.005;
        const id = `drc-clr-vt-${va.uuid}-${seg.trackUuid}`;
        violations.push({
          id,
          layer: seg.layer,
          netA: va.netName,
          netB: seg.netName,
          x1Mm: ax,
          y1Mm: ay,
          x2Mm: cp.x,
          y2Mm: cp.y,
          actualGapMm: Number(Math.max(0, gap).toFixed(3)),
          requiredGapMm: Number(reqClr.toFixed(3)),
          isShort,
          kind: 'via-track',
        });
        issues.push({
          id,
          ruleId: 'DRC-010',
          domain: 'DRC',
          severity: 'error',
          message: isShort
            ? `Via-Yol KISA DEVRE (${seg.layer}): ${va.netName} via'sı ${seg.netName} yoluna değiyor!`
            : `Via-Yol boşluk ihlali (${seg.layer}): ${va.netName} ↔ ${seg.netName} arası ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          messageEn: isShort
            ? `Via-track SHORT (${seg.layer}): ${va.netName} via touches the ${seg.netName} track!`
            : `Via-track clearance violation (${seg.layer}): ${va.netName} ↔ ${seg.netName} ${Math.max(0, gap).toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
          location: `Via ${va.netName} ↔ ${seg.netName} (${ax.toFixed(1)}, ${ay.toFixed(1)} mm · ${seg.layer})`,
          targetUuid: va.uuid,
        });
      }
    }
  }

  // 4. Pad-to-Pad and 5. Via-to-Pad clearance on exact pad shapes
  const reportPadPair = (
    kind: 'pad-pad' | 'via-pad',
    id: string,
    layer: CopperLayer,
    labelA: string,
    labelB: string,
    near: ReturnType<typeof polyPolyNearest>,
    reqClr: number,
    targetUuid: string
  ) => {
    const isShort = near.dist <= 0.005;
    violations.push({
      id,
      layer,
      netA: labelA,
      netB: labelB,
      x1Mm: near.ax,
      y1Mm: near.ay,
      x2Mm: near.bx,
      y2Mm: near.by,
      actualGapMm: Number(near.dist.toFixed(3)),
      requiredGapMm: Number(reqClr.toFixed(3)),
      isShort,
      kind,
    });
    issues.push({
      id,
      ruleId: 'DRC-010',
      domain: 'DRC',
      severity: 'error',
      message: isShort
        ? `Bakır KISA DEVRE (${layer}): ${labelA} ile ${labelB} temas ediyor!`
        : `${kind === 'pad-pad' ? 'Pad-Pad' : 'Via-Pad'} boşluk ihlali (${layer}): ${labelA} ↔ ${labelB} arası ${near.dist.toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
      messageEn: isShort
        ? `Copper SHORT (${layer}): ${labelA} touches ${labelB}!`
        : `${kind === 'pad-pad' ? 'Pad-pad' : 'Via-pad'} clearance violation (${layer}): ${labelA} ↔ ${labelB} ${near.dist.toFixed(2)} mm < ${reqClr.toFixed(2)} mm.`,
      location: `${labelA} ↔ ${labelB} (${near.ax.toFixed(1)}, ${near.ay.toFixed(1)} mm · ${layer})`,
      targetUuid,
    });
  };
  const copperPads = model.pads.filter((p) => p.plated);
  const sameNet = (a: string | null, b: string | null) =>
    a !== null && b !== null && a.toUpperCase() === b.toUpperCase();
  for (let i = 0; i < copperPads.length; i++) {
    const a = copperPads[i];
    for (let j = i + 1; j < copperPads.length; j++) {
      const b = copperPads[j];
      const sameFp = a.fpUuid === b.fpUuid;
      if (sameNet(a.netName, b.netName) || (sameFp && a.pinNumber === b.pinNumber)) continue;
      const layer = a.layers.find((l) => b.layers.includes(l));
      if (!layer || !boxesNear(a.box, b.box, 1)) continue;
      const reqClr = sameFp
        ? INTRA_FOOTPRINT_MIN_GAP_MM
        : getReqClearance(a.netName ?? 'UNCONNECTED', b.netName ?? 'UNCONNECTED', layer);
      const near = polyPolyNearest(a.poly, b.poly);
      if (near.dist < reqClr - 1e-4) {
        reportPadPair(
          'pad-pad',
          `drc-clr-pp-${a.uuid}-${b.uuid}`,
          layer,
          `${a.refdes}.${a.pinNumber} (${a.netName ?? '-'})`,
          `${b.refdes}.${b.pinNumber} (${b.netName ?? '-'})`,
          near,
          reqClr,
          a.fpUuid
        );
      }
    }
  }
  for (const v of model.vias) {
    for (const p of copperPads) {
      if (sameNet(v.netName, p.netName)) continue;
      const layer = p.layers[0];
      if (!boxesNear(v.box, p.box, 1)) continue;
      const reqClr = getReqClearance(v.netName ?? 'UNCONNECTED', p.netName ?? 'UNCONNECTED', layer);
      const near = polyPolyNearest(v.poly, p.poly);
      if (near.dist < reqClr - 1e-4) {
        reportPadPair(
          'via-pad',
          `drc-clr-vp-${v.uuid}-${p.uuid}`,
          layer,
          `Via ${v.netName ?? '-'}`,
          `${p.refdes}.${p.pinNumber} (${p.netName ?? '-'})`,
          near,
          reqClr,
          v.uuid
        );
      }
    }
  }

  const byId = new Map(violations.map((v) => [v.id, v]));
  for (const issue of issues) {
    const v = byId.get(issue.id);
    if (v) issue.atMm = { x: (v.x1Mm + v.x2Mm) / 2, y: (v.y1Mm + v.y2Mm) / 2, layer: v.layer };
  }
  return { issues, violations };
}

// ── DRC (Design Rules Check) ────────────────────────────────────────────────

export function runDrc(
  project: ProjectGraph,
  prebuilt?: { model?: PcbModel; zones?: FilledZone[] }
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const model = prebuilt?.model ?? buildPcbModel(project);
  const zones = prebuilt?.zones ?? fillCopperZones(project, model);
  const hasCustomOutline = (project.pcb.outlinePolygonMm?.length ?? 0) >= 3;
  const boardW = nmToMm(project.pcb.widthNm);
  const boardH = nmToMm(project.pcb.heightNm);
  const minWidthMm = nmToMm(project.pcb.minTrackWidthNm);

  // 1. Footprints outside board outline or too close to edge (< 0.5 mm)
  for (const fp of project.pcb.footprints) {
    const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
    const cx = nmToMm(fp.xNm);
    const cy = nmToMm(fp.yNm);
    const halfW = (fp.rotation === 90 || fp.rotation === 270 ? def.courtyardH : def.courtyardW) / 2;
    const halfH = (fp.rotation === 90 || fp.rotation === 270 ? def.courtyardW : def.courtyardH) / 2;

    // Connectors that must overhang the edge (edge-launch SMA, USB) opt out via packageType
    const courtyard = rectPoly(cx - halfW, cy - halfH, cx + halfW, cy + halfH);
    const violatesEdge = def.edgeOverhang
      ? false
      : hasCustomOutline
      ? courtyard.some((c) => !pointInPoly(c.x, c.y, model.outline))
      : cx - halfW < 0.5 ||
        cx + halfW > boardW - 0.5 ||
        cy - halfH < 0.5 ||
        cy + halfH > boardH - 0.5;
    if (violatesEdge) {
      issues.push({
        id: `drc-edge-${fp.uuid}`,
        atMm: { x: cx, y: cy },
        ruleId: 'DRC-001',
        domain: 'DRC',
        severity: 'error',
        message: `${fp.refdes} kart kenar boşluğu ihlali (< 0.5 mm) veya kart sınırı dışında.`,
        messageEn: `${fp.refdes} is closer than 0.5 mm to the board edge or outside the board.`,
        location: `${fp.refdes} (${cx.toFixed(1)}, ${cy.toFixed(1)} mm)`,
        targetUuid: fp.uuid,
      });
    }
  }

  // 2. Courtyard overlap check
  for (let i = 0; i < project.pcb.footprints.length; i++) {
    for (let j = i + 1; j < project.pcb.footprints.length; j++) {
      const a = project.pcb.footprints[i];
      const b = project.pcb.footprints[j];
      const defA = resolveFootprintDef(a.footprintId, project.pcb.customFootprints);
      const defB = resolveFootprintDef(b.footprintId, project.pcb.customFootprints);
      const ax = nmToMm(a.xNm);
      const ay = nmToMm(a.yNm);
      const bx = nmToMm(b.xNm);
      const by = nmToMm(b.yNm);
      const aw = (a.rotation === 90 || a.rotation === 270 ? defA.courtyardH : defA.courtyardW) / 2;
      const ah = (a.rotation === 90 || a.rotation === 270 ? defA.courtyardW : defA.courtyardH) / 2;
      const bw = (b.rotation === 90 || b.rotation === 270 ? defB.courtyardH : defB.courtyardW) / 2;
      const bh = (b.rotation === 90 || b.rotation === 270 ? defB.courtyardW : defB.courtyardH) / 2;

      // Parts on opposite sides only collide when one of them has through-hole leads
      const hasLeads = (d: typeof defA) => d.pads.some((p) => p.drillMm > 0);
      if (a.layer !== b.layer && !hasLeads(defA) && !hasLeads(defB)) continue;
      if (Math.abs(ax - bx) < aw + bw - 0.1 && Math.abs(ay - by) < ah + bh - 0.1) {
        issues.push({
          id: `drc-overlap-${a.uuid}-${b.uuid}`,
          atMm: { x: (ax + bx) / 2, y: (ay + by) / 2 },
          ruleId: 'DRC-002',
          domain: 'DRC',
          severity: 'error',
          message: `Bileşen yerleşim çakışması (Courtyard overlap): ${a.refdes} ve ${b.refdes}.`,
          messageEn: `Courtyard overlap: ${a.refdes} and ${b.refdes}.`,
          location: `${a.refdes} ↔ ${b.refdes}`,
          targetUuid: a.uuid,
        });
      }
    }
  }

  // 3. Track minimum width check using Scoped Rule Engine (CHK-05: netclass/net/layer priority)
  for (const trk of project.pcb.tracks) {
    const wMm = nmToMm(trk.widthNm);
    const resolved = resolveEffectiveConstraints(project, {
      netName: trk.netName,
      layer: trk.layer,
    });
    const reqMinWidth = Math.max(minWidthMm, resolved.minWidthMm);
    if (wMm < reqMinWidth - 1e-6) {
      const copper = model.tracks.find((t) => t.uuid === trk.uuid);
      if (copper && wMm >= minWidthMm - 1e-6 && isNeckDown(copper, model, reqMinWidth)) continue;
      const mid = trk.points[Math.floor(trk.points.length / 2)];
      issues.push({
        ...(mid ? { atMm: { x: nmToMm(mid.xNm), y: nmToMm(mid.yNm), layer: trk.layer } } : {}),
        id: `drc-width-${trk.uuid}`,
        ruleId: 'DRC-003',
        domain: 'DRC',
        severity: 'error',
        message: `${trk.netName} yol genişliği (${wMm.toFixed(2)} mm) geçerli kuralın (${reqMinWidth.toFixed(2)} mm · ${resolved.winningRuleId}) altında.`,
        messageEn: `${trk.netName} track width (${wMm.toFixed(2)} mm) is below the rule (${reqMinWidth.toFixed(2)} mm · ${resolved.winningRuleId}).`,
        location: `${trk.netName} (${trk.layer})`,
        targetUuid: trk.uuid,
        winningRuleId: resolved.winningRuleId,
      });
    }
  }

  // 4. Via rules: forbidden via (e.g. RF_50OHM) & annular ring / min drill (CHK-05 / CHK-06)
  for (const via of project.pcb.vias) {
    const resolved = resolveEffectiveConstraints(project, { netName: via.netName });
    const diaMm = nmToMm(via.diameterNm);
    const drillMm = nmToMm(via.drillNm);
    const annularRingMm = (diaMm - drillMm) / 2;

    if (!resolved.viaAllowed) {
      issues.push({
        id: `drc-via-forbid-${via.uuid}`,
        ruleId: 'DRC-005',
        domain: 'DRC',
        severity: 'error',
        message: `${via.netName} ağında via kullanımına izin verilmiyor (${resolved.winningRuleId}).`,
        messageEn: `Vias are not allowed on ${via.netName} (${resolved.winningRuleId}).`,
        location: `Via ${via.netName} (${nmToMm(via.xNm).toFixed(1)}, ${nmToMm(via.yNm).toFixed(1)} mm)`,
        targetUuid: via.uuid,
        winningRuleId: resolved.winningRuleId,
      });
    }
    if (annularRingMm < resolved.minAnnularRingMm - 1e-6 || drillMm < 0.2) {
      issues.push({
        id: `drc-annular-${via.uuid}`,
        ruleId: 'DRC-006',
        domain: 'DRC',
        severity: 'error',
        message: `Via annular ring (${annularRingMm.toFixed(2)} mm) veya delik (${drillMm.toFixed(2)} mm) üretici sınırının altında (min ring ${resolved.minAnnularRingMm.toFixed(2)} mm).`,
        messageEn: `Via annular ring (${annularRingMm.toFixed(2)} mm) or drill (${drillMm.toFixed(2)} mm) is below the fabrication limit (min ring ${resolved.minAnnularRingMm.toFixed(2)} mm).`,
        location: `Via ${via.netName} (${nmToMm(via.xNm).toFixed(1)}, ${nmToMm(via.yNm).toFixed(1)} mm)`,
        targetUuid: via.uuid,
        winningRuleId: resolved.winningRuleId,
      });
    }
  }

  // 5. Keepout Zone Violation Check (DRC-007)
  const keepouts = project.pcb.keepoutZones ?? [];
  if (keepouts.length > 0) {
    for (const kz of keepouts) {
      const area = keepoutPoly(kz);
      for (const item of [...model.tracks, ...model.vias]) {
        if (kz.layer !== 'All' && !item.layers.includes(kz.layer)) continue;
        if (item.kind === 'track' ? kz.allow?.tracks : kz.allow?.vias) continue;
        const near = itemPolys(item)
          .map((p) => polyPolyNearest(p, area))
          .find((r) => r.dist <= 0);
        if (!near) continue;
        const isTrack = item.kind === 'track';
        issues.push({
          id: `drc-keepout-${isTrack ? 'trk' : 'via'}-${kz.uuid}-${item.uuid}`,
          ruleId: 'DRC-007',
          domain: 'DRC',
          severity: 'error',
          message: isTrack
            ? `${item.netName} bakır yolu yasak bölge (Keepout: ${kz.reason ?? kz.layer}) içine giriyor.`
            : `${item.netName} via'sı yasak bölge (Keepout: ${kz.reason ?? kz.layer}) içine yerleştirilmiş.`,
          messageEn: isTrack
            ? `${item.netName} track enters a keepout (${kz.reason ?? kz.layer}).`
            : `${item.netName} via is placed in a keepout (${kz.reason ?? kz.layer}).`,
          location: isTrack
            ? `${item.netName} (${item.layers[0]})`
            : `Via ${item.netName} (${near.ax.toFixed(1)}, ${near.ay.toFixed(1)} mm)`,
          targetUuid: item.uuid,
          atMm: { x: near.ax, y: near.ay, layer: item.layers[0] },
        });
      }
    }
  }

  // 6. Power Pin Thermal Relief & Copper Pour Clearance Check (DRC-008 / DRC-009)
  const pourEval = evaluatePowerPourAndThermalDrc(project);
  issues.push(...pourEval.issues);

  // 6b. Same-Layer Copper-to-Copper Clearance & Short-Circuit Check (DRC-010)
  const clearanceEval = evaluateCopperClearanceDrc(project, model);
  issues.push(...clearanceEval.issues);

  // 6c. Exact-geometry rules: edge, holes, silkscreen, dangling copper, thermals (DRC-011 … 017)
  issues.push(...evaluateGeometricDrc(project, model, zones));

  // 7. Unrouted ratsnest connections
  const ratsnest = ratsnestFromConnectivity(computeNetConnectivity(project, { model, zones }));
  const unrouted = ratsnest.filter((r) => !r.routed);
  for (let idx = 0; idx < unrouted.length; idx++) {
    const r = unrouted[idx];
    issues.push({
      id: `drc-unrouted-${r.netName}-${idx}`,
      ruleId: 'DRC-004',
      domain: 'DRC',
      severity: 'warning',
      message: `Yönlendirilmemiş bağlantı (Ratsnest): ${r.netName} ağı tamamlanmamış.`,
      messageEn: `Unrouted connection (ratsnest): ${r.netName} is not complete.`,
      location: `${r.netName} (${r.x1Mm.toFixed(1)},${r.y1Mm.toFixed(1)} → ${r.x2Mm.toFixed(1)},${r.y2Mm.toFixed(1)} mm)`,
      atMm: { x: (r.x1Mm + r.x2Mm) / 2, y: (r.y1Mm + r.y2Mm) / 2 },
    });
  }

  return applyWaiversToIssues(project, issues);
}

// ── ECO (Schematic → PCB Engineering Change Order Diff & Apply) ─────────────

export function computeEcoDiff(project: ProjectGraph): EcoChange[] {
  const changes: EcoChange[] = [];
  const physicalComps = project.components.filter((c) => c.role === 'physical');
  const pcbByUuid = new Map(project.pcb.footprints.map((f) => [f.uuid, f]));
  const schByUuid = new Map(physicalComps.map((c) => [c.uuid, c]));

  const checkPinMapWarning = (comp: SchematicComponent): string | undefined => {
    if (!comp.footprintId) return 'Footprint atanmamış (pin-map doğrulanamadı)';
    const fpDef =
      project.pcb.customFootprints?.[comp.footprintId] ??
      lookupCustomFootprint(comp.footprintId) ??
      FOOTPRINT_LIBRARY[comp.footprintId];
    if (!fpDef) return `Bilinmeyen footprint kimliği: ${comp.footprintId}`;
    const symDef = getComponentDef(comp.definitionId);
    const missingPins = symDef.pins.filter(
      (pin) => !fpDef.pads.some((pad) => pad.pinNumber === pin.number)
    );
    if (missingPins.length > 0) {
      return `Pin-map uyuşmazlığı: ${missingPins.map((p) => p.number).join(', ')} nolu pinler ${comp.footprintId} pad listesinde yok`;
    }
    return undefined;
  };

  for (const comp of physicalComps) {
    const existing = pcbByUuid.get(comp.uuid);
    const pinMapWarning = checkPinMapWarning(comp);
    if (!existing) {
      changes.push({
        type: 'add',
        componentUuid: comp.uuid,
        refdes: comp.refdes,
        footprintId: comp.footprintId,
        value: comp.value,
        pinMapWarning,
        summary: `PCB'ye yeni footprint eklenecek: ${comp.refdes} (${comp.footprintId ?? 'Atanmadı'}, ${comp.value})`,
      });
    } else if (
      existing.refdes !== comp.refdes ||
      existing.value !== comp.value ||
      existing.footprintId !== (comp.footprintId ?? existing.footprintId)
    ) {
      changes.push({
        type: 'update',
        componentUuid: comp.uuid,
        refdes: comp.refdes,
        footprintId: comp.footprintId,
        value: comp.value,
        oldValue: existing.value,
        oldFootprintId: existing.footprintId,
        pinMapWarning,
        summary: `Footprint güncellenecek: ${existing.refdes} (${existing.value}/${existing.footprintId}) → ${comp.refdes} (${comp.value}/${comp.footprintId ?? existing.footprintId})`,
      });
    }
  }

  for (const fp of project.pcb.footprints) {
    if (!schByUuid.has(fp.uuid) && !fp.boardOnly) {
      changes.push({
        type: 'remove',
        componentUuid: fp.uuid,
        refdes: fp.refdes,
        footprintId: fp.footprintId,
        value: fp.value,
        oldValue: fp.value,
        oldFootprintId: fp.footprintId,
        summary: `Şematikten kaldırılan veya sim-only yapılan eleman PCB'den silinecek: ${fp.refdes}`,
      });
    }
  }

  return changes;
}

export function applyEcoToProject(
  project: ProjectGraph,
  selectedComponentUuids?: string[]
): ProjectGraph {
  const allChanges = computeEcoDiff(project);
  const selectedSet = selectedComponentUuids ? new Set(selectedComponentUuids) : null;
  const changes = selectedSet
    ? allChanges.filter((c) => selectedSet.has(c.componentUuid))
    : allChanges;
  if (changes.length === 0) return project;

  let nextFootprints = [...project.pcb.footprints];
  let placeOffset = 0;

  for (const ch of changes) {
    if (ch.type === 'remove') {
      nextFootprints = nextFootprints.filter((f) => f.uuid !== ch.componentUuid);
    } else if (ch.type === 'update') {
      nextFootprints = nextFootprints.map((f) =>
        f.uuid === ch.componentUuid
          ? {
              ...f,
              refdes: ch.refdes,
              value: ch.value,
              footprintId: ch.footprintId ?? f.footprintId,
            }
          : f
      );
    } else if (ch.type === 'add') {
      const xMm = 14 + ((placeOffset * 9) % 30);
      const yMm = 10 + Math.floor(placeOffset / 3) * 8;
      placeOffset++;
      nextFootprints.push({
        uuid: ch.componentUuid,
        refdes: ch.refdes,
        value: ch.value,
        footprintId: ch.footprintId ?? 'R_0805',
        xNm: mmToNm(xMm),
        yNm: mmToNm(yMm),
        rotation: 0,
        layer: 'F.Cu',
      });
    }
  }

  return {
    ...project,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
    pcb: {
      ...project.pcb,
      footprints: nextFootprints,
    },
    auditLog: [
      {
        id: `aud-eco-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'ECO Uygulandı',
        module: 'PCB',
        detail: `${changes.length}/${allChanges.length} seçili değişiklik şematikten PCB'ye atomik olarak aktarıldı.`,
      },
      ...project.auditLog,
    ],
  };
}

// ── Manufacturing Generators (BOM, CPL, Gerber RS-274X, Excellon Drill) ────

export interface BomRow {
  refdes: string;
  value: string;
  footprint: string;
  mpn: string;
  manufacturer: string;
  quantity: number;
  dnp: boolean;
  license: string;
}

export function generateBomRows(project: ProjectGraph, variantId?: string): BomRow[] {
  // Strictly exclude simulation-only components (Principle #2 of HLEDA-DOC-001)
  const physical = project.components.filter((c) => c.role === 'physical');
  const grouped = new Map<string, BomRow>();

  for (const comp of physical) {
    const def = getComponentDef(comp.definitionId);
    const eff = getEffectiveComponentState(project, comp, variantId);
    const key = `${comp.definitionId}|${eff.value}|${comp.footprintId ?? 'NONE'}|${comp.mpn}|${eff.dnp ? 'DNP' : 'POP'}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.refdes = `${existing.refdes}, ${comp.refdes}`;
      existing.quantity += 1;
    } else {
      grouped.set(key, {
        refdes: comp.refdes,
        value: eff.value,
        footprint: comp.footprintId ?? 'Atanmadı',
        mpn: comp.mpn || def.mpn,
        manufacturer: def.manufacturer,
        quantity: 1,
        dnp: eff.dnp,
        license: def.license,
      });
    }
  }
  return Array.from(grouped.values());
}

const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;

export function generateBomCsv(project: ProjectGraph, variantId?: string): string {
  const rows = generateBomRows(project, variantId);
  const header = 'RefDes,Value,Footprint,MPN,Manufacturer,Quantity,DNP,License';
  const body = rows.map(
    (r) =>
      `${[r.refdes, r.value, r.footprint, r.mpn, r.manufacturer].map(csv).join(',')},${r.quantity},${r.dnp ? 'YES' : 'NO'},${csv(r.license)}`
  );
  return [header, ...body].join('\n');
}

export function generateCplCsv(project: ProjectGraph, variantId?: string): string {
  const boardH = nmToMm(project.pcb.heightNm);
  const compByUuid = new Map(project.components.map((c) => [c.uuid, c]));
  const header = 'Designator,Val,Package,Mid X (mm),Mid Y (mm),Rotation (deg),Layer';
  const body = project.pcb.footprints
    .filter((fp) => {
      const comp = compByUuid.get(fp.uuid);
      // Mounting holes, fiducials and logos are not picked from a reel
      if (fp.boardOnly) return false;
      if (!comp) return true;
      return !getEffectiveComponentState(project, comp, variantId).dnp;
    })
    .map((fp) => {
      const comp = compByUuid.get(fp.uuid);
      const val = comp ? getEffectiveComponentState(project, comp, variantId).value : fp.value;
      const layer = fp.layer === 'F.Cu' ? 'top' : 'bottom';
      const midY = boardH - nmToMm(fp.yNm);
      return `${csv(fp.refdes)},${csv(val)},${csv(fp.footprintId)},${nmToMm(fp.xNm).toFixed(3)},${midY.toFixed(3)},${fp.rotation},${layer}`;
    });
  return [header, ...body].join('\n');
}

export {
  generateExcellonDrill,
  generateGerberCopper,
  generateGerberOutline,
  generateGerberSilkscreen,
  generateGerberSolderMask,
  generateGerberSolderPaste,
  generateIpc356,
} from './gerber';

/** Every file the board house needs, from one shared copper model */
export function generateFabricationFiles(project: ProjectGraph): Record<string, string> {
  const ctx = buildFabContext(project);
  const files: Record<string, string> = {};
  for (const lyr of ctx.model.layers) {
    files[`fabrication/${lyr}.gbr`] = generateGerberCopper(project, lyr, ctx);
  }
  files['fabrication/F.Mask.gbr'] = generateGerberSolderMask(project, 'F.Mask', ctx);
  files['fabrication/B.Mask.gbr'] = generateGerberSolderMask(project, 'B.Mask', ctx);
  files['fabrication/F.Paste.gbr'] = generateGerberSolderPaste(project, 'F.Paste', ctx);
  files['fabrication/B.Paste.gbr'] = generateGerberSolderPaste(project, 'B.Paste', ctx);
  files['fabrication/F.SilkS.gbr'] = generateGerberSilkscreen(project, 'F.SilkS', ctx);
  files['fabrication/B.SilkS.gbr'] = generateGerberSilkscreen(project, 'B.SilkS', ctx);
  files['fabrication/Edge.Cuts.gbr'] = generateGerberOutline(project);
  const hits = collectDrillHits(ctx.model);
  for (const plating of ['PTH', 'NPTH'] as const) {
    if (hits.some((hit) => hit.plated === (plating === 'PTH'))) {
      files[`fabrication/board-${plating}.drl`] = generateExcellonDrill(project, plating, ctx);
    }
  }
  files['fabrication/netlist.ipc'] = generateIpc356(project, ctx);
  files['fabrication/board.gbrjob'] = generateGerberJob(project, Object.keys(files));
  return files;
}

export function collectGeneratedProductionFiles(
  project: ProjectGraph,
  variantId?: string,
  dfmReportMarkdown?: string
): {
  files: Record<string, string>;
  erc: RuleIssue[];
  drc: RuleIssue[];
  cam: CamReport;
  variant: ReturnType<typeof getActiveVariant>;
} {
  const erc = runErc(project);
  const drc = runDrc(project);
  const variant = getActiveVariant(project, variantId);

  const files = generateFabricationFiles(project);
  Object.assign(files, generateDocumentationFiles(project));
  const cam = verifyFabrication(project, files);
  files['assembly/BOM.csv'] = generateBomCsv(project, variant.id);
  files['assembly/CPL_PickAndPlace.csv'] = generateCplCsv(project, variant.id);
  files['cad/board.kicad_pcb'] = generateKicadPcbSExpr(project);
  files['verification/circuit.cir'] = generateSpiceNetlist(project);
  if (dfmReportMarkdown !== undefined) {
    files['dfm/DFM_Report.md'] = dfmReportMarkdown;
  }

  return { files, erc, drc, cam, variant };
}

export function generateReleaseManifest(
  project: ProjectGraph,
  variantId?: string,
  options?: { dfmReportMarkdown?: string }
): string {
  const { files, erc, drc, cam, variant } = collectGeneratedProductionFiles(
    project,
    variantId,
    options?.dfmReportMarkdown
  );

  const fabricationArtifacts: Record<string, { sha256: string }> = {};
  for (const [path, content] of Object.entries(files)) {
    if (path.startsWith('fabrication/')) {
      fabricationArtifacts[path] = { sha256: computeSha256Hex(content) };
    }
  }

  const activeErcErrors = erc.filter((e) => e.severity === 'error' && !e.waived).length;
  const activeDrcErrors = drc.filter((d) => d.severity === 'error' && !d.waived).length;
  const waivedCount = [...erc, ...drc].filter((i) => i.waived).length;

  const packageStructure: Record<string, Record<string, { sha256: string }>> = {
    fabrication: fabricationArtifacts,
    assembly: {
      'assembly/BOM.csv': { sha256: computeSha256Hex(files['assembly/BOM.csv']) },
      'assembly/CPL_PickAndPlace.csv': {
        sha256: computeSha256Hex(files['assembly/CPL_PickAndPlace.csv']),
      },
    },
    cad: {
      'cad/board.kicad_pcb': { sha256: computeSha256Hex(files['cad/board.kicad_pcb']) },
    },
    verification: {
      'verification/circuit.cir': {
        sha256: computeSha256Hex(files['verification/circuit.cir']),
      },
    },
  };
  const docs = Object.keys(files).filter((f) => f.startsWith('documentation/'));
  if (docs.length > 0) {
    packageStructure.documentation = Object.fromEntries(
      docs.map((f) => [f, { sha256: computeSha256Hex(files[f]) }])
    );
  }
  if (files['dfm/DFM_Report.md'] !== undefined) {
    packageStructure.dfm = {
      'dfm/DFM_Report.md': { sha256: computeSha256Hex(files['dfm/DFM_Report.md']) },
    };
  }

  return JSON.stringify(
    {
      manifestVersion: '1.1',
      schema: 'hendeselab-release-v1',
      platform: 'HendeseLab EDA',
      toolVersion: '1.0.0',
      projectUuid: project.uuid,
      projectName: project.name,
      revision: project.revision,
      variant: { id: variant.id, name: variant.name, dnpCount: variant.dnpComponentUuids.length },
      stackup: {
        name: project.pcb.stackup.name,
        layers: project.pcb.stackup.layers,
        thicknessMm: project.pcb.stackup.thicknessMm,
      },
      generatedAt: new Date().toISOString(),
      verification: {
        ercErrors: activeErcErrors,
        drcErrors: activeDrcErrors,
        drcWarnings: drc.filter((d) => d.severity === 'warning' && !d.waived).length,
        waivedCount,
        camVerified: cam.ok,
        camNetsChecked: cam.netsChecked,
        camFindings: cam.findings.map((f) => f.messageEn),
        releaseGatePassed: activeErcErrors === 0 && activeDrcErrors === 0 && cam.ok,
      },
      packageStructure,
      artifacts: {
        'F.Cu.gbr': fabricationArtifacts['fabrication/F.Cu.gbr'],
        'board-PTH.drl': fabricationArtifacts['fabrication/board-PTH.drl'],
        'circuit.cir': { sha256: computeSha256Hex(files['verification/circuit.cir']) },
      },
    },
    null,
    2
  );
}

// ── Project Serialization & Legacy .aitium.json Schema 1 Migration ──────────

export function serializeProject(project: ProjectGraph): string {
  return JSON.stringify(project, null, 2);
}

export function parseProjectJson(
  raw: string,
  fallbackBase: () => ProjectGraph
): { project: ProjectGraph; migratedFromLegacy: boolean; report: string } {
  const sec = validateImportSecurity(raw);
  if (!sec.ok) {
    throw new Error(sec.error);
  }
  const parsed: unknown = JSON.parse(raw);

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Proje dosyası geçerli bir nesne değil.');
  }

  const obj = parsed as Record<string, unknown>;

  // Case 1: Native HendeseLab EDA ProjectGraph v1 (.hleda.json) with element-level validation (O5)
  // Earlier versions wrote another prefix in front of "-v1"; the content is the same
  if (typeof obj.format === 'string' && /^[a-z]+-v1$/.test(obj.format) && obj.schemaVersion === 1) {
    if (!Array.isArray(obj.components) || !Array.isArray(obj.wires) || !obj.pcb || typeof obj.pcb !== 'object') {
      throw new Error('Bozuk hleda-v1 şeması: components, wires veya pcb alanı eksik.');
    }
    if (typeof obj.uuid !== 'string' || typeof obj.name !== 'string') {
      throw new Error('Bozuk hleda-v1 şeması: proje uuid veya name alanı geçersiz.');
    }

    for (let i = 0; i < obj.components.length; i++) {
      const c = obj.components[i] as Record<string, unknown> | null;
      if (
        !c ||
        typeof c !== 'object' ||
        typeof c.uuid !== 'string' ||
        !c.uuid.trim() ||
        typeof c.definitionId !== 'string' ||
        !c.definitionId.trim() ||
        typeof c.refdes !== 'string' ||
        typeof c.value !== 'string' ||
        typeof c.x !== 'number' ||
        !Number.isFinite(c.x) ||
        typeof c.y !== 'number' ||
        !Number.isFinite(c.y) ||
        typeof c.rotation !== 'number' ||
        !Number.isFinite(c.rotation)
      ) {
        throw new Error(
          `Bozuk bileşen kaydı (components[${i}]): uuid, definitionId, refdes, value veya sayısal konum (x/y/rotation) eksik ya da geçersiz.`
        );
      }
    }

    for (let i = 0; i < obj.wires.length; i++) {
      const w = obj.wires[i] as Record<string, unknown> | null;
      if (!w || typeof w !== 'object' || typeof w.uuid !== 'string' || !Array.isArray(w.points)) {
        throw new Error(`Bozuk kablo kaydı (wires[${i}]): uuid veya points dizisi geçersiz.`);
      }
      for (const pt of w.points) {
        const p = pt as Record<string, unknown> | null;
        if (!p || typeof p.x !== 'number' || !Number.isFinite(p.x) || typeof p.y !== 'number' || !Number.isFinite(p.y)) {
          throw new Error(`Bozuk kablo noktası (wires[${i}]): sayısal x/y koordinatı geçersiz.`);
        }
      }
    }

    const pcb = obj.pcb as Record<string, unknown>;
    if (
      typeof pcb.widthNm !== 'number' ||
      !Number.isFinite(pcb.widthNm) ||
      pcb.widthNm <= 0 ||
      typeof pcb.heightNm !== 'number' ||
      !Number.isFinite(pcb.heightNm) ||
      pcb.heightNm <= 0 ||
      !Array.isArray(pcb.footprints) ||
      !Array.isArray(pcb.tracks) ||
      !Array.isArray(pcb.vias) ||
      !pcb.stackup ||
      typeof pcb.stackup !== 'object'
    ) {
      throw new Error('Bozuk PCB tanımı: geçerli boyutlar, stackup veya footprints/tracks/vias dizileri eksik.');
    }

    for (let i = 0; i < pcb.footprints.length; i++) {
      const fp = pcb.footprints[i] as Record<string, unknown> | null;
      if (
        !fp ||
        typeof fp !== 'object' ||
        typeof fp.uuid !== 'string' ||
        typeof fp.footprintId !== 'string' ||
        typeof fp.xNm !== 'number' ||
        !Number.isFinite(fp.xNm) ||
        typeof fp.yNm !== 'number' ||
        !Number.isFinite(fp.yNm)
      ) {
        throw new Error(`Bozuk PCB footprint kaydı (pcb.footprints[${i}]).`);
      }
    }

    return {
      project: { ...(obj as unknown as ProjectGraph), format: 'hleda-v1' },
      migratedFromLegacy: false,
      report: `ProjectGraph v1 kayıpsız yüklendi (${obj.components.length} bileşen, ${obj.wires.length} kablo).`,
    };
  }

  // Case 2: Legacy .aitium.json (Schema 1) migration (FR-01 / Section 05)
  if (obj.schema_version === 1 && typeof obj.r_ohm === 'number' && typeof obj.c_farad === 'number') {
    const legacy = obj as unknown as LegacyAitiumProject;
    if (legacy.r_ohm <= 0 || legacy.c_farad <= 0) {
      throw new Error('Eski .aitium.json dosyasında R veya C değeri pozitif değil.');
    }
    const base = fallbackBase();
    const migrated: ProjectGraph = {
      ...base,
      name: legacy.name || 'Migrated_Aitium_RC',
      description: `Eski .aitium.json (şema 1) dosyasından göç edildi. ${legacy.notes ?? ''}`.trim(),
      updatedAt: new Date().toISOString(),
      components: base.components.map((c) => {
        if (c.refdes === 'R1') return { ...c, value: `${legacy.r_ohm}` };
        if (c.refdes === 'C1') return { ...c, value: `${legacy.c_farad}` };
        return c;
      }),
      pcb: {
        ...base.pcb,
        footprints: base.pcb.footprints.map((f) => {
          if (f.refdes === 'R1') return { ...f, value: `${legacy.r_ohm}` };
          if (f.refdes === 'C1') return { ...f, value: `${legacy.c_farad}` };
          return f;
        }),
      },
      auditLog: [
        {
          id: `aud-mig-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'Şema Göçü (.aitium.json → .hleda)',
          module: 'Project',
          detail: `R=${legacy.r_ohm} Ω, C=${legacy.c_farad} F kayıpsız aktarıldı.`,
        },
        ...base.auditLog,
      ],
    };
    return {
      project: migrated,
      migratedFromLegacy: true,
      report: `Legacy .aitium.json (schema_version=1) başarıyla ProjectGraph v1'e dönüştürüldü (R=${legacy.r_ohm} Ω, C=${legacy.c_farad} F).`,
    };
  }

  throw new Error(
    'Desteklenmeyen veya bozuk proje şeması: ne hleda-v1 ne de legacy aitium schema_version=1 ile eşleşiyor.'
  );
}

// ── KiCad-Grade PCB Interactive Routing Geometry & .kicad_pcb Export ────────

export function computeRouteSegment(
  start: { xMm: number; yMm: number },
  end: { xMm: number; yMm: number },
  posture: RoutePosture = '45-deg',
  flipCorner: boolean = false
): Array<{ xMm: number; yMm: number }> {
  const dx = end.xMm - start.xMm;
  const dy = end.yMm - start.yMm;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);

  if (adx < 1e-6 && ady < 1e-6) {
    return [{ xMm: start.xMm, yMm: start.yMm }];
  }

  if (posture === 'free' || adx < 1e-6 || ady < 1e-6) {
    return [start, end];
  }

  if (posture === '90-deg') {
    const corner = flipCorner
      ? { xMm: start.xMm, yMm: end.yMm }
      : { xMm: end.xMm, yMm: start.yMm };
    return [start, corner, end];
  }

  // Authentic KiCad 45° mitred corner routing
  if (Math.abs(adx - ady) < 1e-6) {
    return [start, end];
  }

  const diag = Math.min(adx, ady);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);

  if (!flipCorner) {
    // Diagonal 45° leg first, then orthogonal leg
    const corner = {
      xMm: Number((start.xMm + sx * diag).toFixed(4)),
      yMm: Number((start.yMm + sy * diag).toFixed(4)),
    };
    return [start, corner, end];
  }

  // Orthogonal leg first, then 45° diagonal leg
  const corner =
    adx > ady
      ? { xMm: Number((end.xMm - sx * diag).toFixed(4)), yMm: start.yMm }
      : { xMm: start.xMm, yMm: Number((end.yMm - sy * diag).toFixed(4)) };
  return [start, corner, end];
}

export function computeTrackLengthMm(
  points: Array<{ xNm: number; yNm: number }>
): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = nmToMm(points[i].xNm - points[i - 1].xNm);
    const dy = nmToMm(points[i].yNm - points[i - 1].yNm);
    total += Math.hypot(dx, dy);
  }
  return total;
}

export { generateKicadPcbSExpr } from './kicadExport';

// ── Rubber-Band Dragging (Default Connected / Ctrl-Held Detached) ───────────

function dedupeNmPoints(pts: Array<{ xNm: number; yNm: number }>): Array<{ xNm: number; yNm: number }> {
  const out: Array<{ xNm: number; yNm: number }> = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.xNm - prev.xNm, p.yNm - prev.yNm) > 10_000) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Updates PCB copper tracks when dragging a footprint from its drag-start snapshot.
 * - detach = true (Ctrl held): copper tracks stay in place (footprint detaches from tracks).
 * - detach = false (default): connected track endpoints extend with KiCad posture routing.
 */
export function movePcbTracksForFootprintDrag(
  baseFp: PcbFootprintInstance,
  baseTracks: PcbTrack[],
  nextXNm: number,
  nextYNm: number,
  detach: boolean,
  posture: RoutePosture = '45-deg'
): PcbTrack[] {
  if (detach) return baseTracks;
  if (baseFp.xNm === nextXNm && baseFp.yNm === nextYNm) return baseTracks;

  const oldPads = getFootprintPadsWorldMm(baseFp);
  const movedFp: PcbFootprintInstance = { ...baseFp, xNm: nextXNm, yNm: nextYNm };
  const newPads = getFootprintPadsWorldMm(movedFp);

  const PAD_TOL_MM = 0.55;
  const matchPadIndex = (ptNm: { xNm: number; yNm: number }, trackLayer: CopperLayer): number => {
    const px = nmToMm(ptNm.xNm);
    const py = nmToMm(ptNm.yNm);
    let bestIdx = -1;
    let bestDist = PAD_TOL_MM;
    for (let i = 0; i < oldPads.length; i++) {
      const pad = oldPads[i];
      if (pad.layer !== 'All' && pad.layer !== trackLayer) continue;
      const d = Math.hypot(px - pad.xMm, py - pad.yMm);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const dxNm = nextXNm - baseFp.xNm;
  const dyNm = nextYNm - baseFp.yNm;

  return baseTracks.map((trk) => {
    if (trk.points.length < 2) return trk;
    const startPadIdx = matchPadIndex(trk.points[0], trk.layer);
    const endPadIdx = matchPadIndex(trk.points[trk.points.length - 1], trk.layer);

    if (startPadIdx === -1 && endPadIdx === -1) return trk;

    if (startPadIdx !== -1 && endPadIdx !== -1) {
      return {
        ...trk,
        points: trk.points.map((p) => ({ xNm: p.xNm + dxNm, yNm: p.yNm + dyNm })),
      };
    }

    if (startPadIdx !== -1) {
      const np = newPads[startPadIdx];
      const anchor = {
        xMm: nmToMm(trk.points[1].xNm),
        yMm: nmToMm(trk.points[1].yNm),
      };
      const routed = computeRouteSegment({ xMm: np.xMm, yMm: np.yMm }, anchor, posture, false).map(
        (p) => ({ xNm: mmToNm(p.xMm), yNm: mmToNm(p.yMm) })
      );
      return {
        ...trk,
        points: dedupeNmPoints([...routed, ...trk.points.slice(2)]),
      };
    }

    const np = newPads[endPadIdx];
    const anchorIdx = trk.points.length - 2;
    const anchor = {
      xMm: nmToMm(trk.points[anchorIdx].xNm),
      yMm: nmToMm(trk.points[anchorIdx].yNm),
    };
    const routed = computeRouteSegment(anchor, { xMm: np.xMm, yMm: np.yMm }, posture, true).map(
      (p) => ({ xNm: mmToNm(p.xMm), yNm: mmToNm(p.yMm) })
    );
    return {
      ...trk,
      points: dedupeNmPoints([...trk.points.slice(0, anchorIdx), ...routed]),
    };
  });
}

// ── KiCad-Style Schematic Menu Pure Operations ──────────────────────────────

/**
 * Deterministic schematic auto-annotation sorted by Sheet Order -> Y (top-to-bottom) -> X (left-to-right).
 * Synchronizes matching PCB footprint RefDes automatically.
 */
export function annotateSchematic(
  project: ProjectGraph,
  startNumber = 1
): { project: ProjectGraph; updatedCount: number } {
  const sheets = getProjectSheets(project);
  const sheetOrder = new Map(sheets.map((s, idx) => [s.id, idx]));

  const sorted = [...project.components].sort((a, b) => {
    const sa = sheetOrder.get(getItemSheetId(a, DEFAULT_SHEET_ID)) ?? 0;
    const sb = sheetOrder.get(getItemSheetId(b, DEFAULT_SHEET_ID)) ?? 0;
    if (sa !== sb) return sa - sb;
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.uuid.localeCompare(b.uuid);
  });

  const prefixCounters = new Map<string, number>();
  const refMap = new Map<string, string>();
  let updatedCount = 0;

  for (const comp of sorted) {
    const def = getComponentDef(comp.definitionId);
    const prefix = def.refPrefix;
    const nextNum = (prefixCounters.get(prefix) ?? startNumber - 1) + 1;
    prefixCounters.set(prefix, nextNum);
    const nextRef = `${prefix}${nextNum}`;
    refMap.set(comp.uuid, nextRef);
    if (nextRef !== comp.refdes) updatedCount += 1;
  }

  const nextComponents = project.components.map((c) => ({
    ...c,
    refdes: refMap.get(c.uuid) ?? c.refdes,
  }));
  const nextFootprints = project.pcb.footprints.map((fp) => ({
    ...fp,
    refdes: refMap.get(fp.uuid) ?? fp.refdes,
  }));

  return {
    updatedCount,
    project: {
      ...project,
      revision: project.revision + 1,
      updatedAt: new Date().toISOString(),
      components: nextComponents,
      pcb: { ...project.pcb, footprints: nextFootprints },
      auditLog: [
        {
          id: `aud-annot-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'Otomatik Numaralandırma (Annotate)',
          module: 'Circuit',
          detail: `${sorted.length} bileşen tarandı, ${updatedCount} RefDes güncellendi (başlangıç #${startNumber}).`,
        },
        ...project.auditLog,
      ],
    },
  };
}

export interface SchematicSearchMatch {
  kind: 'component' | 'wire' | 'annotation';
  uuid: string;
  sheetId: string;
  sheetName: string;
  title: string;
  subtitle: string;
}

export function findAndReplaceInSchematic(
  project: ProjectGraph,
  query: string,
  options?: {
    field?: 'all' | 'refdes' | 'value' | 'mpn' | 'net';
    replaceWith?: string;
    applyReplace?: boolean;
  }
): {
  matches: SchematicSearchMatch[];
  replacedCount: number;
  updatedProject?: ProjectGraph;
} {
  const q = query.trim();
  if (!q) return { matches: [], replacedCount: 0 };
  const ql = q.toLowerCase();
  const field = options?.field ?? 'all';
  const sheets = getProjectSheets(project);
  const sheetNameById = new Map(sheets.map((s) => [s.id, s.name]));
  const matches: SchematicSearchMatch[] = [];

  for (const c of project.components) {
    const sid = getItemSheetId(c, DEFAULT_SHEET_ID);
    const hitRef = (field === 'all' || field === 'refdes') && c.refdes.toLowerCase().includes(ql);
    const hitVal = (field === 'all' || field === 'value') && c.value.toLowerCase().includes(ql);
    const hitMpn = (field === 'all' || field === 'mpn') && c.mpn.toLowerCase().includes(ql);
    if (hitRef || hitVal || hitMpn) {
      matches.push({
        kind: 'component',
        uuid: c.uuid,
        sheetId: sid,
        sheetName: sheetNameById.get(sid) ?? 'Ana Sayfa',
        title: `${c.refdes} · ${c.value}`,
        subtitle: `MPN: ${c.mpn || '—'} · Konum (${c.x}, ${c.y})`,
      });
    }
  }

  if (field === 'all' || field === 'net') {
    for (const w of project.wires) {
      if (w.netName && w.netName.toLowerCase().includes(ql)) {
        const sid = getItemSheetId(w, DEFAULT_SHEET_ID);
        matches.push({
          kind: 'wire',
          uuid: w.uuid,
          sheetId: sid,
          sheetName: sheetNameById.get(sid) ?? 'Ana Sayfa',
          title: `Ağ: ${w.netName}`,
          subtitle: `Kablo (${w.points.length} düğüm)`,
        });
      }
    }
    for (const a of project.annotations ?? []) {
      if (a.text && a.text.toLowerCase().includes(ql)) {
        const sid = getItemSheetId(a, DEFAULT_SHEET_ID);
        matches.push({
          kind: 'annotation',
          uuid: a.uuid,
          sheetId: sid,
          sheetName: sheetNameById.get(sid) ?? 'Ana Sayfa',
          title: `${a.type}: ${a.text}`,
          subtitle: `Konum (${a.x}, ${a.y})`,
        });
      }
    }
  }

  if (!options?.applyReplace || options.replaceWith === undefined) {
    return { matches, replacedCount: 0 };
  }

  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  const rep = options.replaceWith;
  let replacedCount = 0;

  const nextComponents = project.components.map((c) => {
    let changed = false;
    let nextRef = c.refdes;
    let nextVal = c.value;
    let nextMpn = c.mpn;
    if ((field === 'all' || field === 'refdes') && re.test(c.refdes)) {
      nextRef = c.refdes.replace(re, rep);
      changed = true;
    }
    re.lastIndex = 0;
    if ((field === 'all' || field === 'value') && re.test(c.value)) {
      nextVal = c.value.replace(re, rep);
      changed = true;
    }
    re.lastIndex = 0;
    if ((field === 'all' || field === 'mpn') && re.test(c.mpn)) {
      nextMpn = c.mpn.replace(re, rep);
      changed = true;
    }
    re.lastIndex = 0;
    if (changed) replacedCount += 1;
    return changed ? { ...c, refdes: nextRef, value: nextVal, mpn: nextMpn } : c;
  });

  const nextWires =
    field === 'all' || field === 'net'
      ? project.wires.map((w) => {
          re.lastIndex = 0;
          if (w.netName && re.test(w.netName)) {
            replacedCount += 1;
            return { ...w, netName: w.netName.replace(re, rep) };
          }
          return w;
        })
      : project.wires;

  const nextAnnotations =
    field === 'all' || field === 'net'
      ? (project.annotations ?? []).map((a) => {
          re.lastIndex = 0;
          if (a.text && re.test(a.text)) {
            replacedCount += 1;
            return { ...a, text: a.text.replace(re, rep) };
          }
          return a;
        })
      : project.annotations;

  return {
    matches,
    replacedCount,
    updatedProject: {
      ...project,
      revision: project.revision + 1,
      updatedAt: new Date().toISOString(),
      components: nextComponents,
      wires: nextWires,
      annotations: nextAnnotations,
      auditLog: [
        {
          id: `aud-replace-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'Bul ve Değiştir',
          module: 'Circuit',
          detail: `"${q}" → "${rep}" (${replacedCount} öğe güncellendi).`,
        },
        ...project.auditLog,
      ],
    },
  };
}

export function cloneComponentWithOffset(
  comp: SchematicComponent,
  existing: SchematicComponent[],
  targetSheetId: string,
  preserveRefdes = false,
  offset = { dx: 2, dy: 2 }
): SchematicComponent {
  const def = getComponentDef(comp.definitionId);
  let refdes = comp.refdes;
  if (!preserveRefdes) {
    const nums = existing
      .filter((c) => c.refdes.startsWith(def.refPrefix))
      .map((c) => Number.parseInt(c.refdes.slice(def.refPrefix.length), 10))
      .filter((n) => Number.isFinite(n));
    const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    refdes = `${def.refPrefix}${nextNum}`;
  }
  return {
    ...comp,
    uuid: `cmp-${comp.definitionId}-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    refdes,
    x: comp.x + offset.dx,
    y: comp.y + offset.dy,
    sheetId: targetSheetId,
  };
}

export function backAnnotateFromPcb(
  project: ProjectGraph
): { project: ProjectGraph; syncedCount: number } {
  const fpByUuid = new Map(project.pcb.footprints.map((f) => [f.uuid, f]));
  let syncedCount = 0;
  const nextComponents = project.components.map((c) => {
    const fp = fpByUuid.get(c.uuid);
    if (!fp) return c;
    if (fp.refdes !== c.refdes || fp.footprintId !== c.footprintId || fp.value !== c.value) {
      syncedCount += 1;
      return {
        ...c,
        refdes: fp.refdes,
        footprintId: fp.footprintId,
        value: fp.value,
      };
    }
    return c;
  });

  return {
    syncedCount,
    project: {
      ...project,
      revision: project.revision + 1,
      updatedAt: new Date().toISOString(),
      components: nextComponents,
      auditLog: [
        {
          id: `aud-backeco-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: "PCB'den Geri Güncelleme (Back-Annotate)",
          module: 'Circuit',
          detail: `${syncedCount} bileşen PCB verilerinden şematiğe aktarıldı.`,
        },
        ...project.auditLog,
      ],
    },
  };
}

export function exportSheetCopyJson(project: ProjectGraph, sheetId: string): string {
  const sheets = getProjectSheets(project);
  const sheet = sheets.find((s) => s.id === sheetId) ?? sheets[0];
  const payload = {
    format: 'hleda-sheet-v1',
    exportedAt: new Date().toISOString(),
    sheet,
    components: project.components.filter((c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sheet.id),
    wires: project.wires.filter((w) => getItemSheetId(w, DEFAULT_SHEET_ID) === sheet.id),
    annotations: (project.annotations ?? []).filter(
      (a) => getItemSheetId(a, DEFAULT_SHEET_ID) === sheet.id
    ),
  };
  return JSON.stringify(payload, null, 2);
}

export function importSheetIntoProject(
  project: ProjectGraph,
  rawJson: string
): ProjectGraph {
  const parsed = JSON.parse(rawJson) as {
    format?: string;
    sheet?: SchematicSheet;
    components?: SchematicComponent[];
    wires?: SchematicWire[];
    annotations?: SchematicAnnotation[];
  };
  if (!/^[a-z]+-sheet-v1$/.test(parsed.format ?? '') || !parsed.sheet) {
    throw new Error('Geçersiz şematik sayfa dosyası (.hleda-sheet.json bekleniyor).');
  }
  const sheets = getProjectSheets(project);
  const newSheetId = `sheet-imp-${Date.now()}`;
  const newSheet: SchematicSheet = {
    ...parsed.sheet,
    id: newSheetId,
    name: `${parsed.sheet.name} (İçe Aktarılan)`,
  };
  const existingComps = [...project.components];
  const importedComps: SchematicComponent[] = [];
  for (const c of parsed.components ?? []) {
    const cloned = cloneComponentWithOffset(c, [...existingComps, ...importedComps], newSheetId, false, {
      dx: 0,
      dy: 0,
    });
    importedComps.push(cloned);
  }
  const importedWires: SchematicWire[] = (parsed.wires ?? []).map((w, idx) => ({
    ...w,
    uuid: `wire-imp-${Date.now()}-${idx}`,
    sheetId: newSheetId,
  }));
  const importedAnns: SchematicAnnotation[] = (parsed.annotations ?? []).map((a, idx) => ({
    ...a,
    uuid: `ann-imp-${Date.now()}-${idx}`,
    sheetId: newSheetId,
  }));

  return {
    ...project,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
    sheets: [...sheets, newSheet],
    activeSheetId: newSheetId,
    sheet: {
      size: newSheet.size,
      orientation: newSheet.orientation,
      company: newSheet.company,
      date: newSheet.date,
    },
    components: [...project.components, ...importedComps],
    wires: [...project.wires, ...importedWires],
    annotations: [...(project.annotations ?? []), ...importedAnns],
    auditLog: [
      {
        id: `aud-sheet-imp-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'Şematik Sayfası İçe Aktarıldı',
        module: 'Circuit',
        detail: `${newSheet.name}: ${importedComps.length} bileşen, ${importedWires.length} kablo eklendi.`,
      },
      ...project.auditLog,
    ],
  };
}

// ── Altium-Style Multi-Project Workspace Group Helpers ──────────────────────

export function createMultiProjectWorkspace(initialProjects: ProjectGraph[]): import('./types').WorkspaceGroup {
  const safeList = initialProjects.length > 0 ? initialProjects : [];
  return {
    version: 1,
    name: 'ProjectGroup_1.hldwrk',
    activeProjectId: safeList[0]?.uuid ?? '',
    projects: safeList,
  };
}

export function addProjectToWorkspace(
  group: import('./types').WorkspaceGroup,
  project: ProjectGraph
): import('./types').WorkspaceGroup {
  // Ensure unique UUID if the same template is opened twice
  const exists = group.projects.some((p) => p.uuid === project.uuid);
  const uniqueProject: ProjectGraph = exists
    ? {
        ...project,
        uuid: `${project.uuid}-${Date.now()}`,
        name: `${project.name}_${group.projects.length + 1}`,
      }
    : project;

  return {
    ...group,
    activeProjectId: uniqueProject.uuid,
    projects: [...group.projects, uniqueProject],
  };
}

export function switchActiveProjectInWorkspace(
  group: import('./types').WorkspaceGroup,
  projectId: string
): import('./types').WorkspaceGroup {
  if (!group.projects.some((p) => p.uuid === projectId)) return group;
  return {
    ...group,
    activeProjectId: projectId,
  };
}

export function updateProjectInWorkspace(
  group: import('./types').WorkspaceGroup,
  projectId: string,
  updater: (prev: ProjectGraph) => ProjectGraph
): import('./types').WorkspaceGroup {
  let changed = false;
  const nextProjects = group.projects.map((p) => {
    if (p.uuid !== projectId) return p;
    const updated = updater(p);
    if (updated !== p) changed = true;
    return updated;
  });
  return changed ? { ...group, projects: nextProjects } : group;
}

export function removeProjectFromWorkspace(
  group: import('./types').WorkspaceGroup,
  projectId: string
): import('./types').WorkspaceGroup {
  if (group.projects.length <= 1) return group;
  const remaining = group.projects.filter((p) => p.uuid !== projectId);
  const nextActive =
    group.activeProjectId === projectId ? remaining[0].uuid : group.activeProjectId;
  return {
    ...group,
    activeProjectId: nextActive,
    projects: remaining,
  };
}

export function createBlankMultiSheetProject(name = 'Yeni_Donanim_Projesi'): ProjectGraph {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const rootId = 'sheet-root';
  const powerId = 'sheet-power';
  const mcuId = 'sheet-mcu';
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: `proj-multi-${Date.now()}`,
    revision: 1,
    name,
    description: 'Çoklu sayfa hiyerarşik donanım projesi (Root + Güç + MCU).',
    updatedAt: now,
    sheet: {
      size: 'A3',
      orientation: 'landscape',
      company: '',
      date: today,
    },
    sheets: [
      { id: rootId, name: 'Root (Blok Diyagram)', size: 'A3', orientation: 'landscape', company: '', date: today },
      { id: powerId, name: 'Güç & Regülatör', size: 'A4', orientation: 'landscape', company: '', date: today },
      { id: mcuId, name: 'MCU & Arayüz', size: 'A4', orientation: 'landscape', company: '', date: today },
    ],
    activeSheetId: rootId,
    components: [
      {
        uuid: `cmp-gnd-${Date.now()}`,
        refdes: 'GND1',
        definitionId: 'gnd',
        value: '0V',
        x: 10,
        y: 12,
        rotation: 0,
        role: 'simulation-only',
        footprintId: null,
        mpn: 'SIM-GND',
        sheetId: powerId,
      },
    ],
    wires: [],
    annotations: [
      {
        uuid: `ann-blk-root-1`,
        type: 'section-box',
        sheetId: rootId,
        x: 3,
        y: 3,
        x2: 26,
        y2: 14,
        text: 'SİSTEM HİYERARŞİSİ (BLOK DİYAGRAM)',
        color: '#20B1C8',
      },
      {
        uuid: `ann-shblk-power`,
        type: 'sheet-block',
        sheetId: rootId,
        x: 5,
        y: 6,
        x2: 13,
        y2: 11,
        text: 'Güç & Regülatör',
        targetSheetId: powerId,
        color: '#E6A444',
      },
      {
        uuid: `ann-shblk-mcu`,
        type: 'sheet-block',
        sheetId: rootId,
        x: 16,
        y: 6,
        x2: 24,
        y2: 11,
        text: 'MCU & Arayüz',
        targetSheetId: mcuId,
        color: '#20B1C8',
      },
    ],
    pcb: {
      widthNm: mmToNm(80),
      heightNm: mmToNm(50),
      minTrackWidthNm: mmToNm(0.15),
      minClearanceNm: mmToNm(0.15),
      stackup: STACKUP_PRESETS[2] ?? STACKUP_PRESETS[0],
      gndPourEnabled: true,
      gndPourLayer: 'In1.Cu',
      footprints: [],
      tracks: [],
      vias: [],
    },
    auditLog: [
      {
        id: `aud-new-${Date.now()}`,
        timestamp: now,
        action: 'Yeni Çoklu Sayfa Proje',
        module: 'Project',
        detail: `${name} (3 hiyerarşik sayfa, 4 katmanlı PCB) oluşturuldu.`,
      },
    ],
  };
}

/**
 * Finds the first unoccupied schematic grid coordinate on the target sheet
 * so newly placed parts never stack directly onto existing symbols (O3).
 */
export function findNextFreeSchematicSlot(
  components: SchematicComponent[],
  sheetId: string = DEFAULT_SHEET_ID
): { x: number; y: number } {
  const onSheet = components.filter((c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sheetId);
  const isOccupied = (cx: number, cy: number) =>
    onSheet.some((c) => Math.abs(c.x - cx) < 4 && Math.abs(c.y - cy) < 3);

  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 10; col++) {
      const cx = 6 + col * 5;
      const cy = 6 + row * 4;
      if (!isOccupied(cx, cy)) {
        return { x: cx, y: cy };
      }
    }
  }
  const idx = onSheet.length;
  return { x: 8 + (idx % 8) * 5, y: 6 + Math.floor(idx / 8) * 4 };
}





