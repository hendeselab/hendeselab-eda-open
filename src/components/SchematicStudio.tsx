import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { componentLabelSpots } from '../core/schematicLabels';
import {
  cleanOutline, dragShapeHandle, freeBlock, insideShape, isBlock, isFreeBlock, isResizable, outlineFromStroke, removeCorner, shapeBox, shapeHandles, titleSpot,
} from '../core/schematicBlocks';
import { BlockCard, DraftField } from './BlockCard';
import { ContextMenu, type ContextItem } from './ContextMenu';
import { nearestSegment, pullPoint, pullSegment } from '../core/polylineEdit';
import { alignSchItems, dragWireCorner, dragWireSegment, joinedNets } from '../core/schematicSelection';
import { cleanNetName, type NetRef, wireBranches } from '../core/netNames';
import { type ApplyNetRename, NetNameEditor } from './NetNameEditor';
import { ToolGroup, ToolbarRow } from './layout/ToolbarRow';
import type { WorkspaceLayout } from '../core/workspaceLayout';
import {
  MousePointer2,
  Waypoints,
  Move,
  RotateCw,
  FlipHorizontal2,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  CheckCircle2,
  AlertTriangle,
  RectangleHorizontal,
  RectangleVertical,
  Plus,
  X,
  FileSpreadsheet,
  Tag,
  SquareDashed,
  Pencil,
  Layers,
  GitFork,
  Type,
  Circle,
  Minus,
  Globe,
  XCircle,
  CircleDot,
  Filter,
  ChevronDown,
  Search,
  Pentagon,
} from 'lucide-react';
import type {
  ProjectGraph,
  RuleIssue,
  SchematicAnnotation,
  SchematicComponent,
  SchematicPreferences,
  SchematicSheet,
  SchematicTool,
  SchematicWire,
  SheetSize,
} from '../core/types';
import {
  DEFAULT_SHEET_ID,
  getActiveSheet,
  getAllComponents,
  getComponentDef,
  getItemSheetId,
  getProjectSheets,
  getSheetDimensions,
} from '../core/library';
import {
  calculateAnalyticalRcFc,
  detectSimpleRcParams,
  type NetGroup,
  traceNets,
  formatSi,
  getComponentPinWorldPos,
} from '../core/math';
import {
  type GridPt,
  type SchItemKey,
  componentBox,
  deleteSchItems,
  isConnectionPoint,
  isLabelAnnotation,
  joinWirePath,
  moveSchItems,
  pickSchInBox,
  pinNear,
  rotateSchItems90,
  schSelectionBox,
  splitSchKeys,
  wirePath,
} from '../core/schematicSelection';
import { t, type Language } from '../core/i18n';
import { renderSchematicSymbolBody } from './LibrarySvgPreview';

const GRID_PX = 24;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** Pointer travel (screen px) that turns a press into a drag */
const DRAG_PX = 4;
const SHEET_MARGIN_PX = 18;
const ZONE_LETTERS = 'ABCDEFGHIJKLMN';

const SECTION_COLORS = ['#3B82F6', '#20B1C8', '#E6A444', '#10B981', '#A855F7'];

type ShapeTool = 'bus' | 'rect' | 'circle' | 'line' | 'section-box' | 'sheet-block';
const isShapeTool = (tool: SchematicTool): tool is ShapeTool =>
  ['bus', 'rect', 'circle', 'line', 'section-box', 'sheet-block'].includes(tool);

function getToolHint(tool: SchematicTool, lang: Language): string | null {
  const trHints: Partial<Record<SchematicTool, string>> = {
    bus: 'Veri Yolu (Bus): Basılı tutup sürükleyin veya iki noktaya tıklayın (Esc: İptal)',
    delete: 'Etkileşimli Silme: Silmek için herhangi bir bileşen, kablo veya etikete tıklayın',
    'no-connect': 'Bağlantısız Bayrağı (×): Yüzer pine tıklayarak ERC-003 uyarısını susturun',
    junction: 'Bağlantı Noktası: Kesişime tıklayarak açık düğüm noktası ekleyin',
    'net-label': 'Ağ Etiketi (Yerel): Kablo veya pine tıklayarak ağ etiketi yerleştirin',
    'global-label': 'Küresel Etiket (Sayfalar Arası): Farklı sayfaları aynı ağ adıyla bağlayın',
    text: 'Metin: Şematiğe teknik not eklemek için tıklayın',
    textbox: 'Metin Kutusu: Çerçeveli açıklama kutusu eklemek için tıklayın',
    rect: 'Dikdörtgen: Köşeden köşeye sürükleyin veya iki köşeye tıklayın',
    circle: 'Çember: Merkezden dışarı sürükleyin veya iki noktaya tıklayın',
    line: 'Grafik Çizgi: Basılı tutup sürükleyin veya iki noktaya tıklayın',
    'section-box': 'Blok Çerçeve: Köşeden köşeye sürükleyerek veya tıklayarak alt devre bölme çerçevesi oluşturun (Örn: USB, MCU, POWER)',
    'free-block': 'Serbest Blok: Köşelere tıklayın, ilk köşeye tıklayarak ya da Enter ile kapatın; basılı tutup çevresini de çizebilirsiniz (Backspace: bir köşe geri)',
    freehand: 'Serbest Çizim: Farenin sol tuşuna basılı tutarak devre blokları arasına serbest ayırıcı çizin',
    'sheet-block': 'Hiyerarşik Sayfa Bloğu: Köşeden köşeye sürükleyerek veya tıklayarak alt sayfaya bağlı tıklanabilir kutu yerleştirin',
  };
  const enHints: Partial<Record<SchematicTool, string>> = {
    bus: 'Bus: Press and drag, or click both ends (Esc to cancel)',
    delete: 'Interactive Delete: Click any symbol, wire, or graphic to remove it',
    'no-connect': 'No-Connect Flag (×): Click an unused pin to suppress ERC-003',
    junction: 'Junction: Click wire intersection to place an explicit node dot',
    'net-label': 'Local Net Label: Click wire or pin to place net label',
    'global-label': 'Global Label (Cross-Sheet): Connect nets across multiple sheets',
    text: 'Text: Click on sheet to place an engineering note',
    textbox: 'Text Box: Click to place a bordered callout box',
    rect: 'Rectangle: Drag corner to corner, or click both corners',
    circle: 'Circle: Drag outwards from the centre, or click both points',
    line: 'Graphic Line: Press and drag, or click both ends',
    'section-box': 'Section Frame: Drag or click two corners to frame a circuit block (e.g. USB, MCU, POWER)',
    'free-block': 'Free Block: Click the corners and close it on the first one or with Enter; or hold the button and draw around (Backspace: one corner back)',
    freehand: 'Freehand Draw: Hold left mouse button and drag to sketch freehand dividers',
    'sheet-block': 'Hierarchical Sheet Block: Drag or click two corners to place a clickable child-sheet block',
  };
  return (lang !== 'tr' ? enHints : trHints)[tool] ?? null;
}

interface SchematicStudioProps {
  onNotify?: (msg: string) => void;
  onHighlightNet?: (net: string | null) => void;
  /** What is selected right now, for copy and duplicate in the main window */
  selectionRef?: React.MutableRefObject<SchItemKey[]>;
  /** Commands that live in the main window, for the right-click menu */
  onCommand?: (cmd: 'place-symbol' | 'paste' | 'select-all' | 'rotate' | 'mirror' | 'cross-probe' | 'cut' | 'copy' | 'duplicate') => void;
  /** Place in the properties panel for the selected block */
  propertiesSlot: HTMLElement | null;
  lang: Language;
  project: ProjectGraph;
  selectedUuid: string | null;
  /** Mixed selection; single items and wire-only selections use the other fields */
  group: SchItemKey[];
  onGroupChange: (keys: SchItemKey[]) => void;
  highlightedNet: string | null;
  ercIssues: RuleIssue[];
  /** Violation to centre and pulse; `seq` changes on every request */
  focusIssue?: { issue: RuleIssue; seq: number } | null;
  tool: SchematicTool;
  prefs: SchematicPreferences;
  zoomSignal?: { action: 'in' | 'out' | 'fit'; seq: number } | null;
  svgExportRef?: React.MutableRefObject<(() => string | null) | null>;
  onChangeTool: (tool: SchematicTool) => void;
  onSelect: (uuid: string | null) => void;
  onLiveEdit: (items: Pick<ProjectGraph, 'components' | 'wires' | 'annotations'>) => void;
  onEdit: (update: (p: ProjectGraph) => ProjectGraph, action: string, detail: string) => void;
  /** Bars the user keeps on screen */
  bars: WorkspaceLayout['bars'];
  onShowProperties: () => void;
  onCommitDragSnapshot: (beforeSnapshot: ProjectGraph) => void;
  onRotateComponent: (uuid: string) => void;
  onMirrorComponent: (uuid: string) => void;
  onDeleteComponent: (uuid: string) => void;
  onAddComponent: (definitionId: string) => void;
  onAddWire: (wire: SchematicWire) => void;
  onRenameNet: ApplyNetRename;
  /** Net of the selected wire, for the properties panel */
  onPickNet: (name: string | null) => void;
  onDeleteWire: (wireUuid: string) => void;
  onAddAnnotation: (ann: SchematicAnnotation) => void;
  onUpdateAnnotation: (uuid: string, patch: Partial<SchematicAnnotation>) => void;
  onDeleteAnnotation: (uuid: string) => void;
  onUpdateSheet: (patch: Partial<SchematicSheet>) => void;
  onSelectSheet: (sheetId: string) => void;
  onAddSheet: () => void;
  onRenameSheet: (sheetId: string, name: string) => void;
  onDeleteSheet: (sheetId: string) => void;
  onLoadPreset: (presetKey: 'rc' | 'rlc' | 'rf50') => void;
  onCursorMove: (coordText: string) => void;
  libraryRevision?: number;
}

function renderSymbolGlyph(
  comp: SchematicComponent,
  isSelected: boolean,
  hasError: boolean
) {
  const def = getComponentDef(comp.definitionId);
  const isSim = comp.role === 'simulation-only';
  const stroke = hasError
    ? '#F43F5E'
    : isSelected
    ? '#F4F7FA'
    : def.symbol === 'vcc'
    ? '#F43F5E'
    : isSim
    ? '#20B1C8'
    : '#E6A444';

  return renderSchematicSymbolBody(def, {
    stroke,
    railLabel: comp.value || def.defaultValue,
    gridPx: GRID_PX,
  });
}

const isNetLabel = (a: SchematicAnnotation) => a.type === 'net-label' || a.type === 'global-label';

export const SchematicStudio: React.FC<SchematicStudioProps> = ({
  propertiesSlot,
  onNotify,
  onCommand,
  onHighlightNet,
  selectionRef,
  lang,
  project,
  selectedUuid,
  group,
  onGroupChange,
  highlightedNet,
  ercIssues,
  focusIssue,
  tool,
  prefs,
  zoomSignal,
  svgExportRef,
  onChangeTool,
  onSelect,
  onLiveEdit,
  onEdit,
  bars,
  onShowProperties,
  onCommitDragSnapshot,
  onRotateComponent,
  onMirrorComponent,
  onDeleteComponent,
  onAddComponent,
  onAddWire,
  onRenameNet,
  onPickNet,
  onDeleteWire,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onUpdateSheet,
  onSelectSheet,
  onAddSheet,
  onRenameSheet,
  onDeleteSheet,
  onLoadPreset,
  onCursorMove,
  libraryRevision = 0,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState<number>(0.86);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 42 });
  const [partPickerOpen, setPartPickerOpen] = useState<boolean>(false);
  const [partPickerQuery, setPartPickerQuery] = useState<string>('');
  const allComponents = useMemo(() => {
    void libraryRevision;
    return getAllComponents();
  }, [libraryRevision]);
  const filteredQuickParts = useMemo(() => {
    const q = partPickerQuery.trim().toLowerCase();
    if (!q) return allComponents;
    return allComponents.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nameTr.toLowerCase().includes(q) ||
        c.mpn.toLowerCase().includes(q) ||
        c.refPrefix.toLowerCase().includes(q) ||
        (c.footprintId ?? '').toLowerCase().includes(q) ||
        (c.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
    );
  }, [allComponents, partPickerQuery]);
  /** What the pressed left button is doing */
  const press = useRef<
    | { mode: 'move'; keys: SchItemKey[]; at: GridPt; cx: number; cy: number; base: ProjectGraph; last: string; clicked: SchItemKey | null; tag: string }
    | { mode: 'box'; from: GridPt; cx: number; cy: number; add: boolean; remove: boolean; dragged: boolean }
    | { mode: 'pin'; cx: number; cy: number; key: SchItemKey; at: GridPt }
    | { mode: 'draw'; cx: number; cy: number }
    | { mode: 'handle'; uuid: string; id: string; cx: number; cy: number; base: ProjectGraph; last: string }
    | { mode: 'outline'; cx: number; cy: number }
    | { mode: 'wire'; uuid: string; part: 'corner' | 'run'; index: number; at: GridPt; cx: number; cy: number; base: ProjectGraph; last: string }
    | { mode: 'path'; part: 'corner' | 'run'; index: number; points: GridPt[]; at: GridPt; finish: boolean; cx: number; cy: number; moved: boolean }
    | null
  >(null);
  const [moving, setMoving] = useState<{ detached: boolean } | null>(null);
  /** Corners of the free block being drawn, and the line drawn with the button held */
  const [outline, setOutline] = useState<GridPt[] | null>(null);
  const [outlineStroke, setOutlineStroke] = useState<GridPt[] | null>(null);
  /** A block that was just drawn gets its title typed right away */
  const [namingBlock, setNamingBlock] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; at: GridPt; raw: GridPt; key: SchItemKey | null } | null>(null);
  const [boxDrag, setBoxDrag] = useState<{ from: GridPt; to: GridPt } | null>(null);
  const [panning, setPanning] = useState<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  /** Corners of the wire being drawn */
  const [wirePts, setWirePts] = useState<GridPt[] | null>(null);
  const wireAtCursor = useRef<GridPt | null>(null);
  const pointerInside = useRef<boolean>(false);
  const [shapeStart, setShapeStart] = useState<{ x: number; y: number } | null>(null);
  const [freehandStroke, setFreehandStroke] = useState<Array<{ x: number; y: number }> | null>(null);
  const [hoverGrid, setHoverGrid] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [selectedWireUuids, setSelectedWireUuids] = useState<string[]>([]);
  const [hoveredWireUuid, setHoveredWireUuid] = useState<string | null>(null);
  const setSelectedWireUuid = useCallback((uuid: string | null) => {
    setSelectedWireUuids(uuid ? [uuid] : []);
  }, []);
  const [selectedAnnotationUuid, setSelectedAnnotationUuid] = useState<string | null>(null);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedWireUuids([]);
    setSelectedAnnotationUuid(null);
    onGroupChange([]);
    setWirePts(null);
    setShapeStart(null);
    setFreehandStroke(null);
    setRenamingSheetId(null);
    press.current = null;
    setMoving(null);
    setBoxDrag(null);
  }, [project.uuid, project.activeSheetId, onGroupChange]);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [selFilterOpen, setSelFilterOpen] = useState<boolean>(false);
  const [selFilter, setSelFilter] = useState({
    symbols: true,
    wires: true,
    labels: true,
    graphics: true,
  });

  const sheets = useMemo(() => getProjectSheets(project), [project]);
  const activeSheet = useMemo(() => getActiveSheet(project), [project]);
  const activeSheetIndex = Math.max(
    0,
    sheets.findIndex((s) => s.id === activeSheet.id)
  );
  const sheetConfig = activeSheet;

  const sheetComponents = useMemo(
    () =>
      project.components.filter(
        (c) => getItemSheetId(c, DEFAULT_SHEET_ID) === activeSheet.id
      ),
    [project.components, activeSheet.id]
  );
  const sheetWires = useMemo(
    () =>
      project.wires.filter(
        (w) => getItemSheetId(w, DEFAULT_SHEET_ID) === activeSheet.id
      ),
    [project.wires, activeSheet.id]
  );
  const sheetAnnotations = useMemo(
    () =>
      (project.annotations ?? []).filter(
        (a) => getItemSheetId(a, DEFAULT_SHEET_ID) === activeSheet.id
      ),
    [project.annotations, activeSheet.id]
  );

  // A named wire that ends in open space joins its net by name, so the name belongs at that end
  const freeWireEnds = useMemo(() => {
    const busy = new Set<string>();
    for (const c of project.components) {
      if (getItemSheetId(c, activeSheet.id) !== activeSheet.id) continue;
      for (const p of getComponentDef(c.definitionId).pins) {
        const w = getComponentPinWorldPos(c, p.dx, p.dy);
        busy.add(`${w.x},${w.y}`);
      }
    }
    const between = (v: number, a: number, b: number) => v >= Math.min(a, b) && v <= Math.max(a, b);
    const onOther = (x: number, y: number, uuid: string) =>
      sheetWires.some(
        (w) =>
          w.uuid !== uuid &&
          w.points.some((q, i) => {
            if (i === 0) return false;
            const a = w.points[i - 1];
            const cross = (y - a.y) * (q.x - a.x) - (x - a.x) * (q.y - a.y);
            return Math.abs(cross) < 1e-6 && between(x, a.x, q.x) && between(y, a.y, q.y);
          })
      );
    const out = new Map<string, { x: number; y: number; dx: number; dy: number }>();
    for (const w of sheetWires) {
      if (w.points.length < 2) continue;
      const n = w.points.length;
      for (const [end, prev] of [[w.points[n - 1], w.points[n - 2]], [w.points[0], w.points[1]]]) {
        if (busy.has(`${end.x},${end.y}`) || onOther(end.x, end.y, w.uuid)) continue;
        out.set(w.uuid, { x: end.x, y: end.y, dx: Math.sign(end.x - prev.x), dy: Math.sign(end.y - prev.y) });
        break;
      }
    }
    return out;
  }, [activeSheet.id, project.components, sheetWires]);

  // Which net every wire and label belongs to, whatever is written on the wire itself
  const { nets, groups } = useMemo(() => traceNets(project), [project]);
  const branches = useMemo(() => wireBranches(project), [project]);
  const netOf = useMemo(() => {
    const m = new Map<string, NetGroup>();
    for (const g of groups) for (const u of [...g.wires, ...g.labels]) m.set(u, g);
    return m;
  }, [groups]);
  const [netEdit, setNetEdit] = useState<{ target: NetRef; name: string; x: number; y: number; branch: boolean } | null>(null);
  /** The net is drawn in more than one place, so a single place can be given another name */
  const isSpread = useCallback(
    (g: NetGroup | undefined) => Boolean(g) && branches.filter((b) => b.wires.some((w) => g!.wires.includes(w.uuid))).length > 1,
    [branches]
  );

  const selectedWires = useMemo(() => {
    const idSet = new Set(selectedWireUuids);
    return sheetWires.filter((w) => idSet.has(w.uuid));
  }, [selectedWireUuids, sheetWires]);

  const selectedWire = selectedWires[0] ?? null;
  const selectedNet = selectedWire ? netOf.get(selectedWire.uuid) : undefined;
  const pickedName = selectedWires.length === 1 ? selectedNet?.name || null : null;
  useEffect(() => {
    onPickNet(pickedName);
    return () => onPickNet(null);
  }, [onPickNet, pickedName]);

  const handleDeleteSelectedWires = useCallback(() => {
    if (selectedWireUuids.length === 0) return;
    selectedWireUuids.forEach((id) => onDeleteWire(id));
    setSelectedWireUuids([]);
  }, [onDeleteWire, selectedWireUuids]);

  const handleDeleteSelectedWireNet = useCallback(() => {
    if (!selectedNet?.name) return;
    const netWires = sheetWires.filter((w) => selectedNet.wires.includes(w.uuid));
    netWires.forEach((w) => onDeleteWire(w.uuid));
    setSelectedWireUuids([]);
  }, [onDeleteWire, selectedNet, sheetWires]);

  // One view on the selection, however it is stored
  const selKeys = useMemo<SchItemKey[]>(
    () =>
      group.length > 0
        ? group
        : [
            ...(selectedUuid ? [`comp:${selectedUuid}` as SchItemKey] : []),
            ...selectedWireUuids.map((u): SchItemKey => `wire:${u}`),
            ...(selectedAnnotationUuid ? [`ann:${selectedAnnotationUuid}` as SchItemKey] : []),
          ],
    [group, selectedAnnotationUuid, selectedUuid, selectedWireUuids]
  );
  const selSet = useMemo(() => new Set(selKeys), [selKeys]);
  if (selectionRef) selectionRef.current = selKeys;
  useEffect(
    () => () => {
      if (selectionRef) selectionRef.current = [];
    },
    [selectionRef]
  );
  const applySelection = useCallback(
    (keys: SchItemKey[]) => {
      const { comps, wires, anns } = splitSchKeys(new Set(keys));
      const mixed = keys.length > 1 && wires.length !== keys.length;
      onSelect(!mixed && comps.length === 1 ? comps[0] : null);
      setSelectedWireUuids(mixed ? [] : wires);
      setSelectedAnnotationUuid(!mixed && anns.length === 1 ? anns[0] : null);
      onGroupChange(mixed ? [...new Set(keys)] : []);
    },
    [onGroupChange, onSelect]
  );
  const groupCount = useMemo(() => {
    const { comps, wires, anns } = splitSchKeys(group);
    const has = (list: Array<{ uuid: string }>, ids: string[]) => ids.filter((u) => list.some((i) => i.uuid === u)).length;
    return { comps: has(sheetComponents, comps), wires: has(sheetWires, wires), anns: has(sheetAnnotations, anns) };
  }, [group, sheetAnnotations, sheetComponents, sheetWires]);

  const selectedAnnotation = useMemo(
    () => sheetAnnotations.find((a) => a.uuid === selectedAnnotationUuid) ?? null,
    [selectedAnnotationUuid, sheetAnnotations]
  );

  const sheetDim = useMemo(
    () => getSheetDimensions(sheetConfig.size, sheetConfig.orientation),
    [sheetConfig.size, sheetConfig.orientation]
  );
  const sheetW = sheetDim.gridCols * GRID_PX;
  const sheetH = sheetDim.gridRows * GRID_PX;

  /** View as the last fit left it; as long as nobody moved it, a resized canvas is fitted again */
  const lastFit = useRef<{ zoom: number; x: number; y: number } | null>(null);
  const fitSheetToViewport = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const availW = Math.max(160, rect.width - 44);
    const availH = Math.max(120, rect.height - 86);
    const fitZoom = Math.min(1.15, Math.max(MIN_ZOOM, Math.min(availW / sheetW, availH / sheetH)));
    const roundedZoom = Number(fitZoom.toFixed(2));
    const offsetX = Math.round((rect.width - sheetW * roundedZoom) / 2);
    const offsetY = Math.round((rect.height - sheetH * roundedZoom) / 2 + 12);
    const next = { x: Math.max(14, offsetX), y: Math.max(38, offsetY) };
    lastFit.current = { zoom: roundedZoom, ...next };
    setZoom(roundedZoom);
    setPan(next);
  }, [sheetH, sheetW]);

  // Fit sheet nicely on initial mount and whenever active sheet or sheet size/orientation changes
  useEffect(() => {
    const id = window.requestAnimationFrame(() => fitSheetToViewport());
    return () => window.cancelAnimationFrame(id);
  }, [fitSheetToViewport, activeSheet.id]);

  // Panels opening, closing or being resized change the canvas: stay fitted, or keep the middle in the middle
  const onCanvasSize = useRef<(dx: number, dy: number) => void>(() => {});
  onCanvasSize.current = (dx, dy) => {
    const fit = lastFit.current;
    if (fit && fit.zoom === zoom && fit.x === pan.x && fit.y === pan.y) fitSheetToViewport();
    else setPan((p) => ({ x: p.x + dx / 2, y: p.y + dy / 2 }));
  };
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let last = svg.getBoundingClientRect();
    const ro = new ResizeObserver(() => {
      const r = svg.getBoundingClientRect();
      if (r.width === last.width && r.height === last.height) return;
      onCanvasSize.current(r.width - last.width, r.height - last.height);
      last = r;
    });
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  // Bring a clicked ERC finding into view, after the sheet change has settled
  useEffect(() => {
    const at = focusIssue?.issue.atGrid;
    if (!at || at.sheetId !== activeSheet.id) return;
    const id = window.setTimeout(() => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const z = 1.3;
      setZoom(z);
      setPan({ x: rect.width / 2 - at.x * GRID_PX * z, y: rect.height / 2 - at.y * GRID_PX * z });
    }, 60);
    return () => window.clearTimeout(id);
  }, [focusIssue, activeSheet.id]);

  /** Zoom while the sheet point under (cx, cy) stays put; without a point the middle of the view does */
  const zoomBy = useCallback(
    (factor: number, client?: { x: number; y: number }) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      if (next === zoom) return;
      const x = client ? client.x - rect.left : rect.width / 2;
      const y = client ? client.y - rect.top : rect.height / 2;
      setZoom(next);
      setPan({ x: x - ((x - pan.x) / zoom) * next, y: y - ((y - pan.y) / zoom) * next });
    },
    [pan, zoom]
  );
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;

  // React listens to the wheel passively, but the page must not scroll or zoom here
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      const d = (e.deltaY || e.deltaX) * unit;
      if (e.shiftKey) setPan((p) => ({ ...p, x: p.x - d }));
      else if (e.ctrlKey || e.metaKey) setPan((p) => ({ ...p, y: p.y - d }));
      else zoomByRef.current(Math.exp(-d * 0.0014), { x: e.clientX, y: e.clientY });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  // Respond to top menu View -> Zoom In / Out / Fit triggers
  useEffect(() => {
    if (!zoomSignal) return;
    if (zoomSignal.action === 'in') {
      zoomByRef.current(1.25);
    } else if (zoomSignal.action === 'out') {
      zoomByRef.current(0.8);
    } else {
      fitSheetToViewport();
    }
  }, [zoomSignal, fitSheetToViewport]);

  // Expose live SVG serializer for File -> Plot / Export SVG
  useEffect(() => {
    if (!svgExportRef) return;
    svgExportRef.current = () => {
      if (!svgRef.current) return null;
      const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.querySelectorAll('[data-screen-only]').forEach((el) => el.remove());
      return new XMLSerializer().serializeToString(clone);
    };
    return () => {
      svgExportRef.current = null;
    };
  }, [svgExportRef]);

  // Cancel active multi-click placement when Esc or tool changes
  useEffect(() => {
    // W pressed over a pin or wire starts right there
    setWirePts(tool === 'wire' && wireAtCursor.current ? [wireAtCursor.current] : null);
    wireAtCursor.current = null;
    setShapeStart(null);
    setOutline(null);
    setOutlineStroke(null);
  }, [tool, activeSheet.id]);

  const commitWire = (points: GridPt[]) => {
    if (points.length >= 2) onAddWire({ uuid: `wire-${Date.now()}`, netName: '', sheetId: activeSheet.id, points });
    setWirePts(null);
  };
  const wireTo = (pts: GridPt[], to: GridPt) => joinWirePath([...pts, ...wirePath(pts[pts.length - 1], to, prefs.wireMode).slice(1)]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el instanceof HTMLInputElement && el.type === 'checkbox' ? '' : el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const erase = e.key === 'Delete' || e.key === 'Backspace';
      if (e.key === 'Escape') {
        const p = press.current;
        if (p?.mode === 'move' || p?.mode === 'handle' || p?.mode === 'wire') onLiveEdit(p.base);
        if (p?.mode === 'path') {
          press.current = null;
          setWirePts(p.points);
          return;
        }
        press.current = null;
        setMoving(null);
        setBoxDrag(null);
        // First Esc ends what is being drawn, the next one returns to the arrow
        if (wirePts || shapeStart || outline || p) {
          setWirePts(null);
          setShapeStart(null);
          setOutline(null);
          setOutlineStroke(null);
          return;
        }
        if (tool === 'select') applySelection([]);
        onChangeTool('select');
      } else if (e.key === 'Home') {
        e.preventDefault();
        fitSheetToViewport();
      } else if (wirePts && e.key === 'Enter') {
        e.preventDefault();
        commitWire(wirePts);
      } else if (outline && e.key === 'Enter') {
        e.preventDefault();
        finishOutline(outline);
      } else if (outline && erase) {
        e.preventDefault();
        setOutline(outline.length > 1 ? outline.slice(0, -1) : null);
      } else if (wirePts && erase) {
        e.preventDefault();
        setWirePts(wirePts.length > 1 ? wirePts.slice(0, -1) : null);
      } else if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.metaKey && pointerInside.current && !wirePts) {
        if (!isConnectionPoint(project, activeSheet.id, hoverGrid)) return;
        if (tool === 'wire') setWirePts([hoverGrid]);
        else wireAtCursor.current = hoverGrid;
      } else if (erase && selectedAnnotationUuid) {
        e.preventDefault();
        onDeleteAnnotation(selectedAnnotationUuid);
        setSelectedAnnotationUuid(null);
      } else if (erase && selectedWireUuids.length > 0 && !selectedUuid) {
        e.preventDefault();
        handleDeleteSelectedWires();
      } else if (selKeys.length > 0 && !e.ctrlKey && !e.metaKey && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        onEdit(
          (p) => ({ ...p, ...moveSchItems(p, selKeys, dx, dy, { tag: Date.now().toString(36) }) }),
          'Taşındı',
          `${selKeys.length} öğe`
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const rcParams = useMemo(() => detectSimpleRcParams(project), [project]);
  const liveFc = useMemo(
    () => (rcParams ? calculateAnalyticalRcFc(rcParams.rOhm, rcParams.cFarad) : null),
    [rcParams]
  );

  // Automatic Altium/KiCad T-Junction dots on active sheet wherever >= 2 wires share a vertex
  const junctionDots = useMemo(() => {
    const counts = new Map<string, { x: number; y: number; count: number; netName: string }>();
    for (const w of sheetWires) {
      const seen = new Set<string>();
      for (const p of w.points) {
        const k = `${p.x},${p.y}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const prev = counts.get(k);
        if (prev) {
          prev.count += 1;
        } else {
          counts.set(k, { x: p.x, y: p.y, count: 1, netName: w.netName });
        }
      }
    }
    return Array.from(counts.values()).filter((v) => v.count >= 2);
  }, [sheetWires]);

  const errorUuids = useMemo(
    () =>
      new Set(
        ercIssues
          .filter((i) => i.severity === 'error' && i.targetUuid)
          .map((i) => i.targetUuid!)
      ),
    [ercIssues]
  );
  const ercErrorCount = ercIssues.filter((i) => i.severity === 'error').length;
  const ercWarningCount = ercIssues.filter((i) => i.severity === 'warning').length;

  const clientToGrid = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const wx = (clientX - rect.left - pan.x) / zoom;
    const wy = (clientY - rect.top - pan.y) / zoom;
    return {
      x: Math.round(wx / GRID_PX),
      y: Math.round(wy / GRID_PX),
    };
  };

  const clientToFloatGrid = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const wx = (clientX - rect.left - pan.x) / zoom;
    const wy = (clientY - rect.top - pan.y) / zoom;
    return {
      x: Number((wx / GRID_PX).toFixed(2)),
      y: Number((wy / GRID_PX).toFixed(2)),
    };
  };

  /** Item under the pointer that the selection filter lets through */
  const keyAt = (target: EventTarget | null): SchItemKey | null => {
    const key = (target as Element | null)?.closest?.('[data-sch-key]')?.getAttribute('data-sch-key') as SchItemKey | null;
    if (!key) return null;
    if (key.startsWith('comp:')) return selFilter.symbols ? key : null;
    if (key.startsWith('wire:')) return selFilter.wires ? key : null;
    const ann = sheetAnnotations.find((a) => `ann:${a.uuid}` === key);
    return ann && (isLabelAnnotation(ann) ? selFilter.labels : selFilter.graphics) ? key : null;
  };

  /** Everything that lies completely inside a block */
  const contentsOf = (a: SchematicAnnotation): SchItemKey[] => {
    const b = shapeBox(a);
    const found = pickSchInBox(project, activeSheet.id, { x: b.x, y: b.y }, { x: b.x2, y: b.y2 }).filter((k) => k !== `ann:${a.uuid}`);
    if (!isFreeBlock(a)) return found;
    return found.filter((k) => {
      const q = schSelectionBox(project, [k]);
      return q !== null && insideShape(a, { x: (q.minX + q.maxX) / 2, y: (q.minY + q.maxY) / 2 });
    });
  };

  /** Corner of the selected wire under the pointer, -1 when there is none */
  const wireCornerAt = (raw: GridPt): number => {
    if (!selectedWire || selKeys.length !== 1) return -1;
    const tol = Math.min(0.4, 8 / (GRID_PX * zoom));
    const last = selectedWire.points.length - 1;
    // An inner corner on a pin holds that pin and is not pulled
    return selectedWire.points.findIndex((q, i) => Math.hypot(q.x - raw.x, q.y - raw.y) <= tol && (i === 0 || i === last || !pinNear(project, activeSheet.id, q, 0.01)));
  };
  /** Something other than this wire is connected at the point */
  const tiedAt = (uuid: string, q: GridPt) => isConnectionPoint({ ...project, wires: project.wires.filter((w) => w.uuid !== uuid) }, activeSheet.id, q);

  const startMove = (picked: SchItemKey[], at: GridPt, cx: number, cy: number, clicked: SchItemKey | null) => {
    const carriers = sheetAnnotations.filter((a) => a.carry && picked.includes(`ann:${a.uuid}`));
    const keys = [...new Set([...picked, ...carriers.flatMap(contentsOf)])];
    press.current = { mode: 'move', keys, at, cx, cy, base: project, last: '0,0,false', clicked, tag: Date.now().toString(36) };
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button > 2) return; // side buttons are undo / redo
    if (e.button !== 0 || tool === 'pan') {
      e.preventDefault();
      setPanning({
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      });
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    const at0 = { cx: e.clientX, cy: e.clientY };

    if (tool === 'free-block') {
      press.current = { mode: 'outline', ...at0 };
      return;
    }

    if (tool === 'freehand') {
      const fpt = clientToFloatGrid(e.clientX, e.clientY);
      setFreehandStroke([fpt]);
      return;
    }

    const pt = clientToGrid(e.clientX, e.clientY);

    if (tool === 'wire') {
      if (!wirePts) {
        setWirePts([pt]);
        press.current = { mode: 'draw', ...at0 };
        return;
      }
      const finish = e.detail >= 2 || isConnectionPoint(project, activeSheet.id, pt);
      // Pressing on what is already drawn can become a pull, so the click waits for the release
      const raw = clientToFloatGrid(e.clientX, e.clientY);
      const tol = Math.min(0.45, 9 / (GRID_PX * zoom));
      const corner = wirePts.findIndex((q, i) => i > 0 && Math.hypot(q.x - raw.x, q.y - raw.y) < tol);
      const run = wirePts.length > 1 ? nearestSegment(wirePts, raw) : null;
      if (e.detail < 2 && (corner > 0 || (run && run.dist < tol * 0.6))) {
        press.current = { mode: 'path', part: corner > 0 ? 'corner' : 'run', index: corner > 0 ? corner : run!.index, points: wirePts, at: pt, finish, ...at0, moved: false };
        return;
      }
      const next = wireTo(wirePts, pt);
      if (finish) commitWire(next);
      else setWirePts(next);
      return;
    }

    if (tool === 'delete') {
      const key = keyAt(e.target);
      if (!key) return;
      const { comps, wires, anns } = splitSchKeys([key]);
      comps.forEach(onDeleteComponent);
      wires.forEach(onDeleteWire);
      anns.forEach(onDeleteAnnotation);
      setHoveredWireUuid(null);
      return;
    }

    if (tool === 'select') {
      const grip = (e.target as Element | null)?.closest?.('[data-handle]')?.getAttribute('data-handle');
      if (grip && selectedAnnotation) {
        press.current = { mode: 'handle', uuid: selectedAnnotation.uuid, id: grip, ...at0, base: project, last: '' };
        return;
      }
      const corner = wireCornerAt(clientToFloatGrid(e.clientX, e.clientY));
      if (corner >= 0 && selectedWire && e.detail < 2 && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        press.current = { mode: 'wire', uuid: selectedWire.uuid, part: 'corner', index: corner, at: pt, ...at0, base: project, last: '' };
        return;
      }
      const key = keyAt(e.target);
      const raw = clientToFloatGrid(e.clientX, e.clientY);
      if (key && e.shiftKey) {
        applySelection(selSet.has(key) ? selKeys.filter((k) => k !== key) : [...selKeys, key]);
        return;
      }
      if (!key) {
        press.current = { mode: 'box', from: raw, ...at0, add: e.shiftKey, remove: e.ctrlKey || e.metaKey, dragged: false };
        return;
      }
      const many = selSet.has(key) && selKeys.length > 1;
      const pin = !many && key.startsWith('comp:') && !e.ctrlKey && !e.metaKey
        ? pinNear(project, activeSheet.id, raw, Math.min(0.32, 9 / (GRID_PX * zoom)))
        : null;
      if (!many) applySelection([key]);
      const wire = !many && !e.ctrlKey && !e.metaKey ? sheetWires.find((w) => key === `wire:${w.uuid}`) : undefined;
      // A wire is pulled into shape: the run under the pointer slides, its corners and branches follow
      if (wire && wire.points.length >= 2 && wire.points.some((q, i) => (i === 0 || i === wire.points.length - 1 || wire.points.length > 2) && (wire.points.length > 2 || tiedAt(wire.uuid, q)))) {
        press.current = { mode: 'wire', uuid: wire.uuid, part: 'run', index: nearestSegment(wire.points, raw).index, at: pt, ...at0, base: project, last: '' };
        return;
      }
      // Dragging away from a pin draws a wire, no tool change needed
      if (pin) press.current = { mode: 'pin', ...at0, key, at: pin };
      else startMove(many ? selKeys : [key], pt, e.clientX, e.clientY, many ? key : null);
      return;
    }

    // Single-click KiCad placement tools (No-Connect, Junction, Labels, Text, TextBox)
    if (
      tool === 'no-connect' ||
      tool === 'junction' ||
      tool === 'net-label' ||
      tool === 'global-label' ||
      tool === 'text' ||
      tool === 'textbox'
    ) {
      const uuid = `ann-${tool}-${Date.now()}`;
      const defaultText =
        tool === 'net-label'
          ? 'SIG_1'
          : tool === 'global-label'
          ? 'VOUT'
          : tool === 'text'
          ? lang !== 'tr'
            ? 'Engineering Note'
            : 'Teknik Not'
          : tool === 'textbox'
          ? lang !== 'tr'
            ? 'Block Notes'
            : 'Blok Açıklaması'
          : undefined;
      onAddAnnotation({
        uuid,
        type: tool,
        sheetId: activeSheet.id,
        x: pt.x,
        y: pt.y,
        x2: tool === 'textbox' ? pt.x + 6 : undefined,
        y2: tool === 'textbox' ? pt.y + 3 : undefined,
        text: defaultText,
      });
      if (tool !== 'no-connect' && tool !== 'junction') {
        setSelectedAnnotationUuid(uuid);
        setSelectedWireUuid(null);
        onSelect(null);
        onChangeTool('select');
      }
      return;
    }

    // Graphic, bus, section-box and sheet-block tools: drag, or click twice
    if (isShapeTool(tool)) {
      if (shapeStart) finishShape(pt);
      else {
        setShapeStart(pt);
        press.current = { mode: 'draw', ...at0 };
      }
    }
  };

  const finishShape = (pt: GridPt) => {
    if (!shapeStart || !isShapeTool(tool)) return;
    if (pt.x !== shapeStart.x || pt.y !== shapeStart.y) {
      const uuid = `ann-${tool}-${Date.now()}`;
      if (tool === 'bus') {
        const mid = { x: pt.x, y: shapeStart.y };
        onAddAnnotation({
          uuid,
          type: 'bus',
          sheetId: activeSheet.id,
          x: shapeStart.x,
          y: shapeStart.y,
          points:
            mid.x === shapeStart.x && mid.y === shapeStart.y
              ? [shapeStart, pt]
              : [shapeStart, mid, pt],
          text: 'DATA[0..7]',
        });
      } else if (tool === 'section-box') {
        onAddAnnotation({
          uuid,
          type: 'section-box',
          sheetId: activeSheet.id,
          x: shapeStart.x,
          y: shapeStart.y,
          x2: pt.x,
          y2: pt.y,
          text: lang !== 'tr' ? 'CIRCUIT BLOCK' : 'DEVRE BLOĞU',
          color: '#3B82F6',
        });
        setNamingBlock(uuid);
        onChangeTool('select');
      } else if (tool === 'sheet-block') {
        const otherSheet = sheets.find((s) => s.id !== activeSheet.id) ?? activeSheet;
        onAddAnnotation({
          uuid,
          type: 'sheet-block',
          sheetId: activeSheet.id,
          x: shapeStart.x,
          y: shapeStart.y,
          x2: pt.x,
          y2: pt.y,
          text: otherSheet.name,
          targetSheetId: otherSheet.id,
          color: '#20B1C8',
        });
        onChangeTool('select');
      } else {
        onAddAnnotation({
          uuid,
          type: tool,
          sheetId: activeSheet.id,
          x: shapeStart.x,
          y: shapeStart.y,
          x2: pt.x,
          y2: pt.y,
        });
      }
      setSelectedAnnotationUuid(uuid);
      setSelectedWireUuid(null);
      onSelect(null);
    }
    setShapeStart(null);
  };

  const finishOutline = (points: GridPt[] | null) => {
    setOutline(null);
    setOutlineStroke(null);
    const pts = points && cleanOutline(points);
    if (!pts) return;
    const uuid = `ann-free-block-${Date.now()}`;
    onAddAnnotation(freeBlock(uuid, activeSheet.id, pts, lang !== 'tr' ? 'CIRCUIT BLOCK' : 'DEVRE BLOĞU'));
    onChangeTool('select');
    applySelection([`ann:${uuid}`]);
    setNamingBlock(uuid);
  };
  const changeAnnotation = (next: SchematicAnnotation, what: string) =>
    onEdit((p) => ({ ...p, annotations: p.annotations?.map((a) => (a.uuid === next.uuid ? next : a)) }), 'Blok Düzenlendi', `${next.text ?? next.type}: ${what}`);

  const showNetNames = prefs.showNetNames !== false;
  /** Automatic names are drawn quietly, so that names somebody gave stand out */
  const nameStyle = (net: NetGroup | undefined, strong: boolean, highlighted: boolean) => ({
    // Grows while the sheet is zoomed out, as far as the pin spacing allows
    fontSize: Math.min(16, Math.max(10, 9 / zoom)),
    fontWeight: strong ? 700 : 500,
    fontStyle: net?.auto ? ('italic' as const) : undefined,
    fontFamily: 'JetBrains Mono, monospace',
    fill: highlighted ? '#FBBF24' : net?.ground || net?.auto ? '#94A3B8' : '#20B1C8',
  });
  /** One name for every place a net is drawn, on its longest horizontal run if it has one */
  const wireNameAt = useMemo(() => {
    const out = new Map<string, { x: number; y: number; upright: boolean }>();
    for (const b of branches) {
      if (b.sheetId !== activeSheet.id || b.hasPort || b.labels.length > 0 || b.wires.some((w) => freeWireEnds.has(w.uuid))) continue;
      let best: { uuid: string; x: number; y: number; upright: boolean; score: number } | null = null;
      for (const w of b.wires) {
        for (let i = 1; i < w.points.length; i++) {
          const [p, q] = [w.points[i - 1], w.points[i]];
          const upright = Math.abs(q.y - p.y) > Math.abs(q.x - p.x);
          const score = Math.hypot(q.x - p.x, q.y - p.y) + (upright ? 0 : 1000);
          if (best && score <= best.score) continue;
          // Off the middle when a vertical wire would run through the name
          const half = 0.3 * ((netOf.get(w.uuid)?.name.length ?? 4) * 0.5) + 0.3;
          const clear = (x: number) =>
            !sheetWires.some((o) =>
              o.points.some((b1, k) => {
                const a1 = o.points[k - 1];
                return a1 && Math.abs(a1.x - b1.x) < 0.01 && Math.abs(a1.x - x) < half && Math.min(a1.y, b1.y) < p.y - 0.01 && Math.max(a1.y, b1.y) > p.y - 1;
              })
            );
          const f = upright ? 0.5 : ([0.5, 0.3, 0.7, 0.18, 0.82].find((k) => clear(p.x + (q.x - p.x) * k)) ?? 0.5);
          best = { uuid: w.uuid, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, upright, score };
        }
      }
      if (best) out.set(best.uuid, best);
    }
    return out;
  }, [activeSheet.id, branches, freeWireEnds, netOf, sheetWires]);

  const formatCoordInUnit = (gridVal: number): string => {
    const mm = gridVal * prefs.gridStepMm;
    if (prefs.unit === 'mil') return `${(mm / 0.0254).toFixed(0)} mil`;
    if (prefs.unit === 'in') return `${(mm / 25.4).toFixed(3)} in`;
    return `${mm.toFixed(2)} mm`;
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (freehandStroke) {
      const fpt = clientToFloatGrid(e.clientX, e.clientY);
      const last = freehandStroke[freehandStroke.length - 1];
      if (!last || Math.hypot(fpt.x - last.x, fpt.y - last.y) >= 0.18) {
        setFreehandStroke((prev) => (prev ? [...prev, fpt] : [fpt]));
      }
      return;
    }

    const pt = clientToGrid(e.clientX, e.clientY);
    setHoverGrid(pt);
    const orientLbl =
      sheetConfig.orientation === 'landscape' ? t(lang, 'sch.landscape') : t(lang, 'sch.portrait');
    onCursorMove(
      `${lang !== 'tr' ? 'Sheet' : 'Sayfa'} ${activeSheetIndex + 1}/${sheets.length}: ${activeSheet.name} (${sheetConfig.size} ${orientLbl}) · (${formatCoordInUnit(pt.x)}, ${formatCoordInUnit(pt.y)}) · ${
        moving
          ? e.ctrlKey || e.metaKey
            ? lang !== 'tr'
              ? 'Mode: Ctrl (Detached)'
              : 'Mod: Ctrl (Yollar Ayrıldı)'
            : lang !== 'tr'
            ? 'Mode: Rubber-Band Connected Drag'
            : 'Mod: Bağlı Sürükleme (Hatlar Uzatılıyor)'
          : `${lang !== 'tr' ? 'Grid' : 'Izgara'}: ${prefs.gridStepMm} mm (${prefs.unit})`
      }`
    );

    if (panning) {
      setPan({
        x: panning.origX + (e.clientX - panning.startX),
        y: panning.origY + (e.clientY - panning.startY),
      });
      return;
    }

    const p = press.current;
    if (!p) return;
    const far = Math.hypot(e.clientX - p.cx, e.clientY - p.cy) > DRAG_PX;
    if (p.mode === 'box') {
      if (!far && !p.dragged) return;
      p.dragged = true;
      setBoxDrag({ from: p.from, to: clientToFloatGrid(e.clientX, e.clientY) });
    } else if (p.mode === 'pin') {
      if (!far) return;
      applySelection([]);
      setWirePts([p.at]);
      press.current = { mode: 'draw', cx: p.cx, cy: p.cy };
    } else if (p.mode === 'outline') {
      if (!far && !outlineStroke) return;
      const fpt = clientToFloatGrid(e.clientX, e.clientY);
      const line = outlineStroke ?? [clientToFloatGrid(p.cx, p.cy)];
      const end = line[line.length - 1];
      if (!outline && Math.hypot(fpt.x - end.x, fpt.y - end.y) >= 0.2) setOutlineStroke([...line, fpt]);
    } else if (p.mode === 'handle') {
      if (!far && !p.last) return;
      const now = `${pt.x},${pt.y}`;
      if (now === p.last) return;
      p.last = now;
      setMoving({ detached: false });
      const { components, wires, annotations } = p.base;
      onLiveEdit({ components, wires, annotations: annotations?.map((a) => (a.uuid === p.uuid ? dragShapeHandle(a, p.id, pt) : a)) });
    } else if (p.mode === 'wire') {
      if (!far && !p.last) return;
      const now = `${pt.x},${pt.y}`;
      if (now === p.last) return;
      p.last = now;
      setMoving({ detached: false });
      onLiveEdit(p.part === 'run' ? dragWireSegment(p.base, p.uuid, p.index, pt.x - p.at.x, pt.y - p.at.y, Date.now().toString(36)) : dragWireCorner(p.base, p.uuid, p.index, pt));
    } else if (p.mode === 'path') {
      if (!far && !p.moved) return;
      p.moved = true;
      const legs = prefs.wireMode === 'free' ? 'free' : prefs.wireMode === '45-deg' ? '45' : 'ortho';
      const next = p.part === 'corner' ? pullPoint(p.points, p.index, pt, legs) : pullSegment(p.points, p.index, pt, legs);
      if (next.every((q) => Number.isInteger(q.x) && Number.isInteger(q.y))) setWirePts(joinWirePath(next));
    } else if (p.mode === 'move') {
      if (!far && p.last === '0,0,false') return;
      const detach = e.ctrlKey || e.metaKey;
      // The group stays on the sheet
      const { comps } = splitSchKeys(p.keys);
      const inSet = new Set(comps);
      const origins = p.base.components.filter((c) => inSet.has(c.uuid));
      const b = origins.length > 0 ? null : schSelectionBox(p.base, p.keys);
      const [x0, x1, y0, y1, m] = b
        ? [b.minX, b.maxX, b.minY, b.maxY, 0]
        : [Math.min(...origins.map((c) => c.x)), Math.max(...origins.map((c) => c.x)), Math.min(...origins.map((c) => c.y)), Math.max(...origins.map((c) => c.y)), 2];
      const clamp = (d: number, lo: number, hi: number, size: number) =>
        Math.round(Math.max(Math.min(0, m - lo), Math.min(Math.max(0, size - m - hi), d)));
      const dx = clamp(pt.x - p.at.x, x0, x1, sheetDim.gridCols);
      const dy = clamp(pt.y - p.at.y, y0, y1, sheetDim.gridRows);
      const now = `${dx},${dy},${detach}`;
      if (now === p.last) return;
      p.last = now;
      setMoving({ detached: detach });
      onLiveEdit(moveSchItems(p.base, p.keys, dx, dy, { detach, tag: p.tag }));
    }
  };

  const handleSvgMouseUp = (e: { clientX: number; clientY: number }) => {
    if (freehandStroke && freehandStroke.length >= 2) {
      const uuid = `ann-freehand-${Date.now()}`;
      onAddAnnotation({
        uuid,
        type: 'freehand',
        sheetId: activeSheet.id,
        x: freehandStroke[0].x,
        y: freehandStroke[0].y,
        points: freehandStroke,
        color: '#3B82F6',
      });
      applySelection([`ann:${uuid}`]);
    }
    setFreehandStroke(null);
    if (panning && 'button' in e && e.button === 2 && Math.hypot(e.clientX - panning.startX, e.clientY - panning.startY) <= DRAG_PX) openMenu(e as unknown as React.MouseEvent);
    setPanning(null);

    const p = press.current;
    press.current = null;
    setMoving(null);
    setBoxDrag(null);
    if (!p) return;
    if (p.mode === 'handle') {
      if (p.last) onCommitDragSnapshot(p.base);
    } else if (p.mode === 'wire') {
      if (!p.last) return;
      onCommitDragSnapshot(p.base);
      const joined = joinedNets(p.base, project);
      if (joined.length) onNotify?.(lang !== 'tr' ? `This connected ${joined[0].join(' and ')} (Ctrl+Z undoes it)` : `Bu taşıma ${joined[0].join(' ile ')} ağlarını birleştirdi (Ctrl+Z geri alır)`);
    } else if (p.mode === 'path') {
      if (p.moved) return;
      const next = wireTo(p.points, p.at);
      if (p.finish) commitWire(next);
      else setWirePts(next);
    } else if (p.mode === 'outline') {
      if (outlineStroke) finishOutline(outlineFromStroke(outlineStroke));
      else {
        const pt = clientToGrid(e.clientX, e.clientY);
        const first = outline?.[0];
        if (outline && first && outline.length >= 3 && Math.hypot(pt.x - first.x, pt.y - first.y) < 0.5) finishOutline(outline);
        else if (!outline || pt.x !== outline[outline.length - 1].x || pt.y !== outline[outline.length - 1].y) setOutline([...(outline ?? []), pt]);
        else if (outline.length >= 3) finishOutline(outline); // the same corner twice: double click
      }
    } else if (p.mode === 'move') {
      if (p.last.startsWith('0,0,')) {
        if (p.last !== '0,0,false') onLiveEdit(p.base);
        if (p.clicked) applySelection([p.clicked]);
      } else {
        onCommitDragSnapshot(p.base);
      }
    } else if (p.mode === 'box') {
      if (!p.dragged) {
        if (p.add || p.remove) return;
        // A click on free space inside a block takes the block, the innermost one first
        const inside = selFilter.graphics
          ? sheetAnnotations
              .filter((a) => isBlock(a) && insideShape(a, p.from))
              .sort((a, b) => {
                const [q, w] = [shapeBox(a), shapeBox(b)];
                return (q.x2 - q.x) * (q.y2 - q.y) - (w.x2 - w.x) * (w.y2 - w.y);
              })[0]
          : undefined;
        applySelection(inside ? [`ann:${inside.uuid}`] : []);
        return;
      }
      const found = pickSchInBox(project, activeSheet.id, p.from, clientToFloatGrid(e.clientX, e.clientY), selFilter);
      const hit = new Set(found);
      applySelection(p.remove ? selKeys.filter((k) => !hit.has(k)) : p.add ? [...new Set([...selKeys, ...found])] : found);
    } else if (p.mode === 'draw' && Math.hypot(e.clientX - p.cx, e.clientY - p.cy) > DRAG_PX) {
      // Pressed, dragged and released: that was the whole wire or shape
      const pt = clientToGrid(e.clientX, e.clientY);
      if (wirePts) commitWire(wireTo(wirePts, pt));
      else finishShape(pt);
    }
  };

  // A button released outside the sheet ends the drag as well
  const releaseRef = useRef(handleSvgMouseUp);
  releaseRef.current = handleSvgMouseUp;
  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      if (!(e.target instanceof Node && svgRef.current?.contains(e.target))) releaseRef.current(e);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  const deleteGroup = () => {
    onEdit((p) => deleteSchItems(p, group), 'Seçim Silindi', `${group.length} öğe`);
    applySelection([]);
  };
  const rotateGroup = () => onEdit((p) => rotateSchItems90(p, group), 'Seçim Döndürüldü', `${group.length} öğe 90°`);

  const openMenu = (e: React.MouseEvent) => {
    if (tool !== 'select' && tool !== 'pan') {
      // While something is being drawn the right button steps back like Esc
      if (wirePts || shapeStart || outline) {
        setWirePts(null);
        setShapeStart(null);
        setOutline(null);
      } else onChangeTool('select');
      return;
    }
    const key = keyAt(e.target);
    if (key && !selSet.has(key)) applySelection([key]);
    if (!key) applySelection([]);
    setMenu({ x: e.clientX, y: e.clientY, at: clientToGrid(e.clientX, e.clientY), raw: clientToFloatGrid(e.clientX, e.clientY), key });
  };

  const menuItems = (m: NonNullable<typeof menu>): { title?: string; items: ContextItem[] } => {
    const L = (tr: string, en: string) => (lang !== 'tr' ? en : tr);
    const items: ContextItem[] = [];
    const comps = splitSchKeys(selKeys).comps;
    if (!m.key) {
      return {
        items: [
          { id: 'symbol', label: L('Sembol yerleştir', 'Place symbol'), shortcut: 'A', onClick: () => onCommand?.('place-symbol') },
          { id: 'wire', label: L('Kablo çiz', 'Draw wire'), shortcut: 'W', onClick: () => onChangeTool('wire') },
          { id: 'label', label: L('Ağ etiketi', 'Net label'), shortcut: 'L', onClick: () => onChangeTool('net-label') },
          { id: 'global', label: L('Küresel etiket', 'Global label'), shortcut: 'Ctrl+L', onClick: () => onChangeTool('global-label') },
          { id: 'noconnect', label: L('Bağlantısız işareti', 'No-connect flag'), shortcut: 'Q', onClick: () => onChangeTool('no-connect') },
          { id: 'block', label: L('Serbest blok çiz', 'Draw free block'), onClick: () => onChangeTool('free-block') },
          { id: 'text', label: L('Metin', 'Text'), shortcut: 'T', onClick: () => onChangeTool('text') },
          null,
          { id: 'paste', label: L('Yapıştır', 'Paste'), shortcut: 'Ctrl+V', onClick: () => onCommand?.('paste') },
          { id: 'select-all', label: L('Tümünü seç', 'Select all'), shortcut: 'Ctrl+A', onClick: () => onCommand?.('select-all') },
          { id: 'fit', label: L('Sayfayı ekrana sığdır', 'Fit sheet'), shortcut: 'Home', onClick: fitSheetToViewport },
        ],
      };
    }
    const wire = selKeys.length === 1 ? sheetWires.find((w) => selKeys[0] === `wire:${w.uuid}`) : undefined;
    const net = wire ? netOf.get(wire.uuid) : undefined;
    if (wire) {
      const near = Math.min(0.5, 10 / (GRID_PX * zoom));
      const corner = wire.points.findIndex((q, i) => i > 0 && i < wire.points.length - 1 && Math.hypot(q.x - m.raw.x, q.y - m.raw.y) <= near);
      const put = (points: GridPt[], what: string) => onEdit((p) => ({ ...p, wires: p.wires.map((w) => (w.uuid === wire.uuid ? { ...w, points } : w)) }), 'Kablo Düzenlendi', what);
      const on = nearestSegment(wire.points, m.at);
      items.push(
        ...(corner > 0 ? [{ id: 'corner-remove', label: L('Köşeyi sil', 'Remove corner'), onClick: () => put(joinWirePath([...wire.points.slice(0, corner), ...wirePath(wire.points[corner - 1], wire.points[corner + 1], prefs.wireMode).slice(1, -1), ...wire.points.slice(corner + 1)]), 'köşe silindi') }] : []),
        {
          id: 'split',
          label: L('Kabloyu burada böl', 'Split wire here'),
          disabled: !Number.isInteger(on.at.x) || !Number.isInteger(on.at.y) || [wire.points[0], wire.points[wire.points.length - 1]].some((q) => q.x === on.at.x && q.y === on.at.y),
          onClick: () =>
            onEdit(
              (p) => ({ ...p, wires: p.wires.flatMap((w) => (w.uuid === wire.uuid ? [{ ...w, points: joinWirePath([...w.points.slice(0, on.index + 1), on.at]) }, { ...w, uuid: `wire-${Date.now()}`, points: joinWirePath([on.at, ...w.points.slice(on.index + 1)]) }] : [w])) }),
              'Kablo Bölündü',
              net?.name ?? ''
            ),
        },
        { id: 'highlight', label: L('Ağı vurgula', 'Highlight net'), disabled: !net?.name, onClick: () => onHighlightNet?.(net?.name ?? null) },
        { id: 'rename', label: L('Ağ adını değiştir', 'Rename net'), disabled: !net, onClick: () => onShowProperties() },
        null
      );
    }
    if (comps.length === 1 && selKeys.length === 1) {
      items.push(
        { id: 'rotate', label: L('90° döndür', 'Rotate 90°'), shortcut: 'R', onClick: () => onCommand?.('rotate') },
        { id: 'mirror', label: L('Yatay yansıt', 'Mirror'), shortcut: 'X', onClick: () => onCommand?.('mirror') },
        { id: 'to-pcb', label: L("PCB'de göster", 'Show on board'), onClick: () => onCommand?.('cross-probe') },
        null
      );
    } else if (selKeys.length > 1) {
      items.push({ id: 'rotate', label: L('Grubu 90° döndür', 'Rotate group 90°'), shortcut: 'R', onClick: rotateGroup });
      if (comps.length > 1) {
        const align = (mode: Parameters<typeof alignSchItems>[2], what: string) => () => onEdit((p) => ({ ...p, ...alignSchItems(p, selKeys, mode) }), 'Semboller Hizalandı', what);
        items.push(
          null,
          { id: 'align-left', label: L('Sola hizala', 'Align left'), onClick: align('left', 'sol') },
          { id: 'align-right', label: L('Sağa hizala', 'Align right'), onClick: align('right', 'sağ') },
          { id: 'align-top', label: L('Üste hizala', 'Align top'), onClick: align('top', 'üst') },
          { id: 'align-bottom', label: L('Alta hizala', 'Align bottom'), onClick: align('bottom', 'alt') },
          { id: 'spread-h', label: L('Yatay eşit dağıt', 'Distribute horizontally'), disabled: comps.length < 3, onClick: align('spread-h', 'yatay') },
          { id: 'spread-v', label: L('Dikey eşit dağıt', 'Distribute vertically'), disabled: comps.length < 3, onClick: align('spread-v', 'dikey') }
        );
      }
      items.push(null);
    }
    const block = selectedAnnotation && isBlock(selectedAnnotation) ? selectedAnnotation : null;
    if (block) {
      items.push(
        { id: 'contents', label: L('İçindekileri seç', 'Select the contents'), onClick: () => applySelection(contentsOf(block)) },
        ...(block.type === 'sheet-block' && block.targetSheetId ? [{ id: 'open-sheet', label: L('Sayfayı aç', 'Open sheet'), onClick: () => onSelectSheet(block.targetSheetId!) }] : []),
        null
      );
    }
    items.push(
      { id: 'cut', label: L('Kes', 'Cut'), shortcut: 'Ctrl+X', onClick: () => onCommand?.('cut') },
      { id: 'copy', label: L('Kopyala', 'Copy'), shortcut: 'Ctrl+C', onClick: () => onCommand?.('copy') },
      { id: 'duplicate', label: L('Çoğalt', 'Duplicate'), shortcut: 'Ctrl+D', onClick: () => onCommand?.('duplicate') },
      null,
      { id: 'properties', label: L('Özellikler', 'Properties'), onClick: onShowProperties },
      { id: 'delete', label: L('Sil', 'Delete'), shortcut: 'Del', danger: true, onClick: () => { onEdit((p) => deleteSchItems(p, selKeys), 'Seçim Silindi', `${selKeys.length} öğe`); applySelection([]); } }
    );
    const comp = comps.length === 1 && selKeys.length === 1 ? project.components.find((c) => c.uuid === comps[0]) : undefined;
    return { title: comp ? `${comp.refdes} · ${comp.value}` : wire ? L('Kablo', 'Wire') + (net?.name ? ` · ${net.name}` : '') : selKeys.length > 1 ? L(`${selKeys.length} öğe`, `${selKeys.length} items`) : (selectedAnnotation?.text ?? undefined), items };
  };

  // Below 7 px the dots would run together, so only every fifth is drawn
  const gridCell = GRID_PX * zoom * (GRID_PX * zoom < 7 ? 5 : 1);
  const physicalCount = sheetComponents.filter((c) => c.role === 'physical').length;
  const simOnlyCount = sheetComponents.filter((c) => c.role === 'simulation-only').length;

  // ISO Title Block coordinates (inside inner border at bottom-right)
  const tbW = 264;
  const tbH = 78;
  const tbX = sheetW - SHEET_MARGIN_PX - tbW;
  const tbY = sheetH - SHEET_MARGIN_PX - tbH;

  // KiCad 10 S-09: Non-connected orthogonal wire crossing hop-over arcs
  const wireHopOvers = useMemo(() => {
    if (prefs.showHopOver === false) return [];
    const juncSet = new Set(junctionDots.map((j) => `${j.x},${j.y}`));
    const hSegs: Array<{ y: number; x1: number; x2: number; net: string; wireUuid: string }> = [];
    const vSegs: Array<{ x: number; y1: number; y2: number; net: string; wireUuid: string }> = [];

    for (const w of sheetWires) {
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1];
        const b = w.points[i];
        if (a.y === b.y && a.x !== b.x) {
          hSegs.push({
            y: a.y,
            x1: Math.min(a.x, b.x),
            x2: Math.max(a.x, b.x),
            net: w.netName || w.uuid,
            wireUuid: w.uuid,
          });
        } else if (a.x === b.x && a.y !== b.y) {
          vSegs.push({
            x: a.x,
            y1: Math.min(a.y, b.y),
            y2: Math.max(a.y, b.y),
            net: w.netName || w.uuid,
            wireUuid: w.uuid,
          });
        }
      }
    }

    const hops: Array<{ x: number; y: number; net: string }> = [];
    const seen = new Set<string>();
    for (const h of hSegs) {
      for (const v of vSegs) {
        if (h.wireUuid === v.wireUuid || h.net === v.net) continue;
        if (v.x > h.x1 && v.x < h.x2 && h.y > v.y1 && h.y < v.y2) {
          const key = `${v.x},${h.y}`;
          if (!juncSet.has(key) && !seen.has(key)) {
            seen.add(key);
            hops.push({ x: v.x, y: h.y, net: h.net });
          }
        }
      }
    }
    return hops;
  }, [junctionDots, prefs.showHopOver, sheetWires]);

  return (
    <div className="flex flex-col h-full w-full bg-[var(--bg-canvas)] select-none">
      {/* Contextual Studio Toolbar */}
      {bars.tools && (
      <ToolbarRow label={lang === 'tr' ? 'Şematik araçları' : 'Schematic tools'} tr={lang === 'tr'} className="border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        <ToolGroup>
          <div className="flex items-center gap-0.5 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                onChangeTool('select');
                setWirePts(null);
              }}
              aria-label={t(lang, 'sch.select')}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'select'
                  ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              {t(lang, 'sch.select')}
            </button>
            <button
              type="button"
              onClick={() => onChangeTool('wire')}
              aria-label={t(lang, 'sch.wire')}
              title={`${t(lang, 'sch.wire')} (W)`}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'wire'
                  ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Waypoints className="w-3.5 h-3.5" />
              {t(lang, 'sch.wire')}
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeTool('pan');
                setWirePts(null);
              }}
              aria-label={t(lang, 'sch.pan')}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'pan'
                  ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              {t(lang, 'sch.pan')}
            </button>
          </div>

          {/* Quick Section Grouping & Freehand Divider Buttons */}
          <div className="flex items-center gap-0.5 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)]">
            <button
              type="button"
              data-testid="sch-tool-section-box"
              onClick={() => onChangeTool('section-box')}
              aria-label={t(lang, 'sch.sectionBox')}
              title={t(lang, 'sch.sectionBox')}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'section-box'
                  ? 'bg-[#3B82F6]/25 text-[#60A5FA]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <SquareDashed className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="sch-tool-free-block"
              onClick={() => onChangeTool('free-block')}
              aria-label={lang !== 'tr' ? 'Free Block' : 'Serbest Blok'}
              title={lang !== 'tr' ? 'Free Block' : 'Serbest Blok'}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'free-block' ? 'bg-[#3B82F6]/25 text-[#60A5FA]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Pentagon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="sch-tool-freehand"
              onClick={() => onChangeTool('freehand')}
              aria-label={t(lang, 'sch.freehand')}
              title={t(lang, 'sch.freehand')}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'freehand'
                  ? 'bg-[#3B82F6]/25 text-[#60A5FA]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="sch-tool-sheet-block"
              onClick={() => onChangeTool('sheet-block')}
              aria-label={t(lang, 'sch.sheetBlock')}
              title={t(lang, 'sch.sheetBlock')}
              className={`flex items-center gap-1 px-1.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tool === 'sheet-block'
                  ? 'bg-[#E6A444]/20 text-[#E6A444]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="h-4 w-px bg-[var(--border-hairline)] mx-0.5" aria-hidden="true" />

        </ToolGroup>
        <ToolGroup>
          {/* Quick Add Components + Full Library Popover */}
          <div className="relative flex items-center gap-1">
            {[
              { id: 'resistor', label: '+R' },
              { id: 'capacitor', label: '+C' },
              { id: 'inductor', label: '+L' },
              { id: 'vcc_3v3', label: '+3V3' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`sch-quick-${item.id}`}
                onClick={() => onAddComponent(item.id)}
                className="px-1.5 py-1 text-[11px] font-mono font-medium rounded border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#E6A444]/60 transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              data-testid="sch-add-part-menu-btn"
              onClick={() => setPartPickerOpen((o) => !o)}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                partPickerOpen
                  ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]'
                  : 'border-[#20B1C8]/45 bg-[#20B1C8]/10 text-[#20B1C8] hover:bg-[#20B1C8]/20'
              }`}
            >
              <Plus className="w-3 h-3" />
              {lang !== 'tr' ? 'Parts' : 'Parça'}
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          <span className="h-4 w-px bg-[var(--border-hairline)] mx-0.5" aria-hidden="true" />

        </ToolGroup>
        <ToolGroup>
          {/* Selected Actions */}
          <button
            type="button"
            disabled={!selectedUuid && group.length === 0}
            onClick={() => {
              if (group.length > 0) rotateGroup();
              else if (selectedUuid) onRotateComponent(selectedUuid);
            }}
            aria-label="Seçili Elemanı 90 Derece Döndür"
            title="Döndür (R)"
            className="flex items-center gap-1 px-1.5 py-1 text-xs font-medium rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!selectedUuid}
            onClick={() => selectedUuid && onMirrorComponent(selectedUuid)}
            aria-label="Seçili Elemanı Yatay Yansıt"
            title="Yansıt (X)"
            className="flex items-center gap-1 px-1.5 py-1 text-xs font-medium rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="sch-delete-selected-btn"
            disabled={selKeys.length === 0}
            onClick={() => {
              if (group.length > 0) deleteGroup();
              else if (selectedUuid) onDeleteComponent(selectedUuid);
              else if (selectedWireUuids.length > 0) {
                handleDeleteSelectedWires();
              } else if (selectedAnnotationUuid) {
                onDeleteAnnotation(selectedAnnotationUuid);
                setSelectedAnnotationUuid(null);
              }
            }}
            aria-label="Seçili Öğeyi Sil"
            title={
              selectedWireUuids.length > 0
                ? lang !== 'tr'
                  ? `Delete Selected Wire (${selectedWireUuids.length})`
                  : `Seçili Yolu Sil (${selectedWireUuids.length})`
                : lang !== 'tr'
                ? 'Delete Selected (Delete)'
                : 'Seçili Öğeyi Sil (Delete)'
            }
            className={`flex items-center gap-1 px-1.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              selectedWireUuids.length > 0
                ? 'border border-rose-500/50 bg-rose-500/12 text-rose-400 hover:bg-rose-500/20'
                : 'text-rose-400 hover:bg-rose-500/15 disabled:opacity-40'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {selectedWireUuids.length > 0 && (
              <span>
                {lang !== 'tr'
                  ? `Delete Wire${selectedWireUuids.length > 1 ? ` (${selectedWireUuids.length})` : ''}`
                  : `Yolu Sil${selectedWireUuids.length > 1 ? ` (${selectedWireUuids.length})` : ''}`}
              </span>
            )}
          </button>
        </ToolGroup>

        {/* Right: ISO Drawing Sheet (A4/A3/A2/A1 + Orientation) & Reference Circuits */}
        <ToolGroup end>
          <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)]">
            <select
              data-testid="sheet-size-select"
              aria-label="Şematik Sayfa Boyutu"
              value={sheetConfig.size}
              onChange={(e) => onUpdateSheet({ size: e.target.value as SheetSize })}
              className="text-xs font-mono bg-transparent text-[var(--text-primary)] focus:outline-none py-0.5 cursor-pointer"
            >
              <option value="A4" className="bg-[var(--bg-panel)] text-[var(--text-primary)]">A4</option>
              <option value="A3" className="bg-[var(--bg-panel)] text-[var(--text-primary)]">A3</option>
              <option value="A2" className="bg-[var(--bg-panel)] text-[var(--text-primary)]">A2</option>
              <option value="A1" className="bg-[var(--bg-panel)] text-[var(--text-primary)]">A1</option>
            </select>
            <span className="h-3.5 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
            <button
              type="button"
              data-testid="sheet-orient-btn"
              onClick={() =>
                onUpdateSheet({
                  orientation:
                    sheetConfig.orientation === 'landscape' ? 'portrait' : 'landscape',
                })
              }
              title="Sayfa Yönünü Değiştir (Yatay / Dikey)"
              aria-label="Sayfa Yönü Değiştir"
              className="flex items-center gap-1 px-1 py-0.5 text-[11px] font-medium rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              {sheetConfig.orientation === 'landscape' ? (
                <>
                  <RectangleHorizontal className="w-3.5 h-3.5 text-[#20B1C8]" />
                  {t(lang, 'sch.landscape')}
                </>
              ) : (
                <>
                  <RectangleVertical className="w-3.5 h-3.5 text-[#E6A444]" />
                  {t(lang, 'sch.portrait')}
                </>
              )}
            </button>
          </div>

          <select
            id="preset-select"
            aria-label="Referans Devre Şablonu Seç"
            value={
              project.uuid.includes('rlc')
                ? 'rlc'
                : project.uuid.includes('50mhz')
                ? 'rf50'
                : 'rc'
            }
            onChange={(e) => onLoadPreset(e.target.value as 'rc' | 'rlc' | 'rf50')}
            className="text-xs px-1 py-1 max-w-[120px] rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8] max-w-[140px]"
          >
            <option value="rc">RC LPF (1k/100n)</option>
            <option value="rlc">RLC Rezonans</option>
            <option value="rf50">50MHz RF LPF</option>
          </select>
        </ToolGroup>
      </ToolbarRow>
      )}

      {/* Main Schematic Interactive SVG Canvas + Left Compact CAD Graphic Tool Strip */}
      <div className="relative flex-1 flex overflow-hidden min-h-0">
        {partPickerOpen && (
          <div
            data-testid="sch-part-picker-popover"
            className="absolute left-12 top-2 w-80 max-h-[380px] flex flex-col rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl z-50 p-2 gap-1.5"
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--border-subtle)]">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {lang !== 'tr' ? 'Component Library' : 'Bileşen Kütüphanesi'} ({filteredQuickParts.length}/{allComponents.length})
              </span>
              <button
                type="button"
                aria-label="Close part picker"
                onClick={() => setPartPickerOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                autoFocus
                data-testid="sch-part-search-input"
                value={partPickerQuery}
                onChange={(e) => setPartPickerQuery(e.target.value)}
                placeholder={lang !== 'tr' ? 'Filter parts, MPN, package...' : 'Parça, MPN, paket ara...'}
                className="w-full pl-6 pr-2 py-1 text-[11px] rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
              />
            </div>
            <div className="overflow-y-auto grid grid-cols-1 gap-0.5 max-h-72">
              {filteredQuickParts.map((comp) => (
                <button
                  key={comp.id}
                  type="button"
                  data-testid={`sch-quick-add-${comp.id}`}
                  onClick={() => {
                    onAddComponent(comp.id);
                    setPartPickerOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                      {lang !== 'tr' ? comp.name : comp.nameTr}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                      {comp.defaultValue} · {comp.footprintId ?? 'Sim/Net'}
                      {comp.libraryId ? ' · ★' : ''}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[#E6A444]">
                    {comp.refPrefix}
                  </span>
                </button>
              ))}
              {filteredQuickParts.length === 0 && (
                <div className="py-4 text-center text-[11px] text-[var(--text-muted)]">
                  {lang !== 'tr' ? 'No matching parts.' : 'Eşleşen parça bulunamadı.'}
                </div>
              )}
            </div>
          </div>
        )}
        {/* Compact Vertical Drawing & Annotation Rail (KiCad / Altium Ergonomics) */}
        {bars.draw && (
        <div
          aria-label={t(lang, 'sch.drawTools')}
          className="w-9 shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col items-center py-2 gap-1 overflow-y-auto z-10"
        >
          {(
            [
              { id: 'select', icon: MousePointer2, title: t(lang, 'sch.select') },
              { id: 'wire', icon: Waypoints, title: `${t(lang, 'sch.wire')} (W)` },
              { id: 'bus', icon: GitFork, title: `${t(lang, 'sch.bus')} (B)` },
              { id: 'net-label', icon: Tag, title: `${t(lang, 'sch.netLabel')} (L)` },
              { id: 'global-label', icon: Globe, title: `${t(lang, 'sch.globalLabel')} (Ctrl+L)` },
              { id: 'no-connect', icon: XCircle, title: `${t(lang, 'sch.noConnect')} (Q)` },
              { id: 'junction', icon: CircleDot, title: `${t(lang, 'sch.junction')} (J)` },
              { id: 'section-box', icon: SquareDashed, title: t(lang, 'sch.sectionBox') },
              { id: 'free-block', icon: Pentagon, title: lang !== 'tr' ? 'Free Block' : 'Serbest Blok' },
              { id: 'freehand', icon: Pencil, title: t(lang, 'sch.freehand') },
              { id: 'sheet-block', icon: Layers, title: t(lang, 'sch.sheetBlock') },
              { id: 'text', icon: Type, title: `${t(lang, 'sch.text')} (T)` },
              { id: 'line', icon: Minus, title: `${t(lang, 'sch.line')} (I)` },
              { id: 'circle', icon: Circle, title: t(lang, 'sch.circle') },
            ] as Array<{ id: SchematicTool; icon: React.FC<{ className?: string }>; title: string }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.title}
                title={item.title}
                onClick={() => onChangeTool(item.id)}
                className={`p-1.5 rounded transition-colors ${
                  active
                    ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
        )}

        <div className="relative flex-1 min-w-0 overflow-hidden" data-testid="schematic-canvas-wrap">
        {/* Clean Floating HUD Summary */}
        <div className="absolute top-2.5 left-3 z-10 pointer-events-none flex items-center gap-2.5 px-3 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/92 text-xs">
          <span className="font-mono font-semibold text-[#20B1C8]" data-testid="sheet-hud-badge">
            {sheetConfig.size} · {sheetConfig.orientation === 'landscape' ? t(lang, 'sch.landscape') : t(lang, 'sch.portrait')}
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="text-[#E6A444] font-mono tabular-nums">{physicalCount} {t(lang, 'sch.physical')}</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="text-[#20B1C8] font-mono tabular-nums">{simOnlyCount} {t(lang, 'sch.simOnly')}</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="text-[var(--text-secondary)] font-mono tabular-nums">{nets.length} Net</span>
          {liveFc !== null && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]" data-testid="live-rc-fc">
                fc = {formatSi(liveFc, 'Hz', 3)}
              </span>
            </>
          )}
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          {ercErrorCount === 0 && ercWarningCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-[#E6A444] font-medium" data-testid="sch-erc-warnings">
              <AlertTriangle className="w-3.5 h-3.5" />
              ERC: {ercWarningCount} {lang !== 'tr' ? 'warnings' : 'uyarı'}
            </span>
          ) : ercErrorCount === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t(lang, 'sch.ercClean')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t(lang, 'sch.ercErrors')}: {ercErrorCount}
            </span>
          )}
        </div>

        {/* Active Drag Mode or Wire Guidance Banner */}
        {moving && (
          <div
            className={`absolute top-2.5 right-3 z-10 pointer-events-none px-3 py-1 rounded border bg-[var(--bg-panel)]/95 text-xs font-medium ${
              moving.detached ? 'border-[#E6A444]/70 text-[#E6A444]' : 'border-[#20B1C8]/60 text-[#20B1C8]'
            }`}
          >
            {moving.detached
              ? lang !== 'tr'
                ? 'Ctrl held: moving without the attached wires'
                : 'Ctrl basılı: bağlı yollar yerinde kalıyor'
              : lang !== 'tr'
              ? 'Wires follow and stay connected (hold Ctrl to detach)'
              : 'Yollar bağlı kalarak uzuyor (ayırmak için Ctrl)'}
          </div>
        )}
        {boxDrag && (
          <div
            className={`absolute top-2.5 right-3 z-10 pointer-events-none px-3 py-1 rounded border bg-[var(--bg-panel)]/95 text-xs ${
              boxDrag.to.x < boxDrag.from.x ? 'border-emerald-400/60 text-emerald-300' : 'border-[#38BDF8]/60 text-[#38BDF8]'
            }`}
          >
            {boxDrag.to.x < boxDrag.from.x
              ? lang !== 'tr' ? 'Dragging left: everything the box touches' : 'Sola çekiyorsunuz: kutunun dokunduğu her şey seçilir'
              : lang !== 'tr' ? 'Dragging right: only what is fully inside' : 'Sağa çekiyorsunuz: tamamı kutunun içinde kalanlar seçilir'}
          </div>
        )}
        {!moving && !boxDrag && group.length > 0 && (
          <div
            data-testid="sch-group-bar"
            className="absolute top-2.5 right-3 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded border border-[#20B1C8]/70 bg-[var(--bg-panel)]/95 text-xs shadow-lg"
          >
            <span className="text-[#20B1C8] font-medium whitespace-nowrap">
              {[
                [groupCount.comps, lang !== 'tr' ? 'parts' : 'parça'],
                [groupCount.wires, lang !== 'tr' ? 'wires' : 'yol'],
                [groupCount.anns, lang !== 'tr' ? 'labels / drawings' : 'etiket / çizim'],
              ]
                .filter(([n]) => n)
                .map(([n, label]) => `${n} ${label}`)
                .join(' · ')}
            </span>
            <button
              type="button"
              data-testid="sch-group-rotate-btn"
              onClick={rotateGroup}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCw className="w-3 h-3" />
              {lang !== 'tr' ? 'Rotate (R)' : 'Döndür (R)'}
            </button>
            <button
              type="button"
              data-testid="sch-group-delete-btn"
              onClick={deleteGroup}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/60 bg-rose-500/15 text-rose-400 text-[11px] font-medium hover:bg-rose-500/25 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              {lang !== 'tr' ? 'Delete (Del)' : 'Sil (Del)'}
            </button>
          </div>
        )}
        {netEdit && (
          <div
            data-testid="sch-net-popover"
            style={{ left: netEdit.x, top: netEdit.y }}
            className="absolute z-30 px-2 py-1.5 rounded border border-[#20B1C8]/70 bg-[var(--bg-panel)] shadow-2xl max-w-[270px]"
          >
            <NetNameEditor
              tr={lang === 'tr'}
              project={project}
              target={netEdit.target}
              name={netEdit.name}
              branchChoice={netEdit.branch}
              autoFocus
              testId="sch-net-popover-input"
              onApply={onRenameNet}
              onDone={() => setNetEdit(null)}
            />
          </div>
        )}
        {/* Selected Wire Bar: Net Label + Delete Selected Wire */}
        {!moving && !boxDrag && group.length === 0 && selectedWire && (
          <div
            data-testid="sch-selected-wire-bar"
            className="absolute top-2.5 right-3 z-20 flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded border border-[#20B1C8]/70 bg-[var(--bg-panel)]/95 text-xs shadow-lg"
          >
            <Tag className="w-3.5 h-3.5 text-[#20B1C8]" />
            <span className="font-mono text-[11px] font-semibold text-[#20B1C8]">
              {selectedWires.length > 1
                ? lang !== 'tr'
                  ? `${selectedWires.length} Wires`
                  : `${selectedWires.length} Yol Seçili`
                : lang !== 'tr'
                ? 'Wire Net:'
                : 'Seçili Yol Ağı:'}
            </span>
            {selectedWires.length === 1 && (
              <NetNameEditor
                tr={lang === 'tr'}
                project={project}
                target={{ wire: selectedWire.uuid }}
                name={selectedNet?.name ?? ''}
                branchChoice={isSpread(selectedNet)}
                testId="sch-wire-net-input"
                onApply={onRenameNet}
              />
            )}
            <button
              type="button"
              data-testid="sch-bar-delete-wire-btn"
              onClick={handleDeleteSelectedWires}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/60 bg-rose-500/15 text-rose-400 text-[11px] font-medium hover:bg-rose-500/25 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              {selectedWires.length > 1
                ? lang !== 'tr'
                  ? `Delete Wires (${selectedWires.length})`
                  : `Seçili Yolları Sil (${selectedWires.length})`
                : lang !== 'tr'
                ? 'Delete Wire (Del)'
                : 'Seçili Yolu Sil (Del)'}
            </button>
            {selectedWires.length === 1 &&
              selectedNet?.name &&
              selectedNet.wires.length > 1 && (
                <button
                  type="button"
                  data-testid="sch-bar-delete-net-btn"
                  onClick={handleDeleteSelectedWireNet}
                  className="px-2 py-0.5 rounded border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:border-rose-500/50 hover:text-rose-400 transition-colors"
                >
                  {lang !== 'tr'
                    ? `Delete Net ${selectedNet.name}`
                    : `${selectedNet.name} Ağını Sil`}
                </button>
              )}
          </div>
        )}
        {propertiesSlot && !boxDrag && group.length === 0 && !selectedWire && selectedAnnotation && isResizable(selectedAnnotation) && (
          <BlockCard
            key={selectedAnnotation.uuid}
            slot={propertiesSlot}
            lang={lang}
            block={selectedAnnotation}
            sheets={sheets}
            colors={SECTION_COLORS}
            onChange={changeAnnotation}
            onSelectContents={() => applySelection(contentsOf(selectedAnnotation))}
            onOpenSheet={onSelectSheet}
          />
        )}
        {/* Inline Editor when an Annotation/Label/SectionBox/SheetBlock/Freehand is Selected */}
        {!moving && !boxDrag && group.length === 0 && !selectedWire && selectedAnnotation && (
          <div className="absolute top-2.5 right-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E6A444]/60 bg-[var(--bg-panel)]/95 text-xs flex-wrap">
            <Tag className="w-3.5 h-3.5 text-[#E6A444]" />
            <span className="text-[var(--text-muted)]">
              {selectedAnnotation.type === 'section-box'
                ? t(lang, 'sch.sectionTitle')
                : selectedAnnotation.type === 'sheet-block'
                ? `${t(lang, 'sch.sheetBlock')}:`
                : selectedAnnotation.type === 'freehand'
                ? `${t(lang, 'sch.freehand')}:`
                : selectedAnnotation.type === 'global-label'
                ? `${t(lang, 'sch.globalLabel')}:`
                : selectedAnnotation.type === 'net-label'
                ? `${t(lang, 'sch.netLabel')}:`
                : selectedAnnotation.type === 'bus'
                ? `${t(lang, 'sch.bus')}:`
                : `${t(lang, 'sch.text')}:`}
            </span>
            {isNetLabel(selectedAnnotation) &&
              (netOf.has(selectedAnnotation.uuid) ? (
                <NetNameEditor
                  key={selectedAnnotation.uuid}
                  tr={lang === 'tr'}
                  project={project}
                  target={{ label: selectedAnnotation.uuid }}
                  name={netOf.get(selectedAnnotation.uuid)!.name}
                  branchChoice={isSpread(netOf.get(selectedAnnotation.uuid))}
                  testId="sch-label-net-input"
                  onApply={onRenameNet}
                />
              ) : (
                // A label that touches nothing yet: its text is taken over once it is finished
                <input
                  key={selectedAnnotation.uuid}
                  type="text"
                  data-testid="sch-label-text-input"
                  aria-label={lang === 'tr' ? 'Etiket adı' : 'Label name'}
                  defaultValue={selectedAnnotation.text ?? ''}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const text = cleanNetName(e.target.value);
                    if (text && text !== selectedAnnotation.text) onUpdateAnnotation(selectedAnnotation.uuid, { text });
                  }}
                  className="w-36 px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[#E6A444] focus:outline-none focus:border-[#E6A444]"
                />
              ))}
            {(selectedAnnotation.type === 'text' ||
              selectedAnnotation.type === 'textbox' ||
              selectedAnnotation.type === 'bus' ||
              selectedAnnotation.type === 'section-box') && (
              <DraftField
                key={`${selectedAnnotation.uuid}-${namingBlock === selectedAnnotation.uuid}`}
                testId="sch-annotation-text"
                label={lang !== 'tr' ? 'Text' : 'Metin'}
                autoFocus={namingBlock === selectedAnnotation.uuid}
                value={selectedAnnotation.text ?? ''}
                onCommit={(text) => {
                  setNamingBlock(null);
                  onUpdateAnnotation(selectedAnnotation.uuid, { text });
                }}
                className="w-36 px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[#E6A444] focus:outline-none focus:border-[#E6A444]"
              />
            )}
            {selectedAnnotation.type === 'sheet-block' && (
              <>
                <select
                  aria-label="Linked Sheet"
                  value={selectedAnnotation.targetSheetId ?? activeSheet.id}
                  onChange={(e) => {
                    const target = sheets.find((s) => s.id === e.target.value);
                    onUpdateAnnotation(selectedAnnotation.uuid, {
                      targetSheetId: e.target.value,
                      text: target?.name ?? selectedAnnotation.text,
                    });
                  }}
                  className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[#20B1C8]"
                >
                  {sheets.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name}
                    </option>
                  ))}
                </select>
                {selectedAnnotation.targetSheetId && (
                  <button
                    type="button"
                    onClick={() => onSelectSheet(selectedAnnotation.targetSheetId!)}
                    className="px-2 py-0.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold text-[10.5px]"
                  >
                    {lang !== 'tr' ? 'Enter' : 'Sayfaya Git'}
                  </button>
                )}
              </>
            )}
            {(selectedAnnotation.type === 'section-box' ||
              selectedAnnotation.type === 'freehand' ||
              selectedAnnotation.type === 'sheet-block') && (
              <div className="flex items-center gap-1 ml-0.5">
                {SECTION_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Color ${col}`}
                    onClick={() => onUpdateAnnotation(selectedAnnotation.uuid, { color: col })}
                    style={{ backgroundColor: col }}
                    className={`w-3.5 h-3.5 rounded-full border ${
                      (selectedAnnotation.color ?? '#3B82F6') === col
                        ? 'border-white scale-110'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onDeleteAnnotation(selectedAnnotation.uuid);
                setSelectedAnnotationUuid(null);
              }}
              className="p-0.5 rounded text-rose-400 hover:bg-rose-500/15"
              title="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {!moving && !boxDrag && group.length === 0 && !selectedWire && !selectedAnnotation && tool === 'wire' && (
          <div className="absolute top-2.5 right-3 z-10 px-3 py-1 rounded border border-[#20B1C8]/50 bg-[var(--bg-panel)]/95 text-xs text-[#20B1C8]">
            {wirePts
              ? lang !== 'tr'
                ? 'Click for a corner; a pin, a wire, double click or Enter ends it (Backspace: one corner back)'
                : 'Tıklama köşe ekler; pin, yol, çift tık veya Enter bitirir (Backspace: bir köşe geri)'
              : lang !== 'tr'
              ? 'Press on a pin and drag to the other one, or click corner by corner'
              : 'Pinden pine basılı tutup sürükleyin veya köşe köşe tıklayın'}
          </div>
        )}
        {!moving && !boxDrag && group.length === 0 && !selectedWire && !selectedAnnotation && getToolHint(tool, lang) && (
          <div className="absolute top-2.5 right-3 z-10 flex items-center gap-2 px-3 py-1 rounded border border-[#E6A444]/60 bg-[var(--bg-panel)]/95 text-xs text-[#E6A444]">
            <span>{getToolHint(tool, lang)}</span>
            <button
              type="button"
              onClick={() => onChangeTool('select')}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Esc
            </button>
          </div>
        )}

        <svg
          ref={svgRef}
          data-testid="schematic-svg"
          className={`w-full h-full ${
            panning
              ? 'cursor-grabbing'
              : tool === 'pan'
              ? 'cursor-grab'
              : tool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
          }`}
          onMouseDown={handleSvgMouseDown}
          onMouseMove={handleSvgMouseMove}
          onMouseUp={handleSvgMouseUp}
          onMouseEnter={() => (pointerInside.current = true)}
          onMouseLeave={() => (pointerInside.current = false)}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={(e) => {
            const wc = wireCornerAt(clientToFloatGrid(e.clientX, e.clientY));
            if (tool === 'select' && selectedWire && wc > 0 && wc < selectedWire.points.length - 1) {
              const [a, b] = [selectedWire.points[wc - 1], selectedWire.points[wc + 1]];
              const points = joinWirePath([...selectedWire.points.slice(0, wc), ...wirePath(a, b, prefs.wireMode).slice(1, -1), ...selectedWire.points.slice(wc + 1)]);
              onEdit((p) => ({ ...p, wires: p.wires.map((w) => (w.uuid === selectedWire.uuid ? { ...w, points } : w)) }), 'Kablo Düzenlendi', 'köşe');
              return;
            }
            const grip = (e.target as Element | null)?.closest?.('[data-handle]')?.getAttribute('data-handle');
            if (tool === 'select' && grip?.startsWith('p') && selectedAnnotation) {
              const next = removeCorner(selectedAnnotation, Number(grip.slice(1)));
              if (next !== selectedAnnotation) changeAnnotation(next, lang !== 'tr' ? 'corner removed' : 'köşe silindi');
              return;
            }
            const key = tool === 'select' ? keyAt(e.target) : null;
            if (!key && tool === 'select' && selectedAnnotation && isBlock(selectedAnnotation)) {
              onShowProperties();
              setNamingBlock(selectedAnnotation.uuid);
              return;
            }
            if (!key) return;
            if (key === `ann:${selectedAnnotation?.uuid}` && selectedAnnotation?.type === 'section-box') setNamingBlock(selectedAnnotation.uuid);
            const uuid = key.slice(key.indexOf(':') + 1);
            const g = key.startsWith('comp:') ? undefined : netOf.get(uuid);
            const box = e.currentTarget.getBoundingClientRect();
            if (!g) onShowProperties();
            else
              setNetEdit({
                target: key.startsWith('wire:') ? { wire: uuid } : { label: uuid },
                name: g.name,
                x: Math.min(e.clientX - box.left, box.width - 270),
                y: Math.max(8, e.clientY - box.top - 44),
                branch: isSpread(g),
              });
          }}
        >
          <defs>
            <pattern
              id="sch-grid"
              width={gridCell}
              height={gridCell}
              patternUnits="userSpaceOnUse"
              x={pan.x % gridCell}
              y={pan.y % gridCell}
            >
              <circle cx="1" cy="1" r="1" fill="var(--grid-dot)" />
            </pattern>
          </defs>

          <rect
            width="100%"
            height="100%"
            fill={prefs.showGrid ? 'url(#sch-grid)' : 'transparent'}
            data-bg="true"
          />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* ── ISO / KiCad Drawing Sheet Frame, Zone Grid & Title Block ── */}
            <g data-testid="schematic-sheet-frame" pointerEvents="none">
              {/* Sheet surface */}
              <rect
                x={0}
                y={0}
                width={sheetW}
                height={sheetH}
                fill="var(--bg-panel)"
                fillOpacity="0.22"
                stroke="var(--border-hairline)"
                strokeWidth="1.6"
              />
              {/* Inner drawing frame */}
              <rect
                x={SHEET_MARGIN_PX}
                y={SHEET_MARGIN_PX}
                width={sheetW - SHEET_MARGIN_PX * 2}
                height={sheetH - SHEET_MARGIN_PX * 2}
                fill="none"
                stroke="var(--border-hairline)"
                strokeWidth="1.1"
              />

              {/* Horizontal Zone Dividers & Numbers (1..zoneCols) */}
              {Array.from({ length: sheetDim.zoneCols }, (_, idx) => {
                const segW = (sheetW - SHEET_MARGIN_PX * 2) / sheetDim.zoneCols;
                const xStart = SHEET_MARGIN_PX + idx * segW;
                const xMid = xStart + segW / 2;
                return (
                  <g key={`zcol-${idx}`}>
                    {idx > 0 && (
                      <>
                        <line
                          x1={xStart}
                          y1={0}
                          x2={xStart}
                          y2={SHEET_MARGIN_PX}
                          stroke="var(--border-hairline)"
                          strokeWidth="0.9"
                        />
                        <line
                          x1={xStart}
                          y1={sheetH - SHEET_MARGIN_PX}
                          x2={xStart}
                          y2={sheetH}
                          stroke="var(--border-hairline)"
                          strokeWidth="0.9"
                        />
                      </>
                    )}
                    <text
                      x={xMid}
                      y={12.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="var(--text-muted)"
                    >
                      {idx + 1}
                    </text>
                    <text
                      x={xMid}
                      y={sheetH - 5.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="var(--text-muted)"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Zone Dividers & Letters (A..Z) */}
              {Array.from({ length: sheetDim.zoneRows }, (_, idx) => {
                const segH = (sheetH - SHEET_MARGIN_PX * 2) / sheetDim.zoneRows;
                const yStart = SHEET_MARGIN_PX + idx * segH;
                const yMid = yStart + segH / 2 + 3.5;
                const letter = ZONE_LETTERS[idx] ?? `${idx + 1}`;
                return (
                  <g key={`zrow-${idx}`}>
                    {idx > 0 && (
                      <>
                        <line
                          x1={0}
                          y1={yStart}
                          x2={SHEET_MARGIN_PX}
                          y2={yStart}
                          stroke="var(--border-hairline)"
                          strokeWidth="0.9"
                        />
                        <line
                          x1={sheetW - SHEET_MARGIN_PX}
                          y1={yStart}
                          x2={sheetW}
                          y2={yStart}
                          stroke="var(--border-hairline)"
                          strokeWidth="0.9"
                        />
                      </>
                    )}
                    <text
                      x={9}
                      y={yMid}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="var(--text-muted)"
                    >
                      {letter}
                    </text>
                    <text
                      x={sheetW - 9}
                      y={yMid}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="var(--text-muted)"
                    >
                      {letter}
                    </text>
                  </g>
                );
              })}

              {/* ISO 5457 / KiCad Title Block (Bottom-Right) */}
              <g data-testid="schematic-title-block">
                <rect
                  x={tbX}
                  y={tbY}
                  width={tbW}
                  height={tbH}
                  fill="var(--bg-panel)"
                  fillOpacity="0.92"
                  stroke="var(--border-hairline)"
                  strokeWidth="1.1"
                />
                {/* Horizontal dividers */}
                <line x1={tbX} y1={tbY + 20} x2={tbX + tbW} y2={tbY + 20} stroke="var(--border-hairline)" strokeWidth="0.8" />
                <line x1={tbX} y1={tbY + 46} x2={tbX + tbW} y2={tbY + 46} stroke="var(--border-hairline)" strokeWidth="0.8" />
                {/* Vertical dividers in bottom band */}
                <line x1={tbX + 124} y1={tbY + 46} x2={tbX + 124} y2={tbY + tbH} stroke="var(--border-hairline)" strokeWidth="0.8" />
                <line x1={tbX + 190} y1={tbY + 46} x2={tbX + 190} y2={tbY + tbH} stroke="var(--border-hairline)" strokeWidth="0.8" />

                {/* Row 1: Company + Standard */}
                <text
                  x={tbX + 8}
                  y={tbY + 13.5}
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fill="#20B1C8"
                >
                  {sheetConfig.company}
                </text>
                <text
                  x={tbX + tbW - 8}
                  y={tbY + 13.5}
                  textAnchor="end"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--text-muted)"
                >
                  ISO 5457
                </text>

                {/* Row 2: Project Title & Active Sheet Name */}
                <text
                  x={tbX + 8}
                  y={tbY + 34}
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--text-primary)"
                >
                  {project.name}
                </text>
                <text
                  x={tbX + 8}
                  y={tbY + 43.5}
                  fontSize="8"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fill="var(--text-muted)"
                >
                  {lang !== 'tr' ? 'Sheet' : 'Sayfa'}: {activeSheet.name}
                </text>

                {/* Row 3: Size · Rev · Date */}
                <text x={tbX + 8} y={tbY + 57} fontSize="7.5" fill="var(--text-muted)">
                  {lang !== 'tr' ? 'PAPER / SIZE' : 'KAĞIT / BOYUT'}
                </text>
                <text
                  x={tbX + 8}
                  y={tbY + 70}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#E6A444"
                >
                  {sheetConfig.size} · {sheetDim.widthMm}×{sheetDim.heightMm}mm
                </text>

                <text x={tbX + 131} y={tbY + 57} fontSize="7.5" fill="var(--text-muted)">
                  {lang !== 'tr' ? 'REV / SHEET' : 'REV / SAYFA'}
                </text>
                <text
                  x={tbX + 131}
                  y={tbY + 70}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--text-primary)"
                >
                  r{project.revision} · {activeSheetIndex + 1}/{sheets.length}
                </text>

                <text x={tbX + 197} y={tbY + 57} fontSize="7.5" fill="var(--text-muted)">
                  {lang !== 'tr' ? 'DATE' : 'TARİH'}
                </text>
                <text
                  x={tbX + 197}
                  y={tbY + 70}
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--text-secondary)"
                >
                  {sheetConfig.date}
                </text>
              </g>
            </g>

            {/* Wires (Active Sheet) */}
            {(() => {
              return sheetWires.map((wire) => {
                const ptsStr = wire.points
                  .map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`)
                  .join(' ');
                const isSelectedWire = selSet.has(`wire:${wire.uuid}`);
                const isHoverDelete = tool === 'delete' && hoveredWireUuid === wire.uuid;
                const net = netOf.get(wire.uuid);
                const netName = net?.name ?? '';
                const isGnd = netName === 'GND';
                const isNetHighlighted = Boolean(highlightedNet) && netName === highlightedNet;
                const isNetDimmed = Boolean(highlightedNet) && netName !== highlightedNet;
                const strokeColor = isHoverDelete
                  ? '#FB7185'
                  : isSelectedWire
                  ? '#FFFFFF'
                  : isNetHighlighted
                  ? '#FBBF24'
                  : isGnd
                  ? '#64748B'
                  : '#20B1C8';
                const loose = freeWireEnds.get(wire.uuid);
                const labelAt = showNetNames ? wireNameAt.get(wire.uuid) : undefined;
                return (
                  <g
                    key={wire.uuid}
                    data-testid={`sch-wire-hit-${wire.uuid}`}
                    data-sch-key={`wire:${wire.uuid}`}
                    opacity={isNetDimmed ? 0.25 : 1}
                    onMouseEnter={() => setHoveredWireUuid(wire.uuid)}
                    onMouseLeave={() =>
                      setHoveredWireUuid((cur) => (cur === wire.uuid ? null : cur))
                    }
                    className={tool === 'delete' ? 'cursor-crosshair' : 'cursor-pointer'}
                  >
                    <polyline
                      points={ptsStr}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="14"
                    />
                    {(isSelectedWire || isHoverDelete) && (
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={isHoverDelete ? '#F43F5E' : '#38BDF8'}
                        strokeOpacity="0.45"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pointerEvents="none"
                      />
                    )}
                    <polyline
                      points={ptsStr}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelectedWire || isHoverDelete || isNetHighlighted ? '3' : '2'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {isSelectedWire &&
                      wire.points.map((pt, pIdx) => (
                        <rect
                          key={`${wire.uuid}-h-${pIdx}`}
                          x={pt.x * GRID_PX - 3.5}
                          y={pt.y * GRID_PX - 3.5}
                          width="7"
                          height="7"
                          rx="1"
                          fill="#0B121F"
                          stroke="#38BDF8"
                          strokeWidth="1.5"
                          style={{ cursor: 'move' }}
                        />
                      ))}
                    {loose && netName && showNetNames && (
                      <text
                        data-testid={`sch-net-end-${netName}`}
                        x={loose.x * GRID_PX + loose.dx * 5}
                        y={loose.y * GRID_PX + (loose.dx !== 0 ? 3.5 : loose.dy > 0 ? 12 : -5)}
                        textAnchor={loose.dx > 0 ? 'start' : loose.dx < 0 ? 'end' : 'middle'}
                        {...nameStyle(net, isNetHighlighted || isSelectedWire, isNetHighlighted)}
                      >
                        {netName}
                      </text>
                    )}
                    {labelAt && netName && (
                      <text
                        data-testid={`sch-net-name-${netName}`}
                        x={labelAt.x * GRID_PX + (labelAt.upright ? 5 : 0)}
                        y={labelAt.y * GRID_PX + (labelAt.upright ? 3.5 : -6)}
                        textAnchor={labelAt.upright ? 'start' : 'middle'}
                        {...nameStyle(net, isNetHighlighted || isSelectedWire, isNetHighlighted)}
                      >
                        {netName}
                      </text>
                    )}
                  </g>
                );
              });
            })()}

            {/* Automatic Schematic Junction Dots */}
            {junctionDots.map((j) => {
              const isDim = Boolean(highlightedNet) && j.netName !== highlightedNet;
              const isHi = Boolean(highlightedNet) && j.netName === highlightedNet;
              return (
                <circle
                  key={`junc-${j.x}-${j.y}`}
                  cx={j.x * GRID_PX}
                  cy={j.y * GRID_PX}
                  r="3.8"
                  fill={isHi ? '#FBBF24' : j.netName === 'GND' ? '#94A3B8' : '#20B1C8'}
                  opacity={isDim ? 0.25 : 1}
                  pointerEvents="none"
                />
              );
            })}

            {/* KiCad 10 S-09: Semicircular Wire Hop-Over Bridge Arcs */}
            {wireHopOvers.map((hop) => {
              const hx = hop.x * GRID_PX;
              const hy = hop.y * GRID_PX;
              const isHi = Boolean(highlightedNet) && hop.net === highlightedNet;
              const strokeCol = isHi ? '#FBBF24' : hop.net === 'GND' ? '#64748B' : '#20B1C8';
              return (
                <g key={`hop-${hop.x}-${hop.y}`} data-testid="sch-wire-hop" pointerEvents="none">
                  <line
                    x1={hx - 6.5}
                    y1={hy}
                    x2={hx + 6.5}
                    y2={hy}
                    stroke="var(--bg-canvas)"
                    strokeWidth="4.2"
                  />
                  <path
                    d={`M ${hx - 6.5} ${hy} A 6.5 6.5 0 0 1 ${hx + 6.5} ${hy}`}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={isHi ? '3' : '2'}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Wire preview while drawing */}
            {wirePts && (
              <polyline
                data-testid="sch-wire-preview"
                points={wireTo(wirePts, hoverGrid).map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ')}
                pointerEvents="none"
                fill="none"
                stroke="#20B1C8"
                strokeWidth="1.8"
                strokeDasharray="4 4"
              />
            )}

            {/* Components (Active Sheet) */}
            {sheetComponents.map((comp) => {
              const def = getComponentDef(comp.definitionId);
              const isSelected = selSet.has(`comp:${comp.uuid}`);
              const hasError = errorUuids.has(comp.uuid);
              const cx = comp.x * GRID_PX;
              const cy = comp.y * GRID_PX;
              const selBox = componentBox(comp);

              return (
                <g
                  key={comp.uuid}
                  data-testid={`sch-comp-${comp.refdes}`}
                  data-sch-key={`comp:${comp.uuid}`}
                  className="cursor-pointer"
                >
                  {/* The whole symbol is grabbed, gaps between its lines included */}
                  <rect
                    x={selBox.minX * GRID_PX}
                    y={selBox.minY * GRID_PX}
                    width={(selBox.maxX - selBox.minX) * GRID_PX}
                    height={(selBox.maxY - selBox.minY) * GRID_PX}
                    fill="transparent"
                  />
                  {/* Selection bounding box */}
                  {isSelected && (
                    <rect
                      x={(selBox.minX - 0.35) * GRID_PX}
                      y={(selBox.minY - 0.6) * GRID_PX}
                      width={(selBox.maxX - selBox.minX + 0.7) * GRID_PX}
                      height={(selBox.maxY - selBox.minY + 1.2) * GRID_PX}
                      rx="4"
                      fill="rgba(32,177,200,0.08)"
                      stroke="#20B1C8"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                  )}

                  {/* Rotated (and optionally mirrored) symbol */}
                  <g
                    transform={`translate(${cx}, ${cy}) rotate(${comp.rotation})${
                      comp.mirrored ? ' scale(-1, 1)' : ''
                    }`}
                  >
                    {renderSymbolGlyph(comp, isSelected, hasError)}
                  </g>

                  {/* World-space pin terminal dots */}
                  {def.pins.map((pin) => {
                    const wp = getComponentPinWorldPos(comp, pin.dx, pin.dy);
                    return (
                      <circle
                        key={`${comp.uuid}-${pin.number}`}
                        cx={wp.x * GRID_PX}
                        cy={wp.y * GRID_PX}
                        r="3.2"
                        fill={comp.role === 'physical' ? '#E6A444' : '#20B1C8'}
                        stroke="#121B2C"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* RefDes & Value Labels placed outside symbol body */}
                  {comp.definitionId !== 'gnd' &&
                    // A supply symbol already shows its rail
                    def.symbol !== 'vcc' &&
                    (() => {
                      const { ref, value } = componentLabelSpots(comp);
                      const displayVal =
                        comp.definitionId === 'vac'
                          ? `${comp.value}V AC`
                          : `${comp.value}${
                              // Only plain quantities get a unit: "10k" → "10kΩ", but "GREEN" and part numbers stay as typed
                              def.unit && /^[\d.,]+\s*[pnuµmkMGR]?\d*$/.test(comp.value) ? def.unit : ''
                            }`;

                      return (
                        <g>
                          <text
                            x={cx + ref.x}
                            y={cy + ref.y}
                            textAnchor={ref.anchor}
                            fontSize={11.5 * prefs.fontScale}
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                            fill={isSelected ? '#FFFFFF' : 'var(--text-primary)'}
                          >
                            {comp.refdes}
                          </text>
                          <text
                            x={cx + value.x}
                            y={cy + value.y}
                            textAnchor={value.anchor}
                            fontSize={10.5 * prefs.fontScale}
                            fontFamily="JetBrains Mono, monospace"
                            fill={comp.role === 'physical' ? '#E6A444' : '#20B1C8'}
                          >
                            {displayVal}
                          </text>
                        </g>
                      );
                    })()}
                </g>
              );
            })}

            {/* KiCad/Altium Schematic Annotations (Section Boxes, Sheet Blocks, Freehand, Labels, Buses, Graphics) */}
            {sheetAnnotations.map((ann) => {
              const body = (() => {
              const isSel = selSet.has(`ann:${ann.uuid}`);
              const x1 = ann.x * GRID_PX;
              const y1 = ann.y * GRID_PX;
              const x2 = (ann.x2 ?? ann.x + 4) * GRID_PX;
              const y2 = (ann.y2 ?? ann.y + 3) * GRID_PX;
              if (ann.type === 'section-box') {
                const box = shapeBox(ann);
                const [rx, ry] = [box.x * GRID_PX, box.y * GRID_PX];
                const [rw, rh] = [(box.x2 - box.x) * GRID_PX, (box.y2 - box.y) * GRID_PX];
                const accent = ann.color || '#3B82F6';
                const free = isFreeBlock(ann);
                const spot = titleSpot(ann);
                const [tx, ty] = [spot.x * GRID_PX, spot.y * GRID_PX];
                const size = (ann.fontSize ?? 10.5) * prefs.fontScale;
                const band = Math.max(22, size + 11);
                const title = ann.text || (lang !== 'tr' ? 'CIRCUIT BLOCK' : 'DEVRE BLOĞU');
                const look = {
                  fill: ann.filled === false ? 'none' : `${accent}0D`,
                  stroke: isSel ? 'var(--text-primary)' : accent,
                  strokeWidth: isSel ? 2.2 : 1.8,
                  strokeDasharray: ann.lineStyle === 'dashed' ? '9 5' : ann.lineStyle === 'dotted' ? '1.5 5' : undefined,
                  strokeLinecap: 'round' as const,
                  strokeLinejoin: 'round' as const,
                  pointerEvents: 'none' as const,
                };
                const grab = { fill: 'none', stroke: 'transparent', strokeWidth: Math.max(10, 10 / zoom), pointerEvents: 'stroke' as const };
                const corners = free ? ann.points!.map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ') : '';
                return (
                  <g key={ann.uuid} data-testid={`ann-section-${ann.uuid}`} className="cursor-pointer">
                    {free ? <polygon points={corners} {...look} /> : <rect x={rx} y={ry} width={rw} height={rh} rx="4" {...look} />}
                    {free ? <polygon points={corners} {...grab} /> : <rect x={rx} y={ry} width={rw} height={rh} {...grab} />}
                    <rect
                      x={tx}
                      y={ty}
                      width={free ? Math.min(title.length * size * 0.72 + 18, Math.max(40, rx + rw - tx)) : rw}
                      height={band}
                      rx="3"
                      fill={free ? 'transparent' : ann.filled === false ? 'transparent' : `${accent}26`}
                    />
                    <text
                      x={tx + 10}
                      y={ty + band / 2 + size * 0.36}
                      fontSize={size}
                      fontWeight="700"
                      letterSpacing="0.04em"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill={isSel ? 'var(--text-primary)' : accent}
                    >
                      {title}
                    </text>
                    {ann.note?.split('\n').map((line, i) => (
                      <text key={i} x={tx + 10} y={ty + band + 13 + i * 13.5} fontSize={10 * prefs.fontScale} fontFamily="Plus Jakarta Sans, sans-serif" fill="var(--text-secondary)" pointerEvents="none">
                        {line}
                      </text>
                    ))}
                  </g>
                );
              }

              if (ann.type === 'sheet-block') {
                const rx = Math.min(x1, x2);
                const ry = Math.min(y1, y2);
                const rw = Math.max(GRID_PX * 5, Math.abs(x2 - x1));
                const rh = Math.max(GRID_PX * 3, Math.abs(y2 - y1));
                const accent = ann.color || '#20B1C8';
                const linkedSheet = sheets.find((s) => s.id === ann.targetSheetId);
                const sheetTitle = linkedSheet?.name ?? ann.text ?? 'Sub-Sheet';
                const fileSlug = `${sheetTitle.replace(/\s+/g, '_')}.SchDoc`;
                return (
                  <g
                    key={ann.uuid}
                    data-testid={`ann-sheet-block-${ann.uuid}`}
                    className="cursor-pointer"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (ann.targetSheetId) onSelectSheet(ann.targetSheetId);
                    }}
                  >
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx="3"
                      fill={`${accent}14`}
                      stroke={isSel ? '#FFFFFF' : accent}
                      strokeWidth={isSel ? '2.2' : '1.8'}
                    />
                    <line
                      x1={rx}
                      y1={ry + 24}
                      x2={rx + rw}
                      y2={ry + 24}
                      stroke={accent}
                      strokeOpacity="0.45"
                      strokeWidth="1"
                    />
                    <text
                      x={rx + 10}
                      y={ry + 15.5}
                      fontSize={10.5 * prefs.fontScale}
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill={isSel ? '#FFFFFF' : accent}
                    >
                      Sheet: {sheetTitle}
                    </text>
                    <text
                      x={rx + 10}
                      y={ry + 40}
                      fontSize={9.5 * prefs.fontScale}
                      fontFamily="JetBrains Mono, monospace"
                      fill="var(--text-secondary)"
                    >
                      File: {fileSlug}
                    </text>
                    <text
                      x={rx + 10}
                      y={ry + rh - 8}
                      fontSize="8.5"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill="var(--text-muted)"
                    >
                      {t(lang, 'sch.sheetBlockHint')}
                    </text>
                  </g>
                );
              }

              if (ann.type === 'freehand' && ann.points && ann.points.length >= 2) {
                const pts = ann.points.map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ');
                const strokeCol = ann.color || '#3B82F6';
                return (
                  <g
                    key={ann.uuid}
                    data-testid={`ann-freehand-${ann.uuid}`}
                    className="cursor-pointer"
                  >
                    <polyline points={pts} fill="none" stroke="transparent" strokeWidth="10" />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={isSel ? '#FFFFFF' : strokeCol}
                      strokeWidth={isSel ? '2.8' : '2.1'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              }

              if (ann.type === 'no-connect') {
                return (
                  <g key={ann.uuid} className="cursor-pointer">
                    <line x1={x1 - 5} y1={y1 - 5} x2={x1 + 5} y2={y1 + 5} stroke={isSel ? '#FFFFFF' : '#20B1C8'} strokeWidth="2" />
                    <line x1={x1 + 5} y1={y1 - 5} x2={x1 - 5} y2={y1 + 5} stroke={isSel ? '#FFFFFF' : '#20B1C8'} strokeWidth="2" />
                  </g>
                );
              }
              if (ann.type === 'junction') {
                return (
                  <circle
                    key={ann.uuid}
                    cx={x1}
                    cy={y1}
                    r="4.5"
                    fill={isSel ? '#FFFFFF' : '#20B1C8'}
                    stroke="#0B121F"
                    strokeWidth="1"
                    className="cursor-pointer"
                  />
                );
              }
              if (ann.type === 'net-label') {
                return (
                  <g key={ann.uuid} className="cursor-pointer">
                    <circle cx={x1} cy={y1} r="2.6" fill="#20B1C8" />
                    <line x1={x1} y1={y1} x2={x1 + 48} y2={y1} stroke={isSel ? '#FFFFFF' : '#20B1C8'} strokeWidth="1.2" />
                    <text
                      x={x1 + 4}
                      y={y1 - 4}
                      fontSize={10.5 * prefs.fontScale}
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                      fill={isSel ? '#FFFFFF' : '#20B1C8'}
                    >
                      {ann.text || 'NET'}
                    </text>
                  </g>
                );
              }
              if (ann.type === 'global-label') {
                const labelText = ann.text || 'GLOBAL';
                const boxW = Math.max(46, labelText.length * 7.5 + 16);
                return (
                  <g key={ann.uuid} className="cursor-pointer">
                    <polygon
                      points={`${x1},${y1} ${x1 + 8},${y1 - 9} ${x1 + boxW},${y1 - 9} ${x1 + boxW},${y1 + 9} ${x1 + 8},${y1 + 9}`}
                      fill="rgba(230,164,68,0.16)"
                      stroke={isSel ? '#FFFFFF' : '#E6A444'}
                      strokeWidth="1.4"
                    />
                    <text
                      x={x1 + 12}
                      y={y1 + 3.5}
                      fontSize={10 * prefs.fontScale}
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill={isSel ? '#FFFFFF' : '#E6A444'}
                    >
                      {labelText}
                    </text>
                  </g>
                );
              }
              if (ann.type === 'bus' && ann.points && ann.points.length >= 2) {
                const pts = ann.points.map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ');
                return (
                  <g key={ann.uuid} className="cursor-pointer">
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={isSel ? '#FFFFFF' : '#6366F1'}
                      strokeWidth="4.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {ann.text && (
                      <text
                        x={ann.points[0].x * GRID_PX + 6}
                        y={ann.points[0].y * GRID_PX - 7}
                        fontSize={10 * prefs.fontScale}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#818CF8"
                      >
                        {ann.text}
                      </text>
                    )}
                  </g>
                );
              }
              if (ann.type === 'text') {
                return (
                  <text
                    key={ann.uuid}
                    x={x1}
                    y={y1}
                    fontSize={12 * prefs.fontScale}
                    fontFamily="Plus Jakarta Sans, sans-serif"
                    fill={isSel ? '#FFFFFF' : 'var(--text-primary)'}
                    className="cursor-pointer"
                  >
                    {ann.text || 'Not'}
                  </text>
                );
              }
              if (ann.type === 'textbox') {
                const rx = Math.min(x1, x2);
                const ry = Math.min(y1, y2);
                const rw = Math.max(96, Math.abs(x2 - x1));
                const rh = Math.max(44, Math.abs(y2 - y1));
                return (
                  <g key={ann.uuid} className="cursor-pointer">
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx="3"
                      fill="rgba(32,177,200,0.06)"
                      stroke={isSel ? '#FFFFFF' : 'var(--border-hairline)'}
                      strokeWidth="1.2"
                    />
                    <text
                      x={rx + 8}
                      y={ry + 18}
                      fontSize={11 * prefs.fontScale}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill="var(--text-primary)"
                    >
                      {ann.text || 'Açıklama Kutusu'}
                    </text>
                  </g>
                );
              }
              // Outlines: the border is grabbed, the inside belongs to what is drawn there
              const outline = { stroke: isSel ? '#FFFFFF' : '#7C90AD', strokeWidth: 1.4, pointerEvents: 'none' as const };
              const grab = { fill: 'none', stroke: 'transparent', strokeWidth: 10, pointerEvents: 'stroke' as const };
              if (ann.type === 'rect') {
                const box = {
                  x: Math.min(x1, x2),
                  y: Math.min(y1, y2),
                  width: Math.max(GRID_PX, Math.abs(x2 - x1)),
                  height: Math.max(GRID_PX, Math.abs(y2 - y1)),
                };
                return (
                  <>
                    <rect {...box} {...outline} fill="rgba(230,164,68,0.03)" strokeDasharray="5 3" />
                    <rect {...box} {...grab} />
                  </>
                );
              }
              if (ann.type === 'circle') {
                const c = { cx: x1, cy: y1, r: Math.max(GRID_PX * 0.7, Math.hypot(x2 - x1, y2 - y1)) };
                return (
                  <>
                    <circle {...c} {...outline} fill="none" />
                    <circle {...c} {...grab} />
                  </>
                );
              }
              if (ann.type === 'line') {
                return (
                  <>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} {...outline} />
                    <line x1={x1} y1={y1} x2={x2} y2={y2} {...grab} />
                  </>
                );
              }
              return null;
              })();
              return (
                <g key={ann.uuid} data-sch-key={`ann:${ann.uuid}`} className="cursor-pointer">
                  {body}
                </g>
              );
            })}

            {/* Handles of the selected shape */}
            {tool === 'select' && !boxDrag && group.length === 0 && !selectedWire && selectedAnnotation && isResizable(selectedAnnotation) && (
              <g data-testid="sch-shape-handles" data-screen-only="">
                {shapeHandles(selectedAnnotation).map((h) => {
                  const mid = h.id.startsWith('m');
                  const r0 = (mid ? 3.5 : 5) / zoom;
                  return (
                    <g key={h.id} data-handle={h.id} style={{ cursor: h.cursor }}>
                      <circle cx={h.x * GRID_PX} cy={h.y * GRID_PX} r={11 / zoom} fill="transparent" />
                      <rect
                        x={h.x * GRID_PX - r0}
                        y={h.y * GRID_PX - r0}
                        width={r0 * 2}
                        height={r0 * 2}
                        rx={mid ? r0 : 1 / zoom}
                        fill={mid ? '#20B1C8' : '#FFFFFF'}
                        stroke="#0B121F"
                        strokeWidth={1.2 / zoom}
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Free block being drawn */}
            {(outline || outlineStroke) && (
              <g pointerEvents="none" data-testid="sch-outline-preview" data-screen-only="">
                <polyline
                  points={(outlineStroke ?? [...outline!, hoverGrid]).map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ')}
                  fill="rgba(59,130,246,0.1)"
                  stroke="#3B82F6"
                  strokeWidth={1.8 / zoom}
                  strokeDasharray={`${5 / zoom} ${3 / zoom}`}
                />
                {outline?.map((p, i) => (
                  <circle key={i} cx={p.x * GRID_PX} cy={p.y * GRID_PX} r={(i === 0 ? 5 : 3) / zoom} fill={i === 0 ? '#E6A444' : '#3B82F6'} />
                ))}
              </g>
            )}

            {/* Live Freehand Stroke Preview */}
            {freehandStroke && freehandStroke.length >= 2 && (
              <polyline
                points={freehandStroke.map((p) => `${p.x * GRID_PX},${p.y * GRID_PX}`).join(' ')}
                fill="none"
                stroke="#3B82F6"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Live Rubber-Band Preview for Bus / Rect / Circle / Line / Section-Box / Sheet-Block */}
            {shapeStart &&
              (tool === 'bus' ||
                tool === 'rect' ||
                tool === 'circle' ||
                tool === 'line' ||
                tool === 'section-box' ||
                tool === 'sheet-block') && (
                <g pointerEvents="none" opacity="0.85">
                  {(tool === 'rect' || tool === 'section-box' || tool === 'sheet-block') && (
                    <rect
                      x={Math.min(shapeStart.x, hoverGrid.x) * GRID_PX}
                      y={Math.min(shapeStart.y, hoverGrid.y) * GRID_PX}
                      width={Math.abs(hoverGrid.x - shapeStart.x) * GRID_PX}
                      height={Math.abs(hoverGrid.y - shapeStart.y) * GRID_PX}
                      fill={
                        tool === 'section-box'
                          ? 'rgba(59,130,246,0.1)'
                          : tool === 'sheet-block'
                          ? 'rgba(32,177,200,0.12)'
                          : 'none'
                      }
                      stroke={
                        tool === 'section-box'
                          ? '#3B82F6'
                          : tool === 'sheet-block'
                          ? '#20B1C8'
                          : '#E6A444'
                      }
                      strokeWidth="1.8"
                      strokeDasharray="4 3"
                    />
                  )}
                  {tool === 'circle' && (
                    <circle
                      cx={shapeStart.x * GRID_PX}
                      cy={shapeStart.y * GRID_PX}
                      r={Math.hypot(hoverGrid.x - shapeStart.x, hoverGrid.y - shapeStart.y) * GRID_PX}
                      fill="none"
                      stroke="#E6A444"
                      strokeWidth="1.4"
                      strokeDasharray="4 3"
                    />
                  )}
                  {(tool === 'line' || tool === 'bus') && (
                    <line
                      x1={shapeStart.x * GRID_PX}
                      y1={shapeStart.y * GRID_PX}
                      x2={hoverGrid.x * GRID_PX}
                      y2={hoverGrid.y * GRID_PX}
                      stroke={tool === 'bus' ? '#6366F1' : '#E6A444'}
                      strokeWidth={tool === 'bus' ? '4' : '1.5'}
                      strokeDasharray="4 3"
                    />
                  )}
                </g>
              )}

            {boxDrag && (
              <rect
                data-testid="sch-selection-box"
                x={Math.min(boxDrag.from.x, boxDrag.to.x) * GRID_PX}
                y={Math.min(boxDrag.from.y, boxDrag.to.y) * GRID_PX}
                width={Math.abs(boxDrag.to.x - boxDrag.from.x) * GRID_PX}
                height={Math.abs(boxDrag.to.y - boxDrag.from.y) * GRID_PX}
                fill={boxDrag.to.x < boxDrag.from.x ? 'rgba(52,211,153,0.13)' : 'rgba(56,189,248,0.13)'}
                stroke={boxDrag.to.x < boxDrag.from.x ? '#34D399' : '#38BDF8'}
                strokeWidth={1.2 / zoom}
                strokeDasharray={boxDrag.to.x < boxDrag.from.x ? `${5 / zoom} ${3 / zoom}` : undefined}
                pointerEvents="none"
              />
            )}

            {/* Full-sheet Hairline Crosshair when View -> Crosshair is enabled */}
            {prefs.showCrosshair && (
              <g pointerEvents="none" opacity="0.32">
                <line
                  x1={hoverGrid.x * GRID_PX}
                  y1={0}
                  x2={hoverGrid.x * GRID_PX}
                  y2={sheetH}
                  stroke="#20B1C8"
                  strokeWidth="0.8"
                  strokeDasharray="3 3"
                />
                <line
                  x1={0}
                  y1={hoverGrid.y * GRID_PX}
                  x2={sheetW}
                  y2={hoverGrid.y * GRID_PX}
                  stroke="#20B1C8"
                  strokeWidth="0.8"
                  strokeDasharray="3 3"
                />
              </g>
            )}

            {/* Active placement tool hover cursor ring */}
            {tool !== 'select' && tool !== 'pan' && (
              <circle
                cx={hoverGrid.x * GRID_PX}
                cy={hoverGrid.y * GRID_PX}
                r="5"
                fill="none"
                stroke={tool === 'delete' ? '#F43F5E' : '#20B1C8'}
                strokeWidth="1.5"
                pointerEvents="none"
              />
            )}
            {/* ERC findings at the pin or wire end that causes them */}
            {ercIssues.map((issue) => {
              if (!issue.atGrid || issue.waived || issue.atGrid.sheetId !== activeSheet.id) return null;
              const color = issue.severity === 'error' ? '#F43F5E' : '#F59E0B';
              const x = issue.atGrid.x * GRID_PX;
              const y = issue.atGrid.y * GRID_PX;
              return (
                <g key={issue.id} data-testid={`erc-pin-${issue.ruleId}`} pointerEvents="none">
                  <circle cx={x} cy={y} r="8" fill={`${color}2E`} stroke={color} strokeWidth="1.5" />
                  <text
                    x={x + 11}
                    y={y - 7}
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    fill={color}
                    stroke="var(--bg-canvas)"
                    strokeWidth="3"
                    paintOrder="stroke"
                  >
                    {issue.ruleId}
                  </text>
                </g>
              );
            })}
            {focusIssue?.issue.atGrid && focusIssue.issue.atGrid.sheetId === activeSheet.id && (
              <circle
                key={focusIssue.seq}
                data-testid="sch-focus-pulse"
                cx={focusIssue.issue.atGrid.x * GRID_PX}
                cy={focusIssue.issue.atGrid.y * GRID_PX}
                r="13"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2"
                pointerEvents="none"
              >
                <animate attributeName="r" values="42;13" dur="0.7s" repeatCount="3" fill="freeze" />
              </circle>
            )}
          </g>
        </svg>

        {/* Bottom-left Floating Zoom, Fit-to-Sheet & KiCad Selection Filter Cluster */}
        <div className="absolute bottom-3 left-3 z-10 flex items-end gap-2">
          <div className="flex items-center gap-0.5 px-1.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/95">
            <button
              type="button"
              onClick={() => zoomBy(0.8)}
              aria-label="Zoom Out"
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomBy(1.25)}
              aria-label="Zoom In"
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={fitSheetToViewport}
              aria-label="Fit Sheet"
              title="Fit Sheet"
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative z-20">
            {selFilterOpen && (
              <div
                data-testid="sch-selection-filter-popover"
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-full left-0 mb-1.5 w-44 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-xl p-2.5 space-y-1.5 text-[11px] z-30"
              >
                <div className="font-semibold text-[var(--text-primary)] pb-1 border-b border-[var(--border-subtle)]">
                  {t(lang, 'sch.selFilter')}
                </div>
                {(
                  [
                    { key: 'symbols', label: t(lang, 'sch.filter.symbols') },
                    { key: 'wires', label: t(lang, 'sch.filter.wires') },
                    { key: 'labels', label: t(lang, 'sch.filter.labels') },
                    { key: 'graphics', label: t(lang, 'sch.filter.graphics') },
                  ] as const
                ).map((row) => (
                  <label
                    key={row.key}
                    className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <input
                      type="checkbox"
                      checked={selFilter[row.key]}
                      onChange={() =>
                        setSelFilter((prev) => ({ ...prev, [row.key]: !prev[row.key] }))
                      }
                      className="accent-[#20B1C8]"
                    />
                    <span>{row.label}</span>
                  </label>
                ))}
              </div>
            )}
            <button
              type="button"
              data-testid="sch-selection-filter-btn"
              onClick={(e) => {
                e.stopPropagation();
                setSelFilterOpen((o) => !o);
              }}
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[11px] transition-colors ${
                selFilterOpen
                  ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-panel)]/95 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              {t(lang, 'sch.selFilter')}
            </button>
          </div>
        </div>

        {/* Bottom-right Legend (compact so it never collides with bottom-left zoom/filter controls) */}
        <div
          data-testid="sch-bottom-legend"
          className="absolute bottom-3 right-3 z-10 pointer-events-none flex items-center gap-2.5 px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 text-[10.5px] text-[var(--text-muted)]"
        >
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#E6A444]" />
            {t(lang, 'sch.physical')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#20B1C8]" />
            {t(lang, 'sch.simOnly')}
          </span>
          <span className="font-mono text-[10px] hidden xl:inline">
            {lang !== 'tr'
              ? 'Drag: Extend · Ctrl: Detach · W · R · Del'
              : 'Sürükle: Uzat · Ctrl: Ayır · W · R · Del'}
          </span>
        </div>
        </div>
      </div>

      {/* Multi-Sheet Schematic Page Tab Bar (KiCad / Altium Style) */}
      <div
        data-testid="schematic-sheet-tabs"
        className="h-8 px-2 border-t border-[var(--border-hairline)] bg-[var(--bg-panel)] flex items-center justify-between gap-3 shrink-0 overflow-hidden"
      >
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
          {sheets.map((sh, idx) => {
            const isActive = sh.id === activeSheet.id;
            const compCount = project.components.filter(
              (c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sh.id
            ).length;
            return (
              <div
                key={sh.id}
                data-testid={`sheet-tab-${sh.id}`}
                onClick={() => {
                  onSelectSheet(sh.id);
                  setSelectedWireUuid(null);
                }}
                onDoubleClick={() => {
                  setRenamingSheetId(sh.id);
                  setRenameDraft(sh.name);
                }}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t text-xs cursor-pointer transition-colors border shrink-0 ${
                  isActive
                    ? 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] border-b-transparent text-[#20B1C8] font-semibold'
                    : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
                }`}
              >
                <FileSpreadsheet className="w-3 h-3 opacity-80 shrink-0" />
                <span className="font-mono text-[10.5px] opacity-70">{idx + 1}.</span>
                {renamingSheetId === sh.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = renameDraft.trim();
                      if (trimmed) onRenameSheet(sh.id, trimmed);
                      setRenamingSheetId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const trimmed = renameDraft.trim();
                        if (trimmed) onRenameSheet(sh.id, trimmed);
                        setRenamingSheetId(null);
                      } else if (e.key === 'Escape') {
                        setRenamingSheetId(null);
                      }
                    }}
                    className="w-24 px-1 py-0 bg-[var(--bg-shell)] border border-[#20B1C8] rounded text-[11px] text-[var(--text-primary)] focus:outline-none"
                  />
                ) : (
                  <span className="whitespace-nowrap">{sh.name}</span>
                )}
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  ({sh.size}·{compCount})
                </span>
                {sheets.length > 1 && (
                  <button
                    type="button"
                    aria-label={`${sh.name} delete`}
                    title="Delete Sheet"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSheet(sh.id);
                    }}
                    className="ml-0.5 p-0.5 rounded opacity-60 hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-400"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            data-testid="add-sheet-btn"
            onClick={onAddSheet}
            title={t(lang, 'sch.newSheet')}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-[#E6A444] hover:bg-[#E6A444]/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'sch.newSheet')}
          </button>
        </div>

        <span className="hidden 2xl:inline text-[10.5px] font-mono text-[var(--text-muted)] truncate shrink-0">
          {t(lang, 'sch.multiSheetHint')}
        </span>
      </div>
      {menu && (() => {
        const m = menuItems(menu);
        return <ContextMenu x={menu.x} y={menu.y} title={m.title} items={m.items} onClose={() => setMenu(null)} />;
      })()}
    </div>
  );
};
