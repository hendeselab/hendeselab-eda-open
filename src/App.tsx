/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Cpu,
  CircuitBoard,
  Activity,
  Factory,
  BookOpen,
  Undo2,
  Redo2,
  Play,
  Sun,
  Moon,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  FolderKanban,
  FileSpreadsheet,
  Plus,
  Search,
  LayoutGrid,
  Palette,
  HelpCircle,
  Globe,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Settings,
  ListTree,
  Maximize2,
  MessageSquareWarning,
  Minimize2,
  SlidersHorizontal,
  Layers,
  Save,
} from 'lucide-react';
import type {
  ComponentDefinition,
  CopperLayer,
  CustomLibraryPack,
  DesignRule,
  FootprintDefinition,
  PcbBoard,
  PcbTrack,
  PcbVia,
  ProjectGraph,
  RuleIssue,
  SchematicAnnotation,
  SchematicComponent,
  SchematicPreferences,
  SchematicSheet,
  SchematicTool,
  SchematicWire,
  WorkspaceGroup,
  WorkspaceTab,
} from './core/types';
import {
  loadCustomLibrariesFromStorage,
  sanitizeLibraryId,
  saveCustomLibrariesToStorage,
} from './core/libraryRegistry';
import {
  create50MhzRfFilterProject,
  createMcuControlBoardProject,
  createRcReferenceProject,
  createRlcMvpProject,
  DEFAULT_SHEET_ID,
  getActiveSheet,
  getComponentDef,
  getItemSheetId,
  getProjectSheets,
  mmToNm,
  nmToMm,
  STACKUP_PRESETS,
} from './core/library';
import {
  extractNets,
  recommendAcSweepBounds,
  runAcSimulation,
  runTransientSimulation,
} from './core/math';
import {
  addProjectToWorkspace,
  annotateSchematic,
  applyEcoToProject,
  backAnnotateFromPcb,
  cloneComponentWithOffset,
  computeEcoDiff,
  createBlankMultiSheetProject,
  createMultiProjectWorkspace,
  exportSheetCopyJson,
  findAndReplaceInSchematic,
  findNextFreeSchematicSlot,
  generateBomCsv,
  importSheetIntoProject,
  parseProjectJson,
  removeProjectFromWorkspace,
  runDrc,
  runErc,
  serializeProject,
  switchActiveProjectInWorkspace,
  updateProjectInWorkspace,
} from './core/edaRules';
import { computeTargetFingerprint } from './core/services';
import { autoRouteProject, insertDesignBlockIntoProject } from './core/pcbCadTools';
import { getPrototypeById, type PrototypeId } from './core/circuitPrototypes';
import {
  applyAiActionsToProject,
  DEFAULT_AI_CONTROL_SETTINGS,
  runAutonomousBoardDesign,
  type AiControlSettings,
  type EdaAiAction,
} from './core/aiCommandEngine';
import {
  SUPPORTED_LANGUAGES,
  isSupportedLanguage,
  pickLocale,
  t,
  type Language,
} from './core/i18n';
import {
  applyThemeToDocument,
  loadThemeConfigFromStorage,
  resolveThemeTokens,
  saveThemeConfigToStorage,
  type UserThemeConfig,
} from './core/themes';
import architectureDoc from '../ARCHITECTURE.md?raw';
import { HendeseLogo } from './components/HendeseLogo';
import { HomeWorkspace } from './components/HomeWorkspace';
import { DesignStudioHub } from './components/DesignStudioHub';
import { AnalysisStudioHub } from './components/AnalysisStudioHub';
import { UserGuideStudio } from './components/UserGuideStudio';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import { AiCommandStudio } from './components/AiCommandStudio';
import { PrototypeGalleryModal } from './components/PrototypeGalleryModal';
import { SchematicStudio } from './components/SchematicStudio';
import {
  SchematicMenuBar,
  type MenuId,
  type SchematicDialogId,
  type SchematicMenuActions,
} from './components/SchematicMenuBar';
import { SchematicDialogs } from './components/SchematicDialogs';
import { type BoardTool, PcbStudio } from './components/PcbStudio';
import { SimulationStudio } from './components/SimulationStudio';
import { RfStudio } from './components/RfStudio';
import { ManufacturingStudio } from './components/ManufacturingStudio';
import { LibraryProjectStudio } from './components/LibraryProjectStudio';
import { InspectorPanel } from './components/InspectorPanel';
import { NavigatorPanel, ProjectsPanel } from './components/layout/ProjectPanels';
import { NetCard } from './components/layout/NetCard';
import { PanelsMenu } from './components/layout/PanelsMenu';
import type { ApplyNetRename } from './components/NetNameEditor';
import { announceNetRename } from './components/pcb/pcbView';
import { type PanelDef, WorkspaceFrame } from './components/layout/WorkspaceFrame';
import { useWorkspaceLayout } from './components/layout/useWorkspaceLayout';
import { type PanelId, type RailMode, presetLayout, toggleSide } from './core/workspaceLayout';
import { type SchItemKey, allSchItems, deleteSchItems, duplicateSchItems, rotateSchItems90 } from './core/schematicSelection';
import { BottomDock, DockTabs, type DockTab } from './components/BottomDock';
import { getPcbAnalysis } from './core/pcbAnalysis';
import { useSettledProject } from './hooks/useSettledProject';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { CloseProjectDialog, NewProjectDialog, OpenProjectDialog } from './components/ProjectDialogs';
import { useProjectFiles } from './hooks/useProjectFiles';
import { type NewProjectOptions, createEmptyProject } from './core/newProject';
import { cleanProjectName, freeName, projectFileName, projectFingerprint } from './core/projectFiles';
import { type StoredFile, desktopApi, projectStore } from './platform/projectStore';

const LEGACY_STORAGE_KEY = 'hendeselab_eda_project_v1';
/** Undo steps kept; snapshots share unchanged parts, so depth costs little memory */
const UNDO_LIMIT = 200;
const WORKSPACE_STORAGE_KEY = 'hendeselab_eda_workspace_v2';
const LANG_STORAGE_KEY = 'hendeselab_eda_lang_v1';
const AI_CONTROL_STORAGE_KEY = 'hendeselab_ai_control_v1';

function loadInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (isSupportedLanguage(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'tr';
}

function loadInitialAiControl(): AiControlSettings {
  try {
    const raw = localStorage.getItem(AI_CONTROL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiControlSettings>;
      return {
        allowAutonomousControl: Boolean(parsed.allowAutonomousControl),
        autoEcoSync: parsed.autoEcoSync ?? DEFAULT_AI_CONTROL_SETTINGS.autoEcoSync,
        autoPlaceAndRoute:
          parsed.autoPlaceAndRoute ?? DEFAULT_AI_CONTROL_SETTINGS.autoPlaceAndRoute,
        autoGndPourAndDfm:
          parsed.autoGndPourAndDfm ?? DEFAULT_AI_CONTROL_SETTINGS.autoGndPourAndDfm,
        autoOpenPcbOnComplete:
          parsed.autoOpenPcbOnComplete ?? DEFAULT_AI_CONTROL_SETTINGS.autoOpenPcbOnComplete,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_AI_CONTROL_SETTINGS;
}

function loadInitialWorkspace(): WorkspaceGroup {
  try {
    const savedWs = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (savedWs) {
      const parsed = JSON.parse(savedWs) as Partial<WorkspaceGroup>;
      if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const validProjects = parsed.projects.filter(
          (p): p is ProjectGraph => Boolean(p && p.uuid && Array.isArray(p.components) && p.pcb)
        );
        if (validProjects.length > 0) {
          const activeId = validProjects.some((p) => p.uuid === parsed.activeProjectId)
            ? (parsed.activeProjectId as string)
            : validProjects[0].uuid;
          return {
            version: 1,
            name: parsed.name || 'ProjectGroup_1.hldwrk',
            activeProjectId: activeId,
            projects: validProjects,
          };
        }
      }
    }

    // Backwards-compatible migration from single-project storage
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const { project } = parseProjectJson(legacy, createRcReferenceProject);
      const second = createRlcMvpProject();
      return createMultiProjectWorkspace(
        project.uuid === second.uuid
          ? [project, { ...second, uuid: `${second.uuid}-2` }]
          : [project, second]
      );
    }
  } catch {
    // Fallback cleanly to dual-project starter workspace
  }
  return createMultiProjectWorkspace([createRcReferenceProject(), createRlcMvpProject()]);
}

function getInitialTab(): WorkspaceTab {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'schematic';
  } catch {
    // Ignore URL errors
  }
  return 'home';
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceGroup>(loadInitialWorkspace);
  const [customLibraries, setCustomLibraries] = useState<CustomLibraryPack[]>(
    loadCustomLibrariesFromStorage
  );
  const [libraryRevision, setLibraryRevision] = useState<number>(0);
  const [lang, setLang] = useState<Language>(loadInitialLanguage);
  const [past, setPast] = useState<ProjectGraph[]>([]);
  const [future, setFuture] = useState<ProjectGraph[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(getInitialTab);
  const [lastHardwareTab, setLastHardwareTab] = useState<'schematic' | 'pcb'>('schematic');
  const [openImpedanceSignal, setOpenImpedanceSignal] = useState<number>(0);
  const [selectedUuid, setSelectedUuid] = useState<string | null>('cmp-r1');
  const [highlightedNet, setHighlightedNet] = useState<string | null>(null);
  /** Net of the wire or copper selected in the open editor */
  const [pickedNet, setPickedNet] = useState<string | null>(null);
  const [themeConfig, setThemeConfig] = useState<UserThemeConfig>(loadThemeConfigFromStorage);
  const [aiControl, setAiControl] = useState<AiControlSettings>(loadInitialAiControl);
  const [themeModalOpen, setThemeModalOpen] = useState<boolean>(false);
  const [prototypeModalOpen, setPrototypeModalOpen] = useState<boolean>(false);
  const [pendingCloseProjectId, setPendingCloseProjectId] = useState<string | null>(null);
  const [closingBusy, setClosingBusy] = useState<boolean>(false);
  const [newProjectOpen, setNewProjectOpen] = useState<boolean>(false);
  const [openProjectOpen, setOpenProjectOpen] = useState<boolean>(false);
  const [langMenuOpen, setLangMenuOpen] = useState<boolean>(false);
  const [hubSidebarOpen, setHubSidebarOpen] = useState<boolean>(false);
  const layoutApi = useWorkspaceLayout();
  const [dockTab, setDockTab] = useState<DockTab>('rules');
  const { reveal: revealPanel, setFocus, setPanelsHidden } = layoutApi;
  // Panels whose content comes from inside the PCB editor
  const [viewSlot, setViewSlot] = useState<HTMLElement | null>(null);
  const [propertiesSlot, setPropertiesSlot] = useState<HTMLElement | null>(null);
  const isDark = useMemo(() => resolveThemeTokens(themeConfig).isDark, [themeConfig]);
  const [cursorInfo, setCursorInfo] = useState<string>('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [activeDialog, setActiveDialog] = useState<SchematicDialogId>(null);
  const [findDialogMode, setFindDialogMode] = useState<'find' | 'replace'>('find');
  const [schematicTool, setSchematicTool] = useState<SchematicTool>('select');
  const [schematicPrefs, setSchematicPrefs] = useState<SchematicPreferences>({
    showGrid: true,
    showCrosshair: false,
    unit: 'mm',
    gridStepMm: 1.27,
    wireMode: 'ortho',
    fontScale: 1,
    showHopOver: true,
  });
  const [zoomSignal, setZoomSignal] = useState<{
    action: 'in' | 'out' | 'fit';
    seq: number;
  } | null>(null);
  const [clipboardComp, setClipboardComp] = useState<SchematicComponent | null>(null);
  /** Mixed selection of the schematic (more than one item, not only wires) */
  const [schGroup, setSchGroup] = useState<SchItemKey[]>([]);
  const [schClipboard, setSchClipboard] = useState<{ keys: SchItemKey[]; from: ProjectGraph } | null>(null);
  const [simTrigger, setSimTrigger] = useState<number>(0);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);
  const svgExportRef = useRef<(() => string | null) | null>(null);

  const project = useMemo(
    () =>
      workspace.projects.find((p) => p.uuid === workspace.activeProjectId) ??
      workspace.projects[0],
    [workspace]
  );

  // Track last visited hardware view so unified Sch+PCB button resumes seamlessly
  useEffect(() => {
    if (activeTab === 'schematic' || activeTab === 'pcb') {
      setLastHardwareTab(activeTab);
    }
  }, [activeTab]);

  const setProject = useCallback(
    (updater: ProjectGraph | ((prev: ProjectGraph) => ProjectGraph)) => {
      setWorkspace((ws) => {
        const current =
          ws.projects.find((p) => p.uuid === ws.activeProjectId) ?? ws.projects[0];
        const next = typeof updater === 'function' ? updater(current) : updater;
        if (next === current) return ws;
        return updateProjectInWorkspace(ws, current.uuid, () => next);
      });
    },
    []
  );

  const notify = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const handleToggleQuickTheme = useCallback(() => {
    setThemeConfig((prev) => ({
      ...prev,
      presetId: resolveThemeTokens(prev).isDark ? 'arctic-light' : 'cyber-navy',
      customAccentPrimary: null,
      customAccentSecondary: null,
    }));
  }, []);

  // Apply multi-theme tokens and persist selection
  useEffect(() => {
    applyThemeToDocument(themeConfig);
    saveThemeConfigToStorage(themeConfig);
  }, [themeConfig]);

  // Persist language choice and reflect on <html lang="...">
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  // Persist AI control permission settings
  useEffect(() => {
    try {
      localStorage.setItem(AI_CONTROL_STORAGE_KEY, JSON.stringify(aiControl));
    } catch {
      // Ignore storage errors
    }
  }, [aiControl]);

  const handleUpdateAiControl = useCallback((patch: Partial<AiControlSettings>) => {
    setAiControl((prev) => ({ ...prev, ...patch }));
  }, []);

  // Auto-save full multi-project workspace to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Ignore storage quota errors
    }
  }, [workspace]);

  const commitProject = useCallback(
    (updater: (prev: ProjectGraph) => ProjectGraph) => {
      const next = updater(project);
      if (next === project) return;
      setPast((p) => [...p.slice(1 - UNDO_LIMIT), project]);
      setFuture([]);
      setWorkspace((ws) => updateProjectInWorkspace(ws, project.uuid, () => next));
    },
    [project]
  );

  const handleSwitchProject = useCallback(
    (projectId: string) => {
      setWorkspace((ws) => switchActiveProjectInWorkspace(ws, projectId));
      const target = workspace.projects.find((p) => p.uuid === projectId);
      setPast([]);
      setFuture([]);
      setHighlightedNet(null);
      setSelectedUuid(target?.components[0]?.uuid ?? null);
    },
    [workspace.projects]
  );

  const files = useProjectFiles(
    workspace.projects,
    useCallback((tr: string, en: string) => notify(lang === 'tr' ? tr : en), [lang, notify])
  );
  const resetEditing = useCallback((first: ProjectGraph | undefined) => {
    setPast([]);
    setFuture([]);
    setHighlightedNet(null);
    setSelectedUuid(first?.components[0]?.uuid ?? null);
  }, []);

  /** Puts a project next to the open ones and shows it */
  const showProject = useCallback(
    (p: ProjectGraph) => {
      setWorkspace((ws) => addProjectToWorkspace(ws, p));
      resetEditing(p);
    },
    [resetEditing]
  );

  const handleCreateProject = useCallback(
    async ({ multiSheet, ...options }: NewProjectOptions & { multiSheet: boolean }) => {
      let made = createEmptyProject(options);
      if (multiSheet) {
        const sheets = createBlankMultiSheetProject(options.name);
        made = {
          ...sheets,
          uuid: made.uuid,
          description: '',
          sheets: sheets.sheets?.map((q) => ({ ...q, company: options.company ?? '' })),
          pcb: made.pcb,
        };
      }
      setNewProjectOpen(false);
      showProject(made);
      setActiveTab('schematic');
      // With a default folder the project has its file from the start
      if (files.folder?.ready) await files.save(made);
    },
    [files, showProject]
  );

  const handleCloseProject = useCallback(
    (projectId: string) => {
      files.forget(projectId);
      setWorkspace((ws) => {
        if (ws.projects.length > 1) return removeProjectFromWorkspace(ws, projectId);
        // The editors always need a project to show
        const empty = createEmptyProject({ name: lang === 'tr' ? 'Yeni Proje' : 'New Project', sheetSize: 'A4', boardWidthMm: 80, boardHeightMm: 50, layers: 2 });
        return createMultiProjectWorkspace([empty]);
      });
      if (workspace.projects.length <= 1) setActiveTab('home');
      if (projectId === workspace.activeProjectId) resetEditing(workspace.projects.find((p) => p.uuid !== projectId));
      setPendingCloseProjectId(null);
    },
    [files, lang, resetEditing, workspace.activeProjectId, workspace.projects]
  );

  const handleRequestCloseProject = useCallback(
    (projectId: string) => {
      const target = workspace.projects.find((p) => p.uuid === projectId);
      if (!target) return;
      if (files.stateOf(target) === 'saved') handleCloseProject(projectId);
      else setPendingCloseProjectId(projectId);
    },
    [files, handleCloseProject, workspace.projects]
  );

  const handleAddTemplateProject = useCallback(
    (kind: PrototypeId | 'blank', openTab?: 'pcb' | 'schematic') => {
      if (kind === 'blank') {
        setNewProjectOpen(true);
        return;
      }
      const protoSpec = getPrototypeById(kind);
      const base =
        protoSpec
          ? protoSpec.createProject()
          : kind === 'rlc'
          ? createRlcMvpProject()
          : kind === 'rf50'
          ? create50MhzRfFilterProject()
          : kind === 'mcu'
          ? createMcuControlBoardProject()
          : createRcReferenceProject();
      const uniqueName = freeName(base.name, workspace.projects.map((p) => p.name));
      const stamped: ProjectGraph = {
        ...base,
        uuid: `${base.uuid}-${Date.now()}`,
        name: uniqueName,
      };
      setWorkspace((ws) => addProjectToWorkspace(ws, stamped));
      setPast([]);
      setFuture([]);
      setHighlightedNet(null);
      setSelectedUuid(stamped.components[0]?.uuid ?? null);
      if (openTab) {
        setActiveTab(openTab);
      }
      notify(
        lang !== 'tr'
          ? `Opened project in workspace: ${stamped.name}`
          : `Çalışma grubuna proje eklendi: ${stamped.name}`
      );
    },
    [lang, notify, workspace.projects]
  );

  const handleExecuteAiActions = useCallback(
    (actions: EdaAiAction[]): { logs: string[]; requestedTab?: WorkspaceTab } => {
      const result = applyAiActionsToProject(project, actions, aiControl);
      const hasProtoLoad = actions.some((a) => a.type === 'load_prototype');
      if (hasProtoLoad) {
        const uniqueName = workspace.projects.some((p) => p.name === result.project.name)
          ? `${result.project.name}_${workspace.projects.length + 1}`
          : result.project.name;
        const stamped: ProjectGraph = {
          ...result.project,
          name: uniqueName,
        };
        setWorkspace((ws) => addProjectToWorkspace(ws, stamped));
        setPast([]);
        setFuture([]);
        setHighlightedNet(null);
        setSelectedUuid(stamped.components[0]?.uuid ?? null);
      } else if (result.project !== project) {
        commitProject(() => result.project);
      }
      if (result.requestedTab) {
        setActiveTab(result.requestedTab);
      }
      if (result.logs.length > 0) {
        notify(result.logs[result.logs.length - 1]);
      }
      return { logs: result.logs, requestedTab: result.requestedTab };
    },
    [aiControl, commitProject, notify, project, workspace.projects]
  );

  const handleRunAutoDesign = useCallback((): string[] => {
    const res = runAutonomousBoardDesign(project, {
      enforceDfm: aiControl.autoGndPourAndDfm,
      gndPour: aiControl.autoGndPourAndDfm,
    });
    commitProject(() => res.project);
    if (aiControl.autoOpenPcbOnComplete) {
      setActiveTab('pcb');
    }
    notify(
      pickLocale(lang, {
        tr: `Otomatik tasarım tamamlandı · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} yol)`,
        en: `Auto-design completed · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} routed)`,
        de: `Auto-Design fertig · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} geroutet)`,
        fr: `Auto-Design terminé · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} routées)`,
        es: `Auto-Diseño listo · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} ruteadas)`,
        it: `Auto-Progetto completato · DFM: ${res.dfmScore}/100 (${res.routedConnections}/${res.totalAttempted} piste)`,
      })
    );
    return res.logs;
  }, [aiControl.autoGndPourAndDfm, aiControl.autoOpenPcbOnComplete, commitProject, lang, notify, project]);

  const handleLaunchModule = useCallback(
    (tab: WorkspaceTab, options?: { openImpedance?: boolean }) => {
      setActiveTab(tab);
      if (options?.openImpedance) {
        setOpenImpedanceSignal((n) => n + 1);
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [project, ...f]);
    setProject(previous);
  }, [past, project, setProject]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, project]);
    setProject(next);
  }, [future, project, setProject]);

  // Derived deterministic engineering analyses (recompute when custom libraries change)
  const nets = useMemo(() => {
    void libraryRevision;
    return extractNets(project);
  }, [project, libraryRevision]);
  // Rule checks and simulations run when editing pauses, never while a part is being dragged
  const analysedProject = useSettledProject(project);
  const ercIssues = useMemo(() => {
    void libraryRevision;
    return runErc(analysedProject);
  }, [analysedProject, libraryRevision]);
  const drcIssues = useMemo(() => {
    void libraryRevision;
    return runDrc(analysedProject, getPcbAnalysis(analysedProject));
  }, [analysedProject, libraryRevision]);
  const ecoChanges = useMemo(() => {
    void libraryRevision;
    return computeEcoDiff(project);
  }, [project, libraryRevision]);

  const acResult = useMemo(() => {
    void libraryRevision;
    const bounds = recommendAcSweepBounds(analysedProject);
    return runAcSimulation(analysedProject, bounds);
    // simTrigger lets user explicitly re-run and refresh timestamp
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysedProject, simTrigger, libraryRevision]);

  const tranResult = useMemo(() => {
    void libraryRevision;
    return runTransientSimulation(analysedProject);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysedProject, simTrigger, libraryRevision]);

  // Utility file download helper (no window.open / alert)
  const handleDownloadText = useCallback((filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const handleDownloadBytes = useCallback(
    (filename: string, bytes: Uint8Array, mimeType = 'application/octet-stream') => {
      const ab = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(ab).set(bytes);
      const blob = new Blob([ab], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    []
  );

  const updateCustomLibraries = useCallback(
    (updater: (prev: CustomLibraryPack[]) => CustomLibraryPack[]) => {
      setCustomLibraries((prev) => {
        const next = updater(prev);
        saveCustomLibrariesToStorage(next);
        return next;
      });
      setLibraryRevision((r) => r + 1);
    },
    []
  );

  const handleAddLibraryPack = useCallback(
    (pack: CustomLibraryPack) => {
      updateCustomLibraries((prev) => [pack, ...prev.filter((p) => p.id !== pack.id)]);
      setStatusNotice(
        `Kütüphane eklendi: ${pack.name} (${pack.components.length} sembol, ${pack.footprints.length} PCB ayak kalıbı).`
      );
    },
    [updateCustomLibraries]
  );

  const handleToggleLibraryPack = useCallback(
    (packId: string) => {
      updateCustomLibraries((prev) =>
        prev.map((p) => (p.id === packId ? { ...p, enabled: !p.enabled } : p))
      );
    },
    [updateCustomLibraries]
  );

  const handleDeleteLibraryPack = useCallback(
    (packId: string) => {
      updateCustomLibraries((prev) => prev.filter((p) => p.id !== packId));
      setStatusNotice('Özel kütüphane paketi kaldırıldı.');
    },
    [updateCustomLibraries]
  );

  const handleAddCustomComponent = useCallback(
    (packId: string, newPackName: string, comp: ComponentDefinition) => {
      const now = new Date().toISOString();
      updateCustomLibraries((prev) => {
        if (packId === '__new__' || !prev.some((p) => p.id === packId)) {
          const cleanName = newPackName.trim() || 'Kullanici_Kutuphanesi';
          const createdId = sanitizeLibraryId(`usrlib_${cleanName}_${Date.now().toString(36)}`);
          const createdPack: CustomLibraryPack = {
            id: createdId,
            name: cleanName,
            description: 'Kullanıcı tarafından oluşturulan özel şematik & PCB kütüphanesi.',
            author: 'User',
            version: '1.0.0',
            sourceFormat: 'custom',
            createdAt: now,
            enabled: true,
            components: [{ ...comp, libraryId: createdId }],
            footprints: [],
          };
          return [createdPack, ...prev];
        }
        return prev.map((p) =>
          p.id === packId
            ? {
                ...p,
                enabled: true,
                components: [{ ...comp, libraryId: packId }, ...p.components],
              }
            : p
        );
      });
      setStatusNotice(`Yeni bileşen kütüphaneye eklendi: ${comp.nameTr} (${comp.refPrefix}).`);
    },
    [updateCustomLibraries]
  );

  const handleAddCustomFootprint = useCallback(
    (packId: string, newPackName: string, fp: FootprintDefinition) => {
      const now = new Date().toISOString();
      updateCustomLibraries((prev) => {
        if (packId === '__new__' || !prev.some((p) => p.id === packId)) {
          const cleanName = newPackName.trim() || 'Kullanici_Footprintleri';
          const createdId = sanitizeLibraryId(`usrlib_${cleanName}_${Date.now().toString(36)}`);
          const createdPack: CustomLibraryPack = {
            id: createdId,
            name: cleanName,
            description: 'Kullanıcı tarafından oluşturulan özel PCB ayak kalıpları.',
            author: 'User',
            version: '1.0.0',
            sourceFormat: 'custom',
            createdAt: now,
            enabled: true,
            components: [],
            footprints: [{ ...fp, libraryId: createdId }],
          };
          return [createdPack, ...prev];
        }
        return prev.map((p) =>
          p.id === packId
            ? {
                ...p,
                enabled: true,
                footprints: [
                  { ...fp, libraryId: packId },
                  ...p.footprints.filter((f) => f.id !== fp.id),
                ],
              }
            : p
        );
      });
      setStatusNotice(`Yeni PCB ayak kalıbı eklendi: ${fp.id} (${fp.pads.length} pad).`);
    },
    [updateCustomLibraries]
  );

  // Component CRUD handlers (stamps active schematic sheet)
  const handleAddComponent = useCallback(
    (definitionId: string) => {
      const def = getComponentDef(definitionId);
      const activeSheet = getActiveSheet(project);
      const existingNums = project.components
        .filter((c) => c.refdes.startsWith(def.refPrefix))
        .map((c) => Number.parseInt(c.refdes.slice(def.refPrefix.length), 10))
        .filter((n) => Number.isFinite(n));
      const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
      const refdes = `${def.refPrefix}${nextNum}`;
      const freeSlot = findNextFreeSchematicSlot(project.components, activeSheet.id);
      const newComp: SchematicComponent = {
        uuid: `cmp-${definitionId}-${Date.now()}`,
        refdes,
        definitionId,
        value: def.defaultValue,
        x: freeSlot.x,
        y: freeSlot.y,
        rotation: 0,
        role: def.defaultRole,
        footprintId: def.footprintId,
        mpn: def.mpn,
        sheetId: activeSheet.id,
      };
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        updatedAt: new Date().toISOString(),
        components: [...prev.components, newComp],
        auditLog: [
          {
            id: `aud-add-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: 'Bileşen Eklendi',
            module: 'Circuit',
            detail: `${refdes} (${def.nameTr}, ${newComp.role}) → ${activeSheet.name} sayfasına yerleştirildi.`,
          },
          ...prev.auditLog,
        ],
      }));
      setSelectedUuid(newComp.uuid);
      setActiveTab('schematic');
    },
    [commitProject, project]
  );

  /** Drag preview: shown at once, enters the history when the button is released */
  const handleLiveSchematic = useCallback((items: Pick<ProjectGraph, 'components' | 'wires' | 'annotations'>) => {
    setProject((prev) => ({ ...prev, components: items.components, wires: items.wires, annotations: items.annotations }));
  }, []);

  const handleEditSchematic = useCallback(
    (update: (p: ProjectGraph) => ProjectGraph, action: string, detail: string) => {
      commitProject((prev) => {
        const next = update(prev);
        if (next === prev) return prev;
        return {
          ...next,
          revision: prev.revision + 1,
          auditLog: [
            { id: `aud-sch-${Date.now()}`, timestamp: new Date().toISOString(), action, module: 'Circuit', detail },
            ...prev.auditLog,
          ],
        };
      });
    },
    [commitProject]
  );

  const handleRenameNet = useCallback<ApplyNetRename>(
    (next, from, to) => {
      handleEditSchematic(() => next, 'Ağ Adı Değişti', `${from || '—'} → ${to || '—'}`);
      setHighlightedNet((n) => (n === from ? to || null : n));
      if (from) announceNetRename(from, to);
    },
    [handleEditSchematic]
  );

  const deleteSchGroup = useCallback(() => {
    handleEditSchematic((p) => deleteSchItems(p, schGroup), 'Seçim Silindi', `${schGroup.length} öğe`);
    setSchGroup([]);
  }, [handleEditSchematic, schGroup]);

  const rotateSchGroup = useCallback(
    () => handleEditSchematic((p) => rotateSchItems90(p, schGroup), 'Seçim Döndürüldü', `${schGroup.length} öğe 90°`),
    [handleEditSchematic, schGroup]
  );

  // Selecting a part anywhere (tree, PCB, search) ends the group selection
  useEffect(() => {
    if (selectedUuid) setSchGroup([]);
  }, [selectedUuid]);

  const handleCommitDragSnapshot = useCallback((beforeSnapshot: ProjectGraph) => {
    setPast((p) => [...p.slice(1 - UNDO_LIMIT), beforeSnapshot]);
    setFuture([]);
    setProject((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleRotateComponent = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        components: prev.components.map((c) =>
          c.uuid === uuid
            ? { ...c, rotation: (((c.rotation + 90) % 360) as 0 | 90 | 180 | 270) }
            : c
        ),
      }));
    },
    [commitProject]
  );

  const handleMirrorComponent = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        components: prev.components.map((c) =>
          c.uuid === uuid ? { ...c, mirrored: !c.mirrored } : c
        ),
      }));
    },
    [commitProject]
  );

  const handleUpdateSheet = useCallback(
    (patch: Partial<SchematicSheet>) => {
      commitProject((prev) => {
        const sheets = getProjectSheets(prev);
        const active = getActiveSheet(prev);
        const updatedSheets = sheets.map((s) =>
          s.id === active.id ? { ...s, ...patch } : s
        );
        const updatedActive = updatedSheets.find((s) => s.id === active.id) ?? updatedSheets[0];
        return {
          ...prev,
          revision: prev.revision + 1,
          sheets: updatedSheets,
          activeSheetId: updatedActive.id,
          sheet: {
            size: updatedActive.size,
            orientation: updatedActive.orientation,
            company: updatedActive.company,
            date: updatedActive.date,
          },
        };
      });
    },
    [commitProject]
  );

  const handleSelectSheet = useCallback((sheetId: string) => {
    setProject((prev) => {
      const sheets = getProjectSheets(prev);
      const target = sheets.find((s) => s.id === sheetId);
      if (!target) return prev;
      return {
        ...prev,
        sheets,
        activeSheetId: target.id,
        sheet: {
          size: target.size,
          orientation: target.orientation,
          company: target.company,
          date: target.date,
        },
      };
    });
  }, []);

  const handleAddSheet = useCallback(() => {
    commitProject((prev) => {
      const sheets = getProjectSheets(prev);
      const active = getActiveSheet(prev);
      const nextNum = sheets.length + 1;
      const newSheet: SchematicSheet = {
        id: `sheet-${Date.now()}`,
        name: `Sayfa ${nextNum}`,
        size: active.size,
        orientation: active.orientation,
        company: active.company,
        date: active.date,
      };
      return {
        ...prev,
        revision: prev.revision + 1,
        sheets: [...sheets, newSheet],
        activeSheetId: newSheet.id,
        sheet: {
          size: newSheet.size,
          orientation: newSheet.orientation,
          company: newSheet.company,
          date: newSheet.date,
        },
        auditLog: [
          {
            id: `aud-sheet-add-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: 'Şematik Sayfası Eklendi',
            module: 'Circuit',
            detail: `${newSheet.name} (${newSheet.size}) eklendi.`,
          },
          ...prev.auditLog,
        ],
      };
    });
    setSelectedUuid(null);
  }, [commitProject]);

  const handleRenameSheet = useCallback(
    (sheetId: string, name: string) => {
      commitProject((prev) => {
        const sheets = getProjectSheets(prev);
        return {
          ...prev,
          revision: prev.revision + 1,
          sheets: sheets.map((s) => (s.id === sheetId ? { ...s, name } : s)),
        };
      });
    },
    [commitProject]
  );

  const handleDeleteSheet = useCallback(
    (sheetId: string) => {
      commitProject((prev) => {
        const sheets = getProjectSheets(prev);
        if (sheets.length <= 1) return prev;
        const remaining = sheets.filter((s) => s.id !== sheetId);
        const nextActive =
          prev.activeSheetId === sheetId ? remaining[0] : getActiveSheet(prev);
        return {
          ...prev,
          revision: prev.revision + 1,
          sheets: remaining,
          activeSheetId: nextActive.id,
          sheet: {
            size: nextActive.size,
            orientation: nextActive.orientation,
            company: nextActive.company,
            date: nextActive.date,
          },
          components: prev.components.filter(
            (c) => getItemSheetId(c, DEFAULT_SHEET_ID) !== sheetId
          ),
          wires: prev.wires.filter(
            (w) => getItemSheetId(w, DEFAULT_SHEET_ID) !== sheetId
          ),
        };
      });
      setSelectedUuid(null);
    },
    [commitProject]
  );

  const handleDeleteComponent = useCallback(
    (uuid: string) => {
      commitProject((prev) => {
        const target = prev.components.find((c) => c.uuid === uuid);
        if (!target) return prev;
        return {
          ...prev,
          revision: prev.revision + 1,
          components: prev.components.filter((c) => c.uuid !== uuid),
          auditLog: [
            {
              id: `aud-del-${Date.now()}`,
              timestamp: new Date().toISOString(),
              action: 'Bileşen Silindi',
              module: 'Circuit',
              detail: `${target.refdes} şematikten kaldırıldı.`,
            },
            ...prev.auditLog,
          ],
        };
      });
      setSelectedUuid((cur) => (cur === uuid ? null : cur));
    },
    [commitProject]
  );

  const handleUpdateComponent = useCallback(
    (
      uuid: string,
      patch: Partial<{
        refdes: string;
        value: string;
        role: 'physical' | 'simulation-only';
        footprintId: string | null;
        mpn: string;
        definitionId: string;
      }>
    ) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        updatedAt: new Date().toISOString(),
        components: prev.components.map((c) => (c.uuid === uuid ? { ...c, ...patch } : c)),
        auditLog: [
          {
            id: `aud-upd-${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: 'Parametre Güncellendi',
            module: 'Circuit',
            detail: `${uuid}: ${Object.entries(patch)
              .map(([k, v]) => `${k}=${v}`)
              .join(', ')}`,
          },
          ...prev.auditLog.slice(0, 49),
        ],
      }));
    },
    [commitProject]
  );

  const handleAddWire = useCallback(
    (wire: SchematicWire) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        wires: [
          ...prev.wires,
          { ...wire, sheetId: wire.sheetId ?? getActiveSheet(prev).id },
        ],
      }));
    },
    [commitProject]
  );

  const handleDeleteWire = useCallback(
    (wireUuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        wires: prev.wires.filter((w) => w.uuid !== wireUuid),
      }));
    },
    [commitProject]
  );

  // Schematic Annotations (Labels, Global Labels, No-Connects, Junctions, Buses, Graphics)
  const handleAddAnnotation = useCallback(
    (ann: SchematicAnnotation) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        annotations: [
          ...(prev.annotations ?? []),
          { ...ann, sheetId: ann.sheetId ?? getActiveSheet(prev).id },
        ],
      }));
    },
    [commitProject]
  );

  const handleUpdateAnnotation = useCallback(
    (uuid: string, patch: Partial<SchematicAnnotation>) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        annotations: (prev.annotations ?? []).map((a) =>
          a.uuid === uuid ? { ...a, ...patch } : a
        ),
      }));
    },
    [commitProject]
  );

  const handleDeleteAnnotation = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        annotations: (prev.annotations ?? []).filter((a) => a.uuid !== uuid),
      }));
    },
    [commitProject]
  );

  const handleReorderSheets = useCallback(
    (reordered: SchematicSheet[]) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        sheets: reordered,
      }));
    },
    [commitProject]
  );

  // PCB handlers
  const handleApplyEco = useCallback(
    (selectedComponentUuids?: string[]) => {
      commitProject((prev) => applyEcoToProject(prev, selectedComponentUuids));
    },
    [commitProject]
  );

  const handleToggleLockFootprint = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((f) =>
            f.uuid === uuid ? { ...f, locked: !f.locked } : f
          ),
        },
      }));
    },
    [commitProject]
  );

  const handleUpdateRules = useCallback(
    (rules: DesignRule[]) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        rules,
      }));
    },
    [commitProject]
  );

  const handleSelectVariant = useCallback(
    (variantId: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        activeVariantId: variantId,
      }));
    },
    [commitProject]
  );

  const handleToggleComponentDnp = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        components: prev.components.map((c) =>
          c.uuid === uuid ? { ...c, dnp: !c.dnp } : c
        ),
      }));
    },
    [commitProject]
  );

  const handleWaiveIssue = useCallback(
    (issue: RuleIssue) => {
      commitProject((prev) => {
        const fp = computeTargetFingerprint(prev, issue.targetUuid);
        const newWaiver = {
          id: `waiv-${Date.now()}`,
          ruleId: issue.ruleId,
          issueId: issue.id,
          targetUuid: issue.targetUuid,
          targetFingerprint: fp,
          reason: lang !== 'tr' ? 'Reviewed & accepted by engineer' : 'Mühendis onayı ile istisna',
          user: 'Engineer',
          revision: prev.revision,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          revision: prev.revision + 1,
          waivers: [...(prev.waivers ?? []), newWaiver],
          auditLog: [
            {
              id: `aud-waiv-${Date.now()}`,
              timestamp: new Date().toISOString(),
              action: 'Kural İstisnası Eklendi',
              module: issue.domain === 'DRC' ? 'PCB' : 'Circuit',
              detail: `${issue.ruleId} (${issue.location}) için mühendislik istisnası kaydedildi.`,
            },
            ...prev.auditLog,
          ],
        };
      });
      notify(
        lang !== 'tr'
          ? `Waiver recorded for ${issue.ruleId} (auto-invalidates if target changes)`
          : `${issue.ruleId} için istisna kaydedildi (hedef değişirse otomatik düşer)`
      );
    },
    [commitProject, lang, notify]
  );

  const handleRevokeWaiver = useCallback(
    (waiverId: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        waivers: (prev.waivers ?? []).filter((w) => w.id !== waiverId),
      }));
    },
    [commitProject]
  );

  const [focusIssue, setFocusIssue] = useState<{ issue: RuleIssue; seq: number } | null>(null);
  const handleCrossProbeIssue = useCallback(
    (issue: RuleIssue) => {
      setFocusIssue((prev) => ({ issue, seq: (prev?.seq ?? 0) + 1 }));
      if (issue.atGrid) handleSelectSheet(issue.atGrid.sheetId);
      if (issue.domain === 'DRC') {
        setActiveTab('pcb');
      } else {
        setActiveTab('schematic');
      }
      if (issue.targetUuid) {
        setSelectedUuid(issue.targetUuid);
        const comp = project.components.find((c) => c.uuid === issue.targetUuid);
        if (comp && issue.domain === 'ERC' && !issue.atGrid) {
          handleSelectSheet(getItemSheetId(comp, DEFAULT_SHEET_ID));
        }
      }
    },
    [handleSelectSheet, project.components]
  );

  const handleLivePcb = useCallback((pcb: PcbBoard) => {
    setProject((prev) => ({ ...prev, pcb }));
  }, []);

  const handleRotateFootprint = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((f) =>
            f.uuid === uuid
              ? { ...f, rotation: (((f.rotation + 90) % 360) as 0 | 90 | 180 | 270) }
              : f
          ),
        },
      }));
    },
    [commitProject]
  );

  const handleFlipFootprint = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((f) =>
            f.uuid === uuid
              ? { ...f, layer: f.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu' }
              : f
          ),
        },
      }));
    },
    [commitProject]
  );

  const handleUpdateFootprint = useCallback(
    (
      uuid: string,
      patch: Partial<{
        xNm: number;
        yNm: number;
        rotation: 0 | 90 | 180 | 270;
        layer: 'F.Cu' | 'B.Cu';
      }>
    ) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((f) =>
            f.uuid === uuid ? { ...f, ...patch } : f
          ),
        },
      }));
    },
    [commitProject]
  );

  const handleAddTrack = useCallback(
    (track: PcbTrack) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          tracks: [...prev.pcb.tracks, track],
        },
      }));
    },
    [commitProject]
  );

  const handleDeleteTrack = useCallback(
    (uuid: string) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          tracks: prev.pcb.tracks.filter((t) => t.uuid !== uuid),
        },
      }));
    },
    [commitProject]
  );

  const handleAddVia = useCallback(
    (via: PcbVia) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          vias: [...prev.pcb.vias, via],
        },
      }));
    },
    [commitProject]
  );

  const handleToggleGndPour = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      pcb: {
        ...prev.pcb,
        gndPourEnabled: !prev.pcb.gndPourEnabled,
        gndPourLayer: prev.pcb.gndPourLayer ?? 'B.Cu',
      },
    }));
  }, [commitProject]);

  const handleUpdatePcbSettings = useCallback(
    (
      patch: Partial<{
        widthNm: number;
        heightNm: number;
        minTrackWidthNm: number;
        minClearanceNm: number;
        gndPourLayer: CopperLayer;
      }>
    ) => {
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          ...patch,
        },
      }));
    },
    [commitProject]
  );

  const handleAlignPcbHorizontal = useCallback(() => {
    commitProject((prev) => {
      const midYNm = Math.round(prev.pcb.heightNm / 2);
      return {
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((f) => ({ ...f, yNm: midYNm })),
        },
      };
    });
  }, [commitProject]);

  const handleAutoArrangePcb = useCallback(() => {
    commitProject((prev) => {
      const count = prev.pcb.footprints.length;
      if (count === 0) return prev;
      const boardW = nmToMm(prev.pcb.widthNm);
      const boardH = nmToMm(prev.pcb.heightNm);
      const marginX = Math.min(8, boardW * 0.16);
      const usableW = Math.max(10, boardW - marginX * 2);
      const stepX = count > 1 ? usableW / (count - 1) : 0;
      const midY = Number((boardH / 2).toFixed(2));
      return {
        ...prev,
        revision: prev.revision + 1,
        pcb: {
          ...prev.pcb,
          footprints: prev.pcb.footprints.map((fp, i) => ({
            ...fp,
            xNm: mmToNm(Number((marginX + i * stepX).toFixed(2))),
            yNm: mmToNm(midY),
          })),
        },
      };
    });
  }, [commitProject]);

  const handleChangeStackup = useCallback(
    (stackupName: string) => {
      const found = STACKUP_PRESETS.find((s) => s.name === stackupName);
      if (!found) return;
      commitProject((prev) => ({
        ...prev,
        revision: prev.revision + 1,
        pcb: { ...prev.pcb, stackup: found },
      }));
    },
    [commitProject]
  );

  const handleUpdatePcbBoard = useCallback(
    (updater: (pcb: PcbBoard) => PcbBoard, auditAction?: string, auditDetail?: string) => {
      commitProject((prev) => {
        const nextPcb = updater(prev.pcb);
        if (nextPcb === prev.pcb) return prev;
        return {
          ...prev,
          revision: prev.revision + 1,
          pcb: nextPcb,
          auditLog: auditAction
            ? [
                {
                  id: `aud-pcb-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  action: auditAction,
                  module: 'PCB',
                  detail: auditDetail ?? auditAction,
                },
                ...prev.auditLog,
              ]
            : prev.auditLog,
        };
      });
    },
    [commitProject]
  );

  const handleInsertDesignBlock = useCallback(
    (blockId: string) => {
      commitProject((prev) => {
        const cx = nmToMm(prev.pcb.widthNm) / 2;
        const cy = nmToMm(prev.pcb.heightNm) / 2;
        return insertDesignBlockIntoProject(prev, blockId, cx, cy);
      });
      notify(
        lang !== 'tr'
          ? `Inserted PCB Design Block (${blockId}) into active board.`
          : `PCB Tasarım Bloğu (${blockId}) aktif karta eklendi.`
      );
    },
    [commitProject, lang, notify]
  );

  /** Opens the text of a project file next to the projects that are already open */
  const openProjectText = useCallback(
    (raw: string, file?: StoredFile): { ok: boolean; message: string } => {
      try {
        const res = parseProjectJson(raw, createRcReferenceProject);
        const p = res.project;
        const here = workspace.projects.find((q) => q.uuid === p.uuid);
        if (here) {
          setWorkspace((ws) => switchActiveProjectInWorkspace(ws, p.uuid));
          if (projectFingerprint(here) !== projectFingerprint(p) && files.stateOf(here) !== 'saved') {
            resetEditing(here);
            return {
              ok: false,
              message:
                lang !== 'tr'
                  ? `"${here.name}" is already open with unsaved changes; the file was not loaded.`
                  : `"${here.name}" zaten açık ve kaydedilmemiş değişiklikleri var; dosyadaki sürüm yüklenmedi.`,
            };
          }
          setWorkspace((ws) => updateProjectInWorkspace(ws, p.uuid, () => p));
          resetEditing(p);
        } else showProject(p);
        if (file && !res.migratedFromLegacy) files.attach(p, file);
        return { ok: true, message: file ? (lang !== 'tr' ? `Opened: ${file.label}` : `Açıldı: ${file.label}`) : res.report };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : 'Bilinmeyen şema hatası.' };
      }
    },
    [files, lang, resetEditing, showProject, workspace.projects]
  );
  const handleImportProjectJson = useCallback((raw: string) => openProjectText(raw), [openProjectText]);

  const handleOpenFile = useCallback(
    async (ref?: string) => {
      try {
        const f = await projectStore().open(ref);
        if (!f) return;
        const res = openProjectText(f.json, f.ref && f.label ? { ref: f.ref, label: f.label } : undefined);
        notify(res.message);
        if (res.ok) {
          setOpenProjectOpen(false);
          setActiveTab((tab) => (tab === 'schematic' || tab === 'pcb' ? tab : 'schematic'));
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      }
    },
    [notify, openProjectText]
  );

  /** Back to what is in the file; undo brings the changes back */
  const handleRevertProject = useCallback(async () => {
    const record = files.records[project.uuid];
    if (!record || record.ref.startsWith('download:')) {
      notify(lang !== 'tr' ? 'This project has no saved file to go back to.' : 'Bu projenin geri dönülecek kayıtlı dosyası yok.');
      return;
    }
    try {
      const f = await projectStore().open(record.ref);
      if (!f) return;
      const saved = parseProjectJson(f.json, createRcReferenceProject).project;
      commitProject(() => ({ ...saved, uuid: project.uuid }));
      notify(lang !== 'tr' ? 'Back to the saved file (Ctrl+Z undoes this).' : 'Kayıtlı dosyaya dönüldü (Ctrl+Z ile geri alınır).');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    }
  }, [commitProject, files.records, lang, notify, project.uuid]);

  const selectedComponent = useMemo(
    () => project.components.find((c) => c.uuid === selectedUuid) ?? null,
    [project.components, selectedUuid]
  );

  // KiCad-Style Schematic Menu Actions (all 8 menus wired to real operations)
  const schSelection = useRef<SchItemKey[]>([]);
  /** Selection for the clipboard; a lone part keeps its own path, which can also paste with the same name */
  const copyKeys = () => {
    const keys = schSelection.current;
    return keys.length === 1 && keys[0].startsWith('comp:') ? [] : keys;
  };
  const [boardTool, setBoardTool] = useState<{ tool: BoardTool; seq: number } | null>(null);
  const menuActions: SchematicMenuActions = useMemo(
    () => ({
      onNewProject: () => setNewProjectOpen(true),
      onBoardTool: (tool) => {
        setActiveTab('pcb');
        setBoardTool((q) => ({ tool, seq: (q?.seq ?? 0) + 1 }));
      },
      onSaveProject: () => void files.save(project),
      onSaveProjectAs: () => void files.save(project, true),
      onExportProjectJson: () => handleDownloadText(projectFileName(project.name), serializeProject(project)),
      onCloseProject: () => handleRequestCloseProject(project.uuid),
      onChooseSaveFolder: () =>
        void files.chooseFolder().then((f) => {
          if (f) notify(lang !== 'tr' ? `Projects are saved to: ${f.label}` : `Projeler buraya kaydedilecek: ${f.label}`);
        }, (err: unknown) => notify(err instanceof Error ? err.message : String(err))),
      onSaveSheetCopy: () => {
        const active = getActiveSheet(project);
        handleDownloadText(
          `${project.name}_${active.name.replace(/\s+/g, '_')}.hleda-sheet.json`,
          exportSheetCopyJson(project, active.id)
        );
        notify(`Sayfa kopyası kaydedildi: ${active.name}`);
      },
      onRevertProject: () => void handleRevertProject(),
      onImportProjectFile: () => setOpenProjectOpen(true),
      onImportSheetFile: () => sheetInputRef.current?.click(),
      onExportSpiceNetlist: () => {
        handleDownloadText(`${project.name}.cir`, acResult.netlist);
        notify(`SPICE Netlist dışa aktarıldı: ${project.name}.cir`);
      },
      onExportBomCsv: () => {
        handleDownloadText(`${project.name}_BOM.csv`, generateBomCsv(project));
        notify(`BOM CSV dışa aktarıldı: ${project.name}_BOM.csv`);
      },
      onExportSvgPlot: () => {
        const svgStr = svgExportRef.current?.();
        if (svgStr) {
          const active = getActiveSheet(project);
          handleDownloadText(
            `${project.name}_${active.name.replace(/\s+/g, '_')}.svg`,
            svgStr
          );
          notify(`Vektör SVG çizdirildi: ${active.name}.svg`);
        } else {
          setActiveTab('schematic');
          notify('SVG çizdirmek için önce Şematik görünümüne geçildi.');
        }
      },
      onPrint: () => {
        window.print();
      },
      onLoadPreset: (preset) => {
        handleAddTemplateProject(preset);
      },
      onCloseSheetOrSelection: () => {
        setSelectedUuid(null);
        setSchGroup([]);
        setSchematicTool('select');
        setHighlightedNet(null);
      },

      // Edit
      onUndo: handleUndo,
      onRedo: handleRedo,
      onCut: () => {
        const keys = copyKeys();
        if (keys.length > 0) {
          setSchClipboard({ keys, from: project });
          handleEditSchematic((p) => deleteSchItems(p, keys), 'Seçim Silindi', `${keys.length} öğe`);
          setSchGroup([]);
          notify(`${keys.length} öğe kesildi`);
          return;
        }
        if (!selectedComponent) return;
        setSchClipboard(null);
        setClipboardComp(selectedComponent);
        handleDeleteComponent(selectedComponent.uuid);
        notify(`Kesildi: ${selectedComponent.refdes}`);
      },
      onCopy: () => {
        const keys = copyKeys();
        if (keys.length > 0) {
          setSchClipboard({ keys, from: project });
          notify(`${keys.length} öğe kopyalandı`);
          return;
        }
        if (!selectedComponent) return;
        setSchClipboard(null);
        setClipboardComp(selectedComponent);
        notify(`Kopyalandı: ${selectedComponent.refdes}`);
      },
      onDuplicate: () => {
        const keys = schSelection.current;
        if (keys.length === 0) return;
        const copy = duplicateSchItems(project, project, keys, getActiveSheet(project).id, 2, 2, Date.now().toString(36));
        handleEditSchematic(() => copy.project, 'Çoğaltıldı', `${copy.keys.length} öğe`);
        const only = copy.keys.length === 1 && copy.keys[0].startsWith('comp:') ? copy.keys[0].slice(5) : null;
        setSelectedUuid(only);
        setSchGroup(only ? [] : copy.keys);
      },
      onCopyAsText: () => {
        const txt = selectedComponent
          ? `${selectedComponent.refdes} | ${selectedComponent.value} | ${selectedComponent.footprintId ?? 'Sim-Only'} | MPN: ${selectedComponent.mpn}`
          : acResult.netlist;
        navigator.clipboard?.writeText(txt).catch(() => undefined);
        notify(
          selectedComponent
            ? `${selectedComponent.refdes} metin olarak panoya kopyalandı.`
            : 'Aktif SPICE Netlist panoya kopyalandı.'
        );
      },
      onPaste: (preserveRefdes = false) => {
        const active = getActiveSheet(project);
        if (schClipboard) {
          const copy = duplicateSchItems(project, schClipboard.from, schClipboard.keys, active.id, 2, 2, Date.now().toString(36));
          handleEditSchematic(() => copy.project, 'Yapıştırıldı', `${copy.keys.length} öğe`);
          // The next paste lands beside this one
          setSchClipboard({ keys: copy.keys, from: copy.project });
          setSelectedUuid(null);
          setSchGroup(copy.keys);
          setActiveTab('schematic');
          return;
        }
        if (!clipboardComp) return;
        const cloned = cloneComponentWithOffset(
          clipboardComp,
          project.components,
          active.id,
          preserveRefdes
        );
        commitProject((prev) => ({
          ...prev,
          revision: prev.revision + 1,
          components: [...prev.components, cloned],
        }));
        setSelectedUuid(cloned.uuid);
        setActiveTab('schematic');
        notify(`Yapıştırıldı: ${cloned.refdes}`);
      },
      onDeleteSelected: () => {
        if (schGroup.length > 0) deleteSchGroup();
        else if (selectedUuid) handleDeleteComponent(selectedUuid);
      },
      onSelectAll: () => {
        const keys = allSchItems(project, getActiveSheet(project).id);
        setSelectedUuid(null);
        setSchGroup(keys);
        notify(`Aktif sayfadaki ${keys.length} öğe seçildi.`);
      },
      onUnselectAll: () => {
        setSchGroup([]);
        setSelectedUuid(null);
        setHighlightedNet(null);
      },
      onRotateSelected: () => {
        if (schGroup.length > 0 && activeTab === 'schematic') return rotateSchGroup();
        if (!selectedUuid) return;
        if (activeTab === 'pcb') handleRotateFootprint(selectedUuid);
        else handleRotateComponent(selectedUuid);
      },
      onMirrorSelected: () => {
        if (selectedUuid) handleMirrorComponent(selectedUuid);
      },
      onToggleSelectedRole: () => {
        if (!selectedComponent) return;
        const nextRole =
          selectedComponent.role === 'physical' ? 'simulation-only' : 'physical';
        handleUpdateComponent(selectedComponent.uuid, { role: nextRole });
        notify(`${selectedComponent.refdes} rolü değiştirildi: ${nextRole}`);
      },

      // View
      onZoomIn: () => setZoomSignal((s) => ({ action: 'in', seq: (s?.seq ?? 0) + 1 })),
      onZoomOut: () => setZoomSignal((s) => ({ action: 'out', seq: (s?.seq ?? 0) + 1 })),
      onZoomFit: () => setZoomSignal((s) => ({ action: 'fit', seq: (s?.seq ?? 0) + 1 })),
      onUpdatePrefs: (patch) => setSchematicPrefs((prev) => ({ ...prev, ...patch })),
      onToggleTheme: handleToggleQuickTheme,

      // Place
      onSelectTool: (t) => {
        setActiveTab('schematic');
        setSchematicTool(t);
      },
      onPlacePowerSymbol: () => {
        handleAddComponent('gnd');
        notify('GND güç sembolü eklendi.');
      },
      onAddSheet: () => {
        setActiveTab('schematic');
        handleAddSheet();
        notify('Yeni şematik sayfası eklendi.');
      },

      // Inspect & Tools
      onRunErc: () => {
        revealPanel('messages');
        const errs = ercIssues.filter((i) => i.severity === 'error').length;
        notify(`ERC tamamlandı: ${errs} hata, ${ercIssues.length - errs} uyarı.`);
      },
      onRunSpice: () => {
        setSimTrigger((n) => n + 1);
        setActiveTab('simulation');
      },
      onOpenRf: () => setActiveTab('rf'),
      onInspectNetlist: () => {
        revealPanel('messages');
        notify(`Netlist: ${nets.length} elektriksel ağ doğrulandı.`);
      },
      onCrossProbePcb: () => {
        if (selectedUuid) setActiveTab('pcb');
      },
      onUpdatePcbFromSchematic: () => {
        if (ecoChanges.length > 0) {
          handleApplyEco();
          notify(`ECO uygulandı: ${ecoChanges.length} değişiklik PCB'ye aktarıldı.`);
        } else {
          notify('PCB ve Şematik zaten senkron (0 bekleyen ECO).');
        }
        setActiveTab('pcb');
      },
      onSwitchToPcb: () => setActiveTab('pcb'),
      onSwitchToLibrary: () => setActiveTab('library'),
      onAnnotateSchematic: () => {
        const res = annotateSchematic(project, 1);
        commitProject(() => res.project);
        notify(
          `Otomatik numaralandırma tamamlandı (${res.updatedCount} RefDes güncellendi).`
        );
      },
      onOpenManufacturingBom: () => setActiveTab('manufacturing'),
      onBackAnnotateFromPcb: () => {
        const res = backAnnotateFromPcb(project);
        commitProject(() => res.project);
        notify(`PCB'den geri güncelleme: ${res.syncedCount} bileşen eşitlendi.`);
      },

      // Dialogs & Docs
      onOpenDialog: (dlg, mode) => {
        if (mode) setFindDialogMode(mode);
        setActiveDialog(dlg);
      },
      onDownloadArchitecture: () => {
        handleDownloadText('ARCHITECTURE.md', architectureDoc);
        notify('ARCHITECTURE.md indirildi.');
      },
      onOpenThemeCustomizer: () => setThemeModalOpen(true),
      onOpenUserGuide: () => setActiveTab('guide'),
    }),
    [
      acResult.netlist,
      activeTab,
      clipboardComp,
      schClipboard,
      schGroup,
      deleteSchGroup,
      rotateSchGroup,
      handleEditSchematic,
      commitProject,
      ecoChanges.length,
      ercIssues,
      handleAddComponent,
      handleAddSheet,
      handleApplyEco,
      handleDeleteComponent,
      handleDownloadText,
      handleAddTemplateProject,
      handleRequestCloseProject,
      handleRevertProject,
      files,
      lang,
      handleMirrorComponent,
      handleRedo,
      handleRotateComponent,
      handleRotateFootprint,
      handleUndo,
      handleUpdateComponent,
      nets.length,
      notify,
      project,
      selectedComponent,
      selectedUuid,
    ]
  );
  const fileActions = useRef(menuActions);
  fileActions.current = menuActions;

  const activeSaved = files.states[project.uuid] === 'saved';
  useEffect(() => {
    document.title = `${activeSaved ? '' : '● '}${project.name} — HendeseLab EDA`;
  }, [activeSaved, project.name]);
  // In a browser the open projects stay in its storage, but the files would be out of date
  const outdated = Object.values(files.states).includes('changed');
  useEffect(() => {
    if (!outdated || desktopApi()) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [outdated]);

  // Desktop keyboard shortcuts (KiCad Schematic + PCB + Global)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F4' && !e.altKey && !e.ctrlKey) {
        e.preventDefault();
        setPanelsHidden((h) => !h);
        return;
      }
      if (e.key === 'F11' && (activeTab === 'schematic' || activeTab === 'pcb')) {
        e.preventDefault();
        setFocus((f) => !f);
        return;
      }
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      // File shortcuts work everywhere, also while typing; browsers keep Ctrl+N for themselves
      if ((ctrl && !e.altKey && (key === 's' || key === 'o' || key === 'n')) || (e.altKey && !ctrl && e.code === 'KeyN')) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        // The field that just lost the focus commits its text first
        window.setTimeout(() => {
          const act = fileActions.current;
          if (key === 's' && ctrl) (e.shiftKey ? act.onSaveProjectAs : act.onSaveProject)();
          else if (key === 'o' && ctrl) act.onImportProjectFile();
          else act.onNewProject();
        });
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (ctrl && key === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (ctrl && key === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (ctrl && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (ctrl && key === 'p') {
        e.preventDefault();
        menuActions.onPrint();
      } else if (ctrl && key === 'f') {
        e.preventDefault();
        menuActions.onOpenDialog('find-replace', e.altKey ? 'replace' : 'find');
      } else if (ctrl && key === ',') {
        e.preventDefault();
        menuActions.onOpenDialog('preferences');
      } else if (ctrl && e.key === 'F1') {
        e.preventDefault();
        menuActions.onOpenDialog('hotkeys');
      } else if (e.key === 'F8') {
        e.preventDefault();
        menuActions.onUpdatePcbFromSchematic();
      } else if (ctrl && key === 'c' && activeTab === 'schematic') {
        e.preventDefault();
        if (e.shiftKey) menuActions.onCopyAsText();
        else menuActions.onCopy();
      } else if (ctrl && key === 'x' && activeTab === 'schematic') {
        e.preventDefault();
        menuActions.onCut();
      } else if (ctrl && key === 'v' && activeTab === 'schematic') {
        e.preventDefault();
        menuActions.onPaste(e.shiftKey);
      } else if (ctrl && key === 'd' && activeTab === 'schematic') {
        e.preventDefault();
        menuActions.onDuplicate();
      } else if (ctrl && key === 'a' && activeTab === 'schematic') {
        e.preventDefault();
        if (e.shiftKey) menuActions.onUnselectAll();
        else menuActions.onSelectAll();
      } else if (ctrl && key === 'l' && activeTab === 'schematic') {
        e.preventDefault();
        menuActions.onSelectTool('global-label');
      } else if (!ctrl && activeTab === 'schematic' && key === 'a') {
        e.preventDefault();
        menuActions.onOpenDialog('place-symbol');
      } else if (!ctrl && activeTab === 'schematic' && key === 'p') {
        e.preventDefault();
        menuActions.onPlacePowerSymbol();
      } else if (!ctrl && activeTab === 'schematic' && key === 'w') {
        e.preventDefault();
        menuActions.onSelectTool('wire');
      } else if (!ctrl && activeTab === 'schematic' && key === 'b') {
        e.preventDefault();
        menuActions.onSelectTool('bus');
      } else if (!ctrl && activeTab === 'schematic' && key === 'q') {
        e.preventDefault();
        menuActions.onSelectTool('no-connect');
      } else if (!ctrl && activeTab === 'schematic' && key === 'j') {
        e.preventDefault();
        menuActions.onSelectTool('junction');
      } else if (!ctrl && activeTab === 'schematic' && key === 'l') {
        e.preventDefault();
        menuActions.onSelectTool('net-label');
      } else if (!ctrl && activeTab === 'schematic' && key === 's') {
        e.preventDefault();
        menuActions.onAddSheet();
      } else if (!ctrl && activeTab === 'schematic' && key === 't') {
        e.preventDefault();
        menuActions.onSelectTool('text');
      } else if (!ctrl && activeTab === 'schematic' && key === 'i') {
        e.preventDefault();
        menuActions.onSelectTool('line');
      } else if (!ctrl && key === 'r' && schGroup.length > 0 && activeTab === 'schematic') {
        e.preventDefault();
        rotateSchGroup();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && schGroup.length > 0 && activeTab === 'schematic') {
        e.preventDefault();
        deleteSchGroup();
      } else if (!ctrl && key === 'r' && selectedUuid) {
        e.preventDefault();
        if (activeTab === 'pcb') handleRotateFootprint(selectedUuid);
        else if (activeTab === 'schematic') handleRotateComponent(selectedUuid);
      } else if (!ctrl && key === 'x' && selectedUuid && activeTab === 'schematic') {
        e.preventDefault();
        handleMirrorComponent(selectedUuid);
      } else if (!ctrl && key === 'f' && selectedUuid && activeTab === 'pcb') {
        e.preventDefault();
        handleFlipFootprint(selectedUuid);
      } else if (e.key === 'Delete' && selectedUuid && activeTab === 'schematic') {
        e.preventDefault();
        handleDeleteComponent(selectedUuid);
      } else if (e.key === 'Escape') {
        setOpenMenu(null);
        setActiveDialog(null);
        setHighlightedNet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    schGroup,
    deleteSchGroup,
    rotateSchGroup,
    handleDeleteComponent,
    handleFlipFootprint,
    handleMirrorComponent,
    handleRedo,
    handleRotateComponent,
    handleRotateFootprint,
    handleUndo,
    menuActions,
    selectedUuid,
  ]);

  // Mouse side buttons: back = undo, forward = redo, on the schematic and the board
  useEffect(() => {
    if (activeTab !== 'schematic' && activeTab !== 'pcb') return;
    const act = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      // Without this the browser would leave the page
      e.preventDefault();
      if (e.type !== 'mouseup') return;
      if (e.button === 3) handleUndo();
      else handleRedo();
    };
    const types = ['mousedown', 'mouseup', 'auxclick'] as const;
    types.forEach((k) => window.addEventListener(k, act, { capture: true }));
    return () => types.forEach((k) => window.removeEventListener(k, act, { capture: true }));
  }, [activeTab, handleRedo, handleUndo]);

  const suiteRailItems: Array<{
    id:
      | 'home'
      | 'hardware'
      | 'analysis-hub'
      | 'library'
      | 'manufacturing'
      | 'ai-studio'
      | 'guide';
    label: string;
    shortLabel: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    accentKind: 'primary' | 'secondary' | 'neutral';
    badgeCount?: number;
  }> = [
    {
      id: 'home',
      label: t(lang, 'nav.home'),
      shortLabel: t(lang, 'nav.homeShort'),
      subtitle: t(lang, 'nav.homeSub'),
      icon: Home,
      accentKind: 'primary',
    },
    {
      id: 'hardware',
      label: t(lang, 'nav.hardware'),
      shortLabel: t(lang, 'nav.hardwareShort'),
      subtitle: t(lang, 'nav.hardwareSub'),
      icon: Cpu,
      accentKind: 'primary',
      badgeCount: ecoChanges.length > 0 ? ecoChanges.length : undefined,
    },
    {
      id: 'analysis-hub',
      label: t(lang, 'nav.analysisHub'),
      shortLabel: t(lang, 'nav.analysisHubShort'),
      subtitle: t(lang, 'nav.analysisHubSub'),
      icon: Activity,
      accentKind: 'secondary',
    },
    {
      id: 'library',
      label: t(lang, 'nav.library'),
      shortLabel: t(lang, 'nav.libraryShort'),
      subtitle: t(lang, 'nav.librarySub'),
      icon: BookOpen,
      accentKind: 'neutral',
    },
    {
      id: 'manufacturing',
      label: t(lang, 'nav.manufacturing'),
      shortLabel: t(lang, 'nav.manufacturingShort'),
      subtitle: t(lang, 'nav.manufacturingSub'),
      icon: Factory,
      accentKind: 'neutral',
    },
    {
      id: 'ai-studio',
      label: t(lang, 'nav.aiStudio'),
      shortLabel: t(lang, 'nav.aiStudioShort'),
      subtitle: t(lang, 'nav.aiStudioSub'),
      icon: Sparkles,
      accentKind: 'primary',
    },
    {
      id: 'guide',
      label: t(lang, 'nav.guide'),
      shortLabel: t(lang, 'nav.guideShort'),
      subtitle: t(lang, 'nav.guideSub'),
      icon: HelpCircle,
      accentKind: 'neutral',
    },
  ];

  const isHardwareWorkspace =
    activeTab === 'design-hub' || activeTab === 'schematic' || activeTab === 'pcb';
  const isAnalysisWorkspace =
    activeTab === 'analysis-hub' || activeTab === 'simulation' || activeTab === 'rf';
  const isHubView =
    activeTab === 'home' ||
    activeTab === 'design-hub' ||
    activeTab === 'analysis-hub' ||
    activeTab === 'guide';
  const isDenseCadEditor = activeTab === 'schematic' || activeTab === 'pcb';

  const isEditor = isDenseCadEditor;
  const wide = layoutApi.focus && isEditor;
  const railMode: RailMode = isHubView ? 'full' : isEditor ? (wide ? 'hidden' : layoutApi.stored.bars.rail) : layoutApi.stored.bars.rail === 'full' ? 'full' : 'icons';
  const availablePanels = useMemo<PanelId[]>(() => {
    if (isHubView) return hubSidebarOpen ? ['projects', 'navigator'] : [];
    return ['projects', 'navigator', ...(isEditor ? (['properties'] as const) : []), ...(activeTab === 'pcb' ? (['view'] as const) : []), 'messages'];
  }, [activeTab, hubSidebarOpen, isEditor, isHubView]);
  const editorBars = [
    { id: 'tools' as const, title: lang === 'tr' ? 'Araç çubuğu' : 'Toolbar' },
    { id: 'draw' as const, title: lang === 'tr' ? 'Çizim araçları' : 'Drawing tools' },
    ...(activeTab === 'pcb' ? [{ id: 'display' as const, title: lang === 'tr' ? 'Gösterim seçenekleri' : 'Display options' }] : []),
    { id: 'status' as const, title: lang === 'tr' ? 'Durum çubuğu' : 'Status bar' },
  ];

  const activeSuiteDomainLabel = (() => {
    if (activeTab === 'home') return t(lang, 'nav.homeShort');
    if (activeTab === 'design-hub') return t(lang, 'nav.hardware');
    if (activeTab === 'schematic') return t(lang, 'nav.schematic');
    if (activeTab === 'pcb') return t(lang, 'nav.pcb');
    if (activeTab === 'analysis-hub') return t(lang, 'nav.analysisHub');
    if (activeTab === 'simulation') return t(lang, 'nav.spice');
    if (activeTab === 'rf') return t(lang, 'nav.rf');
    if (activeTab === 'manufacturing') return t(lang, 'nav.manufacturing');
    if (activeTab === 'library') return t(lang, 'nav.library');
    if (activeTab === 'ai-studio') return t(lang, 'nav.aiStudio');
    return t(lang, 'nav.guide');
  })();

  const ercErr = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErr = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const activeSheets = useMemo(() => getProjectSheets(project), [project]);
  const currentSheet = useMemo(() => getActiveSheet(project), [project]);

  const paletteCommands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'go-home',
        categoryTr: 'Modül',
        categoryEn: 'Module',
        labelTr: 'HendeseLab EDA Ana Giriş & Proje Merkezi',
        labelEn: 'HendeseLab EDA Suite Hub & Projects',
        keywords: 'home workspace projects suite',
        onExecute: () => setActiveTab('home'),
      },
      {
        id: 'go-design-hub',
        categoryTr: 'Tasarım',
        categoryEn: 'Design',
        labelTr: 'SCH + PCB Birleşik Tasarım Merkezini Aç',
        labelEn: 'Open Unified SCH + PCB Design Hub',
        keywords: 'design hub sch pcb unified overview',
        onExecute: () => setActiveTab('design-hub'),
      },
      {
        id: 'go-schematic',
        categoryTr: 'Tasarım',
        categoryEn: 'Design',
        labelTr: 'Şematik Editörünü Aç',
        labelEn: 'Open Schematic Editor',
        keywords: 'schematic sch wire symbol',
        onExecute: () => setActiveTab('schematic'),
      },
      {
        id: 'go-pcb',
        categoryTr: 'Tasarım',
        categoryEn: 'Design',
        labelTr: 'PCB Tasarım Stüdyosunu Aç',
        labelEn: 'Open PCB Layout Studio',
        keywords: 'pcb layout route track layer rules',
        onExecute: () => setActiveTab('pcb'),
      },
      {
        id: 'open-impedance',
        categoryTr: 'PCB',
        categoryEn: 'PCB',
        labelTr: 'Empedans Hesaplayıcıyı Aç (50Ω / 90Ω / 100Ω)',
        labelEn: 'Open Controlled Impedance Calculator',
        keywords: 'impedance z0 microstrip stripline diff usb',
        onExecute: () => handleLaunchModule('pcb', { openImpedance: true }),
      },
      {
        id: 'toggle-pcb-wide',
        categoryTr: 'PCB',
        categoryEn: 'PCB',
        labelTr: 'Geniş Çalışma Alanı (F11)',
        labelEn: 'Toggle Wide Area (F11)',
        shortcut: 'F11',
        keywords: 'wide canvas focus fullscreen pcb',
        onExecute: () => {
          if (activeTab !== 'schematic' && activeTab !== 'pcb') setActiveTab('pcb');
          setFocus((f) => !f);
        },
      },
      {
        id: 'run-erc-drc',
        categoryTr: 'Doğrulama',
        categoryEn: 'Verify',
        labelTr: 'ERC & DRC Denetim Panelini Aç',
        labelEn: 'Inspect ERC & DRC Findings',
        keywords: 'erc drc check rules waiver',
        onExecute: () => {
          revealPanel('messages');
          if (activeTab === 'home') setActiveTab('pcb');
          menuActions.onRunErc();
        },
      },
      {
        id: 'sync-eco',
        categoryTr: 'ECO',
        categoryEn: 'ECO',
        labelTr: 'Şematikten PCB Güncelle (ECO)',
        labelEn: 'Update PCB from Schematic (ECO)',
        shortcut: 'F8',
        keywords: 'eco sync footprint',
        onExecute: () => menuActions.onUpdatePcbFromSchematic(),
      },
      {
        id: 'go-spice',
        categoryTr: 'Simülasyon',
        categoryEn: 'Simulation',
        labelTr: 'SPICE AC / Geçici Rejim Simülasyonu Çalıştır',
        labelEn: 'Run SPICE AC / Transient Simulation',
        keywords: 'spice bode transient mna',
        onExecute: () => menuActions.onRunSpice(),
      },
      {
        id: 'go-rf',
        categoryTr: 'RF',
        categoryEn: 'RF',
        labelTr: 'RF & Smith Chart Stüdyosunu Aç',
        labelEn: 'Open RF & Smith Chart Studio',
        keywords: 'rf smith touchstone s2p',
        onExecute: () => setActiveTab('rf'),
      },
      {
        id: 'go-mfg',
        categoryTr: 'Üretim',
        categoryEn: 'Mfg',
        labelTr: 'PCB Üretilebilirlik (DFM) & Gerber / BOM Çıkışı',
        labelEn: 'PCB Manufacturability (DFM) & Gerber / BOM Release',
        keywords: 'dfm jlcpcb pcbway gerber bom cpl variant dnp drill manifest',
        onExecute: () => setActiveTab('manufacturing'),
      },
      {
        id: 'go-ai-studio',
        categoryTr: 'AI Komut',
        categoryEn: 'AI Studio',
        labelTr: 'AI Komut Stüdyosunu Aç (Gemini, Claude, ChatGPT)',
        labelEn: 'Open AI Command Studio (Gemini, Claude, ChatGPT)',
        keywords: 'ai gemini claude chatgpt gpt prompt cli slash command',
        onExecute: () => setActiveTab('ai-studio'),
      },
      {
        id: 'open-prototype-gallery',
        categoryTr: 'Prototip',
        categoryEn: 'Prototypes',
        labelTr: 'Hazır Devre & PCB Prototip Galerisini Aç (10 Devre)',
        labelEn: 'Open Ready Circuit & PCB Prototypes Gallery (10 Boards)',
        keywords: 'prototype gallery buck esp32 mosfet ldo opamp bridge rectifier',
        onExecute: () => setPrototypeModalOpen(true),
      },
      {
        id: 'load-mcu-board-b',
        categoryTr: 'Şablon',
        categoryEn: 'Template',
        labelTr: '4 Katmanlı MCU Kontrol Kartı Ekle (Kabul Kartı B)',
        labelEn: 'Add 4-Layer MCU Control Board (Acceptance Board B)',
        keywords: 'mcu 4l board b usb variant',
        onExecute: () => {
          handleAddTemplateProject('mcu');
          setActiveTab('pcb');
        },
      },
      {
        id: 'save-project',
        categoryTr: 'Dosya',
        categoryEn: 'File',
        labelTr: 'Projeyi Kaydet',
        labelEn: 'Save Project',
        shortcut: 'Ctrl+S',
        keywords: 'save kaydet file dosya json',
        onExecute: () => menuActions.onSaveProject(),
      },
      {
        id: 'new-project',
        categoryTr: 'Dosya',
        categoryEn: 'File',
        labelTr: 'Yeni Proje',
        labelEn: 'New Project',
        shortcut: 'Alt+N',
        keywords: 'new yeni create olustur',
        onExecute: () => menuActions.onNewProject(),
      },
      {
        id: 'open-project',
        categoryTr: 'Dosya',
        categoryEn: 'File',
        labelTr: 'Proje Aç',
        labelEn: 'Open Project',
        shortcut: 'Ctrl+O',
        keywords: 'open ac file dosya',
        onExecute: () => menuActions.onImportProjectFile(),
      },
      {
        id: 'toggle-lang',
        categoryTr: 'Ayarlar',
        categoryEn: 'Prefs',
        labelTr: 'Dili Değiştir (Türkçe ↔ English)',
        labelEn: 'Switch Language (Turkish ↔ English)',
        keywords: 'language tr en english turkce',
        onExecute: () => setLang((cur) => (cur === 'tr' ? 'en' : 'tr')),
      },
      {
        id: 'go-analysis-hub',
        categoryTr: 'Analiz',
        categoryEn: 'Analysis',
        labelTr: 'Analiz Merkezini Aç (SPICE, RF, Stackup)',
        labelEn: 'Open Analysis Center (SPICE, RF, Stackup)',
        keywords: 'analysis hub spice rf smith stackup',
        onExecute: () => setActiveTab('analysis-hub'),
      },
      {
        id: 'go-user-guide',
        categoryTr: 'Yardım',
        categoryEn: 'Help',
        labelTr: 'Kapsamlı Kullanıcı Kılavuzunu Aç (6 Dil)',
        labelEn: 'Open Comprehensive User Guide (6 Languages)',
        keywords: 'guide manual docs help kilavuz',
        onExecute: () => setActiveTab('guide'),
      },
      {
        id: 'open-theme-studio',
        categoryTr: 'Görünüm',
        categoryEn: 'Appearance',
        labelTr: 'Tema & Renk Özelleştirme Stüdyosunu Aç',
        labelEn: 'Open Theme & Color Customizer Studio',
        keywords: 'theme color dark light accent customizer tema renk',
        onExecute: () => setThemeModalOpen(true),
      },
      {
        id: 'toggle-theme',
        categoryTr: 'Görünüm',
        categoryEn: 'View',
        labelTr: 'Koyu / Açık Temayı Hızlı Değiştir',
        labelEn: 'Quick Toggle Dark / Light Theme',
        keywords: 'theme dark light',
        onExecute: handleToggleQuickTheme,
      },
    ],
    [activeTab, handleAddTemplateProject, handleLaunchModule, handleToggleQuickTheme, menuActions]
  );

  const panelDefs: Record<PanelId, PanelDef> = {
    projects: {
      title: lang === 'tr' ? 'Projeler' : 'Projects',
      icon: <FolderKanban className="w-3 h-3" />,
      body: (
        <ProjectsPanel
          lang={lang}
          workspaceName={workspace.name}
          projects={workspace.projects}
          project={project}
          activeTab={activeTab}
          onSwitchProject={handleSwitchProject}
          onCloseProject={handleRequestCloseProject}
          onAddProject={() => setNewProjectOpen(true)}
          saveStates={files.states}
          onAddSheet={() => {
            handleAddSheet();
            setActiveTab('schematic');
          }}
          onOpenSheet={(projectUuid, sheetId) => {
            if (projectUuid !== project.uuid) handleSwitchProject(projectUuid);
            setWorkspace((ws) =>
              updateProjectInWorkspace(switchActiveProjectInWorkspace(ws, projectUuid), projectUuid, (p) => ({ ...p, activeSheetId: sheetId }))
            );
            setActiveTab('schematic');
          }}
          onOpenBoard={(projectUuid) => {
            if (projectUuid !== project.uuid) handleSwitchProject(projectUuid);
            setActiveTab('pcb');
          }}
        />
      ),
    },
    navigator: {
      title: lang === 'tr' ? 'Gezgin' : 'Navigator',
      icon: <ListTree className="w-3 h-3" />,
      body: (
        <NavigatorPanel
          lang={lang}
          project={project}
          nets={nets}
          selectedUuid={selectedUuid}
          highlightedNet={highlightedNet}
          onPick={(uuid, sheetId, simulationOnly) => {
            setSelectedUuid(uuid);
            handleSelectSheet(sheetId);
            if (simulationOnly || !isEditor) setActiveTab('schematic');
          }}
          onHighlightNet={setHighlightedNet}
          onRenameNet={handleRenameNet}
        />
      ),
    },
    properties: {
      title: lang === 'tr' ? 'Özellikler' : 'Properties',
      icon: <SlidersHorizontal className="w-3 h-3" />,
      body: (
        <InspectorPanel
          lang={lang}
          project={project}
          activeTab={activeTab === 'pcb' ? 'pcb' : 'schematic'}
          slotRef={setPropertiesSlot}
          netCard={
            (pickedNet ?? highlightedNet) && (
              <NetCard
                tr={lang === 'tr'}
                project={project}
                nets={nets}
                name={(pickedNet ?? highlightedNet)!}
                onRename={handleRenameNet}
                onPickPart={(uuid) => {
                  const part = project.components.find((c) => c.uuid === uuid);
                  if (part) handleSelectSheet(getItemSheetId(part, DEFAULT_SHEET_ID));
                  setSelectedUuid(uuid);
                }}
              />
            )
          }
          selectedUuid={selectedUuid}
          onUpdateComponent={handleUpdateComponent}
          onUpdateFootprint={handleUpdateFootprint}
          onUpdateSheet={handleUpdateSheet}
          onUpdatePcbSettings={handleUpdatePcbSettings}
          onCrossProbeJump={(target) => setActiveTab(target)}
          onRotateSelected={() => {
            if (!selectedUuid) return;
            if (activeTab === 'pcb') handleRotateFootprint(selectedUuid);
            else handleRotateComponent(selectedUuid);
          }}
          onDeleteSelected={() => {
            if (selectedUuid && activeTab === 'schematic') {
              handleDeleteComponent(selectedUuid);
            }
          }}
          onUpdateProjectMeta={(patch) =>
            commitProject((prev) => ({
              ...prev,
              ...patch,
              revision: prev.revision + 1,
            }))
          }
        />
      ),
    },
    view: {
      title: lang === 'tr' ? 'Görünüm' : 'View',
      icon: <Layers className="w-3 h-3" />,
      badge: (
        <span className="font-mono text-[10px] px-1 rounded bg-[#E6A444]/15 text-[#E6A444] font-semibold shrink-0">{project.pcb.stackup.layers}L</span>
      ),
      body: <div ref={setViewSlot} className="flex-1 min-h-0 flex flex-col" />,
    },
    messages: {
      title: lang === 'tr' ? 'Mesajlar' : 'Messages',
      icon: <MessageSquareWarning className="w-3 h-3" />,
      header: <DockTabs lang={lang} tab={dockTab} onTab={setDockTab} ercIssues={ercIssues} drcIssues={drcIssues} auditCount={project.auditLog.length} />,
      body: (
        <BottomDock
          lang={lang}
          ercIssues={ercIssues}
          drcIssues={drcIssues}
          netlist={acResult.netlist}
          auditLog={project.auditLog}
          tab={dockTab}
          onFocusComponent={(uuid) => {
            setSelectedUuid(uuid);
            if (activeTab !== 'schematic' && activeTab !== 'pcb') {
              setActiveTab('schematic');
            }
          }}
          onCrossProbeIssue={handleCrossProbeIssue}
          onWaiveIssue={handleWaiveIssue}
          onRevokeWaiver={handleRevokeWaiver}
        />
      ),
    },
  };

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-shell)] text-[var(--text-primary)]"
      onClick={() => {
        if (openMenu) setOpenMenu(null);
        if (langMenuOpen) setLangMenuOpen(false);
      }}
    >
      {/* Hidden File Input for File -> Import Sheet */}
      <input
        ref={sheetInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              try {
                const updated = importSheetIntoProject(project, reader.result);
                commitProject(() => updated);
                setActiveTab('schematic');
                notify('Şematik sayfası başarıyla içe aktarıldı.');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Sayfa içe aktarılamadı.');
              }
            }
          };
          reader.readAsText(f);
          e.target.value = '';
        }}
      />

      {/* HendeseLab EDA Parent Suite Bar + Contextual Design Menu Bar */}
      <header className="h-12 px-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-shell)] flex items-center justify-between gap-3 shrink-0 z-30">
        {/* Zone 1: Parent Brand Wordmark + Contextual Design Menu or Suite Module Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2 shrink-0 hover:opacity-90 transition-opacity"
            title={t(lang, 'nav.home')}
          >
            <HendeseLogo size={26} />
            <span className="text-sm font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              HendeseLab EDA
            </span>
          </button>

          {isDenseCadEditor ? (
            <SchematicMenuBar
              board={activeTab === 'pcb'}
              lang={lang}
              onChangeLanguage={setLang}
              openMenu={openMenu}
              setOpenMenu={setOpenMenu}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              hasSelection={Boolean(selectedUuid)}
              hasClipboard={Boolean(clipboardComp || schClipboard)}
              isDark={isDark}
              panels={availablePanels.map((id) => ({ id, title: panelDefs[id].title, icon: panelDefs[id].icon, visible: layoutApi.isVisible(id, availablePanels) }))}
              onTogglePanel={(id) => layoutApi.toggle(id, availablePanels)}
              panelsHidden={layoutApi.panelsHidden}
              onToggleAllPanels={() => setPanelsHidden((h) => !h)}
              wideArea={layoutApi.focus}
              onToggleWideArea={() => setFocus((f) => !f)}
              onResetLayout={() => {
                layoutApi.update(() => presetLayout('standard'));
                setPanelsHidden(false);
                setFocus(false);
              }}
              prefs={schematicPrefs}
              actions={menuActions}
            />
          ) : (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
              <span className="opacity-50" aria-hidden="true">|</span>
              {activeTab !== 'home' && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="hidden sm:inline hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
                  >
                    {t(lang, 'nav.homeShort')}
                  </button>
                  <span className="hidden sm:inline opacity-50" aria-hidden="true">/</span>
                </>
              )}
              <span
                className="font-semibold truncate"
                style={{
                  color: isAnalysisWorkspace ? 'var(--accent-gold)' : 'var(--accent-cyan)',
                }}
              >
                {activeSuiteDomainLabel}
              </span>
            </div>
          )}
        </div>

        {/* Zone 2: Centered Search Trigger on Hub & Analysis Views */}
        {!isDenseCadEditor && (
          <button
            type="button"
            data-testid="command-palette-trigger"
            onClick={() => setPaletteOpen(true)}
            className="hidden md:flex items-center justify-between gap-4 w-full max-w-sm px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)]/90 text-xs text-[var(--text-muted)] hover:border-[var(--accent-cyan)] hover:text-[var(--text-secondary)] transition-colors"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
              <span className="truncate">{t(lang, 'nav.searchPlaceholder')}</span>
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] shrink-0">
              Ctrl + K
            </kbd>
          </button>
        )}

        {/* Zone 3: Quick Actions + 6-Language Switcher + Guide + Theme Customizer + Simulate */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isDenseCadEditor && (
            <button
              type="button"
              data-testid="command-palette-trigger"
              onClick={() => setPaletteOpen(true)}
              title="Ctrl+K"
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors"
            >
              <Search className="w-3 h-3" style={{ color: 'var(--accent-cyan)' }} />
              <span>Ctrl+K</span>
            </button>
          )}

          {/* 6-Language Switcher: Quick TR/EN + Dropdown for DE/FR/ES/IT */}
          <div
            data-testid="language-switcher"
            className="relative flex items-center p-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[11px] font-mono"
            role="group"
            aria-label={t(lang, 'common.language')}
            onClick={(e) => e.stopPropagation()}
          >
            {(['tr', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                data-testid={`lang-btn-${code}`}
                onClick={() => {
                  setLang(code);
                  setLangMenuOpen(false);
                }}
                className={`px-2 py-0.5 rounded-md transition-colors uppercase ${
                  lang === code
                    ? 'text-[#07101C] font-bold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
                style={lang === code ? { backgroundColor: 'var(--accent-cyan)' } : undefined}
              >
                {code}
              </button>
            ))}
            <button
              type="button"
              data-testid="lang-more-btn"
              onClick={() => setLangMenuOpen((o) => !o)}
              title="TR / EN / DE / FR / ES / IT"
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md transition-colors uppercase ${
                lang !== 'tr' && lang !== 'en'
                  ? 'text-[#07101C] font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              style={
                lang !== 'tr' && lang !== 'en'
                  ? { backgroundColor: 'var(--accent-cyan)' }
                  : undefined
              }
            >
              <Globe className="w-3 h-3" />
              <span>{lang !== 'tr' && lang !== 'en' ? lang : 'EU'}</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {langMenuOpen && (
              <div
                data-testid="lang-dropdown-menu"
                className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl py-1 z-50"
              >
                {SUPPORTED_LANGUAGES.map((item) => {
                  const isAct = lang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      data-testid={`lang-menu-${item.code}`}
                      onClick={() => {
                        setLang(item.code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                        isAct
                          ? 'font-bold text-[var(--accent-cyan)] bg-[var(--bg-hover)]/70'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{item.nativeName}</span>
                      <span className="font-mono text-[10px] opacity-75">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {isDenseCadEditor && (
            <>
              <button
                type="button"
                onClick={handleUndo}
                disabled={past.length === 0}
                aria-label={t(lang, 'nav.undo')}
                title={`${t(lang, 'nav.undo')} (Ctrl+Z)`}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={future.length === 0}
                aria-label={t(lang, 'nav.redo')}
                title={`${t(lang, 'nav.redo')} (Ctrl+Y)`}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 transition-colors"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {/* User Guide Quick Button */}
          <button
            type="button"
            data-testid="header-guide-btn"
            onClick={() => setActiveTab('guide')}
            aria-label={t(lang, 'nav.guide')}
            title={t(lang, 'nav.guide')}
            className={`p-1.5 rounded-lg transition-colors ${
              activeTab === 'guide'
                ? 'bg-[var(--bg-panel-elevated)] text-[var(--accent-cyan)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Program Settings & AI Control Modal Trigger */}
          <button
            type="button"
            data-testid="header-settings-btn"
            onClick={() => setActiveDialog('preferences')}
            aria-label={pickLocale(lang, {
              tr: 'Ayarlar ve AI Kontrol İzni',
              en: 'Settings & AI Control',
              de: 'Einstellungen & KI-Steuerung',
              fr: 'Paramètres & Contrôle IA',
              es: 'Ajustes y Control IA',
              it: 'Impostazioni e Controllo IA',
            })}
            title={pickLocale(lang, {
              tr: 'Ayarlar ve AI Kontrol İzni (Ctrl+,)',
              en: 'Settings & AI Control (Ctrl+,)',
              de: 'Einstellungen & KI-Steuerung (Ctrl+,)',
              fr: 'Paramètres & Contrôle IA (Ctrl+,)',
              es: 'Ajustes y Control IA (Ctrl+,)',
              it: 'Impostazioni e Controllo IA (Ctrl+,)',
            })}
            className={`relative p-1.5 rounded-lg transition-colors ${
              activeDialog === 'preferences'
                ? 'bg-[var(--bg-panel-elevated)] text-[var(--accent-cyan)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--accent-cyan)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Settings className="w-4 h-4" />
            {aiControl.allowAutonomousControl && (
              <span
                className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Theme Customizer Modal Trigger */}
          <button
            type="button"
            data-testid="header-theme-btn"
            onClick={() => setThemeModalOpen(true)}
            aria-label={t(lang, 'nav.themeSettings')}
            title={t(lang, 'nav.themeSettings')}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-cyan)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Palette className="w-4 h-4" />
          </button>

          {/* Quick Light / Dark Toggle */}
          <button
            type="button"
            data-testid="header-quick-theme-btn"
            onClick={handleToggleQuickTheme}
            aria-label={isDark ? t(lang, 'nav.lightTheme') : t(lang, 'nav.darkTheme')}
            title={isDark ? t(lang, 'nav.lightTheme') : t(lang, 'nav.darkTheme')}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Primary Secondary-Accent Simulation CTA */}
          <button
            type="button"
            data-testid="header-run-sim-btn"
            onClick={() => {
              setSimTrigger((n) => n + 1);
              setActiveTab('simulation');
            }}
            className="ml-0.5 flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg text-[#07101C] hover:brightness-110 transition-all whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--accent-gold)' }}
          >
            <Play className="w-3.5 h-3.5" />
            {t(lang, 'nav.runSim')}
          </button>
        </div>
      </header>

      {/* Main Desktop Body: Card-Style Suite Rail + Collapsible Tree + Studio Viewport + Inspector */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Vertical Suite Launcher Rail — Spacious Card Nav on Hub Views, Compact Icon Rail on Dense CAD Views */}
        {railMode !== 'hidden' && (
        <nav
          aria-label="HendeseLab EDA Navigation"
          className={`${
            isHubView ? 'w-[208px] px-2.5' : railMode === 'full' ? 'w-[84px] px-1.5' : 'w-[52px] px-1'
          } shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-shell)] flex flex-col py-3 gap-2 overflow-y-auto relative transition-all`}
        >
          {suiteRailItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.id === 'hardware'
                ? isHardwareWorkspace
                : item.id === 'analysis-hub'
                ? isAnalysisWorkspace
                : activeTab === item.id;

            const handleNavClick = () => {
              if (item.id === 'hardware') {
                setActiveTab(activeTab === 'design-hub' ? lastHardwareTab : 'design-hub');
              } else {
                setActiveTab(item.id);
              }
            };

            const activeColor =
              item.accentKind === 'secondary' ? 'var(--accent-gold)' : 'var(--accent-cyan)';
            const activeRgb =
              item.accentKind === 'secondary'
                ? 'var(--accent-secondary-rgb)'
                : 'var(--accent-primary-rgb)';

            if (isHubView) {
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id}`}
                  onClick={handleNavClick}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative w-full rounded-xl px-2.5 py-2.5 flex items-center gap-2.5 text-left border transition-all group shrink-0"
                  style={
                    isActive
                      ? {
                          backgroundColor: `rgba(${activeRgb}, 0.12)`,
                          borderColor: activeColor,
                          boxShadow: `0 0 18px -8px rgba(${activeRgb}, 0.7)`,
                        }
                      : {
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-subtle)',
                        }
                  }
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0 transition-colors"
                    style={
                      isActive
                        ? {
                            backgroundColor: `rgba(${activeRgb}, 0.18)`,
                            borderColor: `rgba(${activeRgb}, 0.45)`,
                            color: activeColor,
                          }
                        : {
                            backgroundColor: 'var(--bg-shell)',
                            borderColor: 'var(--border-hairline)',
                            color:
                              item.accentKind === 'secondary'
                                ? 'var(--accent-gold)'
                                : item.accentKind === 'primary'
                                ? 'var(--accent-cyan)'
                                : 'var(--text-secondary)',
                          }
                    }
                  >
                    {item.id === 'home' ? (
                      <HendeseLogo size={24} />
                    ) : (
                      <Icon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {item.shortLabel}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                      {item.subtitle}
                    </div>
                  </div>
                  <ChevronRight
                    className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100"
                    style={isActive ? { color: activeColor } : undefined}
                  />
                  {item.badgeCount !== undefined && (
                    <span
                      className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-md text-[#07101C] text-[9px] font-mono font-bold"
                      style={{ backgroundColor: 'var(--accent-gold)' }}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            }

            // Compact icon rail for CAD / Studio views
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-${item.id}`}
                onClick={handleNavClick}
                aria-label={item.label}
                title={railMode === 'icons' ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className="relative w-full py-2 px-1 rounded-xl flex flex-col items-center gap-1 border transition-all shrink-0"
                style={
                  isActive
                    ? {
                        backgroundColor: `rgba(${activeRgb}, 0.14)`,
                        borderColor: `rgba(${activeRgb}, 0.55)`,
                        color: 'var(--text-primary)',
                      }
                    : {
                        backgroundColor: 'transparent',
                        borderColor: 'transparent',
                        color: 'var(--text-muted)',
                      }
                }
              >
                <div
                  className={`${railMode === 'full' ? 'w-10 h-10' : 'w-8 h-8'} rounded-xl flex items-center justify-center border`}
                  style={
                    isActive
                      ? {
                          backgroundColor: `rgba(${activeRgb}, 0.18)`,
                          borderColor: `rgba(${activeRgb}, 0.45)`,
                          color: activeColor,
                        }
                      : {
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-subtle)',
                        }
                  }
                >
                  {item.id === 'home' ? (
                    <HendeseLogo size={22} />
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                </div>
                {railMode === 'full' && (
                  <span className="text-[10px] font-semibold truncate max-w-full">{item.shortLabel}</span>
                )}
                {item.badgeCount !== undefined && (
                  <span
                    className="absolute top-1 right-1.5 px-1 rounded text-[#07101C] text-[9px] font-mono font-bold"
                    style={{ backgroundColor: 'var(--accent-gold)' }}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}

          {/* Quick direct SPICE & RF buttons when in compact rail */}
          {!isHubView && (
            <div className="w-full pt-1.5 border-t border-[var(--border-subtle)] flex flex-col gap-1">
              <button
                type="button"
                data-testid="nav-simulation"
                onClick={() => setActiveTab('simulation')}
                className={`w-full py-1.5 rounded-lg text-[10px] font-mono font-semibold flex items-center justify-center gap-1 transition-colors ${
                  activeTab === 'simulation'
                    ? 'text-[#07101C]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-panel)]/70'
                }`}
                style={
                  activeTab === 'simulation'
                    ? { backgroundColor: 'var(--accent-cyan)' }
                    : undefined
                }
              >
                SPICE
              </button>
              <button
                type="button"
                data-testid="nav-rf"
                onClick={() => setActiveTab('rf')}
                className={`w-full py-1.5 rounded-lg text-[10px] font-mono font-semibold flex items-center justify-center gap-1 transition-colors ${
                  activeTab === 'rf'
                    ? 'text-[#07101C]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-panel)]/70'
                }`}
                style={
                  activeTab === 'rf'
                    ? { backgroundColor: 'var(--accent-gold)' }
                    : undefined
                }
              >
                RF
              </button>
            </div>
          )}

          {/* Subtle Decorative Hexagonal Mesh at bottom of expanded Hub Rail */}
          {isHubView && (
            <svg
              aria-hidden="true"
              viewBox="0 0 180 120"
              className="w-full h-24 mt-auto opacity-25 pointer-events-none select-none shrink-0"
            >
              {[
                [26, 28],
                [68, 28],
                [47, 64],
                [89, 64],
                [26, 100],
                [68, 100],
                [110, 100],
              ].map(([cx, cy], idx) => (
                <polygon
                  key={idx}
                  points={`${cx},${cy - 18} ${cx + 16},${cy - 9} ${cx + 16},${cy + 9} ${cx},${cy + 18} ${cx - 16},${cy + 9} ${cx - 16},${cy - 9}`}
                  fill={idx === 2 ? 'rgba(var(--accent-primary-rgb), 0.25)' : 'none'}
                  stroke="var(--accent-cyan)"
                  strokeWidth="1"
                />
              ))}
            </svg>
          )}

          {/* Bottom Rail Actions */}
          <div
            className={`${
              isHubView ? 'w-full pt-2 flex items-center justify-between gap-1.5' : 'mt-auto pt-2 w-12 flex flex-col items-center gap-1'
            } border-t border-[var(--border-subtle)] shrink-0`}
          >
            <button
              type="button"
              onClick={() => setThemeModalOpen(true)}
              aria-label={t(lang, 'nav.themeSettings')}
              title={t(lang, 'nav.themeSettings')}
              className={`${
                isHubView ? 'flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium' : 'p-2'
              } rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--accent-cyan)] hover:border-[var(--accent-cyan)] transition-colors whitespace-nowrap`}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              {isHubView && <span>{t(lang, 'nav.themeSettings')}</span>}
            </button>
            <button
              type="button"
              onClick={() =>
                isHubView ? setHubSidebarOpen((s) => !s) : layoutApi.update((l) => toggleSide(l, 'left', availablePanels))
              }
              aria-label={t(lang, 'nav.toggleSidebar')}
              title={t(lang, 'nav.toggleSidebar')}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          </div>
        </nav>
        )}

        {/* Document tabs and the active studio, with the panels docked around them */}
        <WorkspaceFrame tr={lang === 'tr'} api={layoutApi} available={availablePanels} panels={panelDefs}>
          {/* Unified SCH+PCB Sub-Page Document Tabs (Overview Hub + Separate .SchDoc Sheets + .PcbDoc) */}
          {isHardwareWorkspace && (
            <div
              data-testid="hardware-doc-tabs"
              className="h-9 px-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-shell)] flex items-center gap-2 shrink-0 text-[11px]"
            >
              <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                data-testid="doc-tab-hub"
                onClick={() => setActiveTab('design-hub')}
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-t border-t-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'design-hub'
                    ? 'border-[#20B1C8] bg-[var(--bg-panel)] text-[#20B1C8] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{t(lang, 'docTab.hub')}</span>
              </button>

              <span className="h-4 w-px bg-[var(--border-subtle)] mx-1 shrink-0" aria-hidden="true" />

              {activeSheets.map((sh, idx) => {
                const isAct = activeTab === 'schematic' && currentSheet.id === sh.id;
                return (
                  <button
                    key={`doctab-${sh.id}`}
                    type="button"
                    data-testid={`doc-tab-sheet-${idx + 1}`}
                    onClick={() => {
                      handleSelectSheet(sh.id);
                      setActiveTab('schematic');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-t border-t-2 transition-colors whitespace-nowrap shrink-0 ${
                      isAct
                        ? 'border-[#20B1C8] bg-[var(--bg-panel)] text-[var(--text-primary)] font-semibold'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#20B1C8]" />
                    <span>
                      {idx + 1}. {sh.name}.SchDoc
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  handleAddSheet();
                  setActiveTab('schematic');
                }}
                title={t(lang, 'sch.newSheet')}
                aria-label={t(lang, 'sch.newSheet')}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[#20B1C8] hover:bg-[var(--bg-hover)] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              <span className="h-4 w-px bg-[var(--border-subtle)] mx-1 shrink-0" aria-hidden="true" />

              <button
                type="button"
                data-testid="doc-tab-pcb"
                onClick={() => setActiveTab('pcb')}
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-t border-t-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'pcb'
                    ? 'border-[#E6A444] bg-[var(--bg-panel)] text-[#E6A444] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                }`}
              >
                <CircuitBoard className="w-3.5 h-3.5 text-[#E6A444]" />
                <span>Board.PcbDoc</span>
                <span className="font-mono text-[9.5px] opacity-80">
                  {project.pcb.stackup.layers}L
                </span>
                {ecoChanges.length > 0 && (
                  <span className="px-1 rounded bg-[#E6A444] text-[#0B121F] font-mono text-[9px] font-bold">
                    ECO {ecoChanges.length}
                  </span>
                )}
              </button>
              </div>
              {isEditor && (
                <>
                  <PanelsMenu
                    tr={lang === 'tr'}
                    api={layoutApi}
                    available={availablePanels}
                    panels={panelDefs}
                    bars={editorBars}
                    opens="down"
                    testId="panels-menu-btn"
                  />
                  <button
                    type="button"
                    data-testid="wide-mode-btn"
                    aria-pressed={layoutApi.focus}
                    onClick={() => setFocus((f) => !f)}
                    title={lang === 'tr' ? 'Yalnız çizim alanı (F11)' : 'Drawing area only (F11)'}
                    className={`inline-flex items-center gap-1.5 px-2 h-6 rounded border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      layoutApi.focus
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan)] text-[#07101C]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {layoutApi.focus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    {layoutApi.focus ? (lang === 'tr' ? 'Normal alan' : 'Exit wide') : lang === 'tr' ? 'Geniş alan' : 'Wide area'}
                  </button>
                </>
              )}
            </div>
          )}

          <main className="flex-1 min-h-0 overflow-hidden">
            {activeTab === 'home' && (
              <HomeWorkspace
                lang={lang}
                projects={workspace.projects}
                activeProject={project}
                ercIssues={ercIssues}
                drcIssues={drcIssues}
                onSwitchProject={handleSwitchProject}
                onCloseProject={handleRequestCloseProject}
                onAddTemplateProject={handleAddTemplateProject}
                onImportProjectFile={() => setOpenProjectOpen(true)}
                onLaunchModule={handleLaunchModule}
                onOpenThemeCustomizer={() => setThemeModalOpen(true)}
                onOpenPrototypeGallery={() => setPrototypeModalOpen(true)}
              />
            )}
            {activeTab === 'design-hub' && (
              <DesignStudioHub
                lang={lang}
                project={project}
                nets={nets}
                ercIssues={ercIssues}
                drcIssues={drcIssues}
                ecoChanges={ecoChanges}
                acResult={acResult}
                onOpenSchematicSheet={(sheetId) => {
                  handleSelectSheet(sheetId);
                  setActiveTab('schematic');
                }}
                onAddSchematicSheet={() => {
                  handleAddSheet();
                  setActiveTab('schematic');
                }}
                onOpenPcb={(opts) => handleLaunchModule('pcb', opts)}
                onApplyEco={() => handleApplyEco()}
                onLaunchModule={handleLaunchModule}
                onAddNewProject={() => handleAddTemplateProject('blank')}
                onImportProject={() => setOpenProjectOpen(true)}
                onOpenPrototypeGallery={() => setPrototypeModalOpen(true)}
              />
            )}
            {activeTab === 'analysis-hub' && (
              <AnalysisStudioHub
                lang={lang}
                project={project}
                acResult={acResult}
                ercIssues={ercIssues}
                drcIssues={drcIssues}
                onLaunchModule={handleLaunchModule}
              />
            )}
            {activeTab === 'guide' && (
              <UserGuideStudio
                lang={lang}
                onChangeLang={setLang}
                onLaunchModule={handleLaunchModule}
              />
            )}
            {activeTab === 'schematic' && (
              <SchematicStudio
                propertiesSlot={propertiesSlot}
                selectionRef={schSelection}
                onNotify={notify}
                onHighlightNet={setHighlightedNet}
                onCommand={(cmd) =>
                  ({
                    'place-symbol': () => menuActions.onOpenDialog('place-symbol'),
                    paste: () => menuActions.onPaste(),
                    'select-all': menuActions.onSelectAll,
                    rotate: () => selectedUuid && handleRotateComponent(selectedUuid),
                    mirror: () => selectedUuid && handleMirrorComponent(selectedUuid),
                    'cross-probe': menuActions.onCrossProbePcb,
                    cut: menuActions.onCut,
                    copy: menuActions.onCopy,
                    duplicate: menuActions.onDuplicate,
                  })[cmd]()
                }
                lang={lang}
                project={project}
                selectedUuid={selectedUuid}
                group={schGroup}
                onGroupChange={setSchGroup}
                highlightedNet={highlightedNet}
                focusIssue={focusIssue}
                ercIssues={ercIssues}
                tool={schematicTool}
                prefs={schematicPrefs}
                zoomSignal={zoomSignal}
                svgExportRef={svgExportRef}
                onChangeTool={setSchematicTool}
                onSelect={(u) => {
                  setSelectedUuid(u);
                  setSchGroup([]);
                }}
                onLiveEdit={handleLiveSchematic}
                onEdit={handleEditSchematic}
                bars={layoutApi.stored.bars}
                onShowProperties={() => revealPanel('properties')}
                onCommitDragSnapshot={handleCommitDragSnapshot}
                onRotateComponent={handleRotateComponent}
                onMirrorComponent={handleMirrorComponent}
                onDeleteComponent={handleDeleteComponent}
                onAddComponent={handleAddComponent}
                onAddWire={handleAddWire}
                onRenameNet={handleRenameNet}
                onPickNet={setPickedNet}
                onDeleteWire={handleDeleteWire}
                onAddAnnotation={handleAddAnnotation}
                onUpdateAnnotation={handleUpdateAnnotation}
                onDeleteAnnotation={handleDeleteAnnotation}
                onUpdateSheet={handleUpdateSheet}
                onSelectSheet={handleSelectSheet}
                onAddSheet={handleAddSheet}
                onRenameSheet={handleRenameSheet}
                onDeleteSheet={handleDeleteSheet}
                onLoadPreset={handleAddTemplateProject}
                onCursorMove={setCursorInfo}
                libraryRevision={libraryRevision}
              />
            )}
            {activeTab === 'pcb' && (
              <PcbStudio
                toolRequest={boardTool}
                lang={lang}
                project={project}
                selectedUuid={selectedUuid}
                highlightedNet={highlightedNet}
                ecoChanges={ecoChanges}
                drcIssues={drcIssues}
                openImpedanceSignal={openImpedanceSignal}
                focusIssue={focusIssue}
                bars={layoutApi.stored.bars}
                viewSlot={viewSlot}
                propertiesSlot={propertiesSlot}
                onRenameNet={handleRenameNet}
                onPickNet={setPickedNet}
                floatProperties={wide || layoutApi.panelsHidden || layoutApi.stored.panels.properties.mode === 'closed'}
                viewOpen={layoutApi.isVisible('view', availablePanels)}
                onToggleView={() => layoutApi.toggle('view', availablePanels)}
                onShowView={() => revealPanel('view')}
                onShowProperties={() => revealPanel('properties')}
                onHighlightNet={setHighlightedNet}
                onSelect={setSelectedUuid}
                onApplyEco={handleApplyEco}
                onLivePcb={handleLivePcb}
                onCommitDragSnapshot={handleCommitDragSnapshot}
                onRotateFootprint={handleRotateFootprint}
                onFlipFootprint={handleFlipFootprint}
                onToggleLockFootprint={handleToggleLockFootprint}
                onUpdateRules={handleUpdateRules}
                onAddTrack={handleAddTrack}
                onDeleteTrack={handleDeleteTrack}
                onAddVia={handleAddVia}
                onToggleGndPour={handleToggleGndPour}
                onAlignHorizontal={handleAlignPcbHorizontal}
                onAutoArrange={handleAutoArrangePcb}
                onChangeStackup={handleChangeStackup}
                onUpdatePcbBoard={handleUpdatePcbBoard}
                onInsertDesignBlock={handleInsertDesignBlock}
                onNotify={notify}
                onDownloadText={handleDownloadText}
                onDownloadBytes={handleDownloadBytes}
                onCursorMove={setCursorInfo}
              />
            )}
            {activeTab === 'simulation' && (
              <SimulationStudio
                lang={lang}
                project={project}
                acResult={acResult}
                tranResult={tranResult}
                onRerunSimulation={() => setSimTrigger((n) => n + 1)}
                onDownloadText={handleDownloadText}
              />
            )}
            {activeTab === 'rf' && (
              <RfStudio lang={lang} onDownloadText={handleDownloadText} />
            )}
            {activeTab === 'manufacturing' && (
              <ManufacturingStudio
                lang={lang}
                project={project}
                ercIssues={ercIssues}
                drcIssues={drcIssues}
                ecoChanges={ecoChanges}
                onDownloadText={handleDownloadText}
                onDownloadBytes={handleDownloadBytes}
                onSelectVariant={handleSelectVariant}
                onToggleComponentDnp={handleToggleComponentDnp}
                onOpenPcb={() => setActiveTab('pcb')}
                onApplyEco={() => handleApplyEco()}
                onAutoRoute={() => {
                  const res = autoRouteProject(project);
                  commitProject(() => res.project);
                  notify(
                    lang !== 'tr'
                      ? `Auto-Router routed ${res.routedConnections}/${res.totalAttempted} connections.`
                      : `Otomatik Yönlendirici ${res.routedConnections}/${res.totalAttempted} bağlantıyı tamamladı.`
                  );
                }}
              />
            )}
            {activeTab === 'ai-studio' && (
              <AiCommandStudio
                lang={lang}
                project={project}
                canUndo={past.length > 0}
                aiControl={aiControl}
                onUndo={handleUndo}
                onUpdateAiControl={handleUpdateAiControl}
                onRunAutoDesign={handleRunAutoDesign}
                onOpenSettings={() => setActiveDialog('preferences')}
                onExecuteAiActions={handleExecuteAiActions}
                onLaunchModule={handleLaunchModule}
              />
            )}
            {activeTab === 'library' && (
              <LibraryProjectStudio
                lang={lang}
                project={project}
                customLibraries={customLibraries}
                libraryRevision={libraryRevision}
                onAddComponentToSchematic={handleAddComponent}
                onAddLibraryPack={handleAddLibraryPack}
                onToggleLibraryPack={handleToggleLibraryPack}
                onDeleteLibraryPack={handleDeleteLibraryPack}
                onAddCustomComponent={handleAddCustomComponent}
                onAddCustomFootprint={handleAddCustomFootprint}
                onImportProjectJson={handleImportProjectJson}
                onDownloadText={handleDownloadText}
              />
            )}
          </main>

        </WorkspaceFrame>
      </div>

      {/* Interactive Menu Dialogs (Place Symbol, Find & Replace, Symbol Fields, Page Settings, Setup, Hotkeys, Help) */}
      <SchematicDialogs
        lang={lang}
        onChangeLanguage={setLang}
        dialog={activeDialog}
        initialFindMode={findDialogMode}
        project={project}
        selectedComponent={selectedComponent}
        prefs={schematicPrefs}
        isDark={isDark}
        onClose={() => setActiveDialog(null)}
        onAddComponent={handleAddComponent}
        libraryRevision={libraryRevision}
        onUpdateComponent={handleUpdateComponent}
        onJumpToMatch={(sheetId, uuid, kind) => {
          handleSelectSheet(sheetId);
          setActiveTab('schematic');
          if (kind === 'component') setSelectedUuid(uuid);
        }}
        onApplyFindReplace={(query, replaceWith, field) => {
          const res = findAndReplaceInSchematic(project, query, {
            field,
            replaceWith,
            applyReplace: true,
          });
          if (res.updatedProject && res.replacedCount > 0) {
            commitProject(() => res.updatedProject!);
            notify(`"${query}" → "${replaceWith}" (${res.replacedCount} değişiklik).`);
          }
        }}
        onUpdateSheet={handleUpdateSheet}
        onReorderSheets={handleReorderSheets}
        onAddSheet={handleAddSheet}
        onDeleteSheet={handleDeleteSheet}
        onUpdatePrefs={(patch) => setSchematicPrefs((prev) => ({ ...prev, ...patch }))}
        onToggleTheme={handleToggleQuickTheme}
        aiControl={aiControl}
        onUpdateAiControl={handleUpdateAiControl}
        onRunAutoDesign={handleRunAutoDesign}
        onLaunchAiStudio={() => setActiveTab('ai-studio')}
      />

      {/* Multi-Theme & Accent Color Customizer Modal */}
      {themeModalOpen && (
        <ThemeCustomizerModal
          lang={lang}
          config={themeConfig}
          onChange={setThemeConfig}
          onClose={() => setThemeModalOpen(false)}
        />
      )}

      {/* Ready-to-Use Circuit & Fabrication PCB Prototypes Gallery */}
      {prototypeModalOpen && (
        <PrototypeGalleryModal
          lang={lang}
          onSelectPrototype={(id, targetTab) => handleAddTemplateProject(id, targetTab)}
          onClose={() => setPrototypeModalOpen(false)}
        />
      )}

      {/* Searchable Keyboard Command Palette (Ctrl+K, PRD UX-03) */}
      <CommandPalette
        open={paletteOpen}
        lang={lang}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
      />

      {pendingCloseProjectId &&
        (() => {
          const target = workspace.projects.find((p) => p.uuid === pendingCloseProjectId);
          if (!target) return null;
          return (
            <CloseProjectDialog
              lang={lang}
              project={target}
              state={files.stateOf(target)}
              target={files.records[target.uuid]?.label ?? (files.folder ? `${files.folder.label} › ${projectFileName(target.name)}` : null)}
              busy={closingBusy}
              onSave={async () => {
                setClosingBusy(true);
                const done = await files.save(target);
                setClosingBusy(false);
                if (done) handleCloseProject(target.uuid);
              }}
              onDiscard={() => handleCloseProject(target.uuid)}
              onClose={() => setPendingCloseProjectId(null)}
            />
          );
        })()}
      {newProjectOpen && (
        <NewProjectDialog
          lang={lang}
          takenNames={workspace.projects.map((p) => cleanProjectName(p.name))}
          folder={files.folder}
          onChooseFolder={menuActions.onChooseSaveFolder}
          onCreate={(o) => void handleCreateProject(o)}
          onOpenGallery={() => {
            setNewProjectOpen(false);
            setPrototypeModalOpen(true);
          }}
          onClose={() => setNewProjectOpen(false)}
        />
      )}
      {openProjectOpen && (
        <OpenProjectDialog
          lang={lang}
          folder={files.folder}
          onChooseFolder={files.chooseFolder}
          onOpen={(ref) => void handleOpenFile(ref)}
          onClose={() => setOpenProjectOpen(false)}
        />
      )}

      {/* Quiet Desktop Coordinate & Rule Summary Strip (Real Workspace Data Only) */}
      {(!isEditor || layoutApi.stored.bars.status) && (
      <footer className="h-7 px-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-shell)] flex items-center justify-between text-[11px] text-[var(--text-muted)] shrink-0">
        <div className="flex items-center gap-2.5 font-mono tabular-nums truncate">
          <span className="text-[var(--text-secondary)] font-semibold">HendeseLab EDA</span>
          <span className="opacity-40" aria-hidden="true">|</span>
          {statusNotice ? (
            <span style={{ color: 'var(--accent-cyan)' }} className="font-medium" data-testid="status-notice">
              {statusNotice}
            </span>
          ) : (
            <span className="truncate">
              {cursorInfo || `${t(lang, 'home.activeWorkspace')}: ${project.name}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
          <button
            type="button"
            data-testid="save-state"
            data-state={files.states[project.uuid] ?? 'new'}
            title={files.records[project.uuid]?.label ?? (lang !== 'tr' ? 'Not saved to a file yet' : 'Henüz bir dosyaya kaydedilmedi')}
            onClick={menuActions.onSaveProject}
            className={`inline-flex items-center gap-1 hover:underline ${files.states[project.uuid] === 'saved' ? 'text-[var(--text-muted)]' : 'text-[#E6A444]'}`}
          >
            <Save className="w-3 h-3" />
            {files.states[project.uuid] === 'saved' ? (lang !== 'tr' ? 'Saved' : 'Kaydedildi') : lang !== 'tr' ? 'Not saved' : 'Kaydedilmedi'}
          </button>
          <span className="opacity-40" aria-hidden="true">|</span>
          <span
            className={`inline-flex items-center gap-1 ${
              ercErr === 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {ercErr === 0 ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            ERC: {ercErr} {t(lang, 'footer.erc')}
          </span>
          <span className="opacity-40" aria-hidden="true">|</span>
          <span
            className={`inline-flex items-center gap-1 ${
              drcErr === 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {drcErr === 0 ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            DRC: {drcErr} {t(lang, 'footer.drc')}
          </span>
          <span className="opacity-40 hidden sm:inline" aria-hidden="true">|</span>
          <span className="hidden sm:inline text-[var(--text-secondary)]">
            {pickLocale(lang, {
              tr: 'Hazır',
              en: 'Ready',
              de: 'Bereit',
              fr: 'Prêt',
              es: 'Listo',
              it: 'Pronto',
            })}
          </span>
          {!isHubView && (
            <PanelsMenu
              tr={lang === 'tr'}
              api={layoutApi}
              available={availablePanels}
              panels={panelDefs}
              bars={isEditor ? editorBars : []}
              opens="up"
              testId="panels-status-btn"
            />
          )}
        </div>
      </footer>
      )}
    </div>
  );
}
