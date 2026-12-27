/** Ready-made drawing content generated from the board: layer stack, drill table, overall dimensions */
import { collectDrillHits } from './gerber';
import { getActiveCopperLayers, nmToMm } from './library';
import { buildPcbModel } from './pcbModel';
import type { PcbGraphicItem, ProjectGraph } from './types';

export type BoardTable = 'stackup' | 'drill' | 'board';

export function boardTableRows(project: ProjectGraph, table: BoardTable, tr: boolean): string[][] {
  const { pcb } = project;
  if (table === 'stackup') {
    const st = pcb.stackup;
    const head = tr ? ['Katman', 'Malzeme', 'mm'] : ['Layer', 'Material', 'mm'];
    if (st.layerStack?.length) {
      return [head, ...st.layerStack.map((l) => [l.name, l.material, l.thicknessMm.toFixed(3)])];
    }
    const cu = (st.copperThicknessUm / 1000).toFixed(3);
    return [head, ...getActiveCopperLayers(st).map((l) => [l, tr ? 'Bakir' : 'Copper', cu]), [tr ? 'Toplam' : 'Total', st.material, st.thicknessMm.toFixed(2)]];
  }
  if (table === 'drill') {
    const groups = new Map<string, { dia: number; plated: boolean; slot: boolean; n: number }>();
    for (const h of collectDrillHits(buildPcbModel(project))) {
      const key = `${h.diaMm.toFixed(3)}|${h.plated}|${Boolean(h.slot)}`;
      const g = groups.get(key) ?? { dia: h.diaMm, plated: h.plated, slot: Boolean(h.slot), n: 0 };
      g.n++;
      groups.set(key, g);
    }
    const rows = [...groups.values()].sort((a, b) => a.dia - b.dia);
    return [
      tr ? ['Delik mm', 'Tip', 'Adet'] : ['Drill mm', 'Type', 'Count'],
      ...rows.map((g) => [g.dia.toFixed(2), `${g.plated ? 'PTH' : 'NPTH'}${g.slot ? (tr ? ' oval' : ' slot') : ''}`, String(g.n)]),
      [tr ? 'Toplam' : 'Total', '', String(rows.reduce((s, g) => s + g.n, 0))],
    ];
  }
  const min = (nm: number) => `${nmToMm(nm).toFixed(2)} mm`;
  return [
    [tr ? 'Kart' : 'Board', project.name],
    [tr ? 'Boyut' : 'Size', `${nmToMm(pcb.widthNm).toFixed(2)} x ${nmToMm(pcb.heightNm).toFixed(2)} mm`],
    [tr ? 'Katman' : 'Layers', String(pcb.stackup.layers)],
    [tr ? 'Kalinlik' : 'Thickness', `${pcb.stackup.thicknessMm.toFixed(2)} mm`],
    [tr ? 'Malzeme' : 'Material', pcb.stackup.material],
    [tr ? 'En ince yol' : 'Min track', min(pcb.minTrackWidthNm)],
    [tr ? 'En az bosluk' : 'Min clearance', min(pcb.minClearanceNm)],
  ];
}

/** Overall width and height as live dimensions beside the board */
export function overallDimensions(project: ProjectGraph, unit: 'mm' | 'mil' | 'in', idBase: string): PcbGraphicItem[] {
  const w = nmToMm(project.pcb.widthNm);
  const h = nmToMm(project.pcb.heightNm);
  const base = { kind: 'dimension' as const, layer: 'User.Drawings' as const, widthMm: 0.15, textHeightMm: 1.5, dimUnit: unit };
  return [
    { ...base, uuid: `${idBase}-w`, x1Mm: 0, y1Mm: 0, x2Mm: w, y2Mm: 0, offsetMm: -4, dimAxis: 'horizontal' },
    { ...base, uuid: `${idBase}-h`, x1Mm: 0, y1Mm: 0, x2Mm: 0, y2Mm: h, offsetMm: -4, dimAxis: 'vertical' },
  ];
}
