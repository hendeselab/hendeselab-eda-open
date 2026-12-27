import test from 'node:test';
import assert from 'node:assert/strict';
import { createLdo3v3RegulatorProject, createOpAmpAudioFilterProject } from './circuitPrototypes';
import { createMcuControlBoardProject, createRcReferenceProject, createRlcMvpProject, getActiveSheet } from './library';
import { extractNets } from './math';
import { allSchItems, deleteSchItems, duplicateSchItems, moveSchItems, pickSchInBox, rotateSchItems90, schSelectionBox, splitSchKeys, wirePath, type SchItemKey } from './schematicSelection';
import type { ProjectGraph } from './types';

const nets = (p: ProjectGraph) => extractNets(p).map((n) => n.pins.map((q) => `${q.componentUuid}.${q.pinNumber}`).sort());
/** Wire names join nets on their own, so geometry is only tested without them */
const unnamed = (p: ProjectGraph): ProjectGraph => ({ ...p, wires: p.wires.map((w) => ({ ...w, netName: '' })) });
const stillJoined = (before: string[][], after: string[][]) => {
  const net = new Map(after.flatMap((g, i) => g.map((pin) => [pin, i] as const)));
  return before.every((g) => new Set(g.map((pin) => net.get(pin))).size <= 1);
};

test('Schematic box: left to right takes whole items, right to left everything touched', () => {
  const p = createRcReferenceProject();
  const sheet = getActiveSheet(p).id;
  const r = p.components.find((c) => c.refdes === 'R1')!;
  const a = { x: r.x - 1, y: r.y - 1 };
  const b = { x: r.x + 1, y: r.y + 1 };
  assert.deepEqual(pickSchInBox(p, sheet, a, b), []);
  assert.ok(pickSchInBox(p, sheet, b, a).includes(`comp:${r.uuid}`));
  const whole = pickSchInBox(p, sheet, { x: r.x - 3, y: r.y - 1 }, { x: r.x + 3, y: r.y + 1 });
  assert.ok(whole.includes(`comp:${r.uuid}`));
  assert.equal(splitSchKeys(allSchItems(p, sheet)).comps.length, p.components.length);
  assert.equal(splitSchKeys(pickSchInBox(p, sheet, { x: 200, y: 200 }, { x: -1, y: -1 }, { symbols: false, wires: true, labels: true, graphics: true })).comps.length, 0);
});

test('Schematic move: no connection is lost whatever is dragged', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const make of [createRcReferenceProject, createRlcMvpProject, createMcuControlBoardProject, createOpAmpAudioFilterProject, createLdo3v3RegulatorProject]) {
    const p = unnamed(make());
    const sheet = getActiveSheet(p).id;
    const before = nets(p);
    for (let i = 0; i < 60; i++) {
      const at = { x: rnd() * 34, y: rnd() * 22 };
      const keys = i % 2 ? pickSchInBox(p, sheet, { x: at.x + 9, y: at.y + 7 }, at) : ([`comp:${p.components[i % p.components.length].uuid}`] as SchItemKey[]);
      const [dx, dy] = [Math.round(rnd() * 8 - 4), Math.round(rnd() * 8 - 4)];
      const moved = { ...p, ...moveSchItems(p, keys, dx, dy) };
      assert.ok(stillJoined(before, nets(moved)), `${p.name}: ${keys.join(' ')} by ${dx},${dy}`);
      assert.ok(moved.wires.every((w) => w.points.every((q) => Number.isInteger(q.x) && Number.isInteger(q.y))));
    }
  }
});

test('Schematic group: rotate, delete and paste', () => {
  const p = createRcReferenceProject();
  const sheet = getActiveSheet(p).id;
  const keys = allSchItems(p, sheet);
  let turned = p;
  for (let i = 0; i < 4; i++) {
    turned = rotateSchItems90(turned, keys);
    assert.ok(stillJoined(nets(p), nets(turned)));
  }
  const [a, b] = [schSelectionBox(p, keys)!, schSelectionBox(turned, keys)!];
  assert.ok(Math.abs(a.maxX - a.minX - (b.maxX - b.minX)) < 1.5);
  assert.equal(deleteSchItems(p, keys).components.length, 0);

  const copy = duplicateSchItems(p, p, keys, sheet, 3, 20, 'x');
  assert.equal(copy.project.components.length, 2 * p.components.length);
  assert.equal(copy.keys.length, keys.length);
  assert.equal(new Set(copy.project.components.map((c) => c.uuid)).size, copy.project.components.length);
  assert.equal(new Set(copy.project.components.map((c) => c.refdes)).size, new Set(p.components.map((c) => c.refdes)).size * 2);
});

test('Wire path follows the corner mode', () => {
  assert.deepEqual(wirePath({ x: 0, y: 0 }, { x: 5, y: 2 }, 'ortho'), [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 2 }]);
  assert.deepEqual(wirePath({ x: 0, y: 0 }, { x: 5, y: 2 }, '45-deg'), [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 5, y: 2 }]);
  assert.deepEqual(wirePath({ x: 0, y: 0 }, { x: 2, y: -5 }, '45-deg'), [{ x: 0, y: 0 }, { x: 0, y: -3 }, { x: 2, y: -5 }]);
  assert.deepEqual(wirePath({ x: 0, y: 0 }, { x: 5, y: 2 }, 'free'), [{ x: 0, y: 0 }, { x: 5, y: 2 }]);
});
