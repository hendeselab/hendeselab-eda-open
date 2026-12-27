import test from 'node:test';
import assert from 'node:assert/strict';
import { arcThrough, dimensionGeometry, graphicBox, graphicStrokes } from './boardGraphics';
import { addGraphics, boardShapeGraphics, editGraphics, getEdgeGraphics, replaceOuterProfile, resolveBoardProfile, setBoardShape, syncBoardOutline } from './boardOutline';
import { collectGeneratedProductionFiles, generateKicadPcbSExpr, parseProjectJson, runDrc, serializeProject } from './edaRules';
import { parseGerber } from './gerberParser';
import { createRcReferenceProject, nmToMm } from './library';
import { DEFAULT_GRID_CONFIG, displayMultiple, gridChoices, gridStepFor, parseLength, snapToGrid, stepGrid } from './pcbGrid';
import { TECH_LAYERS, getBoardLayers, layersOfPreset } from './pcbLayers';
import { DEFAULT_SELECTION_FILTER, type PickContext, deleteItems, dragGraphicHandle, moveItems, pickAt, pickInBox, rotateItems90 } from './pcbSelection';
import { createUsbRs485NodeProject } from './showcaseBoard';
import type { PcbBoard, PcbGraphicItem, ProjectGraph } from './types';

const ctx: PickContext = { filter: DEFAULT_SELECTION_FILTER, layerVisible: () => true, activeLayer: 'F.Cu' };
const withPcb = (p: ProjectGraph, pcb: PcbBoard): ProjectGraph => ({ ...p, pcb });
const errors = (p: ProjectGraph, rule?: string) =>
  runDrc(p).filter((i) => i.severity === 'error' && (!rule || i.ruleId === rule));
const size = (pcb: PcbBoard) => [nmToMm(pcb.widthNm), nmToMm(pcb.heightNm)];

test('Edge.Cuts: ready-made shapes resolve to one closed profile with the requested size', () => {
  for (const shape of ['rect', 'rounded', 'chamfer', 'circle', 'l-shape'] as const) {
    const pcb = setBoardShape(createRcReferenceProject().pcb, { shape, widthMm: 60, heightMm: shape === 'circle' ? 60 : 40, cornerMm: 3 });
    assert.deepEqual(size(pcb), shape === 'circle' ? [60, 60] : [60, 40], shape);
    const r = resolveBoardProfile(getEdgeGraphics(pcb));
    assert.equal(r.problems.length, 0, shape);
    assert.equal(Boolean(pcb.outlinePolygonMm), shape !== 'rect', shape);
  }
});

test('Edge.Cuts: dragging one corner keeps neighbours attached and resizes the board', () => {
  const base = createRcReferenceProject().pcb;
  const [w, h] = size(base);
  const edge = getEdgeGraphics(base).find((g) => g.x2Mm === w && g.y2Mm === h);
  assert.ok(edge);
  const pcb = dragGraphicHandle(base, edge.uuid, 1, { x: w + 10, y: h + 5 });
  assert.deepEqual(size(pcb), [w + 10, h + 5]);
  assert.equal(pcb.outlinePolygonMm?.length, 4);
  assert.equal(resolveBoardProfile(getEdgeGraphics(pcb)).problems.length, 0);
});

test('Edge.Cuts: growing to the left or top keeps every part at the same place on the board', () => {
  const p = createUsbRs485NodeProject();
  const left = getEdgeGraphics(p.pcb).filter((g) => g.x1Mm === 0 && g.x2Mm === 0);
  assert.equal(left.length, 1);
  const pcb = moveItems(p, [`gfx:${left[0].uuid}`], -5, 0);
  assert.equal(size(pcb)[0], size(p.pcb)[0] + 5);
  assert.deepEqual(pcb.outlineShiftMm, { x: 5, y: 0 });
  assert.equal(nmToMm(pcb.footprints[0].xNm - p.pcb.footprints[0].xNm), 5);
  assert.equal(pcb.tracks[0].points[0].xNm - p.pcb.tracks[0].points[0].xNm, 5e6);
  assert.equal(errors(withPcb(p, pcb)).length, 0);
});

test('Edge.Cuts: an open contour keeps the last board and is blocked by DRC-018', () => {
  const p = createRcReferenceProject();
  const first = getEdgeGraphics(p.pcb)[0];
  const pcb = deleteItems(p.pcb, [`gfx:${first.uuid}`]);
  assert.deepEqual(size(pcb), size(p.pcb));
  assert.equal(errors(withPcb(p, pcb), 'DRC-018').length, 2);
});

test('Edge.Cuts: inner shapes become cutouts and reach the profile file', () => {
  const p = createRcReferenceProject();
  const hole: PcbGraphicItem = { uuid: 'h1', kind: 'circle', layer: 'Edge.Cuts', x1Mm: 20, y1Mm: 4, radiusMm: 1.6, widthMm: 0.15 };
  const slot: PcbGraphicItem = {
    uuid: 's1', kind: 'polygon', layer: 'Edge.Cuts', x1Mm: 30, y1Mm: 2, widthMm: 0.15,
    points: [{ xMm: 30, yMm: 2 }, { xMm: 34, yMm: 2 }, { xMm: 32, yMm: 5 }],
  };
  const pcb = editGraphics(p.pcb, (g) => [...g, hole, slot]);
  assert.deepEqual(pcb.cutouts?.map((c) => c.shape).sort(), ['circle', 'polygon']);
  assert.equal(syncBoardOutline(pcb).cutouts?.length, 2);
  const { files, cam } = collectGeneratedProductionFiles(withPcb(p, pcb));
  assert.equal(cam.ok, true);
  assert.ok(parseGerber(files['fabrication/Edge.Cuts.gbr']).strokes.length >= 3);
});

test('Arc geometry: three points give the right centre, radius and direction', () => {
  const a = arcThrough({ x: 10, y: 0 }, { x: 0, y: 10 }, { x: -10, y: 0 });
  assert.ok(a && Math.abs(a.r - 10) < 1e-9 && Math.abs(Math.abs(a.sweep) - Math.PI) < 1e-9);
  assert.equal(arcThrough({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }), null);
  const corners = boardShapeGraphics({ shape: 'rounded', widthMm: 50, heightMm: 30, cornerMm: 4 }).filter((g) => g.kind === 'arc');
  assert.equal(corners.length, 4);
  for (const c of corners) for (const pt of graphicStrokes(c)[0].points) assert.ok(pt.x > -1e-6 && pt.x < 50 + 1e-6 && pt.y > -1e-6 && pt.y < 30 + 1e-6);
});

test('Drawings: text on copper is checked against copper, text on silk and mask reaches its file', () => {
  const p = createRcReferenceProject();
  const text = (uuid: string, layer: PcbGraphicItem['layer'], x: number, y: number): PcbGraphicItem => ({
    uuid, kind: 'text', layer, x1Mm: x, y1Mm: y, text: 'REV B', textHeightMm: 1.2, widthMm: 0.2,
  });
  const free = withPcb(p, { ...p.pcb, graphics: [text('a', 'F.Cu', 20, 3), text('b', 'B.SilkS', 20, 3), text('c', 'F.Mask', 30, 3)] });
  const base = errors(p, 'DRC-010').length;
  assert.equal(errors(free, 'DRC-010').length, base);
  const { files, cam } = collectGeneratedProductionFiles(free);
  assert.equal(cam.ok, true);
  const box = graphicBox(text('b', 'B.SilkS', 20, 3));
  const h = nmToMm(p.pcb.heightNm);
  assert.ok(parseGerber(files['fabrication/B.SilkS.gbr']).strokes.some((s) => s.points.every((q) => q.x > box.minX - 0.01 && q.x < box.maxX + 0.01 && h - q.y < box.maxY + 0.01)));
  const pad = p.pcb.footprints[0];
  const bad = withPcb(p, { ...p.pcb, graphics: [text('a', 'F.Cu', nmToMm(pad.xNm), nmToMm(pad.yNm))] });
  assert.ok(errors(bad, 'DRC-010').length > base);
});

test('Dimensions follow the measured points; documentation layers are exported', () => {
  const d: PcbGraphicItem = { uuid: 'd', kind: 'dimension', layer: 'User.Drawings', x1Mm: 0, y1Mm: 0, x2Mm: 30, y2Mm: 40, offsetMm: 3 };
  assert.equal(dimensionGeometry(d).label, '50.00 mm');
  assert.equal(dimensionGeometry({ ...d, dimAxis: 'horizontal' }).label, '30.00 mm');
  assert.equal(dimensionGeometry({ ...d, dimAxis: 'vertical', dimUnit: 'mil' }).label, '1574.8 mil');
  const p = createRcReferenceProject();
  const { files } = collectGeneratedProductionFiles(withPcb(p, { ...p.pcb, graphics: [d] }));
  for (const l of ['F.Fab', 'F.CrtYd', 'Margin', 'User.Drawings']) assert.ok(files[`documentation/${l}.gbr`], l);
  assert.equal(files['documentation/User.1.gbr'], undefined);
});

test('Drag selection: right takes enclosed items, left also touched ones; the filter applies', () => {
  const p = createUsbRs485NodeProject();
  const [w, h] = size(p.pcb);
  const all = pickInBox(p, { x: -20, y: -20 }, { x: w + 20, y: h + 20 }, ctx);
  assert.equal(all.filter((k) => k.startsWith('fp:')).length, p.pcb.footprints.length);
  assert.equal(all.filter((k) => k.startsWith('track:')).length, p.pcb.tracks.length);
  const from = { x: w * 0.3, y: h * 0.3 };
  const to = { x: w * 0.6, y: h * 0.6 };
  const enclosed = new Set(pickInBox(p, from, to, ctx));
  const touched = pickInBox(p, to, from, ctx);
  assert.ok(touched.length > enclosed.size && [...enclosed].every((k) => touched.includes(k)));
  const onlyVias = pickInBox(p, to, from, {
    ...ctx,
    filter: Object.fromEntries(Object.keys(DEFAULT_SELECTION_FILTER).map((k) => [k, k === 'vias'])) as unknown as typeof DEFAULT_SELECTION_FILTER,
  });
  assert.ok(onlyVias.every((k) => k.startsWith('via:')));
});

test('Click selection prefers the via over the track and the track over the part', () => {
  const p = createUsbRs485NodeProject();
  const v = p.pcb.vias[0];
  assert.equal(pickAt(p, { x: nmToMm(v.xNm), y: nmToMm(v.yNm) }, 0.2, ctx)[0], `via:${v.uuid}`);
});

test('Group move keeps the board connected, locked parts stay, rotation is a full circle after four turns', () => {
  const p = createUsbRs485NodeProject();
  const [w, h] = size(p.pcb);
  const sel = pickInBox(p, { x: -20, y: -20 }, { x: w + 20, y: h + 20 }, ctx).filter((k) => !k.startsWith('gfx:'));
  const moved = moveItems(p, sel, 1.5, -0.5);
  assert.equal(moved.footprints[3].xNm - p.pcb.footprints[3].xNm, 1.5e6);
  assert.equal(moved.tracks[5].points[0].yNm - p.pcb.tracks[5].points[0].yNm, -0.5e6);
  const locked = withPcb(p, { ...p.pcb, footprints: p.pcb.footprints.map((f, i) => (i === 0 ? { ...f, locked: true } : f)) });
  assert.equal(moveItems(locked, sel, 1, 0).footprints[0].xNm, p.pcb.footprints[0].xNm);
  let cur = p;
  for (let i = 0; i < 4; i++) cur = withPcb(cur, rotateItems90(cur, sel, { x: 20, y: 20 }));
  assert.deepEqual(cur.pcb.footprints, p.pcb.footprints);
  assert.deepEqual(cur.pcb.tracks, p.pcb.tracks);
});

test('Layer set matches the layer manager; every drawing survives save, load and KiCad export', () => {
  const p = createUsbRs485NodeProject();
  assert.equal(TECH_LAYERS.length, 27);
  const ids = getBoardLayers(p.pcb.stackup).map((l) => l.id);
  assert.deepEqual([...layersOfPreset('copper', ids)].sort(), ['B.Cu', 'Edge.Cuts', 'F.Cu']);
  const kinds: PcbGraphicItem[] = [
    { uuid: 'k1', kind: 'arc', layer: 'User.1', x1Mm: 1, y1Mm: 1, points: [{ xMm: 1, yMm: 1 }, { xMm: 2, yMm: 0 }, { xMm: 3, yMm: 1 }] },
    { uuid: 'k2', kind: 'bezier', layer: 'User.2', x1Mm: 1, y1Mm: 1, points: [{ xMm: 1, yMm: 1 }, { xMm: 2, yMm: 0 }, { xMm: 3, yMm: 1 }, { xMm: 4, yMm: 4 }] },
    { uuid: 'k3', kind: 'polygon', layer: 'User.Eco1', x1Mm: 1, y1Mm: 1, filled: true, points: [{ xMm: 1, yMm: 1 }, { xMm: 4, yMm: 1 }, { xMm: 3, yMm: 3 }] },
    { uuid: 'k4', kind: 'textbox', layer: 'User.Comments', x1Mm: 5, y1Mm: 5, x2Mm: 25, y2Mm: 12, text: 'Not: üretim öncesi kontrol' },
    { uuid: 'k5', kind: 'table', layer: 'User.Drawings', x1Mm: 5, y1Mm: 14, rows: [['A', 'B'], ['1', '2']] },
    { uuid: 'k6', kind: 'dimension', layer: 'User.Drawings', x1Mm: 0, y1Mm: 0, x2Mm: 10, y2Mm: 0, offsetMm: -4, dimAxis: 'horizontal' },
  ];
  const q = withPcb(p, { ...p.pcb, graphics: kinds });
  assert.deepEqual(parseProjectJson(serializeProject(q), createRcReferenceProject).project.pcb.graphics, kinds);
  const k = generateKicadPcbSExpr(q);
  for (const token of ['gr_arc', 'gr_curve', 'gr_poly', 'gr_text_box', 'dimension', 'Eco1.User', '"User.2"']) assert.ok(k.includes(token), token);
});

test('Edge.Cuts: a larger shape replaces the board, a smaller one becomes a cutout', () => {
  const p = createRcReferenceProject();
  const [w, h] = size(p.pcb);
  const rect = (x1: number, y1: number, x2: number, y2: number): PcbGraphicItem => ({
    uuid: 'new', kind: 'rect', layer: 'Edge.Cuts', x1Mm: x1, y1Mm: y1, x2Mm: x2, y2Mm: y2,
  });
  const bigger = addGraphics(p.pcb, [rect(-5, -5, w + 5, h + 5)]);
  assert.deepEqual([size(bigger), bigger.cutouts?.length], [[w + 10, h + 10], 0]);
  const cut = addGraphics(p.pcb, [rect(1, 1, 3, 3)]);
  assert.deepEqual([size(cut), cut.cutouts?.length], [[w, h], 1]);
  const smaller = replaceOuterProfile(p.pcb, [rect(0, 0, w - 4, h)]);
  assert.deepEqual([size(smaller), smaller.cutouts?.length], [[w - 4, h], 0]);
});

test('Grid: wide preset range, separate X/Y, per-object steps, origin and display density', () => {
  const g = { ...DEFAULT_GRID_CONFIG };
  const mm = gridChoices(g).map((s) => s.xMm);
  assert.deepEqual([mm[0], mm[mm.length - 1]], [10, 0.001]);
  assert.equal(gridChoices({ ...g, unit: 'mil' })[0].xMm, 25.4);
  assert.equal(stepGrid(g, 1).stepMm, 0.25);
  assert.equal(stepGrid(g, -1).stepMm, 1);
  assert.deepEqual(snapToGrid({ ...g, stepMm: 0.5, stepYMm: 2, originXMm: 0.1 }, 1.3, 2.9), { x: 1.1, y: 2 });
  const o = { ...g, overridesEnabled: true, overrides: { vias: 0.1 } };
  assert.deepEqual([gridStepFor(o, 'vias').xMm, gridStepFor(o, 'tracks').xMm], [0.1, 0.5]);
  assert.deepEqual(snapToGrid({ ...g, snapEnabled: false }, 1.23456, 0), { x: 1.2346, y: 0 });
  for (const step of [0.001, 0.0254, 0.5]) assert.ok(displayMultiple(step, 12) * step * 12 >= 9);
  assert.equal(parseLength('100mil', 'mm'), 2.54);
  assert.equal(parseLength('0,25', 'mm'), 0.25);
  assert.equal(parseLength('abc', 'mm'), null);
});
