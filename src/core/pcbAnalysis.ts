/**
 * One shared, lazily computed analysis per immutable project snapshot. The
 * editor, DRC panel and dashboards all read the same model, so a board edit
 * costs one evaluation instead of one per view.
 */
import { type NetConnectivity, type RatsnestLine, computeNetConnectivity, ratsnestFromConnectivity } from './connectivity';
import { type FilledZone, fillCopperZones } from './copperPour';
import { type CopperClearanceViolation, evaluateCopperClearanceDrc } from './edaRules';
import { getLibraryRegistryVersion } from './libraryRegistry';
import { type PcbModel, buildPcbModel } from './pcbModel';
import { type SilkStroke, buildSilkscreen } from './silkscreen';
import type { ProjectGraph } from './types';

export interface PcbAnalysis {
  readonly model: PcbModel;
  readonly zones: FilledZone[];
  readonly connectivity: NetConnectivity[];
  readonly ratsnest: RatsnestLine[];
  readonly clearanceViolations: CopperClearanceViolation[];
  readonly silk: { front: SilkStroke[]; back: SilkStroke[] };
}

const cache = new WeakMap<ProjectGraph, { version: number; analysis: PcbAnalysis }>();

function lazy<T>(make: () => T): () => T {
  let value: { v: T } | null = null;
  return () => (value ??= { v: make() }).v;
}

/** `project` must be treated as immutable: the result is cached by identity */
export function getPcbAnalysis(project: ProjectGraph): PcbAnalysis {
  const version = getLibraryRegistryVersion();
  const hit = cache.get(project);
  if (hit && hit.version === version) return hit.analysis;
  const model = lazy(() => buildPcbModel(project));
  const zones = lazy(() => fillCopperZones(project, model()));
  const connectivity = lazy(() => computeNetConnectivity(project, { model: model(), zones: zones() }));
  const ratsnest = lazy(() => ratsnestFromConnectivity(connectivity()));
  const clearance = lazy(() => evaluateCopperClearanceDrc(project, model()).violations);
  const silk = lazy(() => ({
    front: buildSilkscreen(project, 'F.SilkS', model()),
    back: buildSilkscreen(project, 'B.SilkS', model()),
  }));
  const analysis: PcbAnalysis = {
    get model() { return model(); },
    get zones() { return zones(); },
    get connectivity() { return connectivity(); },
    get ratsnest() { return ratsnest(); },
    get clearanceViolations() { return clearance(); },
    get silk() { return silk(); },
  };
  cache.set(project, { version, analysis });
  return analysis;
}
