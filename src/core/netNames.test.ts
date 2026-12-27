import test from 'node:test';
import assert from 'node:assert/strict';
import { runDrc } from './edaRules';
import { runErc } from './erc';
import { createRcReferenceProject } from './library';
import { extractNets, traceNets } from './math';
import { cleanNetName, findNetGroup, renameNet, wireBranches } from './netNames';
import { createUsbRs485NodeProject } from './showcaseBoard';
import type { ProjectGraph } from './types';

const pinsOf = (p: ProjectGraph) =>
  extractNets(p).map((n) => n.pins.map((q) => `${q.refdes}.${q.pinNumber}`).sort().join(' ')).sort();
const errors = (p: ProjectGraph) => [...runErc(p), ...runDrc(p)].filter((i) => i.severity === 'error').length;
const ok = (r: ReturnType<typeof renameNet>) => {
  assert.ok(r.ok);
  return r;
};

test('Net names are kept in one form', () => {
  assert.equal(cleanNetName('  usb d+ '), 'USB_D+');
  assert.equal(cleanNetName('sinyal'), 'SINYAL');
});

test('Net rename: every net of the showcase board, schematic and copper together', () => {
  const p = createUsbRs485NodeProject();
  assert.equal(errors(p), 0);
  for (const g of traceNets(p).groups) {
    if (g.ground || !g.name) continue;
    const r = ok(renameNet(p, { name: g.name }, 'yeni ad'));
    assert.equal(r.joins, false);
    const names = extractNets(r.project).map((n) => n.name);
    assert.ok(names.includes('YENI_AD'), g.name);
    assert.deepEqual(pinsOf(r.project), pinsOf(p), g.name);
    assert.ok(!r.project.wires.some((w) => w.netName === g.name));
    const copper = (q: ProjectGraph, n: string) => q.pcb.tracks.filter((t) => t.netName === n).length + q.pcb.vias.filter((v) => v.netName === n).length;
    assert.equal(copper(r.project, 'YENI_AD'), copper(p, g.name), g.name);
  }
  const named = traceNets(p).groups.find((g) => !g.auto && !g.ground && !g.ports.length)!;
  assert.equal(errors(ok(renameNet(p, { name: named.name }, 'yeni_ad')).project), 0);
});

test('Net rename: naming an automatic net does not shift the copper of the other numbered nets', () => {
  const base = createRcReferenceProject();
  // Without any name every net but ground is numbered
  const p: ProjectGraph = { ...base, wires: base.wires.map((w) => ({ ...w, netName: '' })), annotations: [] };
  const numbered = traceNets(p).groups.filter((g) => g.auto && g.name).sort((a, b) => a.name.localeCompare(b.name));
  assert.ok(numbered.length >= 2);
  const [first, second] = numbered;
  const track = (uuid: string, netName: string) => ({ uuid, netName, layer: 'F.Cu' as const, widthNm: 250000, points: [{ xNm: 0, yNm: 0 }, { xNm: 1000000, yNm: 0 }] });
  const q = { ...p, pcb: { ...p.pcb, tracks: [track('a', first.name), track('b', second.name)] } };
  const r = ok(renameNet(q, { name: first.name }, 'VIN')).project;
  const netAt = (refdes: string, pin: string) => extractNets(r).find((n) => n.pins.some((x) => x.refdes === refdes && x.pinNumber === pin))!.name;
  assert.equal(r.pcb.tracks[0].netName, 'VIN');
  assert.equal(r.pcb.tracks[1].netName, netAt(second.pins[0].refdes, second.pins[0].pinNumber));

  // An empty name gives the number back
  const back = ok(renameNet(r, { name: 'VIN' }, '')).project;
  assert.ok(traceNets(back).groups.every((g) => g.auto || g.ground));
});

test('Net rename: joining is announced, ground is fixed, one branch can move to another net', () => {
  const p = createUsbRs485NodeProject();
  const groups = traceNets(p).groups;
  const free = groups.filter((g) => !g.ground && !g.auto && !g.ports.length);
  const joined = ok(renameNet(p, { name: free[0].name }, free[1].name));
  assert.equal(joined.joins, true);
  assert.equal(extractNets(joined.project).length, extractNets(p).length - 1);

  const gnd = renameNet(p, { name: 'GND' }, 'MASSE');
  assert.equal(gnd.ok, false);

  const spread = free.find((g) => wireBranches(p).filter((b) => b.wires.some((w) => g.wires.includes(w.uuid))).length > 1)!;
  const wire = spread.wires[0];
  const moved = ok(renameNet(p, { wire }, 'DAL', { scope: 'branch' })).project;
  const now = traceNets(moved).groups;
  assert.equal(findNetGroup(now, { wire })!.name, 'DAL');
  assert.ok(now.some((g) => g.name === spread.name));
});
