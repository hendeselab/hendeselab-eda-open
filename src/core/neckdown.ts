/**
 * Neck-down: a wide net may narrow to the board minimum for the last few
 * millimetres in front of a pad that is itself finer than the net's own width,
 * or that has another pad right beside it.
 * Router and DRC share this definition so they can never disagree.
 */
import { type CopperPad, type CopperTrack, type PcbModel, netKey } from './pcbModel';
import { polyPolyNearest } from './geometry';

export const NECK_MAX_LENGTH_MM = 4;
/** Closer than this, a neighbouring pad leaves a wide track no room to turn */
const TIGHT_GAP_MM = 0.4;

const tightPads = new WeakMap<PcbModel, Set<CopperPad>>();

function padsInTightRows(model: PcbModel): Set<CopperPad> {
  let set = tightPads.get(model);
  if (set) return set;
  set = new Set();
  const byPart = new Map<string, CopperPad[]>();
  for (const p of model.pads) byPart.set(p.fpUuid, [...(byPart.get(p.fpUuid) ?? []), p]);
  for (const pads of byPart.values()) {
    for (const a of pads) {
      const close = pads.some(
        (b) => b !== a && netKey(a.netName) !== netKey(b.netName) &&
          Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6 && polyPolyNearest(a.poly, b.poly).dist < TIGHT_GAP_MM
      );
      if (close) set.add(a);
    }
  }
  tightPads.set(model, set);
  return set;
}

export const isFinePad = (pad: CopperPad, netWidthMm: number, model: PcbModel): boolean =>
  Math.min(pad.w, pad.h) < netWidthMm + 0.15 || (Math.min(pad.w, pad.h) < 2 * netWidthMm && padsInTightRows(model).has(pad));

export function isNeckDown(track: CopperTrack, model: PcbModel, netWidthMm: number): boolean {
  let len = 0;
  for (let i = 1; i < track.points.length; i++) {
    len += Math.hypot(track.points[i].x - track.points[i - 1].x, track.points[i].y - track.points[i - 1].y);
  }
  if (len > NECK_MAX_LENGTH_MM) return false;
  return model.pads.some(
    (p) =>
      netKey(p.netName) === netKey(track.netName) &&
      isFinePad(p, netWidthMm, model) &&
      p.layers.includes(track.layers[0]) &&
      track.polys.some((poly) => polyPolyNearest(poly, p.poly).dist === 0)
  );
}
