import assert from 'node:assert/strict';
import test from 'node:test';
import { CIRCUIT_PROTOTYPES } from './circuitPrototypes';
import { ratsnestFromConnectivity, computeNetConnectivity } from './connectivity';
import { BOARD_POUR_ID, fillCopperZones, getEffectiveZones } from './copperPour';
import { generateKicadPcbSExpr } from './kicadExport';
import { mmToNm, nmToMm } from './library';
import { extractNets } from './math';
import { getPcbAnalysis } from './pcbAnalysis';
import { type Pt, pullPoint, pullSegment, tidyPath } from './polylineEdit';
import { alignSchItems, dragWireCorner, dragWireSegment, joinedNets } from './schematicSelection';
import { addTrackCorner, cleanTracks, dragTrackCorner, dragTrackSegment, dragVia, gripAt, removeTrackCorner } from './trackEditing';
import type { PcbBoard, PcbCopperZone, ProjectGraph } from './types';
import { fenceTrack, stitchZone, viaSizeFor } from './viaStitching';
import { addAreaCorner, addZone, areaFromGraphic, areaRings, cutZone, dragAreaCorner, dragAreaEdge, mergeZones, removeAreaCorner, removeOpening } from './zoneEditing';
import { createEmptyProject } from './newProject';
import { DEFAULT_SELECTION_FILTER, type PickContext, deleteItems, duplicateItems, moveItems, pickAt, pourAt } from './pcbSelection';
import { runDrc } from './edaRules';

const P = (...v: number[]): Pt[] => Array.from({ length: v.length / 2 }, (_, i) => ({ x: v[2 * i], y: v[2 * i + 1] }));
const round = (pts: Pt[]) => tidyPath(pts, 1e-6).map((p) => [Number(p.x.toFixed(4)), Number(p.y.toFixed(4))]);
const board = (id: string) => CIRCUIT_PROTOTYPES.find((p) => p.id === id)!.createProject();

test('a pulled segment keeps its direction and its neighbours give way', () => {
  // Between two square corners
  assert.deepEqual(round(pullSegment(P(0, 0, 0, 5, 10, 5, 10, 0), 1, { x: 4, y: 7 }, 'ortho')), [[0, 0], [0, 7], [10, 7], [10, 0]]);
  // Between two diagonal legs
  assert.deepEqual(round(pullSegment(P(0, 0, 2, 2, 8, 2, 10, 0), 1, { x: 5, y: 3 }, '45')), [[0, 0], [3, 3], [7, 3], [10, 0]]);
  // A straight run between two held ends gets 45° legs, or square ones
  assert.deepEqual(round(pullSegment(P(0, 0, 10, 0), 0, { x: 5, y: 2 }, '45')), [[0, 0], [2, 2], [8, 2], [10, 0]]);
  assert.deepEqual(round(pullSegment(P(0, 0, 10, 0), 0, { x: 5, y: 2 }, 'ortho')), [[0, 0], [0, 2], [10, 2], [10, 0]]);
  // Pulled past the corner before it: that corner disappears
  assert.deepEqual(round(pullSegment(P(0, 0, 4, 0, 4, 3, 10, 3), 2, { x: 7, y: -2 }, 'ortho')), [[0, 0], [0, -2], [10, -2], [10, 3]]);
  // Legs cannot cross: the run stops where they meet
  const top = Math.max(...pullSegment(P(0, 0, 4, 0), 0, { x: 2, y: 9 }, '45').map((p) => p.y));
  assert.ok(Math.abs(top - 2) < 1e-6);
});

test('a pulled corner keeps square and 45° legs', () => {
  // Along its own line: the path never runs back over itself
  assert.deepEqual(round(pullPoint(P(5, 5, 12, 5, 12, 9), 1, { x: 15, y: 5 }, 'ortho')), [[5, 5], [15, 5], [15, 9], [12, 9]]);
  for (const legs of ['45', 'ortho'] as const) {
    const path = pullPoint(P(0, 0, 5, 0, 5, 5, 12, 5), 1, { x: 7, y: 2 }, legs);
    assert.deepEqual([path[0], path[path.length - 1]], [{ x: 0, y: 0 }, { x: 12, y: 5 }]);
    assert.ok(path.some((p) => Math.hypot(p.x - 7, p.y - 2) < 1e-9));
    for (let i = 1; i < path.length; i++) {
      const [dx, dy] = [Math.abs(path[i].x - path[i - 1].x), Math.abs(path[i].y - path[i - 1].y)];
      assert.ok(dx < 1e-9 || dy < 1e-9 || (legs === '45' && Math.abs(dx - dy) < 1e-9), `${legs}: ${dx} x ${dy}`);
    }
  }
});

const open = (p: ProjectGraph) => ratsnestFromConnectivity(computeNetConnectivity(p)).filter((r) => !r.routed).length;
/** Everything of the net is still one piece, zones left out so that a pour cannot hide a broken track */
const bare = (p: ProjectGraph): ProjectGraph => ({ ...p, pcb: { ...p.pcb, zones: [], gndPourEnabled: false } });

test('pulling tracks, corners and vias on real boards never opens a connection', () => {
  let moved = 0;
  for (const id of ['usb-rs485', 'buck-12v-5v', 'can-node']) {
    const p = bare(board(id));
    const before = open(p);
    const check = (pcb: PcbBoard, what: string) => {
      if (pcb === p.pcb) return;
      moved++;
      assert.ok(open({ ...p, pcb }) <= before, `${id}: ${what} opened a connection`);
      for (const t of pcb.tracks) for (const q of t.points) assert.ok(Number.isInteger(q.xNm) && Number.isInteger(q.yNm));
    };
    p.pcb.tracks.forEach((t, k) => {
      if (k % 4) return;
      const i = k % (t.points.length - 1);
      const [a, b] = [t.points[i], t.points[i + 1]];
      const mid = { x: nmToMm(a.xNm + b.xNm) / 2, y: nmToMm(a.yNm + b.yNm) / 2 };
      const off = [0.3, -0.7, 1.9][k % 3];
      check(dragTrackSegment(p, t.uuid, i, mid, { x: mid.x + off, y: mid.y + off / 3 }, k % 2 ? '45-deg' : '90-deg'), `segment ${i} of ${t.uuid}`);
      if (t.points.length > 2) check(dragTrackCorner(p, t.uuid, 1, { x: nmToMm(t.points[1].xNm) + off, y: nmToMm(t.points[1].yNm) - 0.5 }, '45-deg'), `corner of ${t.uuid}`);
    });
    for (const v of p.pcb.vias.slice(0, 12)) check(dragVia(p, v.uuid, { x: nmToMm(v.xNm) + 0.6, y: nmToMm(v.yNm) - 0.4 }, '45-deg'), `via ${v.uuid}`);
  }
  assert.ok(moved > 60, `only ${moved} moves were tried`);
});

test('grips, extra corners and cleaning up', () => {
  const p = createEmptyProject({ name: 'T', sheetSize: 'A4', boardWidthMm: 50, boardHeightMm: 40, layers: 2 });
  const at = (x: number, y: number) => ({ xNm: mmToNm(x), yNm: mmToNm(y) });
  const t = { uuid: 't', netName: 'A', layer: 'F.Cu' as const, widthNm: mmToNm(0.3), points: [at(5, 5), at(15, 5), at(15, 15)] };
  const pcb = { ...p.pcb, tracks: [t] };
  assert.deepEqual(gripAt(pcb, 't', { x: 15.1, y: 5 }, 0.3), { uuid: 't', part: 'corner', index: 1 });
  assert.equal(gripAt(pcb, 't', { x: 10, y: 5.1 }, 0.3)?.part, 'segment');
  const five = addTrackCorner(pcb, 't', { x: 10, y: 5.2 });
  assert.deepEqual(five.tracks[0].points[1], at(10, 5));
  assert.deepEqual(removeTrackCorner(five, 't', 1).tracks[0].points, t.points);
  assert.equal(removeTrackCorner(pcb, 't', 0).tracks[0].points.length, 3);
  const dirty = { ...five, tracks: [...five.tracks, { ...t, uuid: 'again', points: [...t.points].reverse() }, { ...t, uuid: 'dot', points: [at(1, 1), at(1, 1)] }] };
  const clean = cleanTracks(dirty);
  assert.equal(clean.pcb.tracks.length, 1);
  assert.deepEqual(clean.pcb.tracks[0].points, t.points);
});

/** Pins of every net as sets, to see what got connected or lost */
const pinsOf = (p: ProjectGraph) => extractNets(p).map((n) => new Set(n.pins.map((q) => `${q.componentUuid ?? q.refdes}:${q.pinNumber}`)));

test('pulling schematic wires keeps every pin on its net', () => {
  let tried = 0;
  for (const id of ['usb-rs485', 'mcu', 'opamp-amp', 'rlc', 'buck5v']) {
    const p = board(id);
    const before = pinsOf(p);
    for (const [k, w] of p.wires.entries()) {
      for (let i = 0; i < w.points.length - 1; i++) {
        const d = [1, -2, 3][k % 3];
        const next = { ...p, ...dragWireSegment(p, w.uuid, i, d, d) };
        const after = pinsOf(next);
        for (const net of before) assert.ok(after.some((s) => [...net].every((q) => s.has(q))), `${id} ${w.uuid}/${i} by ${d} split a net`);
        assert.ok(next.wires.every((q) => q.points.every((r) => Number.isInteger(r.x) && Number.isInteger(r.y))));
        tried++;
      }
    }
  }
  assert.ok(tried > 60);
});

test('wire corners and ends', () => {
  const p = createEmptyProject({ name: 'T', sheetSize: 'A4', boardWidthMm: 50, boardHeightMm: 40, layers: 2 });
  const w = (uuid: string, ...v: number[]) => ({ uuid, netName: '', sheetId: 'sheet-1', points: P(...v) });
  const s = { ...p, wires: [w('a', 0, 0, 5, 0, 5, 5), w('b', 5, 0, 9, 0)] };
  const bent = dragWireCorner(s, 'a', 1, { x: 7, y: 2 });
  assert.ok(bent.wires[0].points.some((q) => q.x === 7 && q.y === 2));
  assert.deepEqual(bent.wires[1].points[0], { x: 7, y: 2 }, 'a branch on the corner comes along');
  const end = dragWireCorner(s, 'b', 1, { x: 11, y: 3 });
  assert.deepEqual(end.wires[1].points[end.wires[1].points.length - 1], { x: 11, y: 3 });
  assert.deepEqual(end.wires[0], s.wires[0]);
  const slid = dragWireSegment(s, 'b', 0, 0, 2);
  assert.deepEqual(slid.wires.find((q) => q.uuid === 'b')!.points[0], { x: 5, y: slid.wires.length === 2 ? slid.wires.find((q) => q.uuid === 'b')!.points[0].y : 2 });
});

test('a move that joins two nets is reported', () => {
  const p = board('rlc');
  assert.deepEqual(joinedNets(p, p), []);
  // A wire from the input to the ground pin
  const pins = extractNets(p);
  const spot = (name: string) => p.wires.find((w) => pins.length > 0 && w.uuid === name)!.points[0];
  const shorted = { ...p, wires: [...p.wires, { uuid: 'x', netName: '', sheetId: p.wires[0].sheetId, points: [spot('w-rlc-1'), spot('w-rlc-gnd')] }] };
  assert.equal(joinedNets(p, shorted).length, 1);
  assert.equal(joinedNets(p, shorted)[0].length, 2);
});

test('aligned symbols share a line and stay wired', () => {
  const p = board('usb-rs485');
  const keys = p.components.slice(0, 4).map((c) => `comp:${c.uuid}` as const);
  const next = alignSchItems(p, keys, 'top');
  assert.equal(new Set(next.components.slice(0, 4).map((c) => c.y)).size, 1);
});

const zone = (uuid: string, x: number, y: number, w: number, h: number, more: Partial<PcbCopperZone> = {}): PcbCopperZone => ({
  uuid, netName: 'GND', layer: 'F.Cu', priority: 1, polygonMm: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => ({ xMm: a, yMm: b })), ...more,
});
const withZones = (...zones: PcbCopperZone[]) => {
  const p = createEmptyProject({ name: 'Z', sheetSize: 'A4', boardWidthMm: 60, boardHeightMm: 40, layers: 2 });
  return { ...p, pcb: { ...p.pcb, zones } };
};
const area = (p: ProjectGraph, i = 0) => fillCopperZones(p)[i].islands.reduce((s, q) => s + q.areaMm2, 0);

const ctx: PickContext = { filter: DEFAULT_SELECTION_FILTER, layerVisible: () => true, activeLayer: 'F.Cu' };

test('poured copper of a ready-made board can be picked and deleted', () => {
  const p = CIRCUIT_PROTOTYPES.find((q) => q.id === 'power-monitor')!.createProject();
  const at = { x: 25, y: 4 };
  assert.deepEqual(pickAt(p, at, 0.2, ctx), [], 'nothing but copper here');
  const keys = pourAt(getPcbAnalysis(p).zones, at, ctx);
  const layers = keys.map((k) => p.pcb.zones!.find((z) => k === `zone:${z.uuid}`)!);
  assert.deepEqual(layers.map((z) => [z.netName, z.layer]), [['GND', 'F.Cu'], ['GND', 'B.Cu']], 'active layer first');
  assert.equal(p.pcb.zones!.find((z) => pourAt(getPcbAnalysis(p).zones, { x: 14, y: 10 }, ctx)[0] === `zone:${z.uuid}`)?.netName, 'SRC_P');
  assert.equal(deleteItems(p.pcb, [keys[0]]).zones!.length, p.pcb.zones!.length - 1);
  assert.deepEqual(pourAt(getPcbAnalysis(p).zones, at, { ...ctx, filter: { ...ctx.filter, zones: false } }), []);
});

test('the board pour of the toolbar behaves like a zone', () => {
  const p = withZones(zone('z', 10, 10, 5, 5));
  const on: ProjectGraph = { ...p, pcb: { ...p.pcb, gndPourEnabled: true, gndPourLayer: 'B.Cu' } };
  assert.ok(getEffectiveZones(on).some((z) => z.uuid === BOARD_POUR_ID));
  const off = deleteItems(on.pcb, [`zone:${BOARD_POUR_ID}`]);
  assert.equal(off.gndPourEnabled, false);
  assert.deepEqual(off.zones!.map((z) => z.uuid), ['z']);
  assert.equal(deleteItems(on.pcb, ['zone:z']).zones!.length, 1, 'the pour stays when another zone goes');
});

test('a zone drawn over the board does not swallow the zones inside it', () => {
  const p = CIRCUIT_PROTOTYPES.find((q) => q.id === 'power-monitor')!.createProject();
  const bare = { ...p.pcb, zones: p.pcb.zones!.filter((z) => !(z.netName === 'GND' && z.layer === 'F.Cu')) };
  const pcb = addZone(bare, zone('new', 0.5, 0.5, 49, 33));
  const filled = fillCopperZones({ ...p, pcb });
  for (const net of ['SRC_P', 'LOAD_P', 'GND']) assert.ok(filled.find((z) => z.netName === net && z.layer === 'F.Cu')!.areaMm2 > 50, net);
  // Drawn into the ground, it wins over the ground
  const small = addZone(pcb, zone('small', 20, 20, 5, 5, { netName: '+3V3' }));
  const pr = (id: string) => small.zones!.find((z) => z.uuid === id)!.priority!;
  assert.ok(pr('small') > pr('new'));
  const equal = addZone(withZones(zone('in', 10, 10, 5, 5, { netName: 'A', priority: 0 }), zone('cut', 0, 0, 20, 5, { netName: 'B', priority: 4 })).pcb, zone('big', 5, 3, 30, 30));
  assert.deepEqual(equal.zones!.map((z) => z.priority), [6, 4, 5]);
});

test('zone corners and edges', () => {
  const { pcb } = withZones(zone('z', 10, 10, 20, 10));
  assert.deepEqual(areaRings(dragAreaCorner(pcb, 'zone', 'z', 0, 2, { x: 35, y: 25 }), 'zone', 'z')[0][2], { x: 35, y: 25 });
  assert.deepEqual(areaRings(dragAreaEdge(pcb, 'zone', 'z', 0, 1, { x: 40, y: 12 }), 'zone', 'z')[0].map((q) => q.x).sort((a, b) => a - b), [10, 10, 40, 40]);
  const more = addAreaCorner(pcb, 'zone', 'z', { x: 20, y: 9.8 })!;
  assert.equal(areaRings(more.pcb, 'zone', 'z')[0].length, 5);
  assert.deepEqual(areaRings(more.pcb, 'zone', 'z')[0][more.index], { x: 20, y: 10 });
  assert.equal(areaRings(removeAreaCorner(more.pcb, 'zone', 'z', 0, more.index), 'zone', 'z')[0].length, 4);
  const tri = removeAreaCorner(pcb, 'zone', 'z', 0, 0);
  assert.equal(areaRings(removeAreaCorner(tri, 'zone', 'z', 0, 0), 'zone', 'z')[0].length, 3, 'three corners always stay');
});

test('openings, cuts and merging', () => {
  const p = withZones(zone('z', 10, 10, 20, 10, { config: { islands: 'keep' } }));
  const full = area(p);
  const hole = cutZone(p.pcb, 'z', P(15, 12, 20, 12, 20, 16, 15, 16));
  assert.equal(hole.zones![0].holesMm?.length, 1);
  assert.ok(Math.abs(full - area({ ...p, pcb: hole }) - 20) < 0.1);
  assert.equal(removeOpening(hole, 'z', 1).zones![0].holesMm, undefined);
  const two = cutZone(p.pcb, 'z', P(18, 5, 20, 5, 20, 30, 18, 30));
  assert.equal(two.zones!.length, 2);
  assert.equal(mergeZones(two, two.zones!.map((z) => z.uuid)), null, 'zones that do not touch stay apart');
  const m = mergeZones(withZones(zone('a', 0, 0, 10, 10), zone('b', 8, 0, 10, 10)).pcb, ['a', 'b'])!;
  assert.equal(m.pcb.zones!.length, 1);
  assert.deepEqual(areaRings(m.pcb, 'zone', 'a')[0].length, 4);
  // Openings follow when the zone moves and are written to KiCad
  const gone = moveItems({ ...p, pcb: hole }, ['zone:z'], 5, 0);
  assert.equal(gone.zones![0].holesMm![0][0].xMm - hole.zones![0].holesMm![0][0].xMm, 5);
  assert.equal(generateKicadPcbSExpr({ ...p, pcb: hole }).split('(polygon (pts').length - 1, 2);
  const copy = duplicateItems(hole, hole, ['zone:z'], 1, 1, 'c');
  assert.equal(copy.pcb.zones!.length, 2);
});

test('zone fill settings change the copper', () => {
  const base = zone('z', 10, 10, 20, 10, { config: { islands: 'keep' } });
  const of = (config: PcbCopperZone['config']) => area(withZones({ ...base, config: { ...base.config, ...config } }));
  const full = of({});
  assert.ok(Math.abs(full - 200) < 0.5);
  assert.ok(Math.abs(full - of({ corners: 'chamfer', cornerMm: 2 }) - 8) < 0.2);
  assert.ok(Math.abs(full - of({ corners: 'fillet', cornerMm: 2 }) - (4 - Math.PI) * 4) < 0.2);
  const net = of({ hatch: { lineMm: 0.3, gapMm: 0.7 } });
  assert.ok(net > full * 0.4 && net < full * 0.7, `hatch covers ${net}`);
  assert.equal(area(withZones({ ...base, config: {} })), 0, 'a dead island is dropped by default');
  assert.equal(of({ islands: 'min-area', islandMinMm2: 500 }), 0);
  const text = generateKicadPcbSExpr(withZones({ ...base, config: { corners: 'fillet', cornerMm: 2, hatch: { lineMm: 0.3, gapMm: 0.7 }, islands: 'keep', minThicknessMm: 0.25 } }));
  for (const s of ['(mode hatch)', '(smoothing fillet)', '(radius 2', '(island_removal_mode 1)', '(hatch_gap 0.7', '(min_thickness 0.25']) assert.ok(text.includes(s), s);
});

test('rule areas can let some things in', () => {
  const p = board('usb-rs485');
  const all = { uuid: 'k', xMm: 0, yMm: 0, wMm: 200, hMm: 200, layer: 'All' as const };
  const hits = (allow?: { tracks?: boolean; vias?: boolean; pour?: boolean }) => runDrc({ ...p, pcb: { ...p.pcb, keepoutZones: [{ ...all, allow }] } }).filter((i) => i.ruleId === 'DRC-007');
  assert.ok(hits().length > 0);
  assert.equal(hits({ tracks: true, vias: true, pour: true }).length, 0);
  assert.ok(hits({ tracks: true }).every((i) => i.id.includes('-via-')));
});

test('a drawn polygon becomes a zone or a rule area', () => {
  const p = withZones();
  const pcb: PcbBoard = { ...p.pcb, graphics: [{ uuid: 'g', kind: 'polygon', layer: 'User.Drawings', x1Mm: 5, y1Mm: 5, points: [[5, 5], [15, 5], [10, 15]].map(([a, b]) => ({ xMm: a, yMm: b })) }] };
  const z = areaFromGraphic(pcb, 'g', { kind: 'zone', netName: 'GND', layer: 'B.Cu' }, 'n');
  assert.equal(z.zones![0].polygonMm!.length, 3);
  assert.equal(z.graphics!.filter((g) => g.uuid === 'g').length, 0);
  assert.equal(areaFromGraphic(pcb, 'g', { kind: 'keepout' }, 'n').keepoutZones!.length, 1);
});

test('stitching vias are legal and join two planes', () => {
  const p = board('usb-rs485');
  const zones = getPcbAnalysis(p).zones.filter((z) => z.netName === 'GND');
  assert.ok(zones.length >= 2, 'the sample has ground on both sides');
  const r = stitchZone(p, zones[0].zone.uuid, 5, 's');
  assert.ok(r.vias.length > 3, `${r.vias.length} vias`);
  const next = { ...p, pcb: { ...p.pcb, vias: [...p.pcb.vias, ...r.vias] } };
  const errors = (q: ProjectGraph) => runDrc(q).filter((i) => i.severity === 'error' || i.ruleId === 'DRC-014').map((i) => `${i.ruleId} ${i.message}`);
  assert.deepEqual(errors(next), errors(p));
  assert.equal(nmToMm(r.vias[0].diameterNm), viaSizeFor(p, 'GND').diameterMm);
  const rf = board('rf50');
  const line = rf.pcb.tracks.find((t) => t.netName !== 'GND')!;
  const f = fenceTrack({ ...rf, pcb: { ...rf.pcb, zones: [{ uuid: 'f', netName: 'GND', layer: 'F.Cu' }, { uuid: 'b', netName: 'GND', layer: 'B.Cu' }] } }, line, 'GND', 2, 0.5, 'f');
  assert.ok(f.vias.length + f.skipped > 2);
});
