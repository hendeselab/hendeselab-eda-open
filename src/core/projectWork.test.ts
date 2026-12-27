import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPcbToGlb, buildPcb3DAssemblySpec } from './export3d';
import { createMcuControlBoardProject, createRcReferenceProject, getAllFootprints, mmToNm } from './library';
import { createEmptyProject } from './newProject';
import { packageBody } from './packageBodies';
import { cleanProjectName, freeName, projectFileName, projectFingerprint, saveState } from './projectFiles';
import { cleanOutline, dragShapeHandle, freeBlock, insideShape, isFreeBlock, outlineFromStroke, placeShape, removeCorner, shapeBox, shapeHandles, titleSpot } from './schematicBlocks';
import { parseProjectJson, runErc, serializeProject } from './edaRules';
import type { SchematicAnnotation } from './types';
import { upgradeStorage } from '../platform/storageUpgrade';

const empty = () => createEmptyProject({ name: 'Deneme', sheetSize: 'A3', boardWidthMm: 80, boardHeightMm: 50, layers: 4 });

test('project names become file names every system accepts', () => {
  assert.equal(cleanProjectName('  Güç kartı: v2/3 '), 'Güç kartı v2 3');
  assert.equal(cleanProjectName('..gizli. '), 'gizli');
  assert.equal(cleanProjectName('CON'), 'CON_');
  assert.equal(projectFileName('???'), 'Proje.devre.json');
  assert.equal(freeName('Kart', ['kart', 'KART 2']), 'Kart 3');
});

test('a new project is empty, valid and survives saving and opening', () => {
  const p = empty();
  assert.equal(p.pcb.stackup.layers, 4);
  assert.equal(p.pcb.widthNm, mmToNm(80));
  assert.equal(p.components.length, 0);
  assert.doesNotThrow(() => runErc(p));
  const back = parseProjectJson(serializeProject(p), createRcReferenceProject).project;
  assert.equal(projectFingerprint(back), projectFingerprint(p));
  assert.notEqual(empty().uuid, p.uuid);
});

test('save state follows the content, not the bookkeeping', () => {
  for (const p of [empty(), createMcuControlBoardProject()]) {
    assert.equal(saveState(p, undefined), 'new');
    const record = { ref: 'a', label: 'a', fingerprint: projectFingerprint(p), savedAt: '' };
    assert.equal(saveState({ ...p, revision: 9, updatedAt: 'x', activeSheetId: 'y' }, record), 'saved');
    assert.equal(saveState({ ...p, name: 'Başka' }, record), 'changed');
    const back = parseProjectJson(serializeProject(p), createRcReferenceProject).project;
    assert.equal(saveState(back, record), 'saved', `${p.name} must be unchanged after opening its own file`);
  }
});

test('storage of an earlier build is taken over once', () => {
  const data: Record<string, string> = { old_eda_workspace_v2: 'W', old_panel_layout_v1: 'P', other: 'x' };
  const storage = new Proxy(data, {
    get: (t, k) => (k === 'getItem' ? (n: string) => t[n] ?? null : k === 'setItem' ? (n: string, v: string) => void (t[n] = v) : t[k as string]),
  }) as unknown as Storage;
  upgradeStorage(storage);
  assert.equal(data.devre_eda_workspace_v2, 'W');
  assert.equal(data.devre_eda_panel_layout_v1, 'P');
  data.old_eda_workspace_v2 = 'newer';
  upgradeStorage(storage);
  assert.equal(data.devre_eda_workspace_v2, 'W');
});

const frame: SchematicAnnotation = { uuid: 'f', type: 'section-box', sheetId: 's', x: 2, y: 3, x2: 12, y2: 9, text: 'POWER' };

test('blocks are resized by their handles and never collapse', () => {
  assert.equal(shapeHandles(frame).length, 8);
  assert.deepEqual(shapeBox(dragShapeHandle(frame, 'se', { x: 20, y: 15 })), { x: 2, y: 3, x2: 20, y2: 15 });
  assert.deepEqual(shapeBox(dragShapeHandle(frame, 'nw', { x: 50, y: 50 })), { x: 9, y: 7, x2: 12, y2: 9 });
  assert.deepEqual(shapeBox(placeShape(frame, { x: 0, y: 0, w: 1, h: 1 })), { x: 0, y: 0, x2: 3, y2: 2 });
});

test('free blocks: corners, new corners, removal, inside test and title', () => {
  const l = freeBlock('b', 's', [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }], 'L');
  assert.ok(isFreeBlock(l));
  assert.deepEqual(shapeBox(l), { x: 0, y: 0, x2: 10, y2: 10 });
  assert.ok(insideShape(l, { x: 2, y: 8 }));
  assert.ok(!insideShape(l, { x: 8, y: 8 }));
  assert.deepEqual(titleSpot(l), { x: 0, y: 0 });
  assert.equal(dragShapeHandle(l, 'm0', { x: 5, y: -3 }).points!.length, 7);
  assert.equal(dragShapeHandle(l, 'm0', { x: 5, y: -3 }).y, -3);
  assert.equal(removeCorner(l, 3).points!.length, 5);
  const tri = freeBlock('t', 's', [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }], 'T');
  assert.equal(removeCorner(tri, 0), tri);
  assert.deepEqual(shapeBox(placeShape(l, { x: 5, y: 5, w: 20, h: 20 })), { x: 5, y: 5, x2: 25, y2: 25 });
  // Kept when the project is saved
  const p = { ...empty(), annotations: [{ ...l, note: 'n', carry: true, lineStyle: 'dashed' as const }] };
  assert.deepEqual(parseProjectJson(serializeProject(p), createRcReferenceProject).project.annotations, p.annotations);
});

test('outlines without area are refused and a drawn loop gets a few corners', () => {
  assert.equal(cleanOutline([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 9, y: 0 }]), null);
  const loop = Array.from({ length: 80 }, (_, i) => {
    const t = i / 20;
    const side = Math.floor(t);
    const u = (t - side) * 10;
    const wobble = Math.sin(i) * 0.2;
    return [{ x: u, y: wobble }, { x: 10 + wobble, y: u }, { x: 10 - u, y: 10 + wobble }, { x: wobble, y: 10 - u }][side];
  });
  assert.deepEqual(outlineFromStroke(loop)!.length, 4);
});

test('every library footprint has a 3D body on its pads', () => {
  for (const def of Object.values(getAllFootprints())) {
    const parts = packageBody(def);
    if (def.id.startsWith('MountingHole')) {
      assert.equal(parts.length, 0);
      continue;
    }
    assert.ok(parts.length >= 2, def.id);
    for (const p of parts) {
      const sizes = p.shape === 'box' ? [p.w, p.d, p.h] : p.shape === 'cyl' ? [p.r, p.h] : [p.r, p.len];
      assert.ok(sizes.every((v) => Number.isFinite(v) && v > 0), `${def.id} ${p.name}: ${sizes}`);
      assert.ok(Number.isFinite(p.x + p.z), `${def.id} ${p.name}`);
    }
    if (def.edgeOverhang) continue; // connectors reach over the board edge on purpose
    for (const p of parts) {
      const [w, d] = p.shape === 'box' ? [p.w / 2, p.d / 2] : p.shape === 'cyl' ? [p.r, p.r] : p.axis === 'x' ? [p.len / 2, p.r] : [p.r, p.len / 2];
      assert.ok(Math.abs(p.x) + w <= def.courtyardW / 2 + 0.05, `${def.id} ${p.name} leaves the courtyard in x: ${Math.abs(p.x) + w}`);
      assert.ok(Math.abs(p.z) + d <= def.courtyardH / 2 + 0.05, `${def.id} ${p.name} leaves the courtyard in y: ${Math.abs(p.z) + d}`);
    }
  }
});

test('3D bodies are mirrored on the bottom side and exported', () => {
  const p = empty();
  const at = (layer: 'F.Cu' | 'B.Cu') => ({
    ...p,
    pcb: { ...p.pcb, footprints: [{ uuid: 'a', refdes: 'Q1', value: '', footprintId: 'TO_252_DPAK', xNm: mmToNm(40), yNm: mmToNm(25), rotation: 0 as const, layer }] },
  });
  const tab = (layer: 'F.Cu' | 'B.Cu') => buildPcb3DAssemblySpec(at(layer)).primitives.find((q) => q.name === 'Q1_tab')!;
  assert.ok(tab('F.Cu').cxMm > 0 && tab('F.Cu').cyMm > 0);
  assert.ok(tab('B.Cu').cxMm < 0 && tab('B.Cu').cyMm < 0);
  assert.ok(exportPcbToGlb(at('F.Cu')));
});
