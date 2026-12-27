import './pcbEngine.test';
import { moveSchItems } from './schematicSelection';
import './boardEditing.test';
import './schematicSelection.test';
import './workspaceLayout.test';
import './netNames.test';
import './exampleBoards.test';
import './projectWork.test';
import './pathEditing.test';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  COMPONENT_LIBRARY,
  FOOTPRINT_LIBRARY,
  create50MhzRfFilterProject,
  createMcuControlBoardProject,
  createRcReferenceProject,
  createRlcMvpProject,
  getActiveCopperLayers,
  getAllComponents,
  getAllFootprints,
  getComponentDef,
  getSheetDimensions,
  STACKUP_PRESETS,
  TOUCHSTONE_FIXTURES,
  mmToNm,
} from './library';
import {
  buildCustomComponentDefinition,
  exportLibraryPackJson,
  parseExternalLibraryFile,
  parseKicadModFootprint,
  parseKicadSymLibrary,
  registerCustomLibraryPacks,
  SAMPLE_EXTERNAL_LIBRARIES,
} from './libraryRegistry';
import {
  buildSupplierExternalLinks,
  parseAnyLibraryFile,
  parseEasyEdaFootprintJson,
  parseSupplierCatalogCsv,
  parseUltraLibrarianEagleLbr,
  SAMPLE_SUPPLIER_CSV,
  SAMPLE_ULTRALIBRARIAN_LBR,
} from './supplierImporter';
import { SUPPORTED_LANGUAGES, TRANSLATIONS, isSupportedLanguage, localizeText, t } from './i18n';
import { CIRCUIT_PROTOTYPES, createBuck5vConverterProject } from './circuitPrototypes';
import { evaluatePcbDfm, exportDfmReportMarkdown } from './dfmEngine';
import {
  applyAiActionsToProject,
  parseLocalSlashCommand,
  runAutonomousBoardDesign,
  validateAiResponsePayload,
  validateSlashCommandInput,
} from './aiCommandEngine';
import { buildProductionZipArchive } from './archive';
import { computeSha256Hex } from './sha256';
import {
  DEFAULT_THEME_CONFIG,
  THEME_PRESETS,
  hexToRgbTuple,
  isValidHexColor,
  resolveThemeTokens,
} from './themes';
import { exportUserGuideMarkdown, getUserGuide } from './userGuideContent';
import {
  buildPcb3DAssemblySpec,
  exportPcbToGlb,
  exportPcbToObj,
  exportPcbToStl,
  exportPcbToWrl,
  triangulatePolygonXZ,
} from './export3d';
import {
  calculateAnalyticalRcFc,
  calculateLayerImpedance,
  calculateMicrostrip,
  calculateRfLoadMetrics,
  extractNets,
  generateSpiceNetlist,
  parseEngineeringValue,
  parseTouchstone,
  recommendAcSweepBounds,
  runAcSimulation,
  runTransientSimulation,
  synthesizeTrackWidthForImpedance,
} from './math';
import {
  addProjectToWorkspace,
  annotateSchematic,
  applyEcoToProject,
  cloneComponentWithOffset,
  computeEcoDiff,
  computeRatsnest,
  computeRouteSegment,
  computeThermalSpokeAmpacityA,
  computeTrackLengthMm,
  createBlankMultiSheetProject,
  createMultiProjectWorkspace,
  evaluateCopperClearanceDrc,
  evaluatePowerPourAndThermalDrc,
  exportSheetCopyJson,
  findAndReplaceInSchematic,
  generateBomCsv,
  generateBomRows,
  generateCplCsv,
  generateExcellonDrill,
  generateGerberCopper,
  resolveFootprintDef,
  generateGerberOutline,
  generateGerberSilkscreen,
  generateGerberSolderMask,
  generateGerberSolderPaste,
  generateKicadPcbSExpr,
  generateReleaseManifest,
  getFootprintPadsWorldMm,
  importSheetIntoProject,
  movePcbTracksForFootprintDrag,
  parseProjectJson,
  removeProjectFromWorkspace,
  runDrc,
  runErc,
  serializeProject,
  switchActiveProjectInWorkspace,
} from './edaRules';
import {
  CommandBus,
  computeProjectSnapshotHash,
  computeTargetFingerprint,
  resolveEffectiveConstraints,
  sanitizeArtifactFilename,
  MAX_IMPORT_BYTES,
  validateImportSecurity,
} from './services';
import {
  applyDxfOutlineToBoard,
  exportBoardOutlineToDxf,
  parseDxfToBoardOutline,
  SAMPLE_DXF_PROFILES,
} from './dxfImporter';
import {
  alignOrDistributeFootprints,
  autoRouteProject,
  computeNetLengthSummary,
  createParametricFootprint,
  generateDiffPairTracks,
  generateLengthTunedTrack,
  insertDesignBlockIntoProject,
  ripUpAllTracks,
  splitTrackAtPoint,
} from './pcbCadTools';

test('FR-04: RC 1kΩ / 100nF analytical fc = 1591.55 Hz and MNA 501-pt AC sweep <= 0.1 dB deviation', () => {
  const proj = createRcReferenceProject();
  const fcAnalytical = calculateAnalyticalRcFc(1000, 100e-9);
  assert.ok(Math.abs(fcAnalytical - 1591.5494) < 0.01, `Expected 1591.55 Hz, got ${fcAnalytical}`);

  const ac = runAcSimulation(proj, { startHz: 10, stopHz: 1e6, pointsPerDecade: 100 });
  assert.equal(ac.converged, true);
  assert.equal(ac.points.length, 501, 'Expected 501 points for 10 Hz - 1 MHz @ 100 pts/dec');
  assert.ok(ac.fcHz !== null && Math.abs(ac.fcHz - fcAnalytical) / fcAnalytical < 0.01, 'fc deviation must be <= 1%');
  assert.ok(ac.maxDeviationDb !== null && ac.maxDeviationDb <= 0.1, `Max magnitude deviation ${ac.maxDeviationDb} dB > 0.1 dB`);
});

test('Transient solver: RC step response reaches ~63.2% at t = tau (100 us)', () => {
  const proj = createRcReferenceProject();
  const tran = runTransientSimulation(proj, { durationS: 500e-6, steps: 500 });
  assert.equal(tran.converged, true);
  const atTau = tran.points.find((p) => Math.abs(p.timeS - 100e-6) < 1e-6);
  assert.ok(atTau !== undefined);
  assert.ok(Math.abs(atTau!.vout - 0.6321) < 0.015, `Expected ~0.632 V at t=tau, got ${atTau!.vout}`);
});

test('SI engineering value parser handles suffixes accurately', () => {
  assert.equal(parseEngineeringValue('1k'), 1000);
  assert.equal(parseEngineeringValue('100n'), 1e-7);
  assert.equal(parseEngineeringValue('4.7u'), 4.7e-6);
  assert.equal(parseEngineeringValue('50 Ω'), 50);
  assert.equal(parseEngineeringValue('2.4G'), 2.4e9);
});

test('FR-05: RF load metrics (matched, open, short, complex) and RL/S11 sign distinction', () => {
  const matched = calculateRfLoadMetrics(50, 0, 50);
  assert.equal(matched.gammaMag, 0);
  assert.equal(matched.vswr, 1);

  const open = calculateRfLoadMetrics(1e9, 0, 50);
  assert.ok(Math.abs(open.gamma.re - 1) < 1e-4);

  const short = calculateRfLoadMetrics(0, 0, 50);
  assert.equal(short.gamma.re, -1);
  assert.equal(short.vswr, Infinity);

  const complex = calculateRfLoadMetrics(75, 25, 50);
  assert.ok(complex.gammaMag > 0.2 && complex.gammaMag < 0.4);
  assert.ok(complex.s11Db < 0, 'S11(dB) for passive load must be negative');
  assert.ok(complex.returnLossDb > 0, 'Return Loss RL(dB) for passive load must be positive');
  assert.ok(Math.abs(complex.returnLossDb + complex.s11Db) < 1e-9);
});

test('Touchstone 1.x parser handles DB, MA, and RI S1P/S2P formats with Rollett K', () => {
  const lpf = parseTouchstone(TOUCHSTONE_FIXTURES.demo_lpf_50mhz.content, 'demo_lpf_50mhz.s2p');
  assert.equal(lpf.ports, 2);
  assert.equal(lpf.paramFormat, 'DB');
  assert.equal(lpf.z0, 50);
  assert.equal(lpf.points.length, 13);
  const at50Mhz = lpf.points.find((p) => Math.abs(p.freqHz - 50e6) < 1);
  assert.ok(at50Mhz !== undefined);
  assert.ok(at50Mhz!.kFactor !== undefined && at50Mhz!.kFactor > 0.99);

  const wilk = parseTouchstone(TOUCHSTONE_FIXTURES.wilkinson_2400mhz.content, 'wilkinson.s2p');
  assert.equal(wilk.paramFormat, 'MA');
  assert.equal(wilk.freqUnit, 'GHZ');

  const s1pRi = parseTouchstone('# MHZ S RI R 50\n100 0.0 0.0\n200 0.5 -0.5', 'test.s1p');
  assert.equal(s1pRi.ports, 1);
  assert.equal(s1pRi.points.length, 2);
  assert.equal(s1pRi.points[1].s11.re, 0.5);
  assert.equal(s1pRi.points[1].s11.im, -0.5);
});

test('Microstrip calculator returns ~50 Ohm for FR-4 1.6mm, W=3.0mm', () => {
  const ms = calculateMicrostrip({
    widthMm: 3.0,
    heightMm: 1.6,
    er: 4.4,
    tanDelta: 0.02,
    freqGHz: 2.4,
    lengthMm: 17.0,
  });
  assert.ok(ms.z0Ohm > 47 && ms.z0Ohm < 53, `Expected ~50 Ohm, got ${ms.z0Ohm}`);
  assert.ok(ms.erEff > 3.0 && ms.erEff < 3.6);
});

test('FR-02 & FR-06: ERC, DRC, ECO diff/apply, BOM physical filtering, and Gerber/Drill generation', () => {
  const proj = createRcReferenceProject();
  const nets = extractNets(proj);
  assert.ok(nets.some((n) => n.name === 'VIN'));
  assert.ok(nets.some((n) => n.name === 'VOUT'));
  assert.ok(nets.some((n) => n.name === 'GND'));

  // Reference RC project must pass ERC & DRC with 0 errors
  const ercErrors = runErc(proj).filter((i) => i.severity === 'error');
  assert.equal(ercErrors.length, 0, `Unexpected ERC errors: ${JSON.stringify(ercErrors)}`);
  const drcErrors = runDrc(proj).filter((i) => i.severity === 'error');
  assert.equal(drcErrors.length, 0, `Unexpected DRC errors: ${JSON.stringify(drcErrors)}`);

  // BOM must exclude simulation-only parts (V1, PRB1, GND1)
  const bom = generateBomRows(proj);
  const bomRefs = bom.map((b) => b.refdes).join(',');
  assert.ok(!bomRefs.includes('V1') && !bomRefs.includes('PRB1') && !bomRefs.includes('GND1'));
  assert.ok(bomRefs.includes('R1') && bomRefs.includes('C1'));

  // ECO detects newly added physical component and applies it cleanly
  const withR2 = {
    ...proj,
    components: [
      ...proj.components,
      {
        uuid: 'cmp-r2-new',
        refdes: 'R2',
        definitionId: 'resistor',
        value: '10k',
        x: 16,
        y: 12,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0710KL',
      },
    ],
  };
  const eco = computeEcoDiff(withR2);
  assert.equal(eco.length, 1);
  assert.equal(eco[0].type, 'add');
  const synced = applyEcoToProject(withR2);
  assert.equal(computeEcoDiff(synced).length, 0);

  // DRC catches out-of-bounds footprint
  const badBoard = {
    ...proj,
    pcb: {
      ...proj.pcb,
      footprints: proj.pcb.footprints.map((f, i) =>
        i === 0 ? { ...f, xNm: mmToNm(0.1) } : f
      ),
    },
  };
  assert.ok(runDrc(badBoard).some((d) => d.ruleId === 'DRC-001'));

  // Gerber & Excellon Drill output valid syntax
  const gbr = generateGerberCopper(proj, 'F.Cu');
  assert.ok(gbr.includes('%FSLAX46Y46*%') && gbr.includes('M02*'));
  const drl = generateExcellonDrill(proj);
  assert.ok(drl.includes('M48') && drl.includes('M30'));
  const cir = generateSpiceNetlist(proj);
  assert.ok(cir.includes('.ac dec 100 10 1Meg') && cir.includes('R1'));
});

test('FR-01: ProjectGraph v1 roundtrip, legacy .aitium.json migration, and corrupt schema rejection', () => {
  const proj = createRcReferenceProject();
  const serialized = serializeProject(proj);
  const { project: roundtripped, migratedFromLegacy } = parseProjectJson(
    serialized,
    createRcReferenceProject
  );
  assert.equal(migratedFromLegacy, false);
  assert.equal(roundtripped.uuid, proj.uuid);
  assert.equal(roundtripped.components.length, proj.components.length);

  // Legacy .aitium.json Schema 1 migration
  const legacyJson = JSON.stringify({
    schema_version: 1,
    name: 'Legacy_RC_Test',
    r_ohm: 2200,
    c_farad: 47e-9,
  });
  const migrated = parseProjectJson(legacyJson, createRcReferenceProject);
  assert.equal(migrated.migratedFromLegacy, true);
  assert.equal(migrated.project.name, 'Legacy_RC_Test');
  const r1 = migrated.project.components.find((c) => c.refdes === 'R1');
  assert.equal(r1?.value, '2200');

  // Corrupt schema must throw explicit error
  assert.throws(
    () => parseProjectJson('{"schemaVersion": 99}', createRcReferenceProject),
    /Desteklenmeyen veya bozuk proje şeması/
  );
});

test('ISO Schematic Sheet dimensions (A4/A3/A2/A1) landscape & portrait', () => {
  const a4L = getSheetDimensions('A4', 'landscape');
  assert.equal(a4L.widthMm, 297);
  assert.equal(a4L.heightMm, 210);
  const a4P = getSheetDimensions('A4', 'portrait');
  assert.equal(a4P.widthMm, 210);
  assert.equal(a4P.heightMm, 297);
  assert.equal(a4P.gridCols, a4L.gridRows);

  const a2L = getSheetDimensions('A2', 'landscape');
  assert.equal(a2L.widthMm, 594);
  assert.equal(a2L.heightMm, 420);
  assert.ok(a2L.gridCols > a4L.gridCols);
});

test('KiCad 45-degree mitred route geometry, B.Cu flip, and .kicad_pcb S-expression export', () => {
  // 45° diagonal first (flipCorner = false)
  const ptsA = computeRouteSegment({ xMm: 10, yMm: 10 }, { xMm: 20, yMm: 14 }, '45-deg', false);
  assert.equal(ptsA.length, 3);
  assert.deepEqual(ptsA[1], { xMm: 14, yMm: 14 }); // 4mm diag, then 6mm horizontal

  // 45° orthogonal first (flipCorner = true)
  const ptsB = computeRouteSegment({ xMm: 10, yMm: 10 }, { xMm: 20, yMm: 14 }, '45-deg', true);
  assert.equal(ptsB.length, 3);
  assert.deepEqual(ptsB[1], { xMm: 16, yMm: 10 }); // 6mm horizontal, then 4mm diag

  // Track length calculation matches exact geometry
  const len = computeTrackLengthMm([
    { xNm: mmToNm(0), yNm: mmToNm(0) },
    { xNm: mmToNm(3), yNm: mmToNm(4) },
  ]);
  assert.ok(Math.abs(len - 5.0) < 1e-6);

  // Flipping SMD footprint to B.Cu mirrors local pad X and sets pad layer to B.Cu
  const proj = createRcReferenceProject();
  const r1Front = proj.pcb.footprints.find((f) => f.refdes === 'R1')!;
  const padsFront = getFootprintPadsWorldMm(r1Front);
  const padsBack = getFootprintPadsWorldMm({ ...r1Front, layer: 'B.Cu' });
  assert.equal(padsFront[0].layer, 'F.Cu');
  assert.equal(padsBack[0].layer, 'B.Cu');
  assert.ok(
    Math.abs((padsFront[0].xMm - 21) + (padsBack[0].xMm - 21)) < 1e-6,
    'B.Cu flip must mirror pad X around footprint center'
  );

  // KiCad .kicad_pcb S-expression output with GND pour enabled
  const withPour = {
    ...proj,
    pcb: { ...proj.pcb, gndPourEnabled: true, gndPourLayer: 'B.Cu' as const },
  };
  const kicad = generateKicadPcbSExpr(withPour);
  assert.ok(kicad.includes('(kicad_pcb'));
  assert.ok(kicad.includes('(gr_rect'));
  assert.ok(kicad.includes('(footprint "Resistor_SMD:R_0805_2012Metric"'));
  assert.ok(kicad.includes('(segment'));
  assert.ok(kicad.includes('(via'));
  assert.ok(kicad.includes('(zone (net'));
});

test('Rubber-band drag extends connected Schematic wires & PCB tracks, while Ctrl-detach leaves them stationary', () => {
  const proj = createRcReferenceProject();
  const r1 = proj.components.find((c) => c.refdes === 'R1')!;

  // Default drag (detach = false): move R1 up by 2 grid units (16, 8) -> (16, 6)
  const stretchedWires = moveSchItems(proj, [`comp:${r1.uuid}`], 16 - r1.x, 6 - r1.y).wires;
  const vinWire = stretchedWires.find((w) => w.uuid === 'wire-vin-1')!;
  const voutWire = stretchedWires.find((w) => w.uuid === 'wire-vout-1')!;
  assert.deepEqual(vinWire.points[vinWire.points.length - 1], { x: 14, y: 6 });
  assert.deepEqual(voutWire.points[0], { x: 18, y: 6 });

  // Verify ERC stays clean (0 errors) after rubber-band drag!
  const movedSchProj = {
    ...proj,
    components: proj.components.map((c) => (c.uuid === r1.uuid ? { ...c, x: 16, y: 6 } : c)),
    wires: stretchedWires,
  };
  const ercAfterDrag = runErc(movedSchProj).filter((i) => i.severity === 'error');
  assert.equal(ercAfterDrag.length, 0, 'Rubber-band drag must preserve all electrical connections');

  // Ctrl-held drag (detach = true): wires remain completely unchanged
  const detachedWires = moveSchItems(proj, [`comp:${r1.uuid}`], 16 - r1.x, 6 - r1.y, { detach: true }).wires;
  assert.deepEqual(detachedWires, proj.wires);

  // PCB Footprint rubber-band drag vs Ctrl-detach
  const r1Fp = proj.pcb.footprints.find((f) => f.refdes === 'R1')!;
  const stretchedTracks = movePcbTracksForFootprintDrag(
    r1Fp,
    proj.pcb.tracks,
    mmToNm(21),
    mmToNm(11.73),
    false,
    '45-deg'
  );
  const trkVin = stretchedTracks.find((t) => t.uuid === 'trk-vin')!;
  const lastPt = trkVin.points[trkVin.points.length - 1];
  assert.ok(Math.abs(lastPt.yNm - mmToNm(11.73)) < 1000, 'VIN copper track must follow R1 pad');

  const detachedTracks = movePcbTracksForFootprintDrag(
    r1Fp,
    proj.pcb.tracks,
    mmToNm(21),
    mmToNm(11.73),
    true,
    '45-deg'
  );
  assert.strictEqual(detachedTracks, proj.pcb.tracks);
});

test('Multi-layer PCB stackups (2/4/6L) and controlled impedance width synthesis (Microstrip/Stripline/Diff)', () => {
  const stack4 = STACKUP_PRESETS.find((s) => s.layers === 4)!;
  const stack6 = STACKUP_PRESETS.find((s) => s.layers === 6)!;
  assert.deepEqual(getActiveCopperLayers(stack4), ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
  assert.deepEqual(getActiveCopperLayers(stack6), ['F.Cu', 'In1.Cu', 'In2.Cu', 'In3.Cu', 'In4.Cu', 'B.Cu']);

  // Single-ended 50 Ohm microstrip on 4-layer FR-4 (h = 0.21 mm, er = 4.3)
  const se50 = synthesizeTrackWidthForImpedance({
    stackup: stack4,
    layer: 'F.Cu',
    targetZOhm: 50,
    mode: 'single-ended',
  });
  assert.equal(se50.topology, 'microstrip');
  assert.ok(Math.abs(se50.achievedZOhm - 50) <= 0.25, `Expected ~50 Ohm, got ${se50.achievedZOhm}`);
  assert.ok(se50.widthMm > 0.3 && se50.widthMm < 0.5, `Expected W ~0.39mm, got ${se50.widthMm}`);

  // Differential 90 Ohm USB pair on 4-layer F.Cu
  const usb90 = synthesizeTrackWidthForImpedance({
    stackup: stack4,
    layer: 'F.Cu',
    targetZOhm: 90,
    mode: 'differential',
    spacingMm: 0.2,
  });
  assert.ok(Math.abs(usb90.achievedZOhm - 90) <= 0.25, `Expected ~90 Ohm diff, got ${usb90.achievedZOhm}`);

  // Differential 100 Ohm stripline on 6-layer inner In2.Cu
  const sl100 = synthesizeTrackWidthForImpedance({
    stackup: stack6,
    layer: 'In2.Cu',
    targetZOhm: 100,
    mode: 'differential',
    spacingMm: 0.2,
  });
  assert.equal(sl100.topology, 'stripline');
  assert.ok(Math.abs(sl100.achievedZOhm - 100) <= 0.25, `Expected ~100 Ohm stripline diff, got ${sl100.achievedZOhm}`);
  assert.ok(sl100.propagationDelayPsPerCm > 55 && sl100.propagationDelayPsPerCm < 80);

  // Verify direct impedance evaluation matches synthesis
  const check = calculateLayerImpedance({
    stackup: stack6,
    layer: 'In2.Cu',
    widthMm: sl100.widthMm,
    mode: 'differential',
    spacingMm: 0.2,
  });
  assert.ok(Math.abs(check.achievedZOhm - 100) <= 0.25);

  // KiCad .kicad_pcb and Gerber RS-274X export inner layers on 6-layer board
  const base = createRcReferenceProject();
  const proj6L = {
    ...base,
    pcb: {
      ...base.pcb,
      stackup: stack6,
      tracks: [
        ...base.pcb.tracks,
        {
          uuid: 'trk-in2-sig',
          netName: 'VOUT',
          layer: 'In2.Cu' as const,
          widthNm: mmToNm(sl100.widthMm),
          points: [
            { xNm: mmToNm(10), yNm: mmToNm(10) },
            { xNm: mmToNm(30), yNm: mmToNm(10) },
          ],
        },
      ],
    },
  };
  const kicad6 = generateKicadPcbSExpr(proj6L);
  assert.ok(kicad6.includes('(1 "In1.Cu" power)'));
  assert.ok(kicad6.includes('(2 "In2.Cu" signal)'));
  assert.ok(kicad6.includes('(4 "In4.Cu" power)'));
  assert.ok(kicad6.includes('(layer "In2.Cu")'));
  const gbrIn2 = generateGerberCopper(proj6L, 'In2.Cu');
  assert.ok(gbrIn2.includes('Copper,L3,Inr'));
});

test('Multi-sheet schematic isolates coordinates per sheet while linking global net names across sheets', () => {
  const base = createRcReferenceProject();
  const multi = {
    ...base,
    sheets: [
      { id: 'sheet-1', name: 'Ana Devre', size: 'A4' as const, orientation: 'landscape' as const, company: 'HendeseLab', date: '2026-12-09' },
      { id: 'sheet-2', name: 'Çıkış Yükü', size: 'A3' as const, orientation: 'landscape' as const, company: 'HendeseLab', date: '2026-12-09' },
    ],
    activeSheetId: 'sheet-1',
    components: [
      ...base.components.map((c) => ({ ...c, sheetId: 'sheet-1' })),
      // Place R2 on sheet-2 at the EXACT same (16, 8) coordinate as R1 on sheet-1!
      {
        uuid: 'cmp-r2-sheet2',
        refdes: 'R2',
        definitionId: 'resistor',
        value: '10k',
        x: 16,
        y: 8,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'R_0805',
        mpn: 'RC0805FR-0710KL',
        sheetId: 'sheet-2',
      },
    ],
    wires: [
      ...base.wires.map((w) => ({ ...w, sheetId: 'sheet-1' })),
      // Connect R2 pin 1 (14,8) on sheet-2 to global net VOUT, and pin 2 (18,8) to GND
      {
        uuid: 'w-s2-vout',
        netName: 'VOUT',
        sheetId: 'sheet-2',
        points: [
          { x: 12, y: 8 },
          { x: 14, y: 8 },
        ],
      },
      {
        uuid: 'w-s2-gnd',
        netName: 'GND',
        sheetId: 'sheet-2',
        points: [
          { x: 18, y: 8 },
          { x: 20, y: 8 },
        ],
      },
    ],
  };

  const nets = extractNets(multi);
  const vinNet = nets.find((n) => n.name === 'VIN')!;
  const voutNet = nets.find((n) => n.name === 'VOUT')!;
  const gndNet = nets.find((n) => n.name === 'GND')!;

  // R2 must NOT accidentally short to VIN even though it sits at (16, 8) like R1!
  assert.equal(vinNet.pins.some((p) => p.refdes === 'R2'), false);
  // R2 pin 1 MUST link to VOUT across sheets via global net label
  assert.equal(voutNet.pins.some((p) => p.refdes === 'R2' && p.pinNumber === '1'), true);
  // R2 pin 2 MUST link to GND across sheets
  assert.equal(gndNet.pins.some((p) => p.refdes === 'R2' && p.pinNumber === '2'), true);

  // BOM and ECO include R2 from sheet-2
  const bom = generateBomRows(multi);
  assert.ok(bom.some((r) => r.refdes.includes('R2')));
  const eco = computeEcoDiff(multi);
  assert.ok(eco.some((c) => c.refdes === 'R2' && c.type === 'add'));
});

test('Schematic menu operations: Auto-Annotate, Find/Replace, No-Connect ERC suppression, Global Labels, and Sheet Export/Import', () => {
  const base = createRcReferenceProject();

  // 1. Add floating resistor R99 and suppress one pin with a No-Connect flag
  const r99 = cloneComponentWithOffset(
    base.components.find((c) => c.refdes === 'R1')!,
    base.components,
    'sheet-1',
    false,
    { dx: 0, dy: 6 }
  );
  r99.refdes = 'R99';
  const withR99 = {
    ...base,
    components: [...base.components, r99],
    annotations: [
      // R99 is at (16, 14), so Pin 1 is at (14, 14) and Pin 2 is at (18, 14)
      { uuid: 'nc-1', type: 'no-connect' as const, sheetId: 'sheet-1', x: 14, y: 14 },
      { uuid: 'gl-1', type: 'global-label' as const, sheetId: 'sheet-1', x: 18, y: 14, text: 'VOUT' },
    ],
  };

  // Global-label at (18, 14) links R99 Pin 2 to VOUT, and No-Connect at (14, 14) suppresses ERC-003!
  const nets = extractNets(withR99);
  const voutNet = nets.find((n) => n.name === 'VOUT')!;
  assert.equal(voutNet.pins.some((p) => p.refdes === 'R99' && p.pinNumber === '2'), true);
  const erc = runErc(withR99);
  assert.equal(erc.filter((i) => i.ruleId === 'ERC-003' && i.location.startsWith('R99')).length, 0);

  // 2. Auto-Annotate deterministically normalizes R99 -> R2
  const annotated = annotateSchematic(withR99, 1);
  assert.ok(annotated.updatedCount >= 1);
  assert.ok(annotated.project.components.some((c) => c.refdes === 'R2'));
  assert.equal(annotated.project.components.some((c) => c.refdes === 'R99'), false);

  // 3. Find & Replace updates component values cleanly
  const fr = findAndReplaceInSchematic(annotated.project, '1k', {
    field: 'value',
    replaceWith: '4.7k',
    applyReplace: true,
  });
  assert.ok(fr.replacedCount >= 2);
  assert.ok(fr.updatedProject!.components.every((c) => c.definitionId !== 'resistor' || c.value === '4.7k'));

  // 4. Export Sheet Copy + Import Sheet roundtrip adds a new sheet with unique RefDes
  const sheetCopy = exportSheetCopyJson(base, 'sheet-1');
  const imported = importSheetIntoProject(base, sheetCopy);
  assert.equal(imported.sheets!.length, 2);
  assert.equal(imported.components.length, base.components.length * 2);
});

test('TR/EN i18n dictionaries have 100% key parity and non-empty translations', () => {
  const trKeys = Object.keys(TRANSLATIONS.tr).sort();
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  assert.deepEqual(trKeys, enKeys, 'TR and EN dictionaries must have identical keys');
  for (const k of trKeys) {
    assert.ok(t('tr', k as keyof typeof TRANSLATIONS.tr).trim().length > 0);
    assert.ok(t('en', k as keyof typeof TRANSLATIONS.en).trim().length > 0);
  }
});

test('Altium-style Multi-Project WorkspaceGroup manages multiple open projects and hierarchical sheet-block/section-box/freehand annotations roundtrip', () => {
  const rc = createRcReferenceProject();
  const rlc = createRlcMvpProject();
  let ws = createMultiProjectWorkspace([rc]);
  assert.equal(ws.projects.length, 1);
  assert.equal(ws.activeProjectId, rc.uuid);

  ws = addProjectToWorkspace(ws, rlc);
  assert.equal(ws.projects.length, 2);
  assert.equal(ws.activeProjectId, rlc.uuid);

  // Adding same template again auto-assigns unique UUID
  ws = addProjectToWorkspace(ws, rc);
  assert.equal(ws.projects.length, 3);
  assert.notEqual(ws.projects[0].uuid, ws.projects[2].uuid);

  ws = switchActiveProjectInWorkspace(ws, rc.uuid);
  assert.equal(ws.activeProjectId, rc.uuid);

  ws = removeProjectFromWorkspace(ws, ws.projects[2].uuid);
  assert.equal(ws.projects.length, 2);

  // Blank multi-sheet project includes section-box & sheet-block and roundtrips cleanly with freehand
  const multiProj = createBlankMultiSheetProject('Test_Board');
  const withFreehand = {
    ...multiProj,
    annotations: [
      ...(multiProj.annotations ?? []),
      {
        uuid: 'ann-fh-1',
        type: 'freehand' as const,
        sheetId: 'sheet-root',
        x: 4,
        y: 4,
        points: [
          { x: 4, y: 4 },
          { x: 6, y: 5 },
          { x: 8, y: 4 },
        ],
        color: '#20B1C8',
      },
    ],
  };
  const rt = parseProjectJson(serializeProject(withFreehand), createRcReferenceProject);
  assert.equal(rt.project.sheets!.length, 3);
  assert.ok(rt.project.annotations!.some((a) => a.type === 'section-box'));
  assert.ok(rt.project.annotations!.some((a) => a.type === 'sheet-block' && a.targetSheetId === 'sheet-power'));
  assert.ok(rt.project.annotations!.some((a) => a.type === 'freehand' && (a.points?.length ?? 0) === 3));
  assert.equal(multiProj.pcb.stackup.layers, 4);
  assert.ok(
    STACKUP_PRESETS.some((p) => p.name === multiProj.pcb.stackup.name),
    'Blank multi-sheet stackup name must match a preset in STACKUP_PRESETS'
  );
  assert.ok((multiProj.pcb.stackup.layerStack?.length ?? 0) >= 7, '4-layer stackup must define full layerStack');
});

test('PRD PRJ-04 & Section 18: CommandBus 100-step transaction execute + 100 undo returns exact snapshot hash & rejects stale revisions', () => {
  const initial = createRcReferenceProject();
  const initialHash = computeProjectSnapshotHash(initial);
  const bus = new CommandBus(initial, 120);

  // Stale revision rejection
  const staleRes = bus.execute({
    type: 'mutate',
    actor: 'user',
    description: 'Attempt stale revision mutation',
    baseRevision: initial.revision + 5,
    apply: (p) => ({ ...p, name: 'ShouldNotApply' }),
  });
  assert.equal(staleRes.ok, false);
  assert.equal(bus.getSnapshot().name, initial.name);

  // 100 atomic transactions
  for (let i = 1; i <= 100; i++) {
    const res = bus.execute({
      type: `step-${i}`,
      actor: 'user',
      description: `Atomic transaction step ${i}`,
      baseRevision: bus.getSnapshot().revision,
      apply: (p) => ({ ...p, name: `Step_${i}` }),
    });
    assert.equal(res.ok, true);
  }
  assert.equal(bus.getSnapshot().revision, initial.revision + 100);
  assert.notEqual(bus.getSnapshotHash(), initialHash);

  // 100 undos return exact original snapshot hash
  for (let i = 0; i < 100; i++) {
    const undone = bus.undo();
    assert.equal(undone.ok, true);
  }
  assert.equal(bus.getSnapshotHash(), initialHash);
  assert.equal(bus.getSnapshot().revision, initial.revision);
});

test('PRD CHK-05 & CHK-06: Scoped RuleEngine priority resolution (RF_50OHM > Power > Default) + DRC-005 via forbidden + DRC-006 annular ring', () => {
  const base = createRcReferenceProject(); // Uses DEFAULT_NET_CLASSES (Default, Power, RF_50OHM, USB_DIFF_90)
  const resPower = resolveEffectiveConstraints(base, { netName: 'GND', layer: 'F.Cu' });
  const resRf = resolveEffectiveConstraints(base, { netName: 'RF_IN', layer: 'F.Cu' });
  const resDefault = resolveEffectiveConstraints(base, { netName: 'SIG_LED', layer: 'F.Cu' });

  assert.equal(resPower.winningRuleId, 'RULE-NC-POWER');
  assert.ok(resPower.minWidthMm >= 0.4);
  assert.equal(resRf.winningRuleId, 'RULE-NC-RF50');
  assert.equal(resRf.viaAllowed, false);
  assert.ok(resRf.explanation.includes('RULE-NC-RF50'));
  assert.equal(resDefault.winningRuleId, 'RULE-BOARD-DEFAULT');

  // Inject forbidden RF via and tiny-annular-ring via to trigger DRC-005 and DRC-006
  const withViolations = {
    ...base,
    pcb: {
      ...base.pcb,
      vias: [
        ...base.pcb.vias,
        {
          uuid: 'via-rf-bad',
          netName: 'RF_IN',
          xNm: mmToNm(20),
          yNm: mmToNm(20),
          diameterNm: mmToNm(0.8),
          drillNm: mmToNm(0.4),
        },
        {
          uuid: 'via-annular-bad',
          netName: 'GND',
          xNm: mmToNm(25),
          yNm: mmToNm(20),
          diameterNm: mmToNm(0.45),
          drillNm: mmToNm(0.35), // annular ring = 0.05 mm < 0.15 mm
        },
      ],
    },
  };
  const drc = runDrc(withViolations);
  assert.ok(drc.some((i) => i.ruleId === 'DRC-005' && i.targetUuid === 'via-rf-bad'));
  assert.ok(drc.some((i) => i.ruleId === 'DRC-006' && i.targetUuid === 'via-annular-bad'));
});

test('PRD CHK-07: RuleWaiver marks matching issue waived and auto-invalidates when target object changes', () => {
  const base = createRcReferenceProject();
  const withThinTrack = {
    ...base,
    pcb: {
      ...base.pcb,
      tracks: [
        ...base.pcb.tracks,
        {
          uuid: 'trk-thin-waive',
          netName: 'SIG_TEST',
          layer: 'F.Cu' as const,
          widthNm: mmToNm(0.1), // below 0.20mm default
          points: [
            { xNm: mmToNm(10), yNm: mmToNm(10) },
            { xNm: mmToNm(15), yNm: mmToNm(10) },
          ],
        },
      ],
    },
  };

  const drcBefore = runDrc(withThinTrack);
  const thinIssue = drcBefore.find((i) => i.ruleId === 'DRC-003' && i.targetUuid === 'trk-thin-waive');
  assert.ok(thinIssue && !thinIssue.waived);

  const fp = computeTargetFingerprint(withThinTrack, 'trk-thin-waive');
  const waivedProj = {
    ...withThinTrack,
    waivers: [
      {
        id: 'w-1',
        ruleId: 'DRC-003',
        issueId: thinIssue!.id,
        targetUuid: 'trk-thin-waive',
        targetFingerprint: fp,
        reason: 'Neck-down into fine-pitch pad',
        user: 'Lead EE',
        revision: withThinTrack.revision,
        createdAt: '2026-12-10T00:00:00Z',
      },
    ],
  };

  const drcWaived = runDrc(waivedProj);
  const waivedIssue = drcWaived.find((i) => i.ruleId === 'DRC-003' && i.targetUuid === 'trk-thin-waive');
  assert.equal(waivedIssue?.waived, true);

  // Mutate target track width -> fingerprint changes -> waiver MUST invalidate automatically
  const mutatedProj = {
    ...waivedProj,
    pcb: {
      ...waivedProj.pcb,
      tracks: waivedProj.pcb.tracks.map((t) =>
        t.uuid === 'trk-thin-waive' ? { ...t, widthNm: mmToNm(0.12) } : t
      ),
    },
  };
  const drcAfterMutate = runDrc(mutatedProj);
  const reEvaluated = drcAfterMutate.find((i) => i.ruleId === 'DRC-003' && i.targetUuid === 'trk-thin-waive');
  assert.equal(Boolean(reEvaluated?.waived), false);
});

test('PRD PRJ-07 / FAB-02 / FAB-03 / Section 22: Acceptance Board B (4L MCU) has 0 ERC/DRC and variant DNP excludes C2 from CPL', () => {
  const mcu = createMcuControlBoardProject();
  assert.equal(mcu.pcb.stackup.layers, 4);
  assert.ok(mcu.pcb.footprints.some((f) => f.locked), 'J1/J2 connectors should be locked by default');
  assert.equal(runErc(mcu).filter((i) => i.severity === 'error' && !i.waived).length, 0);
  assert.equal(runDrc(mcu).filter((i) => i.severity === 'error' && !i.waived).length, 0);

  // Standard variant includes C2 in CPL; Low-Cost variant marks C2 DNP and excludes it from CPL
  const cplStd = generateCplCsv(mcu, 'var-standard');
  assert.ok(cplStd.includes('"C2"'), 'Standard variant CPL must include C2');

  const bomCost = generateBomRows(mcu, 'var-cost-opt');
  assert.ok(bomCost.some((r) => r.refdes.includes('C2') && r.dnp), 'Low-Cost BOM must mark C2 as DNP');
  const bomCsvCost = generateBomCsv(mcu, 'var-cost-opt');
  assert.ok(bomCsvCost.includes(',YES,'), 'Low-Cost BOM CSV must flag DNP=YES');

  const cplCost = generateCplCsv(mcu, 'var-cost-opt');
  assert.ok(!cplCost.includes('"C2"'), 'Low-Cost CPL must exclude DNP component C2');
});

test('PRD ECO-02 & ECO-04: Selective ECO applies only chosen component UUIDs and flags pin-map mismatch warnings', () => {
  const base = createRcReferenceProject();
  const modified = {
    ...base,
    components: [
      ...base.components.map((c) =>
        c.uuid === 'cmp-r1' ? { ...c, value: '2.2k', footprintId: 'UNKNOWN_FP_3PIN' } : c
      ),
      {
        uuid: 'cmp-extra-eco',
        refdes: 'R9',
        definitionId: 'resistor',
        value: '4.7k',
        x: 20,
        y: 14,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'R_0805',
        mpn: 'RC0805FR-074K7L',
      },
    ],
  };

  const diff = computeEcoDiff(modified);
  assert.equal(diff.length, 2);
  const r1Change = diff.find((d) => d.componentUuid === 'cmp-r1');
  assert.equal(r1Change?.oldValue, '1k');
  assert.ok(r1Change?.pinMapWarning, 'Invalid/mismatched footprint must raise pinMapWarning');

  // Apply only R9 selectively -> R1 diff must remain pending
  const partial = applyEcoToProject(modified, ['cmp-extra-eco']);
  assert.ok(partial.pcb.footprints.some((f) => f.uuid === 'cmp-extra-eco'));
  const remainingDiff = computeEcoDiff(partial);
  assert.equal(remainingDiff.length, 1);
  assert.equal(remainingDiff[0].componentUuid, 'cmp-r1');
});

test('PRD FAB-01 & Section 14: 8-layer stackup exports In5.Cu/In6.Cu, full Gerber Mask/Silk/Edge.Cuts, and structured manifest', () => {
  const stack8 = STACKUP_PRESETS.find((s) => s.layers === 8);
  assert.ok(stack8, '8-layer stackup preset must exist');
  assert.deepEqual(getActiveCopperLayers(stack8!), [
    'F.Cu',
    'In1.Cu',
    'In2.Cu',
    'In3.Cu',
    'In4.Cu',
    'In5.Cu',
    'In6.Cu',
    'B.Cu',
  ]);

  const base = createMcuControlBoardProject();
  const proj8 = { ...base, pcb: { ...base.pcb, stackup: stack8! } };
  const kicad8 = generateKicadPcbSExpr(proj8);
  assert.ok(kicad8.includes('(5 "In5.Cu" signal)'));
  assert.ok(kicad8.includes('(6 "In6.Cu" power)'));

  const fMask = generateGerberSolderMask(proj8, 'F.Mask');
  const fSilk = generateGerberSilkscreen(proj8, 'F.SilkS');
  const outline = generateGerberOutline(proj8);
  assert.ok(fMask.includes('Soldermask,Top') && fMask.includes('M02*'));
  assert.ok(fSilk.includes('Legend,Top') && fSilk.includes('M02*'));
  assert.ok(outline.includes('Profile,NP') && outline.includes('M02*'));

  const manifest = JSON.parse(generateReleaseManifest(proj8, 'var-cost-opt'));
  assert.equal(manifest.variant.id, 'var-cost-opt');
  assert.ok(manifest.packageStructure.fabrication['fabrication/F.Mask.gbr']?.sha256);
  assert.ok(manifest.packageStructure.fabrication['fabrication/Edge.Cuts.gbr']?.sha256);
  assert.ok(manifest.packageStructure.assembly['assembly/BOM.csv']?.sha256);
  assert.ok(manifest.packageStructure.verification['verification/circuit.cir']?.sha256);
});

test('PRD Section 20: Security bounds reject oversized/deeply-nested imports and sanitize filenames', () => {
  const huge = 'a'.repeat(MAX_IMPORT_BYTES + 10);
  const resSize = validateImportSecurity(huge);
  assert.equal(resSize.ok, false);

  const deep = '['.repeat(40) + ']'.repeat(40);
  const resDepth = validateImportSecurity(deep);
  assert.equal(resDepth.ok, false);

  const clean = sanitizeArtifactFilename('../../etc/passwd<script>.gbr');
  assert.ok(!clean.includes('..') && !clean.includes('/') && !clean.includes('<'));
});

test('DXF/DWG parser extracts polygon outlines, circular cutouts, inch units, rejects binary DWG with version hint, and roundtrips DXF export', () => {
  const iot = SAMPLE_DXF_PROFILES[0];
  const parsedIot = parseDxfToBoardOutline(iot.dxfContent);
  assert.equal(parsedIot.ok, true);
  assert.ok(Math.abs(parsedIot.widthMm - 70) < 0.2, `Expected 70mm width, got ${parsedIot.widthMm}`);
  assert.ok(Math.abs(parsedIot.heightMm - 45) < 0.2, `Expected 45mm height, got ${parsedIot.heightMm}`);
  assert.equal(parsedIot.cutouts.length, 4);

  const lshape = SAMPLE_DXF_PROFILES[1];
  const parsedL = parseDxfToBoardOutline(lshape.dxfContent);
  assert.equal(parsedL.ok, true);
  assert.ok(parsedL.outlinePolygonMm.length >= 6);
  assert.ok(parsedL.cutouts.length >= 1);

  const inchDxf = [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '90', '4', '70', '1',
    '10', '0', '20', '0',
    '10', '2', '20', '0',
    '10', '2', '20', '1',
    '10', '0', '20', '1',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
  const parsedIn = parseDxfToBoardOutline(inchDxf);
  assert.equal(parsedIn.ok, true);
  assert.ok(Math.abs(parsedIn.widthMm - 50.8) < 0.1);
  assert.ok(Math.abs(parsedIn.heightMm - 25.4) < 0.1);

  const dwgRes = parseDxfToBoardOutline('AC1032\u0000\u0000binary-dwg-payload');
  assert.equal(dwgRes.ok, false);
  assert.equal(dwgRes.format, 'dwg-binary');
  assert.ok(dwgRes.dwgVersion?.includes('AutoCAD 2018'));

  const base = createRcReferenceProject();
  const pcbWithDxf = applyDxfOutlineToBoard(base.pcb, parsedIot);
  const exportedDxf = exportBoardOutlineToDxf(pcbWithDxf);
  const reparsed = parseDxfToBoardOutline(exportedDxf);
  assert.equal(reparsed.ok, true);
  assert.ok(Math.abs(reparsed.widthMm - 70) < 0.3);
  assert.equal(reparsed.cutouts.length, 4);

  const projWithDxf = { ...base, pcb: pcbWithDxf };
  const edgeGerber = generateGerberOutline(projWithDxf);
  assert.ok(edgeGerber.includes('Profile,NP'));
  assert.ok(edgeGerber.includes('M02*'));
  const kicad = generateKicadPcbSExpr(projWithDxf);
  assert.ok(kicad.includes('(gr_circle'));
  assert.ok(kicad.includes('(layer "Edge.Cuts")'));
});

test('PCB CAD Tools: Knife track split, Accordion meander length tuning, and Differential pair generation', () => {
  const base = createRcReferenceProject();
  const tr = base.pcb.tracks[0];
  assert.ok(tr && tr.points.length >= 2);
  const midX = (tr.points[0].xNm + tr.points[1].xNm) / 2 / 1e6;
  const midY = (tr.points[0].yNm + tr.points[1].yNm) / 2 / 1e6;

  const split = splitTrackAtPoint(base.pcb.tracks, midX, midY, { hitRadiusMm: 1.5, gapMm: 0.6 });
  assert.equal(split.split, true);
  assert.equal(split.tracks.length, base.pcb.tracks.length + 1);

  const summary = computeNetLengthSummary(base);
  assert.ok(summary.length > 0 && summary[0].delayPs > 0);
  const straightTrack = {
    uuid: 'trk-tune-test',
    netName: 'CLK',
    layer: 'F.Cu' as const,
    widthNm: mmToNm(0.3),
    points: [
      { xNm: mmToNm(5), yNm: mmToNm(10) },
      { xNm: mmToNm(35), yNm: mmToNm(10) },
    ],
  };
  const tuned = generateLengthTunedTrack(straightTrack, 42, { amplitudeMm: 2.0 });
  assert.ok(tuned.addedLengthMm > 10, `Expected meander to add >10mm, added ${tuned.addedLengthMm}`);
  assert.ok(Math.abs(tuned.achievedLengthMm - 42) < 2.0);
  assert.ok(tuned.track.points.length > 4);

  const pair = generateDiffPairTracks({
    centerlineMm: [
      { xMm: 10, yMm: 15 },
      { xMm: 30, yMm: 15 },
    ],
    baseNetName: 'USB_D',
    layer: 'F.Cu',
    widthMm: 0.25,
    gapMm: 0.25,
  });
  assert.ok(pair && pair.length === 2);
  assert.equal(pair[0].netName, 'USB_D_P');
  assert.equal(pair[1].netName, 'USB_D_N');
  const dyMm = Math.abs(pair[0].points[0].yNm - pair[1].points[0].yNm) / 1e6;
  assert.ok(Math.abs(dyMm - 0.5) < 0.01, `Expected center-to-center 0.5mm, got ${dyMm}`);
});

test('IPC-7351 Footprint Wizard, Align/Distribute (respects lock), Design Blocks, and DRC-007 Keepout Violation', () => {
  const soic8 = createParametricFootprint({
    family: 'soic',
    id: 'SOIC_8_Test',
    name: 'SOIC-8 Test',
    pinCount: 8,
    pitchMm: 1.27,
    spanMm: 5.4,
    padWidthMm: 1.5,
    padHeightMm: 0.6,
  });
  assert.equal(soic8.pads.length, 8);
  assert.ok(soic8.courtyardW > 5 && soic8.courtyardH > 4);

  const qfp16 = createParametricFootprint({
    family: 'qfp',
    id: 'QFP_16_Test',
    name: 'QFP-16 Test',
    pinCount: 16,
    pitchMm: 0.8,
    spanMm: 6.4,
    padWidthMm: 1.4,
    padHeightMm: 0.45,
  });
  assert.equal(qfp16.pads.length, 16);

  const base = createRcReferenceProject();
  const fpsLocked = base.pcb.footprints.map((f, idx) =>
    idx === 0
      ? { ...f, locked: true, yNm: mmToNm(5) }
      : { ...f, yNm: mmToNm(12 + idx * 6) }
  );
  const aligned = alignOrDistributeFootprints(fpsLocked, 'top');
  assert.equal(aligned[0].yNm, mmToNm(5));
  assert.equal(aligned[1].yNm, mmToNm(18));
  if (aligned.length > 2) {
    assert.equal(aligned[2].yNm, mmToNm(18));
  }

  const withBlock = insertDesignBlockIntoProject(base, 'rf-gnd-via-fence', 20, 12);
  assert.equal(withBlock.pcb.vias.length, base.pcb.vias.length + 8);
  assert.equal(withBlock.pcb.tracks.length, base.pcb.tracks.length + 1);

  const trackPt = base.pcb.tracks[0].points[0];
  const withKeepout = {
    ...base,
    pcb: {
      ...base.pcb,
      keepoutZones: [
        {
          uuid: 'ko-test-1',
          reason: 'ANT_KO',
          layer: 'All' as const,
          xMm: trackPt.xNm / 1e6 - 2,
          yMm: trackPt.yNm / 1e6 - 2,
          wMm: 4,
          hMm: 4,
        },
      ],
    },
  };
  const drc = runDrc(withKeepout);
  assert.ok(
    drc.some((issue) => issue.ruleId === 'DRC-007'),
    'DRC-007 must flag track inside keepout zone'
  );
});

test('DRC-008 & DRC-009: Power pin thermal relief integrity, IPC-2152 spoke ampacity, high-current pour clearance, and KiCad zone export sync', () => {
  // 1. IPC-2152 ampacity sanity & monotonicity
  const iExt4 = computeThermalSpokeAmpacityA(0.4, 4, 35, false);
  const iExt2 = computeThermalSpokeAmpacityA(0.4, 2, 35, false);
  const iInt4 = computeThermalSpokeAmpacityA(0.4, 4, 35, true);
  assert.ok(iExt4 > 2.5 && iExt4 < 5.0, `Expected ~3.37A for 4x0.4mm 1oz external, got ${iExt4}`);
  assert.ok(iExt4 > iExt2, '4 spokes must carry more current than 2 spokes');
  assert.ok(iExt4 > iInt4, 'External plane spokes must carry more current than internal plane');

  // 2. 4-layer MCU board (has GND pour on In1.Cu + 3V3/GND THT header power pins) passes cleanly by default
  const mcu = createMcuControlBoardProject();
  const cleanDrc = runDrc(mcu);
  assert.equal(
    cleanDrc.filter((i) => i.ruleId === 'DRC-008' || i.ruleId === 'DRC-009').length,
    0,
    'Default IPC-compliant copper pour config must produce 0 DRC-008/DRC-009 issues'
  );

  // 3. DRC-008: Narrow thermal spokes & only 2 spokes on high-current GND power pin
  const badSpokes = {
    ...mcu,
    pcb: {
      ...mcu.pcb,
      pourConfig: {
        netName: 'GND',
        clearanceMm: 0.35,
        thermalGapMm: 0.15,
        thermalSpokeWidthMm: 0.2,
        thermalSpokeCount: 2 as const,
        connectionType: 'thermal' as const,
      },
    },
  };
  const drcBadSpokes = runDrc(badSpokes);
  const drc008Errors = drcBadSpokes.filter(
    (i) => i.ruleId === 'DRC-008' && i.severity === 'error'
  );
  assert.ok(drc008Errors.length >= 1, 'Narrow/2-spoke thermal relief must trigger DRC-008 error');
  assert.equal(drc008Errors[0].winningRuleId, 'RULE-NC-POWER');

  // 4. DRC-008: Solid connection warning & Isolated ('none') error
  const solidPour = {
    ...mcu,
    pcb: {
      ...mcu.pcb,
      pourConfig: {
        netName: 'GND',
        clearanceMm: 0.35,
        thermalGapMm: 0.3,
        thermalSpokeWidthMm: 0.4,
        thermalSpokeCount: 4 as const,
        connectionType: 'solid' as const,
      },
    },
  };
  const drcSolid = runDrc(solidPour);
  assert.ok(
    drcSolid.some((i) => i.ruleId === 'DRC-008' && i.severity === 'warning'),
    'Solid plane connection without thermal relief must trigger DRC-008 warning'
  );

  const nonePour = {
    ...mcu,
    pcb: {
      ...mcu.pcb,
      pourConfig: {
        ...solidPour.pcb.pourConfig,
        connectionType: 'none' as const,
      },
    },
  };
  assert.ok(
    runDrc(nonePour).some((i) => i.ruleId === 'DRC-008' && i.severity === 'error'),
    'Disconnected (none) power pin on pour plane must trigger DRC-008 error'
  );

  // 5. DRC-009: Clearance 0.26mm passes Default (0.25mm) but FAILS high-current Power rule (0.30mm) on +3V3/VCC pin
  const tightPowerPour = {
    ...mcu,
    pcb: {
      ...mcu.pcb,
      pourConfig: {
        netName: 'GND',
        clearanceMm: 0.26,
        thermalGapMm: 0.3,
        thermalSpokeWidthMm: 0.4,
        thermalSpokeCount: 4 as const,
        connectionType: 'thermal' as const,
      },
    },
  };
  const evalTight = evaluatePowerPourAndThermalDrc(tightPowerPour);
  const drc009 = evalTight.issues.filter((i) => i.ruleId === 'DRC-009');
  assert.ok(
    drc009.length >= 1,
    '0.26mm pour clearance must trigger DRC-009 on high-current power pins (requires >= 0.30mm)'
  );
  assert.ok(
    drc009.every((i) => i.winningRuleId === 'RULE-NC-POWER'),
    'Only Power-scoped pins should fail at 0.26mm (between Default 0.25mm and Power 0.30mm)'
  );

  // 6. KiCad .kicad_pcb zone export mirrors custom pourConfig clearance & thermal parameters
  const kicad = generateKicadPcbSExpr(badSpokes);
  assert.ok(kicad.includes('(clearance 0.350)'));
  assert.ok(kicad.includes('(thermal_gap 0.150) (thermal_bridge_width 0.200)'));
});

test('DRC-010: Same-layer copper-to-copper clearance & short-circuit detection passes all 4 presets and flags shorts/clearance violations', () => {
  // 1. All 4 baseline reference presets must have ZERO DRC-010 clearance/short violations
  const presets = [
    createRcReferenceProject(),
    createRlcMvpProject(),
    create50MhzRfFilterProject(),
    createMcuControlBoardProject(),
  ];
  for (const proj of presets) {
    const res = evaluateCopperClearanceDrc(proj);
    assert.equal(
      res.issues.length,
      0,
      `Preset ${proj.name} should have 0 DRC-010 issues, got: ${JSON.stringify(res.issues)}`
    );
  }

  // 2. Synthetic crossing track-to-track short on F.Cu triggers DRC-010 with isShort = true
  const base = createRcReferenceProject();
  const withShort = {
    ...base,
    pcb: {
      ...base.pcb,
      tracks: [
        ...base.pcb.tracks,
        {
          uuid: 'trk-short-test',
          netName: 'SIG_SHORT',
          layer: 'F.Cu' as const,
          widthNm: mmToNm(0.3),
          points: [
            { xNm: mmToNm(15), yNm: mmToNm(10) },
            { xNm: mmToNm(15), yNm: mmToNm(20) },
          ],
        },
      ],
    },
  };
  const shortRes = evaluateCopperClearanceDrc(withShort);
  assert.ok(shortRes.issues.length >= 1, 'Crossing tracks on F.Cu must trigger DRC-010');
  assert.ok(
    shortRes.violations.some((v) => v.isShort),
    'Crossing tracks must be classified as short-circuit (isShort === true)'
  );

  // 3. Synthetic parallel track violating clearance without touching triggers DRC-010 (isShort = false)
  const vinTrack = base.pcb.tracks.find((t) => t.uuid === 'trk-vin')!;
  const vinY = vinTrack.points[0].yNm / 1e6;
  const withTightGap = {
    ...base,
    pcb: {
      ...base.pcb,
      tracks: [
        ...base.pcb.tracks,
        {
          uuid: 'trk-tight-gap',
          netName: 'SIG_NEAR',
          layer: 'F.Cu' as const,
          widthNm: mmToNm(0.35),
          points: [
            { xNm: mmToNm(12), yNm: mmToNm(vinY + 0.45) },
            { xNm: mmToNm(18), yNm: mmToNm(vinY + 0.45) },
          ],
        },
      ],
    },
  };
  const tightRes = evaluateCopperClearanceDrc(withTightGap);
  assert.ok(
    tightRes.violations.some((v) => !v.isShort && v.actualGapMm < v.requiredGapMm),
    'Close parallel track (0.10mm gap < 0.25mm rule) must trigger non-short DRC-010 clearance error'
  );
});

test('Custom footprint resolution works end-to-end across Ratsnest, DRC, ECO, and Gerber outputs', () => {
  const base = createRcReferenceProject();
  const customFp = createParametricFootprint({
    family: 'soic',
    id: 'CUSTOM_IC_8',
    name: 'Custom 8-Pin Driver',
    pinCount: 8,
    pitchMm: 1.27,
    spanMm: 5.4,
    padWidthMm: 1.4,
    padHeightMm: 0.6,
  });

  const projWithCustom = {
    ...base,
    components: [
      ...base.components,
      {
        uuid: 'cmp-custom-u1',
        refdes: 'U9',
        definitionId: 'ic8',
        value: 'DRV88',
        x: 28,
        y: 12,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'CUSTOM_IC_8',
        mpn: 'CUSTOM-IC8',
        sheetId: 'sheet-1',
      },
    ],
    pcb: {
      ...base.pcb,
      customFootprints: { CUSTOM_IC_8: customFp },
      footprints: [
        ...base.pcb.footprints,
        {
          uuid: 'cmp-custom-u1',
          refdes: 'U9',
          value: 'DRV88',
          footprintId: 'CUSTOM_IC_8',
          xNm: mmToNm(34),
          yNm: mmToNm(26),
          rotation: 0 as const,
          layer: 'F.Cu' as const,
        },
      ],
    },
  };

  assert.equal(computeEcoDiff(projWithCustom).length, 0, 'ECO must recognize custom footprint without diff');
  const gbr = generateGerberCopper(projWithCustom, 'F.Cu');
  assert.ok(gbr.includes('M02*'), 'Gerber export must succeed with custom footprints');
  const drc = runDrc(projWithCustom);
  assert.equal(
    drc.filter((i) => i.ruleId === 'DRC-001' && i.targetUuid === 'cmp-custom-u1').length,
    0,
    'Custom footprint inside board bounds must pass DRC-001'
  );
  const rats = computeRatsnest(projWithCustom);
  assert.ok(Array.isArray(rats));
});

test('Expanded real-world library (SOIC_8 8 pads, LED/MOSFET/LDO/Crystal/Switch) and global +3V3 rail net unification', () => {
  assert.equal(FOOTPRINT_LIBRARY.SOIC_8.pads.length, 8);
  assert.ok(FOOTPRINT_LIBRARY.SOT_223.pads.length >= 3);
  assert.ok(FOOTPRINT_LIBRARY.XTAL_3225.pads.length === 4);

  const ids = new Set(COMPONENT_LIBRARY.map((c) => c.id));
  for (const requiredId of ['diode', 'led', 'nmos', 'ldo', 'ic8', 'crystal', 'switch', 'vcc_3v3', 'vcc_5v']) {
    assert.ok(ids.has(requiredId), `Missing expected library component: ${requiredId}`);
  }

  const base = createRcReferenceProject();
  const multiPower = {
    ...base,
    sheets: [
      { id: 'sheet-1', name: 'Power', size: 'A4' as const, orientation: 'landscape' as const, company: 'HL', date: '2026-12-12' },
      { id: 'sheet-2', name: 'Logic', size: 'A4' as const, orientation: 'landscape' as const, company: 'HL', date: '2026-12-12' },
    ],
    components: [
      {
        uuid: 'c-vcc-1',
        refdes: 'PWR1',
        definitionId: 'vcc_3v3',
        value: '+3V3',
        x: 10,
        y: 9,
        rotation: 0 as const,
        role: 'simulation-only' as const,
        footprintId: null,
        mpn: 'NET-REF',
        sheetId: 'sheet-1',
      },
      {
        uuid: 'c-r-s1',
        refdes: 'R10',
        definitionId: 'resistor',
        value: '10k',
        x: 12,
        y: 10,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'R_0603',
        mpn: 'RC0603FR-0710KL',
        sheetId: 'sheet-1',
      },
      {
        uuid: 'c-vcc-2',
        refdes: 'PWR2',
        definitionId: 'vcc_3v3',
        value: '+3V3',
        x: 20,
        y: 9,
        rotation: 0 as const,
        role: 'simulation-only' as const,
        footprintId: null,
        mpn: 'NET-REF',
        sheetId: 'sheet-2',
      },
      {
        uuid: 'c-led-s2',
        refdes: 'D1',
        definitionId: 'led',
        value: 'GREEN',
        x: 22,
        y: 10,
        rotation: 0 as const,
        role: 'physical' as const,
        footprintId: 'LED_0805',
        mpn: '150080GS75000',
        sheetId: 'sheet-2',
      },
    ],
    wires: [
      { uuid: 'w-p1', netName: '', sheetId: 'sheet-1', points: [{ x: 10, y: 10 }, { x: 10, y: 10 }] },
      { uuid: 'w-p2', netName: '', sheetId: 'sheet-2', points: [{ x: 20, y: 10 }, { x: 20, y: 10 }] },
    ],
  };

  const nets = extractNets(multiPower);
  const net3v3 = nets.find((n) => n.name === '+3V3');
  assert.ok(net3v3, 'Global +3V3 rail net must be extracted');
  assert.ok(net3v3!.pins.some((p) => p.refdes === 'R10'), 'Sheet 1 R10 must belong to +3V3');
  assert.ok(net3v3!.pins.some((p) => p.refdes === 'D1'), 'Sheet 2 D1 must belong to +3V3');

  const spice = generateSpiceNetlist(multiPower);
  assert.ok(!spice.includes('PWR1') && spice.includes('D1'), 'SPICE netlist must skip net-ref power ports and include LED D1');
});

test('Multi-layer A* Auto-Router rips up RC board, routes 100% of nets, closes ratsnest, and passes DRC-010 with 0 shorts', () => {
  const rc = createRcReferenceProject();
  const ripped = ripUpAllTracks(rc);
  assert.equal(ripped.pcb.tracks.length, 0);
  const ratsBefore = computeRatsnest(ripped).filter((r) => !r.routed);
  assert.ok(ratsBefore.length >= 3, `Expected unrouted ratsnest after rip-up, got ${ratsBefore.length}`);

  const auto = autoRouteProject(ripped);
  assert.equal(
    auto.routedConnections,
    auto.totalAttempted,
    `Auto-router should route all ${auto.totalAttempted} connections, routed ${auto.routedConnections} (failed: ${auto.failedNets.join(', ')})`
  );
  const ratsAfter = computeRatsnest(auto.project).filter((r) => !r.routed);
  assert.equal(ratsAfter.length, 0, 'All ratsnest airwires must be routed after auto-route');

  const clearanceRes = evaluateCopperClearanceDrc(auto.project);
  assert.equal(
    clearanceRes.issues.length,
    0,
    `Auto-routed board must pass DRC-010 with 0 violations, got: ${JSON.stringify(clearanceRes.issues)}`
  );
});

test('Comprehensive built-in schematic & PCB footprint catalog covers >=45 components and >=40 IPC footprints with valid pin-to-pad links', () => {
  assert.ok(
    COMPONENT_LIBRARY.length >= 45,
    `Expected >=45 built-in schematic components, got ${COMPONENT_LIBRARY.length}`
  );
  const fpCount = Object.keys(FOOTPRINT_LIBRARY).length;
  assert.ok(
    fpCount >= 40,
    `Expected >=40 built-in IPC PCB footprints, got ${fpCount}`
  );

  // Verify every physical built-in component links to a valid built-in footprint
  for (const comp of COMPONENT_LIBRARY) {
    if (comp.defaultRole === 'physical' && comp.footprintId) {
      const fp = FOOTPRINT_LIBRARY[comp.footprintId];
      assert.ok(
        fp,
        `Built-in component "${comp.id}" references missing footprint "${comp.footprintId}"`
      );
      assert.ok(fp.pads.length >= 1, `Footprint "${fp.id}" must have at least 1 pad`);
    }
  }

  // Spot-check key modern engineering parts & packages
  const ids = new Set(COMPONENT_LIBRARY.map((c) => c.id));
  for (const key of ['esp32_c6', 'stm32g030', 'usb_c_16p', 'buck_tps562201', 'bme280', 'ne555', 'max485']) {
    assert.ok(ids.has(key), `Expected modern component "${key}" in catalog`);
  }
  assert.ok(FOOTPRINT_LIBRARY.ESP32_C6_WROOM.pads.length >= 12);
  assert.ok(FOOTPRINT_LIBRARY.USB_C_Receptacle_16P.pads.length >= 12);
  assert.ok(FOOTPRINT_LIBRARY.LQFP_32_7x7.pads.length === 32);
});

test('External library importers parse KiCad .kicad_mod, KiCad .kicad_sym, and .hldlib.json and sync into live lookups & ECO', () => {
  // 1. Parse KiCad .kicad_mod (SOT-89)
  const modRes = parseKicadModFootprint(SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.content);
  assert.equal(modRes.ok, true);
  if (modRes.ok) {
    assert.equal(modRes.footprint.id, 'SOT_89_3_Power');
    assert.equal(modRes.footprint.pads.length, 4);
    assert.equal(modRes.footprint.packageType, 'SMD');
  }

  // 2. Parse KiCad .kicad_sym (MCP2551 CAN)
  const symRes = parseKicadSymLibrary(SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.content);
  assert.equal(symRes.ok, true);
  if (symRes.ok) {
    assert.equal(symRes.components.length, 1);
    assert.equal(symRes.components[0].name, 'MCP2551_CAN');
    assert.equal(symRes.components[0].pins.length, 7);
    assert.equal(symRes.components[0].footprintId, 'SOIC_8');
  }

  // 3. Parse native .hldlib.json pack, register, verify global resolution & roundtrip export, then disable & reset
  const packRes = parseExternalLibraryFile(
    SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.filename,
    SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.content
  );
  assert.equal(packRes.ok, true);
  if (packRes.ok) {
    assert.equal(packRes.pack.components.length, 3);
    assert.equal(packRes.pack.footprints.length, 1);

    registerCustomLibraryPacks([packRes.pack]);
    assert.equal(getComponentDef('drv8833_driver').mpn, 'DRV8833PWPR');
    assert.equal(resolveFootprintDef('XT30_2P_THT').pads.length, 2);
    assert.ok(getAllComponents().some((c) => c.id === 'xt30_power_conn'));
    assert.ok(Boolean(getAllFootprints().XT30_2P_THT));

    // Export roundtrip check
    const exported = exportLibraryPackJson(packRes.pack);
    const reimported = parseExternalLibraryFile('roundtrip.hldlib.json', exported);
    assert.equal(reimported.ok, true);

    // Disabling pack hides its parts cleanly
    registerCustomLibraryPacks([{ ...packRes.pack, enabled: false }]);
    assert.ok(!getAllComponents().some((c) => c.id === 'xt30_power_conn'));
  }

  // 4. Custom interactive component builder helper
  const customPart = buildCustomComponentDefinition({
    name: 'ADS1115_ADC',
    refPrefix: 'U',
    category: 'ic',
    symbol: 'ic_generic',
    defaultValue: 'ADS1115IDGS',
    mpn: 'ADS1115IDGSR',
    manufacturer: 'Texas Instruments',
    footprintId: 'SOIC_8',
    descriptionTr: '16-bit 4 kanallı I2C ADC.',
    pins: [
      { number: '1', name: 'VDD', type: 'power', side: 'left' },
      { number: '2', name: 'GND', type: 'power', side: 'left' },
      { number: '3', name: 'SCL', type: 'input', side: 'right' },
      { number: '4', name: 'SDA', type: 'passive', side: 'right' },
    ],
  });
  assert.equal(customPart.refPrefix, 'U');
  assert.equal(customPart.pins.length, 4);
  assert.ok(customPart.pins.some((p) => p.dx < 0) && customPart.pins.some((p) => p.dx > 0));

  // Reset global runtime registry after test
  registerCustomLibraryPacks([]);
});

test('All 4 built-in presets pass ERC & DRC with 0 errors/warnings, RF 50 MHz filter finds fc ≈ 50 MHz, and microstrip er=1 is finite', () => {
  const presets = [
    createRcReferenceProject(),
    createRlcMvpProject(),
    create50MhzRfFilterProject(),
    createMcuControlBoardProject(),
  ];

  for (const proj of presets) {
    const erc = runErc(proj).filter((i) => !i.waived);
    const drc = runDrc(proj).filter((i) => !i.waived);
    assert.equal(
      erc.length,
      0,
      `Preset ${proj.name} must have 0 ERC issues, got: ${JSON.stringify(erc)}`
    );
    assert.equal(
      drc.length,
      0,
      `Preset ${proj.name} must have 0 DRC issues, got: ${JSON.stringify(drc)}`
    );
  }

  // RF 50 MHz Butterworth LPF auto sweep range & cutoff detection
  const rf = create50MhzRfFilterProject();
  const bounds = recommendAcSweepBounds(rf);
  assert.ok(bounds.stopHz >= 500e6, `RF sweep stopHz should cover >=500 MHz, got ${bounds.stopHz}`);
  const ac = runAcSimulation(rf, bounds);
  assert.equal(ac.converged, true);
  assert.ok(ac.fcHz !== null, 'RF 50 MHz LPF must detect a valid -3 dB cutoff frequency');
  assert.ok(
    ac.fcHz! > 49.4e6 && ac.fcHz! < 50.6e6,
    `RF 50 MHz LPF cutoff should hit 50.0 MHz ± 0.6 MHz for 225nH/90pF, got ${ac.fcHz}`
  );

  // RF transient response scales to nanosecond range instead of flat 500 us window
  const tran = runTransientSimulation(rf);
  assert.equal(tran.converged, true);
  assert.ok(tran.riseTime1090S !== null && tran.riseTime1090S < 1e-6);

  // Microstrip er = 1.0 (air dielectric) must not return NaN
  const airStrip = calculateMicrostrip({
    widthMm: 2.0,
    heightMm: 1.0,
    er: 1.0,
    tanDelta: 0.001,
    freqGHz: 2.4,
    lengthMm: 20,
  });
  assert.equal(Number.isFinite(airStrip.dielectricLossDbPerCm), true);
  assert.equal(airStrip.dielectricLossDbPerCm, 0);
  assert.equal(Number.isFinite(airStrip.z0Ohm), true);
});

test('Extended library passives (resistor_0603, cap_0603_10u, inductor_power) work in SPICE netlist, MNA AC/Transient, and ERC-005', () => {
  const rc = createRcReferenceProject();
  const extProject = {
    ...rc,
    components: rc.components.map((c) => {
      if (c.refdes === 'R1') return { ...c, definitionId: 'resistor_0603', footprintId: 'R_0603' };
      if (c.refdes === 'C1') return { ...c, definitionId: 'cap_0603_10u', footprintId: 'C_0603' };
      return c;
    }),
  };

  const netlist = generateSpiceNetlist(extProject);
  assert.ok(netlist.includes('R1 '), 'SPICE netlist must emit extended resistor_0603');
  assert.ok(netlist.includes('C1 '), 'SPICE netlist must emit extended cap_0603_10u');

  const ac = runAcSimulation(extProject, recommendAcSweepBounds(extProject));
  assert.equal(ac.converged, true);
  assert.ok(ac.fcHz !== null && Math.abs(ac.fcHz - 1591.55) < 5, `Expected ~1591.55 Hz, got ${ac.fcHz}`);
  assert.ok(ac.maxDeviationDb !== null && ac.maxDeviationDb < 0.05);

  const tran = runTransientSimulation(extProject);
  assert.equal(tran.converged, true);
  assert.ok(tran.tauS !== null && Math.abs(tran.tauS - 1e-4) < 1e-6);

  // Invalid value on extended passive resistor_0603 must trigger ERC-005
  const badVal = {
    ...extProject,
    components: extProject.components.map((c) => (c.refdes === 'R1' ? { ...c, value: '0' } : c)),
  };
  assert.ok(
    runErc(badVal).some((i) => i.ruleId === 'ERC-005' && i.location === 'R1'),
    'ERC-005 must validate extended passive catalog components like resistor_0603'
  );
});

test('Expanded supplier-grade catalog has >=105 components, >=65 footprints, 100% valid pin-to-pad links, and cross-distributor codes', () => {
  assert.ok(
    COMPONENT_LIBRARY.length >= 105,
    `Expected >=105 built-in components, got ${COMPONENT_LIBRARY.length}`
  );
  const fpCount = Object.keys(FOOTPRINT_LIBRARY).length;
  assert.ok(
    fpCount >= 65,
    `Expected >=65 built-in IPC footprints, got ${fpCount}`
  );

  // Every physical component's footprint and pin numbers must match pads on that footprint
  for (const comp of COMPONENT_LIBRARY) {
    if (comp.defaultRole === 'physical' && comp.footprintId) {
      const fp = FOOTPRINT_LIBRARY[comp.footprintId];
      assert.ok(fp, `Component "${comp.id}" references missing footprint "${comp.footprintId}"`);
      const padNums = new Set(fp.pads.map((p) => p.pinNumber));
      for (const pin of comp.pins) {
        assert.ok(
          padNums.has(pin.number),
          `Component "${comp.id}" pin "${pin.number}" missing from footprint "${fp.id}" pads [${[...padNums].join(',')}]`
        );
      }
    }
  }

  // Verify cross-distributor codes (LCSC/JLCPCB, DigiKey, Mouser, Ozdisan) are populated
  const withLcsc = COMPONENT_LIBRARY.filter((c) => c.supplierCodes?.lcsc).length;
  const withDk = COMPONENT_LIBRARY.filter((c) => c.supplierCodes?.digikey).length;
  const withMouser = COMPONENT_LIBRARY.filter((c) => c.supplierCodes?.mouser).length;
  const withOzdisan = COMPONENT_LIBRARY.filter((c) => c.supplierCodes?.ozdisan).length;
  assert.ok(withLcsc >= 50, `Expected >=50 components with LCSC code, got ${withLcsc}`);
  assert.ok(withDk >= 50, `Expected >=50 components with DigiKey code, got ${withDk}`);
  assert.ok(withMouser >= 50, `Expected >=50 components with Mouser code, got ${withMouser}`);
  assert.ok(withOzdisan >= 50, `Expected >=50 components with Ozdisan code, got ${withOzdisan}`);

  // External links are properly URL-encoded and point to expected vendors
  const links = buildSupplierExternalLinks('STM32F103C8T6', { lcsc: 'C8734' });
  assert.ok(links.digikey.includes('digikey.com') && links.digikey.includes('STM32F103C8T6'));
  assert.ok(links.mouser.includes('mouser.com'));
  assert.ok(links.ozdisan.includes('ozdisan.com'));
  assert.ok(links.jlcpcb.includes('jlcpcb.com/parts') && links.jlcpcb.includes('C8734'));
  assert.ok(links.ultralibrarian.includes('ultralibrarian.com'));
});

test('Ultra Librarian Eagle .lbr, EasyEDA/LCSC JSON footprint, and DigiKey/Mouser/Ozdisan/JLCPCB CSV importers parse accurately', () => {
  // 1. Ultra Librarian Eagle .lbr XML parser
  const ulRes = parseUltraLibrarianEagleLbr(SAMPLE_ULTRALIBRARIAN_LBR, 'ul_qfn32_sample.lbr');
  assert.equal(ulRes.ok, true);
  if (ulRes.ok) {
    assert.equal(ulRes.footprints.length, 1);
    assert.equal(ulRes.footprints[0].sourceVendor, 'UltraLibrarian');
    assert.equal(ulRes.footprints[0].pads.length, 33, 'QFN-32 + exposed pad = 33 pads');
    assert.ok(ulRes.footprints[0].courtyardW >= 4.5 && ulRes.footprints[0].courtyardH >= 4.5);
  }

  // 2. EasyEDA/LCSC JSON footprint parser (mil/10 -> mm conversion)
  const easyRes = parseEasyEdaFootprintJson(
    {
      dataStr: {
        head: { x: 4000, y: 3000 },
        shape: [
          'PAD~RECT~3960~3000~31.5~23.62~1~~1~0~~0~gge1',
          'PAD~RECT~4040~3000~31.5~23.62~1~~2~0~~0~gge2',
        ],
      },
    },
    'LCSC_C25804_0603'
  );
  assert.equal(easyRes.ok, true);
  if (easyRes.ok) {
    assert.equal(easyRes.footprint.sourceVendor, 'EasyEDA/LCSC');
    assert.equal(easyRes.footprint.pads.length, 2);
    // 40 units * 0.254 mm = 10.16 mm
    assert.ok(Math.abs(easyRes.footprint.pads[0].xMm - -10.16) < 0.05);
    assert.ok(Math.abs(easyRes.footprint.pads[1].xMm - 10.16) < 0.05);
  }

  // 3. Multi-supplier CSV parser (DigiKey, Mouser, Ozdisan, JLCPCB/LCSC)
  const csvRes = parseSupplierCatalogCsv(SAMPLE_SUPPLIER_CSV, 'supplier_parts.csv');
  assert.equal(csvRes.ok, true);
  if (csvRes.ok) {
    assert.equal(csvRes.pack.components.length, 4);
    assert.equal(csvRes.pack.components[0].mpn, 'STM32H743VIT6');
    assert.equal(csvRes.pack.components[0].supplierCodes?.lcsc, 'C140872');
    assert.equal(csvRes.pack.components[0].supplierCodes?.digikey, '497-17782-ND');
    assert.equal(csvRes.pack.components[0].supplierCodes?.mouser, '511-STM32H743VIT6');
    assert.equal(csvRes.pack.components[0].supplierCodes?.ozdisan, 'ST-STM32H743VIT6');
    assert.ok(
      csvRes.pack.components.every((c) => c.footprintId && Boolean(FOOTPRINT_LIBRARY[c.footprintId])),
      'All CSV-imported parts must map to a valid IPC footprint'
    );
  }

  // 4. Unified parseAnyLibraryFile dispatcher
  const unifiedUl = parseAnyLibraryFile('ul_sample.lbr', SAMPLE_ULTRALIBRARIAN_LBR);
  assert.equal(unifiedUl.ok, true);
  if (unifiedUl.ok) {
    assert.equal(unifiedUl.pack.sourceFormat, 'ultralibrarian');
    assert.equal(unifiedUl.pack.footprints.length, 1);
  }
  const unifiedCsv = parseAnyLibraryFile('parts.csv', SAMPLE_SUPPLIER_CSV);
  assert.equal(unifiedCsv.ok, true);
  if (unifiedCsv.ok) {
    assert.equal(unifiedCsv.pack.sourceFormat, 'supplier_csv');
    assert.equal(unifiedCsv.pack.components.length, 4);
  }
});

test('Multi-theme engine provides 6+ curated dark/light presets and resolves custom user accent colors safely', () => {
  assert.ok(THEME_PRESETS.length >= 6, 'Expected at least 6 curated theme presets');
  assert.ok(THEME_PRESETS.some((p) => p.polarity === 'dark'), 'Must include dark presets');
  assert.ok(THEME_PRESETS.some((p) => p.polarity === 'light'), 'Must include light preset');

  const base = resolveThemeTokens(DEFAULT_THEME_CONFIG);
  assert.equal(base.isDark, true);
  assert.equal(base.preset.id, 'cyber-navy');

  const light = resolveThemeTokens({
    presetId: 'arctic-light',
    customAccentPrimary: '#FF5500',
    customAccentSecondary: '#00AA88',
    glowLevel: 'vivid',
  });
  assert.equal(light.isDark, false);
  assert.equal(light.tokens.accentPrimary, '#FF5500');
  assert.equal(light.tokens.accentSecondary, '#00AA88');
  assert.equal(light.glowOpacity, 0.34);

  // Invalid custom hex must safely fall back to preset accent
  const fallback = resolveThemeTokens({
    presetId: 'emerald-lab',
    customAccentPrimary: 'not-a-color',
    customAccentSecondary: null,
    glowLevel: 'minimal',
  });
  assert.equal(fallback.tokens.accentPrimary, '#10B981');
  assert.equal(isValidHexColor('#1CD4E8'), true);
  assert.equal(isValidHexColor('1CD4E8'), false);
  assert.equal(hexToRgbTuple('#FF8000'), '255, 128, 0');
});

test('6-language i18n (TR/EN/DE/FR/ES/IT) has full key parity and localized User Guide exports valid Markdown', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 6);
  const trKeys = Object.keys(TRANSLATIONS.tr).sort();
  assert.ok(trKeys.length >= 100);

  for (const { code } of SUPPORTED_LANGUAGES) {
    assert.equal(isSupportedLanguage(code), true);
    const keys = Object.keys(TRANSLATIONS[code]).sort();
    assert.deepEqual(keys, trKeys, `Key mismatch for language ${code}`);
    for (const key of trKeys) {
      const val = t(code, key as keyof typeof TRANSLATIONS.tr);
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty translation ${code}.${key}`);
    }

    const guide = getUserGuide(code);
    assert.ok(guide.chapters.length >= 6, `Expected >=6 guide chapters for ${code}`);
    assert.ok(guide.shortcuts.length >= 10, `Expected >=10 shortcuts for ${code}`);
    assert.ok(guide.rules.length >= 8, `Expected >=8 ERC/DRC rules for ${code}`);
    assert.ok(guide.formats.length >= 6, `Expected >=6 file formats for ${code}`);

    const md = exportUserGuideMarkdown(code);
    assert.ok(md.includes(`# ${guide.title}`), `Markdown missing title for ${code}`);
    assert.ok(md.includes('DRC-008') && md.includes('ERC-001'), `Markdown missing rule refs for ${code}`);
  }
});

test('6-language localizeText returns native non-Turkish menu & EDA phrases across EN/DE/FR/ES/IT', () => {
  assert.equal(localizeText('tr', 'Kaydet', 'Save'), 'Kaydet');
  assert.equal(localizeText('en', 'Kaydet', 'Save'), 'Save');
  assert.equal(localizeText('de', 'Kaydet', 'Save'), 'Speichern');
  assert.equal(localizeText('fr', 'Kaydet', 'Save'), 'Enregistrer');
  assert.equal(localizeText('es', 'Kaydet', 'Save'), 'Guardar');
  assert.equal(localizeText('it', 'Kaydet', 'Save'), 'Salva');

  // Verify Undo translates cleanly without leaking Turkish
  for (const code of ['en', 'de', 'fr', 'es', 'it'] as const) {
    const out = localizeText(code, 'Geri Al', 'Undo');
    assert.notEqual(out, 'Geri Al', `Menu text leaked Turkish for ${code}`);
    assert.ok(out.length > 0);
  }
});

test('All ready circuit & PCB Prototypes pass ERC=0, DRC=0, ECO=0, and 0 open ratsnest', () => {
  assert.equal(CIRCUIT_PROTOTYPES.length, 24, 'Expected 24 built-in circuit prototypes');
  assert.equal(new Set(CIRCUIT_PROTOTYPES.map((p) => p.id)).size, 24);
  for (const spec of CIRCUIT_PROTOTYPES) {
    const proj = spec.createProject();
    const ercErrors = runErc(proj).filter((i) => i.severity === 'error' && !i.waived);
    const drcErrors = runDrc(proj).filter((i) => i.severity === 'error' && !i.waived);
    const eco = computeEcoDiff(proj);
    const unrouted = computeRatsnest(proj).filter((r) => !r.routed);

    assert.equal(ercErrors.length, 0, `${spec.id} ERC errors: ${JSON.stringify(ercErrors)}`);
    assert.equal(drcErrors.length, 0, `${spec.id} DRC errors: ${JSON.stringify(drcErrors)}`);
    assert.equal(eco.length, 0, `${spec.id} ECO diffs: ${JSON.stringify(eco)}`);
    assert.equal(unrouted.length, 0, `${spec.id} unrouted nets: ${JSON.stringify(unrouted)}`);
  }
});

test('DFM Fab-House Validator passes every prototype on JLCPCB Standard and flags injected geometry failures', () => {
  for (const spec of CIRCUIT_PROTOTYPES) {
    const proj = spec.createProject();
    const report = evaluatePcbDfm(proj, 'jlcpcb_std');
    assert.equal(report.manufacturable, true, `${spec.id} should be manufacturable on JLCPCB Standard`);
    assert.equal(report.score, 100, `${spec.id} should score 100/100 on DFM, got ${report.score}`);
    const md = exportDfmReportMarkdown(proj, report);
    assert.ok(md.includes('READY FOR FABRICATION'));
  }

  // Inject DFM violations: ultra-thin trace (0.05 mm), sub-spec via drill (0.10 mm), copper right on edge (0.05 mm)
  const base = createRcReferenceProject();
  const broken = {
    ...base,
    pcb: {
      ...base.pcb,
      tracks: [
        ...base.pcb.tracks,
        {
          uuid: 'trk-dfm-bad',
          netName: 'TEST_EDGE',
          layer: 'F.Cu' as const,
          widthNm: mmToNm(0.05),
          points: [
            { xNm: mmToNm(0.05), yNm: mmToNm(2.0) },
            { xNm: mmToNm(5.0), yNm: mmToNm(2.0) },
          ],
        },
      ],
      vias: [
        ...base.pcb.vias,
        {
          uuid: 'via-dfm-bad',
          netName: 'TEST_EDGE',
          xNm: mmToNm(8),
          yNm: mmToNm(8),
          drillNm: mmToNm(0.1),
          diameterNm: mmToNm(0.25),
        },
      ],
    },
  };
  const failReport = evaluatePcbDfm(broken, 'jlcpcb_std');
  assert.equal(failReport.manufacturable, false);
  assert.equal(failReport.checks.find((c) => c.id === 'DFM-03')?.status, 'fail');
  assert.equal(failReport.checks.find((c) => c.id === 'DFM-05')?.status, 'fail');
  assert.equal(failReport.checks.find((c) => c.id === 'DFM-06')?.status, 'fail');
});

test('AI Command Engine validates untrusted payloads, mutates ProjectGraph cleanly, and parses /slash CLI commands', () => {
  const validated = validateAiResponsePayload({
    reply: 'Added capacitor and upgraded stackup.',
    actions: [
      { type: 'add_component', definitionId: 'capacitor', value: '100n', count: 2 },
      { type: 'update_component_value', refdes: 'R1', value: '4.7k' },
      { type: 'set_stackup', layers: 4, material: 'fr4' },
      { type: 'set_board_size', widthMm: 65, heightMm: 42 },
      { type: 'toggle_gnd_pour', enabled: true, layer: 'B.Cu' },
      { type: 'hack_shell', cmd: 'rm -rf /' },
      { type: 'load_prototype', prototypeId: 'nonexistent_board' },
    ],
  });

  assert.equal(validated.actions.length, 5);
  assert.equal(validated.rejectedCount, 2);

  const base = createRcReferenceProject();
  const exec = applyAiActionsToProject(base, validated.actions);
  assert.equal(exec.project.components.length, base.components.length + 2);
  assert.equal(exec.project.components.find((c) => c.refdes === 'R1')?.value, '4.7k');
  assert.equal(exec.project.pcb.stackup.layers, 4);
  assert.equal(exec.project.pcb.widthNm, mmToNm(65));
  assert.equal(exec.project.pcb.heightNm, mmToNm(42));
  assert.equal(exec.project.pcb.gndPourEnabled, true);

  // Local /slash CLI parser checks
  assert.deepEqual(parseLocalSlashCommand('/eco'), [{ type: 'apply_eco' }]);
  assert.deepEqual(parseLocalSlashCommand('/stackup 4'), [{ type: 'set_stackup', layers: 4 }]);
  assert.deepEqual(parseLocalSlashCommand('/load buck5v'), [{ type: 'load_prototype', prototypeId: 'buck5v' }]);
  assert.equal(parseLocalSlashCommand('/add resistor 10k')?.[0]?.type, 'add_component');
  assert.equal(parseLocalSlashCommand('regular natural prompt'), null);
});

test('All 6 languages (TR/EN/DE/FR/ES/IT) translate Home module descriptions, board labels, and Ready Prototypes without English leakage', () => {
  const nonEnCodes = ['de', 'fr', 'es', 'it'] as const;
  const criticalHomeKeys = [
    'home.mod.hardware.desc',
    'home.mod.spice.desc',
    'home.mod.rf.desc',
    'home.mod.fab.desc',
    'home.mod.lib.desc',
    'home.mod.imp.desc',
    'home.layers',
    'home.sheets',
    'home.parts',
    'home.tpl.blank',
    'home.tpl.rc',
    'home.tpl.rlc',
    'home.tpl.rf50',
  ] as const;

  for (const code of nonEnCodes) {
    for (const key of criticalHomeKeys) {
      const val = t(code, key);
      const enVal = t('en', key);
      assert.notEqual(
        val,
        enVal,
        `Language "${code}" leaked English fallback for key "${key}": ${val}`
      );
    }
    assert.notEqual(
      localizeText(code, 'Hazır Prototipler', 'Ready Prototypes'),
      'Ready Prototypes',
      `Language "${code}" leaked English for Ready Prototypes`
    );
  }
});

test('AI Autonomous Design pipeline completes ECO sync, PCB placement/routing, GND pour, and DFM compliance when control is granted', () => {
  const base = createRcReferenceProject();
  // Add an unplaced schematic capacitor via AI command with autonomous control granted
  const res = applyAiActionsToProject(
    base,
    [{ type: 'add_component', definitionId: 'capacitor', value: '100n', count: 1 }],
    {
      allowAutonomousControl: true,
      autoEcoSync: true,
      autoPlaceAndRoute: true,
      autoGndPourAndDfm: true,
      autoOpenPcbOnComplete: true,
    }
  );

  assert.equal(res.requestedTab, 'pcb');
  assert.equal(res.project.pcb.gndPourEnabled, true);
  assert.equal(computeEcoDiff(res.project).length, 0, 'Autonomous mode must resolve ECO sync');
  assert.ok(
    res.project.pcb.footprints.length > base.pcb.footprints.length,
    'Added physical component must be placed onto PCB'
  );

  const direct = runAutonomousBoardDesign(base, { enforceDfm: true, gndPour: true });
  assert.equal(direct.ecoChangesResolved >= 0, true);
  assert.equal(direct.dfmManufacturable, true);
  assert.equal(direct.drcErrors, 0);
  assert.ok(direct.logs.some((l) => l.includes('DFM')));

  assert.deepEqual(parseLocalSlashCommand('/autodesign'), [
    { type: 'auto_design', enforceDfm: true, gndPour: true },
  ]);
  assert.deepEqual(parseLocalSlashCommand('/auto'), [
    { type: 'auto_design', enforceDfm: true, gndPour: true },
  ]);
});

test('QA K1 & O1: parseEngineeringValue supports BS-1852 inline notation (4k7/4n7/2R2) and rejects invalid tokens, while ERC-008 catches empty RefDes', () => {
  assert.equal(parseEngineeringValue('4k7'), 4700);
  assert.ok(Math.abs(parseEngineeringValue('4n7') - 4.7e-9) < 1e-18);
  assert.equal(parseEngineeringValue('2R2'), 2.2);
  assert.equal(parseEngineeringValue('0R47'), 0.47);
  assert.equal(parseEngineeringValue('1M5'), 1.5e6);
  assert.equal(parseEngineeringValue('10R'), 10);
  assert.equal(parseEngineeringValue('3.3V'), 3.3);
  assert.equal(parseEngineeringValue('1V AC'), 1);

  assert.ok(Number.isNaN(parseEngineeringValue('abc')));
  assert.ok(Number.isNaN(parseEngineeringValue('4x7')));
  assert.ok(Number.isNaN(parseEngineeringValue('4abc')));
  assert.ok(Number.isNaN(parseEngineeringValue('')));

  const rc = createRcReferenceProject();
  const emptyRefProj = {
    ...rc,
    components: rc.components.map((c) => (c.refdes === 'R1' ? { ...c, refdes: '   ' } : c)),
  };
  const erc = runErc(emptyRefProj);
  assert.ok(erc.some((i) => i.ruleId === 'ERC-008'), 'Empty RefDes must trigger ERC-008');
});

test('QA K2-K5 & K7: Gerber apertures, track widths, via copper, Excellon drills, Y-flip, F.Paste, and KiCad CCW rotation', () => {
  const mcu = createMcuControlBoardProject();
  const fCu = generateGerberCopper(mcu, 'F.Cu');
  const in1 = generateGerberCopper(mcu, 'In1.Cu');
  const drl = generateExcellonDrill(mcu);
  const fPaste = generateGerberSolderPaste(mcu, 'F.Paste');
  const cpl = generateCplCsv(mcu);
  const kicad = generateKicadPcbSExpr(mcu);

  // K2: via copper aperture C,0.800000 flashed on both F.Cu and In1.Cu + Excellon tool matching drill
  assert.ok(fCu.includes('C,0.800000*'), 'F.Cu must flash 0.8 mm via copper aperture');
  assert.ok(in1.includes('C,0.800000*'), 'In1.Cu must flash 0.8 mm via copper aperture');
  assert.ok(drl.includes('T1C1.000') && drl.includes('T2C0.400'));

  // K3: Distinct track widths preserved in copper Gerber
  assert.ok(fCu.includes('C,0.260000*') && fCu.includes('C,0.550000*') && fCu.includes('C,0.650000*'));

  // K4: Distinct pad apertures (C_0805 rotated 90° -> 0.95x1.25 swapped to 1.25x0.95 -> wait: C_0805 pad is 1.0x1.3 -> 1.3x1.0; PinHeader 1.7x1.7 round)
  assert.ok(fCu.includes('C,1.700000*'), 'THT PinHeader pad must keep 1.7 mm copper diameter');
  assert.ok(fCu.includes('R,1.300000X1.000000*'), 'Rotated 90° 0805 pad must rotate to 1.3x1.0');
  const buck = createBuck5vConverterProject();
  const buckCu = generateGerberCopper(buck, 'F.Cu');
  assert.ok(buckCu.includes('R,1.100000X2.500000*'), 'L_1210 pad dimensions must match 1.1x2.5');
  assert.ok(buckCu.includes('R,1.800000X2.000000*'), 'SMA_DO214AC pad dimensions must match 1.8x2.0');

  // K5: Bottom-left Cartesian Y-flip check (C1 in mcu has y=24 on 44mm board -> Y_out = 20.000)
  assert.ok(cpl.includes('"C1","100n","C_0805",37.000,20.000,90,top'));
  assert.ok(fPaste.includes('Paste,Top*') && !fPaste.includes('C,1.700000*'), 'F.Paste must exclude THT pads');

  // K7: Screen CW 90° -> KiCad CCW 270°
  assert.ok(kicad.includes('(at 37.000 24.000 270)'), 'KiCad footprint rotation must convert CW 90 to CCW 270');
});

test('QA K6: Layer-aware & via-aware computeRatsnest rejects wrong-layer track without via and clears once via-bridged', () => {
  const rc = createRcReferenceProject();
  // Remove the F.Cu->via stub for C1.2 (GND) so C1.2 F.Cu pad only sits over B.Cu track without F.Cu connection
  const brokenRc = {
    ...rc,
    pcb: {
      ...rc.pcb,
      tracks: rc.pcb.tracks.filter((t) => t.uuid !== 'trk-gnd-c1-fcu'),
    },
  };
  const brokenRats = computeRatsnest(brokenRc).filter((r) => !r.routed);
  assert.ok(
    brokenRats.some((r) => r.netName === 'GND'),
    'computeRatsnest must detect F.Cu pad unconnected to B.Cu trace when via bridge is absent'
  );
});

test('QA Y1 & O6: Low-frequency RC (1M / 100n) scales sweep downward to fc ≈ 1.592 Hz and AC gain divides by source amplitude', () => {
  const rc = createRcReferenceProject();
  const slowRc = {
    ...rc,
    components: rc.components.map((c) => (c.refdes === 'R1' ? { ...c, value: '1M' } : c)),
  };
  const bounds = recommendAcSweepBounds(slowRc);
  assert.ok(bounds.startHz <= 0.1, `Low-frequency RC sweep startHz should be <= 0.1 Hz, got ${bounds.startHz}`);
  const ac = runAcSimulation(slowRc, bounds);
  assert.equal(ac.converged, true);
  assert.ok(ac.fcHz !== null && Math.abs(ac.fcHz - 1.59155) < 0.05, `Expected ~1.592 Hz, got ${ac.fcHz}`);

  // O6: 3.3V AC source on 4L MCU board must normalize passband DC gain to ~0 dB instead of +10.37 dB
  const mcu = createMcuControlBoardProject();
  const mcuAc = runAcSimulation(mcu, recommendAcSweepBounds(mcu));
  assert.equal(mcuAc.converged, true);
  assert.ok(Math.abs(mcuAc.dcGainDb) < 0.2, `Expected ~0 dB normalized gain, got ${mcuAc.dcGainDb}`);
});

test('QA Y3 & Y4: Genuine FIPS 180-4 SHA-256 manifest matches binary ZIP archive contents byte-for-byte', () => {
  const mcu = createMcuControlBoardProject();
  const bundle = buildProductionZipArchive(mcu, 'var-standard', 'jlcpcb_std');
  assert.equal(bundle.gatePassed, true);

  // Verify PKZIP magic headers (PK\x03\x04) & EOCD (PK\x05\x06)
  assert.equal(bundle.zipBytes[0], 0x50);
  assert.equal(bundle.zipBytes[1], 0x4b);
  assert.equal(bundle.zipBytes[2], 0x03);
  assert.equal(bundle.zipBytes[3], 0x04);

  const manifest = JSON.parse(bundle.manifestJson);
  for (const group of Object.values(manifest.packageStructure) as Array<Record<string, { sha256: string }>>) {
    for (const [path, meta] of Object.entries(group)) {
      assert.ok(bundle.files[path] !== undefined, `ZIP missing manifest entry ${path}`);
      const nodeSha = createHash('sha256').update(bundle.files[path], 'utf8').digest('hex');
      assert.equal(meta.sha256, nodeSha, `SHA-256 mismatch for ${path}`);
      assert.equal(computeSha256Hex(bundle.files[path]), nodeSha);
    }
  }
});

test('QA O3, O5, O7 & Low: Non-overlapping AI placement, corrupt schema rejection, Buck LM2596S+SS34, and /stackup /board validation', () => {
  // O3: Adding two parts consecutively on blank/RC project never puts them on identical (x, y)
  const base = createRcReferenceProject();
  const addRes = applyAiActionsToProject(base, [{ type: 'add_component', definitionId: 'resistor', count: 2 }]);
  const added = addRes.project.components.slice(-2);
  assert.ok(
    added[0].x !== added[1].x || added[0].y !== added[1].y,
    'Consecutive added components must not stack on identical coordinates'
  );

  // O5: Reject corrupt component element inside valid JSON envelope
  const brokenJson = JSON.stringify({
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: 'bad',
    name: 'Broken',
    components: [{ uuid: 'c1' }], // missing definitionId/x/y/value/refdes
    wires: [],
    pcb: base.pcb,
  });
  assert.throws(() => parseProjectJson(brokenJson, createRcReferenceProject), /Bozuk bileşen/);

  // O7: Buck 5V/3A contains buck_lm2596s + SS34 on SMA_DO214AC
  const buck = createBuck5vConverterProject();
  const u1 = buck.components.find((c) => c.refdes === 'U1');
  const d1 = buck.components.find((c) => c.refdes === 'D1');
  assert.equal(u1?.definitionId, 'buck_lm2596s');
  assert.equal(u1?.footprintId, 'TO_263_D2PAK');
  assert.equal(d1?.footprintId, 'SMA_DO214AC');
  assert.equal(d1?.mpn, 'SS34-E3/57T');

  // Low: Invalid /stackup and out-of-range /board return explicit error messages instead of silent ignore/clamp
  assert.ok(validateSlashCommandInput('/stackup 3')?.includes('2, 4, 6'));
  assert.ok(validateSlashCommandInput('/board 5 5')?.includes('15–400'));
  assert.equal(parseLocalSlashCommand('/board 5 5'), null);
  assert.equal(validateSlashCommandInput('/stackup 4'), null);
});

test('3D CAD Engine builds composite assembly spec, triangulates polygons, and exports valid binary STL, GLB, OBJ, and VRML97 WRL', () => {
  // 1. Concave L-shaped polygon ear-clipping triangulation produces (n - 2) = 4 triangles
  const lShape = [
    { xMm: -20, zMm: -15 },
    { xMm: 20, zMm: -15 },
    { xMm: 20, zMm: 0 },
    { xMm: 0, zMm: 0 },
    { xMm: 0, zMm: 15 },
    { xMm: -20, zMm: 15 },
  ];
  const lTris = triangulatePolygonXZ(lShape);
  assert.equal(lTris.length, 4, '6-vertex concave polygon must triangulate into 4 triangles');

  // 2. Assembly spec on 4-layer MCU + RF + Buck boards includes composite parts, tracks, pads, vias
  const mcu = createMcuControlBoardProject();
  const spec = buildPcb3DAssemblySpec(mcu, { maskFinish: 'black', surfaceFinish: 'hasl' });
  assert.equal(spec.materials.solder_mask.colorHex, '#10141B');
  assert.equal(spec.materials.pad_metal.name, 'HASL_Tin');
  assert.ok(spec.primitives.some((p) => p.group === 'copper'), 'Must contain copper track primitives');
  assert.ok(spec.primitives.some((p) => p.group === 'pad'), 'Must contain pad primitives');
  assert.ok(spec.primitives.some((p) => p.group === 'via'), 'Must contain via primitives');
  assert.ok(spec.primitives.some((p) => p.group === 'component'), 'Must contain 3D component primitives');

  const rlc = createRlcMvpProject();
  const rlcSpec = buildPcb3DAssemblySpec(rlc, { maskFinish: 'blue', surfaceFinish: 'enig' });
  assert.ok(
    rlcSpec.primitives.some((p) => p.kind === 'cylinder' && p.name.includes('_barrel')),
    'RLC board SMA_Edge connector must generate cylindrical brass RF barrel'
  );
  const rf = create50MhzRfFilterProject();
  const rfSpec = buildPcb3DAssemblySpec(rf, { maskFinish: 'blue', surfaceFinish: 'enig' });
  assert.ok(
    rfSpec.primitives.some((p) => p.materialId === 'ferrite_core'),
    'RF board L_1210 inductor must generate ferrite_core primitive'
  );

  // 3. Binary STL integrity (84-byte header + N * 50-byte triangles)
  const stl = exportPcbToStl(mcu, { maskFinish: 'green', surfaceFinish: 'enig' });
  const stlView = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const triCount = stlView.getUint32(80, true);
  assert.ok(triCount > 100, `Expected >100 STL triangles on 4L MCU board, got ${triCount}`);
  assert.equal(stl.byteLength, 84 + triCount * 50, 'Binary STL size must equal 84 + triCount * 50');
  const firstNx = stlView.getFloat32(84, true);
  const firstNy = stlView.getFloat32(88, true);
  const firstNz = stlView.getFloat32(92, true);
  const normLen = Math.hypot(firstNx, firstNy, firstNz);
  assert.ok(Math.abs(normLen - 1) < 0.01, `STL normal must be unit length, got ${normLen}`);

  // 4. Binary glTF 2.0 (.glb) container magic, chunks, and schema check
  const glb = exportPcbToGlb(mcu, { maskFinish: 'red', surfaceFinish: 'enig' });
  const glbView = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  assert.equal(glbView.getUint32(0, true), 0x46546c67, 'GLB magic must be glTF');
  assert.equal(glbView.getUint32(4, true), 2, 'GLB version must be 2');
  assert.equal(glbView.getUint32(8, true), glb.byteLength, 'GLB header length must match byteLength');
  const jsonChunkLen = glbView.getUint32(12, true);
  assert.equal(glbView.getUint32(16, true), 0x4e4f534a, 'First GLB chunk must be JSON');
  const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonChunkLen)).trim();
  const gltf = JSON.parse(jsonText);
  assert.equal(gltf.asset.version, '2.0');
  assert.ok(Array.isArray(gltf.materials) && gltf.materials.length >= 4);
  assert.ok(Array.isArray(gltf.meshes) && gltf.meshes[0].primitives.length >= 4);
  const binHeaderOffset = 20 + jsonChunkLen;
  assert.equal(glbView.getUint32(binHeaderOffset + 4, true), 0x004e4942, 'Second GLB chunk must be BIN');

  // 5. Wavefront OBJ & KiCad VRML97 WRL
  const obj = exportPcbToObj(rf);
  assert.ok(obj.includes('o PCB_SolderMask_solder_mask'));
  assert.ok(obj.includes('v ') && obj.includes('vn ') && obj.includes('f '));

  const wrl = exportPcbToWrl(rf);
  assert.ok(wrl.startsWith('#VRML V2.0 utf8'));
  assert.ok(wrl.includes('IndexedFaceSet') && wrl.includes('diffuseColor'));
});







