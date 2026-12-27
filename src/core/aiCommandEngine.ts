import type { CopperLayer, ProjectGraph, SchematicComponent, WorkspaceTab } from './types';
import {
  DEFAULT_SHEET_ID,
  getAllComponents,
  getComponentDef,
  mmToNm,
  nmToMm,
  STACKUP_PRESETS,
} from './library';
import {
  applyEcoToProject,
  computeEcoDiff,
  findNextFreeSchematicSlot,
  runDrc,
  runErc,
} from './edaRules';
import { autoRouteProject } from './pcbCadTools';
import { CIRCUIT_PROTOTYPES, type PrototypeId } from './circuitPrototypes';
import { evaluatePcbDfm } from './dfmEngine';

export type AiProviderId = 'gemini' | 'claude' | 'chatgpt';

export interface AiProviderStatusResponse {
  ok: boolean;
  providers: Record<
    AiProviderId,
    {
      configured: boolean;
      label: string;
      model: string;
      envVar: string;
    }
  >;
}

export interface AiControlSettings {
  allowAutonomousControl: boolean;
  autoEcoSync: boolean;
  autoPlaceAndRoute: boolean;
  autoGndPourAndDfm: boolean;
  autoOpenPcbOnComplete: boolean;
}

export const DEFAULT_AI_CONTROL_SETTINGS: AiControlSettings = {
  allowAutonomousControl: false,
  autoEcoSync: true,
  autoPlaceAndRoute: true,
  autoGndPourAndDfm: true,
  autoOpenPcbOnComplete: true,
};

export type EdaAiAction =
  | {
      type: 'add_component';
      definitionId: string;
      value?: string;
      refdes?: string;
      count?: number;
    }
  | {
      type: 'update_component_value';
      refdes: string;
      value: string;
    }
  | {
      type: 'delete_component';
      refdes: string;
    }
  | {
      type: 'load_prototype';
      prototypeId: PrototypeId;
    }
  | {
      type: 'set_stackup';
      layers: 2 | 4 | 6 | 8;
      material?: 'fr4' | 'rogers';
    }
  | {
      type: 'set_board_size';
      widthMm: number;
      heightMm: number;
    }
  | {
      type: 'update_design_rule';
      minTrackWidthMm?: number;
      minClearanceMm?: number;
    }
  | {
      type: 'toggle_gnd_pour';
      enabled: boolean;
      layer?: CopperLayer;
    }
  | {
      type: 'apply_eco';
    }
  | {
      type: 'run_autoroute';
    }
  | {
      type: 'auto_design';
      enforceDfm?: boolean;
      gndPour?: boolean;
    }
  | {
      type: 'open_module';
      tab: WorkspaceTab;
    };

export interface ValidatedAiCommandResponse {
  reply: string;
  actions: EdaAiAction[];
  rejectedCount: number;
}

export interface AiProjectSummary {
  name: string;
  revision: number;
  boardWidthMm: number;
  boardHeightMm: number;
  layers: number;
  stackupMaterial: string;
  gndPourEnabled: boolean;
  minTrackWidthMm: number;
  minClearanceMm: number;
  ercErrorCount: number;
  drcErrorCount: number;
  ecoDiffCount: number;
  dfmScore: number;
  dfmManufacturable: boolean;
  components: Array<{
    refdes: string;
    definitionId: string;
    value: string;
    footprintId: string | null;
    role: string;
  }>;
}

const VALID_PROTOTYPE_IDS = new Set<string>(CIRCUIT_PROTOTYPES.map((p) => p.id));
const VALID_TABS = new Set<string>([
  'home',
  'design-hub',
  'analysis-hub',
  'schematic',
  'pcb',
  'simulation',
  'rf',
  'manufacturing',
  'library',
  'guide',
  'ai-studio',
]);
const VALID_COPPER_LAYERS = new Set<string>([
  'F.Cu',
  'In1.Cu',
  'In2.Cu',
  'In3.Cu',
  'In4.Cu',
  'In5.Cu',
  'In6.Cu',
  'B.Cu',
]);

export function buildAiProjectContext(project: ProjectGraph): AiProjectSummary {
  const erc = runErc(project).filter((i) => i.severity === 'error' && !i.waived).length;
  const drc = runDrc(project).filter((i) => i.severity === 'error' && !i.waived).length;
  const eco = computeEcoDiff(project).length;
  const dfm = evaluatePcbDfm(project, 'jlcpcb_std');

  return {
    name: project.name,
    revision: project.revision,
    boardWidthMm: Number(nmToMm(project.pcb.widthNm).toFixed(2)),
    boardHeightMm: Number(nmToMm(project.pcb.heightNm).toFixed(2)),
    layers: project.pcb.stackup.layers,
    stackupMaterial: project.pcb.stackup.material,
    gndPourEnabled: Boolean(project.pcb.gndPourEnabled),
    minTrackWidthMm: Number(nmToMm(project.pcb.minTrackWidthNm).toFixed(3)),
    minClearanceMm: Number(nmToMm(project.pcb.minClearanceNm).toFixed(3)),
    ercErrorCount: erc,
    drcErrorCount: drc,
    ecoDiffCount: eco,
    dfmScore: dfm.score,
    dfmManufacturable: dfm.manufacturable,
    components: project.components.slice(0, 60).map((c) => ({
      refdes: c.refdes,
      definitionId: c.definitionId,
      value: c.value,
      footprintId: c.footprintId,
      role: c.role,
    })),
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function safeStr(val: unknown, maxLen = 64): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Strictly validates and sanitizes untrusted LLM JSON output into safe EdaAiAction objects.
 * Unknown or malformed actions are discarded and counted in rejectedCount.
 */
export function validateAiResponsePayload(raw: unknown): ValidatedAiCommandResponse {
  if (!raw || typeof raw !== 'object') {
    return { reply: '', actions: [], rejectedCount: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const reply = typeof obj.reply === 'string' ? obj.reply.trim().slice(0, 4000) : '';
  const rawActions = Array.isArray(obj.actions) ? obj.actions.slice(0, 12) : [];

  const knownDefIds = new Set(getAllComponents().map((c) => c.id));
  const actions: EdaAiAction[] = [];
  let rejectedCount = 0;

  for (const item of rawActions) {
    if (!item || typeof item !== 'object') {
      rejectedCount += 1;
      continue;
    }
    const a = item as Record<string, unknown>;
    const type = typeof a.type === 'string' ? a.type : '';

    switch (type) {
      case 'add_component': {
        const defId = safeStr(a.definitionId, 48).toLowerCase();
        const aliasMap: Record<string, string> = {
          r: 'resistor',
          res: 'resistor',
          c: 'capacitor',
          cap: 'capacitor',
          l: 'inductor',
          ind: 'inductor',
          d: 'diode',
          mosfet: 'nmos',
          q: 'nmos',
          reg: 'ldo',
          mcu: 'ic8',
          xtal: 'crystal',
          sw: 'switch',
          btn: 'switch',
          conn: 'header2',
        };
        const resolved = knownDefIds.has(defId)
          ? defId
          : aliasMap[defId] && knownDefIds.has(aliasMap[defId])
          ? aliasMap[defId]
          : null;
        if (!resolved) {
          rejectedCount += 1;
          break;
        }
        const count =
          typeof a.count === 'number' && Number.isFinite(a.count)
            ? Math.round(clamp(a.count, 1, 6))
            : 1;
        actions.push({
          type: 'add_component',
          definitionId: resolved,
          value: safeStr(a.value, 32) || undefined,
          refdes: safeStr(a.refdes, 16) || undefined,
          count,
        });
        break;
      }

      case 'update_component_value': {
        const refdes = safeStr(a.refdes, 16);
        const value = safeStr(a.value, 32);
        if (!refdes || !value) {
          rejectedCount += 1;
          break;
        }
        actions.push({ type: 'update_component_value', refdes, value });
        break;
      }

      case 'delete_component': {
        const refdes = safeStr(a.refdes, 16);
        if (!refdes) {
          rejectedCount += 1;
          break;
        }
        actions.push({ type: 'delete_component', refdes });
        break;
      }

      case 'load_prototype': {
        const prototypeId = safeStr(a.prototypeId, 32);
        if (!VALID_PROTOTYPE_IDS.has(prototypeId)) {
          rejectedCount += 1;
          break;
        }
        actions.push({ type: 'load_prototype', prototypeId: prototypeId as PrototypeId });
        break;
      }

      case 'set_stackup': {
        const layers = Number(a.layers);
        if (layers !== 2 && layers !== 4 && layers !== 6 && layers !== 8) {
          rejectedCount += 1;
          break;
        }
        const material = a.material === 'rogers' ? 'rogers' : 'fr4';
        actions.push({ type: 'set_stackup', layers, material });
        break;
      }

      case 'set_board_size': {
        const w = Number(a.widthMm);
        const h = Number(a.heightMm);
        if (!Number.isFinite(w) || !Number.isFinite(h)) {
          rejectedCount += 1;
          break;
        }
        actions.push({
          type: 'set_board_size',
          widthMm: Number(clamp(w, 15, 400).toFixed(1)),
          heightMm: Number(clamp(h, 15, 400).toFixed(1)),
        });
        break;
      }

      case 'update_design_rule': {
        const minW = a.minTrackWidthMm !== undefined ? Number(a.minTrackWidthMm) : undefined;
        const minC = a.minClearanceMm !== undefined ? Number(a.minClearanceMm) : undefined;
        if (
          (minW === undefined || !Number.isFinite(minW)) &&
          (minC === undefined || !Number.isFinite(minC))
        ) {
          rejectedCount += 1;
          break;
        }
        actions.push({
          type: 'update_design_rule',
          minTrackWidthMm: minW !== undefined && Number.isFinite(minW) ? clamp(minW, 0.09, 2.0) : undefined,
          minClearanceMm: minC !== undefined && Number.isFinite(minC) ? clamp(minC, 0.09, 2.0) : undefined,
        });
        break;
      }

      case 'toggle_gnd_pour': {
        const enabled = Boolean(a.enabled);
        const layer =
          typeof a.layer === 'string' && VALID_COPPER_LAYERS.has(a.layer)
            ? (a.layer as CopperLayer)
            : undefined;
        actions.push({ type: 'toggle_gnd_pour', enabled, layer });
        break;
      }

      case 'apply_eco':
        actions.push({ type: 'apply_eco' });
        break;

      case 'run_autoroute':
        actions.push({ type: 'run_autoroute' });
        break;

      case 'auto_design':
        actions.push({
          type: 'auto_design',
          enforceDfm: a.enforceDfm !== false,
          gndPour: a.gndPour !== false,
        });
        break;

      case 'open_module': {
        const tab = safeStr(a.tab, 24);
        if (!VALID_TABS.has(tab)) {
          rejectedCount += 1;
          break;
        }
        actions.push({ type: 'open_module', tab: tab as WorkspaceTab });
        break;
      }

      default:
        rejectedCount += 1;
        break;
    }
  }

  return { reply, actions, rejectedCount };
}

function nextRefdesForPrefix(components: SchematicComponent[], prefix: string): string {
  let maxNum = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`, 'i');
  for (const c of components) {
    const m = c.refdes.match(re);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}${maxNum + 1}`;
}

export interface AutonomousDesignResult {
  project: ProjectGraph;
  logs: string[];
  ecoChangesResolved: number;
  routedConnections: number;
  totalAttempted: number;
  dfmScore: number;
  dfmManufacturable: boolean;
  ercErrors: number;
  drcErrors: number;
}

/**
 * Pure deterministic Autonomous Board Design Pipeline:
 * 1) Enforces JLCPCB DFM baseline clearances/widths (0.15 mm) when requested
 * 2) Applies Schematic -> PCB ECO sync
 * 3) Auto-places overlapping/unplaced footprints cleanly inside board margins
 * 4) Runs multi-layer A* Auto-Router
 * 5) Enables B.Cu GND copper pour when requested and computes ERC/DRC/DFM metrics
 */
export function runAutonomousBoardDesign(
  initial: ProjectGraph,
  options: { enforceDfm?: boolean; gndPour?: boolean } = {}
): AutonomousDesignResult {
  const enforceDfm = options.enforceDfm !== false;
  const enablePour = options.gndPour !== false;
  const now = new Date().toISOString();
  const logs: string[] = [];

  let current = initial;

  if (enforceDfm) {
    const safeMinTrackNm = Math.max(current.pcb.minTrackWidthNm, mmToNm(0.15));
    const safeMinClrNm = Math.max(current.pcb.minClearanceNm, mmToNm(0.15));
    if (
      safeMinTrackNm !== current.pcb.minTrackWidthNm ||
      safeMinClrNm !== current.pcb.minClearanceNm
    ) {
      current = {
        ...current,
        pcb: {
          ...current.pcb,
          minTrackWidthNm: safeMinTrackNm,
          minClearanceNm: safeMinClrNm,
        },
      };
      logs.push('Enforced DFM baseline rules (>= 0.15 mm track & clearance)');
    }
  }

  const ecoCountBefore = computeEcoDiff(current).length;
  if (ecoCountBefore > 0) {
    current = applyEcoToProject(current);
    logs.push(`Applied ECO sync (${ecoCountBefore} schematic changes synced to PCB)`);
  }

  // Spread overlapping or out-of-margin footprints cleanly while preserving board bounds
  const fps = current.pcb.footprints;
  if (fps.length > 0) {
    const boardW = Math.max(25, nmToMm(current.pcb.widthNm));
    const boardH = Math.max(20, nmToMm(current.pcb.heightNm));
    const marginX = Math.min(8, boardW * 0.14);
    const marginY = Math.min(7, boardH * 0.18);
    let hasOverlapOrOutOfBounds = false;
    for (let i = 0; i < fps.length; i++) {
      const xi = nmToMm(fps[i].xNm);
      const yi = nmToMm(fps[i].yNm);
      if (xi < 3 || xi > boardW - 3 || yi < 3 || yi > boardH - 3) {
        hasOverlapOrOutOfBounds = true;
        break;
      }
      for (let j = i + 1; j < fps.length; j++) {
        const dx = xi - nmToMm(fps[j].xNm);
        const dy = yi - nmToMm(fps[j].yNm);
        if (Math.hypot(dx, dy) < 4.5) {
          hasOverlapOrOutOfBounds = true;
          break;
        }
      }
      if (hasOverlapOrOutOfBounds) break;
    }

    if (hasOverlapOrOutOfBounds) {
      const cols = Math.max(2, Math.min(fps.length, Math.ceil(Math.sqrt(fps.length * 1.5))));
      const rows = Math.ceil(fps.length / cols);
      const usableW = Math.max(10, boardW - marginX * 2);
      const usableH = Math.max(8, boardH - marginY * 2);
      const stepX = cols > 1 ? usableW / (cols - 1) : 0;
      const stepY = rows > 1 ? usableH / (rows - 1) : 0;

      current = {
        ...current,
        pcb: {
          ...current.pcb,
          footprints: fps.map((fp, idx) => {
            if (fp.locked) return fp;
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const px = cols === 1 ? boardW / 2 : marginX + col * stepX;
            const py = rows === 1 ? boardH / 2 : marginY + row * stepY;
            return {
              ...fp,
              xNm: mmToNm(Number(px.toFixed(2))),
              yNm: mmToNm(Number(py.toFixed(2))),
            };
          }),
        },
      };
      logs.push(`Auto-placed ${fps.length} PCB footprints within board margins`);
    }
  }

  if (enablePour && !current.pcb.gndPourEnabled) {
    current = {
      ...current,
      pcb: {
        ...current.pcb,
        gndPourEnabled: true,
        gndPourLayer: current.pcb.gndPourLayer ?? 'B.Cu',
      },
    };
    logs.push('Enabled GND copper pour on B.Cu');
  }

  const routeRes = autoRouteProject(current);
  current = routeRes.project;
  logs.push(
    `Auto-Routed ${routeRes.routedConnections}/${routeRes.totalAttempted} connections`
  );

  const ercErrors = runErc(current).filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErrors = runDrc(current).filter((i) => i.severity === 'error' && !i.waived).length;
  const dfm = evaluatePcbDfm(current, 'jlcpcb_std');
  logs.push(`Verified JLCPCB DFM: ${dfm.score}/100 · ERC=${ercErrors} · DRC=${drcErrors}`);

  current = {
    ...current,
    revision: current.revision + 1,
    updatedAt: now,
    auditLog: [
      {
        id: `ai-autodesign-${Date.now()}`,
        timestamp: now,
        action: 'AI_AUTO_DESIGN',
        module: 'PCB',
        detail: `Autonomous design pipeline completed (DFM ${dfm.score}/100, Routed ${routeRes.routedConnections}/${routeRes.totalAttempted})`,
      },
      ...current.auditLog.slice(0, 49),
    ],
  };

  return {
    project: current,
    logs,
    ecoChangesResolved: ecoCountBefore,
    routedConnections: routeRes.routedConnections,
    totalAttempted: routeRes.totalAttempted,
    dfmScore: dfm.score,
    dfmManufacturable: dfm.manufacturable,
    ercErrors,
    drcErrors,
  };
}

export interface ActionExecutionResult {
  project: ProjectGraph;
  logs: string[];
  requestedTab?: WorkspaceTab;
  requestedPrototypeId?: PrototypeId;
}

/**
 * Pure deterministic executor that applies validated AI/CLI actions to a ProjectGraph.
 */
export function applyAiActionsToProject(
  initial: ProjectGraph,
  actions: EdaAiAction[],
  autonomousControl?: Partial<AiControlSettings>
): ActionExecutionResult {
  let current = initial;
  const logs: string[] = [];
  let requestedTab: WorkspaceTab | undefined;
  let requestedPrototypeId: PrototypeId | undefined;
  const now = new Date().toISOString();

  for (const action of actions) {
    switch (action.type) {
      case 'add_component': {
        const def = getComponentDef(action.definitionId);
        const count = action.count ?? 1;
        const addedRefs: string[] = [];
        let comps = [...current.components];

        for (let i = 0; i < count; i++) {
          const refdes =
            i === 0 && action.refdes && !comps.some((c) => c.refdes.toLowerCase() === action.refdes!.toLowerCase())
              ? action.refdes
              : nextRefdesForPrefix(comps, def.refPrefix);
          const idx = comps.length;
          const sheetId = current.activeSheetId ?? DEFAULT_SHEET_ID;
          const slot = findNextFreeSchematicSlot(comps, sheetId);
          const newComp: SchematicComponent = {
            uuid: `ai-cmp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            refdes,
            definitionId: def.id,
            value: action.value || def.defaultValue,
            x: slot.x,
            y: slot.y,
            rotation: 0,
            role: def.defaultRole,
            footprintId: def.footprintId,
            mpn: def.mpn,
            sheetId,
          };
          comps.push(newComp);
          addedRefs.push(`${refdes} (${newComp.value})`);
        }

        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          components: comps,
          auditLog: [
            ...current.auditLog,
            {
              id: `ai-add-${Date.now()}-${logs.length}`,
              timestamp: now,
              action: 'AI_ADD_COMPONENT',
              module: 'Circuit',
              detail: `AI added ${addedRefs.join(', ')}`,
            },
          ],
        };
        logs.push(`Added ${addedRefs.join(', ')}`);
        break;
      }

      case 'update_component_value': {
        const target = current.components.find(
          (c) => c.refdes.toLowerCase() === action.refdes.toLowerCase()
        );
        if (!target) {
          logs.push(`Component ${action.refdes} not found.`);
          break;
        }
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          components: current.components.map((c) =>
            c.uuid === target.uuid ? { ...c, value: action.value } : c
          ),
          pcb: {
            ...current.pcb,
            footprints: current.pcb.footprints.map((fp) =>
              fp.uuid === target.uuid ? { ...fp, value: action.value } : fp
            ),
          },
          auditLog: [
            ...current.auditLog,
            {
              id: `ai-val-${Date.now()}-${logs.length}`,
              timestamp: now,
              action: 'AI_UPDATE_VALUE',
              module: 'Circuit',
              detail: `${target.refdes}: ${target.value} → ${action.value}`,
            },
          ],
        };
        logs.push(`Updated ${target.refdes} value: ${target.value} → ${action.value}`);
        break;
      }

      case 'delete_component': {
        const target = current.components.find(
          (c) => c.refdes.toLowerCase() === action.refdes.toLowerCase()
        );
        if (!target) {
          logs.push(`Component ${action.refdes} not found.`);
          break;
        }
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          components: current.components.filter((c) => c.uuid !== target.uuid),
          pcb: {
            ...current.pcb,
            footprints: current.pcb.footprints.filter((fp) => fp.uuid !== target.uuid),
          },
        };
        logs.push(`Deleted ${target.refdes}`);
        break;
      }

      case 'load_prototype': {
        requestedPrototypeId = action.prototypeId;
        const spec = CIRCUIT_PROTOTYPES.find((p) => p.id === action.prototypeId);
        if (spec) {
          current = {
            ...spec.createProject(),
            uuid: `${spec.id}-${Date.now()}`,
          };
          logs.push(`Loaded prototype: ${spec.title.en}`);
        }
        break;
      }

      case 'set_stackup': {
        const preset =
          action.material === 'rogers'
            ? STACKUP_PRESETS[1]
            : STACKUP_PRESETS.find((s) => s.layers === action.layers) ?? STACKUP_PRESETS[0];
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          pcb: {
            ...current.pcb,
            stackup: { ...preset },
          },
        };
        logs.push(`Stackup set to ${preset.name} (${preset.layers}L)`);
        break;
      }

      case 'set_board_size': {
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          pcb: {
            ...current.pcb,
            widthNm: mmToNm(action.widthMm),
            heightNm: mmToNm(action.heightMm),
          },
        };
        logs.push(`Board outline resized to ${action.widthMm} × ${action.heightMm} mm`);
        break;
      }

      case 'update_design_rule': {
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          pcb: {
            ...current.pcb,
            minTrackWidthNm:
              action.minTrackWidthMm !== undefined
                ? mmToNm(action.minTrackWidthMm)
                : current.pcb.minTrackWidthNm,
            minClearanceNm:
              action.minClearanceMm !== undefined
                ? mmToNm(action.minClearanceMm)
                : current.pcb.minClearanceNm,
          },
        };
        logs.push(
          `Design rules updated (minW=${nmToMm(current.pcb.minTrackWidthNm).toFixed(3)} mm, clr=${nmToMm(current.pcb.minClearanceNm).toFixed(3)} mm)`
        );
        break;
      }

      case 'toggle_gnd_pour': {
        current = {
          ...current,
          revision: current.revision + 1,
          updatedAt: now,
          pcb: {
            ...current.pcb,
            gndPourEnabled: action.enabled,
            gndPourLayer: action.layer ?? current.pcb.gndPourLayer ?? 'B.Cu',
          },
        };
        logs.push(`GND copper pour ${action.enabled ? 'enabled' : 'disabled'}`);
        break;
      }

      case 'apply_eco': {
        current = applyEcoToProject(current);
        logs.push('Applied ECO sync (Schematic → PCB)');
        break;
      }

      case 'run_autoroute': {
        const res = autoRouteProject(current);
        current = res.project;
        logs.push(`Auto-Router completed (${res.routedConnections}/${res.totalAttempted} connections routed)`);
        break;
      }

      case 'auto_design': {
        const res = runAutonomousBoardDesign(current, {
          enforceDfm: action.enforceDfm,
          gndPour: action.gndPour,
        });
        current = res.project;
        logs.push(...res.logs);
        if (autonomousControl?.autoOpenPcbOnComplete !== false && !requestedTab) {
          requestedTab = 'pcb';
        }
        break;
      }

      case 'open_module': {
        requestedTab = action.tab;
        logs.push(`Navigated to module: ${action.tab}`);
        break;
      }
    }
  }

  // If AI autonomous control is active and explicit design mutations ran without explicit auto_design,
  // automatically complete ECO + Place & Route + DFM verification per user permissions.
  const hasExplicitAutoDesign = actions.some((a) => a.type === 'auto_design');
  const hadBoardMutation = actions.some(
    (a) =>
      a.type === 'add_component' ||
      a.type === 'delete_component' ||
      a.type === 'set_board_size' ||
      a.type === 'set_stackup' ||
      a.type === 'load_prototype'
  );
  if (autonomousControl?.allowAutonomousControl && hadBoardMutation && !hasExplicitAutoDesign) {
    if (autonomousControl.autoPlaceAndRoute) {
      const autoRes = runAutonomousBoardDesign(current, {
        enforceDfm: autonomousControl.autoGndPourAndDfm ?? true,
        gndPour: autonomousControl.autoGndPourAndDfm ?? true,
      });
      current = autoRes.project;
      logs.push(...autoRes.logs);
      if (autonomousControl.autoOpenPcbOnComplete && !requestedTab) {
        requestedTab = 'pcb';
      }
    } else if (autonomousControl.autoEcoSync) {
      current = applyEcoToProject(current);
      logs.push('Auto-applied ECO sync (Schematic → PCB)');
    }
  }

  return { project: current, logs, requestedTab, requestedPrototypeId };
}

/**
 * Explicit local deterministic /slash CLI parser (clearly distinct from LLM API calls).
 */
export function parseLocalSlashCommand(input: string): EdaAiAction[] | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();

  if (cmd === 'eco') return [{ type: 'apply_eco' }];
  if (cmd === 'autoroute' || cmd === 'route') return [{ type: 'run_autoroute' }];
  if (cmd === 'autodesign' || cmd === 'auto') {
    return [{ type: 'auto_design', enforceDfm: true, gndPour: true }];
  }
  if (cmd === 'dfm' || cmd === 'mfg') return [{ type: 'open_module', tab: 'manufacturing' }];
  if (cmd === 'pcb') return [{ type: 'open_module', tab: 'pcb' }];
  if (cmd === 'sch' || cmd === 'schematic') return [{ type: 'open_module', tab: 'schematic' }];
  if (cmd === 'pour') {
    const on = parts[1]?.toLowerCase() !== 'off';
    return [{ type: 'toggle_gnd_pour', enabled: on }];
  }
  if (cmd === 'stackup') {
    const n = Number(parts[1]);
    if (n === 2 || n === 4 || n === 6 || n === 8) {
      return [{ type: 'set_stackup', layers: n }];
    }
  }
  if (cmd === 'board' && parts.length >= 3) {
    const w = Number(parts[1]);
    const h = Number(parts[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w >= 15 && w <= 400 && h >= 15 && h <= 400) {
      return [{ type: 'set_board_size', widthMm: w, heightMm: h }];
    }
    return null;
  }
  if (cmd === 'add' && parts.length >= 2) {
    const validated = validateAiResponsePayload({
      reply: '',
      actions: [{ type: 'add_component', definitionId: parts[1], value: parts[2] }],
    });
    return validated.actions.length > 0 ? validated.actions : null;
  }
  if (cmd === 'set' && parts.length >= 3) {
    return [{ type: 'update_component_value', refdes: parts[1], value: parts[2] }];
  }
  if (cmd === 'load' && parts.length >= 2) {
    const id = parts[1].toLowerCase();
    if (VALID_PROTOTYPE_IDS.has(id)) {
      return [{ type: 'load_prototype', prototypeId: id as PrototypeId }];
    }
  }
  return null;
}

export function validateSlashCommandInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();

  if (cmd === 'stackup') {
    const n = Number(parts[1]);
    if (n !== 2 && n !== 4 && n !== 6 && n !== 8) {
      return `Geçersiz katman sayısı "${parts[1] ?? ''}". Desteklenen /stackup değerleri: 2, 4, 6 veya 8.`;
    }
  } else if (cmd === 'board') {
    const w = Number(parts[1]);
    const h = Number(parts[2]);
    if (
      parts.length < 3 ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w < 15 ||
      w > 400 ||
      h < 15 ||
      h > 400
    ) {
      return `Geçersiz kart boyutu "${parts.slice(1).join(' ')}". /board genişlik ve yükseklik değerleri 15–400 mm aralığında olmalıdır.`;
    }
  } else if (cmd === 'load') {
    const id = (parts[1] ?? '').toLowerCase();
    if (!VALID_PROTOTYPE_IDS.has(id)) {
      return `Bilinmeyen prototip kimliği "${parts[1] ?? ''}". Geçerli prototipler: ${Array.from(VALID_PROTOTYPE_IDS).join(', ')}.`;
    }
  } else if (!parseLocalSlashCommand(trimmed)) {
    return `Tanınmayan veya eksik parametreli yerel komut: "${trimmed}". Kullanılabilir: /eco, /autoroute, /autodesign, /stackup <2|4|6|8>, /board <w> <h>, /pour <on|off>, /add <id> [val], /set <ref> <val>, /load <id>.`;
  }
  return null;
}

