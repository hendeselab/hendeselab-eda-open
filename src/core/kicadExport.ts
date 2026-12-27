/**
 * KiCad board writer. Uses the KiCad 7 file version on purpose: KiCad 7 reads
 * it natively and every later release opens it through its normal upgrade path.
 */
import { DEFAULT_LINE_MM, dimensionGeometry, keepoutPoly, tableLayout } from './boardGraphics';
import { getBoardGraphics } from './boardOutline';
import { getEffectiveZones } from './copperPour';
import { resolveFootprintDef } from './edaRules';
import { getActiveCopperLayers, nmToMm } from './library';
import { extractNets } from './math';
import { getBoardOutlineMm } from './pcbModel';
import { getLayerInfo, isBackLayer, isCopperLayer } from './pcbLayers';
import { getProjectPourConfig } from './services';
import { computeSha256Hex } from './sha256';
import type { CopperLayer, PcbGraphicItem, ProjectGraph } from './types';

const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;
const n3 = (v: number) => {
  const s = v.toFixed(3);
  return s === '-0.000' ? '0.000' : s;
};

/** Stable RFC 4122-shaped id so re-exporting an unchanged board gives the same file */
function tstamp(seed: string): string {
  const h = computeSha256Hex(seed);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const INNER_ROLE: Partial<Record<CopperLayer, string>> = {
  'In1.Cu': 'power',
  'In4.Cu': 'power',
  'In6.Cu': 'power',
};

const n6 = (v: number) => {
  const s = v.toFixed(6);
  return s === '-0.000000' ? '0.000000' : s;
};
const xy6 = (p: { x: number; y: number }) => `${n6(p.x)} ${n6(p.y)}`;

/** One board drawing as KiCad 7 objects; tables become lines and texts (native only since KiCad 9) */
function graphicToKicad(g: PcbGraphicItem, id: string): string[] {
  const layer = `(layer "${getLayerInfo(g.layer).kicad}")`;
  const w = g.widthMm ?? DEFAULT_LINE_MM;
  const stroke = `(stroke (width ${n3(w)}) (type solid))`;
  const fill = `(fill ${g.filled ? 'solid' : 'none'})`;
  const tail = `${layer} (tstamp ${id})`;
  const p1 = { x: g.x1Mm, y: g.y1Mm };
  const p2 = { x: g.x2Mm ?? g.x1Mm, y: g.y2Mm ?? g.y1Mm };
  const pts = (g.points ?? []).map((p) => ({ x: p.xMm, y: p.yMm }));
  const h = g.textHeightMm ?? 1;
  const mirror = isBackLayer(g.layer);
  const effects = (justify = '') => {
    const j = [justify, mirror ? 'mirror' : ''].filter(Boolean).join(' ');
    return `(effects (font (size ${n3(h)} ${n3(h)}) (thickness ${n3(w)}))${j ? ` (justify ${j})` : ''})`;
  };
  const text = (s: string, at: { x: number; y: number }, rot: number, ts: string) =>
    `  (gr_text ${q(s).replace(/\n/g, '\\n')} (at ${xy6(at)} ${n3((360 - rot) % 360)}) ${layer} (tstamp ${ts}) ${effects()})`;
  switch (g.kind) {
    case 'line':
      return [`  (gr_line (start ${xy6(p1)}) (end ${xy6(p2)}) ${stroke} ${tail})`];
    case 'arc':
      return pts.length === 3
        ? [`  (gr_arc (start ${xy6(pts[0])}) (mid ${xy6(pts[1])}) (end ${xy6(pts[2])}) ${stroke} ${tail})`]
        : [];
    case 'bezier':
      return pts.length === 4 ? [`  (gr_curve (pts ${pts.map((p) => `(xy ${xy6(p)})`).join(' ')}) ${stroke} ${tail})`] : [];
    case 'rect':
      return [`  (gr_rect (start ${xy6(p1)}) (end ${xy6(p2)}) ${stroke} ${fill} ${tail})`];
    case 'circle':
      return [
        `  (gr_circle (center ${xy6(p1)}) (end ${xy6({ x: p1.x + (g.radiusMm ?? 0), y: p1.y })}) ${stroke} ${fill} ${tail})`,
      ];
    case 'polygon':
      return pts.length >= 3
        ? [`  (gr_poly (pts ${pts.map((p) => `(xy ${xy6(p)})`).join(' ')}) ${stroke} ${fill} ${tail})`]
        : [];
    case 'text':
      return g.text ? [text(g.text, p1, g.rotation ?? 0, id)] : [];
    case 'textbox':
      return [
        `  (gr_text_box ${q(g.text ?? '')} (start ${xy6({ x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y) })}) (end ${xy6({ x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y) })}) ${tail} ${effects('left')} ${stroke})`,
      ];
    case 'dimension': {
      const d = dimensionGeometry(g);
      const ortho = g.dimAxis === 'horizontal' || g.dimAxis === 'vertical';
      return [
        `  (dimension (type ${ortho ? 'orthogonal' : 'aligned'}) ${tail} (pts (xy ${xy6(p1)}) (xy ${xy6(p2)})) (height ${n6(g.offsetMm ?? 3)})${ortho ? ` (orientation ${g.dimAxis === 'vertical' ? 1 : 0})` : ''}`,
        `    (gr_text ${q(d.label)} (at ${xy6(d.textAt)} ${n3((360 - d.angleDeg) % 360)}) ${layer} (tstamp ${tstamp(`${id}:t`)}) ${effects()})`,
        `    (format (units ${g.dimUnit === 'mil' ? 1 : g.dimUnit === 'in' ? 0 : 2}) (units_format 1) (precision 2))`,
        `    (style (thickness ${n3(w)}) (arrow_length 1.2) (text_position_mode 0) (extension_height 0.5) (extension_offset 0) keep_text_aligned))`,
      ];
    }
    case 'table': {
      const { cols, rowH, w: tw, h: th } = tableLayout(g);
      const rows = g.rows ?? [];
      const out: string[] = [];
      const line = (a: { x: number; y: number }, b: { x: number; y: number }) =>
        out.push(`  (gr_line (start ${xy6(a)}) (end ${xy6(b)}) ${stroke} ${layer} (tstamp ${tstamp(`${id}:${out.length}`)}))`);
      for (let r = 0; r <= rows.length; r++) line({ x: p1.x, y: p1.y + r * rowH }, { x: p1.x + tw, y: p1.y + r * rowH });
      let x = p1.x;
      cols.forEach((c, i) => {
        line({ x, y: p1.y }, { x, y: p1.y + th });
        rows.forEach((row, r) => {
          const cell = row[mirror ? cols.length - 1 - i : i];
          if (cell) out.push(text(cell, { x: x + c / 2, y: p1.y + (r + 0.5) * rowH }, 0, tstamp(`${id}:${r}:${i}`)));
        });
        x += c;
      });
      line({ x, y: p1.y }, { x, y: p1.y + th });
      return out;
    }
  }
}

export function generateKicadPcbSExpr(project: ProjectGraph): string {
  const { pcb } = project;
  const nets = extractNets(project);
  const zones = getEffectiveZones(project);

  const netIndex = new Map<string, number>();
  const addNet = (name: string | undefined) => {
    if (name && !netIndex.has(name)) netIndex.set(name, netIndex.size + 1);
  };
  nets.forEach((n) => addNet(n.name));
  pcb.tracks.forEach((t) => addNet(t.netName));
  pcb.vias.forEach((v) => addNet(v.netName));
  zones.forEach((z) => addNet(z.netName));
  const pinNet = new Map<string, string>();
  for (const net of nets) for (const p of net.pins) pinNet.set(`${p.componentUuid}:${p.pinNumber}`, net.name);

  const copper = getActiveCopperLayers(pcb.stackup);
  const inner = copper.filter((l) => l.startsWith('In'));
  const lines: string[] = [
    '(kicad_pcb',
    '  (version 20221018)',
    '  (generator hendeselab_eda)',
    '  (general',
    `    (thickness ${n3(pcb.stackup.thicknessMm)})`,
    '  )',
    '  (paper "A4")',
    `  (title_block (title ${q(project.name)}) (rev ${q(String(project.revision))}))`,
    '  (layers',
    '    (0 "F.Cu" signal)',
    ...inner.map((l) => `    (${Number(/\d+/.exec(l)?.[0] ?? 1)} "${l}" ${INNER_ROLE[l] ?? 'signal'})`),
    '    (31 "B.Cu" signal)',
    '    (34 "B.Paste" user)',
    '    (35 "F.Paste" user)',
    '    (36 "B.SilkS" user "B.Silkscreen")',
    '    (37 "F.SilkS" user "F.Silkscreen")',
    '    (38 "B.Mask" user)',
    '    (39 "F.Mask" user)',
    '    (32 "B.Adhes" user "B.Adhesive")',
    '    (33 "F.Adhes" user "F.Adhesive")',
    '    (40 "Dwgs.User" user "User.Drawings")',
    '    (41 "Cmts.User" user "User.Comments")',
    '    (42 "Eco1.User" user "User.Eco1")',
    '    (43 "Eco2.User" user "User.Eco2")',
    '    (44 "Edge.Cuts" user)',
    '    (45 "Margin" user)',
    '    (46 "B.CrtYd" user "B.Courtyard")',
    '    (47 "F.CrtYd" user "F.Courtyard")',
    '    (48 "B.Fab" user)',
    '    (49 "F.Fab" user)',
    ...Array.from({ length: 9 }, (_, i) => `    (${50 + i} "User.${i + 1}" user)`),
    '  )',
    '  (setup (pad_to_mask_clearance 0.05))',
    '  (net 0 "")',
    ...[...netIndex].map(([name, id]) => `  (net ${id} ${q(name)})`),
  ];

  // Board profile, cutouts and drawings on every layer
  const drawings = getBoardGraphics(pcb);
  const plainRect =
    !(pcb.outlinePolygonMm && pcb.outlinePolygonMm.length >= 3) &&
    !(pcb.graphics ?? []).some((g) => g.layer === 'Edge.Cuts');
  if (plainRect) {
    lines.push(
      `  (gr_rect (start 0 0) (end ${n6(nmToMm(pcb.widthNm))} ${n6(nmToMm(pcb.heightNm))}) (stroke (width 0.15) (type solid)) (fill none) (layer "Edge.Cuts"))`
    );
  }
  for (const g of drawings) {
    if (plainRect && g.uuid.startsWith('edge-')) continue;
    if (isCopperLayer(g.layer) && !copper.includes(g.layer)) continue;
    lines.push(...graphicToKicad(g, tstamp(g.uuid)));
  }

  for (const fp of pcb.footprints) {
    const def = resolveFootprintDef(fp.footprintId, pcb.customFootprints);
    const back = fp.layer === 'B.Cu';
    const side = back ? 'B' : 'F';
    // The editor rotates clockwise on screen, KiCad counter-clockwise
    const rot = (360 - (((fp.rotation % 360) + 360) % 360)) % 360;
    const hw = def.courtyardW / 2;
    const hh = def.courtyardH / 2;
    const effects = `(effects (font (size 1 1) (thickness 0.15))${back ? ' (justify mirror)' : ''})`;
    lines.push(
      `  (footprint ${q(def.name)}${fp.locked ? ' locked' : ''}`,
      `    (layer "${fp.layer}")`,
      `    (tstamp ${tstamp(fp.uuid)})`,
      `    (at ${n3(nmToMm(fp.xNm))} ${n3(nmToMm(fp.yNm))} ${rot})`,
      `    (attr ${def.packageType === 'THT' ? 'through_hole' : 'smd'})`,
      `    (fp_text reference ${q(fp.refdes)} (at 0 ${n3(-hh - 0.8)} ${rot}) (layer "${side}.SilkS") ${effects})`,
      `    (fp_text value ${q(fp.value)} (at 0 ${n3(hh + 0.8)} ${rot}) (layer "${side}.Fab") ${effects})`,
      `    (fp_rect (start ${n3(-hw)} ${n3(-hh)}) (end ${n3(hw)} ${n3(hh)}) (stroke (width 0.05) (type solid)) (fill none) (layer "${side}.CrtYd"))`
    );
    def.pads.forEach((pad, i) => {
      const plated = pad.drillMm <= 0 || Math.min(pad.widthMm, pad.heightMm) > pad.drillMm + 0.02;
      const type = pad.drillMm > 0 ? (plated ? 'thru_hole' : 'np_thru_hole') : 'smd';
      const shape = pad.shape === 'round' ? 'circle' : pad.shape;
      const padSide = pad.layer === 'All' ? '' : (pad.layer === 'B.Cu') !== back ? 'B' : 'F';
      const layers = padSide ? `"${padSide}.Cu" "${padSide}.Paste" "${padSide}.Mask"` : '"*.Cu" "*.Mask"';
      const w = pad.shape === 'round' ? Math.max(pad.widthMm, pad.heightMm) : pad.widthMm;
      const h = pad.shape === 'round' ? w : pad.heightMm;
      const slot = pad.drillSlotLenMm && pad.drillSlotLenMm > pad.drillMm ? pad.drillSlotLenMm : 0;
      const drill =
        pad.drillMm <= 0
          ? ''
          : slot
            ? ` (drill oval ${n3(w >= h ? slot : pad.drillMm)} ${n3(w >= h ? pad.drillMm : slot)})`
            : ` (drill ${n3(pad.drillMm)})`;
      const net = pinNet.get(`${fp.uuid}:${pad.pinNumber}`);
      // Pad positions are footprint-relative, but pad angles are absolute in KiCad
      lines.push(
        `    (pad ${q(plated ? pad.pinNumber : '')} ${type} ${shape} (at ${n3(back ? -pad.xMm : pad.xMm)} ${n3(pad.yMm)}${rot ? ` ${rot}` : ''}) (size ${n3(w)} ${n3(h)})${drill} (layers ${layers})${net && plated ? ` (net ${netIndex.get(net) ?? 0} ${q(net)})` : ''} (tstamp ${tstamp(`${fp.uuid}:pad:${i}`)}))`
      );
    });
    lines.push('  )');
  }

  for (const trk of pcb.tracks) {
    for (let i = 1; i < trk.points.length; i++) {
      const [a, b] = [trk.points[i - 1], trk.points[i]];
      lines.push(
        `  (segment (start ${n3(nmToMm(a.xNm))} ${n3(nmToMm(a.yNm))}) (end ${n3(nmToMm(b.xNm))} ${n3(nmToMm(b.yNm))}) (width ${n3(nmToMm(trk.widthNm))}) (layer "${trk.layer}") (net ${netIndex.get(trk.netName) ?? 0}) (tstamp ${tstamp(`${trk.uuid}:${i}`)}))`
      );
    }
  }
  for (const via of pcb.vias) {
    lines.push(
      `  (via (at ${n3(nmToMm(via.xNm))} ${n3(nmToMm(via.yNm))}) (size ${n3(nmToMm(via.diameterNm))}) (drill ${n3(nmToMm(via.drillNm))}) (layers "F.Cu" "B.Cu") (net ${netIndex.get(via.netName) ?? 0}) (tstamp ${tstamp(via.uuid)}))`
    );
  }

  // Zones are exported unfilled; KiCad refills them on open + B
  const base = getProjectPourConfig(project);
  const pts = (poly: Array<{ x: number; y: number }>) => poly.map((p) => `(xy ${n3(p.x)} ${n3(p.y)})`).join(' ');
  for (const z of zones) {
    const cfg = { ...base, ...z.config };
    const outline =
      z.polygonMm && z.polygonMm.length >= 3
        ? z.polygonMm.map((p) => ({ x: p.xMm, y: p.yMm }))
        : getBoardOutlineMm(project);
    const connect = cfg.connectionType === 'solid' ? 'yes ' : cfg.connectionType === 'none' ? 'no ' : '';
    lines.push(
      `  (zone (net ${netIndex.get(z.netName) ?? 0}) (net_name ${q(z.netName)}) (layer "${z.layer}") (tstamp ${tstamp(z.uuid)}) (hatch edge 0.5)`,
      ...(z.priority ? [`    (priority ${z.priority})`] : []),
      `    (connect_pads ${connect}(clearance ${n3(cfg.clearanceMm)}))`,
      `    (min_thickness ${n3(cfg.minThicknessMm ?? 0.2)}) (filled_areas_thickness no)`,
      `    (fill yes${cfg.hatch ? ' (mode hatch)' : ''} (thermal_gap ${n3(cfg.thermalGapMm)}) (thermal_bridge_width ${n3(cfg.thermalSpokeWidthMm)})${
        cfg.corners && cfg.corners !== 'sharp' ? ` (smoothing ${cfg.corners}) (radius ${n3(cfg.cornerMm ?? 1)})` : ''
      }${cfg.islands === 'keep' ? ' (island_removal_mode 1)' : cfg.islands === 'min-area' ? ` (island_removal_mode 2) (island_area_min ${n3(cfg.islandMinMm2 ?? 10)})` : ''}${
        cfg.hatch ? ` (hatch_thickness ${n3(cfg.hatch.lineMm)}) (hatch_gap ${n3(cfg.hatch.gapMm)}) (hatch_orientation 0)` : ''
      })`,
      `    (polygon (pts ${pts(outline)}))`,
      // KiCad reads every further polygon of a zone as an opening
      ...(z.holesMm ?? []).filter((h) => h.length >= 3).map((h) => `    (polygon (pts ${pts(h.map((p) => ({ x: p.xMm, y: p.yMm })))}))`),
      '  )'
    );
  }
  for (const kz of pcb.keepoutZones ?? []) {
    const layers = kz.layer === 'All' ? '(layers "*.Cu")' : `(layer "${kz.layer}")`;
    lines.push(
      `  (zone (net 0) (net_name "") ${layers} (tstamp ${tstamp(kz.uuid)}) (name ${q(kz.reason ?? 'KEEPOUT')}) (hatch edge 0.5)`,
      '    (connect_pads (clearance 0))',
      '    (min_thickness 0.25) (filled_areas_thickness no)',
      `    (keepout (tracks ${kz.allow?.tracks ? '' : 'not_'}allowed) (vias ${kz.allow?.vias ? '' : 'not_'}allowed) (pads allowed) (copperpour ${kz.allow?.pour ? '' : 'not_'}allowed) (footprints allowed))`,
      '    (fill (thermal_gap 0.5) (thermal_bridge_width 0.5))',
      `    (polygon (pts ${pts(keepoutPoly(kz))}))`,
      '  )'
    );
  }

  lines.push(')');
  return lines.join('\n');
}
