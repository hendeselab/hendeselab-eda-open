import { mmToNm, nmToMm } from './library';
import { calculateLayerImpedance, extractNets } from './math';
import { computeRatsnest, getFootprintPadsWorldMm } from './edaRules';
import { resolveEffectiveConstraints } from './services';
import type {
  CopperLayer,
  FootprintDefinition,
  PadDefinition,
  PcbFootprintInstance,
  PcbTrack,
  PcbVia,
  ProjectGraph,
} from './types';

// ── 1. Track Knife / Cut Tool (Split Track at Point with Optional Gap) ──────

function pointToSegmentDistAndProj(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number; projX: number; projY: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) {
    return { dist: Math.hypot(px - ax, py - ay), t: 0, projX: ax, projY: ay };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return { dist: Math.hypot(px - projX, py - projY), t, projX, projY };
}

export interface TrackSplitResult {
  split: boolean;
  tracks: PcbTrack[];
  cutTrackUuid?: string;
}

/**
 * Splits a PCB track cleanly into two separate tracks at the clicked board coordinate,
 * optionally carving a small isolation gap (default 0.6 mm) like Altium/KiCad trim/slice.
 */
export function splitTrackAtPoint(
  tracks: PcbTrack[],
  clickXMm: number,
  clickYMm: number,
  options?: { hitRadiusMm?: number; gapMm?: number }
): TrackSplitResult {
  const hitRadius = options?.hitRadiusMm ?? 1.25;
  const gapMm = options?.gapMm ?? 0.6;

  let bestTrackIdx = -1;
  let bestSegIdx = -1;
  let bestDist = hitRadius;
  let bestProj = { x: 0, y: 0 };

  for (let ti = 0; ti < tracks.length; ti++) {
    const trk = tracks[ti];
    for (let si = 0; si < trk.points.length - 1; si++) {
      const a = trk.points[si];
      const b = trk.points[si + 1];
      const res = pointToSegmentDistAndProj(
        clickXMm,
        clickYMm,
        nmToMm(a.xNm),
        nmToMm(a.yNm),
        nmToMm(b.xNm),
        nmToMm(b.yNm)
      );
      if (res.dist < bestDist) {
        bestDist = res.dist;
        bestTrackIdx = ti;
        bestSegIdx = si;
        bestProj = { x: res.projX, y: res.projY };
      }
    }
  }

  if (bestTrackIdx < 0 || bestSegIdx < 0) {
    return { split: false, tracks };
  }

  const target = tracks[bestTrackIdx];
  const a = target.points[bestSegIdx];
  const b = target.points[bestSegIdx + 1];
  const ax = nmToMm(a.xNm);
  const ay = nmToMm(a.yNm);
  const bx = nmToMm(b.xNm);
  const by = nmToMm(b.yNm);
  const segLen = Math.hypot(bx - ax, by - ay);

  if (segLen < 0.2) {
    return { split: false, tracks };
  }

  const ux = (bx - ax) / segLen;
  const uy = (by - ay) / segLen;
  const halfGap = Math.min(gapMm / 2, segLen * 0.22);

  const leftEnd = {
    xNm: mmToNm(bestProj.x - ux * halfGap),
    yNm: mmToNm(bestProj.y - uy * halfGap),
  };
  const rightStart = {
    xNm: mmToNm(bestProj.x + ux * halfGap),
    yNm: mmToNm(bestProj.y + uy * halfGap),
  };

  const leftPts = [...target.points.slice(0, bestSegIdx + 1), leftEnd];
  const rightPts = [rightStart, ...target.points.slice(bestSegIdx + 1)];

  const stamp = Date.now();
  const replacement: PcbTrack[] = [];
  if (leftPts.length >= 2) {
    replacement.push({
      ...target,
      uuid: `${target.uuid}-a-${stamp}`,
      points: leftPts,
    });
  }
  if (rightPts.length >= 2) {
    replacement.push({
      ...target,
      uuid: `${target.uuid}-b-${stamp}`,
      points: rightPts,
    });
  }

  const nextTracks = [
    ...tracks.slice(0, bestTrackIdx),
    ...replacement,
    ...tracks.slice(bestTrackIdx + 1),
  ];

  return {
    split: true,
    tracks: nextTracks,
    cutTrackUuid: target.uuid,
  };
}

// ── 2. Time-Domain Length Matching & Accordion Meander Track Tuning (P-07) ──

export interface NetLengthMetric {
  netName: string;
  trackCount: number;
  totalLengthMm: number;
  delayPs: number;
  layers: CopperLayer[];
}

export function computeNetLengthSummary(project: ProjectGraph): NetLengthMetric[] {
  const byNet = new Map<
    string,
    { trackCount: number; totalLengthMm: number; delayPs: number; layers: Set<CopperLayer> }
  >();

  for (const trk of project.pcb.tracks) {
    let lenMm = 0;
    for (let i = 1; i < trk.points.length; i++) {
      lenMm += Math.hypot(
        nmToMm(trk.points[i].xNm - trk.points[i - 1].xNm),
        nmToMm(trk.points[i].yNm - trk.points[i - 1].yNm)
      );
    }
    const imp = calculateLayerImpedance({
      stackup: project.pcb.stackup,
      layer: trk.layer,
      widthMm: nmToMm(trk.widthNm),
      mode: 'single-ended',
    });
    const delayPs = (lenMm / 10) * imp.propagationDelayPsPerCm;

    const entry = byNet.get(trk.netName) ?? {
      trackCount: 0,
      totalLengthMm: 0,
      delayPs: 0,
      layers: new Set<CopperLayer>(),
    };
    entry.trackCount += 1;
    entry.totalLengthMm += lenMm;
    entry.delayPs += delayPs;
    entry.layers.add(trk.layer);
    byNet.set(trk.netName, entry);
  }

  return Array.from(byNet.entries())
    .map(([netName, data]) => ({
      netName,
      trackCount: data.trackCount,
      totalLengthMm: Number(data.totalLengthMm.toFixed(3)),
      delayPs: Number(data.delayPs.toFixed(2)),
      layers: Array.from(data.layers),
    }))
    .sort((a, b) => b.totalLengthMm - a.totalLengthMm);
}

/**
 * Generates an accordion meander (trombone) pattern along the longest straight segment
 * of a PCB track to hit a requested targetLengthMm (KiCad 10 Track Tuning / Altium Accordion).
 */
export function generateLengthTunedTrack(
  track: PcbTrack,
  targetLengthMm: number,
  options?: { amplitudeMm?: number; spacingMm?: number }
): { track: PcbTrack; achievedLengthMm: number; addedLengthMm: number } {
  const ptsMm = track.points.map((p) => ({ x: nmToMm(p.xNm), y: nmToMm(p.yNm) }));
  let currentLen = 0;
  let longestSegIdx = -1;
  let longestSegLen = 0;

  for (let i = 0; i < ptsMm.length - 1; i++) {
    const segLen = Math.hypot(ptsMm[i + 1].x - ptsMm[i].x, ptsMm[i + 1].y - ptsMm[i].y);
    currentLen += segLen;
    if (segLen > longestSegLen) {
      longestSegLen = segLen;
      longestSegIdx = i;
    }
  }

  const neededExtra = targetLengthMm - currentLen;
  if (neededExtra <= 0.1 || longestSegIdx < 0 || longestSegLen < 2.0) {
    return {
      track,
      achievedLengthMm: Number(currentLen.toFixed(3)),
      addedLengthMm: 0,
    };
  }

  const a = ptsMm[longestSegIdx];
  const b = ptsMm[longestSegIdx + 1];
  const ux = (b.x - a.x) / longestSegLen;
  const uy = (b.y - a.y) / longestSegLen;
  // Normal unit vector perpendicular to segment
  const nx = -uy;
  const ny = ux;

  const pitch = Math.max(0.8, options?.spacingMm ?? Math.max(1.2, nmToMm(track.widthNm) * 3));
  const margin = Math.min(1.0, longestSegLen * 0.12);
  const usableLen = longestSegLen - margin * 2;
  const maxLobes = Math.max(1, Math.floor(usableLen / pitch));

  // Each lobe has two symmetric ramped transitions of horizontal delta `chamfer` and vertical `amp`.
  // Exact extra path length per lobe: 2 * (hypot(chamfer, amp) - chamfer).
  const requestedAmp = options?.amplitudeMm ?? Math.min(4.5, Math.max(1.2, neededExtra / (2 * maxLobes)));
  const initialAmp = Math.max(0.6, Math.min(6.0, requestedAmp));
  const lobes = Math.max(1, Math.min(maxLobes, Math.ceil(neededExtra / (1.6 * initialAmp))));

  const meanderPts: Array<{ x: number; y: number }> = [];
  const startS = margin;
  const stepS = usableLen / lobes;
  const chamfer = Math.min(stepS * 0.14, 0.35);
  const perRampExtra = neededExtra / (2 * lobes);
  // Solve hypot(chamfer, amp) - chamfer = perRampExtra  =>  amp = sqrt((perRampExtra + chamfer)^2 - chamfer^2)
  const exactAmp = Math.sqrt(Math.max(0.01, (perRampExtra + chamfer) ** 2 - chamfer ** 2));
  const calibratedAmp = Math.min(6.0, exactAmp);

  for (let k = 0; k < lobes; k++) {
    const sign = k % 2 === 0 ? 1 : -1;
    const s0 = startS + k * stepS;
    const s1 = s0 + chamfer;
    const s2 = s0 + stepS * 0.5 - chamfer;
    const s3 = s0 + stepS * 0.5;
    const s4 = s0 + stepS - chamfer * 0.5;

    const toPt = (s: number, off: number) => ({
      x: a.x + ux * s + nx * (off * sign),
      y: a.y + uy * s + ny * (off * sign),
    });

    meanderPts.push(
      toPt(s0, 0),
      toPt(s1, calibratedAmp),
      toPt(s2, calibratedAmp),
      toPt(s3, 0),
      toPt(s4, 0)
    );
  }

  const mergedMm = [
    ...ptsMm.slice(0, longestSegIdx + 1),
    ...meanderPts,
    ...ptsMm.slice(longestSegIdx + 1),
  ];

  let achieved = 0;
  for (let i = 1; i < mergedMm.length; i++) {
    achieved += Math.hypot(mergedMm[i].x - mergedMm[i - 1].x, mergedMm[i].y - mergedMm[i - 1].y);
  }

  const nextTrack: PcbTrack = {
    ...track,
    points: mergedMm.map((p) => ({ xNm: mmToNm(p.x), yNm: mmToNm(p.y) })),
  };

  return {
    track: nextTrack,
    achievedLengthMm: Number(achieved.toFixed(3)),
    addedLengthMm: Number((achieved - currentLen).toFixed(3)),
  };
}

// ── 3. Differential Pair Parallel Track Generator (P-06) ────────────────────

export function generateDiffPairTracks(params: {
  centerlineMm: Array<{ xMm: number; yMm: number }>;
  baseNetName: string;
  layer: CopperLayer;
  widthMm: number;
  gapMm: number;
}): [PcbTrack, PcbTrack] | null {
  const { centerlineMm, baseNetName, layer, widthMm, gapMm } = params;
  if (centerlineMm.length < 2) return null;

  const halfOffset = (widthMm + gapMm) / 2;
  const cleanBase = baseNetName.replace(/(_P|_N|\+|-)$/i, '') || 'DIFF';

  const posPts: Array<{ xNm: number; yNm: number }> = [];
  const negPts: Array<{ xNm: number; yNm: number }> = [];

  for (let i = 0; i < centerlineMm.length; i++) {
    const prev = centerlineMm[Math.max(0, i - 1)];
    const next = centerlineMm[Math.min(centerlineMm.length - 1, i + 1)];
    const dx = next.xMm - prev.xMm;
    const dy = next.yMm - prev.yMm;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const cur = centerlineMm[i];
    posPts.push({
      xNm: mmToNm(cur.xMm + nx * halfOffset),
      yNm: mmToNm(cur.yMm + ny * halfOffset),
    });
    negPts.push({
      xNm: mmToNm(cur.xMm - nx * halfOffset),
      yNm: mmToNm(cur.yMm - ny * halfOffset),
    });
  }

  const stamp = Date.now();
  return [
    {
      uuid: `trk-diff-p-${stamp}`,
      netName: `${cleanBase}_P`,
      layer,
      widthNm: mmToNm(widthMm),
      points: posPts,
    },
    {
      uuid: `trk-diff-n-${stamp}`,
      netName: `${cleanBase}_N`,
      layer,
      widthNm: mmToNm(widthMm),
      points: negPts,
    },
  ];
}

// ── 4. IPC-Compliant Parametric Footprint Wizard (P-02) ─────────────────────

export type FootprintWizardFamily = 'smd-2pin' | 'soic' | 'qfp' | 'header-tht' | 'mounting-hole';

export interface FootprintWizardInput {
  family: FootprintWizardFamily;
  id: string;
  name: string;
  pinCount: number;
  pitchMm: number;
  spanMm: number;
  padWidthMm: number;
  padHeightMm: number;
  drillMm?: number;
}

export function createParametricFootprint(input: FootprintWizardInput): FootprintDefinition {
  const pads: PadDefinition[] = [];
  const safeId = input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || `FP_${Date.now()}`;
  const safeName = input.name.trim() || safeId;

  if (input.family === 'smd-2pin') {
    const halfSpan = Math.max(0.4, input.spanMm / 2);
    pads.push(
      {
        pinNumber: '1',
        xMm: -halfSpan,
        yMm: 0,
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      },
      {
        pinNumber: '2',
        xMm: halfSpan,
        yMm: 0,
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      }
    );
    return {
      id: safeId,
      name: safeName,
      packageType: 'SMD',
      courtyardW: Number((input.spanMm + input.padWidthMm + 0.8).toFixed(2)),
      courtyardH: Number((input.padHeightMm + 0.8).toFixed(2)),
      pads,
    };
  }

  if (input.family === 'soic') {
    const perSide = Math.max(2, Math.floor(input.pinCount / 2));
    const halfSpan = Math.max(1.5, input.spanMm / 2);
    const totalY = (perSide - 1) * input.pitchMm;

    // Left side pins 1..N/2 (top to bottom)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(i + 1),
        xMm: -halfSpan,
        yMm: Number((-totalY / 2 + i * input.pitchMm).toFixed(3)),
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    // Right side pins N/2+1..N (bottom to top, standard IC pin numbering)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(perSide + i + 1),
        xMm: halfSpan,
        yMm: Number((totalY / 2 - i * input.pitchMm).toFixed(3)),
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    return {
      id: safeId,
      name: safeName,
      packageType: 'SMD',
      courtyardW: Number((input.spanMm + input.padWidthMm + 1.0).toFixed(2)),
      courtyardH: Number((totalY + input.padHeightMm + 1.2).toFixed(2)),
      pads,
    };
  }

  if (input.family === 'qfp') {
    const perSide = Math.max(2, Math.floor(input.pinCount / 4));
    const halfSpan = Math.max(2.5, input.spanMm / 2);
    const sideLen = (perSide - 1) * input.pitchMm;
    let pin = 1;
    // Left (top->bottom)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(pin++),
        xMm: -halfSpan,
        yMm: Number((-sideLen / 2 + i * input.pitchMm).toFixed(3)),
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    // Bottom (left->right)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(pin++),
        xMm: Number((-sideLen / 2 + i * input.pitchMm).toFixed(3)),
        yMm: halfSpan,
        widthMm: input.padHeightMm,
        heightMm: input.padWidthMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    // Right (bottom->top)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(pin++),
        xMm: halfSpan,
        yMm: Number((sideLen / 2 - i * input.pitchMm).toFixed(3)),
        widthMm: input.padWidthMm,
        heightMm: input.padHeightMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    // Top (right->left)
    for (let i = 0; i < perSide; i++) {
      pads.push({
        pinNumber: String(pin++),
        xMm: Number((sideLen / 2 - i * input.pitchMm).toFixed(3)),
        yMm: -halfSpan,
        widthMm: input.padHeightMm,
        heightMm: input.padWidthMm,
        shape: 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
    }
    const cSize = Number((input.spanMm + input.padWidthMm + 1.2).toFixed(2));
    return {
      id: safeId,
      name: safeName,
      packageType: 'SMD',
      courtyardW: cSize,
      courtyardH: cSize,
      pads,
    };
  }

  if (input.family === 'mounting-hole') {
    const drill = input.drillMm ?? 3.2;
    const dia = Math.max(drill + 1.6, input.padWidthMm);
    pads.push({
      pinNumber: '1',
      xMm: 0,
      yMm: 0,
      widthMm: dia,
      heightMm: dia,
      shape: 'round',
      drillMm: drill,
      layer: 'All',
    });
    return {
      id: safeId,
      name: safeName,
      packageType: 'THT',
      courtyardW: Number((dia + 1.0).toFixed(2)),
      courtyardH: Number((dia + 1.0).toFixed(2)),
      pads,
    };
  }

  // Pin Header THT
  const pins = Math.max(1, Math.min(40, input.pinCount));
  const totalSpan = (pins - 1) * input.pitchMm;
  const drill = input.drillMm ?? 1.0;
  for (let i = 0; i < pins; i++) {
    pads.push({
      pinNumber: String(i + 1),
      xMm: 0,
      yMm: Number((-totalSpan / 2 + i * input.pitchMm).toFixed(3)),
      widthMm: input.padWidthMm,
      heightMm: input.padHeightMm,
      shape: i === 0 ? 'rect' : 'round',
      drillMm: drill,
      layer: 'All',
    });
  }
  return {
    id: safeId,
    name: safeName,
    packageType: 'THT',
    courtyardW: Number((input.padWidthMm + 1.2).toFixed(2)),
    courtyardH: Number((totalSpan + input.padHeightMm + 1.2).toFixed(2)),
    pads,
  };
}

// ── 5. Footprint Alignment & Distribution Engine (P-03) ─────────────────────

export type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'center-x' | 'center-y' | 'distribute-h' | 'distribute-v';

export function alignOrDistributeFootprints(
  footprints: PcbFootprintInstance[],
  mode: AlignMode
): PcbFootprintInstance[] {
  const unlocked = footprints.filter((f) => !f.locked);
  if (unlocked.length < 2) return footprints;

  const xs = unlocked.map((f) => f.xNm);
  const ys = unlocked.map((f) => f.yNm);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const midX = Math.round((minX + maxX) / 2);
  const midY = Math.round((minY + maxY) / 2);

  if (mode === 'distribute-h') {
    const sorted = [...unlocked].sort((a, b) => a.xNm - b.xNm);
    const step = (maxX - minX) / (sorted.length - 1);
    const targetX = new Map<string, number>();
    sorted.forEach((f, idx) => targetX.set(f.uuid, Math.round(minX + idx * step)));
    return footprints.map((f) => (targetX.has(f.uuid) ? { ...f, xNm: targetX.get(f.uuid)! } : f));
  }

  if (mode === 'distribute-v') {
    const sorted = [...unlocked].sort((a, b) => a.yNm - b.yNm);
    const step = (maxY - minY) / (sorted.length - 1);
    const targetY = new Map<string, number>();
    sorted.forEach((f, idx) => targetY.set(f.uuid, Math.round(minY + idx * step)));
    return footprints.map((f) => (targetY.has(f.uuid) ? { ...f, yNm: targetY.get(f.uuid)! } : f));
  }

  return footprints.map((f) => {
    if (f.locked) return f;
    if (mode === 'left') return { ...f, xNm: minX };
    if (mode === 'right') return { ...f, xNm: maxX };
    if (mode === 'top') return { ...f, yNm: minY };
    if (mode === 'bottom') return { ...f, yNm: maxY };
    if (mode === 'center-x') return { ...f, xNm: midX };
    if (mode === 'center-y') return { ...f, yNm: midY };
    return f;
  });
}

// ── 6. KiCad 10 PCB Design Blocks (Reusable Sub-Circuit Layout Snippets) ────

export interface PcbDesignBlock {
  id: string;
  nameTr: string;
  nameEn: string;
  descTr: string;
  descEn: string;
  vias: Array<{ netName: string; dxMm: number; dyMm: number; diaMm: number; drillMm: number }>;
  tracks: Array<{
    netName: string;
    layer: CopperLayer;
    widthMm: number;
    ptsMm: Array<{ dxMm: number; dyMm: number }>;
  }>;
  keepout?: { dxMm: number; dyMm: number; wMm: number; hMm: number; reason: string };
}

export const PCB_DESIGN_BLOCKS: PcbDesignBlock[] = [
  {
    id: 'rf-gnd-via-fence',
    nameTr: 'RF 50Ω Coplanar Via Çiti (Via Fence)',
    nameEn: 'RF 50Ω Coplanar Via Fence',
    descTr: '50Ω RF hattının her iki yanında 2.5 mm aralıklı 8 adet korumalı GND stitching via.',
    descEn: '8 stitched GND vias spaced at 2.5 mm flanking a 50Ω RF line.',
    vias: [
      { netName: 'GND', dxMm: 0, dyMm: -2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 2.5, dyMm: -2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 5.0, dyMm: -2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 7.5, dyMm: -2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 0, dyMm: 2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 2.5, dyMm: 2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 5.0, dyMm: 2.2, diaMm: 0.7, drillMm: 0.3 },
      { netName: 'GND', dxMm: 7.5, dyMm: 2.2, diaMm: 0.7, drillMm: 0.3 },
    ],
    tracks: [
      {
        netName: 'RF_IN',
        layer: 'F.Cu',
        widthMm: 1.1,
        ptsMm: [
          { dxMm: -1, dyMm: 0 },
          { dxMm: 8.5, dyMm: 0 },
        ],
      },
    ],
  },
  {
    id: 'usb-diff-90-stub',
    nameTr: 'USB 90Ω Diferansiyel Çift Bloğu (D+/D-)',
    nameEn: 'USB 90Ω Differential Pair Block (D+/D-)',
    descTr: '0.20 mm aralıklı eşleştirilmiş USB_DP / USB_DN yönlendirme bloğu.',
    descEn: 'Coupled USB_DP / USB_DN differential pair routing snippet with 0.20 mm gap.',
    vias: [],
    tracks: [
      {
        netName: 'USB_DP',
        layer: 'F.Cu',
        widthMm: 0.3,
        ptsMm: [
          { dxMm: 0, dyMm: -0.25 },
          { dxMm: 6, dyMm: -0.25 },
          { dxMm: 8, dyMm: -2.25 },
          { dxMm: 14, dyMm: -2.25 },
        ],
      },
      {
        netName: 'USB_DN',
        layer: 'F.Cu',
        widthMm: 0.3,
        ptsMm: [
          { dxMm: 0, dyMm: 0.25 },
          { dxMm: 5.7, dyMm: 0.25 },
          { dxMm: 7.7, dyMm: -1.75 },
          { dxMm: 14, dyMm: -1.75 },
        ],
      },
    ],
  },
  {
    id: 'antenna-keepout-block',
    nameTr: 'PCB Anten Bakır Yasak Bölgesi (Keepout)',
    nameEn: 'PCB Antenna Copper Keepout Zone',
    descTr: '2.4 GHz BLE/Wi-Fi anten altı için 12×8 mm tüm katman bakır yasak bölgesi.',
    descEn: '12×8 mm all-layer copper keepout clearance for 2.4 GHz BLE/Wi-Fi antenna.',
    vias: [],
    tracks: [],
    keepout: { dxMm: 0, dyMm: 0, wMm: 12, hMm: 8, reason: '2.4GHz Antenna Keepout' },
  },
];

export function insertDesignBlockIntoProject(
  project: ProjectGraph,
  blockId: string,
  originXMm: number,
  originYMm: number
): ProjectGraph {
  const block = PCB_DESIGN_BLOCKS.find((b) => b.id === blockId);
  if (!block) return project;
  const stamp = Date.now();

  const newVias = block.vias.map((v, idx) => ({
    uuid: `via-blk-${stamp}-${idx}`,
    netName: v.netName,
    xNm: mmToNm(originXMm + v.dxMm),
    yNm: mmToNm(originYMm + v.dyMm),
    diameterNm: mmToNm(v.diaMm),
    drillNm: mmToNm(v.drillMm),
    protection: 'tented' as const,
  }));

  const newTracks = block.tracks.map((tr, idx) => ({
    uuid: `trk-blk-${stamp}-${idx}`,
    netName: tr.netName,
    layer: tr.layer,
    widthNm: mmToNm(tr.widthMm),
    points: tr.ptsMm.map((p) => ({
      xNm: mmToNm(originXMm + p.dxMm),
      yNm: mmToNm(originYMm + p.dyMm),
    })),
  }));

  const newKeepouts = block.keepout
    ? [
        ...(project.pcb.keepoutZones ?? []),
        {
          uuid: `ko-blk-${stamp}`,
          xMm: Number((originXMm + block.keepout.dxMm).toFixed(2)),
          yMm: Number((originYMm + block.keepout.dyMm).toFixed(2)),
          wMm: block.keepout.wMm,
          hMm: block.keepout.hMm,
          layer: 'All' as const,
          reason: block.keepout.reason,
        },
      ]
    : project.pcb.keepoutZones;

  return {
    ...project,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
    pcb: {
      ...project.pcb,
      vias: [...project.pcb.vias, ...newVias],
      tracks: [...project.pcb.tracks, ...newTracks],
      keepoutZones: newKeepouts,
    },
    auditLog: [
      {
        id: `aud-blk-${stamp}`,
        timestamp: new Date().toISOString(),
        action: 'PCB Tasarım Bloğu Eklendi',
        module: 'PCB',
        detail: `${block.nameTr} (${originXMm.toFixed(1)}, ${originYMm.toFixed(1)} mm) konumuna yerleştirildi.`,
      },
      ...project.auditLog,
    ],
  };
}

// ── 7. Deterministic Multi-Layer Rule-Aware PCB Auto-Router (P-09) ──────────

export { autoRouteProject } from './autorouter';
export type { AutoRouteOptions, AutoRouteResult } from './autorouter';

export function ripUpAllTracks(project: ProjectGraph): ProjectGraph {
  return {
    ...project,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
    pcb: {
      ...project.pcb,
      tracks: [],
      vias: [],
    },
    auditLog: [
      {
        id: `aud-ripup-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'PCB Yolları Temizlendi (Rip-Up)',
        module: 'PCB',
        detail: `${project.pcb.tracks.length} yol ve ${project.pcb.vias.length} via temizlendi.`,
      },
      ...project.auditLog,
    ],
  };
}
