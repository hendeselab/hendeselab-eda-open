/**
 * Where the reference and the value of a part are written on the sheet. The editor draws them and
 * the example builder keeps wires and other names out of their way, so both ask here.
 */
import { getComponentDef } from './library';
import { getComponentPinWorldPos } from './math';
import type { SchematicComponent } from './types';

/** Screen size of one schematic grid step at 100 % */
export const SHEET_GRID_PX = 24;
const G = SHEET_GRID_PX;

export interface LabelSpot {
  /** px at 100 %, relative to the centre of the part; `y` is the text baseline */
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

const BOXES = new Set(['connector_multi', 'ic_generic', 'usb_c', 'buck', 'ic8']);
const TRANSISTORS = new Set(['nmos', 'pmos', 'bjt_npn', 'bjt_pnp']);

export function componentLabelSpots(comp: SchematicComponent): { ref: LabelSpot; value: LabelSpot } {
  const def = getComponentDef(comp.definitionId);
  const upright = comp.rotation === 90 || comp.rotation === 270;
  const pins = def.pins.map((p) => {
    const w = getComponentPinWorldPos(comp, p.dx, p.dy);
    return { x: w.x - comp.x, y: w.y - comp.y };
  });
  const at = (x: number, ref: number, value: number, anchor: LabelSpot['anchor'] = 'middle') => ({
    ref: { x, y: ref, anchor },
    value: { x, y: value, anchor },
  });

  if (comp.definitionId === 'vac') return at(34, -4, 11, 'start');
  if (comp.definitionId === 'probe') return { ref: { x: 14, y: -16, anchor: 'middle' }, value: { x: 14, y: 24, anchor: 'middle' } };
  if (TRANSISTORS.has(def.symbol) && !upright) {
    // Beside the drain and source leads, which run up and down
    const side = pins.reduce((s, p) => s + p.x, 0) + (comp.mirrored ? -0.01 : 0.01) >= 0 ? 1 : -1;
    return at(side * 1.4 * G, -3, 12, side > 0 ? 'start' : 'end');
  }
  if (upright && pins.length <= 3) {
    const right = !pins.some((p) => p.y === 0 && p.x > 0);
    return at(right ? 22 : -22, -4, 11, right ? 'start' : 'end');
  }
  const spots = at(0, -22, 28);
  if (def.symbol === 'header2') Object.assign(spots, at(0, -46, 52));
  else if (def.symbol === 'ldo') Object.assign(spots, at(0, -1.6 * G - 7, 1.4 * G + 15));
  else if (def.symbol === 'sma') Object.assign(spots, at(0, -30, 38));
  else if (def.symbol === 'opamp') spots.value.y = 1.6 * G + 13;
  else if (def.pins.length > 3 || BOXES.has(def.symbol)) {
    // Blocks: reference above, value below the body, never over the pins
    const ys = pins.map((p) => p.y);
    spots.ref.y = (Math.min(-1, ...ys) - 0.6) * G - 7;
    spots.value.y = (Math.max(1, ...ys) + 0.6) * G + 15;
  }
  // Leave the way free for a lead that leaves the part straight up or down
  if (pins.some((p) => p.x === 0 && p.y < 0)) spots.ref = { ...spots.ref, x: -10, anchor: 'end' };
  if (pins.some((p) => p.x === 0 && p.y > 0)) {
    const box = BOXES.has(def.symbol);
    spots.value = { x: -10, y: box ? (Math.max(...pins.map((p) => p.y)) - 0.7) * G + 15 : spots.value.y, anchor: 'end' };
    if (def.symbol === 'ldo') spots.value.x = -14;
  }
  return spots;
}
