import { computeDeterministicHash } from './math';
import { nmToMm } from './library';
import type {
  CommandEnvelope,
  CommandResult,
  CopperLayer,
  CopperPourConfig,
  DesignRule,
  DesignVariant,
  NetClass,
  ProjectGraph,
  RuleIssue,
  RuleResolution,
  RuleWaiver,
  SchematicComponent,
} from './types';

// ── Security & Parser Bounds (PRD Section 20) ───────────────────────────────

export const MAX_IMPORT_BYTES = 64 * 1024 * 1024; // a saved project must always open again
export const MAX_JSON_DEPTH = 32;
export const MAX_ENTITIES_PER_PROJECT = 200_000;

export function sanitizeArtifactFilename(rawName: string, fallback = 'hendeselab_output'): string {
  const cleaned = rawName
    .replace(/[/\\]/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+/, '')
    .slice(0, 96);
  return cleaned || fallback;
}

function measureJsonDepth(value: unknown, currentDepth = 0): number {
  if (currentDepth > MAX_JSON_DEPTH) return currentDepth;
  if (value === null || typeof value !== 'object') return currentDepth;
  if (Array.isArray(value)) {
    let maxD = currentDepth + 1;
    for (let i = 0; i < value.length; i++) {
      const d = measureJsonDepth(value[i], currentDepth + 1);
      if (d > maxD) maxD = d;
      if (maxD > MAX_JSON_DEPTH) return maxD;
    }
    return maxD;
  }
  let maxD = currentDepth + 1;
  for (const val of Object.values(value as Record<string, unknown>)) {
    const d = measureJsonDepth(val, currentDepth + 1);
    if (d > maxD) maxD = d;
    if (maxD > MAX_JSON_DEPTH) return maxD;
  }
  return maxD;
}

export function validateImportSecurity(raw: string): { ok: true } | { ok: false; error: string } {
  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Güvenlik sınırı aşıldı: dosya boyutu (${(byteLen / 1024 / 1024).toFixed(2)} MB) ${MAX_IMPORT_BYTES / 1024 / 1024} MB limitini aşıyor.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Geçersiz JSON biçimi: proje dosyası ayrıştırılamadı.' };
  }
  const depth = measureJsonDepth(parsed);
  if (depth > MAX_JSON_DEPTH) {
    return {
      ok: false,
      error: `Güvenlik sınırı aşıldı: JSON derinliği (${depth}) izin verilen ${MAX_JSON_DEPTH} seviyesini aşıyor.`,
    };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const compCount = Array.isArray(obj.components) ? obj.components.length : 0;
    const wireCount = Array.isArray(obj.wires) ? obj.wires.length : 0;
    const annCount = Array.isArray(obj.annotations) ? obj.annotations.length : 0;
    if (compCount + wireCount + annCount > MAX_ENTITIES_PER_PROJECT) {
      return {
        ok: false,
        error: `Güvenlik sınırı aşıldı: toplam nesne sayısı (${compCount + wireCount + annCount}) ${MAX_ENTITIES_PER_PROJECT} limitini aşıyor.`,
      };
    }
  }
  return { ok: true };
}

// ── Default NetClasses, Scoped Design Rules & Variants (CHK-05 / PRJ-07) ────

export const DEFAULT_NET_CLASSES: NetClass[] = [
  {
    id: 'nc-default',
    name: 'Default',
    minWidthMm: 0.2,
    clearanceMm: 0.2,
    viaDiameterMm: 0.8,
    viaDrillMm: 0.4,
    nets: [],
  },
  {
    id: 'nc-power',
    name: 'Power',
    minWidthMm: 0.5,
    clearanceMm: 0.25,
    viaDiameterMm: 0.9,
    viaDrillMm: 0.45,
    nets: ['GND', 'VCC', '3V3', '5V', '+3V3', '+5V', 'VBUS'],
  },
  {
    id: 'nc-rf50',
    name: 'RF_50OHM',
    minWidthMm: 0.35,
    clearanceMm: 0.3,
    viaDiameterMm: 0.6,
    viaDrillMm: 0.3,
    targetImpedanceOhm: 50,
    nets: ['RF_IN', 'RF_OUT', 'ANT'],
  },
  {
    id: 'nc-usb90',
    name: 'USB_DIFF_90',
    minWidthMm: 0.22,
    clearanceMm: 0.2,
    viaDiameterMm: 0.6,
    viaDrillMm: 0.3,
    diffPairGapMm: 0.18,
    targetImpedanceOhm: 90,
    nets: ['USB_DP', 'USB_DN', 'USB_D+', 'USB_D-'],
  },
];

export const DEFAULT_COPPER_POUR_CONFIG: CopperPourConfig = {
  netName: 'GND',
  clearanceMm: 0.3,
  thermalGapMm: 0.3,
  thermalSpokeWidthMm: 0.4,
  thermalSpokeCount: 4,
  connectionType: 'thermal',
};

export function getProjectPourConfig(project: ProjectGraph): CopperPourConfig {
  const cfg = project.pcb.pourConfig;
  return {
    netName: cfg?.netName ?? DEFAULT_COPPER_POUR_CONFIG.netName,
    clearanceMm: cfg?.clearanceMm ?? DEFAULT_COPPER_POUR_CONFIG.clearanceMm,
    thermalGapMm: cfg?.thermalGapMm ?? DEFAULT_COPPER_POUR_CONFIG.thermalGapMm,
    thermalSpokeWidthMm:
      cfg?.thermalSpokeWidthMm ?? DEFAULT_COPPER_POUR_CONFIG.thermalSpokeWidthMm,
    thermalSpokeCount: cfg?.thermalSpokeCount ?? DEFAULT_COPPER_POUR_CONFIG.thermalSpokeCount,
    connectionType: cfg?.connectionType ?? DEFAULT_COPPER_POUR_CONFIG.connectionType,
  };
}

export const DEFAULT_DESIGN_RULES: DesignRule[] = [
  {
    id: 'RULE-BOARD-DEFAULT',
    name: 'Board Default Fab Profile',
    scopeType: 'board',
    scopeValue: '*',
    priority: 10,
    minWidthMm: 0.2,
    minClearanceMm: 0.2,
    minEdgeClearanceMm: 0.5,
    minAnnularRingMm: 0.15,
    minPourClearanceMm: 0.25,
    minThermalSpokeWidthMm: 0.25,
    minThermalSpokeCount: 2,
    minThermalGapMm: 0.2,
    viaAllowed: true,
    severity: 'error',
    enabled: true,
  },
  {
    id: 'RULE-NC-POWER',
    name: 'Power & GND Current Capacity',
    scopeType: 'netclass',
    scopeValue: 'Power',
    priority: 40,
    minWidthMm: 0.4,
    minClearanceMm: 0.25,
    minPourClearanceMm: 0.3,
    minThermalSpokeWidthMm: 0.35,
    minThermalSpokeCount: 4,
    minThermalGapMm: 0.25,
    viaAllowed: true,
    severity: 'error',
    enabled: true,
  },
  {
    id: 'RULE-NC-RF50',
    name: 'RF 50Ω Controlled Impedance',
    scopeType: 'netclass',
    scopeValue: 'RF_50OHM',
    priority: 80,
    minWidthMm: 0.35,
    minClearanceMm: 0.3,
    viaAllowed: false,
    severity: 'error',
    enabled: true,
  },
  {
    id: 'RULE-NC-USB90',
    name: 'USB 90Ω Differential Pair',
    scopeType: 'netclass',
    scopeValue: 'USB_DIFF_90',
    priority: 75,
    minWidthMm: 0.2,
    minClearanceMm: 0.2,
    viaAllowed: true,
    severity: 'error',
    enabled: true,
  },
];

export const DEFAULT_VARIANTS: DesignVariant[] = [
  {
    id: 'var-standard',
    name: 'Standard (Full Assembly)',
    description: 'Tüm fiziksel bileşenler montaja dahil edilir.',
    dnpComponentUuids: [],
  },
];

export function getProjectNetClasses(project: ProjectGraph): NetClass[] {
  return project.netClasses && project.netClasses.length > 0
    ? project.netClasses
    : DEFAULT_NET_CLASSES;
}

export function getProjectRules(project: ProjectGraph): DesignRule[] {
  return project.rules && project.rules.length > 0 ? project.rules : DEFAULT_DESIGN_RULES;
}

export function getProjectVariants(project: ProjectGraph): DesignVariant[] {
  return project.variants && project.variants.length > 0 ? project.variants : DEFAULT_VARIANTS;
}

export function getActiveVariant(project: ProjectGraph, variantId?: string): DesignVariant {
  const variants = getProjectVariants(project);
  const targetId = variantId ?? project.activeVariantId;
  if (targetId) {
    const found = variants.find((v) => v.id === targetId);
    if (found) return found;
  }
  return variants[0];
}

export function getEffectiveComponentState(
  project: ProjectGraph,
  comp: SchematicComponent,
  variantId?: string
): { dnp: boolean; value: string; variantName: string } {
  const variant = getActiveVariant(project, variantId);
  const dnp = Boolean(comp.dnp) || variant.dnpComponentUuids.includes(comp.uuid);
  const value = variant.valueOverrides?.[comp.uuid] ?? comp.value;
  return { dnp, value, variantName: variant.name };
}

export function resolveNetClassForNet(project: ProjectGraph, netName?: string): NetClass {
  const classes = getProjectNetClasses(project);
  if (netName) {
    const upper = netName.toUpperCase();
    for (const nc of classes) {
      if (nc.name === 'Default') continue;
      if (nc.nets.some((n) => n.toUpperCase() === upper)) {
        return nc;
      }
    }
  }
  return classes.find((nc) => nc.name === 'Default') ?? classes[0];
}

/**
 * Deterministic scoped rule solver (CHK-05):
 * Matches enabled rules against context (net, netclass, layer, board),
 * sorts by priority (then specificity), and returns winning constraints + human explanation.
 */
export function resolveEffectiveConstraints(
  project: ProjectGraph,
  context: { netName?: string; layer?: CopperLayer }
): RuleResolution {
  const boardMinW = nmToMm(project.pcb.minTrackWidthNm);
  const boardMinClr = nmToMm(project.pcb.minClearanceNm);
  const netClass = resolveNetClassForNet(project, context.netName);
  const rules = getProjectRules(project).filter((r) => r.enabled);

  const scopeRank: Record<DesignRule['scopeType'], number> = {
    net: 4,
    netclass: 3,
    layer: 2,
    board: 1,
  };

  const matched = rules
    .filter((r) => {
      if (r.scopeType === 'board') return true;
      if (r.scopeType === 'layer') return Boolean(context.layer && r.scopeValue === context.layer);
      if (r.scopeType === 'net')
        return Boolean(context.netName && r.scopeValue.toUpperCase() === context.netName.toUpperCase());
      if (r.scopeType === 'netclass')
        return r.scopeValue.toLowerCase() === netClass.name.toLowerCase();
      return false;
    })
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return scopeRank[b.scopeType] - scopeRank[a.scopeType];
    });

  const winner = matched[0];
  const minWidthMm = Math.max(boardMinW, winner?.minWidthMm ?? netClass.minWidthMm ?? boardMinW);
  const minClearanceMm = Math.max(
    boardMinClr,
    winner?.minClearanceMm ?? netClass.clearanceMm ?? boardMinClr
  );
  const minEdgeClearanceMm = winner?.minEdgeClearanceMm ?? 0.5;
  const minAnnularRingMm = winner?.minAnnularRingMm ?? 0.15;
  const isPowerScope = netClass.name.toLowerCase() === 'power';
  const minPourClearanceMm = Math.max(
    minClearanceMm,
    winner?.minPourClearanceMm ?? (isPowerScope ? 0.3 : 0.25)
  );
  const minThermalSpokeWidthMm = winner?.minThermalSpokeWidthMm ?? (isPowerScope ? 0.35 : 0.25);
  const minThermalSpokeCount = winner?.minThermalSpokeCount ?? (isPowerScope ? 4 : 2);
  const minThermalGapMm = winner?.minThermalGapMm ?? (isPowerScope ? 0.25 : 0.2);
  const viaAllowed = winner?.viaAllowed ?? true;

  const explanation = winner
    ? `${winner.id} (priority ${winner.priority}, scope ${winner.scopeType}="${winner.scopeValue}") won over ${Math.max(0, matched.length - 1)} lower rule(s) → W≥${minWidthMm.toFixed(2)}mm, Clr≥${minClearanceMm.toFixed(2)}mm, PourClr≥${minPourClearanceMm.toFixed(2)}mm${viaAllowed ? '' : ', Via:Forbidden'}`
    : `Board fallback → W≥${boardMinW.toFixed(2)}mm, Clr≥${boardMinClr.toFixed(2)}mm, PourClr≥${minPourClearanceMm.toFixed(2)}mm`;

  return {
    winningRuleId: winner?.id ?? 'BOARD-FALLBACK',
    winningRuleName: winner?.name ?? 'Board Fallback',
    priority: winner?.priority ?? 0,
    minWidthMm,
    minClearanceMm,
    minEdgeClearanceMm,
    minAnnularRingMm,
    minPourClearanceMm,
    minThermalSpokeWidthMm,
    minThermalSpokeCount,
    minThermalGapMm,
    viaAllowed,
    explanation,
  };
}

// ── Waiver Evaluation & Target Fingerprinting (CHK-07) ──────────────────────

export function computeTargetFingerprint(project: ProjectGraph, targetUuid?: string): string {
  if (!targetUuid) return 'board-global';
  const comp = project.components.find((c) => c.uuid === targetUuid);
  const fp = project.pcb.footprints.find((f) => f.uuid === targetUuid);
  const trk = project.pcb.tracks.find((t) => t.uuid === targetUuid);
  const via = project.pcb.vias.find((v) => v.uuid === targetUuid);
  return computeDeterministicHash(JSON.stringify({ comp, fp, trk, via }));
}

export function isWaiverValidForIssue(
  project: ProjectGraph,
  issue: RuleIssue,
  waiver: RuleWaiver,
  nowIso: string = new Date().toISOString()
): boolean {
  if (waiver.issueId !== issue.id && waiver.ruleId !== issue.ruleId) return false;
  if (waiver.issueId !== issue.id) return false;
  if (waiver.expiresAt && waiver.expiresAt < nowIso) return false;
  if (waiver.targetFingerprint) {
    const currentFp = computeTargetFingerprint(project, issue.targetUuid);
    if (currentFp !== waiver.targetFingerprint) return false;
  }
  return true;
}

export function applyWaiversToIssues(
  project: ProjectGraph,
  issues: RuleIssue[],
  nowIso?: string
): RuleIssue[] {
  const waivers = project.waivers ?? [];
  if (waivers.length === 0) return issues;
  return issues.map((issue) => {
    const active = waivers.find((w) => isWaiverValidForIssue(project, issue, w, nowIso));
    if (!active) return issue;
    return {
      ...issue,
      waived: true,
      waiverId: active.id,
      waiverReason: `${active.reason} (${active.user}, r${active.revision})`,
    };
  });
}

// ── Deterministic Snapshot Hashing & CommandBus (PRJ-04 / Section 18 & 20) ──

/**
 * Computes a deterministic hash of all engineering design state (ignoring volatile timestamps
 * and audit entry IDs), allowing PRJ-04 verification: 100 undo operations == exact initial hash.
 */
export function computeProjectSnapshotHash(project: ProjectGraph): string {
  const canonical = {
    schemaVersion: project.schemaVersion,
    format: project.format,
    uuid: project.uuid,
    name: project.name,
    activeSheetId: project.activeSheetId,
    sheets: project.sheets,
    components: project.components,
    wires: project.wires,
    annotations: project.annotations,
    netClasses: project.netClasses,
    rules: project.rules,
    waivers: project.waivers,
    variants: project.variants,
    activeVariantId: project.activeVariantId,
    pcb: project.pcb,
  };
  return computeDeterministicHash(JSON.stringify(canonical));
}

export class CommandBus {
  private current: ProjectGraph;
  private past: ProjectGraph[] = [];
  private future: ProjectGraph[] = [];
  private maxHistory: number;

  constructor(initialProject: ProjectGraph, maxHistory = 200) {
    this.current = initialProject;
    this.maxHistory = maxHistory;
  }

  getSnapshot(): ProjectGraph {
    return this.current;
  }

  getSnapshotHash(): string {
    return computeProjectSnapshotHash(this.current);
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Executes a typed command atomically with stale-revision rejection (Section 18).
   * If command throws or baseRevision mismatches, current state is completely unchanged.
   */
  execute(command: CommandEnvelope): CommandResult {
    if (command.baseRevision !== this.current.revision) {
      return {
        ok: false,
        revision: this.current.revision,
        snapshotHash: this.getSnapshotHash(),
        error: `Stale revision rejected: expected r${this.current.revision}, got r${command.baseRevision}`,
      };
    }

    try {
      const produced = command.apply(this.current);
      const next: ProjectGraph = {
        ...produced,
        revision: this.current.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      this.past = [...this.past.slice(-(this.maxHistory - 1)), this.current];
      this.future = [];
      this.current = next;
      return {
        ok: true,
        revision: next.revision,
        snapshotHash: this.getSnapshotHash(),
        project: next,
      };
    } catch (err) {
      return {
        ok: false,
        revision: this.current.revision,
        snapshotHash: this.getSnapshotHash(),
        error: err instanceof Error ? err.message : 'Command execution failed atomically',
      };
    }
  }

  undo(): CommandResult {
    if (this.past.length === 0) {
      return {
        ok: false,
        revision: this.current.revision,
        snapshotHash: this.getSnapshotHash(),
        error: 'Nothing to undo',
      };
    }
    const prev = this.past[this.past.length - 1];
    this.past = this.past.slice(0, -1);
    this.future = [this.current, ...this.future];
    this.current = prev;
    return {
      ok: true,
      revision: prev.revision,
      snapshotHash: this.getSnapshotHash(),
      project: prev,
    };
  }

  redo(): CommandResult {
    if (this.future.length === 0) {
      return {
        ok: false,
        revision: this.current.revision,
        snapshotHash: this.getSnapshotHash(),
        error: 'Nothing to redo',
      };
    }
    const next = this.future[0];
    this.future = this.future.slice(1);
    this.past = [...this.past, this.current];
    this.current = next;
    return {
      ok: true,
      revision: next.revision,
      snapshotHash: this.getSnapshotHash(),
      project: next,
    };
  }
}
