/**
 * Fabrication data writers: Gerber X2 (copper with poured zones, mask, paste,
 * legend, profile), Excellon drill split into plated / non-plated, IPC-D-356A
 * electrical-test netlist and the Gerber job file.
 *
 * Board space is Y-down millimetres; fabrication space is Y-up with the origin
 * at the lower-left board corner, so every writer flips Y through `flip`.
 */
import { type FilledZone, fillCopperZones, islandToRegion } from './copperPour';
import { type PolyMm, type PtMm, signedArea } from './geometry';
import { getActiveCopperLayers, nmToMm } from './library';
import { graphicStrokes } from './boardGraphics';
import { type CopperPad, type PcbModel, buildPcbModel } from './pcbModel';
import { buildSilkscreen } from './silkscreen';
import { buildAssemblyDrawing } from './assemblyDrawing';
import { TECH_LAYERS, getLayerInfo, isCopperLayer } from './pcbLayers';
import type { CopperLayer, PcbLayerId, ProjectGraph } from './types';

export const MASK_EXPANSION_MM = 0.05;
/** Pads wider than this on both axes get a segmented stencil opening */
const PASTE_WINDOW_LIMIT_MM = 2.2;
const PASTE_WINDOW_COVERAGE = 0.65;

export interface FabContext {
  model: PcbModel;
  zones: FilledZone[];
}

export function buildFabContext(project: ProjectGraph): FabContext {
  const model = buildPcbModel(project);
  return { model, zones: fillCopperZones(project, model) };
}

const coord = (mm: number): string => Math.round(mm * 1_000_000).toString();

/** X2 attribute fields may not contain the format's own delimiters */
const attr = (s: string): string =>
  [...s]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return '%*,\\'.includes(ch) || code < 32 || code > 126
        ? `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`
        : ch;
    })
    .join('');

class GerberWriter {
  private readonly head: string[] = [];
  private readonly apertures: string[] = [];
  private readonly body: string[] = [];
  private readonly codes = new Map<string, number>();
  private current = -1;
  private objectAttr = '';
  private polarity: 'D' | 'C' = 'D';

  constructor(
    project: ProjectGraph,
    title: string,
    fileFunction: string,
    polarity: 'Positive' | 'Negative' | null,
    private readonly boardH: number
  ) {
    this.head.push(
      `G04 HendeseLab EDA Gerber RS-274X ${title}*`,
      `G04 Project: ${attr(project.name)} | Rev: ${project.revision} | Stackup: ${project.pcb.stackup.layers}L*`,
      '%TF.GenerationSoftware,HendeseLab,EDA,1.0.0*%',
      `%TF.CreationDate,${project.updatedAt}*%`,
      `%TF.ProjectId,${attr(project.name)},${attr(project.uuid)},${project.revision}*%`,
      '%TF.SameCoordinates,Original*%',
      `%TF.FileFunction,${fileFunction}*%`,
      ...(polarity ? [`%TF.FilePolarity,${polarity}*%`] : []),
      '%FSLAX46Y46*%',
      '%MOMM*%'
    );
  }

  private xy(p: PtMm): string {
    return `X${coord(p.x)}Y${coord(this.boardH - p.y)}`;
  }

  aperture(body: string, fn: string): number {
    const key = `${fn}|${body}`;
    let code = this.codes.get(key);
    if (code === undefined) {
      code = 10 + this.codes.size;
      this.codes.set(key, code);
      this.apertures.push(`%TA.AperFunction,${fn}*%`, `%ADD${code}${body}*%`, '%TD*%');
    }
    return code;
  }

  private select(code: number): void {
    if (this.current !== code) {
      this.body.push(`D${code}*`);
      this.current = code;
    }
  }

  /** Net / pin / component attributes for the objects that follow */
  object(lines: string[]): void {
    const next = lines.join('');
    if (next === this.objectAttr) return;
    if (this.objectAttr) this.body.push('%TD*%');
    this.body.push(...lines);
    this.objectAttr = next;
  }

  setPolarity(p: 'D' | 'C'): void {
    if (this.polarity === p) return;
    this.body.push(`%LP${p}*%`);
    this.polarity = p;
  }

  flash(code: number, p: PtMm): void {
    this.select(code);
    this.body.push(`${this.xy(p)}D03*`);
  }

  draw(code: number, points: PtMm[]): void {
    this.select(code);
    points.forEach((p, i) => this.body.push(`${this.xy(p)}${i === 0 ? 'D02' : 'D01'}*`));
  }

  region(poly: PolyMm): void {
    this.body.push('G36*', `${this.xy(poly[0])}D02*`);
    for (let i = 1; i < poly.length; i++) this.body.push(`${this.xy(poly[i])}D01*`);
    this.body.push(`${this.xy(poly[0])}D01*`, 'G37*');
  }

  circleContour(code: number, cx: number, cy: number, r: number): void {
    this.select(code);
    this.body.push(
      `${this.xy({ x: cx + r, y: cy })}D02*`,
      'G75*',
      `G03${this.xy({ x: cx + r, y: cy })}I${coord(-r)}J0D01*`,
      'G01*'
    );
  }

  toString(): string {
    return [...this.head, '%LPD*%', ...this.apertures, 'G01*', ...this.body, 'M02*'].join('\n');
  }
}

/** Drawings of one layer as lines and filled regions */
function drawGraphics(g: GerberWriter, project: ProjectGraph, layer: PcbLayerId): void {
  for (const item of project.pcb.graphics ?? []) {
    if (item.layer !== layer) continue;
    for (const s of graphicStrokes(item)) {
      if (s.filled && s.points.length > 3) g.region(s.points.slice(0, -1));
      g.draw(g.aperture(`C,${Math.max(0.01, s.widthMm).toFixed(6)}`, 'Material'), s.points);
    }
  }
}

export function apertureBody(shape: 'rect' | 'round' | 'oval', w: number, h: number): string {
  const ww = Math.max(0.01, w);
  const hh = Math.max(0.01, h);
  if (shape === 'round') return `C,${Math.max(ww, hh).toFixed(6)}`;
  // An obround with equal sides is a circle; some CAM readers reject it as "O"
  if (shape === 'oval' && Math.abs(ww - hh) < 1e-6) return `C,${ww.toFixed(6)}`;
  return `${shape === 'oval' ? 'O' : 'R'},${ww.toFixed(6)}X${hh.toFixed(6)}`;
}

const boardHeight = (project: ProjectGraph) => nmToMm(project.pcb.heightNm);

export function generateGerberCopper(
  project: ProjectGraph,
  layer: CopperLayer = 'F.Cu',
  ctx: FabContext = buildFabContext(project)
): string {
  const { model, zones } = ctx;
  const layerNum = Math.max(1, model.layers.indexOf(layer) + 1);
  const role = layer === 'F.Cu' ? 'Top' : layer === 'B.Cu' ? 'Bot' : 'Inr';
  const g = new GerberWriter(project, `(${layer})`, `Copper,L${layerNum},${role}`, 'Positive', boardHeight(project));
  const net = (n: string | null) => `%TO.N,${n ? attr(n) : ''}*%`;

  // Poured zones first. Contours go out largest first, so a clear-polarity hole
  // can never erase an island (or a higher-priority zone) that sits inside it.
  const islands = zones
    .filter((z) => z.layer === layer)
    .flatMap((z) => z.islands.map((island) => ({ net: z.netName, island })))
    .sort((a, b) => Math.abs(signedArea(b.island.outer)) - Math.abs(signedArea(a.island.outer)));
  for (const { net: name, island } of islands) {
    const [outer, ...holes] = islandToRegion(island);
    g.object([net(name)]);
    g.setPolarity('D');
    g.region(outer);
    if (holes.length > 0) {
      g.setPolarity('C');
      holes.forEach((h) => g.region(h));
    }
  }
  g.setPolarity('D');

  for (const pad of model.pads) {
    if (!pad.plated || !pad.layers.includes(layer)) continue;
    const fn = pad.drillMm > 0 ? 'ComponentPad' : 'SMDPad,CuDef';
    const code = g.aperture(apertureBody(pad.shape, pad.w, pad.h), fn);
    g.object([`%TO.P,${attr(pad.refdes)},${attr(pad.pinNumber)}*%`, net(pad.netName)]);
    g.flash(code, pad);
  }
  for (const via of model.vias) {
    g.object([net(via.netName)]);
    g.flash(g.aperture(`C,${Math.max(0.1, via.diaMm).toFixed(6)}`, 'ViaPad'), via);
  }
  for (const trk of model.tracks) {
    if (!trk.layers.includes(layer)) continue;
    g.object([net(trk.netName)]);
    if (trk.region) {
      g.region(trk.points.slice(0, -1));
      continue;
    }
    g.draw(g.aperture(`C,${Math.max(0.01, trk.widthMm).toFixed(6)}`, 'Conductor'), trk.points);
  }
  g.object([]);
  return g.toString();
}

export function generateGerberSolderMask(
  project: ProjectGraph,
  side: 'F.Mask' | 'B.Mask' = 'F.Mask',
  ctx: Pick<FabContext, 'model'> = { model: buildPcbModel(project) }
): string {
  const cu: CopperLayer = side === 'F.Mask' ? 'F.Cu' : 'B.Cu';
  const g = new GerberWriter(
    project,
    `Solder Mask (${side})`,
    `Soldermask,${side === 'F.Mask' ? 'Top' : 'Bot'}`,
    'Negative',
    boardHeight(project)
  );
  const grow = MASK_EXPANSION_MM * 2;
  for (const pad of ctx.model.pads) {
    if (!pad.layers.includes(cu)) continue;
    g.flash(g.aperture(apertureBody(pad.shape, pad.w + grow, pad.h + grow), 'Material'), pad);
  }
  // Vias are tented unless the designer explicitly asked for bare copper
  project.pcb.vias.forEach((v, i) => {
    if (v.protection !== 'none') return;
    const m = ctx.model.vias[i];
    g.flash(g.aperture(`C,${(m.diaMm + grow).toFixed(6)}`, 'Material'), m);
  });
  drawGraphics(g, project, side);
  return g.toString();
}

/** Stencil openings for one pad; large thermal pads are split to limit voiding and float */
export function pasteWindows(pad: Pick<CopperPad, 'x' | 'y' | 'w' | 'h'>): Array<{ x: number; y: number; w: number; h: number }> {
  if (Math.min(pad.w, pad.h) <= PASTE_WINDOW_LIMIT_MM) return [{ x: pad.x, y: pad.y, w: pad.w, h: pad.h }];
  const nx = Math.max(2, Math.round(pad.w / 1.6));
  const ny = Math.max(2, Math.round(pad.h / 1.6));
  const k = Math.sqrt(PASTE_WINDOW_COVERAGE);
  const cw = pad.w / nx;
  const ch = pad.h / ny;
  const out: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      out.push({
        x: pad.x - pad.w / 2 + (i + 0.5) * cw,
        y: pad.y - pad.h / 2 + (j + 0.5) * ch,
        w: cw * k,
        h: ch * k,
      });
    }
  }
  return out;
}

export function generateGerberSolderPaste(
  project: ProjectGraph,
  side: 'F.Paste' | 'B.Paste' = 'F.Paste',
  ctx: Pick<FabContext, 'model'> = { model: buildPcbModel(project) }
): string {
  const cu: CopperLayer = side === 'F.Paste' ? 'F.Cu' : 'B.Cu';
  const g = new GerberWriter(
    project,
    `Solder Paste (${side})`,
    `Paste,${side === 'F.Paste' ? 'Top' : 'Bot'}`,
    'Positive',
    boardHeight(project)
  );
  for (const pad of ctx.model.pads) {
    if (pad.drillMm > 0 || pad.layers.length !== 1 || pad.layers[0] !== cu) continue;
    const windows = pasteWindows(pad);
    const shape = windows.length > 1 ? 'rect' : pad.shape;
    for (const win of windows) g.flash(g.aperture(apertureBody(shape, win.w, win.h), 'Material'), win);
  }
  drawGraphics(g, project, side);
  return g.toString();
}

export function generateGerberSilkscreen(
  project: ProjectGraph,
  side: 'F.SilkS' | 'B.SilkS' = 'F.SilkS',
  ctx: Pick<FabContext, 'model'> = { model: buildPcbModel(project) }
): string {
  const g = new GerberWriter(
    project,
    `Silkscreen (${side})`,
    `Legend,${side === 'F.SilkS' ? 'Top' : 'Bot'}`,
    'Positive',
    boardHeight(project)
  );
  const refOf = new Map(project.pcb.footprints.map((f) => [f.uuid, f.refdes]));
  g.aperture('C,0.150000', 'Material');
  for (const s of buildSilkscreen(project, side, ctx.model)) {
    const ref = s.fpUuid ? refOf.get(s.fpUuid) : undefined;
    g.object(ref ? [`%TO.C,${attr(ref)}*%`] : []);
    const code = g.aperture(`C,${s.widthMm.toFixed(6)}`, 'Material');
    if (s.filled && s.points.length > 3) g.region(s.points.slice(0, -1));
    if (s.kind === 'pin1') g.flash(code, s.points[0]);
    else g.draw(code, s.points);
  }
  g.object([]);
  return g.toString();
}

/**
 * Layers that do not touch the board itself: assembly drawings, courtyards,
 * adhesive and user layers. Empty user layers are left out.
 */
export function generateDocumentationFiles(project: ProjectGraph): Record<string, string> {
  const out: Record<string, string> = {};
  const SEPARATE = ['Paste', 'SilkS', 'Mask', 'Edge.Cuts'];
  for (const info of TECH_LAYERS) {
    if (isCopperLayer(info.id) || SEPARATE.some((s) => info.id.endsWith(s))) continue;
    const auto = buildAssemblyDrawing(project, info.id);
    const drawn = (project.pcb.graphics ?? []).some((g) => g.layer === info.id);
    if (auto.length === 0 && !drawn) continue;
    const g = new GerberWriter(project, info.label, getLayerInfo(info.id).gerber ?? 'Other,User', 'Positive', boardHeight(project));
    for (const s of auto) g.draw(g.aperture(`C,${s.widthMm.toFixed(6)}`, 'Material'), s.points);
    drawGraphics(g, project, info.id);
    out[`documentation/${info.id}.gbr`] = g.toString();
  }
  return out;
}

export function generateGerberOutline(project: ProjectGraph): string {
  const w = nmToMm(project.pcb.widthNm);
  const h = nmToMm(project.pcb.heightNm);
  const custom = project.pcb.outlinePolygonMm;
  const poly: PtMm[] =
    custom && custom.length >= 3
      ? custom.map((p) => ({ x: p.xMm, y: p.yMm }))
      : [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ];
  const g = new GerberWriter(project, 'Board Profile (Edge.Cuts)', 'Profile,NP', null, h);
  const pen = g.aperture('C,0.150000', 'Profile');
  g.draw(pen, [...poly, poly[0]]);
  for (const cut of project.pcb.cutouts ?? []) {
    if (cut.shape === 'circle' && cut.cxMm !== undefined && cut.cyMm !== undefined && cut.radiusMm) {
      g.circleContour(pen, cut.cxMm, cut.cyMm, cut.radiusMm);
    } else if (cut.shape === 'rect' && cut.xMm !== undefined && cut.yMm !== undefined && cut.wMm && cut.hMm) {
      const x1 = cut.xMm + cut.wMm;
      const y1 = cut.yMm + cut.hMm;
      g.draw(pen, [
        { x: cut.xMm, y: cut.yMm },
        { x: x1, y: cut.yMm },
        { x: x1, y: y1 },
        { x: cut.xMm, y: y1 },
        { x: cut.xMm, y: cut.yMm },
      ]);
    } else if (cut.shape === 'polygon' && cut.points && cut.points.length >= 3) {
      const pts = cut.points.map((p) => ({ x: p.xMm, y: p.yMm }));
      g.draw(pen, [...pts, pts[0]]);
    }
  }
  return g.toString();
}

// ── Excellon ────────────────────────────────────────────────────────────────

export type DrillPlating = 'all' | 'PTH' | 'NPTH';

export interface DrillHit {
  x: number;
  y: number;
  diaMm: number;
  /** End points of a routed slot, when the hole is not round */
  slot?: [PtMm, PtMm];
  plated: boolean;
  via: boolean;
}

export function collectDrillHits(model: PcbModel): DrillHit[] {
  const hits: DrillHit[] = [];
  for (const p of model.pads) {
    if (p.drillMm <= 0) continue;
    let slot: [PtMm, PtMm] | undefined;
    if (p.slotLenMm > p.drillMm + 1e-6) {
      const half = (p.slotLenMm - p.drillMm) / 2;
      const dx = p.w >= p.h ? half : 0;
      const dy = p.w >= p.h ? 0 : half;
      slot = [
        { x: p.x - dx, y: p.y - dy },
        { x: p.x + dx, y: p.y + dy },
      ];
    }
    hits.push({ x: p.x, y: p.y, diaMm: p.drillMm, slot, plated: p.plated, via: false });
  }
  for (const v of model.vias) {
    if (v.drillMm > 0) hits.push({ x: v.x, y: v.y, diaMm: v.drillMm, plated: true, via: true });
  }
  return hits;
}

export function generateExcellonDrill(
  project: ProjectGraph,
  plating: DrillPlating = 'all',
  ctx: Pick<FabContext, 'model'> = { model: buildPcbModel(project) }
): string {
  const h = boardHeight(project);
  const tools = new Map<string, DrillHit[]>();
  for (const hit of collectDrillHits(ctx.model)) {
    if (plating !== 'all' && hit.plated !== (plating === 'PTH')) continue;
    const key = hit.diaMm.toFixed(3);
    const list = tools.get(key);
    if (list) list.push(hit);
    else tools.set(key, [hit]);
  }
  const list = [...tools.entries()];
  const xy = (p: PtMm) => `X${p.x.toFixed(3)}Y${(h - p.y).toFixed(3)}`;
  const lines = [
    'M48',
    '; HendeseLab EDA Excellon NC Drill',
    `; Project: ${attr(project.name)} | Rev: ${project.revision}`,
    ...(plating === 'all'
      ? []
      : [
          `; #@! TF.FileFunction,${plating === 'PTH' ? 'Plated' : 'NonPlated'},1,${ctx.model.layers.length},${plating}`,
        ]),
    'FMAT,2',
    'METRIC,TZ',
    ...list.map(([dia], i) => `T${i + 1}C${dia}`),
    '%',
    'G90',
    'G05',
  ];
  list.forEach(([, hits], i) => {
    lines.push(`T${i + 1}`);
    for (const hit of hits) {
      lines.push(hit.slot ? `${xy(hit.slot[0])}G85${xy(hit.slot[1])}` : xy(hit));
    }
  });
  lines.push('M30');
  return lines.join('\n');
}

// ── IPC-D-356A bare-board test netlist ──────────────────────────────────────

/** Electrical-test netlist: the fab checks every board against these net names */
export function generateIpc356(
  project: ProjectGraph,
  ctx: Pick<FabContext, 'model'> = { model: buildPcbModel(project) }
): string {
  const { model } = ctx;
  const h = boardHeight(project);
  const toTenths = (mm: number) => Math.round((mm / 25.4) * 10_000); // 0.0001 inch
  const signed = (v: number) => `${v < 0 ? '-' : '+'}${Math.abs(v).toString().padStart(6, '0')}`;
  const size = (mm: number) => Math.min(9999, toTenths(mm)).toString().padStart(4, '0');

  // Net names are limited to 14 columns; longer ones get a unique alias
  const alias = new Map<string, string>();
  const aliasLines: string[] = [];
  const netField = (name: string | null): string => {
    if (!name) return 'N/C';
    let a = alias.get(name);
    if (a === undefined) {
      const ascii = name.replace(/[^\x21-\x7e]/g, '_').toUpperCase();
      a = ascii.length <= 14 ? ascii : `NNAME${alias.size + 1}`;
      if (a !== ascii) aliasLines.push(`P  ${a.padEnd(9)} ${ascii}`);
      alias.set(name, a);
    }
    return a;
  };
  const record = (
    op: string,
    net: string | null,
    ref: string,
    pin: string,
    drillMm: number,
    plated: boolean,
    access: number,
    p: PtMm,
    w: number,
    hh: number,
    maskCode: number
  ) => {
    const isVia = ref === 'VIA';
    return (
      op +
      netField(net).slice(0, 14).padEnd(14) +
      '   ' +
      ref.slice(0, 6).padEnd(6) +
      (isVia ? ' ' : '-') +
      pin.slice(0, 4).padEnd(4) +
      (isVia ? 'M' : ' ') +
      (drillMm > 0 ? `D${size(drillMm)}${plated ? 'P' : 'U'}` : '      ') +
      `A${access.toString().padStart(2, '0')}` +
      `X${signed(toTenths(p.x))}Y${signed(toTenths(h - p.y))}` +
      `X${size(w)}Y${size(hh)}R000` +
      `S${maskCode}`
    );
  };

  const body: string[] = [];
  for (const p of model.pads) {
    const through = p.drillMm > 0;
    const access = through ? 0 : p.layers[0] === 'F.Cu' ? 1 : model.layers.length;
    body.push(record(through ? '317' : '327', p.netName, p.refdes, p.pinNumber, p.drillMm, p.plated, access, p, p.w, p.h, 0));
  }
  project.pcb.vias.forEach((v, i) => {
    const m = model.vias[i];
    body.push(record('317', m.netName, 'VIA', '', m.drillMm, true, 0, m, m.diaMm, m.diaMm, v.protection === 'none' ? 0 : 3));
  });
  return [
    'C  HendeseLab EDA IPC-D-356A netlist',
    `P  JOB   ${project.name.replace(/[^\x20-\x7e]/g, '_')}`,
    'P  CODE  00',
    'P  UNITS CUST 0',
    'P  DIM   N',
    'P  VER   IPC-D-356A',
    'P  IMAGE PRIMARY',
    ...aliasLines,
    ...body,
    '999',
  ].join('\n');
}

// ── Gerber job file (.gbrjob) ───────────────────────────────────────────────

export function generateGerberJob(project: ProjectGraph, fabricationFiles: string[]): string {
  const layers = getActiveCopperLayers(project.pcb.stackup);
  const attrs = (file: string): { FileFunction: string; FilePolarity: string } | null => {
    const name = file.replace(/^.*\//, '').replace(/\.gbr$/, '');
    const cu = layers.indexOf(name as CopperLayer);
    if (cu >= 0) {
      const role = cu === 0 ? 'Top' : cu === layers.length - 1 ? 'Bot' : 'Inr';
      return { FileFunction: `Copper,L${cu + 1},${role}`, FilePolarity: 'Positive' };
    }
    const side = name.startsWith('F.') ? 'Top' : 'Bot';
    if (name.endsWith('.Mask')) return { FileFunction: `SolderMask,${side}`, FilePolarity: 'Negative' };
    if (name.endsWith('.Paste')) return { FileFunction: `SolderPaste,${side}`, FilePolarity: 'Positive' };
    if (name.endsWith('.SilkS')) return { FileFunction: `Legend,${side}`, FilePolarity: 'Positive' };
    if (name === 'Edge.Cuts') return { FileFunction: 'Profile', FilePolarity: 'Positive' };
    return null;
  };
  return JSON.stringify(
    {
      Header: {
        GenerationSoftware: { Vendor: 'HendeseLab', Application: 'EDA', Version: '1.0.0' },
        CreationDate: project.updatedAt,
      },
      GeneralSpecs: {
        ProjectId: { Name: project.name, GUID: project.uuid, Revision: String(project.revision) },
        Size: { X: nmToMm(project.pcb.widthNm), Y: nmToMm(project.pcb.heightNm) },
        LayerNumber: layers.length,
        BoardThickness: project.pcb.stackup.thicknessMm,
      },
      DesignRules: [
        {
          Layers: 'Outer',
          PadToPad: nmToMm(project.pcb.minClearanceNm),
          PadToTrack: nmToMm(project.pcb.minClearanceNm),
          TrackToTrack: nmToMm(project.pcb.minClearanceNm),
          MinLineWidth: nmToMm(project.pcb.minTrackWidthNm),
        },
      ],
      FilesAttributes: fabricationFiles.flatMap((f) => {
        const a = f.endsWith('.gbr') ? attrs(f) : null;
        return a ? [{ Path: f.replace(/^.*\//, ''), ...a }] : [];
      }),
    },
    null,
    2
  );
}
