import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ruler,
  RotateCw,
  FlipVertical2,
  Trash2,
  Layers,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  ZoomIn,
  ZoomOut,
  Focus,
  AlignCenterHorizontal,
  LayoutGrid,
  Download,
  FileUp,
  Grid,
  Cpu,
  SquareStack,
  CornerDownRight,
  Box,
  SlidersHorizontal,
  X,
  Layers2,
  Lock,
  Unlock,
  ShieldCheck,
  ChevronDown,
  Flame,
  Wand2,
  Eraser,
} from 'lucide-react';
import { t, type Language } from '../core/i18n';
import type {
  CopperLayer,
  CopperPourConfig,
  DesignRule,
  EcoChange,
  FootprintDefinition,
  ImpedanceMode,
  PcbBoard,
  PcbGraphicItem,
  PcbGridConfig,
  PcbGridTarget,
  PcbLayerId,
  PcbTrack,
  PcbVia,
  ProjectGraph,
  RoutePosture,
  RuleIssue,
  ThermalReliefConnection,
  ViaProtectionType,
} from '../core/types';
import {
  COPPER_LAYER_COLORS,
  COPPER_LAYER_LABELS,
  COPPER_LAYER_SHORT,
  getActiveCopperLayers,
  STACKUP_PRESETS,
  mmToNm,
  nmToMm,
} from '../core/library';
import {
  calculateLayerImpedance,
  extractNets,
  synthesizeTrackWidthForImpedance,
} from '../core/math';
import {
  computeRouteSegment,
  evaluatePowerPourAndThermalDrc,
  generateKicadPcbSExpr,
  getFootprintPadsWorldMm,
  resolveFootprintDef,
} from '../core/edaRules';
import {
  getProjectNetClasses,
  getProjectPourConfig,
  getProjectRules,
  resolveEffectiveConstraints,
} from '../core/services';
import { applyDxfOutlineToBoard, type DxfImportResult } from '../core/dxfImporter';
import {
  alignOrDistributeFootprints,
  autoRouteProject,
  generateDiffPairTracks,
  splitTrackAtPoint,
  type AlignMode,
} from '../core/pcbCadTools';
import { getEffectiveZones, islandToSvgPath, withBoardPourAsZone } from '../core/copperPour';
import { nearestSegment, pullPoint, pullSegment, tidyPath } from '../core/polylineEdit';
import { type TrackGrip, addTrackCorner, cleanTracks, dragTrackCorner, dragTrackSegment, dragVia, gripAt, legsOf, removeTrackCorner } from '../core/trackEditing';
import { type AreaKind, addAreaCorner, addZone, areaFromGraphic, areaRings, closedOutline, cutZone, dragAreaCorner, dragAreaEdge, mergeZones, removeAreaCorner, removeOpening } from '../core/zoneEditing';
import { fenceTrack, stitchZone, trackWidthFor, viaSizeFor } from '../core/viaStitching';
import { ContextMenu, type ContextItem } from './ContextMenu';
import { findRouteConflict } from '../core/liveDrc';
import { getPcbAnalysis } from '../core/pcbAnalysis';
import { useSettledProject } from '../hooks/useSettledProject';
import {
  DxfImportModal,
  FootprintWizardModal,
  LengthAndBlocksModal,
} from './PcbCadModals';
import { Pcb3DViewer } from './Pcb3DViewer';
import { dimensionOffsetAt, graphicHandles, keepoutPoly } from '../core/boardGraphics';
import { type BoardTable, boardTableRows, overallDimensions } from '../core/boardNotes';
import { addGraphics, editGraphics, getBoardGraphics, getEdgeGraphics, replaceOuterProfile, resolveBoardProfile } from '../core/boardOutline';
import { type PtMm, polyBox } from '../core/geometry';
import { DEFAULT_GRID_CONFIG, displayMultiple, formatLength, formatStep, gridStep, gridStepFor, snapToGrid, stepGrid } from '../core/pcbGrid';
import { LAYER_PRESETS, getBoardLayers, getLayerInfo, isCopperLayer, layersOfPreset } from '../core/pcbLayers';
import { cutoutToPoly, getBoardOutlineMm } from '../core/pcbModel';
import {
  type PcbItemKey,
  type PickContext,
  areaBox,
  deleteItems,
  pourAt,
  dragGraphicHandle,
  duplicateItems,
  itemKey,
  keyKind,
  keyUuid,
  moveItems,
  netItems,
  pickAt,
  pickInBox,
  rotateItems90,
  selectionBox,
  uuidsOf,
} from '../core/pcbSelection';
import { ALL_TECH_LAYER_IDS, BoardDrawings, GraphicShape, PX_PER_MM, pathOf } from './pcb/BoardDrawings';
import { BoardShapePanel } from './pcb/BoardShapePanel';
import { FootprintGhost, FootprintPicker } from './pcb/FootprintPicker';
import { GridPanel } from './pcb/GridPanel';
import { LayersTab, NetsTab, ObjectsTab, ViewFooter } from './pcb/AppearancePanel';
import { type PcbObjectKey, type SavedViewport, usePcbView, useViewports } from './pcb/pcbView';
import { PropertiesPanel } from './pcb/PropertiesPanel';
import { CopperNames, type NamedPad } from './pcb/CopperNames';
import type { ApplyNetRename } from './NetNameEditor';
import { ToolGroup, ToolbarRow } from './layout/ToolbarRow';
import type { WorkspaceLayout } from '../core/workspaceLayout';
import { ICON, type StripItem, ToolStrip } from './pcb/ToolStrip';

const RULER_SIZE = 22;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 80;
/** Pointer travel (screen px) that turns a press into a drag */
const DRAG_PX = 4;

type DrawTool =
  | 'draw-line'
  | 'draw-arc'
  | 'draw-rect'
  | 'draw-circle'
  | 'draw-polygon'
  | 'draw-bezier'
  | 'draw-text'
  | 'draw-textbox'
  | 'draw-table'
  | 'draw-dimension'
  | 'draw-zone'
  | 'draw-cutout'
  | 'draw-rulearea';

type PcbTool =
  | 'select'
  | 'pan'
  | 'route'
  | 'diff-route'
  | 'via'
  | 'cut-track'
  | 'delete-track'
  | 'measure'
  | 'place-footprint'
  | 'local-ratsnest'
  | 'set-origin'
  | DrawTool;

/** Points a drawing needs before it is complete; polygons end on a double click or on the first point */
const POINTS_NEEDED: Record<DrawTool, number> = {
  'draw-line': 2,
  'draw-arc': 3,
  'draw-rect': 2,
  'draw-circle': 2,
  'draw-polygon': Infinity,
  'draw-bezier': 4,
  'draw-text': 1,
  'draw-textbox': 2,
  'draw-table': 1,
  'draw-dimension': 3,
  'draw-zone': Infinity,
  'draw-cutout': Infinity,
  'draw-rulearea': Infinity,
};
/** Tools that end in a closed area on copper */
const isAreaTool = (t: PcbTool) => t === 'draw-zone' || t === 'draw-cutout' || t === 'draw-rulearea';
const isDrawTool = (t: PcbTool): t is DrawTool => t.startsWith('draw-');

const LAYER_LINE_MM: Partial<Record<PcbLayerId, number>> = { 'Edge.Cuts': 0.15, 'F.CrtYd': 0.05, 'B.CrtYd': 0.05, 'F.Fab': 0.1, 'B.Fab': 0.1 };

interface PadTarget {
  fpUuid: string;
  refdes: string;
  pinNumber: string;
  netName: string | null;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  layer: 'F.Cu' | 'B.Cu' | 'All';
  drilled: boolean;
  index: number;
}

interface PcbStudioProps {
  onRenameNet: ApplyNetRename;
  /** Net of the selected copper, for the properties panel */
  onPickNet: (name: string | null) => void;
  lang: Language;
  project: ProjectGraph;
  selectedUuid: string | null;
  highlightedNet: string | null;
  ecoChanges: EcoChange[];
  drcIssues: RuleIssue[];
  openImpedanceSignal?: number;
  /** Tool chosen in the main menu; `seq` changes on every request */
  toolRequest?: { tool: PcbTool; seq: number } | null;
  /** Violation to centre and pulse; `seq` changes on every request */
  focusIssue?: { issue: RuleIssue; seq: number } | null;
  /** Bars the user keeps on screen */
  bars: WorkspaceLayout['bars'];
  /** Docked panels this editor fills */
  viewSlot: HTMLElement | null;
  propertiesSlot: HTMLElement | null;
  /** No properties panel on screen by choice: show them in a small box over the board */
  floatProperties: boolean;
  viewOpen: boolean;
  onToggleView: () => void;
  onShowView: () => void;
  onShowProperties: () => void;
  onHighlightNet?: (net: string | null) => void;
  onSelect: (uuid: string | null) => void;
  onApplyEco: (selectedComponentUuids?: string[]) => void;
  /** Board state while something is being dragged; becomes an undo step with onCommitDragSnapshot */
  onLivePcb: (pcb: PcbBoard) => void;
  onCommitDragSnapshot: (beforeSnapshot: ProjectGraph) => void;
  onRotateFootprint: (uuid: string) => void;
  onFlipFootprint: (uuid: string) => void;
  onToggleLockFootprint?: (uuid: string) => void;
  onUpdateRules?: (rules: DesignRule[]) => void;
  onAddTrack: (track: PcbTrack) => void;
  onDeleteTrack: (uuid: string) => void;
  onAddVia: (via: PcbVia) => void;
  onToggleGndPour: () => void;
  onAlignHorizontal: () => void;
  onAutoArrange: () => void;
  onChangeStackup: (stackupName: string) => void;
  onUpdatePcbBoard?: (
    updater: (pcb: PcbBoard) => PcbBoard,
    auditAction?: string,
    auditDetail?: string
  ) => void;
  onInsertDesignBlock?: (blockId: string) => void;
  onNotify?: (msg: string) => void;
  onDownloadText: (filename: string, content: string) => void;
  onDownloadBytes?: (filename: string, bytes: Uint8Array, mimeType?: string) => void;
  onCursorMove: (coordText: string) => void;
}

function drawHint(tool: DrawTool, n: number, tr: boolean): string {
  const T: Record<DrawTool, [string, string]> = {
    'draw-line': ['Basılı tutup sürükleyin ya da nokta nokta tıklayın · Esc: bitir', 'Press and drag, or click point by point · Esc: finish'],
    'draw-rect': ['Köşeden köşeye sürükleyin', 'Drag from corner to corner'],
    'draw-circle': ['Merkezden dışa sürükleyin', 'Drag from the centre outwards'],
    'draw-arc': [n < 2 ? 'Yayın iki ucunu sürükleyerek verin' : 'Yayın geçeceği noktaya tıklayın', n < 2 ? 'Drag between the two ends' : 'Click a point on the arc'],
    'draw-polygon': ['Köşelere tıklayın · çift tık veya ilk nokta: kapat', 'Click the corners · double click or first point: close'],
    'draw-bezier': [n < 2 ? 'Eğrinin iki ucunu sürükleyerek verin' : `${n - 1}. kontrol noktasına tıklayın`, n < 2 ? 'Drag between the two ends' : `Click control point ${n - 1}`],
    'draw-text': ['Metnin yerine tıklayın', 'Click where the text goes'],
    'draw-textbox': ['Kutunun alanını sürükleyin', 'Drag the box area'],
    'draw-table': ['Tablonun sol üst köşesine tıklayın', 'Click the top-left corner'],
    'draw-dimension': [n < 2 ? 'Ölçülecek iki noktayı sürükleyerek verin' : 'Ölçü çizgisinin yerine tıklayın', n < 2 ? 'Drag between the two points to measure' : 'Click to place the dimension line'],
    'draw-zone': ['Dikdörtgen için sürükleyin, serbest şekil için tıklayın · çift tık: kapat', 'Drag for a rectangle, click for a free shape · double click: close'],
    'draw-cutout': ['Bölgeden çıkarılacak alanı sürükleyin ya da köşe köşe tıklayın · çift tık: kapat', 'Drag the area to take out of the zone, or click its corners · double click: close'],
    'draw-rulearea': ['Dikdörtgen için sürükleyin, serbest şekil için tıklayın · çift tık: kapat', 'Drag for a rectangle, click for a free shape · double click: close'],
  };
  return T[tool][tr ? 0 : 1];
}

/** Tools the main menu can start */
export type BoardTool = PcbTool;

export const PcbStudio: React.FC<PcbStudioProps> = ({
  lang,
  project,
  selectedUuid,
  highlightedNet,
  ecoChanges,
  drcIssues,
  openImpedanceSignal,
  toolRequest,
  focusIssue,
  bars,
  viewSlot,
  propertiesSlot,
  floatProperties,
  onRenameNet,
  onPickNet,
  viewOpen,
  onToggleView,
  onShowView,
  onShowProperties,
  onHighlightNet,
  onSelect,
  onApplyEco,
  onLivePcb,
  onCommitDragSnapshot,
  onRotateFootprint,
  onFlipFootprint,
  onToggleLockFootprint,
  onUpdateRules,
  onAddTrack,
  onDeleteTrack,
  onAddVia,
  onToggleGndPour,
  onAlignHorizontal,
  onAutoArrange,
  onChangeStackup,
  onUpdatePcbBoard,
  onInsertDesignBlock,
  onNotify,
  onDownloadText,
  onDownloadBytes,
  onCursorMove,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [tool, setTool] = useState<PcbTool>('select');
  const [view, patchView] = usePcbView();
  const [viewports, setViewports] = useViewports(project.uuid);
  // The layer being drawn on may be any board layer; routing keeps using the last copper layer
  const [activeLayer, setCopperLayer] = useState<CopperLayer>('F.Cu');
  const [activeLayerId, setActiveLayerId] = useState<PcbLayerId>('F.Cu');
  const [lastArtLayer, setLastArtLayer] = useState<PcbLayerId>('User.Drawings');
  const copperRef = useRef<CopperLayer>('F.Cu');
  const setActiveLayer = useCallback((next: CopperLayer | ((cur: CopperLayer) => CopperLayer)) => {
    const l = typeof next === 'function' ? next(copperRef.current) : next;
    copperRef.current = l;
    setCopperLayer(l);
    setActiveLayerId(l);
  }, []);
  const pickLayer = useCallback(
    (l: PcbLayerId) => {
      if (isCopperLayer(l)) setActiveLayer(l);
      else {
        setActiveLayerId(l);
        setLastArtLayer(l);
      }
    },
    [setActiveLayer]
  );
  /** Width chosen by hand; null follows the net class */
  const [ownWidthMm, setTrackWidthMm] = useState<number | null>(null);
  const [diffGapMm, setDiffGapMm] = useState<number>(0.25);
  const [viaProtection, setViaProtection] = useState<ViaProtectionType>('tented');
  const [posture, setPosture] = useState<RoutePosture>('45-deg');
  const [flipCorner, setFlipCorner] = useState<boolean>(false);
  const [routeNetName, setRouteNetName] = useState<string>('VOUT');
  const classWidthMm = useMemo(() => trackWidthFor(project, routeNetName), [project, routeNetName]);
  const trackWidthMm = ownWidthMm ?? classWidthMm;
  const [zoom, setZoom] = useState<number>(1.05);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 80, y: 76 });
  const [panning, setPanning] = useState<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const [hoverNet, setHoverNet] = useState<{ name: string; what: string; x: number; y: number } | null>(null);
  const hoverTimer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const [view3d, setView3d] = useState<boolean>(false);

  // CAD Modals & Popovers
  const [impedanceModalOpen, setImpedanceModalOpen] = useState<boolean>(false);
  const [dxfModalOpen, setDxfModalOpen] = useState<boolean>(false);
  const [fpWizardOpen, setFpWizardOpen] = useState<boolean>(false);
  const [lengthBlocksOpen, setLengthBlocksOpen] = useState<'length' | 'blocks' | null>(null);
  const [gridPopoverOpen, setGridPopoverOpen] = useState<boolean>(false);
  const [shapePanelOpen, setShapePanelOpen] = useState<boolean>(false);
  const [fpPickerOpen, setFpPickerOpen] = useState<boolean>(false);
  const [placeFpId, setPlaceFpId] = useState<string | null>(null);
  const [tableKind, setTableKind] = useState<BoardTable | 'empty'>('stackup');
  const [alignMenuOpen, setAlignMenuOpen] = useState<boolean>(false);

  const [ecoModalOpen, setEcoModalOpen] = useState<boolean>(false);
  const [ecoSelectedIds, setEcoSelectedIds] = useState<Record<string, boolean>>({});
  const [impTargetOhm, setImpTargetOhm] = useState<number>(50);
  const [impMode, setImpMode] = useState<ImpedanceMode>('single-ended');
  const [impLayer, setImpLayer] = useState<CopperLayer>('F.Cu');
  const [impSpacingMm, setImpSpacingMm] = useState<number>(0.2);

  // Unfinished drawing: fixed points so far, plus where the current chain began
  const [draft, setDraft] = useState<{ tool: DrawTool; pts: PtMm[]; chainStart: PtMm } | null>(null);
  /** Lines of a new board contour that is still open; null when not drawing one */
  const [newContour, setNewContour] = useState<PcbGraphicItem[] | null>(null);

  // Copied items together with the board they came from
  const [pcbClipboard, setPcbClipboard] = useState<{ keys: PcbItemKey[]; pcb: PcbBoard } | null>(null);

  // Grid config persisted on project.pcb.gridConfig with clean local fallback
  const [localGrid, setLocalGrid] = useState<PcbGridConfig>(
    () => project.pcb.gridConfig ?? DEFAULT_GRID_CONFIG
  );
  const gridConfig = useMemo<PcbGridConfig>(
    () => ({ ...DEFAULT_GRID_CONFIG, ...(project.pcb.gridConfig ?? localGrid) }),
    [localGrid, project.pcb.gridConfig]
  );
  const gridMm = gridConfig.stepMm;

  const updateGridConfig = useCallback(
    (next: PcbGridConfig) => {
      setLocalGrid(next);
      onUpdatePcbBoard?.((pcb) => ({ ...pcb, gridConfig: next }));
    },
    [onUpdatePcbBoard]
  );

  // KiCad + Altium Hybrid View Configuration state (Layers | Rules | View Options | Nets)
  const [viewConfigTab, setViewConfigTab] = useState<'layers' | 'rules' | 'options' | 'nets'>('layers');
  const [ruleExplainNet, setRuleExplainNet] = useState<string>('GND');
  const [zoneDraft, setZoneDraft] = useState<{ net: string; layer: CopperLayer }>({ net: 'GND', layer: 'F.Cu' });
  const singleLayerMode = view.inactive !== 'normal';
  const setSingleLayerMode = (next: (cur: boolean) => boolean) =>
    patchView((v) => ({ inactive: next(v.inactive !== 'normal') ? 'dim' : 'normal' }));
  const inactiveOpacity = view.inactive === 'hide' ? 0 : view.inactiveOpacity;
  const isLayerVisible = useCallback(
    (l: PcbLayerId) => !view.hidden.includes(l) && !(view.inactive === 'hide' && l !== activeLayerId && l !== 'Edge.Cuts'),
    [activeLayerId, view.hidden, view.inactive]
  );
  const layerVis = useMemo(
    () => Object.fromEntries(Object.keys(COPPER_LAYER_COLORS).map((l) => [l, !view.hidden.includes(l as CopperLayer)])) as Record<CopperLayer, boolean>,
    [view.hidden]
  );
  const show = view.objects;

  // Track canvas container dimensions for accurate fit-to-board & rulers
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 100 && r.height > 100) {
        setViewportSize({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Open impedance modal automatically when launched from Home Impedance module card
  useEffect(() => {
    if (openImpedanceSignal && openImpedanceSignal > 0) {
      setImpedanceModalOpen(true);
    }
  }, [openImpedanceSignal]);

  const activeCopperLayers = useMemo(
    () => getActiveCopperLayers(project.pcb.stackup),
    [project.pcb.stackup]
  );

  // Pours, ratsnest and markers refresh when editing pauses, so dragging stays smooth
  const analysedProject = useSettledProject(project);
  const analysis = getPcbAnalysis(analysedProject);

  const [autoRouting, setAutoRouting] = useState(false);
  const handleAutoRoute = useCallback(() => {
    if (!onUpdatePcbBoard || autoRouting) return;
    setAutoRouting(true);
    onNotify?.(lang !== 'tr' ? 'Autorouter is searching…' : 'Autorouter çalışıyor…');
    // Give the browser two frames to paint the busy state before the search blocks it
    window.setTimeout(() => {
      try {
        const result = autoRouteProject(project);
        if (result.totalAttempted === 0) {
          onNotify?.(
            lang !== 'tr'
              ? 'All ratsnest connections are already routed.'
              : 'Tüm ratsnest bağlantıları zaten yönlendirilmiş.'
          );
          return;
        }
        onUpdatePcbBoard(
          () => result.project.pcb,
          'Otomatik Yönlendirme (Auto-Route)',
          `${result.routedConnections}/${result.totalAttempted} bağlantı yönlendirildi (+${result.addedTracks} yol, +${result.addedVias} via)`
        );
        const open = result.failedNets.length
          ? lang !== 'tr'
            ? ` · still open: ${result.failedNets.join(', ')}`
            : ` · açık kalan: ${result.failedNets.join(', ')}`
          : '';
        onNotify?.(
          (lang !== 'tr'
            ? `Auto-Routed ${result.routedConnections}/${result.totalAttempted} links (+${result.addedTracks} tracks, +${result.addedVias} vias)`
            : `Otomatik Yönlendirme: ${result.routedConnections}/${result.totalAttempted} bağlantı (+${result.addedTracks} yol, +${result.addedVias} via)`) + open
        );
      } finally {
        setAutoRouting(false);
      }
    }, 40);
  }, [autoRouting, lang, onNotify, onUpdatePcbBoard, project]);

  const [confirmRipUpAll, setConfirmRipUpAll] = useState(false);

  const handleRipUpTracks = useCallback(() => {
    if (!onUpdatePcbBoard) return;
    const prevTracks = project.pcb.tracks.length;
    const prevVias = project.pcb.vias.length;
    if (prevTracks === 0 && prevVias === 0) return;
    if (!confirmRipUpAll) {
      setConfirmRipUpAll(true);
      window.setTimeout(() => setConfirmRipUpAll(false), 4500);
      return;
    }
    setConfirmRipUpAll(false);
    onUpdatePcbBoard(
      (pcb) => ({ ...pcb, tracks: [], vias: [] }),
      'Tüm PCB Yolları Temizlendi (Rip-Up All)',
      `${prevTracks} yol ve ${prevVias} via temizlendi.`
    );
    setSel([]);
    onNotify?.(
      lang !== 'tr'
        ? `Cleared all ${prevTracks} tracks and ${prevVias} vias`
        : `Tüm ${prevTracks} bakır yol ve ${prevVias} via temizlendi`
    );
  }, [confirmRipUpAll, lang, onNotify, onUpdatePcbBoard, project.pcb.tracks.length, project.pcb.vias.length]);

  // Reset activeLayer / impLayer cleanly if stackup switches to fewer layers
  useEffect(() => {
    if (!activeCopperLayers.includes(activeLayer)) {
      setActiveLayer('F.Cu');
    }
    if (!activeCopperLayers.includes(impLayer)) {
      setImpLayer('F.Cu');
    }
  }, [activeCopperLayers, activeLayer, impLayer]);

  /** Items being moved right now */
  const [moving, setMoving] = useState<{ fps: Set<string>; detached: boolean } | null>(null);
  const [boxDrag, setBoxDrag] = useState<{ from: PtMm; to: PtMm } | null>(null);
  type Handle = { kind: 'gfx' | 'zone' | 'keepout' | 'track'; uuid: string; index: number; at: PtMm; ring?: number; edge?: boolean };
  const [menu, setMenu] = useState<{ x: number; y: number; at: PtMm; hit: PcbItemKey | null } | null>(null);
  /** Zone an opening is being drawn for */
  const cutTarget = useRef<string | null>(null);
  const [stitch, setStitch] = useState({ pitchMm: 5, fencePitchMm: 2, fenceGapMm: 0.5 });
  /** What the pressed left button is doing */
  const press = useRef<
    | null
    | { mode: 'pending-move' | 'move'; keys: PcbItemKey[]; ref: PtMm; target?: PcbGridTarget; cx: number; cy: number; base: ProjectGraph; last: string }
    | { mode: 'box'; from: PtMm; cx: number; cy: number; moved: boolean; clicked: PcbItemKey | null; add: boolean; remove: boolean }
    | { mode: 'handle'; handle: Handle; cx: number; cy: number; base: ProjectGraph; moved: boolean }
    | { mode: 'draw'; cx: number; cy: number }
    | { mode: 'route'; cx: number; cy: number }
    | { mode: 'measure'; cx: number; cy: number }
    | { mode: 'copper'; key: PcbItemKey; grip: TrackGrip | null; grab: PtMm; cx: number; cy: number; base: ProjectGraph; last: string }
    | { mode: 'path'; corner: number; segment: number; points: Array<{ xMm: number; yMm: number }>; at: { xMm: number; yMm: number }; finish: boolean; cx: number; cy: number; moved: boolean }
  >(null);
  /** Clearance that the copper being pulled breaks */
  const [dragConflict, setDragConflict] = useState<ReturnType<typeof findRouteConflict>>(null);

  // Multi-waypoint KiCad interactive router state
  const [routePoints, setRoutePoints] = useState<Array<{ xMm: number; yMm: number }>>([]);
  const [hoverMm, setHoverMm] = useState<{ xMm: number; yMm: number }>({ xMm: 0, yMm: 0 });
  const [snappedPad, setSnappedPad] = useState<PadTarget | null>(null);
  const [rawSel, setSel] = useState<PcbItemKey[]>([]);
  // Items removed by undo, ECO or the autorouter silently leave the selection
  const sel = useMemo(() => {
    if (rawSel.length === 0) return rawSel;
    const { pcb } = project;
    const have = new Set<string>([
      ...pcb.footprints.map((f) => itemKey('fp', f.uuid)),
      ...pcb.tracks.map((t) => itemKey('track', t.uuid)),
      ...pcb.vias.map((v) => itemKey('via', v.uuid)),
      ...getBoardGraphics(pcb).map((g) => itemKey('gfx', g.uuid)),
      ...getEffectiveZones(project).map((z) => itemKey('zone', z.uuid)),
      ...(pcb.keepoutZones ?? []).map((k) => itemKey('keepout', k.uuid)),
    ]);
    const kept = rawSel.filter((k) => have.has(k) || keyKind(k) === 'pad');
    return kept.length === rawSel.length ? rawSel : kept;
  }, [project, rawSel]);
  const selIds = useMemo(() => new Set(sel.map(keyUuid)), [sel]);
  const selectedTrackUuids = useMemo(() => [...uuidsOf(sel, 'track')], [sel]);
  const [hoveredTrackUuid, setHoveredTrackUuid] = useState<string | null>(null);
  const [localRats, setLocalRats] = useState<Set<string>>(new Set());

  /** Select board items; a single part is also selected in the schematic and the inspector */
  const select = useCallback(
    (keys: PcbItemKey[]) => {
      setSel(keys);
      onSelect(keys.length === 1 && keyKind(keys[0]) === 'fp' ? keyUuid(keys[0]) : null);
    },
    [onSelect]
  );
  useEffect(() => {
    setSel((cur) => {
      if (selectedUuid) {
        const k = itemKey('fp', selectedUuid);
        return cur.length === 1 && cur[0] === k ? cur : [k];
      }
      return cur.length === 1 && keyKind(cur[0]) === 'fp' ? [] : cur;
    });
  }, [selectedUuid]);

  const selectedTracks = useMemo(() => {
    const idSet = new Set(selectedTrackUuids);
    return project.pcb.tracks.filter((trk) => idSet.has(trk.uuid));
  }, [project.pcb.tracks, selectedTrackUuids]);

  const selectedTrackLengthMm = useMemo(() => {
    let total = 0;
    for (const trk of selectedTracks) {
      for (let i = 1; i < trk.points.length; i++) {
        const dx = nmToMm(trk.points[i].xNm - trk.points[i - 1].xNm);
        const dy = nmToMm(trk.points[i].yNm - trk.points[i - 1].yNm);
        total += Math.hypot(dx, dy);
      }
    }
    return total;
  }, [selectedTracks]);

  const handleDeleteSelectedTracks = useCallback(() => {
    if (selectedTrackUuids.length === 0) return;
    const count = selectedTrackUuids.length;
    if (count === 1) {
      onDeleteTrack(selectedTrackUuids[0]);
    } else if (onUpdatePcbBoard) {
      const idSet = new Set(selectedTrackUuids);
      onUpdatePcbBoard(
        (pcb) => ({ ...pcb, tracks: pcb.tracks.filter((trk) => !idSet.has(trk.uuid)) }),
        'Seçili Bakır Yollar Silindi',
        `${count} seçili bakır yol silindi.`
      );
    } else {
      selectedTrackUuids.forEach((id) => onDeleteTrack(id));
    }
    setSel([]);
    onNotify?.(
      lang !== 'tr'
        ? `Deleted ${count} selected track${count > 1 ? 's' : ''}`
        : `${count} seçili bakır yol silindi`
    );
  }, [lang, onDeleteTrack, onNotify, onUpdatePcbBoard, selectedTrackUuids]);

  const handleDeleteSelectedTrackNet = useCallback(() => {
    const primary = selectedTracks[0];
    if (!primary || !onUpdatePcbBoard) return;
    const netName = primary.netName;
    const matchingCount = project.pcb.tracks.filter((t) => t.netName === netName).length;
    if (matchingCount === 0) return;
    onUpdatePcbBoard(
      (pcb) => ({ ...pcb, tracks: pcb.tracks.filter((t) => t.netName !== netName) }),
      `${netName} Ağı Yolları Silindi`,
      `${netName} ağına ait ${matchingCount} bakır yol silindi.`
    );
    setSel([]);
    onNotify?.(
      lang !== 'tr'
        ? `Deleted ${matchingCount} track(s) on net ${netName}`
        : `${netName} ağındaki ${matchingCount} bakır yol silindi`
    );
  }, [lang, onNotify, onUpdatePcbBoard, project.pcb.tracks, selectedTracks]);

  const handleFlipSelectedTracksLayer = useCallback(() => {
    if (selectedTrackUuids.length === 0 || !onUpdatePcbBoard) return;
    const idSet = new Set(selectedTrackUuids);
    const firstLayer = selectedTracks[0]?.layer ?? 'F.Cu';
    const nextIdx = (activeCopperLayers.indexOf(firstLayer) + 1) % activeCopperLayers.length;
    const targetLayer = activeCopperLayers[nextIdx] ?? 'B.Cu';
    onUpdatePcbBoard(
      (pcb) => ({
        ...pcb,
        tracks: pcb.tracks.map((t) => (idSet.has(t.uuid) ? { ...t, layer: targetLayer } : t)),
      }),
      'Bakır Yol Katmanı Değiştirildi',
      `${selectedTrackUuids.length} yol ${targetLayer} katmanına taşındı.`
    );
    onNotify?.(
      lang !== 'tr'
        ? `Moved ${selectedTrackUuids.length} track(s) to ${targetLayer}`
        : `${selectedTrackUuids.length} bakır yol ${targetLayer} katmanına taşındı`
    );
  }, [activeCopperLayers, lang, onNotify, onUpdatePcbBoard, selectedTrackUuids, selectedTracks]);

  // Measurement ruler state
  const [rulerStart, setRulerStart] = useState<{ xMm: number; yMm: number } | null>(null);
  const [rulerEnd, setRulerEnd] = useState<{ xMm: number; yMm: number } | null>(null);

  const boardWMm = nmToMm(project.pcb.widthNm);
  const boardHMm = nmToMm(project.pcb.heightNm);

  /** View as the last fit left it; as long as nobody moved it, a resized canvas is fitted again */
  const lastFit = useRef<{ zoom: number; x: number; y: number } | null>(null);
  const fitBoardToViewport = useCallback(
    (overrideW?: number, overrideH?: number) => {
      const el = viewportRef.current;
      const vw = el ? el.clientWidth : viewportSize.w;
      const vh = el ? el.clientHeight : viewportSize.h;
      const bw = overrideW ?? boardWMm;
      const bh = overrideH ?? boardHMm;
      const usableW = Math.max(160, vw - RULER_SIZE - 72);
      const usableH = Math.max(120, vh - RULER_SIZE - 112);
      const nextZoom = Math.max(
        0.1,
        Math.min(2.2, Math.min(usableW / (bw * PX_PER_MM), usableH / (bh * PX_PER_MM)))
      );
      const roundedZoom = Number(nextZoom.toFixed(2));
      const panX = Math.round((vw - RULER_SIZE - bw * PX_PER_MM * roundedZoom) / 2);
      const panY = Math.round((vh - RULER_SIZE - bh * PX_PER_MM * roundedZoom) / 2) - 12;
      const next = { x: Math.max(24, panX), y: Math.max(40, panY) };
      lastFit.current = { zoom: roundedZoom, ...next };
      setZoom(roundedZoom);
      setPan(next);
    },
    [boardHMm, boardWMm, viewportSize.h, viewportSize.w]
  );

  // Panels opening, closing or being resized change the canvas: stay fitted, or keep the middle in the middle
  const lastSize = useRef(viewportSize);
  useLayoutEffect(() => {
    const before = lastSize.current;
    lastSize.current = viewportSize;
    const dx = viewportSize.w - before.w;
    const dy = viewportSize.h - before.h;
    if (dx === 0 && dy === 0) return;
    const fit = lastFit.current;
    if (fit && fit.zoom === zoom && fit.x === pan.x && fit.y === pan.y) fitBoardToViewport();
    else setPan((p) => ({ x: p.x + dx / 2, y: p.y + dy / 2 }));
    // Only the size of the canvas may trigger this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportSize]);

  // Fit board smoothly on project switch or wide-mode toggle
  useEffect(() => {
    setSel([]);
    setRoutePoints([]);
    setDraft(null);
    setNewContour(null);
    setRulerStart(null);
    setRulerEnd(null);
    setSnappedPad(null);
    // The docked panels settle first
    let id = window.requestAnimationFrame(() => {
      id = window.requestAnimationFrame(() => fitBoardToViewport());
    });
    return () => window.cancelAnimationFrame(id);
    // Resizing the board must not throw away the user's view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.uuid]);

  // When the contour grows to the left or top all coordinates shift; the picture stays put
  const shiftRef = useRef({ uuid: project.uuid, x: 0, y: 0 });
  useLayoutEffect(() => {
    const next = { uuid: project.uuid, x: project.pcb.outlineShiftMm?.x ?? 0, y: project.pcb.outlineShiftMm?.y ?? 0 };
    const last = shiftRef.current;
    shiftRef.current = next;
    if (last.uuid !== next.uuid || (last.x === next.x && last.y === next.y)) return;
    const k = PX_PER_MM * zoomRef.current;
    setPan((p) => ({ x: p.x - (next.x - last.x) * k, y: p.y - (next.y - last.y) * k }));
  }, [project.pcb.outlineShiftMm, project.uuid]);

  const extractedNets = useMemo(() => extractNets(project), [project]);
  const availableNetNames = useMemo(() => {
    const names = new Set<string>(extractedNets.map((n) => n.name));
    names.add('VIN');
    names.add('VOUT');
    names.add('GND');
    return Array.from(names);
  }, [extractedNets]);

  // Pad lookup table with net mapping for smart pad snapping & thermal relief
  const padTargets = useMemo<PadTarget[]>(() => {
    const pinNet = new Map<string, string>();
    for (const net of extractedNets) {
      for (const pin of net.pins) {
        pinNet.set(`${pin.componentUuid}:${pin.pinNumber}`, net.name);
      }
    }
    const targets: PadTarget[] = [];
    for (const fp of project.pcb.footprints) {
      const pads = getFootprintPadsWorldMm(fp, project.pcb.customFootprints);
      for (const [index, pad] of pads.entries()) {
        targets.push({
          index,
          drilled: pad.drillMm > 0,
          fpUuid: fp.uuid,
          refdes: fp.refdes,
          pinNumber: pad.pinNumber,
          netName: pinNet.get(`${fp.uuid}:${pad.pinNumber}`) ?? null,
          xMm: pad.xMm,
          yMm: pad.yMm,
          widthMm: pad.widthMm,
          heightMm: pad.heightMm,
          layer: pad.layer,
        });
      }
    }
    return targets;
  }, [extractedNets, project.pcb.customFootprints, project.pcb.footprints]);

  const ratsnest = analysis.ratsnest;
  const dragAirwires = useMemo(() => {
    if (!moving || moving.fps.size === 0 || moving.fps.size > 12) return [];
    const poured = new Set(analysis.zones.map((z) => z.netName.toUpperCase()));
    return padTargets
      .filter((p) => moving.fps.has(p.fpUuid) && p.netName && !poured.has(p.netName.toUpperCase()))
      .flatMap((p) => {
        let best: { x1: number; y1: number; x2: number; y2: number } | null = null;
        let d = Infinity;
        for (const q of padTargets) {
          if (moving.fps.has(q.fpUuid) || q.netName !== p.netName) continue;
          const k = Math.hypot(q.xMm - p.xMm, q.yMm - p.yMm);
          if (k < d) {
            d = k;
            best = { x1: p.xMm, y1: p.yMm, x2: q.xMm, y2: q.yMm };
          }
        }
        return best ? [best] : [];
      });
  }, [analysis, moving, padTargets]);
  const unroutedCount = ratsnest.filter((r) => !r.routed).length;
  const drcErrorCount = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcWarningCount = drcIssues.filter((i) => i.severity === 'warning' && !i.waived).length;
  const selectedFootprint = useMemo(
    () => project.pcb.footprints.find((f) => f.uuid === selectedUuid) ?? null,
    [project.pcb.footprints, selectedUuid]
  );
  const projectRules = useMemo(() => getProjectRules(project), [project]);
  const projectNetClasses = useMemo(() => getProjectNetClasses(project), [project]);
  const pourConfig = useMemo(() => getProjectPourConfig(project), [project]);
  const powerPourEval = useMemo(() => evaluatePowerPourAndThermalDrc(project), [project]);
  const powerPourDrcCount = useMemo(
    () =>
      drcIssues.filter(
        (i) => (i.ruleId === 'DRC-008' || i.ruleId === 'DRC-009') && !i.waived
      ).length,
    [drcIssues]
  );

  const handleUpdatePourConfig = useCallback(
    (patch: Partial<CopperPourConfig>, layerOverride?: CopperLayer) => {
      if (!onUpdatePcbBoard) return;
      onUpdatePcbBoard(
        (pcb) => ({
          ...pcb,
          gndPourLayer: layerOverride ?? pcb.gndPourLayer ?? 'B.Cu',
          pourConfig: {
            ...getProjectPourConfig({ ...project, pcb }),
            ...patch,
          },
        }),
        'Bakır Dolgu & Termal Kural Güncellendi',
        `Clr: ${(patch.clearanceMm ?? pourConfig.clearanceMm).toFixed(2)}mm, Spoke: ${patch.thermalSpokeCount ?? pourConfig.thermalSpokeCount}×${(patch.thermalSpokeWidthMm ?? pourConfig.thermalSpokeWidthMm).toFixed(2)}mm (${patch.connectionType ?? pourConfig.connectionType})`
      );
    },
    [onUpdatePcbBoard, pourConfig, project]
  );

  const liveRuleResolution = useMemo(
    () =>
      resolveEffectiveConstraints(project, {
        netName: ruleExplainNet || availableNetNames[0] || 'GND',
        layer: activeLayer,
      }),
    [activeLayer, availableNetNames, project, ruleExplainNet]
  );

  // Sync default ECO selection checkboxes whenever ecoChanges list updates
  useEffect(() => {
    const init: Record<string, boolean> = {};
    for (const ch of ecoChanges) init[ch.componentUuid] = true;
    setEcoSelectedIds(init);
    if (ecoChanges.length === 0) setEcoModalOpen(false);
  }, [ecoChanges]);

  // Live characteristic impedance Z0 (Microstrip on outer / Stripline on inner layers)
  const liveTrackImpedance = useMemo(
    () =>
      calculateLayerImpedance({
        stackup: project.pcb.stackup,
        layer: activeLayer,
        widthMm: trackWidthMm,
        mode: 'single-ended',
      }),
    [activeLayer, project.pcb.stackup, trackWidthMm]
  );
  const liveTrackZ0 = liveTrackImpedance.singleEndedZ0Ohm;

  // Controlled Impedance Width Synthesizer live calculation for the modal
  const impSynthesis = useMemo(
    () =>
      synthesizeTrackWidthForImpedance({
        stackup: project.pcb.stackup,
        layer: impLayer,
        targetZOhm: impTargetOhm,
        mode: impMode,
        spacingMm: impSpacingMm,
      }),
    [impLayer, impMode, impSpacingMm, impTargetOhm, project.pcb.stackup]
  );

  // Commit active multi-segment route (single track or coupled differential pair)
  const commitActiveRoute = useCallback(
    (finalPoints: Array<{ xMm: number; yMm: number }>, layerOverride?: CopperLayer) => {
      if (finalPoints.length < 2) return;
      const targetLayer = layerOverride ?? activeLayer;
      if (tool === 'diff-route' && onUpdatePcbBoard) {
        const pair = generateDiffPairTracks({
          centerlineMm: finalPoints,
          baseNetName: routeNetName.replace(/(_P|_N)$/i, ''),
          layer: targetLayer,
          widthMm: trackWidthMm,
          gapMm: diffGapMm,
        });
        if (pair && pair.length > 0) {
          onUpdatePcbBoard(
            (pcb) => ({ ...pcb, tracks: [...pcb.tracks, ...pair] }),
            'Diferansiyel Çift Çizildi',
            `${routeNetName}_P / _N (${trackWidthMm}mm W, ${diffGapMm}mm gap)`
          );
        }
        return;
      }
      onAddTrack({
        uuid: `trk-${Date.now()}`,
        netName: routeNetName,
        layer: targetLayer,
        widthNm: mmToNm(trackWidthMm),
        points: finalPoints.map((p) => ({
          xNm: mmToNm(p.xMm),
          yNm: mmToNm(p.yMm),
        })),
      });
    },
    [activeLayer, diffGapMm, onAddTrack, onUpdatePcbBoard, routeNetName, tool, trackWidthMm]
  );

  // CAD Actions: DXF outline apply/reset, IPC Footprint save, Meander replace, Align/Distribute
  const handleApplyDxfResult = useCallback(
    (res: DxfImportResult) => {
      if (!res.ok || !onUpdatePcbBoard) return;
      onUpdatePcbBoard(
        (pcb) => applyDxfOutlineToBoard(pcb, res),
        'DXF Kart Sınırı İçe Aktarıldı',
        `${res.widthMm.toFixed(1)}×${res.heightMm.toFixed(1)} mm (${res.outlinePolygonMm.length} nokta, ${res.cutouts.length} iç kesim)`
      );
      window.requestAnimationFrame(() => fitBoardToViewport(res.widthMm, res.heightMm));
      onNotify?.(
        lang !== 'tr'
          ? `Imported DXF outline (${res.widthMm.toFixed(1)}×${res.heightMm.toFixed(1)} mm, ${res.cutouts.length} cutouts)`
          : `DXF kart sınırı uygulandı (${res.widthMm.toFixed(1)}×${res.heightMm.toFixed(1)} mm, ${res.cutouts.length} iç kesim)`
      );
    },
    [fitBoardToViewport, lang, onNotify, onUpdatePcbBoard]
  );

  const handleResetOutlineToRect = useCallback(() => {
    onUpdatePcbBoard?.(
      (pcb) => ({
        ...pcb,
        outlinePolygonMm: undefined,
        cutouts: [],
        graphics: (pcb.graphics ?? []).filter((g) => g.layer !== 'Edge.Cuts'),
      }),
      'Kart Sınırı Sıfırlandı',
      'Standart dikdörtgen kart sınırına dönüldü.'
    );
    window.requestAnimationFrame(() => fitBoardToViewport());
  }, [fitBoardToViewport, onUpdatePcbBoard]);

  const handleCreateCustomFootprint = useCallback(
    (def: FootprintDefinition, placeOnBoard: boolean) => {
      onUpdatePcbBoard?.(
        (pcb) => {
          const nextCustom = { ...(pcb.customFootprints ?? {}), [def.id]: def };
          const nextFps = [...pcb.footprints];
          if (placeOnBoard) {
            const idx = nextFps.length + 1;
            nextFps.push({
              uuid: `fp-ipc-${Date.now()}`,
              refdes: `U${idx}`,
              value: def.id,
              footprintId: def.id,
              xNm: Math.round(pcb.widthNm / 2),
              yNm: Math.round(pcb.heightNm / 2),
              rotation: 0,
              layer: 'F.Cu',
            });
          }
          return { ...pcb, customFootprints: nextCustom, footprints: nextFps };
        },
        'IPC Ayak Kalıbı Eklendi',
        `${def.id} (${def.pads.length} pad)`
      );
      onNotify?.(
        lang !== 'tr'
          ? `Saved IPC footprint ${def.id}${placeOnBoard ? ' & placed on PCB' : ''}`
          : `IPC ayak kalıbı kaydedildi: ${def.id}${placeOnBoard ? ' (karta yerleştirildi)' : ''}`
      );
    },
    [lang, onNotify, onUpdatePcbBoard]
  );

  const handleReplaceTrack = useCallback(
    (updatedTrack: PcbTrack) => {
      onUpdatePcbBoard?.(
        (pcb) => ({
          ...pcb,
          tracks: pcb.tracks.map((tr) => (tr.uuid === updatedTrack.uuid ? updatedTrack : tr)),
        }),
        'Uzunluk Eşleme (Meander)',
        `${updatedTrack.netName} yolu zaman alanı gecikmesine göre ayarlandı.`
      );
    },
    [onUpdatePcbBoard]
  );

  const handleAlignMode = useCallback(
    (mode: AlignMode) => {
      if (!onUpdatePcbBoard) {
        onAlignHorizontal();
        return;
      }
      onUpdatePcbBoard(
        (pcb) => ({
          ...pcb,
          footprints: alignOrDistributeFootprints(pcb.footprints, mode),
        }),
        'PCB Hizalama / Dağıtma',
        `Hizalama modu: ${mode}`
      );
      setAlignMenuOpen(false);
    },
    [onAlignHorizontal, onUpdatePcbBoard]
  );

  const tr = lang === 'tr';
  const pxPerMm = PX_PER_MM * zoom;

  /** The board with its single ground pour as an ordinary zone */
  const zonedPcb = useMemo(() => withBoardPourAsZone(project.pcb), [project.pcb]);

  // ── Editing the selection ────────────────────────────────────────────────
  const pickContext = useMemo<PickContext>(
    () => ({
      filter: view.filter,
      layerVisible: isLayerVisible,
      objectVisible: (kind, side) => {
        const o = view.objects;
        if (kind === 'fp') return side === 'back' ? o.footprintsBack : o.footprintsFront;
        if (kind === 'track') return o.tracks;
        if (kind === 'via') return o.vias;
        if (kind === 'pad') return o.pads;
        if (kind === 'zone') return o.zones;
        if (kind === 'gfx') return o.shapes;
        return true;
      },
      activeLayer: activeLayerId,
    }),
    [activeLayerId, isLayerVisible, view.filter, view.objects]
  );

  const deleteKeys = useCallback(
    (keys: PcbItemKey[]) => {
      const list = keys.filter((k) => keyKind(k) !== 'pad');
      if (list.length === 0 || !onUpdatePcbBoard) return;
      const parts = [...uuidsOf(list, 'fp')].filter((u) => project.components.some((c) => c.uuid === u)).length;
      onUpdatePcbBoard((pcb) => deleteItems(pcb, list), 'Seçili Öğeler Silindi', `${list.length} öğe silindi.`);
      select([]);
      onNotify?.(
        tr
          ? `${list.length} öğe silindi${parts ? ` · ${parts} footprint şematikte duruyor, ECO ile geri gelir` : ''}`
          : `${list.length} items deleted${parts ? ` · ${parts} parts remain in the schematic and return with ECO` : ''}`
      );
    },
    [onNotify, onUpdatePcbBoard, project.components, select, tr]
  );
  const deleteSelection = useCallback(() => deleteKeys(sel), [deleteKeys, sel]);

  const snap = useCallback(
    (x: number, y: number, target?: PcbGridTarget) => snapToGrid(gridConfig, x, y, target),
    [gridConfig]
  );

  const rotateSelection = useCallback(() => {
    const b = selectionBox(project, sel);
    if (!b || !onUpdatePcbBoard) return;
    const one = sel.length === 1 && keyKind(sel[0]) === 'fp';
    const fp = one ? project.pcb.footprints.find((f) => f.uuid === keyUuid(sel[0])) : null;
    const c = fp ? { x: nmToMm(fp.xNm), y: nmToMm(fp.yNm) } : snap((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    onUpdatePcbBoard((pcb) => rotateItems90({ ...project, pcb }, sel, c), 'Seçim Döndürüldü', `${sel.length} öğe 90°`);
  }, [onUpdatePcbBoard, project, sel, snap]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      onUpdatePcbBoard?.((pcb) => moveItems({ ...project, pcb }, sel, dx, dy, { posture }));
    },
    [onUpdatePcbBoard, posture, project, sel]
  );

  const chooseTool = useCallback(
    (next: PcbTool) => {
      setTool(next);
      setRoutePoints([]);
      setDraft(null);
      setBoxDrag(null);
      if (next !== 'measure') {
        setRulerStart(null);
        setRulerEnd(null);
      }
      if (next === 'draw-cutout') {
        const z = zonedPcb.zones?.find((q) => sel.includes(itemKey('zone', q.uuid)));
        cutTarget.current = z?.uuid ?? null;
        if (z) setActiveLayer(z.layer);
        else setActiveLayer(copperRef.current);
      } else if (next === 'route' || next === 'diff-route' || next === 'via' || isAreaTool(next)) {
        setActiveLayer(copperRef.current);
      } else if (isDrawTool(next) && isCopperLayer(activeLayerId)) {
        // A stray line on copper is a short waiting to happen, so drawing starts on the last artwork layer
        pickLayer(lastArtLayer);
      }
      if (next !== 'select') select([]);
    },
    [activeLayerId, lastArtLayer, pickLayer, sel, select, setActiveLayer, zonedPcb]
  );
  useEffect(() => {
    if (toolRequest) chooseTool(toolRequest.tool);
    // Only a new request counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolRequest?.seq]);

  // ── Pointer position ─────────────────────────────────────────────────────
  const clientToRaw = (clientX: number, clientY: number): PtMm => {
    const rect = svgRef.current?.getBoundingClientRect();
    return rect ? { x: (clientX - rect.left - pan.x) / pxPerMm, y: (clientY - rect.top - pan.y) / pxPerMm } : { x: 0, y: 0 };
  };

  /** Points worth snapping to while drawing: line ends, corners and centres of drawings, plus the new contour */
  const objectSnaps = useMemo<PtMm[]>(() => {
    if (!isDrawTool(tool) && tool !== 'measure' && tool !== 'set-origin') return [];
    const pts = [...getBoardGraphics(project.pcb), ...(newContour ?? [])]
      .filter((g) => isLayerVisible(g.layer))
      .flatMap(graphicHandles);
    return pts;
  }, [isLayerVisible, newContour, project.pcb, tool]);

  const toolGrid = (tl: PcbTool): PcbGridTarget | undefined =>
    tl === 'route' || tl === 'diff-route'
      ? 'tracks'
      : tl === 'via'
        ? 'vias'
        : tl === 'place-footprint'
          ? 'footprints'
          : tl === 'draw-text' || tl === 'draw-textbox' || tl === 'draw-table'
            ? 'text'
            : isDrawTool(tl)
              ? 'graphics'
              : undefined;

  /** Where the tool acts: a pad or drawing point under the pointer, else the grid */
  /** Via or track of the net under the pointer: routes start and end there */
  const copperUnder = (raw: PtMm): { x: number; y: number; net: string } | null => {
    const drawing = routePoints.length > 0;
    const ok = (net: string) => !drawing || net.toUpperCase() === routeNetName.toUpperCase();
    const v = project.pcb.vias.find((q) => ok(q.netName) && Math.hypot(nmToMm(q.xNm) - raw.x, nmToMm(q.yNm) - raw.y) <= Math.max(nmToMm(q.diameterNm) / 2, 6 / pxPerMm));
    if (v) return { x: nmToMm(v.xNm), y: nmToMm(v.yNm), net: v.netName };
    if (tool === 'diff-route') return null;
    for (const t of project.pcb.tracks) {
      if (t.layer !== activeLayer || !ok(t.netName) || t.points.length < 2) continue;
      const pts = t.points.map((q) => ({ x: nmToMm(q.xNm), y: nmToMm(q.yNm) }));
      const reach = nmToMm(t.widthNm) / 2 + 2 / pxPerMm;
      if (nearestSegment(pts, raw).dist > reach) continue;
      const end = [pts[0], pts[pts.length - 1]].find((q) => Math.hypot(q.x - raw.x, q.y - raw.y) <= Math.max(reach, 8 / pxPerMm));
      const on = end ?? nearestSegment(pts, snap(raw.x, raw.y, 'tracks')).at;
      return { x: Number(on.x.toFixed(4)), y: Number(on.y.toFixed(4)), net: t.netName };
    }
    return null;
  };

  const resolvePoint = (raw: PtMm, opts: { shift?: boolean } = {}): { x: number; y: number; pad: PadTarget | null; net?: string } => {
    const near = 9 / pxPerMm;
    if (['route', 'diff-route', 'via', 'measure', 'draw-dimension', 'set-origin'].includes(tool)) {
      let best: PadTarget | null = null;
      let bestDist = Infinity;
      for (const p of padTargets) {
        const d = Math.hypot(raw.x - p.xMm, raw.y - p.yMm);
        if (d < bestDist && d < Math.max(near, Math.min(p.widthMm, p.heightMm) * 0.6)) {
          bestDist = d;
          best = p;
        }
      }
      if (best) return { x: best.xMm, y: best.yMm, pad: best };
      if (tool === 'route' || tool === 'diff-route') {
        const c = copperUnder(raw);
        if (c) return { x: c.x, y: c.y, pad: null, net: c.net };
      }
    }
    let hit: PtMm | null = null;
    let d0 = near;
    for (const p of draft && Number.isFinite(POINTS_NEEDED[draft.tool]) === false ? [...objectSnaps, draft.pts[0]] : objectSnaps) {
      const d = Math.hypot(raw.x - p.x, raw.y - p.y);
      if (d < d0) {
        d0 = d;
        hit = p;
      }
    }
    if (hit) return { x: hit.x, y: hit.y, pad: null };
    if (tool === 'set-origin') return { x: Number(raw.x.toFixed(3)), y: Number(raw.y.toFixed(3)), pad: null };
    const g = snap(raw.x, raw.y, toolGrid(tool));
    const from = draft?.pts[draft.pts.length - 1];
    const straight = tool === 'draw-line' || tool === 'draw-polygon' || isAreaTool(tool) || tool === 'draw-dimension';
    if (from && straight && draft && draft.pts.length < 2 + (Number.isFinite(POINTS_NEEDED[draft.tool]) ? 0 : 1e6) && view.constrain45 !== Boolean(opts.shift)) {
      // Keep the grid coordinate along the dominant direction and derive the other one
      const dx = g.x - from.x;
      const dy = g.y - from.y;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (ay < ax * 0.4142) return { x: g.x, y: from.y, pad: null };
      if (ax < ay * 0.4142) return { x: from.x, y: g.y, pad: null };
      const m = Math.max(ax, ay);
      return { x: Number((from.x + Math.sign(dx) * m).toFixed(4)), y: Number((from.y + Math.sign(dy) * m).toFixed(4)), pad: null };
    }
    return { ...g, pad: null };
  };

  // ── Drawing ──────────────────────────────────────────────────────────────
  const drawingLayer: PcbLayerId = newContour ? 'Edge.Cuts' : activeLayerId;
  const makeDrawing = (tl: DrawTool, pts: PtMm[], uuid: string): PcbGraphicItem | null => {
    const layer = drawingLayer;
    const [a, b, c, d] = pts;
    if (!a) return null;
    const mm = (q: PtMm) => ({ xMm: q.x, yMm: q.y });
    const base = { uuid, layer, x1Mm: a.x, y1Mm: a.y, widthMm: LAYER_LINE_MM[layer] ?? (isCopperLayer(layer) ? 0.25 : 0.15) };
    const text = { textHeightMm: 1.2, widthMm: 0.18 };
    switch (tl) {
      case 'draw-line':
        return b ? { ...base, kind: 'line', x2Mm: b.x, y2Mm: b.y } : null;
      case 'draw-rect':
        return b ? { ...base, kind: 'rect', x2Mm: b.x, y2Mm: b.y } : null;
      case 'draw-textbox':
        return b ? { ...base, ...text, kind: 'textbox', x2Mm: b.x, y2Mm: b.y, text: tr ? 'Metin' : 'Text' } : null;
      case 'draw-circle':
        return b ? { ...base, kind: 'circle', radiusMm: Number(Math.hypot(b.x - a.x, b.y - a.y).toFixed(4)) } : null;
      case 'draw-arc': {
        if (!b) return null;
        if (!c) return { ...base, kind: 'line', x2Mm: b.x, y2Mm: b.y };
        return { ...base, kind: 'arc', points: [a, c, b].map(mm) };
      }
      case 'draw-bezier': {
        if (!b) return null;
        const c1 = c ?? a;
        const c2 = d ?? c ?? b;
        return { ...base, kind: 'bezier', points: [a, c1, c2, b].map(mm) };
      }
      case 'draw-dimension': {
        if (!b) return null;
        const g: PcbGraphicItem = {
          ...base,
          ...text,
          kind: 'dimension',
          x2Mm: b.x,
          y2Mm: b.y,
          offsetMm: 0,
          dimUnit: gridConfig.unit,
          dimAxis: Math.abs(a.y - b.y) < 1e-6 ? 'horizontal' : Math.abs(a.x - b.x) < 1e-6 ? 'vertical' : 'aligned',
        };
        return c ? { ...g, offsetMm: dimensionOffsetAt(g, c) } : g;
      }
      case 'draw-text':
        return { ...base, ...text, kind: 'text', text: tr ? 'METİN' : 'TEXT' };
      case 'draw-table':
        return {
          ...base,
          ...text,
          textHeightMm: 1,
          widthMm: 0.12,
          kind: 'table',
          rows: tableKind === 'empty' ? [['A', 'B', 'C'], ['', '', ''], ['', '', '']] : boardTableRows(project, tableKind, tr),
        };
      default:
        return pts.length >= 2 ? { ...base, kind: pts.length >= 3 ? 'polygon' : 'line', x2Mm: b.x, y2Mm: b.y, points: pts.map(mm) } : null;
    }
  };

  const finishDrawing = (tl: DrawTool, pts: PtMm[]) => {
    if (!onUpdatePcbBoard) return;
    const uuid = `gfx-${Date.now().toString(36)}-${Math.floor(performance.now() % 1000)}`;
    const mm = pts.map((q) => ({ xMm: q.x, yMm: q.y }));
    if (tl === 'draw-zone') {
      if (pts.length < 3) return;
      onUpdatePcbBoard(
        (pcb) => addZone(withBoardPourAsZone(pcb), { uuid, netName: zoneDraft.net, layer: activeLayer, polygonMm: mm }),
        'Bakır Bölge Çizildi',
        `${zoneDraft.net} · ${activeLayer}`
      );
      setTool('select');
      select([itemKey('zone', uuid)]);
      return;
    }
    if (tl === 'draw-cutout') {
      if (pts.length < 3) return;
      // The chosen zone, else the uppermost one on this layer; a board-wide zone gets its outline first
      const list = [...(zonedPcb.zones ?? [])].filter((z) => z.layer === activeLayer).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
      const board = getBoardOutlineMm(project).map((q) => ({ xMm: q.x, yMm: q.y }));
      const cut = (uuid: string) => {
        const base = { ...zonedPcb, zones: zonedPcb.zones?.map((z) => (z.uuid === uuid && !z.polygonMm ? { ...z, polygonMm: board } : z)) };
        const done = cutZone(base, uuid, pts);
        return done === base ? null : done;
      };
      const target = [...list.filter((z) => z.uuid === cutTarget.current), ...list].find((z) => !z.locked && cut(z.uuid));
      const next = target ? cut(target.uuid)! : project.pcb;
      if (!target || next === project.pcb) {
        onNotify?.(tr ? 'Bu katmanda, bu alanda bir bakır bölge yok' : 'There is no copper zone on this layer here');
        return;
      }
      onUpdatePcbBoard(() => next, 'Bölgeden Alan Çıkarıldı', `${target.netName} · ${target.layer}`);
      setTool('select');
      select([itemKey('zone', target.uuid)]);
      return;
    }
    if (tl === 'draw-rulearea') {
      if (pts.length < 3) return;
      onUpdatePcbBoard(
        (pcb) => ({
          ...pcb,
          keepoutZones: [
            ...(pcb.keepoutZones ?? []),
            { uuid, reason: `KO_${(pcb.keepoutZones?.length ?? 0) + 1}`, layer: 'All', ...areaBox(mm), polygonMm: mm },
          ],
        }),
        'Yasak Bölge (Keepout) Eklendi',
        'Yol, via ve dolgu yasak'
      );
      setTool('select');
      select([itemKey('keepout', uuid)]);
      return;
    }
    const item = makeDrawing(tl, pts, uuid);
    if (!item) return;
    if (item.kind === 'line' && Math.hypot((item.x2Mm ?? 0) - item.x1Mm, (item.y2Mm ?? 0) - item.y1Mm) < 1e-3) return;
    if (newContour) {
      const next = [...newContour, item];
      const profile = resolveBoardProfile(next);
      if (profile.outline && profile.problems.length === 0) {
        onUpdatePcbBoard((pcb) => replaceOuterProfile(pcb, next), 'Kart Konturu Yeniden Çizildi', `${next.length} parça`);
        setNewContour(null);
        setDraft(null);
        setTool('select');
        onNotify?.(tr ? 'Yeni kart konturu uygulandı' : 'New board contour applied');
      } else setNewContour(next);
      return;
    }
    const before = resolveBoardProfile(getEdgeGraphics(project.pcb)).outerUuids;
    const after = item.layer === 'Edge.Cuts' ? resolveBoardProfile(getEdgeGraphics(addGraphics(project.pcb, [item]))).outerUuids : before;
    onUpdatePcbBoard((pcb) => addGraphics(pcb, [item]), 'Çizim Eklendi', `${item.kind} · ${getLayerInfo(item.layer).label}`);
    if (item.layer === 'Edge.Cuts' && !after.some((u) => before.includes(u))) {
      onNotify?.(tr ? 'Bu şekil yeni kart dış konturu oldu' : 'This shape is now the board outline');
    }
    if (item.kind === 'text' || item.kind === 'textbox' || item.kind === 'table') {
      setTool('select');
      patchView({ propertiesOpen: true });
      select([itemKey('gfx', uuid)]);
    }
  };

  /** Add a point; `dragged` means it came from releasing a held button */
  const addDrawPoint = (at: PtMm, dragged: boolean) => {
    if (!isDrawTool(tool)) return;
    const need = POINTS_NEEDED[tool];
    if (!draft) {
      if (need === 1) finishDrawing(tool, [at]);
      else setDraft({ tool, pts: [at], chainStart: at });
      return;
    }
    const last = draft.pts[draft.pts.length - 1];
    if (Math.hypot(at.x - last.x, at.y - last.y) < 1e-4) return;
    const area = isAreaTool(tool);
    if (dragged && area && draft.pts.length === 1) {
      finishDrawing(tool, [last, { x: at.x, y: last.y }, at, { x: last.x, y: at.y }]);
      setDraft(null);
      return;
    }
    const first = draft.pts[0];
    if (need === Infinity && draft.pts.length >= 3 && Math.hypot(at.x - first.x, at.y - first.y) < 1e-4) {
      finishDrawing(tool, draft.pts);
      setDraft(null);
      return;
    }
    const pts = [...draft.pts, at];
    if (pts.length < need) {
      setDraft({ ...draft, pts });
      return;
    }
    finishDrawing(tool, pts);
    const closes = Math.hypot(at.x - draft.chainStart.x, at.y - draft.chainStart.y) < 1e-4;
    // Lines continue from the last point until Esc, a double click or the closed contour
    setDraft(tool === 'draw-line' && !closes ? { tool, pts: [at], chainStart: draft.chainStart } : null);
  };

  const finishOpenShape = () => {
    if (!draft) return false;
    if (POINTS_NEEDED[draft.tool] === Infinity && draft.pts.length >= 3) finishDrawing(draft.tool, draft.pts);
    setDraft(null);
    return true;
  };

  const placeFootprint = (at: PtMm) => {
    if (!placeFpId || !onUpdatePcbBoard) return;
    const prefix = /mount|hole/i.test(placeFpId) ? 'H' : /fid/i.test(placeFpId) ? 'FID' : 'BRD';
    const used = new Set(project.pcb.footprints.map((f) => f.refdes));
    let n = 1;
    while (used.has(`${prefix}${n}`)) n++;
    const uuid = `fp-board-${Date.now().toString(36)}`;
    onUpdatePcbBoard(
      (pcb) => ({
        ...pcb,
        footprints: [
          ...pcb.footprints,
          { uuid, refdes: `${prefix}${n}`, value: placeFpId, footprintId: placeFpId, xNm: mmToNm(at.x), yNm: mmToNm(at.y), rotation: 0, layer: activeLayer === 'B.Cu' ? 'B.Cu' : 'F.Cu', boardOnly: true },
        ],
      }),
      'Footprint Yerleştirildi',
      `${prefix}${n} · ${placeFpId}`
    );
  };

  // ── Handles of the single selected drawing, zone or rule area ────────────
  const handles = useMemo<Handle[]>(() => {
    if (tool !== 'select' || sel.length !== 1) return [];
    const kind = keyKind(sel[0]);
    const uuid = keyUuid(sel[0]);
    if (kind === 'track') {
      const t = project.pcb.tracks.find((x) => x.uuid === uuid);
      return (t?.points ?? []).map((q, index) => ({ kind, uuid, index, at: { x: nmToMm(q.xNm), y: nmToMm(q.yNm) } }));
    }
    if (kind !== 'gfx' && kind !== 'zone' && kind !== 'keepout') return [];
    const g = kind === 'gfx' ? getBoardGraphics(project.pcb).find((x) => x.uuid === uuid) : undefined;
    const locked = g?.locked ?? (kind === 'zone' ? project.pcb.zones?.find((x) => x.uuid === uuid)?.locked : project.pcb.keepoutZones?.find((x) => x.uuid === uuid)?.locked);
    if (locked) return [];
    if (g && g.kind !== 'polygon') return ['text', 'table'].includes(g.kind) ? [] : graphicHandles(g).map((at, index) => ({ kind, uuid, index, at }));
    return areaRings(project.pcb, kind, uuid).flatMap((ringPts, ring) => [
      ...ringPts.map((at, index) => ({ kind, uuid, index, at, ring })),
      // Middle of every edge: slides the edge
      ...(ringPts.length <= 60 ? ringPts.map((a, index) => {
        const b = ringPts[(index + 1) % ringPts.length];
        return { kind, uuid, index, ring, edge: true, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      }) : []),
    ]);
    return [];
  }, [project.pcb, sel, tool]);

  /** Handle under the pointer; a corner wins over the middle of an edge */
  const nearestHandle = (raw: PtMm): Handle | undefined => {
    const reach = (h: Handle) => Math.hypot(h.at.x - raw.x, h.at.y - raw.y) + (h.edge ? 2 / pxPerMm : 0);
    return [...handles].sort((a, b) => reach(a) - reach(b)).find((h) => reach(h) < 8 / pxPerMm);
  };

  /** Moves the grabbed handle; `to` is on the grid */
  const pullHandle = (base: ProjectGraph, h: Handle, to: PtMm, detach: boolean): PcbBoard => {
    if (h.kind === 'track') return dragTrackCorner(base, h.uuid, h.index, to, posture, detach, getPcbAnalysis(base).model);
    if (h.ring === undefined) return dragGraphicHandle(base.pcb, h.uuid, h.index, to);
    return (h.edge ? dragAreaEdge : dragAreaCorner)(base.pcb, h.kind, h.uuid, h.ring, h.index, to);
  };

  // ── Actions shared by keys and the right-click menu ──────────────────────
  const edit = (next: PcbBoard, action: string, detail: string) => {
    if (next !== project.pcb) onUpdatePcbBoard?.(() => next, action, detail);
  };
  const copySelection = (cut = false) => {
    if (sel.length === 0) return;
    setPcbClipboard({ keys: sel, pcb: project.pcb });
    onNotify?.(tr ? `${sel.length} öğe kopyalandı (Ctrl+V: yapıştır)` : `${sel.length} items copied (Ctrl+V to paste)`);
    if (cut) deleteSelection();
  };
  const pasteFrom = (from: { keys: PcbItemKey[]; pcb: PcbBoard } | null, action: string) => {
    if (!from || from.keys.length === 0) return;
    const off = Math.max(1, gridMm * 2);
    const copy = duplicateItems(project.pcb, from.pcb, from.keys, off, off, Date.now().toString(36));
    if (copy.keys.length === 0) return;
    edit(copy.pcb, action, `${copy.keys.length} öğe`);
    select(copy.keys);
  };
  const duplicateSelection = () => pasteFrom({ keys: sel, pcb: project.pcb }, 'Çoğaltıldı');
  const isLocked = (k: PcbItemKey) => {
    const [kind, id] = [keyKind(k), keyUuid(k)];
    if (kind === 'fp') return Boolean(project.pcb.footprints.find((f) => f.uuid === id)?.locked);
    if (kind === 'gfx') return Boolean(getBoardGraphics(project.pcb).find((g) => g.uuid === id)?.locked);
    if (kind === 'zone') return Boolean(zonedPcb.zones?.find((z) => z.uuid === id)?.locked);
    if (kind === 'keepout') return Boolean(project.pcb.keepoutZones?.find((z) => z.uuid === id)?.locked);
    return null;
  };
  const toggleLock = () => {
    const [fps, gfx, zones, keepouts] = (['fp', 'gfx', 'zone', 'keepout'] as const).map((k) => uuidsOf(sel, k));
    const lock = sel.some((k) => isLocked(k) === false);
    onUpdatePcbBoard?.((board) => {
      const pcb = zones.size ? withBoardPourAsZone(board) : board;
      const next = {
        ...pcb,
        footprints: pcb.footprints.map((f) => (fps.has(f.uuid) ? { ...f, locked: lock } : f)),
        ...(zones.size ? { zones: pcb.zones?.map((z) => (zones.has(z.uuid) ? { ...z, locked: lock } : z)) } : {}),
        ...(keepouts.size ? { keepoutZones: pcb.keepoutZones?.map((z) => (keepouts.has(z.uuid) ? { ...z, locked: lock } : z)) } : {}),
      };
      return gfx.size ? editGraphics(next, (items) => items.map((g) => (gfx.has(g.uuid) ? { ...g, locked: lock } : g))) : next;
    }, lock ? 'Kilitlendi' : 'Kilit Açıldı', `${sel.length} öğe`);
  };
  const selectNets = () => {
    const nets = [...uuidsOf(sel, 'track')].map((u) => project.pcb.tracks.find((x) => x.uuid === u)?.netName)
      .concat([...uuidsOf(sel, 'via')].map((u) => project.pcb.vias.find((x) => x.uuid === u)?.netName))
      .concat([...uuidsOf(sel, 'zone')].map((u) => zonedPcb.zones?.find((x) => x.uuid === u)?.netName));
    const names = [...new Set(nets.filter((n): n is string => Boolean(n)))];
    if (names.length > 0) select(names.flatMap((n) => netItems(project.pcb, n)));
  };
  /** Width and via size of the net class for the selected copper */
  const useClassSizes = () => {
    const [tracks, vias] = [uuidsOf(sel, 'track'), uuidsOf(sel, 'via')];
    edit(
      {
        ...project.pcb,
        tracks: project.pcb.tracks.map((q) => (tracks.has(q.uuid) ? { ...q, widthNm: mmToNm(trackWidthFor(project, q.netName)) } : q)),
        vias: project.pcb.vias.map((q) => {
          if (!vias.has(q.uuid)) return q;
          const v = viaSizeFor(project, q.netName);
          return { ...q, diameterNm: mmToNm(v.diameterMm), drillNm: mmToNm(v.drillMm) };
        }),
      },
      'Ağ Sınıfı Ölçüleri Uygulandı',
      `${tracks.size} yol, ${vias.size} via`
    );
  };
  const addStitching = (key: PcbItemKey, fenceNet = 'GND') => {
    const tag = Date.now().toString(36);
    const track = project.pcb.tracks.find((q) => itemKey('track', q.uuid) === key);
    const res = track ? fenceTrack(project, track, fenceNet, stitch.fencePitchMm, stitch.fenceGapMm, tag) : stitchZone(project, keyUuid(key), stitch.pitchMm, tag);
    if (res.vias.length === 0) {
      onNotify?.(
        res.noSecondLayer
          ? tr ? 'Via eklenmedi: bu ağın bakırı ikinci bir katmanda yok. Önce diğer katmana da bölge çizin.' : 'No vias added: the net has no copper on a second layer here. Draw a zone there first.'
          : tr ? 'Kurallara uyan boş yer bulunamadı' : 'No place left that meets the rules'
      );
      return;
    }
    edit({ ...project.pcb, vias: [...project.pcb.vias, ...res.vias] }, 'Via Dikişi Eklendi', `${res.vias.length} via`);
    onNotify?.(tr ? `${res.vias.length} via eklendi, ${res.skipped} yer kurallara uymadığı için boş bırakıldı` : `${res.vias.length} vias added, ${res.skipped} places skipped by the rules`);
  };
  const copyZoneTo = (uuid: string, layer: CopperLayer) => {
    const z = zonedPcb.zones?.find((q) => q.uuid === uuid);
    if (!z) return;
    const id = `zone-${Date.now().toString(36)}`;
    edit({ ...zonedPcb, zones: [...(zonedPcb.zones ?? []), { ...z, uuid: id, layer, locked: false }] }, 'Bölge Katmana Kopyalandı', `${z.netName} · ${layer}`);
    select([itemKey('zone', id)]);
  };
  const mergeSelected = () => {
    const m = mergeZones(project.pcb, [...uuidsOf(sel, 'zone')]);
    if (!m) onNotify?.(tr ? 'Birleştirmek için bölgeler aynı ağda ve katmanda olmalı, birbirine değmeli' : 'Zones must share net and layer and touch each other to be merged');
    else {
      edit(m.pcb, 'Bölgeler Birleştirildi', `${uuidsOf(sel, 'zone').size} bölge`);
      select([itemKey('zone', m.uuid)]);
    }
  };
  /** Gives a board-wide zone an outline of its own */
  const outlineZone = (uuid: string) =>
    edit({ ...zonedPcb, zones: zonedPcb.zones?.map((z) => (z.uuid === uuid ? { ...z, polygonMm: getBoardOutlineMm(project).map((q) => ({ xMm: q.x, yMm: q.y })) } : z)) }, 'Bölge Sınırı Açıldı', 'Kart konturu');

  const menuItems = (at: PtMm, hit: PcbItemKey | null): { title?: string; items: ContextItem[] } => {
    const L = (a: string, b: string) => (tr ? a : b);
    const one = sel.length === 1 ? sel[0] : null;
    const kind = one ? keyKind(one) : null;
    const id = one ? keyUuid(one) : '';
    const near = 9 / pxPerMm;
    const items: ContextItem[] = [];
    if (!hit) {
      return {
        items: [
          { id: 'route', label: L('Yol çiz', 'Route track'), shortcut: 'X', onClick: () => chooseTool('route') },
          { id: 'zone', label: L('Bakır bölge çiz', 'Draw copper zone'), onClick: () => chooseTool('draw-zone') },
          { id: 'cutout', label: L('Bölgeden alan çıkar', 'Cut out of a zone'), disabled: !zonedPcb.zones?.length, onClick: () => chooseTool('draw-cutout') },
          { id: 'rulearea', label: L('Yasak bölge çiz', 'Draw rule area'), onClick: () => chooseTool('draw-rulearea') },
          null,
          { id: 'paste', label: L('Yapıştır', 'Paste'), shortcut: 'Ctrl+V', disabled: !pcbClipboard, onClick: () => pasteFrom(pcbClipboard, 'Yapıştırıldı') },
          { id: 'select-all', label: L('Tümünü seç', 'Select all'), shortcut: 'Ctrl+A', onClick: () => select(pickInBox(project, { x: -1e4, y: -1e4 }, { x: 1e4, y: 1e4 }, pickContext)) },
          { id: 'fit', label: L('Kartı ekrana sığdır', 'Fit board'), shortcut: 'Home', onClick: () => fitBoardToViewport() },
          null,
          { id: 'clean', label: L('Gereksiz yol ve via parçalarını temizle', 'Clean up tracks and vias'), onClick: () => {
            const c = cleanTracks(project.pcb);
            edit(c.pcb, 'Yollar Temizlendi', `${c.removed} parça`);
            onNotify?.(c.removed ? L(`${c.removed} gereksiz parça silindi`, `${c.removed} redundant pieces removed`) : L('Gereksiz parça yok', 'Nothing to clean up'));
          } },
        ],
      };
    }
    if (kind === 'track') {
      const t = project.pcb.tracks.find((q) => q.uuid === id);
      const grip = gripAt(project.pcb, id, at, near);
      const inner = grip?.part === 'corner' && t && grip.index > 0 && grip.index < t.points.length - 1;
      items.push(
        { id: 'corner-add', label: L('Köşe ekle', 'Add corner'), onClick: () => edit(addTrackCorner(project.pcb, id, snapOn(id, at)), 'Yola Köşe Eklendi', t?.netName ?? '') },
        ...(inner ? [{ id: 'corner-remove', label: L('Köşeyi sil', 'Remove corner'), onClick: () => edit(removeTrackCorner(project.pcb, id, grip.index), 'Yol Köşesi Silindi', t.netName) }] : []),
        { id: 'net', label: L('Ağın tüm bakırını seç', 'Select all copper of the net'), shortcut: 'U', onClick: selectNets },
        { id: 'class-size', label: L('Ağ sınıfı genişliğini uygula', 'Use net class width'), onClick: useClassSizes },
        { id: 'fence', label: L('İki yanına GND via dizisi ekle', 'Add ground via fence'), disabled: t?.netName === 'GND', onClick: () => addStitching(one!) },
        null
      );
    } else if (kind === 'via') {
      items.push(
        { id: 'net', label: L('Ağın tüm bakırını seç', 'Select all copper of the net'), shortcut: 'U', onClick: selectNets },
        { id: 'class-size', label: L('Ağ sınıfı ölçüsünü uygula', 'Use net class size'), onClick: useClassSizes },
        null
      );
    } else if (kind === 'zone' || kind === 'keepout' || kind === 'gfx') {
      const rings = areaRings(project.pcb, kind, id);
      const lock = isLocked(one!);
      let corner: { ring: number; index: number } | null = null;
      let best = near;
      rings.forEach((q, ring) => q.forEach((c, index) => {
        const d = Math.hypot(c.x - at.x, c.y - at.y);
        if (d <= best) [best, corner] = [d, { ring, index }];
      }));
      const c = corner as { ring: number; index: number } | null;
      const ring = rings.reduce((b, q, i) => (nearestSegment([...q, q[0]], at).dist < nearestSegment([...rings[b], rings[b][0]], at).dist ? i : b), 0);
      if (rings.length > 0 && !lock) {
        items.push(
          { id: 'corner-add', label: L('Köşe ekle', 'Add corner'), onClick: () => edit(addAreaCorner(project.pcb, kind, id, at)?.pcb ?? project.pcb, 'Köşe Eklendi', NAMES[kind]) },
          ...(c && rings[c.ring].length > 3 ? [{ id: 'corner-remove', label: L('Köşeyi sil', 'Remove corner'), onClick: () => edit(removeAreaCorner(project.pcb, kind, id, c.ring, c.index), 'Köşe Silindi', NAMES[kind]) }] : [])
        );
      }
      if (kind === 'zone') {
        const z = zonedPcb.zones?.find((q) => q.uuid === id);
        items.push(
          ...(z?.polygonMm
            ? [{ id: 'cutout', label: L('İçinden alan çıkar', 'Cut an opening'), disabled: Boolean(lock), onClick: () => chooseTool('draw-cutout') }]
            : [{ id: 'outline', label: L('Sınırını düzenlenebilir yap', 'Make the outline editable'), onClick: () => outlineZone(id) }]),
          ...(ring > 0 && !lock ? [{ id: 'opening-remove', label: L('Bu boşluğu kapat', 'Close this opening'), onClick: () => edit(removeOpening(project.pcb, id, ring), 'Boşluk Kapatıldı', z?.netName ?? '') }] : []),
          null,
          ...activeCopperLayers.filter((l) => l !== z?.layer).map((l) => ({ id: `copy-${l}`, label: L(`${l} katmanına kopyala`, `Copy to ${l}`), onClick: () => copyZoneTo(id, l) })),
          { id: 'stitch', label: L(`Via dikişi ekle (${stitch.pitchMm} mm)`, `Stitch with vias (${stitch.pitchMm} mm)`), onClick: () => addStitching(one!) },
          { id: 'net', label: L('Ağın tüm bakırını seç', 'Select all copper of the net'), shortcut: 'U', onClick: selectNets }
        );
      }
      const g = kind === 'gfx' ? getBoardGraphics(project.pcb).find((q) => q.uuid === id) : undefined;
      if (g && g.layer !== 'Edge.Cuts' && closedOutline(g)) {
        const turn = (to: 'zone' | 'keepout') => {
          const uuid = `${to}-${Date.now().toString(36)}`;
          const layer = isCopperLayer(g.layer) ? g.layer : copperRef.current;
          edit(areaFromGraphic(project.pcb, id, to === 'zone' ? { kind: 'zone', netName: zoneDraft.net, layer } : { kind: 'keepout' }, uuid), 'Çizim Bölgeye Çevrildi', to);
          select([itemKey(to, uuid)]);
        };
        items.push({ id: 'to-zone', label: L('Bakır bölgeye çevir', 'Turn into a copper zone'), onClick: () => turn('zone') }, { id: 'to-keepout', label: L('Yasak bölgeye çevir', 'Turn into a rule area'), onClick: () => turn('keepout') });
      }
      items.push(null);
    } else if (kind === 'fp') {
      items.push(
        { id: 'flip', label: L('Kartın diğer yüzüne al', 'Flip to the other side'), shortcut: 'F', disabled: Boolean(isLocked(one!)), onClick: () => onFlipFootprint(id) },
        { id: 'rats', label: L('Bağlantı çizgilerini göster', 'Show its ratsnest'), onClick: () => setLocalRats((cur) => { const next = new Set(cur); if (!next.delete(id)) next.add(id); return next; }) },
        null
      );
    } else if (!one) {
      const zones = uuidsOf(sel, 'zone').size;
      if (zones > 1) items.push({ id: 'merge', label: L('Bölgeleri birleştir', 'Merge zones'), onClick: mergeSelected });
      if (uuidsOf(sel, 'track').size + uuidsOf(sel, 'via').size > 0) {
        items.push({ id: 'net', label: L('Ağların tüm bakırını seç', 'Select all copper of the nets'), shortcut: 'U', onClick: selectNets }, { id: 'class-size', label: L('Ağ sınıfı ölçülerini uygula', 'Use net class sizes'), onClick: useClassSizes });
      }
      items.push(null);
    }
    const real = sel.some((k) => keyKind(k) !== 'pad');
    if (real) {
      items.push(
        { id: 'rotate', label: L('90° döndür', 'Rotate 90°'), shortcut: 'R', onClick: () => (selectedUuid ? onRotateFootprint(selectedUuid) : rotateSelection()) },
        { id: 'copy', label: L('Kopyala', 'Copy'), shortcut: 'Ctrl+C', onClick: () => copySelection() },
        { id: 'duplicate', label: L('Çoğalt', 'Duplicate'), shortcut: 'Ctrl+D', onClick: duplicateSelection },
        ...(sel.some((k) => isLocked(k) !== null) ? [{ id: 'lock', label: sel.some((k) => isLocked(k) === false) ? L('Kilitle', 'Lock') : L('Kilidi aç', 'Unlock'), shortcut: 'L', onClick: toggleLock }] : []),
        null,
        { id: 'properties', label: L('Özellikler', 'Properties'), onClick: () => (floatProperties ? patchView({ propertiesOpen: true }) : onShowProperties()) },
        { id: 'delete', label: L('Sil', 'Delete'), shortcut: 'Del', danger: true, onClick: deleteSelection }
      );
    }
    return { title: one && kind ? `${NAMES[kind]}${pickedNet ? ` · ${pickedNet}` : ''}` : L(`${sel.length} öğe`, `${sel.length} items`), items };
  };
  const NAMES: Record<string, string> = tr
    ? { fp: 'Footprint', track: 'Yol', via: 'Via', pad: 'Pad', gfx: 'Çizim', zone: 'Bakır bölge', keepout: 'Yasak bölge' }
    : { fp: 'Footprint', track: 'Track', via: 'Via', pad: 'Pad', gfx: 'Drawing', zone: 'Copper zone', keepout: 'Rule area' };
  /** Grid point nearest to `at`, for a new corner on a track */
  const snapOn = (_uuid: string, at: PtMm) => snap(at.x, at.y, 'tracks');

  // Hotkeys: Esc, Del, arrows, R, U, N / Shift+N grid, X route, D diff pair, V via, K cut, E erase, H pan, Home fit …
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const toggle = el instanceof HTMLInputElement && ['checkbox', 'radio', 'range', 'color'].includes(el.type);
      if (el && !toggle && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const use = () => e.preventDefault();

      if (e.key === 'Home') {
        use();
        fitBoardToViewport();
      } else if (ctrl && !e.shiftKey && (key === 'c' || key === 'x')) {
        if (sel.length === 0) return;
        use();
        copySelection(key === 'x');
      } else if (ctrl && !e.shiftKey && key === 'v') {
        if (!pcbClipboard) return;
        use();
        pasteFrom(pcbClipboard, 'Yapıştırıldı');
      } else if (ctrl && key === 'd') {
        use();
        duplicateSelection();
      } else if (ctrl && key === 'a') {
        use();
        chooseTool('select');
        select(pickInBox(project, { x: -1e4, y: -1e4 }, { x: 1e4, y: 1e4 }, pickContext));
      } else if (ctrl) {
        return;
      } else if (e.shiftKey && key === 's') {
        use();
        setSingleLayerMode((v) => !v);
      } else if (key === 'n') {
        use();
        const next = stepGrid(gridConfig, e.shiftKey ? -1 : 1);
        updateGridConfig(next);
        onNotify?.(`Grid: ${formatStep(gridStep(next), next.unit)}`);
      } else if (e.shiftKey && key === 'p') {
        use();
        const ids = getBoardLayers(project.pcb.stackup).map((l) => l.id);
        const list = [...LAYER_PRESETS.filter((q) => q.id !== 'none').map((q) => { const vis = layersOfPreset(q.id, ids); return { name: tr ? q.tr : q.en, hidden: ids.filter((l) => !vis.has(l)) }; }), ...view.userPresets];
        const at = list.findIndex((q) => q.hidden.length === view.hidden.length && q.hidden.every((l) => view.hidden.includes(l)));
        const next = list[(at + 1) % list.length];
        patchView({ hidden: next.hidden });
        onNotify?.(next.name);
      } else if (e.shiftKey && key === 'o') {
        if (viewports.length === 0) return;
        use();
        viewportIndex.current = (viewportIndex.current + 1) % viewports.length;
        goToViewport(viewports[viewportIndex.current]);
        onNotify?.(viewports[viewportIndex.current].name);
      } else if (e.key === '/' && (tool === 'route' || tool === 'diff-route')) {
        use();
        setFlipCorner((f) => !f);
      } else if (e.key.startsWith('Arrow') && sel.length > 0 && tool === 'select') {
        use();
        const g = gridStep(gridConfig);
        const k = e.shiftKey ? 10 : 1;
        nudge((e.key === 'ArrowLeft' ? -g.xMm : e.key === 'ArrowRight' ? g.xMm : 0) * k, (e.key === 'ArrowUp' ? -g.yMm : e.key === 'ArrowDown' ? g.yMm : 0) * k);
      } else if (key === 'r' && sel.length > 0 && !selectedUuid) {
        use();
        rotateSelection();
      } else if (key === 'u' && sel.length > 0) {
        use();
        selectNets();
      } else if (key === 'h') {
        use();
        chooseTool('pan');
      } else if (key === 'x') {
        use();
        chooseTool('route');
      } else if (key === 'k') {
        use();
        chooseTool('cut-track');
      } else if (key === 'e') {
        use();
        chooseTool('delete-track');
      } else if (key === 'd') {
        use();
        chooseTool('diff-route');
      } else if (key === 'v') {
        if (tool === 'route' && routePoints.length > 0) {
          use();
          const last = routePoints[routePoints.length - 1];
          const seg = computeRouteSegment(last, hoverMm, posture, flipCorner);
          commitActiveRoute([...routePoints, ...seg.slice(1)], activeLayer);
          onAddVia({
            uuid: `via-${Date.now()}`,
            netName: routeNetName,
            xNm: mmToNm(hoverMm.xMm),
            yNm: mmToNm(hoverMm.yMm),
            diameterNm: mmToNm(viaSizeFor(project, routeNetName).diameterMm),
            drillNm: mmToNm(viaSizeFor(project, routeNetName).drillMm),
            protection: viaProtection,
          });
          setActiveLayer((cur) => {
            const idx = activeCopperLayers.indexOf(cur);
            return activeCopperLayers[(idx + 1) % activeCopperLayers.length] ?? 'F.Cu';
          });
          setRoutePoints([hoverMm]);
        } else chooseTool('via');
      } else if (e.key === 'Enter') {
        if ((tool === 'route' || tool === 'diff-route') && routePoints.length > 0) {
          use();
          const last = routePoints[routePoints.length - 1];
          const seg = computeRouteSegment(last, hoverMm, posture, flipCorner);
          commitActiveRoute([...routePoints, ...seg.slice(1)]);
          setRoutePoints([]);
        } else if (draft) {
          use();
          finishOpenShape();
        }
      } else if (e.key === 'Backspace' && draft && draft.pts.length > 1) {
        use();
        setDraft({ ...draft, pts: draft.pts.slice(0, -1) });
      } else if (e.key === 'Backspace' && routePoints.length > 0) {
        use();
        // One leg back; the first point ends the route
        setRoutePoints(routePoints.slice(0, -1));
      } else if (e.key === 'Escape') {
        const p = press.current;
        if (p && (p.mode === 'move' || p.mode === 'handle' || p.mode === 'copper')) onLivePcb(p.base.pcb);
        if (p?.mode === 'path') setRoutePoints(p.points);
        setDragConflict(null);
        press.current = null;
        setMoving(null);
        setBoxDrag(null);
        // First Esc ends what is being drawn, the next one returns to the arrow
        if (draft || routePoints.length > 0) {
          setDraft(null);
          setRoutePoints([]);
          return;
        }
        setNewContour(null);
        setRulerStart(null);
        setRulerEnd(null);
        setShapePanelOpen(false);
        setFpPickerOpen(false);
        setAlignMenuOpen(false);
        setGridPopoverOpen(false);
        setConfirmRipUpAll(false);
        if (tool === 'select') select([]);
        setTool('select');
      } else if (key === 'l' && sel.length > 0 && onUpdatePcbBoard) {
        use();
        toggleLock();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length > 0) {
        use();
        deleteSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // ── Views ────────────────────────────────────────────────────────────────
  const viewportIndex = useRef(-1);
  const goToViewport = (v: SavedViewport) => {
    setZoom(v.zoom);
    setPan({
      x: (viewportSize.w - RULER_SIZE) / 2 - v.xMm * PX_PER_MM * v.zoom,
      y: (viewportSize.h - RULER_SIZE) / 2 - v.yMm * PX_PER_MM * v.zoom,
    });
  };
  const currentViewport = () => ({
    xMm: Number((((viewportSize.w - RULER_SIZE) / 2 - pan.x) / pxPerMm).toFixed(3)),
    yMm: Number((((viewportSize.h - RULER_SIZE) / 2 - pan.y) / pxPerMm).toFixed(3)),
    zoom,
  });
  const zoomAt = (factor: number, cx = viewportSize.w / 2, cy = viewportSize.h / 2) => {
    const next = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor)).toFixed(4));
    if (next === zoom) return;
    setPan({ x: cx - ((cx - pan.x) / zoom) * next, y: cy - ((cy - pan.y) / zoom) * next });
    setZoom(next);
  };

  // React attaches wheel listeners passively; a native one is needed to stop the page from scrolling
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Wheel zooms, Shift scrolls sideways, Ctrl scrolls up and down; a trackpad pinch arrives as Ctrl with small steps
    const pinch = e.ctrlKey && Math.abs(e.deltaY) < 50 && e.deltaMode === 0 && !Number.isInteger(e.deltaY);
    if (e.shiftKey && !e.ctrlKey) setPan((q) => ({ ...q, x: q.x - (e.deltaY || e.deltaX) }));
    else if (e.ctrlKey && !pinch) setPan((q) => ({ ...q, y: q.y - e.deltaY }));
    else zoomAt(pinch ? Math.exp(-e.deltaY * 0.01) : e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - rect.left, e.clientY - rect.top);
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  // ── Mouse ────────────────────────────────────────────────────────────────
  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button > 2) return; // side buttons are undo / redo
    if (e.button === 1 || e.button === 2 || tool === 'pan') {
      e.preventDefault();
      setPanning({ startClientX: e.clientX, startClientY: e.clientY, startPanX: pan.x, startPanY: pan.y });
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    const raw = clientToRaw(e.clientX, e.clientY);
    const at = resolvePoint(raw, { shift: e.shiftKey });
    const pt = { xMm: at.x, yMm: at.y };
    const at0 = { cx: e.clientX, cy: e.clientY };
    const tol = 5 / pxPerMm;

    if (isDrawTool(tool)) {
      if (e.detail >= 2 && draft) return; // the double click handler ends the shape
      const fresh = !draft;
      addDrawPoint({ x: at.x, y: at.y }, false);
      press.current = fresh && POINTS_NEEDED[tool] > 1 ? { mode: 'draw', ...at0 } : null;
      return;
    }

    switch (tool) {
      case 'cut-track': {
        const cut = splitTrackAtPoint(project.pcb.tracks, raw.x, raw.y, { hitRadiusMm: Math.max(0.3, 8 / pxPerMm), gapMm: 0.5 });
        if (cut.split && onUpdatePcbBoard) {
          onUpdatePcbBoard(
            (pcb) => ({ ...pcb, tracks: cut.tracks }),
            'Bakır Yol Kesildi',
            `X=${raw.x.toFixed(1)}mm, Y=${raw.y.toFixed(1)}mm noktasında yol ikiye bölündü.`
          );
          onNotify?.(tr ? 'Bakır yol izolasyon boşluğu ile ikiye kesildi.' : 'Copper track split cleanly with isolation gap.');
        }
        return;
      }
      case 'set-origin':
        updateGridConfig({ ...gridConfig, originXMm: at.x, originYMm: at.y });
        onNotify?.(`Grid 0,0 → X ${formatLength(at.x, gridConfig.unit)}, Y ${formatLength(at.y, gridConfig.unit)}`);
        setTool('select');
        return;
      case 'place-footprint':
        placeFootprint({ x: at.x, y: at.y });
        return;
      case 'measure':
        if (!rulerStart || rulerEnd) {
          setRulerStart(pt);
          setRulerEnd(null);
          press.current = { mode: 'measure', ...at0 };
        } else setRulerEnd(pt);
        return;
      case 'via':
        {
          const under = pickAt(project, raw, 2 / pxPerMm, pickContext).find((k) => keyKind(k) === 'track');
          const netName = at.pad?.netName ?? project.pcb.tracks.find((q) => under === itemKey('track', q.uuid))?.netName ?? routeNetName;
          const size = viaSizeFor(project, netName);
          onAddVia({ uuid: `via-${Date.now()}`, netName, xNm: mmToNm(at.x), yNm: mmToNm(at.y), diameterNm: mmToNm(size.diameterMm), drillNm: mmToNm(size.drillMm), protection: viaProtection });
        }
        return;
      case 'route':
      case 'diff-route':
        if (routePoints.length === 0) {
          const net = at.pad?.netName ?? at.net;
          if (net) setRouteNetName(net);
          setRoutePoints([pt]);
          press.current = { mode: 'route', ...at0 };
        } else {
          const finish = Boolean(at.pad || at.net) || e.detail >= 2;
          // Pressing on what is already drawn can become a pull, so the click waits for the release
          const drawn = routePoints.map((q) => ({ x: q.xMm, y: q.yMm }));
          const corner = drawn.findIndex((q, i) => i > 0 && Math.hypot(q.x - raw.x, q.y - raw.y) < 8 / pxPerMm);
          const run = drawn.length > 1 ? nearestSegment(drawn, raw) : null;
          if (e.detail < 2 && !at.pad && (corner > 0 || (run && run.dist < 5 / pxPerMm))) {
            press.current = { mode: 'path', corner, segment: run?.index ?? 0, points: routePoints, at: pt, finish, ...at0, moved: false };
          } else extendRoute(pt, finish);
        }
        return;
      case 'local-ratsnest': {
        const hit = pickAt(project, raw, tol, { ...pickContext, filter: { ...pickContext.filter, tracks: false, vias: false, graphics: false, zones: false } }).find((k) => keyKind(k) === 'fp');
        if (hit) {
          setLocalRats((cur) => {
            const next = new Set(cur);
            if (!next.delete(keyUuid(hit))) next.add(keyUuid(hit));
            return next;
          });
        }
        return;
      }
      case 'delete-track': {
        const hit = deletableAt(raw);
        if (hit) deleteKeys([hit]);
        return;
      }
      default:
    }

    // Arrow tool: handle → item → selection box
    const grab = nearestHandle(raw);
    if (grab && e.detail < 2) {
      press.current = { mode: 'handle', handle: grab, ...at0, base: project, moved: false };
      return;
    }
    const things = pickAt(project, raw, tol, pickContext);
    const hits = [...new Set([...things, ...pourAt(analysis.zones, raw, pickContext)])];
    // Alt steps through items lying on top of each other
    const cur = hits.findIndex((k) => sel.includes(k));
    const hit = e.altKey && hits.length > 0 ? hits[(cur + 1) % hits.length] : (things.find((k) => sel.includes(k)) ?? hits[0] ?? null);
    const add = e.shiftKey;
    const remove = e.ctrlKey || e.metaKey;
    const already = hit !== null && sel.includes(hit);
    // A zone is moved by its border; pressing on its copper selects it and a drag still draws a box
    const movable = hit !== null && !add && !remove && keyKind(hit) !== 'pad' && things.includes(hit);
    if (hit && movable && sel.length <= (already ? 1 : Infinity) && (keyKind(hit) === 'track' || keyKind(hit) === 'via')) {
      // One track or via is pulled into shape instead of being moved off its place
      if (!already) select([hit]);
      press.current = { mode: 'copper', key: hit, grip: keyKind(hit) === 'track' ? gripAt(project.pcb, keyUuid(hit), raw, 0) : null, grab: raw, ...at0, base: project, last: '' };
      return;
    }
    if (hit && movable && (already || keyKind(hit) === 'fp')) {
      const keys = already ? sel : [hit];
      if (!already) select(keys);
      const lone = keys.length === 1 && keyKind(hit) === 'fp' ? project.pcb.footprints.find((f) => f.uuid === keyUuid(hit)) : undefined;
      if (lone?.locked) {
        onNotify?.(tr ? `${lone.refdes} kilitli (L ile kilidi açın)` : `${lone.refdes} is locked (press L to unlock)`);
        return;
      }
      const b = selectionBox(project, keys);
      const anchor = project.pcb.footprints.find((f) => keys.includes(itemKey('fp', f.uuid)));
      press.current = {
        mode: 'pending-move',
        keys,
        ref: anchor ? { x: nmToMm(anchor.xNm), y: nmToMm(anchor.yNm) } : { x: b?.minX ?? raw.x, y: b?.minY ?? raw.y },
        target: anchor ? 'footprints' : keyKind(hit) === 'track' ? 'tracks' : keyKind(hit) === 'via' ? 'vias' : 'graphics',
        ...at0,
        base: project,
        last: '',
      };
      return;
    }
    // Held button from here on draws a selection box, no matter what lies underneath
    press.current = { mode: 'box', from: raw, ...at0, moved: false, clicked: hit, add, remove };
  };

  const extendRoute = (pt: { xMm: number; yMm: number }, finish: boolean) => {
    const last = routePoints[routePoints.length - 1];
    if (!last) return;
    const merged = [...routePoints, ...computeRouteSegment(last, pt, posture, flipCorner).slice(1)];
    if (finish) {
      commitActiveRoute(merged);
      setRoutePoints([]);
    } else setRoutePoints(merged);
  };

  const pickedNet = useMemo(() => {
    if (sel.length !== 1) return null;
    const id = keyUuid(sel[0]);
    const list = { track: project.pcb.tracks, via: project.pcb.vias, zone: zonedPcb.zones ?? [] }[keyKind(sel[0]) as 'track' | 'via' | 'zone'];
    if (list) return (list as Array<{ uuid: string; netName: string }>).find((q) => q.uuid === id)?.netName || null;
    return keyKind(sel[0]) === 'pad' ? (padTargets.find((q) => `${q.fpUuid}:${q.pinNumber}:${q.index}` === id)?.netName ?? null) : null;
  }, [padTargets, project.pcb, sel, zonedPcb]);
  useEffect(() => {
    onPickNet(pickedNet);
    return () => onPickNet(null);
  }, [onPickNet, pickedNet]);

  const handleSvgDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const raw = clientToRaw(e.clientX, e.clientY);
    const h = tool === 'select' ? nearestHandle(raw) : undefined;
    if (h?.kind === 'track') {
      edit(removeTrackCorner(project.pcb, h.uuid, h.index), 'Yol Köşesi Silindi', '');
      return;
    }
    if (h && h.ring !== undefined) {
      const kind: AreaKind = h.kind;
      if (h.edge) edit(addAreaCorner(project.pcb, kind, h.uuid, h.at)?.pcb ?? project.pcb, 'Köşe Eklendi', NAMES[kind]);
      else edit(removeAreaCorner(project.pcb, kind, h.uuid, h.ring, h.index), 'Köşe Silindi', NAMES[kind]);
      return;
    }
    if ((tool === 'route' || tool === 'diff-route') && routePoints.length >= 2) {
      commitActiveRoute(routePoints);
      setRoutePoints([]);
    } else if (draft) finishOpenShape();
    else if (tool === 'select' && sel.length > 0) {
      if (floatProperties) patchView({ propertiesOpen: true });
      else onShowProperties();
    }
  };

  /** What the eraser would take; poured copper only when nothing else is near */
  const deletableAt = (raw: PtMm): PcbItemKey | undefined =>
    [...pickAt(project, raw, 5 / pxPerMm, pickContext), ...pourAt(analysis.zones, raw, pickContext)].find((k) => keyKind(k) !== 'pad' && !isLocked(k));

  /** Net of the copper under the pointer */
  const netUnder = (raw: { x: number; y: number }): { name: string; what: string } | null => {
    for (const k of pickAt(project, raw, 3 / pxPerMm, pickContext)) {
      const id = keyUuid(k);
      switch (keyKind(k)) {
        case 'pad': {
          const pad = padTargets.find((q) => `${q.fpUuid}:${q.pinNumber}:${q.index}` === id);
          return pad ? { name: pad.netName ?? (tr ? 'bağlı değil' : 'not connected'), what: `${pad.refdes}.${pad.pinNumber}` } : null;
        }
        case 'track': {
          const t = project.pcb.tracks.find((q) => q.uuid === id);
          return t ? { name: t.netName || '—', what: `${t.layer} · ${nmToMm(t.widthNm).toFixed(2)} mm` } : null;
        }
        case 'via':
          return { name: project.pcb.vias.find((q) => q.uuid === id)?.netName || '—', what: 'Via' };
        case 'zone': {
          const z = zonedPcb.zones?.find((q) => q.uuid === id);
          return z ? { name: z.netName, what: `${tr ? 'Bölge' : 'Zone'} · ${z.layer}` } : null;
        }
      }
    }
    return null;
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (panning) {
      if (e.buttons === 0) {
        setPanning(null);
        return;
      }
      setPan({
        x: panning.startPanX + (e.clientX - panning.startClientX),
        y: panning.startPanY + (e.clientY - panning.startClientY),
      });
      return;
    }
    const raw = clientToRaw(e.clientX, e.clientY);
    const at = resolvePoint(raw, { shift: e.shiftKey });
    setHoverMm({ xMm: at.x, yMm: at.y });
    setSnappedPad(at.pad);

    const u = gridConfig.unit;
    const rel = { x: at.x - gridConfig.originXMm, y: at.y - gridConfig.originYMm };
    const where = view.polar
      ? `r ${formatLength(Math.hypot(rel.x, rel.y), u)}, θ ${((Math.atan2(-rel.y, rel.x) * 180) / Math.PI).toFixed(1)}°`
      : `X ${formatLength(at.x, u)}, Y ${formatLength(at.y, u)}`;
    onCursorMove(
      `PCB: ${where} · Grid: ${formatStep(gridStepFor(gridConfig, toolGrid(tool)), u)} · ${getLayerInfo(activeLayerId).label}${
        moving
          ? moving.detached
            ? ' · Ctrl (Yollar Ayrıldı)'
            : ' · Bağlı Sürükleme'
          : at.pad
            ? ` · Pad: ${at.pad.refdes}.${at.pad.pinNumber}${at.pad.netName ? ` (${at.pad.netName})` : ''}`
            : ''
      }`
    );

    const p = press.current;
    window.clearTimeout(hoverTimer.current);
    if (hoverNet) setHoverNet(null);
    if (!p) {
      const [cx, cy] = [e.clientX, e.clientY];
      hoverTimer.current = window.setTimeout(() => {
        const net = netUnder(raw);
        const r = viewportRef.current?.getBoundingClientRect();
        if (net && r) setHoverNet({ ...net, x: cx - r.left, y: cy - r.top });
      }, 180);
      if (tool === 'delete-track') {
        const hit = deletableAt(raw);
        setHoveredTrackUuid(hit ? keyUuid(hit) : null);
      } else if (hoveredTrackUuid) setHoveredTrackUuid(null);
      return;
    }
    if (e.buttons === 0) {
      // The button was released outside the canvas
      endPress(e.clientX, e.clientY, e.shiftKey);
      return;
    }
    const dx = (e.clientX - p.cx) / pxPerMm;
    const dy = (e.clientY - p.cy) / pxPerMm;
    const far = Math.hypot(e.clientX - p.cx, e.clientY - p.cy) >= DRAG_PX;
    if (p.mode === 'box') {
      if (far) p.moved = true;
      if (p.moved) setBoxDrag({ from: p.from, to: raw });
    } else if (p.mode === 'handle') {
      if (!far && !p.moved) return;
      p.moved = true;
      const g = snap(p.handle.at.x + dx, p.handle.at.y + dy, 'graphics');
      const next = pullHandle(p.base, p.handle, p.handle.kind === 'track' ? snap(raw.x, raw.y, 'tracks') : g, e.ctrlKey || e.metaKey);
      onLivePcb(next);
      if (p.handle.kind === 'track') setDragConflict(conflictOf(p.base.pcb, next));
    } else if (p.mode === 'copper') {
      if (!far && !p.last) return;
      const to = snap(raw.x, raw.y, p.grip ? 'tracks' : 'vias');
      const detach = e.ctrlKey || e.metaKey;
      const tag = `${to.x},${to.y},${detach}`;
      if (tag === p.last) return;
      p.last = tag;
      setMoving({ fps: new Set(), detached: detach });
      const model = getPcbAnalysis(p.base).model;
      const next = detach
        ? moveItems(p.base, [p.key], to.x - snap(p.grab.x, p.grab.y, 'tracks').x, to.y - snap(p.grab.x, p.grab.y, 'tracks').y, { detach })
        : p.grip
          ? dragTrackSegment(p.base, p.grip.uuid, p.grip.index, p.grab, to, posture, model)
          : dragVia(p.base, keyUuid(p.key), to, posture, model);
      onLivePcb(next);
      setDragConflict(conflictOf(p.base.pcb, next));
    } else if (p.mode === 'path') {
      if (!far && !p.moved) return;
      p.moved = true;
      const pts = p.points.map((q) => ({ x: q.xMm, y: q.yMm }));
      const to = snap(raw.x, raw.y, 'tracks');
      const legs = legsOf(posture);
      const next = tidyPath(p.corner > 0 ? pullPoint(pts, p.corner, to, legs) : pullSegment(pts, p.segment, to, legs), 1e-4);
      setRoutePoints(next.map((q) => ({ xMm: Number(q.x.toFixed(4)), yMm: Number(q.y.toFixed(4)) })));
    } else if (p.mode === 'pending-move' || p.mode === 'move') {
      if (p.mode === 'pending-move') {
        if (!far) return;
        p.mode = 'move';
      }
      const g = snap(p.ref.x + dx, p.ref.y + dy, p.target);
      const detach = e.ctrlKey || e.metaKey;
      const tag = `${g.x},${g.y},${detach}`;
      if (tag === p.last) return;
      p.last = tag;
      setMoving({ fps: uuidsOf(p.keys, 'fp'), detached: detach });
      onLivePcb(moveItems(p.base, p.keys, g.x - p.ref.x, g.y - p.ref.y, { detach, posture }));
    }
  };

  /** Closest rule violation of the tracks that differ between two boards */
  const conflictOf = (before: PcbBoard, after: PcbBoard) => {
    if (before === after) return null;
    const old = new Set(before.tracks);
    let worst: ReturnType<typeof findRouteConflict> = null;
    for (const q of after.tracks) {
      if (old.has(q)) continue;
      const c = findRouteConflict(analysedProject, analysis.model, { netName: q.netName, layer: q.layer, widthMm: nmToMm(q.widthNm), points: q.points.map((k) => ({ x: nmToMm(k.xNm), y: nmToMm(k.yNm) })) });
      if (c && (!worst || c.gapMm < worst.gapMm)) worst = c;
    }
    return worst;
  };

  const endPress = (clientX: number, clientY: number, shift: boolean) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    setDragConflict(null);
    const far = Math.hypot(clientX - p.cx, clientY - p.cy) >= DRAG_PX;
    if (p.mode === 'box') {
      setBoxDrag(null);
      const found = p.moved ? pickInBox(project, p.from, clientToRaw(clientX, clientY), pickContext) : p.clicked ? [p.clicked] : [];
      if (p.remove) select(sel.filter((k) => !found.includes(k)));
      else if (p.add) {
        // Shift-click toggles one item, Shift-drag only adds
        const again = !p.moved && found.length === 1 && sel.includes(found[0]);
        select(again ? sel.filter((k) => k !== found[0]) : [...sel, ...found.filter((k) => !sel.includes(k))]);
      } else select(found);
      const pad = !p.moved && found.length === 1 && keyKind(found[0]) === 'pad' ? keyUuid(found[0]) : null;
      if (pad) {
        const [fpId, pin] = pad.split(':');
        onHighlightNet?.(padTargets.find((q) => q.fpUuid === fpId && q.pinNumber === pin)?.netName ?? null);
      }
    } else if (p.mode === 'move') {
      setMoving(null);
      if (p.last && p.last !== `${p.ref.x},${p.ref.y},false`) onCommitDragSnapshot(p.base);
    } else if (p.mode === 'pending-move') {
      // A plain click on one item of a group keeps only that item
      const hit = pickAt(project, clientToRaw(clientX, clientY), 5 / pxPerMm, pickContext).find((k) => p.keys.includes(k));
      if (hit && p.keys.length > 1) select([hit]);
    } else if (p.mode === 'handle') {
      if (p.moved) onCommitDragSnapshot(p.base);
    } else if (p.mode === 'copper') {
      setMoving(null);
      if (!p.last) return;
      if (p.base.pcb !== project.pcb) onCommitDragSnapshot(p.base);
      else if (!p.grip) onNotify?.(tr ? 'Bu via bir pedin üzerinde; ayırarak taşımak için Ctrl ile sürükleyin' : 'This via sits on a pad; hold Ctrl to move it off');
    } else if (p.mode === 'path') {
      if (!p.moved) extendRoute(p.at, p.finish);
    } else if (far) {
      // Press, drag, release draws in one go; a short click keeps the point-by-point way
      const at = resolvePoint(clientToRaw(clientX, clientY), { shift });
      if (p.mode === 'draw') addDrawPoint({ x: at.x, y: at.y }, true);
      else if (p.mode === 'route') extendRoute({ xMm: at.x, yMm: at.y }, Boolean(at.pad || at.net));
      else setRulerEnd({ xMm: at.x, yMm: at.y });
    }
  };

  const openMenu = (e: React.MouseEvent) => {
    if (tool !== 'select' && tool !== 'pan') {
      // While something is being drawn the right button steps back like Esc
      if (draft || routePoints.length > 0) {
        setDraft(null);
        setRoutePoints([]);
      } else chooseTool('select');
      return;
    }
    const at = clientToRaw(e.clientX, e.clientY);
    const hits = pickAt(project, at, 5 / pxPerMm, pickContext);
    const hit = hits.find((k) => sel.includes(k)) ?? hits.find((k) => keyKind(k) !== 'pad') ?? pourAt(analysis.zones, at, pickContext)[0] ?? null;
    if (hit && !sel.includes(hit)) select([hit]);
    if (!hit) select([]);
    setMenu({ x: e.clientX, y: e.clientY, at, hit });
  };

  const handleSvgMouseUp = (e: React.MouseEvent<SVGSVGElement>) => {
    if (panning) {
      setPanning(null);
      // A right click without a drag opens the menu
      if (e.button === 2 && Math.hypot(e.clientX - panning.startClientX, e.clientY - panning.startClientY) < DRAG_PX) openMenu(e);
      return;
    }
    if (e.button === 0) endPress(e.clientX, e.clientY, e.shiftKey);
  };

  // Live preview polyline & length while routing
  const livePreviewPts = useMemo(() => {
    if ((tool !== 'route' && tool !== 'diff-route') || routePoints.length === 0) return [];
    const last = routePoints[routePoints.length - 1];
    const seg = computeRouteSegment(last, hoverMm, posture, flipCorner);
    return [...routePoints, ...seg.slice(1)];
  }, [flipCorner, hoverMm, posture, routePoints, tool]);

  const liveDiffPreview = useMemo(() => {
    if (tool !== 'diff-route' || livePreviewPts.length < 2) return [];
    return (
      generateDiffPairTracks({
        centerlineMm: livePreviewPts,
        baseNetName: routeNetName,
        layer: activeLayer,
        widthMm: trackWidthMm,
        gapMm: diffGapMm,
      }) ?? []
    );
  }, [activeLayer, diffGapMm, livePreviewPts, routeNetName, tool, trackWidthMm]);

  const liveRouteLengthMm = useMemo(() => {
    let total = 0;
    for (let i = 1; i < livePreviewPts.length; i++) {
      total += Math.hypot(
        livePreviewPts[i].xMm - livePreviewPts[i - 1].xMm,
        livePreviewPts[i].yMm - livePreviewPts[i - 1].yMm
      );
    }
    return total;
  }, [livePreviewPts]);

  // Ruler readout
  const activeRulerEnd = rulerEnd ?? (tool === 'measure' && rulerStart ? hoverMm : null);
  const rulerMetrics = useMemo(() => {
    if (!rulerStart || !activeRulerEnd) return null;
    const dx = activeRulerEnd.xMm - rulerStart.xMm;
    const dy = activeRulerEnd.yMm - rulerStart.yMm;
    const dist = Math.hypot(dx, dy);
    const angle = (Math.atan2(-dy, dx) * 180) / Math.PI;
    return { dx, dy, dist, angle };
  }, [activeRulerEnd, rulerStart]);

  // Ruler ticks: round numbers in the active unit, at least 62 px apart
  const rulerTicks = useMemo(() => {
    const k = PX_PER_MM * zoom;
    const unitMm = gridConfig.unit === 'mil' ? 0.0254 : gridConfig.unit === 'in' ? 25.4 : 1;
    const raw = 62 / (k * unitMm);
    const p10 = 10 ** Math.floor(Math.log10(raw));
    const stepU = ([1, 2, 5, 10].find((m) => m * p10 >= raw) ?? 10) * p10;
    const digits = Math.max(0, -Math.floor(Math.log10(stepU) + 1e-9));
    const ticks = (offset: number, size: number) => {
      const out: Array<{ mm: number; px: number; label: string }> = [];
      const first = Math.floor(-offset / (k * unitMm * stepU));
      for (let i = first; i < first + 80; i++) {
        const px = offset + i * stepU * unitMm * k;
        if (px > size) break;
        if (px >= -20) out.push({ mm: i, px, label: (i * stepU).toFixed(digits) });
      }
      return out;
    };
    return { xTicks: ticks(pan.x, viewportSize.w), yTicks: ticks(pan.y, viewportSize.h) };
  }, [gridConfig.unit, pan.x, pan.y, viewportSize.h, viewportSize.w, zoom]);

  // Bring a clicked DRC finding into view and pulse it
  useEffect(() => {
    const at = focusIssue?.issue.atMm;
    if (!at) return;
    const nextZoom = Math.max(2.2, zoomRef.current);
    setZoom(nextZoom);
    setPan({
      x: viewportSize.w / 2 - at.x * PX_PER_MM * nextZoom,
      y: viewportSize.h / 2 - at.y * PX_PER_MM * nextZoom,
    });
    if (at.layer) setActiveLayer(at.layer);
    // Only a new request may move the view, not a resize
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusIssue?.seq]);

  const routeConflict = useMemo(
    () =>
      tool === 'route' && livePreviewPts.length >= 2
        ? findRouteConflict(analysedProject, analysis.model, {
            netName: routeNetName,
            layer: activeLayer,
            widthMm: trackWidthMm,
            points: livePreviewPts.map((p) => ({ x: p.xMm, y: p.yMm })),
          })
        : null,
    [activeLayer, analysedProject, analysis, livePreviewPts, routeNetName, tool, trackWidthMm]
  );

  const liveConflict = dragConflict ?? routeConflict;
  const gndPourActive = Boolean(project.pcb.gndPourEnabled);
  const gndPourLayer = project.pcb.gndPourLayer ?? 'B.Cu';
  const customOutline = project.pcb.outlinePolygonMm;
  const hasCustomOutline = Boolean(customOutline && customOutline.length >= 3);
  const outlinePointsAttr = hasCustomOutline
    ? customOutline!.map((p) => `${p.xMm * PX_PER_MM},${p.yMm * PX_PER_MM}`).join(' ')
    : '';
  const gridNow = gridStepFor(gridConfig, toolGrid(tool));
  const gridPx = {
    x: gridNow.xMm * displayMultiple(gridNow.xMm, pxPerMm) * PX_PER_MM,
    y: gridNow.yMm * displayMultiple(gridNow.yMm, pxPerMm) * PX_PER_MM,
  };
  // Lines keep their width on screen whatever the zoom is
  const namedPads = useMemo<NamedPad[]>(() => {
    if (!show.pads) return [];
    // A lone pin has no net worth naming, only the number the netlist gave it
    const lone = new Set(extractedNets.filter((n) => n.pins.length < 2 && !n.aliases).map((n) => n.name));
    return padTargets
      .filter((p) => (p.layer === 'All' ? activeCopperLayers.some((l) => layerVis[l]) : layerVis[p.layer]))
      .map((p) => ({ ...p, key: `${p.fpUuid}:${p.index}`, number: p.pinNumber, net: p.netName && !lone.has(p.netName) ? p.netName : null }));
  }, [activeCopperLayers, extractedNets, layerVis, padTargets, show.pads]);
  const copperVisible = useCallback((l: CopperLayer) => Boolean(layerVis[l]), [layerVis]);
  const visibleArea = {
    minX: -pan.x / pxPerMm - 1,
    minY: -pan.y / pxPerMm - 1,
    maxX: (viewportSize.w - pan.x) / pxPerMm + 1,
    maxY: (viewportSize.h - pan.y) / pxPerMm + 1,
  };
  const px = 1 / zoom;
  const visibleArt = useMemo(() => ALL_TECH_LAYER_IDS.filter(isLayerVisible), [isLayerVisible]);
  const previewPts = draft
    ? [...draft.pts, { x: hoverMm.xMm, y: hoverMm.yMm }]
    : tool === 'draw-text' || tool === 'draw-table'
      ? [{ x: hoverMm.xMm, y: hoverMm.yMm }]
      : [];
  const preview = isDrawTool(tool) && previewPts.length > 0 ? makeDrawing(tool, previewPts, 'preview') : null;
  const netColor = (net: string) => (view.netColorMode === 'off' ? undefined : view.netColors[net]);
  const setAllGrid = (patch: Partial<PcbGridConfig>) => updateGridConfig({ ...gridConfig, ...patch });

  const toggleObject = (k: PcbObjectKey) => patchView((v) => ({ objects: { ...v.objects, [k]: !v.objects[k] } }));
  const leftStrip: StripItem[][] = [
    [
      { id: 'grid', testId: 'pcb-opt-grid', icon: ICON.grid, title: tr ? 'Grid görünsün' : 'Show grid', active: gridConfig.visible, onClick: () => setAllGrid({ visible: !gridConfig.visible }) },
      { id: 'overrides', testId: 'pcb-opt-overrides', icon: ICON.gridOverride, title: tr ? 'Nesne türüne göre ayrı grid' : 'Grid overrides per object type', active: Boolean(gridConfig.overridesEnabled), onClick: () => { setAllGrid({ overridesEnabled: !gridConfig.overridesEnabled }); if (!gridConfig.overridesEnabled) setGridPopoverOpen(true); } },
      { id: 'snap', testId: 'pcb-opt-snap', icon: ICON.snap, title: tr ? 'Gride yapış' : 'Snap to grid', active: gridConfig.snapEnabled, onClick: () => setAllGrid({ snapEnabled: !gridConfig.snapEnabled }) },
      { id: 'polar', testId: 'pcb-opt-polar', icon: ICON.polar, title: tr ? 'Kutupsal koordinat (r, θ)' : 'Polar coordinates (r, θ)', active: view.polar, onClick: () => patchView({ polar: !view.polar }) },
      ...(['in', 'mil', 'mm'] as const).map((u) => ({ id: `unit-${u}`, testId: `pcb-opt-unit-${u}`, icon: u === 'in' ? ICON.inch : u === 'mil' ? ICON.mil : ICON.mm, title: u === 'in' ? (tr ? 'İnç' : 'Inches') : u === 'mil' ? 'Mil' : (tr ? 'Milimetre' : 'Millimetres'), active: gridConfig.unit === u, onClick: () => setAllGrid({ unit: u }) })),
      { id: 'crosshair', testId: 'pcb-opt-crosshair', icon: ICON.crosshair, title: tr ? 'Tam ekran imleç' : 'Full-window crosshair', active: view.fullCrosshair, onClick: () => patchView({ fullCrosshair: !view.fullCrosshair }) },
      { id: 'constrain', testId: 'pcb-opt-constrain', icon: ICON.constrain, title: tr ? 'Çizgileri 45° açılarla sınırla (Shift: tersi)' : 'Limit lines to 45° (Shift inverts)', active: view.constrain45, onClick: () => patchView({ constrain45: !view.constrain45 }) },
    ],
    [
      { id: 'ratsnest', testId: 'pcb-opt-ratsnest', icon: ICON.ratsnest, title: 'Ratsnest', active: show.ratsnest, onClick: () => toggleObject('ratsnest') },
      { id: 'curved', testId: 'pcb-opt-curved', icon: ICON.curved, title: tr ? 'Eğri ratsnest' : 'Curved ratsnest', active: view.curvedRatsnest, onClick: () => patchView({ curvedRatsnest: !view.curvedRatsnest }) },
    ],
    [
      { id: 'inactive', testId: 'pcb-opt-inactive', icon: ICON.inactive, title: tr ? 'Etkin olmayan katmanlar: normal / soluk / gizli' : 'Inactive layers: normal / dim / hide', active: view.inactive !== 'normal', onClick: () => patchView((v) => ({ inactive: v.inactive === 'normal' ? 'dim' : v.inactive === 'dim' ? 'hide' : 'normal' })) },
      { id: 'netdim', testId: 'pcb-opt-netdim', icon: ICON.netDim, title: tr ? 'Vurgulanan ağ dışındakileri soluklaştır' : 'Dim everything but the highlighted net', active: view.dimOtherNets, onClick: () => patchView({ dimOtherNets: !view.dimOtherNets }) },
      { id: 'netnames', testId: 'pcb-opt-netnames', icon: ICON.netNames, title: tr ? 'Ağ adlarını ped ve yolların üzerinde göster' : 'Show net names on pads and tracks', active: show.netNames, onClick: () => toggleObject('netNames') },
    ],
    [
      { id: 'zonefill', testId: 'pcb-opt-zonefill', icon: ICON.zoneFill, title: tr ? 'Bakır bölgeleri dolu göster' : 'Show filled zones', active: !view.zoneOutlines, onClick: () => patchView({ zoneOutlines: false }) },
      { id: 'zoneoutline', testId: 'pcb-opt-zoneoutline', icon: ICON.zoneOutline, title: tr ? 'Bakır bölgelerin yalnız sınırı' : 'Show zone outlines only', active: view.zoneOutlines, onClick: () => patchView({ zoneOutlines: true }) },
    ],
    [
      { id: 'sketchpads', testId: 'pcb-opt-sketchpads', icon: ICON.sketchPads, title: tr ? 'Padleri çerçeve olarak göster' : 'Sketch pads', active: view.sketchPads, onClick: () => patchView({ sketchPads: !view.sketchPads }) },
      { id: 'sketchvias', testId: 'pcb-opt-sketchvias', icon: ICON.sketchVias, title: tr ? 'Viaları çerçeve olarak göster' : 'Sketch vias', active: view.sketchVias, onClick: () => patchView({ sketchVias: !view.sketchVias }) },
      { id: 'sketchtracks', testId: 'pcb-opt-sketchtracks', icon: ICON.sketchTracks, title: tr ? 'Yolları ince çizgi olarak göster' : 'Sketch tracks', active: view.sketchTracks, onClick: () => patchView({ sketchTracks: !view.sketchTracks }) },
    ],
    [
      { id: 'panel', testId: 'pcb-opt-panel', icon: ICON.layers, title: tr ? 'Görünüm paneli' : 'Appearance panel', active: viewOpen, onClick: onToggleView },
      { id: 'props', testId: 'pcb-opt-properties', icon: ICON.properties, title: tr ? 'Özellikler paneli' : 'Properties panel', active: view.propertiesOpen, onClick: () => patchView({ propertiesOpen: !view.propertiesOpen }) },
    ],
  ];
  const toolItem = (id: PcbTool, testId: string, icon: React.ReactNode, title: string): StripItem => ({
    id,
    testId,
    icon,
    title,
    active: tool === id,
    onClick: () => chooseTool(tool === id && id !== 'select' ? 'select' : id),
  });
  const rightStrip: StripItem[][] = [
    [
      { ...toolItem('select', 'pcb-tool-select', ICON.select, tr ? 'Seç ve taşı · sol tuşla sürükleyerek kutu seçimi (Esc)' : 'Select and move · drag for box selection (Esc)'), more: [toolItem('pan', 'pcb-tool-pan', ICON.pan, tr ? 'Kaydır (H)' : 'Pan (H)')] },
      toolItem('local-ratsnest', 'pcb-tool-localrats', ICON.localRatsnest, tr ? 'Parçanın ratsnest çizgilerini göster' : 'Show ratsnest of a part'),
    ],
    [
      { ...toolItem('place-footprint', 'pcb-tool-footprint', ICON.footprint, tr ? 'Karta footprint yerleştir' : 'Place footprint'), onClick: () => setFpPickerOpen((o) => !o) },
      { ...toolItem('route', 'pcb-tool-route', ICON.route, tr ? 'Yol çiz (X) · basılı tutup sürükleyin' : 'Route track (X) · press and drag'), more: [toolItem('diff-route', 'pcb-tool-diff-route', ICON.diff, tr ? 'Diferansiyel çift (D)' : 'Differential pair (D)')] },
      { id: 'tune', testId: 'pcb-tool-tune', icon: ICON.tune, title: tr ? 'Uzunluk ayarla (meander)' : 'Tune length (meander)', active: lengthBlocksOpen === 'length', onClick: () => setLengthBlocksOpen('length') },
      toolItem('via', 'pcb-tool-via', ICON.via, 'Via (V)'),
      { ...toolItem('draw-zone', 'pcb-tool-zone', ICON.zone, tr ? 'Bakır bölge (poligon) çiz' : 'Draw copper zone (polygon)'), more: [toolItem('draw-cutout', 'pcb-tool-cutout', ICON.zoneCut, tr ? 'Bölgeden alan çıkar' : 'Cut out of a zone')] },
      toolItem('draw-rulearea', 'pcb-tool-rulearea', ICON.ruleArea, tr ? 'Yasak bölge çiz (keepout)' : 'Draw rule area (keepout)'),
    ],
    [
      toolItem('draw-line', 'pcb-tool-line', ICON.line, tr ? 'Çizgi' : 'Line'),
      toolItem('draw-arc', 'pcb-tool-arc', ICON.arc, tr ? 'Yay' : 'Arc'),
      toolItem('draw-rect', 'pcb-tool-rect', ICON.rect, tr ? 'Dikdörtgen' : 'Rectangle'),
      toolItem('draw-circle', 'pcb-tool-circle', ICON.circle, tr ? 'Daire' : 'Circle'),
      toolItem('draw-polygon', 'pcb-tool-polygon', ICON.polygon, tr ? 'Poligon' : 'Polygon'),
      toolItem('draw-bezier', 'pcb-tool-bezier', ICON.bezier, tr ? 'Bezier eğrisi' : 'Bezier curve'),
      toolItem('draw-text', 'pcb-tool-text', ICON.text, tr ? 'Metin' : 'Text'),
      toolItem('draw-textbox', 'pcb-tool-textbox', ICON.textbox, tr ? 'Metin kutusu' : 'Text box'),
      toolItem('draw-table', 'pcb-tool-table', ICON.table, tr ? 'Tablo (katman, delik, kart bilgisi)' : 'Table (stackup, drills, board data)'),
      toolItem('draw-dimension', 'pcb-tool-dimension', ICON.dimension, tr ? 'Ölçülendir' : 'Dimension'),
      { ...toolItem('delete-track', 'pcb-tool-delete-track', ICON.erase, tr ? 'Tıklanan öğeyi sil (E)' : 'Delete clicked item (E)'), more: [toolItem('cut-track', 'pcb-tool-cut', ICON.cut, tr ? 'Yolu kes (K)' : 'Cut track (K)')] },
    ],
    [
      toolItem('set-origin', 'pcb-tool-origin', ICON.origin, tr ? 'Grid başlangıcını seç' : 'Set grid origin'),
      toolItem('measure', 'pcb-tool-measure', ICON.measure, tr ? 'Ölç' : 'Measure'),
    ],
  ];
  const ratTouches = (r: { x1Mm: number; y1Mm: number; x2Mm: number; y2Mm: number }, parts: Set<string>) =>
    padTargets.some(
      (q) =>
        parts.has(q.fpUuid) &&
        (Math.hypot(q.xMm - r.x1Mm, q.yMm - r.y1Mm) < 1e-3 || Math.hypot(q.xMm - r.x2Mm, q.yMm - r.y2Mm) < 1e-3)
    );

  return (
    <div className="flex flex-col h-full w-full bg-[var(--bg-canvas)] select-none">
      {/* Row 1: Primary KiCad / Altium CAD Tools + Copper Layers + Focus Mode */}
      <ToolbarRow label={tr ? 'Katman ve yol' : 'Layer and track'} tr={tr} className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        <ToolGroup>
          {/* Dynamic Multi-Layer Active Copper Switch */}
          <div className="flex items-center gap-0.5 text-xs" data-testid="pcb-layer-bar">
            {activeCopperLayers.map((layer) => {
              const color = COPPER_LAYER_COLORS[layer];
              const isAct = activeLayerId === layer;
              return (
                <button
                  key={layer}
                  type="button"
                  data-testid={`pcb-layer-btn-${layer}`}
                  onClick={() => setActiveLayer(layer)}
                  title={COPPER_LAYER_LABELS[layer]}
                  style={
                    isAct
                      ? { borderColor: color, color, backgroundColor: `${color}22` }
                      : undefined
                  }
                  className={`px-1.5 py-1 rounded font-mono text-[11px] border transition-colors whitespace-nowrap ${
                    isAct
                      ? 'font-semibold'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {COPPER_LAYER_SHORT[layer]}
                </button>
              );
            })}
            {!isCopperLayer(activeLayerId) && (
              <span
                data-testid="pcb-active-art-layer"
                className="px-1.5 py-1 rounded font-mono text-[11px] border font-semibold whitespace-nowrap"
                style={{ borderColor: getLayerInfo(activeLayerId).color, color: 'var(--text-primary)' }}
              >
                <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: getLayerInfo(activeLayerId).color }} />
                {getLayerInfo(activeLayerId).label}
              </span>
            )}
          </div>

          {/* Routing Posture + Width */}
          <div className="flex items-center gap-1">
            <select
              aria-label="Yol Köşe Açısı"
              value={posture}
              onChange={(e) => setPosture(e.target.value as RoutePosture)}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)]"
            >
              <option value="45-deg">45°</option>
              <option value="90-deg">90°</option>
              <option value="free">{lang !== 'tr' ? 'Free' : 'Serbest'}</option>
            </select>
            <button
              type="button"
              onClick={() => setFlipCorner((f) => !f)}
              title="Köşe Yönünü Çevir (/)"
              aria-label="Köşe Yönünü Çevir"
              className="p-1 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <CornerDownRight className="w-3.5 h-3.5" />
            </button>
            <select
              aria-label="Bakır Yol Genişliği"
              data-testid="pcb-width-select"
              value={ownWidthMm ?? ''}
              onChange={(e) => setTrackWidthMm(e.target.value ? Number(e.target.value) : null)}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)]"
            >
              <option value="">{`${tr ? 'Sınıf' : 'Class'} ${classWidthMm.toFixed(2)}mm`}</option>
              {ownWidthMm !== null && ![0.25, 0.5, 0.8, 1.1, 2.0].includes(ownWidthMm) && (
                <option value={ownWidthMm}>{ownWidthMm.toFixed(2)}mm (Z₀)</option>
              )}
              <option value={0.25}>0.25mm</option>
              <option value={0.5}>0.50mm</option>
              <option value={0.8}>0.80mm</option>
              <option value={1.1}>1.10mm RF</option>
              <option value={2.0}>2.00mm</option>
            </select>
          </div>

          {tool === 'diff-route' && (
            <label className="flex items-center gap-1 text-[10.5px] font-mono text-[#20B1C8]">
              <span>Gap</span>
              <input
                type="number"
                min={0.1}
                max={2}
                step={0.05}
                value={diffGapMm}
                onChange={(e) => setDiffGapMm(Math.max(0.1, Number(e.target.value)))}
                className="w-12 px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/60 text-right"
              />
            </label>
          )}

          {tool === 'via' && (
            <select
              aria-label="IPC-4761 Via Koruma"
              data-testid="pcb-via-protection-select"
              value={viaProtection}
              onChange={(e) => setViaProtection(e.target.value as ViaProtectionType)}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/60 font-mono text-[11px] text-[#20B1C8]"
            >
              <option value="tented">IPC Tented</option>
              <option value="plugged">IPC Plugged</option>
              <option value="capped">IPC Capped</option>
              <option value="none">Open Via</option>
            </select>
          )}

          {tool === 'draw-zone' && (
            <select
              aria-label={tr ? 'Bölge ağı' : 'Zone net'}
              data-testid="pcb-zone-tool-net"
              value={zoneDraft.net}
              onChange={(e) => setZoneDraft((z) => ({ ...z, net: e.target.value }))}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/60 font-mono text-[11px] text-[#20B1C8]"
            >
              {availableNetNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
          {tool === 'draw-table' && (
            <select
              aria-label={tr ? 'Tablo içeriği' : 'Table content'}
              data-testid="pcb-table-kind"
              value={tableKind}
              onChange={(e) => setTableKind(e.target.value as BoardTable | 'empty')}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/60 text-[11px] text-[var(--text-primary)]"
            >
              <option value="stackup">{tr ? 'Katman dizilimi' : 'Layer stack'}</option>
              <option value="drill">{tr ? 'Delik tablosu' : 'Drill table'}</option>
              <option value="board">{tr ? 'Kart özellikleri' : 'Board data'}</option>
              <option value="empty">{tr ? 'Boş tablo' : 'Empty table'}</option>
            </select>
          )}
          {(tool === 'route' || tool === 'diff-route' || tool === 'via') && (
            <select
              aria-label="Yönlendirilecek Ağ"
              value={routeNetName}
              onChange={(e) => setRouteNetName(e.target.value)}
              className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/60 font-mono text-[11px] text-[#20B1C8]"
            >
              {availableNetNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
        </ToolGroup>

        <ToolGroup end>
          <button
            type="button"
            data-testid="pcb-3d-btn"
            onClick={() => setView3d((v) => !v)}
            title="Altium 2D / 3D Kart Önizleme Geçişi"
            className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors whitespace-nowrap font-mono ${
              view3d
                ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-semibold'
                : 'border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Box className="w-3 h-3" />
            {view3d ? '3D' : '2D'}
          </button>
        </ToolGroup>
      </ToolbarRow>

      {/* Row 2: DXF/DWG, Grid Settings, Placement, Align, Length/Blocks, IPC Footprint Wizard, Impedance & Export */}
      {bars.tools && (
      <ToolbarRow label={tr ? 'Kart araçları' : 'Board tools'} tr={tr} className="border-b border-[var(--border-hairline)] bg-[var(--bg-shell)]/60">
        <ToolGroup>
          <button
            type="button"
            data-testid="dxf-modal-btn"
            onClick={() => setDxfModalOpen(true)}
            title={lang !== 'tr' ? 'Import DXF/DWG Outline & Cutouts' : 'DXF/DWG Kart Sınırı İçe Aktar'}
            className="flex items-center gap-1 px-2 py-1 rounded border border-[#E6A444]/60 bg-[#E6A444]/10 text-[#E6A444] font-medium hover:bg-[#E6A444]/20 transition-colors whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            DXF / DWG
          </button>
          <button
            type="button"
            data-testid="pcb-shape-btn"
            onClick={() => {
              setShapePanelOpen((o) => !o);
              setGridPopoverOpen(false);
            }}
            title={tr ? 'Kart boyutu ve dış konturu (Edge.Cuts)' : 'Board size and contour (Edge.Cuts)'}
            className={`flex items-center gap-1 px-2 py-1 rounded border font-mono transition-colors whitespace-nowrap ${
              shapePanelOpen ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]' : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#20B1C8]/60'
            }`}
          >
            {ICON.boardShape}
            {boardWMm.toFixed(1)} × {boardHMm.toFixed(1)}
          </button>

          <button
            type="button"
            data-testid="pcb-grid-btn"
            onClick={() => {
              setGridPopoverOpen((o) => !o);
              setShapePanelOpen(false);
              setAlignMenuOpen(false);
            }}
            title={lang !== 'tr' ? 'Precision Grid & Snap Settings' : 'Hassas Izgara ve Hizalama Ayarı'}
            className={`flex items-center gap-1 px-2 py-1 rounded border font-mono transition-colors whitespace-nowrap ${
              gridPopoverOpen
                ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#20B1C8]/60'
            }`}
          >
            <Grid className="w-3.5 h-3.5 text-[#20B1C8]" />
            {formatStep(gridStep(gridConfig), gridConfig.unit)}
          </button>

        </ToolGroup>
        <ToolGroup>
          <span className="h-3.5 w-px bg-[var(--border-hairline)] mx-0.5" aria-hidden="true" />

          <button
            type="button"
            disabled={!selectedUuid}
            onClick={() => selectedUuid && onRotateFootprint(selectedUuid)}
            title={t(lang, 'pcb.rotate')}
            aria-label={t(lang, 'pcb.rotate')}
            className="flex items-center gap-1 px-1.5 py-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="pcb-flip-btn"
            disabled={!selectedUuid}
            onClick={() => selectedUuid && onFlipFootprint(selectedUuid)}
            title={`${tr ? 'Çevir' : 'Flip'} F.Cu ↔ B.Cu (F)`}
            aria-label={tr ? 'Çevir (F)' : 'Flip (F)'}
            className="flex items-center gap-1 px-1.5 py-1 rounded text-[var(--text-secondary)] hover:text-[#20B1C8] hover:bg-[var(--bg-hover)] disabled:opacity-40 whitespace-nowrap"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          {onToggleLockFootprint && (
            <button
              type="button"
              data-testid="pcb-lock-btn"
              disabled={!selectedFootprint}
              onClick={() => selectedFootprint && onToggleLockFootprint(selectedFootprint.uuid)}
              title={
                lang !== 'tr'
                  ? 'Lock / Unlock Footprint Placement (L)'
                  : 'Footprint Yerleşimini Kilitle / Aç (L)'
              }
              aria-label={tr ? 'Kilitle / Aç (L)' : 'Lock / Unlock (L)'}
              className={`flex items-center gap-1 px-1.5 py-1 rounded disabled:opacity-40 whitespace-nowrap transition-colors ${
                selectedFootprint?.locked
                  ? 'bg-[#E6A444]/15 text-[#E6A444] font-medium'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {selectedFootprint?.locked ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Unlock className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="pcb-align-menu-btn"
            title={tr ? 'Hizala ve dağıt' : 'Align and distribute'}
            aria-label={tr ? 'Hizala ve dağıt' : 'Align and distribute'}
            onClick={() => {
              setAlignMenuOpen((o) => !o);
              setGridPopoverOpen(false);
            }}
            className="flex items-center gap-1 px-1.5 py-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <AlignCenterHorizontal className="w-3.5 h-3.5" />
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <button
            type="button"
            data-testid="pcb-autoarrange-btn"
            onClick={onAutoArrange}
            title={t(lang, 'pcb.autoArrange')}
            aria-label={t(lang, 'pcb.autoArrange')}
            className="flex items-center gap-1 px-1.5 py-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>

        </ToolGroup>
        <ToolGroup>
          {onUpdatePcbBoard && (
            <>
              <button
                type="button"
                data-testid="pcb-autoroute-btn"
                onClick={handleAutoRoute}
                disabled={autoRouting}
                title={
                  lang !== 'tr'
                    ? 'Multi-Layer A* Auto-Router (respects clearance & keepouts)'
                    : 'Çok Katmanlı Kural Tabanlı Otomatik Yönlendirici'
                }
                className="flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/50 bg-emerald-500/12 text-emerald-400 font-medium hover:bg-emerald-500/20 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Wand2 className={`w-3.5 h-3.5 ${autoRouting ? 'animate-pulse' : ''}`} />
                {autoRouting
                  ? lang !== 'tr'
                    ? 'Routing…'
                    : 'Yönlendiriliyor…'
                  : lang !== 'tr'
                  ? 'Auto-Route'
                  : 'Oto-Yönlendir'}
              </button>
              <button
                type="button"
                data-testid="pcb-ripup-btn"
                disabled={project.pcb.tracks.length === 0 && project.pcb.vias.length === 0}
                onClick={handleRipUpTracks}
                title={
                  lang !== 'tr'
                    ? 'Clear All Tracks & Vias on Board (2-click confirmation)'
                    : 'Karttaki Tüm Yolları ve Via’ları Temizle (2 tıklama onayı)'
                }
                aria-label={tr ? 'Tüm Yolları Temizle' : 'Clear All Routes'}
                className={`flex items-center gap-1 px-2 py-0.5 rounded border transition-colors disabled:opacity-40 whitespace-nowrap ${
                  confirmRipUpAll
                    ? 'border-rose-500 bg-rose-500/20 text-rose-300 font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-rose-400 hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmRipUpAll && (tr ? 'Tümünü Sil? (Onayla)' : 'Confirm Clear All?')}
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="pcb-gnd-pour-btn"
            onClick={() => {
              // With named zones on the board, manage those instead of adding a second pour
              if (!gndPourActive && (project.pcb.zones?.length ?? 0) > 0) {
                onShowView();
                setViewConfigTab('rules');
              } else onToggleGndPour();
            }}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border transition-colors whitespace-nowrap ${
              gndPourActive || (project.pcb.zones?.length ?? 0) > 0
                ? 'border-[#20B1C8]/70 bg-[#20B1C8]/15 text-[#20B1C8] font-medium'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SquareStack className="w-3.5 h-3.5" />
            {!gndPourActive && (project.pcb.zones?.length ?? 0) > 0
              ? `${lang !== 'tr' ? 'Zones' : 'Bölgeler'} (${project.pcb.zones?.length})`
              : `GND (${gndPourActive ? t(lang, 'pcb.on') : t(lang, 'pcb.off')})`}
          </button>

          {sel.length > 0 && (
            <button
              type="button"
              data-testid="pcb-delete-selected-btn"
              onClick={deleteSelection}
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/50 bg-rose-500/12 text-rose-400 font-medium hover:bg-rose-500/20 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {tr ? `Seçiliyi Sil (${sel.length})` : `Delete Selected (${sel.length})`}
            </button>
          )}
        </ToolGroup>
        <ToolGroup>
          <button
            type="button"
            data-testid="pcb-length-btn"
            onClick={() => setLengthBlocksOpen('length')}
            title={
              lang !== 'tr'
                ? 'Length Tuning (Meander) & PCB Design Blocks'
                : 'Zaman Alanı Uzunluk Eşleme & Tasarım Blokları'
            }
            className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#20B1C8]/70 transition-colors whitespace-nowrap"
          >
            <Ruler className="w-3 h-3 text-[#20B1C8]" />
            {lang !== 'tr' ? 'Tune / Blocks' : 'Eşle / Blok'}
          </button>
          <button
            type="button"
            data-testid="pcb-fp-wizard-btn"
            onClick={() => setFpWizardOpen(true)}
            title={lang !== 'tr' ? 'IPC-7351 Footprint Wizard' : 'IPC-7351 Ayak Kalıbı Sihirbazı'}
            className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#20B1C8]/70 transition-colors whitespace-nowrap"
          >
            <Cpu className="w-3 h-3 text-[#20B1C8]" />
            {lang !== 'tr' ? 'IPC Footprint' : 'Ayak Sihirbazı'}
          </button>
          <button
            type="button"
            data-testid="pcb-impedance-btn"
            onClick={() => {
              setImpLayer(activeLayer);
              setImpedanceModalOpen((o) => !o);
            }}
            title="Kontrollü Empedans Hesaplayıcı (Microstrip / Stripline / Diferansiyel Çift)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums transition-colors whitespace-nowrap ${
              impedanceModalOpen
                ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-semibold'
                : 'border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#E6A444]/70'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 text-[#E6A444]" />
            Z₀ ≈ <span className="text-[#E6A444]">{liveTrackZ0.toFixed(1)}Ω</span>
          </button>
          <button
            type="button"
            data-testid="export-kicad-btn"
            onClick={() =>
              onDownloadText(`${project.name}.kicad_pcb`, generateKicadPcbSExpr(project))
            }
            className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-primary)] hover:border-[#20B1C8]/70 transition-colors whitespace-nowrap font-mono"
          >
            <Download className="w-3 h-3 text-[#20B1C8]" />
            .kicad_pcb
          </button>
        </ToolGroup>
      </ToolbarRow>
      )}

      {/* Selective ECO Diff Approval Banner & Expandable Preview (PRD ECO-02..04) */}
      {ecoChanges.length > 0 && (
        <div
          data-testid="eco-banner"
          className="border-b border-[#E6A444]/40 bg-[#E6A444]/10 text-xs"
        >
          <div className="flex items-center justify-between gap-4 px-4 py-2">
            <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
              <ArrowRightLeft className="w-4 h-4 text-[#E6A444] shrink-0" />
              <span className="font-semibold text-[#E6A444] whitespace-nowrap">
                {t(lang, 'pcb.ecoDetected')} ({ecoChanges.length}):
              </span>
              <span className="truncate text-[var(--text-secondary)]">
                {ecoChanges.map((c) => c.summary).join(' · ')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="eco-review-btn"
                onClick={() => setEcoModalOpen((o) => !o)}
                className="px-2.5 py-1 rounded border border-[#E6A444]/50 text-[#E6A444] hover:bg-[#E6A444]/15 transition-colors whitespace-nowrap"
              >
                {ecoModalOpen
                  ? lang !== 'tr'
                    ? 'Hide Diff'
                    : 'Farkları Gizle'
                  : lang !== 'tr'
                  ? 'Select Changes'
                  : 'Seçimli Uygula'}
              </button>
              <button
                type="button"
                data-testid="eco-apply-all-btn"
                onClick={() => onApplyEco()}
                className="px-3 py-1 rounded bg-[#E6A444] text-[#0B121F] font-semibold hover:bg-[#f0b357] transition-colors whitespace-nowrap"
              >
                {t(lang, 'pcb.ecoApply')}
              </button>
            </div>
          </div>

          {ecoModalOpen && (
            <div
              data-testid="eco-selective-panel"
              className="px-4 pb-2.5 pt-1 border-t border-[#E6A444]/25 bg-[var(--bg-panel)]/95 space-y-1.5"
            >
              <div className="max-h-36 overflow-y-auto space-y-1">
                {ecoChanges.map((ch) => (
                  <label
                    key={ch.componentUuid}
                    className="flex items-center justify-between gap-3 px-2 py-1 rounded bg-[var(--bg-shell)]/70 hover:bg-[var(--bg-hover)]/50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={ecoSelectedIds[ch.componentUuid] ?? true}
                        onChange={(e) =>
                          setEcoSelectedIds((prev) => ({
                            ...prev,
                            [ch.componentUuid]: e.target.checked,
                          }))
                        }
                        className="accent-[#E6A444]"
                      />
                      <span className="font-mono font-semibold text-[#E6A444] uppercase text-[10px]">
                        {ch.type}
                      </span>
                      <span className="font-mono text-[var(--text-primary)]">{ch.refdes}</span>
                      <span className="text-[var(--text-secondary)] truncate">{ch.summary}</span>
                    </div>
                    {ch.pinMapWarning && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 shrink-0">
                        {ch.pinMapWarning}
                      </span>
                    )}
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-testid="eco-apply-selected-btn"
                  onClick={() => {
                    const selected = ecoChanges
                      .filter((c) => ecoSelectedIds[c.componentUuid] ?? true)
                      .map((c) => c.componentUuid);
                    if (selected.length > 0) {
                      onApplyEco(selected);
                      setEcoModalOpen(false);
                    }
                  }}
                  className="px-3 py-1 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] transition-colors"
                >
                  {lang !== 'tr' ? 'Apply Selected ECO' : 'Seçili ECO Değişikliklerini Uygula'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Expansive PCB Canvas + Coordinate Rulers + Collapsible View Config */}
      <div className="relative flex-1 flex overflow-hidden min-h-0">
        {bars.display && <ToolStrip side="left" label={tr ? 'Gösterim seçenekleri' : 'Display options'} groups={leftStrip} />}
        <div
          ref={viewportRef}
          className="relative flex-1 overflow-hidden bg-[#09101C]"
        >
          {hoverNet && !moving && !boxDrag && (
            <div
              data-testid="pcb-hover-net"
              style={{ left: Math.min(hoverNet.x + 14, viewportSize.w - 150), top: hoverNet.y + 16 }}
              className="absolute z-20 pointer-events-none px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/95 shadow-lg whitespace-nowrap text-[11px]"
            >
              <span className="font-mono font-semibold text-[#20B1C8]">{hoverNet.name}</span>
              <span className="ml-1.5 text-[var(--text-muted)]">{hoverNet.what}</span>
            </div>
          )}
          {/* Floating Popovers: Draw Tool Menu, Align/Distribute Menu, Grid Settings */}
          {alignMenuOpen && (
            <div
              data-testid="pcb-align-popover"
              className="absolute top-2 left-60 z-30 w-48 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-1.5 text-xs grid grid-cols-2 gap-1"
            >
              {(
                [
                  { mode: 'left' as AlignMode, label: lang !== 'tr' ? 'Align Left' : 'Sola Yasla' },
                  { mode: 'right' as AlignMode, label: lang !== 'tr' ? 'Align Right' : 'Sağa Yasla' },
                  { mode: 'top' as AlignMode, label: lang !== 'tr' ? 'Align Top' : 'Üste Yasla' },
                  { mode: 'bottom' as AlignMode, label: lang !== 'tr' ? 'Align Bottom' : 'Alta Yasla' },
                  { mode: 'center-x' as AlignMode, label: lang !== 'tr' ? 'Center X' : 'Yatay Ortala' },
                  { mode: 'center-y' as AlignMode, label: lang !== 'tr' ? 'Center Y' : 'Dikey Ortala' },
                  { mode: 'distribute-h' as AlignMode, label: lang !== 'tr' ? 'Distribute H' : 'Yatay Dağıt' },
                  { mode: 'distribute-v' as AlignMode, label: lang !== 'tr' ? 'Distribute V' : 'Dikey Dağıt' },
                ]
              ).map((item) => (
                <button
                  key={item.mode}
                  type="button"
                  data-testid={`pcb-align-${item.mode}`}
                  onClick={() => handleAlignMode(item.mode)}
                  className="px-2 py-1.5 rounded text-left text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {gridPopoverOpen && (
            <GridPanel
              lang={lang}
              grid={gridConfig}
              onChange={updateGridConfig}
              onPickOrigin={() => {
                setGridPopoverOpen(false);
                chooseTool('set-origin');
              }}
              onClose={() => setGridPopoverOpen(false)}
            />
          )}
          {shapePanelOpen && onUpdatePcbBoard && (
            <BoardShapePanel
              lang={lang}
              project={project}
              unit={gridConfig.unit}
              onApply={(update, detail) => onUpdatePcbBoard(update, 'Kart Konturu Değişti', detail)}
              onDrawNew={() => {
                setShapePanelOpen(false);
                chooseTool('draw-line');
                pickLayer('Edge.Cuts');
                setNewContour([]);
              }}
              onAddDimensions={() =>
                onUpdatePcbBoard(
                  (pcb) => addGraphics(pcb, overallDimensions({ ...project, pcb }, gridConfig.unit, `dim-${Date.now().toString(36)}`)),
                  'Dış Ölçüler Eklendi',
                  'User.Drawings'
                )
              }
              onSelectEdge={(uuid) => {
                setTool('select');
                select([itemKey('gfx', uuid)]);
              }}
              onOpenDxf={() => setDxfModalOpen(true)}
              onClose={() => setShapePanelOpen(false)}
            />
          )}
          {fpPickerOpen && (
            <FootprintPicker
              lang={lang}
              custom={project.pcb.customFootprints}
              onPick={(id) => {
                setPlaceFpId(id);
                setFpPickerOpen(false);
                chooseTool('place-footprint');
              }}
              onClose={() => setFpPickerOpen(false)}
            />
          )}
          {(propertiesSlot || (floatProperties && view.propertiesOpen)) && tool === 'select' && !moving && !boxDrag && onUpdatePcbBoard && (
            <PropertiesPanel
              slot={propertiesSlot}
              lang={lang}
              project={project}
              selection={sel}
              unit={gridConfig.unit}
              netNames={availableNetNames}
              onChange={(update, detail) => onUpdatePcbBoard((pcb) => update(pcb, { ...project, pcb }), 'Özellik Değişti', detail)}
              onDelete={deleteSelection}
              onRotate={rotateSelection}
              pour={getProjectPourConfig(project)}
              stitch={stitch}
              onStitchChange={setStitch}
              onAddVias={addStitching}
              onClassSizes={useClassSizes}
              onOutlineZone={outlineZone}
              onCutZone={() => chooseTool('draw-cutout')}
              onMergeZones={mergeSelected}
              onClose={() => (propertiesSlot ? setSel([]) : patchView({ propertiesOpen: false }))}
            />
          )}

          {/* Top & Left Precision Coordinate Rulers */}
          <div
            aria-hidden="true"
            className="absolute top-0 left-0 w-[22px] h-[22px] z-20 bg-[#0D1627] border-r border-b border-[var(--border-subtle)] flex items-center justify-center font-mono text-[8px] text-[var(--text-muted)]"
          >
            {gridConfig.unit}
          </div>
          <svg
            aria-hidden="true"
            className="absolute top-0 left-[22px] right-0 h-[22px] z-10 pointer-events-none bg-[#0D1627] border-b border-[var(--border-subtle)]"
            width={Math.max(200, viewportSize.w - RULER_SIZE)}
            height={RULER_SIZE}
          >
            {rulerTicks.xTicks.map((tk) => (
              <g key={`rx-${tk.mm}`}>
                <line x1={tk.px} y1={14} x2={tk.px} y2={22} stroke="#475569" strokeWidth="1" />
                <text
                  x={tk.px + 3}
                  y={12}
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#7C90AD"
                >
                  {tk.label}
                </text>
              </g>
            ))}
          </svg>
          <svg
            aria-hidden="true"
            className="absolute top-[22px] left-0 bottom-0 w-[22px] z-10 pointer-events-none bg-[#0D1627] border-r border-[var(--border-subtle)]"
            width={RULER_SIZE}
            height={Math.max(200, viewportSize.h - RULER_SIZE)}
          >
            {rulerTicks.yTicks.map((tk) => (
              <g key={`ry-${tk.mm}`}>
                <line x1={14} y1={tk.px} x2={22} y2={tk.px} stroke="#475569" strokeWidth="1" />
                <text
                  x={11}
                  y={tk.px + 3}
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#7C90AD"
                  textAnchor="middle"
                  transform={`rotate(-90 11 ${tk.px})`}
                >
                  {tk.label}
                </text>
              </g>
            ))}
          </svg>

          {/* Board Telemetry Summary */}
          <div className="absolute top-7 left-8 z-10 pointer-events-none flex items-center gap-2 whitespace-nowrap px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/92 text-xs">
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {boardWMm.toFixed(1)} × {boardHMm.toFixed(1)} mm
            </span>
            {hasCustomOutline && (
              <>
                <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="font-mono text-[#20B1C8]" data-testid="pcb-dxf-badge">
                  Edge.Cuts
                </span>
              </>
            )}
            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#E6A444]">
              {getLayerInfo(activeLayerId).label}
              {singleLayerMode ? ` [${t(lang, 'pcb.singleLayerShort')}]` : ''}
            </span>
            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
            {drcErrorCount === 0 && drcWarningCount > 0 ? (
              <span data-testid="pcb-drc-badge" className="inline-flex items-center gap-1 text-amber-500 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                DRC: {drcWarningCount} {tr ? 'uyarı' : drcWarningCount === 1 ? 'warning' : 'warnings'}
              </span>
            ) : drcErrorCount === 0 ? (
              <span data-testid="pcb-drc-badge" className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t(lang, 'pcb.drcPass')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                {t(lang, 'pcb.drcFail')}: {drcErrorCount}
              </span>
            )}
          </div>

          {/* Live Routing / Knife / Draw / Dragging Mode HUD */}
          {moving && (
            <div
              className={`absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border bg-[var(--bg-panel)]/95 text-xs font-medium ${
                moving.detached
                  ? 'border-[#E6A444]/70 text-[#E6A444]'
                  : 'border-[#20B1C8]/60 text-[#20B1C8]'
              }`}
            >
              {moving.detached
                ? lang !== 'tr'
                  ? 'Ctrl Held: Detaching footprint from connected copper tracks'
                  : 'Ctrl Basılı: Footprint bağlı bakır yollardan ayrılıyor'
                : lang !== 'tr'
                ? 'Connected Drag: Extending copper tracks at 45° (Hold Ctrl to detach)'
                : 'Bağlı Sürükleme: Bakır yollar 45° uzatılıyor (Ayırmak için Ctrl)'}
            </div>
          )}
          {!moving && (tool === 'route' || tool === 'diff-route') && (
            <div className="absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border border-[#E6A444]/60 bg-[var(--bg-panel)]/95 text-[11px] font-mono text-[var(--text-primary)]">
              {routePoints.length > 0 ? (
                <span>
                  {tool === 'diff-route' ? 'DIFF' : lang !== 'tr' ? 'Net' : 'Ağ'}:{' '}
                  <strong className="text-[#20B1C8]">{routeNetName}</strong> · L ={' '}
                  <strong className="text-[#E6A444]">{liveRouteLengthMm.toFixed(2)} mm</strong> · Z₀ ≈{' '}
                  {liveTrackZ0.toFixed(1)} Ω ·{' '}
                  {lang !== 'tr'
                    ? '[V: Via · /: Corner · Enter: Finish]'
                    : '[V: Via · /: Köşe · Enter: Bitir]'}
                </span>
              ) : (
                <span>
                  {tool === 'diff-route'
                    ? lang !== 'tr'
                      ? `Differential Pair (${trackWidthMm}mm W / ${diffGapMm}mm Gap): Click to start coupled route`
                      : `Diferansiyel Çift (${trackWidthMm}mm W / ${diffGapMm}mm Gap): Başlamak için tıklayın`
                    : lang !== 'tr'
                    ? `Click a pad to route ${posture} track (V: Via, /: Corner)`
                    : `Pad'e tıklayıp ${posture} yol çizin (V: Via, /: Köşe)`}
                </span>
              )}
            </div>
          )}
          {!moving && tool === 'cut-track' && (
            <div className="absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border border-rose-500/60 bg-[var(--bg-panel)]/95 text-[11px] font-mono text-rose-400">
              {lang !== 'tr'
                ? 'Knife Tool (K): Click any copper track to split with isolation gap'
                : 'Kesme Aracı (K): İzolasyon boşluğuyla bölmek için herhangi bir bakır yola tıklayın'}
            </div>
          )}
          {!moving && tool === 'delete-track' && (
            <div
              data-testid="pcb-delete-track-banner"
              className="absolute top-7 right-3 z-10 flex items-center gap-2 px-3 py-1 rounded border border-rose-500/70 bg-[var(--bg-panel)]/95 text-[11px] font-mono text-rose-400"
            >
              <Eraser className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang !== 'tr'
                  ? 'Eraser (E): Click a track, via, drawing or copper zone to delete it (Esc: leave)'
                  : 'Silgi (E): Tıkladığınız yol, via, çizim veya bakır bölge silinir (Esc: Çık)'}
              </span>
            </div>
          )}
          {!moving && tool === 'select' && selectedTracks.length > 0 && selectedTracks.length === sel.length && !boxDrag && (
            <div
              data-testid="pcb-selected-track-bar"
              className="absolute top-7 right-3 z-20 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded border border-[#20B1C8]/70 bg-[var(--bg-panel)]/95 text-[11px] shadow-lg"
            >
              <span className="font-mono font-semibold text-[#20B1C8]">
                {selectedTracks.length === 1
                  ? `${selectedTracks[0].netName} · ${selectedTracks[0].layer}`
                  : lang !== 'tr'
                  ? `${selectedTracks.length} Tracks Selected`
                  : `${selectedTracks.length} Yol Seçili`}
              </span>
              <span className="font-mono text-[var(--text-muted)]">
                W: {nmToMm(selectedTracks[0].widthNm).toFixed(2)}mm · L: {selectedTrackLengthMm.toFixed(2)}mm
              </span>
              {onUpdatePcbBoard && (
                <button
                  type="button"
                  data-testid="pcb-bar-flip-layer-btn"
                  onClick={handleFlipSelectedTracksLayer}
                  className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--text-primary)] hover:border-[#E6A444] hover:text-[#E6A444] transition-colors font-mono"
                >
                  {lang !== 'tr' ? 'Swap Layer' : 'Katman Değiştir'}
                </button>
              )}
              <button
                type="button"
                data-testid="pcb-bar-delete-track-btn"
                onClick={handleDeleteSelectedTracks}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/60 bg-rose-500/15 text-rose-400 font-medium hover:bg-rose-500/25 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                {lang !== 'tr' ? 'Delete Track (Del)' : 'Seçili Yolu Sil (Del)'}
              </button>
              {onUpdatePcbBoard && selectedTracks.length === 1 && (
                <button
                  type="button"
                  data-testid="pcb-bar-delete-net-btn"
                  onClick={handleDeleteSelectedTrackNet}
                  className="px-2 py-0.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-rose-500/50 hover:text-rose-400 transition-colors"
                >
                  {lang !== 'tr' ? `Delete Net ${selectedTracks[0].netName}` : `${selectedTracks[0].netName} Ağını Sil`}
                </button>
              )}
            </div>
          )}
          {isDrawTool(tool) && (
            <div data-testid="pcb-draw-hint" className="absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border border-[#20B1C8]/60 bg-[var(--bg-panel)]/95 text-[11px] text-[var(--text-primary)]">
              <span className="inline-block w-2 h-2 rounded-xs mr-1.5" style={{ backgroundColor: getLayerInfo(tool === 'draw-zone' || tool === 'draw-cutout' ? activeLayer : drawingLayer).color }} />
              {newContour && (
                <strong className="mr-1 text-[#C9B72E]">{tr ? 'Yeni dış kontur:' : 'New contour:'}</strong>
              )}
              {drawHint(tool, draft?.pts.length ?? 0, tr)}
              {draft && draft.pts.length > 0 && (
                <span className="ml-2 font-mono text-[#20B1C8]">
                  {formatLength(Number(Math.hypot(hoverMm.xMm - draft.pts[draft.pts.length - 1].x, hoverMm.yMm - draft.pts[draft.pts.length - 1].y).toFixed(3)), gridConfig.unit)}
                </span>
              )}
            </div>
          )}
          {boxDrag && (
            <div className="absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border border-[#38BDF8]/60 bg-[var(--bg-panel)]/95 text-[11px] text-[var(--text-primary)]">
              {boxDrag.to.x < boxDrag.from.x
                ? tr ? 'Sola çekiyorsunuz: kutunun dokunduğu her şey seçilir' : 'Dragging left: everything the box touches'
                : tr ? 'Sağa çekiyorsunuz: tamamen içeride kalanlar seçilir' : 'Dragging right: only fully enclosed items'}
            </div>
          )}
          {!moving && tool === 'measure' && (
            <div className="absolute top-7 right-3 z-10 pointer-events-none px-3 py-1 rounded border border-[#E6A444]/60 bg-[var(--bg-panel)]/95 text-[11px] font-mono text-[#E6A444]">
              {rulerMetrics
                ? `d = ${formatLength(Number(rulerMetrics.dist.toFixed(4)), gridConfig.unit)} (ΔX: ${formatLength(Number(rulerMetrics.dx.toFixed(4)), gridConfig.unit, false)}, ΔY: ${formatLength(Number(rulerMetrics.dy.toFixed(4)), gridConfig.unit, false)}, θ: ${rulerMetrics.angle.toFixed(1)}°)`
                : lang !== 'tr'
                ? 'Click start point to measure distance'
                : 'Ölçüm için başlangıç noktasına tıklayın'}
            </div>
          )}

          {/* Full-Viewport Interactive CAD SVG Canvas */}
          <svg
            ref={svgRef}
            data-testid="pcb-svg"
            className={`absolute top-[22px] left-[22px] w-[calc(100%-22px)] h-[calc(100%-22px)] ${
              panning
                ? 'cursor-grabbing'
                : tool === 'pan'
                ? 'cursor-grab'
                : tool !== 'select'
                ? 'cursor-crosshair'
                : 'cursor-default'
            }`}
            style={
              view3d
                ? {
                    transform: 'perspective(1100px) rotateX(26deg) rotateZ(-4deg)',
                    transformOrigin: 'center 45%',
                  }
                : undefined
            }
            onContextMenu={(e) => e.preventDefault()}
            onMouseDown={handleSvgMouseDown}
            onDoubleClick={handleSvgDoubleClick}
            onMouseLeave={() => {
              window.clearTimeout(hoverTimer.current);
              setHoverNet(null);
            }}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={handleSvgMouseUp}
          >
            <defs>
              <pattern
                id="gnd-pour-hatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke={COPPER_LAYER_COLORS[gndPourLayer] ?? '#20B1C8'}
                  strokeOpacity="0.22"
                  strokeWidth="1.5"
                />
              </pattern>
              <pattern
                id="keepout-hatch"
                width="7"
                height="7"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(-45)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="7"
                  stroke="#F43F5E"
                  strokeOpacity="0.38"
                  strokeWidth="1.3"
                />
              </pattern>
              {/* Infinite CAD Workspace Grid Pattern (lines / dots / cross) */}
              <pattern
                id="pcb-cad-grid"
                x={gridConfig.originXMm * PX_PER_MM}
                y={gridConfig.originYMm * PX_PER_MM}
                width={gridPx.x}
                height={gridPx.y}
                patternUnits="userSpaceOnUse"
                patternContentUnits="userSpaceOnUse"
                overflow="visible"
              >
                {gridConfig.style === 'dots' ? (
                  <circle cx={0.9 * px} cy={0.9 * px} r={0.9 * px} fill="rgba(148,163,184,0.5)" />
                ) : gridConfig.style === 'cross' ? (
                  <path d={`M0,${2.5 * px}H${5 * px}M${2.5 * px},0V${5 * px}`} stroke="rgba(148,163,184,0.4)" strokeWidth={0.8 * px} />
                ) : (
                  <path d={`M ${gridPx.x} 0 L 0 0 0 ${gridPx.y}`} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth={px} />
                )}
              </pattern>
              <clipPath id="board-outline-clip">
                {hasCustomOutline ? (
                  <polygon points={outlinePointsAttr} />
                ) : (
                  <rect x={0} y={0} width={boardWMm * PX_PER_MM} height={boardHMm * PX_PER_MM} rx="4" />
                )}
              </clipPath>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Infinite CAD Pasteboard Grid Backdrop */}
              {gridConfig.visible && (
                <rect
                  data-testid="pcb-grid-area"
                  x={-pan.x / zoom}
                  y={-pan.y / zoom}
                  width={viewportSize.w / zoom}
                  height={viewportSize.h / zoom}
                  fill="url(#pcb-cad-grid)"
                  pointerEvents="none"
                />
              )}

              {show.origin && (
                <g pointerEvents="none" opacity="0.7" stroke="#20B1C8" strokeWidth={px} fill="none">
                  <path
                    d={`M${gridConfig.originXMm * PX_PER_MM - 10 * px},${gridConfig.originYMm * PX_PER_MM}h${20 * px}M${gridConfig.originXMm * PX_PER_MM},${gridConfig.originYMm * PX_PER_MM - 10 * px}v${20 * px}`}
                  />
                  <circle cx={gridConfig.originXMm * PX_PER_MM} cy={gridConfig.originYMm * PX_PER_MM} r={3.4 * px} />
                </g>
              )}

              {/* 3D FR-4 Board Edge Extrusion Thickness */}
              {view3d &&
                (hasCustomOutline ? (
                  <polygon
                    transform="translate(2, 8)"
                    points={outlinePointsAttr}
                    fill="#071713"
                    stroke="#050F0C"
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                ) : (
                  <rect
                    x={2}
                    y={8}
                    width={boardWMm * PX_PER_MM}
                    height={boardHMm * PX_PER_MM}
                    rx="4"
                    fill="#071713"
                    stroke="#050F0C"
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                ))}

              {/* Board body with its real contour and cutouts; the contour line itself is the Edge.Cuts layer */}
              {show.boardBody && (
                <path
                  data-testid={hasCustomOutline ? 'pcb-dxf-outline' : 'pcb-board-body'}
                  data-board-bg="true"
                  fillRule="evenodd"
                  fill={view3d ? '#0B3529' : '#0E2923'}
                  d={[
                    hasCustomOutline
                      ? pathOf(customOutline!.map((q) => ({ x: q.xMm, y: q.yMm })), true)
                      : `M0,0H${boardWMm * PX_PER_MM}V${boardHMm * PX_PER_MM}H0Z`,
                    ...(project.pcb.cutouts ?? []).map((c) => {
                      const q = cutoutToPoly(c);
                      return q ? pathOf(q, true) : '';
                    }),
                  ].join('')}
                />
              )}

              {/* Copper zones exactly as they are written to the Gerber files */}
              {show.zones && (
                <g data-testid="pcb-gnd-pour-layer" pointerEvents="none">
                  {[...activeCopperLayers].reverse().flatMap((layer) =>
                    layerVis[layer]
                      ? analysis.zones
                          .filter((z) => z.layer === layer)
                          .map((z) => {
                            const picked = selIds.has(z.zone.uuid);
                            const doomed = hoveredTrackUuid === z.zone.uuid;
                            return (
                            <path
                              key={z.zone.uuid}
                              data-testid={`pcb-zone-${z.zone.uuid}`}
                              data-selected={picked || undefined}
                              d={z.islands.map((isl) => islandToSvgPath(isl, PX_PER_MM)).join('')}
                              fillRule="evenodd"
                              fill={view.zoneOutlines ? 'none' : doomed ? '#F43F5E' : COPPER_LAYER_COLORS[layer]}
                              fillOpacity={picked ? Math.min(1, view.opacity.zones + 0.25) : view.opacity.zones * (layer === activeLayer ? 1 : 0.34)}
                              stroke={doomed ? '#F43F5E' : picked ? '#FFFFFF' : COPPER_LAYER_COLORS[layer]}
                              strokeOpacity={picked || doomed || view.zoneOutlines ? 0.95 : 0.55}
                              strokeWidth={picked || doomed ? 1.6 * px : view.zoneOutlines ? 1.2 * px : 0.5}
                              opacity={singleLayerMode && layer !== activeLayer ? inactiveOpacity : 1}
                            />
                            );
                          })
                      : []
                  )}
                </g>
              )}

              {/* Live DRC-008 / DRC-009 Power Thermal & Pour Clearance Violation Markers */}
              {gndPourActive &&
                powerPourEval.inspections
                  .filter((ins) => ins.status !== 'ok')
                  .map((ins) => {
                    const cx = ins.xMm * PX_PER_MM;
                    const cy = ins.yMm * PX_PER_MM;
                    const ringR =
                      (Math.max(ins.widthMm, ins.heightMm) / 2 + 0.85) * PX_PER_MM;
                    const color = ins.status === 'error' ? '#F43F5E' : '#F59E0B';
                    const tag = ins.issueRuleIds[0] ?? 'DRC-008';
                    return (
                      <g
                        key={`drc-pour-marker-${ins.fpUuid}-${ins.pinNumber}`}
                        data-testid={`drc-marker-${tag}-${ins.refdes}-${ins.pinNumber}`}
                        pointerEvents="none"
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={ringR}
                          fill="none"
                          stroke={color}
                          strokeWidth="1.4"
                          strokeDasharray="3 2"
                        />
                        <rect
                          x={cx + ringR - 2}
                          y={cy - ringR - 7}
                          width="42"
                          height="12"
                          rx="2"
                          fill="#0B121F"
                          stroke={color}
                          strokeWidth="0.9"
                        />
                        <text
                          x={cx + ringR + 19}
                          y={cy - ringR + 1.5}
                          textAnchor="middle"
                          fontSize="7.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill={color}
                        >
                          {tag}
                        </text>
                      </g>
                    );
                  })}

              {/* Rule areas (verified by DRC-007) */}
              {(project.pcb.keepoutZones ?? []).map((kz) => {
                if (kz.layer !== 'All' && !layerVis[kz.layer]) return null;
                const isSel = selIds.has(kz.uuid);
                const poly = keepoutPoly(kz);
                const b = polyBox(poly);
                return (
                  <g key={kz.uuid} data-testid={`pcb-keepout-${kz.uuid}`} pointerEvents="none">
                    <path
                      d={pathOf(poly, true)}
                      fill="url(#keepout-hatch)"
                      stroke={isSel ? '#FFFFFF' : '#F43F5E'}
                      strokeWidth={(isSel ? 1.8 : 1.2) * px}
                      strokeDasharray={`${4 * px} ${2 * px}`}
                    />
                    <text
                      x={((b.minX + b.maxX) / 2) * PX_PER_MM}
                      y={((b.minY + b.maxY) / 2) * PX_PER_MM + 3}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#FDA4AF"
                    >
                      {kz.reason ?? 'KEEPOUT'}
                    </text>
                  </g>
                );
              })}
              {/* Borders of drawn copper zones; the fill above follows when editing pauses */}
              {show.zones &&
                (project.pcb.zones ?? []).map((z) =>
                  z.polygonMm && layerVis[z.layer] ? (
                    <path
                      key={`zb-${z.uuid}`}
                      data-testid={`pcb-zone-border-${z.uuid}`}
                      d={[z.polygonMm, ...(z.holesMm ?? [])].map((ringPts) => pathOf(ringPts.map((q) => ({ x: q.xMm, y: q.yMm })), true)).join('')}
                      fill="none"
                      stroke={selIds.has(z.uuid) ? '#FFFFFF' : COPPER_LAYER_COLORS[z.layer]}
                      strokeWidth={(selIds.has(z.uuid) ? 2 : 1) * px}
                      strokeDasharray={`${6 * px} ${3 * px}`}
                      pointerEvents="none"
                    />
                  ) : null
                )}

              {/* Multi-Layer Copper Tracks (Rendered Bottom → Inner → Top Z-Order) */}
              {show.tracks && [...activeCopperLayers].reverse().map((copperLayer) => {
                if (!layerVis[copperLayer]) return null;
                const layerColor = COPPER_LAYER_COLORS[copperLayer];
                const isTop = copperLayer === 'F.Cu';
                const isDimmedBySingle = singleLayerMode && copperLayer !== activeLayer;
                return project.pcb.tracks
                  .filter((t) => t.layer === copperLayer)
                  .map((trk) => {
                    const pts = trk.points
                      .map((p) => `${nmToMm(p.xNm) * PX_PER_MM},${nmToMm(p.yNm) * PX_PER_MM}`)
                      .join(' ');
                    const isSel = selectedTrackUuids.includes(trk.uuid);
                    const isHoverDel = hoveredTrackUuid === trk.uuid;
                    const isNetHi = Boolean(highlightedNet) && trk.netName === highlightedNet;
                    const isNetDim = Boolean(highlightedNet) && trk.netName !== highlightedNet;
                    const trackOpacity =
                      (isDimmedBySingle ? inactiveOpacity : isNetDim && view.dimOtherNets ? 0.22 : 1) * view.opacity.tracks;
                    const strokeW = Math.max(px, nmToMm(trk.widthNm) * PX_PER_MM);
                    return (
                      <g key={trk.uuid} data-testid={`pcb-track-hit-${trk.uuid}`} opacity={trackOpacity} pointerEvents="none">
                        {(isSel || isHoverDel) && (
                          <polyline
                            points={pts}
                            fill="none"
                            stroke={isHoverDel ? '#F43F5E' : '#38BDF8'}
                            strokeOpacity="0.45"
                            strokeWidth={strokeW + 6}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            pointerEvents="none"
                          />
                        )}
                        <polyline
                          points={pts}
                          fill="none"
                          stroke={
                            isHoverDel
                              ? '#FB7185'
                              : isSel
                              ? '#FFFFFF'
                              : isNetHi
                              ? '#FBBF24'
                              : ((view.netColorMode === 'all' ? netColor(trk.netName) : undefined) ?? layerColor)
                          }
                          strokeOpacity={isTop || isNetHi || isSel || isHoverDel ? '1' : '0.88'}
                          strokeWidth={view.sketchTracks ? 1.2 * px : isSel || isHoverDel ? strokeW + 0.8 : strokeW}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                        {isSel &&
                          trk.points.map((pt, pIdx) => (
                            <circle
                              key={`${trk.uuid}-v-${pIdx}`}
                              cx={nmToMm(pt.xNm) * PX_PER_MM}
                              cy={nmToMm(pt.yNm) * PX_PER_MM}
                              r={3}
                              fill="#0B121F"
                              stroke="#38BDF8"
                              strokeWidth="1.5"
                              pointerEvents="none"
                            />
                          ))}
                      </g>
                    );
                  });
              })}

              {/* Vias with IPC-4761 Protection Visuals */}
              {show.vias &&
                project.pcb.vias.map((via) => {
                  const isSelVia = selIds.has(via.uuid);
                  const vx = nmToMm(via.xNm) * PX_PER_MM;
                  const vy = nmToMm(via.yNm) * PX_PER_MM;
                  const vr = (nmToMm(via.diameterNm) / 2) * PX_PER_MM;
                  const dr = (nmToMm(via.drillNm) / 2) * PX_PER_MM;
                  const prot = via.protection ?? 'tented';
                  return (
                    <g key={via.uuid} data-testid={`pcb-via-${via.uuid}`} opacity={view.opacity.vias} pointerEvents="none">
                      <circle
                        cx={vx}
                        cy={vy}
                        r={vr}
                        fill={
                          view.sketchVias
                            ? 'none'
                            : hoveredTrackUuid === via.uuid
                            ? '#FB7185'
                            : isSelVia
                            ? '#FFFFFF'
                            : prot === 'capped'
                            ? '#E6A444'
                            : prot === 'tented'
                            ? '#14532D'
                            : '#CBD5E1'
                        }
                        stroke={
                          isSelVia
                            ? '#20B1C8'
                            : prot === 'plugged'
                            ? '#20B1C8'
                            : '#E6A444'
                        }
                        strokeWidth={view.sketchVias ? 1.2 * px : isSelVia ? '1.8' : '1.2'}
                      />
                      {prot !== 'capped' && (
                        <circle
                          cx={vx}
                          cy={vy}
                          r={dr}
                          fill={view.sketchVias ? 'none' : prot === 'plugged' ? '#1E3A5F' : '#0B121F'}
                          stroke={view.sketchVias ? '#E6A444' : 'none'}
                          strokeWidth={px}
                        />
                      )}
                    </g>
                  );
                })}

              {/* While a part moves: shortest link from each of its pads to the rest of the net */}
              {dragAirwires.map((r, idx) => (
                <line
                  key={`drag-rat-${idx}`}
                  data-testid="pcb-drag-airwire"
                  x1={r.x1 * PX_PER_MM}
                  y1={r.y1 * PX_PER_MM}
                  x2={r.x2 * PX_PER_MM}
                  y2={r.y2 * PX_PER_MM}
                  stroke="#FBBF24"
                  strokeOpacity="0.85"
                  strokeWidth="1"
                  pointerEvents="none"
                />
              ))}

              {/* Unrouted Ratsnest Airwires */}
              {!moving &&
                ratsnest
                  .filter((r) => !r.routed)
                  .filter((r) => {
                    if (localRats.size > 0 && ratTouches(r, localRats)) return true;
                    return show.ratsnest && !view.hiddenRatsnest.includes(r.netName);
                  })
                  .map((r, idx) => {
                    const [x1, y1, x2, y2] = [r.x1Mm, r.y1Mm, r.x2Mm, r.y2Mm].map((v) => v * PX_PER_MM);
                    const bow = view.curvedRatsnest ? 0.18 : 0;
                    return (
                      <path
                        key={`rat-${r.netName}-${idx}`}
                        data-testid="pcb-ratsnest-line"
                        d={`M${x1},${y1}Q${(x1 + x2) / 2 - (y2 - y1) * bow},${(y1 + y2) / 2 + (x2 - x1) * bow} ${x2},${y2}`}
                        fill="none"
                        stroke={netColor(r.netName) ?? (highlightedNet === r.netName ? '#FBBF24' : '#F8FAFC')}
                        strokeOpacity={highlightedNet && highlightedNet !== r.netName && view.dimOtherNets ? 0.2 : 0.7}
                        strokeWidth={1.1 * px}
                        strokeDasharray={`${3 * px} ${3 * px}`}
                        pointerEvents="none"
                      />
                    );
                  })}

              {/* Live Multi-Segment Route & Differential Pair Preview */}
              {tool === 'route' && livePreviewPts.length >= 2 && (
                <polyline
                  points={livePreviewPts
                    .map((p) => `${p.xMm * PX_PER_MM},${p.yMm * PX_PER_MM}`)
                    .join(' ')}
                  fill="none"
                  stroke={liveConflict ? '#F43F5E' : COPPER_LAYER_COLORS[activeLayer] ?? '#E6A444'}
                  strokeWidth={Math.max(2, trackWidthMm * PX_PER_MM)}
                  strokeOpacity="0.82"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="5 3"
                  pointerEvents="none"
                />
              )}
              {liveConflict && (
                <g data-testid="route-conflict" pointerEvents="none">
                  <circle
                    cx={liveConflict.x * PX_PER_MM}
                    cy={liveConflict.y * PX_PER_MM}
                    r="5"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="1.6"
                  />
                  <text
                    x={liveConflict.x * PX_PER_MM + 8}
                    y={liveConflict.y * PX_PER_MM - 6}
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#FDA4AF"
                    stroke="#0B121F"
                    strokeWidth="2.4"
                    paintOrder="stroke"
                  >
                    {liveConflict.label}: {liveConflict.gapMm.toFixed(2)} &lt; {liveConflict.requiredMm.toFixed(2)} mm
                  </text>
                </g>
              )}
              {tool === 'diff-route' &&
                liveDiffPreview.map((trk) => (
                  <polyline
                    key={trk.uuid}
                    points={trk.points
                      .map((p) => `${nmToMm(p.xNm) * PX_PER_MM},${nmToMm(p.yNm) * PX_PER_MM}`)
                      .join(' ')}
                    fill="none"
                    stroke="#20B1C8"
                    strokeWidth={Math.max(2, trackWidthMm * PX_PER_MM)}
                    strokeOpacity="0.85"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="5 3"
                    pointerEvents="none"
                  />
                ))}

              {/* Silkscreen, mask, paste, courtyard, fab, user layers and the board contour */}
              <BoardDrawings
                settled={analysedProject}
                project={project}
                layers={visibleArt}
                activeLayer={activeLayerId}
                dimmed={singleLayerMode && !isCopperLayer(activeLayerId) ? inactiveOpacity : singleLayerMode ? Math.max(inactiveOpacity, 0.3) : null}
                shapes={show.shapes}
                shapeOpacity={view.opacity.shapes}
                references={show.references}
                values={show.values}
                anchors={show.anchors}
                selected={selIds}
                minPx={px}
              />
              {/* Text, logos and lines drawn on copper */}
              {show.shapes &&
                (project.pcb.graphics ?? [])
                  .filter((g) => isCopperLayer(g.layer) && layerVis[g.layer])
                  .map((g) => (
                    <GraphicShape
                      key={g.uuid}
                      item={g}
                      color={selIds.has(g.uuid) ? '#FFFFFF' : getLayerInfo(g.layer).color}
                      halo={selIds.has(g.uuid) ? '#38BDF8' : undefined}
                      fillOpacity={1}
                      minPx={px}
                    />
                  ))}

              {/* Footprints (resolving built-in + IPC Wizard customFootprints) */}
              {project.pcb.footprints.map((fp) => {
                if (!(fp.layer === 'B.Cu' ? show.footprintsBack : show.footprintsFront)) return null;
                const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
                const cx = nmToMm(fp.xNm) * PX_PER_MM;
                const cy = nmToMm(fp.yNm) * PX_PER_MM;
                const pads = getFootprintPadsWorldMm(fp, project.pcb.customFootprints);
                const isSelected = selIds.has(fp.uuid);
                const isBack = fp.layer === 'B.Cu';
                const cw =
                  (fp.rotation === 90 || fp.rotation === 270
                    ? def.courtyardH
                    : def.courtyardW) * PX_PER_MM;
                const ch =
                  (fp.rotation === 90 || fp.rotation === 270
                    ? def.courtyardW
                    : def.courtyardH) * PX_PER_MM;

                const fpDimmed = singleLayerMode && fp.layer !== activeLayer;

                return (
                  <g
                    key={fp.uuid}
                    data-testid={`pcb-fp-${fp.refdes}`}
                    opacity={fpDimmed ? Math.max(inactiveOpacity, 0.22) : 1}
                    className={
                      tool === 'select' && view.filter.footprints ? (fp.locked ? 'cursor-not-allowed' : 'cursor-move') : undefined
                    }
                  >
                    {/* Invisible body that carries the pointer shape, plus the selection frame */}
                    <rect
                      x={cx - cw / 2}
                      y={cy - ch / 2}
                      width={cw}
                      height={ch}
                      fill={isSelected ? 'rgba(32,177,200,0.16)' : 'transparent'}
                      stroke={isSelected ? '#20B1C8' : fp.locked && show.lockedShadow ? '#F472B6' : 'none'}
                      strokeOpacity={isSelected ? 1 : 0.5}
                      strokeWidth={1.4 * px}
                      strokeDasharray={isSelected ? undefined : `${3 * px} ${2 * px}`}
                    />
                    {show.anchors && (
                      <path d={`M${cx - 4 * px},${cy}h${8 * px}M${cx},${cy - 4 * px}v${8 * px}`} stroke="#C084FC" strokeWidth={px} pointerEvents="none" />
                    )}

                    {/* Pads */}
                    {show.pads &&
                      pads.map((pad, padIdx) => {
                        if (pad.layer !== 'All' ? !layerVis[pad.layer] : !activeCopperLayers.some((l) => layerVis[l])) return null;
                        const padX = pad.xMm * PX_PER_MM;
                        const padY = pad.yMm * PX_PER_MM;
                        const pw = pad.widthMm * PX_PER_MM;
                        const ph = pad.heightMm * PX_PER_MM;
                        const padSelected = selIds.has(`${fp.uuid}:${pad.pinNumber}:${padIdx}`);
                        const padColor = padSelected ? '#FFFFFF' : pad.layer === 'B.Cu' ? '#20B1C8' : '#E6A444';
                        const padFill = view.sketchPads ? 'none' : padColor;
                        const padLine = view.sketchPads ? { stroke: padColor, strokeWidth: 1.2 * px } : {};
                        return (
                          <g key={`${fp.uuid}-pad-${padIdx}`} opacity={view.opacity.pads}>
                            {pad.shape === 'round' ? (
                              <circle cx={padX} cy={padY} r={pw / 2} fill={padFill} {...padLine} />
                            ) : (
                              <rect
                                x={padX - pw / 2}
                                y={padY - ph / 2}
                                width={pw}
                                height={ph}
                                rx={pad.shape === 'oval' ? Math.min(pw, ph) / 2 : 0.6}
                                fill={padFill}
                                {...padLine}
                              />
                            )}
                            {pad.drillMm > 0 &&
                              (() => {
                                const d = pad.drillMm * PX_PER_MM;
                                const slot = Math.max(d, (pad.slotLenMm ?? 0) * PX_PER_MM);
                                const w = pw >= ph ? slot : d;
                                const h = pw >= ph ? d : slot;
                                return (
                                  <rect x={padX - w / 2} y={padY - h / 2} width={w} height={h} rx={d / 2} fill={view.sketchPads ? 'none' : '#0B121F'} stroke={view.sketchPads ? padColor : 'none'} strokeWidth={px} />
                                );
                              })()}
                          </g>
                        );
                      })}

                    {/* Realistic 3D Component Body Overlay in 3D Board Mode */}
                    {view3d && !isBack && (
                      <g pointerEvents="none">
                        <rect
                          x={cx - cw * 0.38}
                          y={cy - ch * 0.36}
                          width={cw * 0.76}
                          height={ch * 0.72}
                          rx="2"
                          fill={
                            fp.footprintId.startsWith('C_')
                              ? '#B4834D'
                              : fp.footprintId === 'SMA_Edge'
                              ? '#D4AF37'
                              : fp.footprintId === 'PinHeader_1x02'
                              ? '#1E293B'
                              : '#18181B'
                          }
                          stroke="rgba(255,255,255,0.22)"
                          strokeWidth="0.9"
                        />
                        <text
                          x={cx}
                          y={cy + 3}
                          textAnchor="middle"
                          fontSize="7.5"
                          fontFamily="JetBrains Mono, monospace"
                          fill="#E2E8F0"
                        >
                          {fp.value.slice(0, 6)}
                        </text>
                      </g>
                    )}

                    {show.lockedShadow && fp.locked && (
                      <text
                        x={cx}
                        y={cy + ch / 2 + 7}
                        textAnchor="middle"
                        fontSize="6"
                        fontWeight="600"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#E6A444"
                      >
                        {tr ? 'KİLİTLİ' : 'LOCKED'}
                      </text>
                    )}
                  </g>
                );
              })}

              <CopperNames
                tracks={project.pcb.tracks}
                pads={namedPads}
                showNames={show.netNames}
                showTracks={show.tracks}
                visible={copperVisible}
                zoom={zoom}
                area={visibleArea}
                highlighted={highlightedNet}
                dimOthers={view.dimOtherNets}
              />

              {/* Remaining DRC findings at their exact board position */}
              {drcIssues.map((issue) => {
                if (!issue.atMm || issue.ruleId === 'DRC-004') return null;
                if (issue.ruleId === 'DRC-010' && !issue.id.startsWith('drc-clr-gfx')) return null;
                if (issue.waived ? !show.drcExclusions : issue.severity === 'error' ? !show.drcErrors : !show.drcWarnings) return null;
                const color = issue.waived ? '#94A3B8' : issue.severity === 'error' ? '#F43F5E' : '#F59E0B';
                const x = issue.atMm.x * PX_PER_MM;
                const y = issue.atMm.y * PX_PER_MM;
                const r = 6 / Math.max(0.8, zoom * 0.7);
                return (
                  <g key={issue.id} data-testid={`drc-pin-${issue.ruleId}`} pointerEvents="none">
                    <circle cx={x} cy={y} r={r} fill={`${color}33`} stroke={color} strokeWidth={r / 5} />
                    <circle cx={x} cy={y} r={r / 5} fill={color} />
                  </g>
                );
              })}
              {focusIssue?.issue.atMm && (
                <circle
                  key={focusIssue.seq}
                  data-testid="pcb-focus-pulse"
                  cx={focusIssue.issue.atMm.x * PX_PER_MM}
                  cy={focusIssue.issue.atMm.y * PX_PER_MM}
                  r="10"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.6"
                  pointerEvents="none"
                >
                  <animate attributeName="r" values="26;9" dur="0.7s" repeatCount="3" fill="freeze" />
                  <animate attributeName="stroke-opacity" values="0.2;1" dur="0.7s" repeatCount="3" fill="freeze" />
                </circle>
              )}

              {/* Smart Pad Snap Reticle */}
              {tool !== 'select' && tool !== 'pan' && snappedPad && (
                <g pointerEvents="none">
                  <circle
                    cx={snappedPad.xMm * PX_PER_MM}
                    cy={snappedPad.yMm * PX_PER_MM}
                    r="8"
                    fill="none"
                    stroke="#20B1C8"
                    strokeWidth="1.4"
                  />
                  <line
                    x1={snappedPad.xMm * PX_PER_MM - 11}
                    y1={snappedPad.yMm * PX_PER_MM}
                    x2={snappedPad.xMm * PX_PER_MM + 11}
                    y2={snappedPad.yMm * PX_PER_MM}
                    stroke="#20B1C8"
                    strokeWidth="0.9"
                  />
                  <line
                    x1={snappedPad.xMm * PX_PER_MM}
                    y1={snappedPad.yMm * PX_PER_MM - 11}
                    x2={snappedPad.xMm * PX_PER_MM}
                    y2={snappedPad.yMm * PX_PER_MM + 11}
                    stroke="#20B1C8"
                    strokeWidth="0.9"
                  />
                </g>
              )}

              {/* Measurement Ruler Overlay */}
              {rulerStart && activeRulerEnd && rulerMetrics && (
                <g pointerEvents="none">
                  <line
                    x1={rulerStart.xMm * PX_PER_MM}
                    y1={rulerStart.yMm * PX_PER_MM}
                    x2={activeRulerEnd.xMm * PX_PER_MM}
                    y2={activeRulerEnd.yMm * PX_PER_MM}
                    stroke="#FBBF24"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <circle
                    cx={rulerStart.xMm * PX_PER_MM}
                    cy={rulerStart.yMm * PX_PER_MM}
                    r="3.5"
                    fill="#FBBF24"
                  />
                  <circle
                    cx={activeRulerEnd.xMm * PX_PER_MM}
                    cy={activeRulerEnd.yMm * PX_PER_MM}
                    r="3.5"
                    fill="#FBBF24"
                  />
                  <text
                    x={((rulerStart.xMm + activeRulerEnd.xMm) / 2) * PX_PER_MM}
                    y={((rulerStart.yMm + activeRulerEnd.yMm) / 2) * PX_PER_MM - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#FBBF24"
                  >
                    {formatLength(Number(rulerMetrics.dist.toFixed(4)), gridConfig.unit)}
                  </text>
                </g>
              )}

              {/* DRC-010 Same-Layer Copper Clearance / Short-Circuit Violation Markers */}
              {show.drcErrors && analysis.clearanceViolations.map((v) => {
                const x1 = v.x1Mm * PX_PER_MM;
                const y1 = v.y1Mm * PX_PER_MM;
                const x2 = v.x2Mm * PX_PER_MM;
                const y2 = v.y2Mm * PX_PER_MM;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                return (
                  <g key={v.id} data-testid={`drc-clr-marker-${v.id}`} pointerEvents="none">
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#F43F5E"
                      strokeWidth="1.8"
                    />
                    <circle
                      cx={mx}
                      cy={my}
                      r="7"
                      fill="rgba(244,63,94,0.22)"
                      stroke="#F43F5E"
                      strokeWidth="1.4"
                    />
                    <line x1={mx - 4} y1={my - 4} x2={mx + 4} y2={my + 4} stroke="#F43F5E" strokeWidth="1.6" />
                    <line x1={mx + 4} y1={my - 4} x2={mx - 4} y2={my + 4} stroke="#F43F5E" strokeWidth="1.6" />
                    <rect
                      x={mx - 24}
                      y={my - 22}
                      width="48"
                      height="12"
                      rx="2"
                      fill="#0B121F"
                      stroke="#F43F5E"
                      strokeWidth="0.9"
                    />
                    <text
                      x={mx}
                      y={my - 13}
                      textAnchor="middle"
                      fontSize="7.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#FDA4AF"
                    >
                      {v.isShort ? 'SHORT!' : `${v.actualGapMm.toFixed(2)}mm`}
                    </text>
                  </g>
                );
              })}

              {/* Unfinished drawing and new contour */}
              {newContour?.map((g) => <GraphicShape key={g.uuid} item={g} color="#E6E65C" minPx={2 * px} />)}
              {preview && (
                <g data-testid="pcb-draw-preview">
                  <GraphicShape
                    item={preview}
                    color={tool === 'draw-rulearea' ? '#F43F5E' : getLayerInfo(tool === 'draw-zone' || tool === 'draw-cutout' ? activeLayer : drawingLayer).color}
                    minPx={1.4 * px}
                  />
                </g>
              )}
              {draft?.pts.map((q, i) => (
                <circle key={i} cx={q.x * PX_PER_MM} cy={q.y * PX_PER_MM} r={3 * px} fill="#0B121F" stroke="#38BDF8" strokeWidth={1.3 * px} pointerEvents="none" />
              ))}
              {tool === 'place-footprint' && placeFpId && (
                <g transform={`translate(${hoverMm.xMm * PX_PER_MM}, ${hoverMm.yMm * PX_PER_MM})`} opacity="0.75" pointerEvents="none">
                  <FootprintGhost def={resolveFootprintDef(placeFpId, project.pcb.customFootprints)} />
                </g>
              )}
              {/* Handles of the selected drawing */}
              {handles.map((h) => {
                const half = (h.edge ? 3 : 4) * px;
                return (
                  <rect
                    key={`${h.ring ?? 0}-${h.index}-${h.edge ? 'e' : 'c'}`}
                    data-testid={h.edge ? `pcb-edge-${h.ring}-${h.index}` : h.ring ? `pcb-handle-${h.ring}-${h.index}` : `pcb-handle-${h.index}`}
                    x={h.at.x * PX_PER_MM - half}
                    y={h.at.y * PX_PER_MM - half}
                    width={2 * half}
                    height={2 * half}
                    rx={h.edge ? half : 0}
                    fill={h.edge ? '#20B1C8' : '#0B121F'}
                    stroke={h.edge ? '#0B121F' : '#38BDF8'}
                    strokeWidth={(h.edge ? 1 : 1.6) * px}
                    className="cursor-move"
                  />
                );
              })}
              {boxDrag && (
                <rect
                  data-testid="pcb-selection-box"
                  x={Math.min(boxDrag.from.x, boxDrag.to.x) * PX_PER_MM}
                  y={Math.min(boxDrag.from.y, boxDrag.to.y) * PX_PER_MM}
                  width={Math.abs(boxDrag.to.x - boxDrag.from.x) * PX_PER_MM}
                  height={Math.abs(boxDrag.to.y - boxDrag.from.y) * PX_PER_MM}
                  fill={boxDrag.to.x < boxDrag.from.x ? 'rgba(52,211,153,0.13)' : 'rgba(56,189,248,0.13)'}
                  stroke={boxDrag.to.x < boxDrag.from.x ? '#34D399' : '#38BDF8'}
                  strokeWidth={1.2 * px}
                  strokeDasharray={boxDrag.to.x < boxDrag.from.x ? `${5 * px} ${3 * px}` : undefined}
                  pointerEvents="none"
                />
              )}
              {view.fullCrosshair && tool !== 'pan' && (
                <path
                  data-testid="pcb-crosshair"
                  d={`M${-pan.x * px},${hoverMm.yMm * PX_PER_MM}h${viewportSize.w * px}M${hoverMm.xMm * PX_PER_MM},${-pan.y * px}v${viewportSize.h * px}`}
                  stroke="#E2E8F0"
                  strokeOpacity="0.45"
                  strokeWidth={px}
                  pointerEvents="none"
                />
              )}

              {/* Edge Dimensions */}
              <text
                x={(boardWMm * PX_PER_MM) / 2}
                y={boardHMm * PX_PER_MM + 18}
                textAnchor="middle"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                fill="#7C90AD"
              >
                {boardWMm.toFixed(2)} × {boardHMm.toFixed(2)} mm ({project.pcb.stackup.material},{' '}
                {project.pcb.stackup.thicknessMm} mm)
              </text>
            </g>
          </svg>

          {/* True Interactive 3D Board Viewer Overlay (when 3D mode active) */}
          {view3d && (
            <div className="absolute inset-0 z-20">
              <Pcb3DViewer
                lang={lang}
                project={project}
                selectedUuid={selectedUuid}
                onSelect={onSelect}
                onDownloadText={onDownloadText}
                onDownloadBytes={onDownloadBytes}
                onNotify={onNotify}
              />
            </div>
          )}

          {/* Bottom-left Floating Zoom, Fit (Home) & Navigation Hint Overlay */}
          <div className="absolute bottom-3 left-8 z-10 flex items-center gap-2">
            <div className="flex items-center gap-0.5 px-1.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/95">
              <button
                type="button"
                onClick={() => zoomAt(1 / 1.25)}
                aria-label="PCB Uzaklaştır"
                className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-11 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => zoomAt(1.25)}
                aria-label="PCB Yakınlaştır"
                className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="h-3.5 w-px bg-[var(--border-subtle)] mx-0.5" aria-hidden="true" />
              <button
                type="button"
                data-testid="pcb-zoom-fit-btn"
                onClick={() => fitBoardToViewport()}
                title={lang !== 'tr' ? 'Zoom to Fit Board (Home)' : 'Kartı Ekrana Sığdır (Home)'}
                aria-label="Kartı Ekrana Sığdır"
                className="p-1 rounded text-[#20B1C8] hover:bg-[var(--bg-hover)]"
              >
                <Focus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="pointer-events-none hidden 2xl:block whitespace-nowrap px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 text-[10.5px] font-mono text-[var(--text-muted)]">
              {lang !== 'tr'
                ? 'Left drag: select · Wheel: zoom · Middle drag: pan · Side buttons: undo / redo'
                : 'Sol sürükle: seç · Tekerlek: yakınlaş · Orta tuş: kaydır · Yan tuşlar: geri / ileri'}
            </div>
          </div>
          {/* Controlled Impedance Synthesizer & Multi-Layer Stackup Cross-Section Modal */}
          {impedanceModalOpen && (
            <div
              data-testid="impedance-tuner-modal"
              className="absolute top-12 right-3 z-30 w-[410px] max-w-[calc(100%-24px)] rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-3.5 text-xs space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#E6A444]" />
                  <span className="font-semibold text-[var(--text-primary)]">
                    {t(lang, 'pcb.impTitle')}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Empedans Penceresini Kapat"
                  onClick={() => setImpedanceModalOpen(false)}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Standard High-Speed & RF Impedance Presets */}
              <div className="flex flex-wrap gap-1">
                {[
                  { label: '50Ω RF', z: 50, mode: 'single-ended' as const },
                  { label: '75Ω Video', z: 75, mode: 'single-ended' as const },
                  { label: '90Ω USB Diff', z: 90, mode: 'differential' as const },
                  { label: '100Ω ETH/LVDS', z: 100, mode: 'differential' as const },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    data-testid={`imp-preset-${preset.z}`}
                    onClick={() => {
                      setImpTargetOhm(preset.z);
                      setImpMode(preset.mode);
                    }}
                    className={`px-2 py-1 rounded border font-mono text-[10.5px] transition-colors ${
                      impTargetOhm === preset.z && impMode === preset.mode
                        ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Parameters Grid */}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Target Layer' : 'Hedef Katman'}
                  </span>
                  <select
                    aria-label={lang !== 'tr' ? 'Impedance Target Layer' : 'Empedans Hedef Katman'}
                    value={impLayer}
                    onChange={(e) => setImpLayer(e.target.value as CopperLayer)}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)]"
                  >
                    {activeCopperLayers.map((l) => (
                      <option key={l} value={l}>
                        {l} ({l === 'F.Cu' || l === 'B.Cu' ? 'Microstrip' : 'Stripline'})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Transmission Mode' : 'İletim Modu'}
                  </span>
                  <select
                    aria-label={lang !== 'tr' ? 'Impedance Transmission Mode' : 'Empedans İletim Modu'}
                    value={impMode}
                    onChange={(e) => setImpMode(e.target.value as ImpedanceMode)}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                  >
                    <option value="single-ended">
                      {lang !== 'tr' ? 'Single-Ended Trace' : 'Tek Hat (Single-Ended)'}
                    </option>
                    <option value="differential">
                      {lang !== 'tr' ? 'Differential Pair (Diff)' : 'Diferansiyel Çift (Diff)'}
                    </option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Target Z (Ω)' : 'Hedef Z (Ω)'}
                  </span>
                  <input
                    type="number"
                    min={25}
                    max={150}
                    step={5}
                    aria-label={lang !== 'tr' ? 'Target Impedance Ohms' : 'Hedef Empedans Ohm'}
                    value={impTargetOhm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 20 && v <= 180) setImpTargetOhm(v);
                    }}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {impMode === 'differential'
                      ? lang !== 'tr'
                        ? 'Pair Spacing S (mm)'
                        : 'Çift Aralığı S (mm)'
                      : lang !== 'tr'
                        ? 'Dielectric H / b (mm)'
                        : 'Dielektrik H / b (mm)'}
                  </span>
                  {impMode === 'differential' ? (
                    <input
                      type="number"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      aria-label={lang !== 'tr' ? 'Differential Spacing' : 'Diferansiyel Aralığı'}
                      value={impSpacingMm}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0.08) setImpSpacingMm(v);
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  ) : (
                    <div className="px-2 py-1 rounded bg-[var(--bg-shell)]/60 border border-[var(--border-subtle)] font-mono tabular-nums text-[var(--text-secondary)]">
                      {impSynthesis.dielectricHeightMm.toFixed(3)} mm (εr={project.pcb.stackup.er})
                    </div>
                  )}
                </label>
              </div>

              {/* Visual Cross-Section Stackup Diagram (SVG) */}
              <div className="rounded border border-[var(--border-subtle)] bg-[#0B121F] p-2">
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] mb-1.5">
                  <span>
                    {lang !== 'tr'
                      ? `CROSS-SECTION: ${project.pcb.stackup.layers}L · `
                      : `KESİT: ${project.pcb.stackup.layers} KATMAN · `}
                    {impSynthesis.topology === 'microstrip' ? 'MICROSTRIP' : 'STRIPLINE'}
                  </span>
                  <span>{project.pcb.stackup.thicknessMm} mm</span>
                </div>
                <svg viewBox="0 0 360 92" className="w-full h-[84px]">
                  {(project.pcb.stackup.layerStack ?? []).map((sl, idx, arr) => {
                    const rowH = 82 / Math.max(1, arr.length);
                    const y = 5 + idx * rowH;
                    const isTarget = sl.copperLayer === impLayer;
                    if (sl.role === 'dielectric') {
                      return (
                        <g key={sl.id}>
                          <rect
                            x={8}
                            y={y}
                            width={220}
                            height={Math.max(4, rowH - 1)}
                            fill={sl.color}
                            opacity={0.75}
                          />
                          <text
                            x={236}
                            y={y + rowH / 2 + 2.5}
                            fontSize="7.5"
                            fontFamily="JetBrains Mono, monospace"
                            fill="#7C90AD"
                          >
                            {sl.thicknessMm}mm εr={sl.er ?? project.pcb.stackup.er}
                          </text>
                        </g>
                      );
                    }
                    return (
                      <g key={sl.id}>
                        {isTarget ? (
                          impMode === 'differential' ? (
                            <>
                              <rect
                                x={88}
                                y={y}
                                width={26}
                                height={Math.max(4, rowH - 1)}
                                fill={sl.color}
                                stroke="#FFFFFF"
                                strokeWidth="0.7"
                              />
                              <rect
                                x={122}
                                y={y}
                                width={26}
                                height={Math.max(4, rowH - 1)}
                                fill={sl.color}
                                stroke="#FFFFFF"
                                strokeWidth="0.7"
                              />
                            </>
                          ) : (
                            <rect
                              x={98}
                              y={y}
                              width={40}
                              height={Math.max(4, rowH - 1)}
                              fill={sl.color}
                              stroke="#FFFFFF"
                              strokeWidth="0.8"
                            />
                          )
                        ) : (
                          <rect
                            x={8}
                            y={y}
                            width={220}
                            height={Math.max(3, rowH - 1)}
                            fill={sl.color}
                            opacity={sl.role === 'plane' ? 0.85 : 0.45}
                          />
                        )}
                        <text
                          x={236}
                          y={y + rowH / 2 + 2.5}
                          fontSize="8"
                          fontWeight={isTarget ? '700' : '400'}
                          fontFamily="JetBrains Mono, monospace"
                          fill={isTarget ? '#FFFFFF' : sl.color}
                        >
                          {sl.copperLayer} {isTarget ? '◀' : ''}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Synthesized Results */}
              <div className="grid grid-cols-3 gap-2 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] p-2 font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Track Width W' : 'Yol Genişliği W'}
                  </div>
                  <div
                    data-testid="imp-synthesized-width"
                    className="text-sm font-bold text-[#E6A444]"
                  >
                    {impSynthesis.widthMm.toFixed(3)} mm
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {impMode === 'differential'
                      ? 'Zdiff (Z₀)'
                      : lang !== 'tr'
                      ? 'Achieved Z₀'
                      : 'Hesaplanan Z₀'}
                  </div>
                  <div className="text-sm font-semibold text-[#20B1C8]">
                    {impSynthesis.achievedZOhm.toFixed(1)} Ω
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Delay · εr,eff' : 'Gecikme · εr,eff'}
                  </div>
                  <div className="text-[11px] text-[var(--text-primary)] mt-0.5">
                    {impSynthesis.propagationDelayPsPerCm.toFixed(1)} ps/cm
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span
                  className={`text-[10.5px] font-mono ${
                    impSynthesis.withinFabLimits ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {impSynthesis.withinFabLimits
                    ? lang !== 'tr'
                      ? 'Within fab limits (≥0.10mm)'
                      : 'Üretim sınırları içinde (≥0.10mm)'
                    : lang !== 'tr'
                    ? 'Warning: 4/6L thin prepreg recommended'
                    : 'Uyarı: 4/6L ince prepreg önerilir'}
                </span>
                <button
                  type="button"
                  data-testid="apply-impedance-width-btn"
                  onClick={() => {
                    const rounded = Number(impSynthesis.widthMm.toFixed(2));
                    setTrackWidthMm(Math.max(0.1, rounded));
                    setActiveLayer(impLayer);
                    setImpedanceModalOpen(false);
                  }}
                  className="px-3 py-1.5 rounded bg-[#E6A444] text-[#0B121F] font-semibold hover:bg-[#f0b357] transition-colors whitespace-nowrap"
                >
                  {t(lang, 'pcb.impApply')} ({impSynthesis.widthMm.toFixed(2)} mm)
                </button>
              </div>
            </div>
          )}
        </div>

        {bars.draw && <ToolStrip side="right" label={tr ? 'Çizim araçları' : 'Drawing tools'} groups={rightStrip} />}

        {/* Layers, objects, nets and rules, shown in the docked view panel */}
        {viewSlot &&
          createPortal(
        <div data-testid="pcb-view-config" className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          {/* 4-Tab Header: Layers | Rules | View Options | Nets */}
          <div className="grid grid-cols-4 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[10px] font-medium shrink-0">
            {(
              [
                { id: 'layers' as const, label: t(lang, 'pcb.tab.layers') },
                { id: 'options' as const, label: tr ? 'Nesneler' : 'Objects' },
                { id: 'nets' as const, label: t(lang, 'pcb.tab.nets') },
                { id: 'rules' as const, label: lang !== 'tr' ? 'Rules' : 'Kurallar' },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`pcb-vc-tab-${tab.id}`}
                onClick={() => setViewConfigTab(tab.id)}
                className={`py-1.5 px-0.5 text-center border-b-2 transition-colors whitespace-nowrap ${
                  viewConfigTab === tab.id
                    ? 'border-[#20B1C8] text-[#20B1C8] bg-[var(--bg-panel)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-[150px] overflow-y-auto p-2 space-y-3 text-xs">
            {viewConfigTab === 'layers' && (
              <LayersTab
                lang={lang}
                project={project}
                view={view}
                patch={patchView}
                activeLayer={activeLayerId}
                onActiveLayer={pickLayer}
                stackupControl={
                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <Layers className="w-3.5 h-3.5 text-[#E6A444]" />
                    {t(lang, 'pcb.stackupTitle')}
                  </div>
                  <select
                    aria-label="PCB Stackup"
                    data-testid="pcb-stackup-select"
                    value={project.pcb.stackup.name}
                    onChange={(e) => onChangeStackup(e.target.value)}
                    className="w-full text-[11px] px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    {STACKUP_PRESETS.map((st) => (
                      <option key={st.name} value={st.name}>
                        {st.layers}L · {st.material.split(' ')[0]} ({st.thicknessMm}mm)
                      </option>
                    ))}
                  </select>
                </div>
                }
              />
            )}

            {/* TAB 2: SCOPED RULES & LIVE RESOLVER (PRD CHK-05 / CHK-06) */}
            {viewConfigTab === 'rules' && (
              <div className="space-y-2.5" data-testid="pcb-rules-panel">
                <div className="space-y-1.5 rounded border border-[#20B1C8]/35 bg-[#20B1C8]/5 p-2">
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold text-[#20B1C8]">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {lang !== 'tr' ? 'Rule Resolver' : 'Kural Çözümleyici'}
                    </span>
                    <span className="font-mono text-[9.5px] text-[var(--text-muted)]">
                      {activeLayer}
                    </span>
                  </div>
                  <select
                    aria-label={lang !== 'tr' ? 'Explain rule for net' : 'Ağ için kuralı açıkla'}
                    data-testid="rule-explain-net-select"
                    value={ruleExplainNet}
                    onChange={(e) => setRuleExplainNet(e.target.value)}
                    className="w-full px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[10.5px] text-[var(--text-primary)]"
                  >
                    {availableNetNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <div
                    data-testid="rule-explain-result"
                    className="space-y-0.5 text-[10.5px] font-mono tabular-nums text-[var(--text-secondary)]"
                  >
                    <div className="flex justify-between">
                      <span>Winner:</span>
                      <span className="text-[#E6A444] font-semibold truncate ml-2">
                        {liveRuleResolution.winningRuleId}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Min W / Clr:</span>
                      <span className="text-[var(--text-primary)]">
                        {liveRuleResolution.minWidthMm.toFixed(2)} /{' '}
                        {liveRuleResolution.minClearanceMm.toFixed(2)} mm
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Pour / Spoke:</span>
                      <span className="text-[var(--text-primary)]">
                        {liveRuleResolution.minPourClearanceMm.toFixed(2)}mm ·{' '}
                        {liveRuleResolution.minThermalSpokeCount}×
                        {liveRuleResolution.minThermalSpokeWidthMm.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Via:</span>
                      <span
                        className={
                          liveRuleResolution.viaAllowed ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {liveRuleResolution.viaAllowed
                          ? lang !== 'tr'
                            ? 'Allowed'
                            : 'Serbest'
                          : lang !== 'tr'
                          ? 'Forbidden'
                          : 'Yasak'}
                      </span>
                    </div>
                    <div className="pt-1 text-[9.5px] text-[var(--text-muted)] leading-snug border-t border-[var(--border-subtle)]/70">
                      {liveRuleResolution.explanation}
                    </div>
                  </div>
                </div>

                {/* Power Pin Thermal Relief & Copper Pour Clearance DRC (DRC-008 / DRC-009) */}
                <div
                  data-testid="pcb-thermal-pour-drc-card"
                  className="space-y-2 rounded border border-[#E6A444]/35 bg-[#E6A444]/5 p-2"
                >
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-[#E6A444]">
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      {lang !== 'tr' ? 'Power Thermal & Pour DRC' : 'Güç Termal & Dolgu DRC'}
                    </span>
                    <span
                      data-testid="pcb-thermal-drc-status"
                      className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded border ${
                        !gndPourActive
                          ? 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          : powerPourDrcCount > 0
                          ? 'border-rose-500/60 bg-rose-500/15 text-rose-400'
                          : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                      }`}
                    >
                      {!gndPourActive
                        ? lang !== 'tr'
                          ? 'POUR OFF'
                          : 'DOLGU KAPALI'
                        : powerPourDrcCount > 0
                        ? `${powerPourDrcCount} DRC`
                        : 'PASS'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 text-[10px]">
                    <button
                      type="button"
                      data-testid="rules-pour-toggle-btn"
                      onClick={onToggleGndPour}
                      className={`px-2 py-0.5 rounded border font-mono transition-colors ${
                        gndPourActive
                          ? 'border-[#20B1C8]/70 bg-[#20B1C8]/15 text-[#20B1C8] font-semibold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {gndPourActive
                        ? lang !== 'tr'
                          ? 'Pour: ON'
                          : 'Dolgu: AÇIK'
                        : lang !== 'tr'
                        ? 'Enable Pour'
                        : 'Dolguyu Aç'}
                    </button>
                    <select
                      aria-label={lang !== 'tr' ? 'Copper pour layer' : 'Bakır dolgu katmanı'}
                      data-testid="rules-pour-layer-select"
                      value={gndPourLayer}
                      onChange={(e) =>
                        handleUpdatePourConfig({}, e.target.value as CopperLayer)
                      }
                      className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[10px] text-[var(--text-primary)]"
                    >
                      {activeCopperLayers.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] text-[var(--text-muted)]">
                        {lang !== 'tr' ? 'Pour Clr (mm)' : 'Dolgu Boşluğu'}
                      </span>
                      <input
                        type="number"
                        data-testid="pour-clearance-input"
                        step={0.05}
                        min={0.05}
                        max={2.0}
                        value={Number(pourConfig.clearanceMm.toFixed(2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 0.05) {
                            handleUpdatePourConfig({ clearanceMm: v });
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] text-[var(--text-muted)]">
                        {lang !== 'tr' ? 'Thermal Mode' : 'Termal Bağlantı'}
                      </span>
                      <select
                        data-testid="pour-thermal-mode-select"
                        value={pourConfig.connectionType}
                        onChange={(e) =>
                          handleUpdatePourConfig({
                            connectionType: e.target.value as ThermalReliefConnection,
                          })
                        }
                        className="px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                      >
                        <option value="thermal">
                          {lang !== 'tr' ? 'Thermal' : 'Termal'}
                        </option>
                        <option value="solid">
                          {lang !== 'tr' ? 'Solid' : 'Katı (Solid)'}
                        </option>
                        <option value="none">
                          {lang !== 'tr' ? 'None' : 'Yok (İzole)'}
                        </option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] text-[var(--text-muted)]">
                        {lang !== 'tr' ? 'Spoke W (mm)' : 'Köprü Gen. (mm)'}
                      </span>
                      <input
                        type="number"
                        data-testid="pour-spoke-width-input"
                        step={0.05}
                        min={0.1}
                        max={2.0}
                        disabled={pourConfig.connectionType !== 'thermal'}
                        value={Number(pourConfig.thermalSpokeWidthMm.toFixed(2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 0.1) {
                            handleUpdatePourConfig({ thermalSpokeWidthMm: v });
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right disabled:opacity-45"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9.5px] text-[var(--text-muted)]">
                        {lang !== 'tr' ? 'Spokes / Gap' : 'Köprü / Boşluk'}
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          aria-label={lang !== 'tr' ? 'Thermal spoke count' : 'Termal köprü sayısı'}
                          data-testid="pour-spoke-count-select"
                          disabled={pourConfig.connectionType !== 'thermal'}
                          value={pourConfig.thermalSpokeCount}
                          onChange={(e) =>
                            handleUpdatePourConfig({
                              thermalSpokeCount: Number(e.target.value) === 2 ? 2 : 4,
                            })
                          }
                          className="w-11 px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-45"
                        >
                          <option value={4}>4×</option>
                          <option value={2}>2×</option>
                        </select>
                        <input
                          type="number"
                          aria-label={lang !== 'tr' ? 'Thermal gap mm' : 'Termal boşluk mm'}
                          data-testid="pour-thermal-gap-input"
                          step={0.05}
                          min={0.1}
                          max={1.5}
                          disabled={pourConfig.connectionType !== 'thermal'}
                          value={Number(pourConfig.thermalGapMm.toFixed(2))}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0.1) {
                              handleUpdatePourConfig({ thermalGapMm: v });
                            }
                          }}
                          className="w-full min-w-0 px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right disabled:opacity-45"
                        />
                      </div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)]/70 font-mono text-[9.5px] tabular-nums">
                    <span className="text-[var(--text-muted)]">IPC-2152 (ΔT=10°C):</span>
                    <span
                      data-testid="pour-spoke-ampacity"
                      className="text-[#20B1C8] font-semibold"
                    >
                      {powerPourEval.spokeAmpacityA.toFixed(2)} A
                    </span>
                  </div>

                  {gndPourActive && powerPourEval.inspections.length > 0 && (
                    <div
                      data-testid="power-pin-audit-list"
                      className="space-y-0.5 pt-1 border-t border-[var(--border-subtle)]/70 max-h-24 overflow-y-auto"
                    >
                      {powerPourEval.inspections.map((ins) => (
                        <div
                          key={`${ins.fpUuid}-${ins.pinNumber}`}
                          className="flex items-center justify-between gap-1 font-mono text-[9.5px]"
                        >
                          <span className="text-[var(--text-secondary)] truncate">
                            {ins.refdes}.{ins.pinNumber}{' '}
                            <span className="text-[var(--text-muted)]">({ins.netName})</span>
                          </span>
                          <span
                            className={
                              ins.status === 'error'
                                ? 'text-rose-400 font-semibold shrink-0'
                                : ins.status === 'warning'
                                ? 'text-amber-400 font-semibold shrink-0'
                                : 'text-emerald-400 shrink-0'
                            }
                          >
                            {ins.status === 'ok' ? 'OK' : ins.issueRuleIds.join(',')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Copper zones: several per board, one net each */}
                <div data-testid="pcb-zone-manager" className="space-y-1.5 rounded border border-[var(--border-subtle)] p-2">
                  <div className="text-[10.5px] font-semibold text-[var(--text-primary)]">
                    {lang !== 'tr' ? 'Copper zones' : 'Bakır bölgeler'} ({analysis.zones.length})
                  </div>
                  {analysis.zones.map((z) => (
                    <div key={z.zone.uuid} className="flex items-center justify-between gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        data-testid={`zone-row-${z.zone.uuid}`}
                        aria-pressed={selIds.has(z.zone.uuid)}
                        title={lang !== 'tr' ? 'Select on the board' : 'Kart üzerinde seç'}
                        onClick={() => {
                          if (tool !== 'select') chooseTool('select');
                          setActiveLayer(z.layer);
                          select([itemKey('zone', z.zone.uuid)]);
                        }}
                        className={`inline-flex items-center gap-1.5 truncate text-left hover:text-[#20B1C8] ${selIds.has(z.zone.uuid) ? 'text-[#20B1C8] font-semibold' : 'text-[var(--text-secondary)]'}`}
                      >
                        <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: COPPER_LAYER_COLORS[z.layer] }} />
                        {z.netName} · {z.layer}
                      </button>
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[var(--text-muted)] shrink-0">
                        {(z.areaMm2 / 100).toFixed(1)} cm²
                        {!z.zone.locked && (
                          <button
                            type="button"
                            data-testid={`zone-delete-${z.zone.uuid}`}
                            aria-label={lang !== 'tr' ? `Delete zone ${z.netName} ${z.layer}` : `${z.netName} ${z.layer} bölgesini sil`}
                            onClick={() => deleteKeys([itemKey('zone', z.zone.uuid)])}
                            className="px-1 rounded text-rose-400 hover:bg-rose-500/15"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center gap-1 text-[10px]">
                    <select
                      data-testid="zone-net-select"
                      aria-label={lang !== 'tr' ? 'Zone net' : 'Bölge ağı'}
                      value={zoneDraft.net}
                      onChange={(e) => setZoneDraft((d) => ({ ...d, net: e.target.value }))}
                      className="flex-1 min-w-0 px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      {availableNetNames.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <select
                      data-testid="zone-layer-select"
                      aria-label={lang !== 'tr' ? 'Zone layer' : 'Bölge katmanı'}
                      value={zoneDraft.layer}
                      onChange={(e) => setZoneDraft((d) => ({ ...d, layer: e.target.value as CopperLayer }))}
                      className="px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      {activeCopperLayers.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="zone-add-btn"
                      disabled={!availableNetNames.includes(zoneDraft.net)}
                      onClick={() =>
                        onUpdatePcbBoard?.(
                          (pcb) => addZone(withBoardPourAsZone(pcb), { uuid: `zone-${Date.now()}`, netName: zoneDraft.net, layer: zoneDraft.layer }),
                          'Bakır Bölge Eklendi',
                          `${zoneDraft.net} · ${zoneDraft.layer}`
                        )
                      }
                      className="px-1.5 py-0.5 rounded border border-[#20B1C8]/60 text-[#20B1C8] hover:bg-[#20B1C8]/15 disabled:opacity-40"
                    >
                      {lang !== 'tr' ? 'Add' : 'Ekle'}
                    </button>
                  </div>
                </div>

                {/* Net Classes Overview */}
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                    {lang !== 'tr' ? 'Net Classes' : 'Ağ Sınıfları'} ({projectNetClasses.length})
                  </div>
                  {projectNetClasses.map((nc) => (
                    <div
                      key={nc.id}
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 flex items-center justify-between text-[10.5px] font-mono"
                    >
                      <span className="text-[var(--text-primary)] truncate">{nc.name}</span>
                      <span className="text-[var(--text-muted)] shrink-0">
                        {nc.minWidthMm.toFixed(2)}mm
                        {nc.targetImpedanceOhm ? ` · ${nc.targetImpedanceOhm}Ω` : ''}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Editable Scoped Design Rules */}
                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                    {lang !== 'tr' ? 'Scoped Rules' : 'Kapsamlı Kurallar'} ({projectRules.length})
                  </div>
                  {projectRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 space-y-1 text-[10.5px]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="flex items-center gap-1.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) => {
                              if (!onUpdateRules) return;
                              onUpdateRules(
                                projectRules.map((r) =>
                                  r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                                )
                              );
                            }}
                            className="accent-[#20B1C8]"
                          />
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {rule.name}
                          </span>
                        </label>
                        <span className="font-mono text-[9.5px] text-[#E6A444] shrink-0">
                          P{rule.priority}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[var(--text-muted)]">
                        <span>
                          {rule.scopeType}:{rule.scopeValue}
                        </span>
                        {rule.minWidthMm !== undefined && onUpdateRules && (
                          <label className="inline-flex items-center gap-1">
                            <span>W≥</span>
                            <input
                              type="number"
                              step={0.05}
                              min={0.1}
                              max={3.0}
                              value={Number(rule.minWidthMm.toFixed(2))}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v) || v < 0.08) return;
                                onUpdateRules(
                                  projectRules.map((r) =>
                                    r.id === rule.id ? { ...r, minWidthMm: v } : r
                                  )
                                );
                              }}
                              className="w-12 px-1 py-0.2 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right"
                            />
                          </label>
                        )}
                      </div>
                      {(rule.minPourClearanceMm !== undefined ||
                        rule.minThermalSpokeWidthMm !== undefined) &&
                        onUpdateRules && (
                          <div className="flex items-center justify-between gap-1 font-mono text-[9.5px] text-[var(--text-muted)] pt-0.5">
                            {rule.minPourClearanceMm !== undefined && (
                              <label className="inline-flex items-center gap-1">
                                <span>Pour≥</span>
                                <input
                                  type="number"
                                  step={0.05}
                                  min={0.1}
                                  max={2.0}
                                  value={Number(rule.minPourClearanceMm.toFixed(2))}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (!Number.isFinite(v) || v < 0.1) return;
                                    onUpdateRules(
                                      projectRules.map((r) =>
                                        r.id === rule.id ? { ...r, minPourClearanceMm: v } : r
                                      )
                                    );
                                  }}
                                  className="w-11 px-1 py-0.2 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right"
                                />
                              </label>
                            )}
                            {rule.minThermalSpokeWidthMm !== undefined && (
                              <label className="inline-flex items-center gap-1">
                                <span>Spoke≥</span>
                                <input
                                  type="number"
                                  step={0.05}
                                  min={0.1}
                                  max={2.0}
                                  value={Number(rule.minThermalSpokeWidthMm.toFixed(2))}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (!Number.isFinite(v) || v < 0.1) return;
                                    onUpdateRules(
                                      projectRules.map((r) =>
                                        r.id === rule.id
                                          ? { ...r, minThermalSpokeWidthMm: v }
                                          : r
                                      )
                                    );
                                  }}
                                  className="w-11 px-1 py-0.2 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-right"
                                />
                              </label>
                            )}
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: VIEW OPTIONS (Altium Single-Layer Mode + Opacity + KiCad Selection Filter + Stackup Info) */}
            {viewConfigTab === 'options' && (
              <>
                <ObjectsTab
                  lang={lang}
                  view={view}
                  patch={patchView}
                  gridVisible={gridConfig.visible}
                  onGridVisible={(visible) => setAllGrid({ visible })}
                />
                <button
                  type="button"
                  data-testid="pcb-single-layer-toggle"
                  onClick={() => setSingleLayerMode((v) => !v)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                    singleLayerMode
                      ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Layers2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t(lang, 'pcb.singleLayerMode')}</span>
                  </span>
                  <span className="font-mono text-[10px] shrink-0">{singleLayerMode ? t(lang, 'pcb.on') : t(lang, 'pcb.off')}</span>
                </button>

                {/* Stackup Technical Telemetry */}
                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)] mb-1">
                    <Layers className="w-3.5 h-3.5 text-[#E6A444]" />
                    {t(lang, 'pcb.stackupTitle')}
                  </div>
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>Stackup</span>
                    <span className="font-mono text-[#E6A444] font-semibold">
                      {project.pcb.stackup.layers}L
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>H / Prepreg</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {project.pcb.stackup.thicknessMm}/
                      {project.pcb.stackup.prepregHeightMm ?? project.pcb.stackup.thicknessMm}mm
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>εr / Cu</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {project.pcb.stackup.er} · {project.pcb.stackup.copperThicknessUm}µm
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>Min W/Clr</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {nmToMm(project.pcb.minTrackWidthNm).toFixed(2)}/
                      {nmToMm(project.pcb.minClearanceNm).toFixed(2)}mm
                    </span>
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: NETS (KiCad Nets Appearance & Quick Highlight) */}
            {viewConfigTab === 'nets' && (
              <NetsTab
                lang={lang}
                project={project}
                nets={extractedNets}
                view={view}
                patch={patchView}
                highlighted={highlightedNet}
                onHighlight={(n) => onHighlightNet?.(n)}
                onRenameNet={onRenameNet}
                onSelectNet={(n) => {
                  chooseTool('select');
                  select(netItems(project.pcb, n));
                }}
              />
            )}
          </div>
          {viewConfigTab !== 'rules' && (
            <ViewFooter
              lang={lang}
              project={project}
              view={view}
              patch={patchView}
              viewports={viewports}
              onViewports={setViewports}
              currentViewport={currentViewport}
              onGoTo={goToViewport}
            />
          )}
        </div>,
            viewSlot
          )}
      </div>

      {/* CAD Dialogs: DXF/DWG Importer, IPC-7351 Footprint Wizard, Length Tuning & Design Blocks */}
      {dxfModalOpen && (
        <DxfImportModal
          lang={lang}
          project={project}
          onClose={() => setDxfModalOpen(false)}
          onApplyDxf={handleApplyDxfResult}
          onResetOutline={handleResetOutlineToRect}
          onDownloadText={onDownloadText}
        />
      )}
      {fpWizardOpen && (
        <FootprintWizardModal
          lang={lang}
          onClose={() => setFpWizardOpen(false)}
          onCreateFootprint={handleCreateCustomFootprint}
        />
      )}
      {lengthBlocksOpen && (
        <LengthAndBlocksModal
          lang={lang}
          project={project}
          initialTab={lengthBlocksOpen}
          onClose={() => setLengthBlocksOpen(null)}
          onReplaceTrack={handleReplaceTrack}
          onInsertBlock={(id) => onInsertDesignBlock?.(id)}
        />
      )}

      {/* Altium-Style Bottom Layer Quick-Switch Bar + KiCad Board Metrics Strip */}
      <div
        data-testid="pcb-bottom-strip"
        className="h-7 px-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-shell)] flex items-center justify-between gap-2 overflow-x-auto shrink-0 text-[10.5px] font-mono"
      >
        <div className="flex items-center gap-1 shrink-0">
          {activeCopperLayers.map((layer) => {
            const color = COPPER_LAYER_COLORS[layer];
            const isAct = activeLayerId === layer;
            return (
              <button
                key={`q-${layer}`}
                type="button"
                data-testid={`pcb-quick-layer-${layer}`}
                onClick={() => setActiveLayer(layer)}
                style={
                  isAct
                    ? { borderBottomColor: color, color, backgroundColor: `${color}1C` }
                    : undefined
                }
                className={`px-2 py-0.5 rounded-t border-b-2 transition-colors whitespace-nowrap ${
                  isAct
                    ? 'font-semibold'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                  style={{ backgroundColor: color }}
                />
                {layer}
              </button>
            );
          })}

          <span className="h-3.5 w-px bg-[var(--border-subtle)] mx-1" aria-hidden="true" />

          <button
            type="button"
            data-testid="pcb-bottom-single-layer-btn"
            onClick={() => setSingleLayerMode((s) => !s)}
            className={`px-2 py-0.5 rounded border transition-colors whitespace-nowrap ${
              singleLayerMode
                ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t(lang, 'pcb.singleLayerShort')} (Shift+S)
          </button>
        </div>

        {/* KiCad-Style PCB Metrics Counter Strip */}
        <div className="flex items-center gap-3 tabular-nums text-[var(--text-secondary)] shrink-0">
          <span>
            {t(lang, 'pcb.metrics.pads')}:{' '}
            <strong className="text-[var(--text-primary)]">{padTargets.length}</strong>
          </span>
          <span>
            {t(lang, 'pcb.metrics.vias')}:{' '}
            <strong className="text-[var(--text-primary)]">{project.pcb.vias.length}</strong>
          </span>
          <span>
            {t(lang, 'pcb.metrics.tracks')}:{' '}
            <strong className="text-[var(--text-primary)]">{project.pcb.tracks.length}</strong>
          </span>
          <span>
            {t(lang, 'pcb.metrics.nets')}:{' '}
            <strong className="text-[#20B1C8]">{extractedNets.length}</strong>
          </span>
          <span>
            {t(lang, 'pcb.metrics.unrouted')}:{' '}
            <strong className={unroutedCount > 0 ? 'text-[#E6A444]' : 'text-emerald-400'}>
              {unroutedCount}
            </strong>
          </span>
        </div>
      </div>
      {menu && (() => {
        const m = menuItems(menu.at, menu.hit);
        return <ContextMenu x={menu.x} y={menu.y} title={m.title} items={m.items} onClose={() => setMenu(null)} />;
      })()}
    </div>
  );
};
