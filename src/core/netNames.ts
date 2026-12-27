/**
 * Naming nets: one rename changes every wire, label and power symbol of the net, and the board
 * (tracks, vias, zones, net classes, net rules) follows, so schematic and copper never disagree.
 */
import { DEFAULT_SHEET_ID, getComponentDef, getItemSheetId } from './library';
import { getComponentPinWorldPos, type NetGroup, traceNets } from './math';
import type { ProjectGraph, SchematicWire } from './types';

type Pt = { x: number; y: number };

/** Names are compared without case on the board, so they are kept in capitals; spaces would break netlists */
export const cleanNetName = (raw: string): string => raw.trim().replace(/\s+/g, '_').toUpperCase();

export type NetRef = { name: string } | { wire: string } | { label: string };

export const findNetGroup = (groups: readonly NetGroup[], ref: NetRef): NetGroup | null =>
  groups.find((g) => ('name' in ref ? g.name !== '' && g.name === ref.name : 'wire' in ref ? g.wires.includes(ref.wire) : g.labels.includes(ref.label))) ?? null;

const onSegment = (p: Pt, a: Pt, b: Pt) =>
  Math.abs((p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y)) < 1e-6 &&
  p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);

const touches = (p: Pt, w: SchematicWire) => w.points.some((q, i) => (i === 0 ? p.x === q.x && p.y === q.y : onSegment(p, w.points[i - 1], q)));

/** Wires that are drawn into one another, whatever their names say */
export interface WireBranch {
  sheetId: string;
  wires: SchematicWire[];
  labels: string[];
  /** A ground or power symbol sits on it and already shows the name */
  hasPort: boolean;
}

export function wireBranches(project: ProjectGraph): WireBranch[] {
  const out: WireBranch[] = [];
  const sheets = new Set(project.wires.map((w) => getItemSheetId(w, DEFAULT_SHEET_ID)));
  for (const sheetId of sheets) {
    const wires = project.wires.filter((w) => w.points.length > 1 && getItemSheetId(w, DEFAULT_SHEET_ID) === sheetId);
    const parent = wires.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < wires.length; i++) {
      for (let j = i + 1; j < wires.length; j++) {
        if (find(i) === find(j)) continue;
        if (wires[i].points.some((p) => touches(p, wires[j])) || wires[j].points.some((p) => touches(p, wires[i]))) parent[find(j)] = find(i);
      }
    }
    const byRoot = new Map<number, WireBranch>();
    wires.forEach((w, i) => {
      const b = byRoot.get(find(i)) ?? { sheetId, wires: [], labels: [], hasPort: false };
      b.wires.push(w);
      byRoot.set(find(i), b);
    });
    const branches = [...byRoot.values()];
    const at = (p: Pt) => branches.find((b) => b.wires.some((w) => touches(p, w)));
    for (const a of project.annotations ?? []) {
      if ((a.type === 'net-label' || a.type === 'global-label') && getItemSheetId(a, DEFAULT_SHEET_ID) === sheetId) at(a)?.labels.push(a.uuid);
    }
    for (const c of project.components) {
      const def = getComponentDef(c.definitionId);
      if (getItemSheetId(c, DEFAULT_SHEET_ID) !== sheetId || (c.definitionId !== 'gnd' && def.symbol !== 'vcc' && !c.definitionId.startsWith('vcc_'))) continue;
      for (const pin of def.pins) {
        const b = at(getComponentPinWorldPos(c, pin.dx, pin.dy));
        if (b) b.hasPort = true;
      }
    }
    out.push(...branches);
  }
  return out;
}

export interface RenameOptions {
  /** 'net': everything that carries the name. 'branch': only the wires drawn into the given one */
  scope?: 'net' | 'branch';
  tag?: string;
}

export type RenameResult =
  | { ok: true; project: ProjectGraph; name: string; /** Another net already has this name: the two become one */ joins: boolean }
  | { ok: false; reason: 'missing' | 'ground' | 'fixed' };

/**
 * Renames a net. An empty name removes the given names, so the net is numbered automatically again.
 */
export function renameNet(project: ProjectGraph, ref: NetRef, raw: string, options: RenameOptions = {}): RenameResult {
  const name = cleanNetName(raw);
  const before = traceNets(project).groups;
  const group = findNetGroup(before, ref);
  if (!group) return { ok: false, reason: 'missing' };

  let wires = new Set(group.wires);
  let labels = new Set(group.labels);
  let ports = new Set(group.ports);
  if (options.scope === 'branch' && !('name' in ref)) {
    const branch = wireBranches(project).find((b) => ('wire' in ref ? b.wires.some((w) => w.uuid === ref.wire) : b.labels.includes(ref.label)));
    if (branch) {
      if (branch.hasPort) return { ok: false, reason: group.ground ? 'ground' : 'fixed' };
      wires = new Set(branch.wires.map((w) => w.uuid));
      labels = new Set(branch.labels);
      ports = new Set();
    }
  } else if (group.ground) {
    return name === group.name ? { ok: true, project, name, joins: false } : { ok: false, reason: 'ground' };
  }
  if (!name && ports.size > 0) return { ok: false, reason: 'fixed' };

  const joins = options.scope !== 'branch' && name !== '' && before.some((g) => g !== group && g.name.toUpperCase() === name);
  // Sheet-local labels stay local: wires without a name of their own are only named when nothing else is
  const named = project.wires.some((w) => wires.has(w.uuid) && w.netName) || labels.size > 0 || ports.size > 0;
  let annotations = project.annotations;
  if (labels.size > 0) {
    annotations = name
      ? annotations?.map((a) => (labels.has(a.uuid) ? { ...a, text: name } : a))
      : annotations?.filter((a) => !labels.has(a.uuid));
  }
  if (name && !named && wires.size === 0) {
    // Pins that touch without a wire: a label on the pin carries the name
    const pin = group.pins[0];
    const comp = pin && project.components.find((c) => c.uuid === pin.componentUuid);
    const def = comp && getComponentDef(comp.definitionId).pins.find((p) => p.number === pin.pinNumber);
    if (!comp || !def) return { ok: false, reason: 'missing' };
    const at = getComponentPinWorldPos(comp, def.dx, def.dy);
    annotations = [
      ...(annotations ?? []),
      { uuid: `ann-net-${options.tag ?? 'label'}-${comp.uuid}-${pin.pinNumber}`, type: 'global-label', sheetId: getItemSheetId(comp, DEFAULT_SHEET_ID), x: at.x, y: at.y, text: name },
    ];
  }
  const next: ProjectGraph = {
    ...project,
    wires: project.wires.map((w) => (wires.has(w.uuid) && (w.netName || !named || !name) ? { ...w, netName: name } : w)),
    annotations,
    components: ports.size > 0 ? project.components.map((c) => (ports.has(c.uuid) ? { ...c, value: name } : c)) : project.components,
  };
  return { ok: true, project: followNetNames(project, next, options.scope === 'branch' ? undefined : [group.name, name]), name, joins };
}

/**
 * Carries net names of the board over a schematic change. A net is recognised by its pins, which
 * also covers automatic numbers that move up when another net gets a name.
 */
export function followNetNames(before: ProjectGraph, after: ProjectGraph, also?: [string, string]): ProjectGraph {
  const key = (p: { componentUuid: string; pinNumber: string }) => `${p.componentUuid}:${p.pinNumber}`;
  const netOfPin = new Map(traceNets(after).nets.flatMap((n) => n.pins.map((p) => [key(p), n.name] as const)));
  const map = new Map<string, string>();
  if (also && also[0] && also[1]) map.set(also[0].toUpperCase(), also[1]);
  for (const n of traceNets(before).nets) {
    const votes = new Map<string, number>();
    for (const p of n.pins) {
      const to = netOfPin.get(key(p));
      if (to) votes.set(to, (votes.get(to) ?? 0) + 1);
    }
    const best = [...votes].sort((a, b) => b[1] - a[1])[0];
    if (best) map.set(n.name.toUpperCase(), best[0]);
  }
  const to = (n: string) => map.get(n.toUpperCase()) ?? n;
  if (![...map].some(([a, b]) => a !== b.toUpperCase())) return after;
  const { pcb } = after;
  const rename = <T extends { netName: string }>(list: T[]): T[] => list.map((i) => (to(i.netName) === i.netName ? i : { ...i, netName: to(i.netName) }));
  return {
    ...after,
    netClasses: after.netClasses?.map((c) => ({ ...c, nets: [...new Set(c.nets.map(to))] })),
    rules: after.rules?.map((r) => (r.scopeType === 'net' ? { ...r, scopeValue: to(r.scopeValue) } : r)),
    pcb: {
      ...pcb,
      tracks: rename(pcb.tracks),
      vias: rename(pcb.vias),
      ...(pcb.zones ? { zones: rename(pcb.zones) } : {}),
      ...(pcb.pourConfig?.netName ? { pourConfig: { ...pcb.pourConfig, netName: to(pcb.pourConfig.netName) } } : {}),
    },
  };
}
