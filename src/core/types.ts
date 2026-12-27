export type ComponentRole = 'physical' | 'simulation-only';

export type ComponentCategory =
  | 'passive'
  | 'semiconductor'
  | 'ic'
  | 'power_mgmt'
  | 'connector'
  | 'rf'
  | 'electromechanical'
  | 'sensor'
  | 'source'
  | 'probe'
  | 'power';

export type SymbolType =
  | 'resistor'
  | 'capacitor'
  | 'cap_pol'
  | 'inductor'
  | 'ferrite'
  | 'potentiometer'
  | 'fuse'
  | 'opamp'
  | 'sma'
  | 'header2'
  | 'connector_multi'
  | 'usb_c'
  | 'vac'
  | 'vpulse'
  | 'probe'
  | 'gnd'
  | 'diode'
  | 'zener'
  | 'tvs'
  | 'led'
  | 'nmos'
  | 'pmos'
  | 'bjt_npn'
  | 'bjt_pnp'
  | 'ldo'
  | 'buck'
  | 'crystal'
  | 'switch'
  | 'buzzer'
  | 'relay'
  | 'mounting_hole'
  | 'vcc'
  | 'ic8'
  | 'ic_generic';

/**
 * Electrical pin types. `power` is the legacy catch-all; the ERC resolves it to
 * `power_in` / `power_out` from the symbol and pin name (see core/pinTypes.ts).
 */
export type PinElectricalType =
  | 'passive'
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'open_drain'
  | 'power'
  | 'power_in'
  | 'power_out'
  | 'no_connect'
  | 'rf';

export interface PinDefinition {
  number: string;
  name: string;
  type: PinElectricalType;
  /** Relative offset in schematic grid units (1 unit = 20px) */
  dx: number;
  dy: number;
}

export interface PadDefinition {
  pinNumber: string;
  /** Relative offset in mm from footprint origin */
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  shape: 'rect' | 'round' | 'oval';
  drillMm: number; // 0 for SMD
  /** Milled slot length along the pad's long axis; the slot width is `drillMm` */
  drillSlotLenMm?: number;
  /** Side relative to the footprint: 'B.Cu' is the opposite side (edge-launch parts) */
  layer: 'F.Cu' | 'B.Cu' | 'All';
}

export interface SupplierCrossRef {
  lcsc?: string;
  digikey?: string;
  mouser?: string;
  ozdisan?: string;
}

export interface FootprintDefinition {
  id: string;
  name: string;
  packageType: 'SMD' | 'THT' | 'RF-EDGE';
  courtyardW: number; // mm
  courtyardH: number; // mm
  pads: PadDefinition[];
  /** Mechanical body size (mm) for silkscreen/3D; derived from the courtyard when absent */
  bodyWMm?: number;
  bodyHMm?: number;
  /** Connector that is designed to hang over the board edge (skips courtyard-to-edge DRC) */
  edgeOverhang?: boolean;
  libraryId?: string;
  description?: string;
  sourceVendor?: 'HendeseLab' | 'UltraLibrarian' | 'EasyEDA/LCSC' | 'KiCad' | 'Custom';
}

export interface ComponentDefinition {
  id: string;
  name: string;
  nameTr: string;
  refPrefix: string;
  category: ComponentCategory;
  defaultRole: ComponentRole;
  symbol: SymbolType;
  defaultValue: string;
  unit: string;
  mpn: string;
  manufacturer: string;
  footprintId: string | null;
  spicePrefix: string;
  spicePinOrder: string[];
  license: string;
  datasheet: string;
  descriptionTr: string;
  pins: PinDefinition[];
  libraryId?: string;
  tags?: string[];
  specs?: string;
  jlcpcbClass?: 'Basic' | 'Extended';
  supplierCodes?: SupplierCrossRef;
}

export interface CustomLibraryPack {
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  sourceFormat:
    | 'hldlib'
    | 'kicad_sym'
    | 'kicad_mod'
    | 'ultralibrarian'
    | 'easyeda'
    | 'supplier_csv'
    | 'custom';
  createdAt: string;
  enabled: boolean;
  components: ComponentDefinition[];
  footprints: FootprintDefinition[];
}

export interface SchematicComponent {
  uuid: string;
  refdes: string;
  definitionId: string;
  value: string;
  /** Position in schematic grid units (1 unit = 20px) */
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  mirrored?: boolean;
  role: ComponentRole;
  footprintId: string | null;
  mpn: string;
  /** Optional multi-sheet owner ID (defaults to 'sheet-1') */
  sheetId?: string;
  /** Do Not Populate (DNP) flag for BOM/assembly variant control (PRJ-07 / FAB-02) */
  dnp?: boolean;
}

export interface SchematicWire {
  uuid: string;
  netName: string;
  /** Points in schematic grid units */
  points: Array<{ x: number; y: number }>;
  /** Optional multi-sheet owner ID (defaults to 'sheet-1') */
  sheetId?: string;
}

export type CopperLayer =
  | 'F.Cu'
  | 'In1.Cu'
  | 'In2.Cu'
  | 'In3.Cu'
  | 'In4.Cu'
  | 'In5.Cu'
  | 'In6.Cu'
  | 'B.Cu';

export interface StackupLayer {
  id: string;
  name: string;
  copperLayer?: CopperLayer;
  role: 'signal' | 'plane' | 'dielectric';
  material: string;
  thicknessMm: number;
  er?: number;
  color: string;
}

export type ImpedanceMode = 'single-ended' | 'differential';
export type ImpedanceTopology = 'microstrip' | 'stripline';

export interface ImpedanceSynthesisResult {
  topology: ImpedanceTopology;
  mode: ImpedanceMode;
  layer: CopperLayer;
  widthMm: number;
  spacingMm: number;
  targetZOhm: number;
  achievedZOhm: number;
  singleEndedZ0Ohm: number;
  erEff: number;
  dielectricHeightMm: number;
  propagationDelayPsPerCm: number;
  withinFabLimits: boolean;
}

export interface PcbFootprintInstance {
  uuid: string; // Matches SchematicComponent.uuid
  refdes: string;
  value: string;
  footprintId: string;
  /** Position stored in nanometers (integer) as per HLEDA-DOC-001 Section 05 */
  xNm: number;
  yNm: number;
  rotation: 0 | 90 | 180 | 270;
  layer: 'F.Cu' | 'B.Cu';
  /** Footprint placement lock (PCB-04): prevents accidental drag/move */
  locked?: boolean;
  /** Placed directly on the board (mounting hole, fiducial, logo); has no schematic symbol */
  boardOnly?: boolean;
}

export interface PcbTrack {
  uuid: string;
  netName: string;
  layer: CopperLayer;
  widthNm: number;
  points: Array<{ xNm: number; yNm: number }>;
}

export type ViaProtectionType = 'none' | 'tented' | 'plugged' | 'capped';

export interface PcbVia {
  uuid: string;
  netName: string;
  xNm: number;
  yNm: number;
  diameterNm: number;
  drillNm: number;
  /** IPC-4761 via protection finish (KiCad 10) */
  protection?: ViaProtectionType;
}

export interface PcbOutlinePoint {
  xMm: number;
  yMm: number;
}

export interface PcbCutout {
  uuid: string;
  shape: 'polygon' | 'circle' | 'rect';
  label?: string;
  points?: PcbOutlinePoint[];
  cxMm?: number;
  cyMm?: number;
  radiusMm?: number;
  xMm?: number;
  yMm?: number;
  wMm?: number;
  hMm?: number;
}

export interface PcbKeepoutZone {
  uuid: string;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  layer: CopperLayer | 'All';
  reason?: string;
  /** Free outline; xMm…hMm then hold its bounding box */
  polygonMm?: PcbOutlinePoint[];
  /** Things that may enter the area anyway; everything is kept out when absent */
  allow?: { tracks?: boolean; vias?: boolean; pour?: boolean };
  locked?: boolean;
}

/**
 * User-defined copper zone. Several zones may share a layer; higher `priority`
 * wins where they overlap. Without `polygonMm` the zone covers the whole board.
 */
export interface PcbCopperZone {
  uuid: string;
  name?: string;
  netName: string;
  layer: CopperLayer;
  polygonMm?: PcbOutlinePoint[];
  /** Openings cut into the outline */
  holesMm?: PcbOutlinePoint[][];
  priority?: number;
  locked?: boolean;
  /** Per-zone overrides of the board pour settings */
  config?: Partial<CopperPourConfig>;
}

/** Non-copper board layers, named as in KiCad's layer manager */
export type PcbTechLayer =
  | 'F.Adhes'
  | 'B.Adhes'
  | 'F.Paste'
  | 'B.Paste'
  | 'F.SilkS'
  | 'B.SilkS'
  | 'F.Mask'
  | 'B.Mask'
  | 'User.Drawings'
  | 'User.Comments'
  | 'User.Eco1'
  | 'User.Eco2'
  | 'Edge.Cuts'
  | 'Margin'
  | 'F.CrtYd'
  | 'B.CrtYd'
  | 'F.Fab'
  | 'B.Fab'
  | `User.${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export type PcbLayerId = CopperLayer | PcbTechLayer;

export type PcbGraphicKind =
  | 'line'
  | 'arc'
  | 'rect'
  | 'circle'
  | 'polygon'
  | 'bezier'
  | 'text'
  | 'textbox'
  | 'table'
  | 'dimension';

/**
 * Board drawing on any layer. On copper it is real (unconnected) copper, on mask
 * and paste an opening, on Edge.Cuts part of the board profile.
 */
export interface PcbGraphicItem {
  uuid: string;
  kind: PcbGraphicKind;
  layer: PcbLayerId;
  /** Start / first corner / circle centre / text centre / table corner */
  x1Mm: number;
  y1Mm: number;
  /** End / opposite corner */
  x2Mm?: number;
  y2Mm?: number;
  radiusMm?: number;
  widthMm?: number;
  /** arc: [start, point on arc, end] · bezier: [start, control, control, end] · polygon: corners */
  points?: PcbOutlinePoint[];
  filled?: boolean;
  text?: string;
  textHeightMm?: number;
  rotation?: number;
  /** Table cells, row by row */
  rows?: string[][];
  /** Distance of a dimension line from the measured points */
  offsetMm?: number;
  dimAxis?: 'aligned' | 'horizontal' | 'vertical';
  dimUnit?: 'mm' | 'mil' | 'in';
  locked?: boolean;
}

/** Item groups that may use their own grid instead of the general one */
export type PcbGridTarget = 'footprints' | 'tracks' | 'vias' | 'graphics' | 'text';

export interface PcbGridConfig {
  stepMm: number;
  /** Vertical step when it differs from the horizontal one */
  stepYMm?: number;
  unit: 'mm' | 'mil' | 'in';
  style: 'lines' | 'dots' | 'cross';
  snapEnabled: boolean;
  visible: boolean;
  originXMm: number;
  originYMm: number;
  /** User-defined steps added to the preset list */
  customStepsMm?: Array<{ xMm: number; yMm: number }>;
  overridesEnabled?: boolean;
  overrides?: Partial<Record<PcbGridTarget, number>>;
}

export interface BoardStackup {
  name: string;
  material: string;
  thicknessMm: number;
  copperThicknessUm: number;
  er: number;
  tanDelta: number;
  layers: number;
  /** Outer copper-to-reference-plane dielectric height (mm) for controlled impedance */
  prepregHeightMm?: number;
  /** Full layer-by-layer cross-section table */
  layerStack?: StackupLayer[];
}

export type SheetSize = 'A4' | 'A3' | 'A2' | 'A1';
export type SheetOrientation = 'landscape' | 'portrait';
export type RoutePosture = '45-deg' | '90-deg' | 'free';

export interface SchematicSheetConfig {
  size: SheetSize;
  orientation: SheetOrientation;
  company: string;
  date: string;
}

export interface SchematicSheet extends SchematicSheetConfig {
  id: string;
  name: string;
}

export type ThermalReliefConnection = 'thermal' | 'solid' | 'none';

export interface CopperPourConfig {
  /** Net assigned to the copper pour plane (defaults to 'GND') */
  netName?: string;
  /** Copper-to-foreign-pad/track isolation clearance in mm (checked by DRC-009) */
  clearanceMm: number;
  /** Thermal relief anti-pad air gap around connected pads in mm (checked by DRC-008) */
  thermalGapMm: number;
  /** Width of each thermal relief spoke bridge in mm (checked by DRC-008) */
  thermalSpokeWidthMm: number;
  /** Number of thermal relief spokes per connected pad (2 or 4, checked by DRC-008) */
  thermalSpokeCount: 2 | 4;
  /** Pad-to-plane connection mode ('thermal' | 'solid' | 'none') */
  connectionType: ThermalReliefConnection;
  /** Narrowest copper the pour may contain (default 0.2 mm) */
  minThicknessMm?: number;
  /** Copper that touches nothing of the net: drop it (default), keep it, or keep it from `islandMinMm2` on */
  islands?: 'remove' | 'keep' | 'min-area';
  islandMinMm2?: number;
  /** Shape of the outline's corners */
  corners?: 'sharp' | 'chamfer' | 'fillet';
  cornerMm?: number;
  /** Grid of lines instead of solid copper */
  hatch?: { lineMm: number; gapMm: number };
}

export interface PcbBoard {
  widthNm: number;
  heightNm: number;
  minTrackWidthNm: number;
  minClearanceNm: number;
  stackup: BoardStackup;
  gndPourEnabled?: boolean;
  gndPourLayer?: CopperLayer;
  /** Thermal relief & anti-pad clearance settings for copper pour (DRC-008 / DRC-009) */
  pourConfig?: CopperPourConfig;
  /** Additional copper zones (power planes, local pours) */
  zones?: PcbCopperZone[];
  /** Optional DXF/CAD imported or custom-drawn board perimeter polygon (Edge.Cuts) */
  outlinePolygonMm?: PcbOutlinePoint[];
  /** Optional internal milled cutouts & NPTH mounting holes (Edge.Cuts) */
  cutouts?: PcbCutout[];
  /** Copper/Via keepout restriction zones verified by DRC-007 */
  keepoutZones?: PcbKeepoutZone[];
  /**
   * Board drawings on every layer. When items exist on Edge.Cuts they are the
   * source of the board profile: outlinePolygonMm, cutouts and the board size
   * are derived from them (see core/boardOutline.ts).
   */
  graphics?: PcbGraphicItem[];
  /** Total shift applied to keep the profile's corner at (0, 0); keeps the view still */
  outlineShiftMm?: { x: number; y: number };
  /** Project-local custom footprints generated by IPC Footprint Wizard */
  customFootprints?: Record<string, FootprintDefinition>;
  /** Persisted PCB editor grid configuration */
  gridConfig?: PcbGridConfig;
  footprints: PcbFootprintInstance[];
  tracks: PcbTrack[];
  vias: PcbVia[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  module: 'Circuit' | 'PCB' | 'Simulation' | 'RF' | 'Project' | 'Manufacturing';
  detail: string;
}

export type SchematicUnit = 'mm' | 'mil' | 'in';

export type SchematicTool =
  | 'select'
  | 'wire'
  | 'bus'
  | 'pan'
  | 'delete'
  | 'no-connect'
  | 'junction'
  | 'net-label'
  | 'global-label'
  | 'text'
  | 'textbox'
  | 'rect'
  | 'circle'
  | 'line'
  | 'section-box'
  | 'free-block'
  | 'freehand'
  | 'sheet-block';

export type SchematicAnnotationType =
  | 'no-connect'
  | 'junction'
  | 'net-label'
  | 'global-label'
  | 'text'
  | 'textbox'
  | 'rect'
  | 'circle'
  | 'line'
  | 'bus'
  | 'section-box'
  | 'freehand'
  | 'sheet-block';

export interface SchematicAnnotation {
  uuid: string;
  type: SchematicAnnotationType;
  sheetId?: string;
  /** Primary grid point */
  x: number;
  y: number;
  /** Secondary grid point for rect/circle/line/textbox/section-box/sheet-block */
  x2?: number;
  y2?: number;
  /** Polyline grid points for bus or freehand strokes; corners of a section-box with a free outline */
  points?: Array<{ x: number; y: number }>;
  /** Label / text / section block title content */
  text?: string;
  /** Optional linked target sheet ID for KiCad-style hierarchical sheet-block */
  targetSheetId?: string;
  /** Optional custom stroke/text color */
  color?: string;
  /** Further lines under the title of a block */
  note?: string;
  /** Border of a block; solid when missing */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** Tint inside a block; on unless switched off */
  filled?: boolean;
  /** Title size in px at 100 % */
  fontSize?: number;
  /** Moving the block takes along everything that lies inside it */
  carry?: boolean;
}

export interface SchematicPreferences {
  showGrid: boolean;
  showCrosshair: boolean;
  showHopOver?: boolean;
  /** Names on wires; on unless switched off */
  showNetNames?: boolean;
  unit: SchematicUnit;
  gridStepMm: number;
  wireMode: 'ortho' | '45-deg' | 'free';
  fontScale: number;
}

export interface NetClass {
  id: string;
  name: string;
  minWidthMm: number;
  clearanceMm: number;
  viaDiameterMm: number;
  viaDrillMm: number;
  diffPairGapMm?: number;
  targetImpedanceOhm?: number;
  nets: string[];
}

export interface DesignRule {
  id: string;
  name: string;
  scopeType: 'board' | 'netclass' | 'net' | 'layer';
  scopeValue: string;
  priority: number;
  minWidthMm?: number;
  minClearanceMm?: number;
  minEdgeClearanceMm?: number;
  minAnnularRingMm?: number;
  /** Minimum copper pour isolation clearance around pads of this scope (DRC-009) */
  minPourClearanceMm?: number;
  /** Minimum thermal relief spoke width on connected power pads (DRC-008) */
  minThermalSpokeWidthMm?: number;
  /** Minimum number of thermal relief spokes on connected power pads (DRC-008) */
  minThermalSpokeCount?: number;
  /** Minimum thermal relief air-gap around connected power pads (DRC-008) */
  minThermalGapMm?: number;
  viaAllowed?: boolean;
  severity: 'error' | 'warning';
  enabled: boolean;
}

export interface RuleResolution {
  winningRuleId: string;
  winningRuleName: string;
  priority: number;
  minWidthMm: number;
  minClearanceMm: number;
  minEdgeClearanceMm: number;
  minAnnularRingMm: number;
  minPourClearanceMm: number;
  minThermalSpokeWidthMm: number;
  minThermalSpokeCount: number;
  minThermalGapMm: number;
  viaAllowed: boolean;
  explanation: string;
}

export interface RuleWaiver {
  id: string;
  ruleId: string;
  issueId: string;
  targetUuid?: string;
  reason: string;
  user: string;
  revision: number;
  createdAt: string;
  expiresAt?: string;
  targetFingerprint?: string;
}

export interface DesignVariant {
  id: string;
  name: string;
  description: string;
  dnpComponentUuids: string[];
  valueOverrides?: Record<string, string>;
}

export interface ProjectGraph {
  schemaVersion: 1;
  format: 'hleda-v1';
  uuid: string;
  revision: number;
  name: string;
  description: string;
  updatedAt: string;
  /** Legacy single-sheet config (mirrors active sheet for backwards compatibility) */
  sheet?: SchematicSheetConfig;
  /** Multi-sheet schematic pages (KiCad/Altium style) */
  sheets?: SchematicSheet[];
  activeSheetId?: string;
  components: SchematicComponent[];
  wires: SchematicWire[];
  /** KiCad-style schematic annotations: labels, global labels, no-connect flags, junctions, buses, text & graphics */
  annotations?: SchematicAnnotation[];
  /** Net classes & scoped design rules (SCH-06 / CHK-05 / RTE-06) */
  netClasses?: NetClass[];
  rules?: DesignRule[];
  /** Approved ERC/DRC rule waivers (CHK-07) */
  waivers?: RuleWaiver[];
  /** Design variants & DNP overrides (PRJ-07 / FAB-02) */
  variants?: DesignVariant[];
  activeVariantId?: string;
  pcb: PcbBoard;
  auditLog: AuditEntry[];
}

export interface LegacyAitiumProject {
  schema_version: 1;
  name: string;
  r_ohm: number;
  c_farad: number;
  v_in?: number;
  notes?: string;
}

export interface ExtractedNet {
  name: string;
  /** Every explicit name (wire, label, power port) found on this net; >1 distinct = conflict */
  aliases?: string[];
  /** Sheet-local label before it was made unique (same label on unconnected sheets) */
  localName?: string;
  pins: Array<{
    componentUuid: string;
    refdes: string;
    pinNumber: string;
    pinName: string;
    role: ComponentRole;
  }>;
}

export interface RuleIssue {
  id: string;
  ruleId: string;
  domain: 'ERC' | 'DRC';
  severity: 'error' | 'warning' | 'info';
  message: string;
  messageEn?: string;
  location: string;
  targetUuid?: string;
  /** Scoped rule ID that produced this check (CHK-05) */
  winningRuleId?: string;
  /** Board position of the violation (mm) for canvas markers and zoom-to-issue */
  atMm?: { x: number; y: number; layer?: CopperLayer };
  /** Schematic grid position of the violation for canvas markers */
  atGrid?: { x: number; y: number; sheetId: string };
  /** Active waiver metadata if suppressed by user approval (CHK-07) */
  waived?: boolean;
  waiverId?: string;
  waiverReason?: string;
}

export interface EcoChange {
  type: 'add' | 'remove' | 'update';
  componentUuid: string;
  refdes: string;
  summary: string;
  footprintId: string | null;
  value: string;
  oldValue?: string;
  oldFootprintId?: string | null;
  pinMapWarning?: string;
}

export interface CommandEnvelope {
  type: string;
  actor: 'user' | 'eco' | 'cli' | 'plugin';
  baseRevision: number;
  description: string;
  apply: (snapshot: ProjectGraph) => ProjectGraph;
}

export interface CommandResult {
  ok: boolean;
  revision: number;
  snapshotHash: string;
  project?: ProjectGraph;
  error?: string;
}

export interface Complex {
  re: number;
  im: number;
}

export interface AcPoint {
  freqHz: number;
  magDb: number;
  phaseDeg: number;
  magLinear: number;
  analyticalMagDb?: number;
}

export interface AcSimulationResult {
  engine: string;
  points: AcPoint[];
  fcHz: number | null;
  analyticalFcHz: number | null;
  maxDeviationDb: number | null;
  dcGainDb: number;
  probeNet: string;
  sourceRefdes: string;
  netlist: string;
  netlistHash: string;
  durationMs: number;
  converged: boolean;
  error?: string;
}

export interface TransientPoint {
  timeS: number;
  vin: number;
  vout: number;
}

export interface TransientSimulationResult {
  engine: string;
  points: TransientPoint[];
  tauS: number | null;
  riseTime1090S: number | null;
  voutSteady: number;
  durationMs: number;
  converged: boolean;
  error?: string;
}

export interface RfLoadMetrics {
  z0: number;
  rlOhm: number;
  xlOhm: number;
  gamma: Complex;
  gammaMag: number;
  gammaPhaseDeg: number;
  vswr: number;
  returnLossDb: number;
  s11Db: number;
  isActive: boolean;
}

export interface TouchstonePoint {
  freqHz: number;
  s11: Complex;
  s21?: Complex;
  s12?: Complex;
  s22?: Complex;
  kFactor?: number;
  deltaMag?: number;
  muFactor?: number;
}

export interface TouchstoneDataset {
  name: string;
  ports: 1 | 2;
  freqUnit: 'HZ' | 'KHZ' | 'MHZ' | 'GHZ';
  paramFormat: 'RI' | 'MA' | 'DB';
  z0: number;
  points: TouchstonePoint[];
  warnings: string[];
}

export interface MicrostripResult {
  z0Ohm: number;
  erEff: number;
  lambdaGMm: number;
  quarterWaveMm: number;
  electricalLenDeg: number;
  conductorLossDbPerCm: number;
  dielectricLossDbPerCm: number;
}

export type WorkspaceTab =
  | 'home'
  | 'design-hub'
  | 'analysis-hub'
  | 'schematic'
  | 'pcb'
  | 'simulation'
  | 'rf'
  | 'manufacturing'
  | 'library'
  | 'ai-studio'
  | 'guide';

export interface WorkspaceGroup {
  version: 1;
  name: string;
  activeProjectId: string;
  projects: ProjectGraph[];
}
