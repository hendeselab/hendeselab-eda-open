import assert from 'node:assert/strict';
import test from 'node:test';
import { runDrc, runErc } from './edaRules';
import { EXAMPLE_BOARDS, type ExampleId, createExampleBoard } from './exampleBoards';
import { LIBRARY_ADVISORIES } from './libraryAdvisories';
import { getComponentDef, nmToMm } from './library';
import { extractNets } from './math';
import { layoutSections } from './referenceBoard';

const IDS = Object.keys(EXAMPLE_BOARDS) as ExampleId[];
const partsOf = (id: ExampleId) => EXAMPLE_BOARDS[id].sections.flatMap((s) => s.parts);

test('Ready circuits: the drawn sheet has exactly the connections of the part table', () => {
  for (const id of IDS) {
    const want = new Map<string, string[]>();
    for (const p of partsOf(id)) {
      const def = getComponentDef(p.def);
      for (const [pin, net] of Object.entries(p.nets)) {
        assert.ok(def.pins.some((q) => q.number === pin), `${id}: ${p.ref} has no pin ${pin}`);
        want.set(net, [...(want.get(net) ?? []), `${p.ref}.${pin}`]);
      }
    }
    const got = new Map(
      extractNets(createExampleBoard(id)).map((n) => [n.name, n.pins.filter((p) => p.role === 'physical').map((p) => `${p.refdes}.${p.pinNumber}`).sort()])
    );
    for (const [net, pins] of want) {
      assert.deepEqual(got.get(net), pins.sort(), `${id}: ${net}`);
      assert.ok(pins.length > 1, `${id}: ${net} ends nowhere`);
    }
  }
});

test('Ready circuits: no name, part or symbol covers another on the sheet', () => {
  for (const id of IDS) {
    const { items } = layoutSections(EXAMPLE_BOARDS[id]);
    items.forEach((a, i) => {
      for (const b of items.slice(i + 1)) {
        const over = a.of !== b.of && a.x < b.x2 - 0.05 && a.x2 > b.x + 0.05 && a.y < b.y2 - 0.05 && a.y2 > b.y + 0.05;
        assert.ok(!over, `${id}: ${a.of} (${a.kind}) covers ${b.of} (${b.kind})`);
      }
    });
  }
});

test('Ready circuits: no findings at all, no doubtful library part, order codes that match the values', () => {
  for (const id of IDS) {
    const p = createExampleBoard(id);
    assert.deepEqual([...runErc(p), ...runDrc(p)].map((i) => i.message), [], id);
    for (const c of p.components.filter((q) => q.role === 'physical')) {
      assert.equal(LIBRARY_ADVISORIES[c.definitionId], undefined, `${id}: ${c.refdes}`);
      const def = getComponentDef(c.definitionId);
      // Another value than the library part needs another order code
      if (['resistor', 'capacitor', 'inductor'].includes(def.symbol) && c.value !== def.defaultValue && c.value.replace(/^(\d)([kunp])(\d)$/, '$1.$3$2') !== def.defaultValue) {
        assert.notEqual(c.mpn, def.mpn, `${id}: ${c.refdes} ${c.value} still has the code of ${def.defaultValue}`);
      }
    }
    // Parts and screw heads stay clear of each other
    for (const h of p.pcb.cutouts ?? []) {
      for (const f of p.pcb.footprints) {
        const d = Math.hypot(nmToMm(f.xNm) - (h.cxMm ?? 0), nmToMm(f.yNm) - (h.cyMm ?? 0));
        assert.ok(d > 3.5, `${id}: ${f.refdes} sits on a mounting hole`);
      }
    }
  }
});

test('Ready circuits: worked values are right', () => {
  const val = (id: ExampleId, ref: string) => {
    const v = partsOf(id).find((p) => p.ref === ref)?.value ?? '';
    const m = v.match(/^([\d.]+)([kun]?)(\d*)$/);
    assert.ok(m, `${id} ${ref} ${v}`);
    return Number(m[3] ? `${m[1]}.${m[3]}` : m[1]) * { k: 1e3, u: 1e-6, n: 1e-9, '': 1 }[m[2] as 'k' | 'u' | 'n' | ''];
  };
  const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol * b, `${a} is not ${b}`);
  near(0.596 * (1 + val('buck-12v-5v', 'R1') / val('buck-12v-5v', 'R2')), 5, 0.02);
  near(1200 / val('lipo-charger', 'R3'), 0.5, 0.01);
  near(1 / (0.693 * (val('pwm-dimmer', 'R1') + val('pwm-dimmer', 'RV1')) * val('pwm-dimmer', 'C4')), 1310, 0.02);
  near((10 * val('adc-4ch', 'R2')) / (val('adc-4ch', 'R1') + val('adc-4ch', 'R2')), 2.5, 0.001);
  near(0.2 / val('dual-motor', 'R1'), 1, 0.001);
  near(0.02 * val('loop-4-20ma', 'R1'), 3, 0.001);
  // π attenuator between 50 Ω ends: loss and match
  const [sh, se] = [val('rf-pad-10db', 'R1'), val('rf-pad-10db', 'R2')];
  const par = (a: number, b: number) => (a * b) / (a + b);
  const right = par(sh, 50);
  const zin = par(sh, se + right);
  near(20 * Math.log10(((zin + 50) / (2 * zin)) * ((se + right) / right)), 10, 0.01);
  assert.ok(20 * Math.log10(Math.abs((zin - 50) / (zin + 50))) < -35, 'return loss better than 35 dB');
});
