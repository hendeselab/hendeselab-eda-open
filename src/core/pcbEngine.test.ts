import assert from 'node:assert/strict';
import test from 'node:test';
import { autoRouteProject } from './autorouter';
import { verifyFabrication } from './camVerify';
import { CIRCUIT_PROTOTYPES } from './circuitPrototypes';
import { fillCopperZones } from './copperPour';
import {
  computeRatsnest,
  generateExcellonDrill,
  generateFabricationFiles,
  generateGerberCopper,
  generateGerberSilkscreen,
  generateGerberSolderMask,
  generateIpc356,
  generateKicadPcbSExpr,
  resolveFootprintDef,
  runDrc,
  runErc,
} from './edaRules';
import { polyPolyNearest, shapePoly } from './geometry';
import { parseExcellon, parseGerber } from './gerberParser';
import {
  COMPONENT_LIBRARY,
  FOOTPRINT_LIBRARY,
  createRcReferenceProject,
  createRlcMvpProject,
  getComponentDef,
  mmToNm,
} from './library';
import { LIBRARY_ADVISORIES } from './libraryAdvisories';
import { createUsbRs485NodeProject } from './showcaseBoard';
import { buildSilkscreen } from './silkscreen';
import { textStrokes } from './strokeFont';
import type { ProjectGraph, RuleIssue, SchematicComponent, SchematicWire } from './types';

const errors = (issues: RuleIssue[]) => issues.filter((i) => i.severity === 'error');
const list = (issues: RuleIssue[]) => issues.map((i) => `${i.ruleId}: ${i.message}`).join('\n');

/** Schematic-only project from parts at (x, y) and named one-segment wires */
function sheet(
  parts: Array<[ref: string, def: string, x: number, y: number, value?: string]>,
  nets: Array<[net: string, ref: string, pin: string]>
): ProjectGraph {
  const base = createRcReferenceProject();
  const components = parts.map(([refdes, definitionId, x, y, value]): SchematicComponent => {
    const def = getComponentDef(definitionId);
    return {
      uuid: `t-${refdes}`, refdes, definitionId, value: value ?? def.defaultValue, x, y, rotation: 0,
      role: def.defaultRole, footprintId: def.footprintId, mpn: def.mpn,
    };
  });
  const wires = nets.map(([netName, ref, pinNo], i): SchematicWire => {
    const c = components.find((k) => k.refdes === ref);
    assert.ok(c, ref);
    const pin = getComponentDef(c.definitionId).pins.find((p) => p.number === pinNo);
    assert.ok(pin, `${ref}.${pinNo}`);
    const at = { x: c.x + pin.dx, y: c.y + pin.dy };
    return { uuid: `t-w${i}`, netName, points: [at, { x: at.x + (Math.sign(pin.dx) || 1) * 0.5, y: at.y }] };
  });
  return {
    ...base, components, wires, annotations: [],
    pcb: { ...base.pcb, footprints: [], tracks: [], vias: [] },
  };
}
const rules = (p: ProjectGraph) => new Set(runErc(p).map((i) => i.ruleId));

test('ERC-007: pin matrix separates real conflicts from legal connections', () => {
  const two = sheet(
    [['U1', 'ldo', 10, 10], ['U2', 'ldo', 30, 10], ['G', 'gnd', 50, 10]],
    [['VA', 'U1', '3'], ['VB', 'U2', '3'], ['OUT', 'U1', '2'], ['OUT', 'U2', '2'], ['GND', 'U1', '1'], ['GND', 'U2', '1'], ['GND', 'G', '1']]
  );
  const hit = runErc(two).find((i) => i.ruleId === 'ERC-007');
  assert.equal(hit?.severity, 'error', 'two regulators driving one rail must be an error');
  assert.ok(hit.messageEn?.includes('power output') && hit.atGrid);
});

test('ERC-009: removing the regulator is reported although a debug header touches the rail', () => {
  const board = createUsbRs485NodeProject();
  const rail = (p: ProjectGraph) => runErc(p).filter((i) => i.ruleId === 'ERC-009' && i.location === '+3V3');
  assert.equal(rail(board).length, 0);
  assert.equal(rail({ ...board, components: board.components.filter((c) => c.refdes !== 'U2') }).length, 1);
});

test('ERC-009: power is traced through inductors, and a rail nobody feeds is reported', () => {
  const parts: Parameters<typeof sheet>[0] = [
    ['J1', 'header2', 2, 10], ['U1', 'buck_lm2596s', 12, 10], ['L1', 'inductor_power', 24, 10],
    ['U2', 'max485', 40, 10], ['G', 'gnd', 60, 10],
  ];
  const wired: Parameters<typeof sheet>[1] = [
    ['VIN', 'J1', '1'], ['GND', 'J1', '2'], ['VIN', 'U1', '1'], ['GND', 'U1', '3'], ['GND', 'U1', '5'],
    ['SW', 'U1', '2'], ['SW', 'L1', '1'], ['V5', 'L1', '2'], ['V5', 'U1', '4'],
    ['V5', 'U2', '8'], ['GND', 'U2', '5'], ['GND', 'G', '1'],
  ];
  assert.ok(!runErc(sheet(parts, wired)).some((i) => i.ruleId === 'ERC-009'), 'V5 is fed through L1');
  const cut = wired.filter(([net, ref]) => !(net === 'V5' && ref === 'L1'));
  assert.ok(
    runErc(sheet(parts, cut)).some((i) => i.ruleId === 'ERC-009' && i.location === 'V5'),
    'without the inductor nothing feeds V5'
  );
});

test('ERC-010/015: shorted supply rails and case-only net names are errors', () => {
  const p = createRcReferenceProject();
  const short: ProjectGraph = {
    ...p,
    wires: [...p.wires, { uuid: 'x', netName: '+5V', points: p.wires.find((w) => w.netName === 'GND')!.points }],
  };
  assert.ok(errors(runErc(short)).some((i) => i.ruleId === 'ERC-010'), 'GND merged with +5V');
  const cased = sheet(
    [['R1', 'resistor', 10, 10], ['R2', 'resistor', 20, 10], ['G', 'gnd', 40, 10]],
    [['Vin', 'R1', '1'], ['Vin', 'R2', '1'], ['VIN', 'R1', '2'], ['VIN', 'R2', '2']]
  );
  assert.ok(rules(cased).has('ERC-015'));
});

test('ERC-012/013/014/017: dangling wires, loose labels, misplaced flags, missing pull-ups', () => {
  const p = createRcReferenceProject();
  const messy: ProjectGraph = {
    ...p,
    wires: [...p.wires, { uuid: 'dw', netName: '', points: [{ x: 60, y: 60 }, { x: 65, y: 60 }] }],
    annotations: [
      { uuid: 'l1', type: 'net-label', x: 80, y: 80, text: 'LOST' },
      { uuid: 'n1', type: 'no-connect', x: 90, y: 90 },
    ],
  };
  const found = rules(messy);
  for (const id of ['ERC-012', 'ERC-013', 'ERC-014']) assert.ok(found.has(id), id);
  const bus = (extra: Parameters<typeof sheet>[1], parts: Parameters<typeof sheet>[0] = []) =>
    sheet(
      [['U1', 'stm32g030', 20, 20], ['U2', 'adc_ads1115', 50, 20], ['G', 'gnd', 90, 10], ...parts],
      [['SDA', 'U1', '31'], ['SDA', 'U2', '9'], ...extra]
    );
  assert.ok(runErc(bus([])).some((i) => i.ruleId === 'ERC-017' && i.location === 'SDA'));
  const pulled = bus([['SDA', 'R1', '1'], ['+3V3', 'R1', '2'], ['+3V3', 'U1', '4']], [['R1', 'resistor', 70, 20, '4k7']]);
  assert.ok(!runErc(pulled).some((i) => i.ruleId === 'ERC-017'));
});

test('ERC-016/018: unmapped pins and parts that do not match the real device are blocked', () => {
  const p = createRcReferenceProject();
  const wrong: ProjectGraph = {
    ...p,
    components: p.components.map((c) => (c.refdes === 'R1' ? { ...c, definitionId: 'ne555' } : c)),
  };
  assert.ok(errors(runErc(wrong)).some((i) => i.ruleId === 'ERC-016'), 'NE555 on a 2-pad footprint');
  assert.ok(errors(runErc(sheet([['U1', 'mcu_rp2040', 10, 10]], []))).some((i) => i.ruleId === 'ERC-018'));
  for (const id of Object.keys(LIBRARY_ADVISORIES)) {
    assert.ok(COMPONENT_LIBRARY.some((c) => c.id === id), `advisory for unknown part ${id}`);
  }
});

test('Same local label on two sheets stays two nets and is reported (ERC-011)', () => {
  const p = sheet(
    [['R1', 'resistor', 10, 10], ['R2', 'resistor', 20, 10], ['R3', 'resistor', 10, 10], ['R4', 'resistor', 20, 10], ['G', 'gnd', 40, 10]],
    []
  );
  const onB = new Set(['R3', 'R4']);
  const link = (id: string, sheetId?: string): SchematicWire => ({ uuid: id, netName: '', sheetId, points: [{ x: 12, y: 10 }, { x: 18, y: 10 }] });
  const q: ProjectGraph = {
    ...p,
    sheets: [
      { id: 'sheet-1', name: 'A', size: 'A4', orientation: 'landscape', company: '', date: '' },
      { id: 'sheet-2', name: 'B', size: 'A4', orientation: 'landscape', company: '', date: '' },
    ],
    components: p.components.map((c) => (onB.has(c.refdes) ? { ...c, sheetId: 'sheet-2' } : c)),
    wires: [link('a'), link('b', 'sheet-2')],
    annotations: [
      { uuid: 'la', type: 'net-label', x: 15, y: 10, text: 'CLK' },
      { uuid: 'lb', type: 'net-label', x: 15, y: 10, text: 'CLK', sheetId: 'sheet-2' },
    ],
  };
  const erc = runErc(q);
  assert.ok(erc.some((i) => i.ruleId === 'ERC-011' && i.location === 'CLK'), list(erc));
});

test('Library: no footprint shorts its own pads, courtyards enclose pads, every symbol pin has a pad', () => {
  for (const f of Object.values(FOOTPRINT_LIBRARY)) {
    const pads = f.pads.map((p) => ({ p, poly: shapePoly(p.shape, p.xMm, p.yMm, p.widthMm, p.heightMm) }));
    for (let i = 0; i < pads.length; i++) {
      const { p } = pads[i];
      assert.ok(Math.abs(p.xMm) + p.widthMm / 2 <= f.courtyardW / 2 + 1e-6, `${f.id} courtyard width`);
      assert.ok(Math.abs(p.yMm) + p.heightMm / 2 <= f.courtyardH / 2 + 1e-6, `${f.id} courtyard height`);
      for (let j = i + 1; j < pads.length; j++) {
        if (p.pinNumber === pads[j].p.pinNumber || (p.layer !== pads[j].p.layer && p.layer !== 'All' && pads[j].p.layer !== 'All')) continue;
        const gap = polyPolyNearest(pads[i].poly, pads[j].poly).dist;
        assert.ok(gap >= 0.1, `${f.id}: pads ${p.pinNumber}/${pads[j].p.pinNumber} are ${gap.toFixed(3)} mm apart`);
      }
    }
  }
  for (const c of COMPONENT_LIBRARY) {
    if (!c.footprintId) continue;
    const pads = new Set(resolveFootprintDef(c.footprintId).pads.map((p) => p.pinNumber));
    for (const pin of c.pins) assert.ok(pads.has(pin.number), `${c.id} pin ${pin.number} has no pad`);
  }
});

test('Library: pin numbers corrected against manufacturer data stay correct', () => {
  const pin = (id: string, name: string) => getComponentDef(id).pins.find((p) => p.name === name)?.number;
  const golden: Array<[string, string, string]> = [
    ['opamp', 'OUT', '1'], ['opamp', 'IN-', '2'], ['opamp', 'IN+', '3'], ['opamp', 'GND', '4'], ['opamp', 'V+', '8'],
    ['stm32g030', 'SWDIO', '24'], ['stm32g030', 'SWCLK', '25'], ['stm32g030', 'PB6_SCL', '30'], ['stm32g030', 'PB7_SDA', '31'],
    ['mcu_stm32f405rg', 'VSS', '18'], ['mcu_stm32f405rg', 'VCAP_1', '31'],
    ['ic_drv8833', 'AOUT2', '4'], ['ic_drv8833', 'BOUT2', '5'],
    ['cp2102n', 'GND', '2'], ['cp2102n', 'D+', '3'], ['cp2102n', 'D-', '4'],
    ['mcu_esp32_s3', 'TXD0', '37'], ['mcu_esp32_s3', 'RXD0', '36'],
  ];
  for (const [id, name, number] of golden) assert.equal(pin(id, name), number, `${id} ${name}`);
  // A tactile switch joins the two legs on each long side; A and B must sit on different sides
  const sw = FOOTPRINT_LIBRARY.SW_TACT_6mm.pads;
  assert.ok(sw.filter((p) => p.pinNumber === '1').every((p) => p.yMm < 0));
  assert.ok(sw.filter((p) => p.pinNumber === '2').every((p) => p.yMm > 0));
});

test('Copper pour reaches the Gerber: regions, thermal gaps and dead-copper removal', () => {
  const p = createRlcMvpProject();
  const zone = fillCopperZones(p)[0];
  assert.equal(zone.layer, 'B.Cu');
  const gbr = parseGerber(generateGerberCopper(p, 'B.Cu'));
  assert.deepEqual(gbr.warnings, []);
  const area = gbr.islands.reduce((s, i) => s + i.areaMm2, 0);
  assert.ok(area > 1900 && area < 60 * 36, `plane area ${area}`);
  assert.ok(Math.abs(area - zone.areaMm2) < 35, 'file copper equals the filled zone plus pads and vias');
  const noNet: ProjectGraph = { ...p, pcb: { ...p.pcb, zones: [{ uuid: 'z', netName: 'NOPE', layer: 'F.Cu' }] } };
  const dead = fillCopperZones(noNet).find((z) => z.netName === 'NOPE');
  assert.equal(dead?.islands.length, 0, 'copper that touches nothing of its net is not etched');
  assert.ok((dead?.removedIslands.length ?? 0) > 0);
});

test('Gerber reader: clear polarity, nested islands and arcs', () => {
  const sq = (a: number, b: number) =>
    `G36*\nX${a}000000Y${a}000000D02*\nX${b}000000Y${a}000000D01*\nX${b}000000Y${b}000000D01*\nX${a}000000Y${b}000000D01*\nG37*`;
  const r = parseGerber(`%FSLAX46Y46*%\n%MOMM*%\n%LPD*%\n${sq(0, 10)}\n%LPC*%\n${sq(2, 8)}\n%LPD*%\n${sq(4, 6)}\nM02*`);
  assert.equal(r.islands.length, 2);
  assert.ok(Math.abs(r.islands[0].areaMm2 - 64) < 1e-6 && Math.abs(r.islands[1].areaMm2 - 4) < 1e-6);
  const c = parseGerber('%FSLAX46Y46*%\n%MOMM*%\n%ADD10C,0.1*%\nD10*\nX5000000Y0D02*\nG75*\nG03X5000000Y0I-5000000J0D01*\nM02*');
  const xs = c.strokes[0].points.map((q) => q.x);
  assert.ok(Math.min(...xs) < -4.98, 'full circle, not a zero-length arc');
  assert.ok(parseGerber('%FSLAX46Y46*%\nD11*\n').warnings.length >= 2, 'undefined aperture and missing M02');
});

test('CAM verification passes every sample and catches shorts, opens and missing copper', () => {
  for (const spec of CIRCUIT_PROTOTYPES) {
    const p = spec.createProject();
    const cam = verifyFabrication(p, generateFabricationFiles(p));
    assert.ok(cam.ok, `${spec.id}: ${cam.findings.map((f) => f.messageEn).join('; ')}`);
    assert.ok(cam.netsChecked > 0 && cam.padsChecked > 0);
  }
  const p = createRlcMvpProject();
  const files = generateFabricationFiles(p);
  const kinds = (f: Record<string, string>) => new Set(verifyFabrication(p, f).findings.map((x) => x.kind));

  const noPour = files['fabrication/B.Cu.gbr'].replace(/G36\*[\s\S]*?G37\*/g, '');
  assert.ok(kinds({ ...files, 'fabrication/B.Cu.gbr': noPour }).has('open'), 'ground plane lost on export');

  const bridge = files['fabrication/F.Cu.gbr'].replace('M02*', '%LPD*%\n%ADD99C,1.0*%\nD99*\nX3000000Y18000000D02*\nX3000000Y22250000D01*\nM02*');
  assert.ok(kinds({ ...files, 'fabrication/F.Cu.gbr': bridge }).has('short'), 'signal bridged to ground');

  const { 'fabrication/board-PTH.drl': _drl, ...noDrill } = files;
  assert.ok(kinds(noDrill).has('open'), 'without plated holes the two sides are not joined');
  assert.ok(kinds({ ...files, 'fabrication/F.Mask.gbr': 'M02*' }).has('mask'));
  assert.ok(kinds({ ...files, 'fabrication/F.Cu.gbr': 'M02*' }).has('missing-copper'));
});

test('Drill files: plated and non-plated holes are separate, slots are routed, pegs stay copper-free', () => {
  const p = createUsbRs485NodeProject();
  const pth = parseExcellon(generateExcellonDrill(p, 'PTH'));
  const npth = parseExcellon(generateExcellonDrill(p, 'NPTH'));
  assert.deepEqual([...pth.warnings, ...npth.warnings], []);
  assert.equal(npth.holes.length, 2, 'two USB-C locating pegs');
  const slots = pth.holes.filter((h) => h.x2 !== undefined);
  assert.equal(slots.length, 4, 'four USB-C shield slots');
  assert.ok(slots.every((s) => Math.abs(s.diaMm - 0.6) < 1e-9));
});

test('Solder mask: vias are tented by default and opened only when protection is "none"', () => {
  const p = createRlcMvpProject();
  const base = parseGerber(generateGerberSolderMask(p, 'B.Mask')).flashes.length;
  const open: ProjectGraph = { ...p, pcb: { ...p.pcb, vias: p.pcb.vias.map((v) => ({ ...v, protection: 'none' as const })) } };
  assert.equal(parseGerber(generateGerberSolderMask(open, 'B.Mask')).flashes.length, base + p.pcb.vias.length);
});

test('Silkscreen carries complete reference designators and never prints on pads', () => {
  const p = createUsbRs485NodeProject();
  const cam = verifyFabrication(p, generateFabricationFiles(p));
  assert.ok(!cam.findings.some((f) => f.kind === 'silk'), JSON.stringify(cam.findings));
  const len = (pts: Array<{ x: number; y: number }>) =>
    pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
  const total = (strokes: Array<{ points: Array<{ x: number; y: number }> }>) => strokes.reduce((s, t) => s + len(t.points), 0);
  // "SW1" sits clear of every pad on this board, so all of its ink must be there
  const ink = total(buildSilkscreen(p, 'F.SilkS').filter((s) => s.kind === 'refdes' && s.fpUuid === 'usb485-sw1'));
  assert.ok(Math.abs(ink - total(textStrokes('SW1', 0, 0, 1))) < 0.02, `SW1 ink ${ink}`);
  assert.ok(parseGerber(generateGerberSilkscreen(p, 'F.SilkS')).strokes.length > 100);
});

test('IPC-D-356A: records keep their fixed columns', () => {
  const lines = generateIpc356(createRlcMvpProject()).split('\n');
  assert.equal(lines[lines.length - 1], '999');
  const recs = lines.filter((l) => /^3[12]7/.test(l));
  assert.equal(recs.length, 16 + 5);
  for (const r of recs) {
    assert.equal(r[41], 'X', r);
    assert.equal(r[49], 'Y', r);
    assert.match(r.slice(42, 49), /^[+-]\d{6}$/);
  }
});

test('KiCad export: absolute pad angles, slots, unplated holes, all referenced layers declared', () => {
  const k = generateKicadPcbSExpr(createUsbRs485NodeProject());
  assert.match(k, /\(pad "2" smd rect \(at -2\.450 -4\.045 270\)/, 'rotated part must rotate its pads');
  assert.ok(k.includes('np_thru_hole') && k.includes('(drill oval 0.600 1.700)'));
  const declared = new Set([...k.matchAll(/^ {4}\(\d+ "([^"]+)"/gm)].map((m) => m[1]));
  for (const m of k.matchAll(/\(layer "([^"]+)"\)/g)) assert.ok(declared.has(m[1]), `layer ${m[1]} is not declared`);
  assert.equal((k.match(/\(/g) ?? []).length, (k.match(/\)/g) ?? []).length);
});

test('DRC measures round pads as circles and accepts neck-down only in front of fine pads', () => {
  const p = createRcReferenceProject();
  // J1.2 is a round 1.7 mm pad at (8, 18.27); this diagonal clears the circle but cuts its bounding box
  const d = (0.85 + 0.25 + 0.1 + 0.02) * Math.SQRT2;
  const trk = (id: string, pts: Array<[number, number]>, w = 0.2, netName = 'VOUT'): ProjectGraph['pcb']['tracks'][number] => ({
    uuid: id, netName, layer: 'F.Cu', widthNm: mmToNm(w), points: pts.map(([x, y]) => ({ xNm: mmToNm(x), yNm: mmToNm(y) })),
  });
  const near = (off: number): ProjectGraph => ({
    ...p, pcb: { ...p.pcb, tracks: [...p.pcb.tracks, trk('t', [[8 + off, 18.27], [8, 18.27 + off]])] },
  });
  const hits = (q: ProjectGraph) => runDrc(q).filter((i) => i.ruleId === 'DRC-010' && i.targetUuid === 't').length;
  assert.equal(hits(near(d)), 0);
  assert.ok(hits(near(d - 0.15)) > 0);

  const node = createUsbRs485NodeProject();
  assert.ok(node.pcb.tracks.some((t) => t.netName === '+3V3' && t.widthNm < mmToNm(0.4)), 'sample uses a neck-down');
  assert.ok(!runDrc(node).some((i) => i.ruleId === 'DRC-003'));
  const longThin: ProjectGraph = {
    ...node, pcb: { ...node.pcb, tracks: [...node.pcb.tracks, trk('thin', [[10, 38], [30, 38]], 0.2, '+3V3')] },
  };
  assert.ok(runDrc(longThin).some((i) => i.ruleId === 'DRC-003' && i.targetUuid === 'thin'));
});

test('Ratsnest reports the shortest missing links (n − 1 per open net)', () => {
  const p = createUsbRs485NodeProject({ routed: false });
  const open = computeRatsnest({ ...p, pcb: { ...p.pcb, zones: [] } }).filter((r) => !r.routed && r.netName === 'RS485_A');
  assert.equal(open.length, 2, 'three RS485_A pads need two links');
});

test('Autorouter: every sample routes completely with zero DRC findings and a verified netlist', () => {
  for (const spec of CIRCUIT_PROTOTYPES) {
    const r = autoRouteProject(spec.createProject(), { ripUpExisting: true, timeBudgetMs: 60_000 });
    assert.deepEqual(r.failedNets, [], `${spec.id} left nets open`);
    assert.equal(r.routedConnections, r.totalAttempted);
    const drc = runDrc(r.project);
    assert.equal(drc.length, 0, `${spec.id}:\n${list(drc)}`);
    const cam = verifyFabrication(r.project, generateFabricationFiles(r.project));
    assert.ok(cam.ok, `${spec.id}: ${cam.findings.map((f) => f.messageEn).join('; ')}`);
  }
});

test('Autorouter keeps existing copper and reports what it cannot route instead of forcing it', () => {
  const p = createRcReferenceProject();
  const kept = p.pcb.tracks.filter((t) => t.netName === 'GND');
  const r = autoRouteProject({ ...p, pcb: { ...p.pcb, tracks: kept } });
  for (const t of kept) assert.ok(r.project.pcb.tracks.some((q) => q.uuid === t.uuid));
  assert.deepEqual(r.failedNets, []);
  // A keepout wall across the whole board leaves no legal path for VOUT
  const wall: ProjectGraph = {
    ...p,
    pcb: { ...p.pcb, tracks: [], vias: [], keepoutZones: [{ uuid: 'k', xMm: 38, yMm: 0, wMm: 2, hMm: 34, layer: 'All' }] },
  };
  const blocked = autoRouteProject(wall);
  assert.ok(blocked.failedNets.includes('VOUT'));
  assert.equal(errors(runDrc(blocked.project)).length, 0, 'no illegal copper is drawn');
});
