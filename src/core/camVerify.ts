/**
 * CAM verification: rebuilds the netlist from the generated fabrication files
 * (copper images + plated holes) and compares it with the schematic. A board
 * passes only if the copper the fab will etch connects exactly what was drawn.
 */
import {
  type PolyMm,
  boxesNear,
  intersectPolys,
  islandToRegion,
  pointInIsland,
  polyBox,
  polyTouchesIsland,
  regionArea,
  shapePoly,
} from './geometry';
import { type ParsedGerber, type ParsedHole, parseExcellon, parseGerber } from './gerberParser';
import { nmToMm } from './library';
import { type PcbModel, buildPcbModel } from './pcbModel';
import type { CopperLayer, ProjectGraph } from './types';

export interface CamFinding {
  kind: 'short' | 'open' | 'missing-copper' | 'mask' | 'drill' | 'silk' | 'edge' | 'file';
  severity: 'error' | 'warning';
  message: string;
  messageEn: string;
  /** Board space (mm, Y down) */
  atMm?: { x: number; y: number };
}

export interface CamReport {
  ok: boolean;
  findings: CamFinding[];
  netsChecked: number;
  padsChecked: number;
  platedHoles: number;
  nonPlatedHoles: number;
  copperAreaMm2: Partial<Record<CopperLayer, number>>;
  layers: Record<string, ParsedGerber>;
  holes: { pth: ParsedHole[]; npth: ParsedHole[] };
}

/** `files` uses the release package paths (fabrication/F.Cu.gbr …) */
export function verifyFabrication(
  project: ProjectGraph,
  files: Record<string, string>,
  prebuilt?: PcbModel
): CamReport {
  const model = prebuilt ?? buildPcbModel(project);
  const h = nmToMm(project.pcb.heightNm);
  const findings: CamFinding[] = [];
  const add = (
    kind: CamFinding['kind'],
    severity: CamFinding['severity'],
    message: string,
    messageEn: string,
    at?: { x: number; y: number }
  ) => findings.push({ kind, severity, message, messageEn, atMm: at });

  const layers: Record<string, ParsedGerber> = {};
  for (const [path, text] of Object.entries(files)) {
    if (!path.endsWith('.gbr')) continue;
    const name = path.replace(/^.*\//, '').replace(/\.gbr$/, '');
    layers[name] = parseGerber(text);
    for (const w of layers[name].warnings) {
      add('file', 'error', `${name}.gbr okunamadı: ${w}`, `${name}.gbr is not readable: ${w}`);
    }
  }
  const drill = (suffix: string) => {
    const path = Object.keys(files).find((f) => f.endsWith(suffix));
    if (!path) return [];
    const parsed = parseExcellon(files[path]);
    for (const w of parsed.warnings) {
      add('file', 'error', `${path} okunamadı: ${w}`, `${path} is not readable: ${w}`);
    }
    return parsed.holes;
  };
  const pth = drill('-PTH.drl');
  const npth = drill('-NPTH.drl');

  // Copper islands become graph nodes; plated barrels join islands across layers
  interface Node {
    layer: CopperLayer;
    region: PolyMm[];
    island: ParsedGerber['islands'][number];
    box: ReturnType<typeof polyBox>;
  }
  const nodes: Node[] = [];
  const copperAreaMm2: CamReport['copperAreaMm2'] = {};
  for (const layer of model.layers) {
    const parsed = layers[layer];
    if (!parsed) {
      add('file', 'error', `${layer} bakır dosyası pakette yok.`, `Copper file for ${layer} is missing.`);
      continue;
    }
    copperAreaMm2[layer] = parsed.islands.reduce((s, i) => s + i.areaMm2, 0);
    for (const island of parsed.islands) {
      nodes.push({ layer, island, region: islandToRegion(island), box: polyBox(island.outer) });
    }
  }
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (const hole of pth) {
    const box = polyBox(hole.poly);
    // The barrel plates against copper at the hole wall, so test just outside it
    const hit = nodes
      .map((n, i) => ({ n, i }))
      .filter(({ n }) => boxesNear(n.box, box) && polyTouchesIsland(hole.poly, n.island));
    if (hit.length === 0) {
      add(
        'drill',
        'error',
        `Kaplamalı delik hiçbir bakıra denk gelmiyor (Ø${hole.diaMm.toFixed(2)}).`,
        `Plated hole lands on no copper (Ø${hole.diaMm.toFixed(2)}).`,
        { x: hole.x, y: h - hole.y }
      );
      continue;
    }
    for (let k = 1; k < hit.length; k++) parent[find(hit[k].i)] = find(hit[0].i);
  }
  for (const hole of npth) {
    const box = polyBox(hole.poly);
    if (nodes.some((n) => boxesNear(n.box, box) && polyTouchesIsland(hole.poly, n.island))) {
      add(
        'drill',
        'error',
        `Kaplamasız delik (Ø${hole.diaMm.toFixed(2)}) bakırı kesiyor.`,
        `Non-plated hole (Ø${hole.diaMm.toFixed(2)}) cuts through copper.`,
        { x: hole.x, y: h - hole.y }
      );
    }
  }

  // Locate every schematic pin on the manufactured image
  const netRoots = new Map<string, Map<number, string>>();
  const rootNets = new Map<number, Map<string, { label: string; x: number; y: number }>>();
  let padsChecked = 0;
  const label = (p: PcbModel['pads'][number]) => `${p.refdes}.${p.pinNumber}`;
  for (const pad of model.pads) {
    if (!pad.plated) continue;
    padsChecked++;
    const fx = pad.x;
    const fy = h - pad.y;
    // The drilled centre is empty copper, so probe the annular ring instead
    const probe = pad.drillMm > 0 ? { x: fx + pad.w / 2 - Math.min(0.05, pad.w / 8), y: fy } : { x: fx, y: fy };
    let root: number | null = null;
    for (const layer of pad.layers) {
      const idx = nodes.findIndex(
        (n) =>
          n.layer === layer &&
          probe.x >= n.box.minX &&
          probe.x <= n.box.maxX &&
          probe.y >= n.box.minY &&
          probe.y <= n.box.maxY &&
          pointInIsland(probe.x, probe.y, n.island)
      );
      if (idx < 0) {
        add(
          'missing-copper',
          'error',
          `${label(pad)} padi ${layer} dosyasında yok.`,
          `Pad ${label(pad)} is absent from the ${layer} file.`,
          pad
        );
        continue;
      }
      if (root === null) root = find(idx);
    }
    if (root === null) continue;
    const net = pad.netName ?? `(${label(pad)})`;
    const roots = netRoots.get(net) ?? new Map<number, string>();
    if (!roots.has(root)) roots.set(root, label(pad));
    netRoots.set(net, roots);
    const on = rootNets.get(root) ?? new Map();
    if (!on.has(net)) on.set(net, { label: label(pad), x: pad.x, y: pad.y });
    rootNets.set(root, on);
  }
  for (const on of rootNets.values()) {
    if (on.size < 2) continue;
    const list = [...on.entries()];
    add(
      'short',
      'error',
      `KISA DEVRE: üretim dosyasında ${list.map(([n, p]) => `${n} (${p.label})`).join(' ile ')} aynı bakırda.`,
      `SHORT: the fabrication files join ${list.map(([n, p]) => `${n} (${p.label})`).join(' and ')}.`,
      { x: list[1][1].x, y: list[1][1].y }
    );
  }
  for (const [net, roots] of netRoots) {
    if (roots.size < 2) continue;
    add(
      'open',
      'error',
      `AÇIK DEVRE: ${net} ağı üretim dosyasında ${roots.size} ayrı parçaya bölünmüş (${[...roots.values()].join(' | ')}).`,
      `OPEN: net ${net} is split into ${roots.size} pieces in the fabrication files (${[...roots.values()].join(' | ')}).`
    );
  }

  // Every solderable pad needs a mask window, and ink must stay out of it
  for (const [mask, silk, cu] of [
    ['F.Mask', 'F.SilkS', 'F.Cu'],
    ['B.Mask', 'B.SilkS', 'B.Cu'],
  ] as const) {
    const m = layers[mask];
    if (!m) continue;
    const silkRegion = layers[silk]?.region ?? [];
    for (const pad of model.pads) {
      if (!pad.layers.includes(cu)) continue;
      const poly = shapePoly(pad.shape, pad.x, h - pad.y, pad.w, pad.h);
      const covered = regionArea(intersectPolys([poly], m.region));
      if (covered < regionArea([poly]) - 0.01) {
        add(
          'mask',
          'error',
          `${label(pad)} padi ${mask} maskesinde tam açılmamış; lehimlenemez.`,
          `Pad ${label(pad)} is not fully opened in ${mask}; it cannot be soldered.`,
          pad
        );
      } else if (silkRegion.length && regionArea(intersectPolys([poly], silkRegion)) > 0.005) {
        add(
          'silk',
          'warning',
          `Serigrafi mürekkebi ${label(pad)} padinin üzerine geliyor.`,
          `Silkscreen ink lands on pad ${label(pad)}.`,
          pad
        );
      }
    }
  }

  // Copper may not leave the board profile
  const profile = layers['Edge.Cuts']?.strokes[0]?.points;
  if (!profile || profile.length < 4) {
    add('edge', 'error', 'Kart sınırı (Edge.Cuts) dosyada bulunamadı.', 'Board profile is missing from Edge.Cuts.');
  } else {
    const board = profile.slice(0, -1);
    for (const n of nodes) {
      const inside = regionArea(intersectPolys(n.region, [board]));
      if (inside < n.island.areaMm2 - 0.02) {
        add(
          'edge',
          'error',
          `${n.layer} bakırı kart sınırının dışına taşıyor.`,
          `${n.layer} copper extends beyond the board profile.`,
          { x: (n.box.minX + n.box.maxX) / 2, y: h - (n.box.minY + n.box.maxY) / 2 }
        );
      }
    }
  }

  return {
    ok: !findings.some((f) => f.severity === 'error'),
    findings,
    netsChecked: netRoots.size,
    padsChecked,
    platedHoles: pth.length,
    nonPlatedHoles: npth.length,
    copperAreaMm2,
    layers,
    holes: { pth, npth },
  };
}
