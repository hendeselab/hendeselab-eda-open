import test from 'node:test';
import assert from 'node:assert/strict';
import { PANEL_IDS, PRESET_IDS, activePanel, movePanel, panelsOf, parseLayout, presetLayout, resizeSide, setPanelMode, shiftDivider, toggleSide } from './workspaceLayout';

test('Workspace layout: pin, tuck away, close and move panels', () => {
  const l = presetLayout('standard');
  const pcb = PANEL_IDS;
  const sch = PANEL_IDS.filter((id) => id !== 'view');
  assert.deepEqual(panelsOf(l, 'right', 'pinned', pcb), ['properties', 'view']);
  assert.deepEqual(panelsOf(l, 'right', 'pinned', sch), ['properties']);

  const tucked = setPanelMode(l, 'properties', 'auto');
  assert.equal(activePanel(tucked, 'right', pcb), 'view');
  assert.equal(activePanel(tucked, 'right', sch), null);

  const moved = movePanel(tucked, 'properties', 'left', 'navigator');
  assert.deepEqual(panelsOf(moved, 'left', 'pinned', pcb), ['projects', 'properties', 'navigator']);
  assert.equal(activePanel(moved, 'left', pcb), 'properties');

  const hidden = toggleSide(l, 'left', pcb);
  assert.deepEqual(panelsOf(hidden, 'left', 'auto', pcb), ['projects', 'navigator']);
  assert.deepEqual(toggleSide(hidden, 'left', pcb).panels, l.panels);
});

test('Workspace layout: sizes stay usable', () => {
  const l = presetLayout('standard');
  assert.equal(resizeSide(l, 'left', 10).size.left, 170);
  assert.equal(resizeSide(l, 'bottom', 5000).size.bottom, 520);
  const d = shiftDivider(l, 'properties', 'view', 0.9);
  assert.ok(d.weight.view > 0.1);
  assert.ok(Math.abs(d.weight.view + d.weight.properties - 1) < 1e-9);
});

test('Workspace layout: stored data round-trips and damaged data falls back', () => {
  for (const id of PRESET_IDS) assert.deepEqual(parseLayout(JSON.parse(JSON.stringify(presetLayout(id)))), presetLayout(id));
  const std = presetLayout('standard');
  for (const bad of [null, 'x', 3, [], { panels: 5 }, { order: ['view', 'nope', 'view'], size: { left: 'a' }, panels: { view: { side: 'top', mode: 1 } } }]) {
    const l = parseLayout(bad);
    assert.equal(l.order.length, PANEL_IDS.length);
    assert.deepEqual(l.size, std.size);
    assert.deepEqual(l.panels, std.panels);
  }
});
