/** Reshaping finished board copper with the mouse: track segments, corners, ends and vias */
import { type LegStyle, type Pt, nearestSegment, pullPoint, pullSegment, tidyPath } from './polylineEdit';
import { type PcbModel, buildPcbModel, netKey } from './pcbModel';
import { pointInPoly } from './geometry';
import { mmToNm, nmToMm } from './library';
import type { PcbBoard, PcbTrack, ProjectGraph, RoutePosture } from './types';

const TOL = 1e-4; // mm; coordinates are whole nanometres
const toMm = (t: PcbTrack): Pt[] => t.points.map((p) => ({ x: nmToMm(p.xNm), y: nmToMm(p.yNm) }));
const near = (a: Pt, b: Pt, tol = TOL) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
export const legsOf = (posture: RoutePosture): LegStyle => (posture === '90-deg' ? 'ortho' : posture === 'free' ? 'free' : '45');
const withPoints = (t: PcbTrack, pts: Pt[]): PcbTrack => ({ ...t, points: tidyPath(pts, TOL).map((p) => ({ xNm: mmToNm(p.x), yNm: mmToNm(p.y) })) });

export type TrackGrip = { uuid: string } & ({ part: 'corner'; index: number } | { part: 'segment'; index: number; at: Pt });

/** Corner or segment of a track under the pointer; corners win when both are close */
export function gripAt(pcb: PcbBoard, uuid: string, at: Pt, cornerTol: number): TrackGrip | null {
  const t = pcb.tracks.find((q) => q.uuid === uuid);
  if (!t || t.points.length < 2) return null;
  const pts = toMm(t);
  let corner = -1;
  let best = cornerTol;
  pts.forEach((p, i) => {
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d <= best) [corner, best] = [i, d];
  });
  if (corner >= 0) return { uuid, part: 'corner', index: corner };
  const s = nearestSegment(pts, at);
  return { uuid, part: 'segment', index: s.index, at: s.at };
}

/** Points where two paths run through each other */
function crossings(a: Pt[], b: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i < a.length; i++) {
    const [p, r] = [a[i - 1], { x: a[i].x - a[i - 1].x, y: a[i].y - a[i - 1].y }];
    for (let k = 1; k < b.length; k++) {
      const [q, s] = [b[k - 1], { x: b[k].x - b[k - 1].x, y: b[k].y - b[k - 1].y }];
      const c = r.x * s.y - r.y * s.x;
      if (Math.abs(c) < 1e-9) continue;
      const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / c;
      const u = ((q.x - p.x) * r.y - (q.y - p.y) * r.x) / c;
      if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) out.push({ x: p.x + r.x * t, y: p.y + r.y * t });
    }
  }
  return out;
}

/** Copper of this width at `p` reaches into the polygon */
const touches = (poly: Pt[], p: Pt, width: number) => pointInPoly(p.x, p.y, poly) || nearestSegment([...poly, poly[0]], p).dist <= width / 2.1;

interface Around {
  /** Something of the same net sits here and must not lose its connection */
  held: (p: Pt) => boolean;
  /** `reach`: how far from the point copper still touches it */
  points: Array<Pt & { reach: number }>;
}

/** Everything that hangs on a track: pads, vias and the ends of other tracks */
function around(project: ProjectGraph, track: PcbTrack, model: PcbModel): Around {
  const net = netKey(track.netName);
  const width = nmToMm(track.widthNm);
  const pads = model.pads.filter((p) => p.layers.includes(track.layer) && netKey(p.netName) === net);
  const points: Around['points'] = [
    ...pads.map((p) => ({ x: p.x, y: p.y, reach: (Math.min(p.w, p.h) + width) / 2.1 })),
    ...project.pcb.vias.filter((v) => netKey(v.netName) === net).map((v) => ({ x: nmToMm(v.xNm), y: nmToMm(v.yNm), reach: (nmToMm(v.diameterNm) + width) / 2.1 })),
  ];
  const mine = toMm(track);
  for (const t of project.pcb.tracks) {
    if (t.uuid === track.uuid || t.layer !== track.layer || netKey(t.netName) !== net) continue;
    const pts = toMm(t);
    const reach = (nmToMm(t.widthNm) + width) / 2.1;
    points.push({ ...pts[0], reach }, { ...pts[pts.length - 1], reach });
    // This track may end in the middle of another one or cross it
    points.push(...crossings(mine, pts).map((p) => ({ ...p, reach: TOL })), ...[mine[0], mine[mine.length - 1]].filter((p) => nearestSegment(pts, p).dist <= reach).map((p) => ({ ...p, reach: TOL })));
    points.push(...pts.slice(1, -1).filter((p) => toMm(track).some((q) => near(p, q))).map((p) => ({ ...p, reach })));
  }
  return { points, held: (p) => points.some((q) => near(p, q, Math.max(TOL, q.reach))) || pads.some((q) => touches(q.poly, p, width)) };
}

/** Puts a corner on every connection that lies on the pulled segment, so that only the free part moves */
function splitAtConnections(pts: Pt[], index: number, grab: Pt, a: Around): { pts: Pt[]; index: number } {
  const [p, q] = [pts[index], pts[index + 1]];
  const d = { x: q.x - p.x, y: q.y - p.y };
  const l2 = d.x * d.x + d.y * d.y || 1;
  const t = (r: Pt) => ((r.x - p.x) * d.x + (r.y - p.y) * d.y) / l2;
  // Copper that touches the run beside its middle line holds the nearest point of it
  const on = a.points
    .filter((r) => t(r) > 1e-6 && t(r) < 1 - 1e-6 && near(r, { x: p.x + d.x * t(r), y: p.y + d.y * t(r) }, Math.max(2e-3, r.reach)))
    .map((r) => ({ x: p.x + d.x * t(r), y: p.y + d.y * t(r) }))
    .sort((r, s) => t(r) - t(s))
    .filter((r, i, all) => i === 0 || !near(r, all[i - 1]));
  if (on.length === 0) return { pts, index };
  const g = t(grab);
  return { pts: [...pts.slice(0, index + 1), ...on, ...pts.slice(index + 1)], index: index + on.filter((r) => t(r) < g).length };
}

/** The same for every run of the path; `index` stays on the point or segment it was on */
function splitAll(pts: Pt[], index: number, grab: Pt, a: Around, corner: boolean): { pts: Pt[]; index: number } {
  let out = pts;
  let at = index;
  for (let k = pts.length - 2; k >= 0; k--) {
    const n = out.length;
    const s = splitAtConnections(out, k, grab, a);
    out = s.pts;
    if (k < index) at += out.length - n;
    else if (k === index && !corner) at = s.index;
  }
  return { pts: out, index: at };
}

/** Slides a segment sideways until it runs through `to`. Its neighbours stretch, pads and branches stay connected */
export function dragTrackSegment(project: ProjectGraph, uuid: string, index: number, grab: Pt, to: Pt, posture: RoutePosture, model = buildPcbModel(project)): PcbBoard {
  const { pcb } = project;
  const track = pcb.tracks.find((t) => t.uuid === uuid);
  if (!track) return pcb;
  const a = around(project, track, model);
  const s = splitAll(toMm(track), index, grab, a, false);
  const next = pullSegment(s.pts, s.index, to, legsOf(posture), a.held);
  return { ...pcb, tracks: pcb.tracks.map((t) => (t.uuid === uuid ? withPoints(t, next) : t)) };
}

/** A pad of the net covers this point, so copper that ends here belongs to it */
const onPad = (model: PcbModel, net: string, layer: PcbTrack['layer'] | null, p: Pt, width: number) =>
  model.pads.some((q) => netKey(q.netName) === netKey(net) && (!layer || q.layers.includes(layer)) && touches(q.poly, p, width));

/**
 * Moves a connection point: the via on it and every track of the net that has a point there.
 * `only` leaves the other tracks alone, which takes a branch off its place.
 */
function moveNode(project: ProjectGraph, at: Pt, net: string, to: Pt, posture: RoutePosture, model: PcbModel, only?: string): PcbBoard {
  const { pcb } = project;
  const key = netKey(net);
  const via = only ? undefined : pcb.vias.find((v) => netKey(v.netName) === key && near({ x: nmToMm(v.xNm), y: nmToMm(v.yNm) }, at));
  // A via that sits on a pad of its net has no track that could stretch
  if (via && onPad(model, net, null, at, nmToMm(via.diameterNm))) return pcb;
  const layer = pcb.tracks.find((t) => t.uuid === only)?.layer;
  const tracks = pcb.tracks.map((t) => {
    if (netKey(t.netName) !== key || (only && t.uuid !== only) || (layer && t.layer !== layer)) return t;
    let pts = toMm(t);
    let i = pts.findIndex((p) => near(p, at));
    let goal = to;
    if (i < 0 && via) {
      // Ends beside the middle of the via keep their place on it
      i = [0, pts.length - 1].find((k) => near(pts[k], at, nmToMm(via.diameterNm) / 2)) ?? -1;
      if (i >= 0) goal = { x: pts[i].x + to.x - at.x, y: pts[i].y + to.y - at.y };
    }
    if (i < 0) {
      // A via in the middle of a run bends the run
      const s = nearestSegment(pts, at);
      if (!via || s.dist > (nmToMm(via.diameterNm) + nmToMm(t.widthNm)) / 2.1) return t;
      pts = [...pts.slice(0, s.index + 1), s.at, ...pts.slice(s.index + 1)];
      i = s.index + 1;
      goal = { x: s.at.x + to.x - at.x, y: s.at.y + to.y - at.y };
    }
    const a = around(project, t, model);
    // Connections beside the corner stay where they are
    ({ pts, index: i } = splitAll(pts, i, at, a, true));
    return withPoints(t, pullPoint(pts, i, goal, legsOf(posture), (p) => !near(p, pts[i]) && a.held(p)));
  });
  return { ...pcb, tracks, vias: via ? pcb.vias.map((v) => (v === via ? { ...v, xNm: mmToNm(to.x), yNm: mmToNm(to.y) } : v)) : pcb.vias };
}

/** Pulls a corner or a loose end of a track. `detach` also takes an end off its pad or via */
export function dragTrackCorner(project: ProjectGraph, uuid: string, index: number, to: Pt, posture: RoutePosture, detach = false, model = buildPcbModel(project)): PcbBoard {
  const track = project.pcb.tracks.find((t) => t.uuid === uuid);
  const at = track && toMm(track)[index];
  if (!track || !at) return project.pcb;
  if (!detach && onPad(model, track.netName, track.layer, at, nmToMm(track.widthNm))) return project.pcb;
  const end = index === 0 || index === track.points.length - 1;
  const layerMates = project.pcb.tracks.filter((t) => t.uuid !== uuid && t.layer === track.layer && netKey(t.netName) === netKey(track.netName) && toMm(t).some((p) => near(p, at)));
  const via = project.pcb.vias.some((v) => netKey(v.netName) === netKey(track.netName) && near({ x: nmToMm(v.xNm), y: nmToMm(v.yNm) }, at));
  // An end that lies on copper beside a common point would come off
  if (end && !detach && !via && layerMates.length === 0 && around(project, track, model).held(at)) return project.pcb;
  return moveNode(project, at, track.netName, to, posture, model, detach || (!via && layerMates.length === 0) ? uuid : undefined);
}

/** Moves a via; the tracks that end on it stretch */
export function dragVia(project: ProjectGraph, uuid: string, to: Pt, posture: RoutePosture, model = buildPcbModel(project)): PcbBoard {
  const via = project.pcb.vias.find((v) => v.uuid === uuid);
  if (!via) return project.pcb;
  const moved = moveNode(project, { x: nmToMm(via.xNm), y: nmToMm(via.yNm) }, via.netName, to, posture, model);
  if (moved === project.pcb) return moved;
  return { ...moved, vias: project.pcb.vias.map((v) => (v.uuid === uuid ? { ...v, xNm: mmToNm(to.x), yNm: mmToNm(to.y) } : v)) };
}

export function addTrackCorner(pcb: PcbBoard, uuid: string, at: Pt): PcbBoard {
  return {
    ...pcb,
    tracks: pcb.tracks.map((t) => {
      if (t.uuid !== uuid) return t;
      const s = nearestSegment(toMm(t), at);
      const p = { xNm: mmToNm(s.at.x), yNm: mmToNm(s.at.y) };
      return { ...t, points: [...t.points.slice(0, s.index + 1), p, ...t.points.slice(s.index + 1)] };
    }),
  };
}

export function removeTrackCorner(pcb: PcbBoard, uuid: string, index: number): PcbBoard {
  return {
    ...pcb,
    tracks: pcb.tracks.map((t) => (t.uuid === uuid && index > 0 && index < t.points.length - 1 ? { ...t, points: t.points.filter((_, i) => i !== index) } : t)),
  };
}

/** Removes copper that changes nothing: empty and repeated tracks, corners on a straight run, vias on top of each other */
export function cleanTracks(pcb: PcbBoard): { pcb: PcbBoard; removed: number } {
  let removed = 0;
  const seen = new Set<string>();
  const tracks: PcbTrack[] = [];
  for (const t of pcb.tracks) {
    const pts = tidyPath(toMm(t), TOL);
    if (pts.length < 2 || near(pts[0], pts[pts.length - 1]) && pts.length === 2) {
      removed++;
      continue;
    }
    const text = pts.map((p) => `${mmToNm(p.x)},${mmToNm(p.y)}`);
    const id = `${t.layer}|${netKey(t.netName)}|${t.widthNm}|${[text.join(' '), [...text].reverse().join(' ')].sort()[0]}`;
    if (seen.has(id)) {
      removed++;
      continue;
    }
    seen.add(id);
    removed += t.points.length - pts.length;
    tracks.push(pts.length === t.points.length ? t : withPoints(t, pts));
  }
  const spots = new Set<string>();
  const vias = pcb.vias.filter((v) => {
    const id = `${v.xNm},${v.yNm},${netKey(v.netName)}`;
    if (!spots.has(id)) return Boolean(spots.add(id));
    removed++;
    return false;
  });
  return { pcb: removed ? { ...pcb, tracks, vias } : pcb, removed };
}
