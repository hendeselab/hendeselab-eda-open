import type { ProjectGraph, RuleIssue } from './types';
import {
  computeEcoDiff,
  computeRatsnest,
  generateBomRows,
  getFootprintPadsWorldMm,
  runDrc,
  runErc,
} from './edaRules';
import { getActiveCopperLayers, nmToMm } from './library';

export type FabProfileId = 'jlcpcb_std' | 'pcbway_std' | 'eurocircuits_6e' | 'jlcpcb_hdi';

export interface FabCapabilityProfile {
  id: FabProfileId;
  name: string;
  vendor: string;
  supportedLayers: number[];
  minTrackWidthMm: number;
  minClearanceMm: number;
  minViaDrillMm: number;
  minAnnularRingMm: number;
  minEdgeClearanceMm: number;
  minBoardMm: number;
  maxBoardMm: number;
  leadTimeLabel: string;
  basePriceUsd5Pcs: number;
  notesEn: string;
  notesTr: string;
}

export const FAB_PROFILES: FabCapabilityProfile[] = [
  {
    id: 'jlcpcb_std',
    name: 'JLCPCB Standard (2L / 4L)',
    vendor: 'JLCPCB',
    supportedLayers: [2, 4],
    minTrackWidthMm: 0.127,
    minClearanceMm: 0.127,
    minViaDrillMm: 0.3,
    minAnnularRingMm: 0.13,
    minEdgeClearanceMm: 0.3,
    minBoardMm: 10,
    maxBoardMm: 400,
    leadTimeLabel: '2–4 days',
    basePriceUsd5Pcs: 2,
    notesEn: 'Economy 2L/4L FR-4 (5 mil trace/space, 0.3 mm via drill, HASL/ENIG).',
    notesTr: 'Ekonomik 2L/4L FR-4 (0.127 mm yol/boşluk, 0.30 mm via matkap, HASL/ENIG).',
  },
  {
    id: 'pcbway_std',
    name: 'PCBWay Standard Prototype',
    vendor: 'PCBWay',
    supportedLayers: [2, 4, 6],
    minTrackWidthMm: 0.15,
    minClearanceMm: 0.15,
    minViaDrillMm: 0.3,
    minAnnularRingMm: 0.15,
    minEdgeClearanceMm: 0.3,
    minBoardMm: 10,
    maxBoardMm: 500,
    leadTimeLabel: '2–3 days',
    basePriceUsd5Pcs: 5,
    notesEn: 'Standard 6 mil trace/space, 0.3 mm drill, wide mask color selection.',
    notesTr: 'Standart 0.15 mm yol/boşluk, 0.30 mm matkap, geniş lehim maskesi seçeneği.',
  },
  {
    id: 'eurocircuits_6e',
    name: 'Eurocircuits Class 6E (EU)',
    vendor: 'Eurocircuits',
    supportedLayers: [2, 4, 6, 8],
    minTrackWidthMm: 0.15,
    minClearanceMm: 0.15,
    minViaDrillMm: 0.25,
    minAnnularRingMm: 0.125,
    minEdgeClearanceMm: 0.35,
    minBoardMm: 15,
    maxBoardMm: 450,
    leadTimeLabel: '3–5 days (EU)',
    basePriceUsd5Pcs: 38,
    notesEn: 'IPC-A-600 Class 2/3 European manufacturing with strict edge clearance.',
    notesTr: 'IPC-A-600 Sınıf 2/3 Avrupa üretimi ve hassas kenar boşluğu kontrolü.',
  },
  {
    id: 'jlcpcb_hdi',
    name: 'JLCPCB Precision (4L / 6L / 8L)',
    vendor: 'JLCPCB',
    supportedLayers: [2, 4, 6, 8],
    minTrackWidthMm: 0.09,
    minClearanceMm: 0.09,
    minViaDrillMm: 0.15,
    minAnnularRingMm: 0.1,
    minEdgeClearanceMm: 0.25,
    minBoardMm: 10,
    maxBoardMm: 400,
    leadTimeLabel: '4–6 days',
    basePriceUsd5Pcs: 18,
    notesEn: 'Controlled-impedance 4/6/8-layer FR-4 with 3.5 mil trace & 0.15 mm drill.',
    notesTr: 'Empedans kontrollü 4/6/8 katman FR-4, 0.09 mm ince yol ve 0.15 mm via matkap.',
  },
];

export type DfmStatus = 'pass' | 'warn' | 'fail';

export interface DfmCheckItem {
  id: string;
  category: 'Geometry' | 'Copper & Drill' | 'Electrical' | 'Assembly';
  titleEn: string;
  titleTr: string;
  status: DfmStatus;
  measured: string;
  limit: string;
  detailEn: string;
  detailTr: string;
}

export interface PcbDfmReport {
  profile: FabCapabilityProfile;
  manufacturable: boolean;
  score: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  boardWidthMm: number;
  boardHeightMm: number;
  boardAreaCm2: number;
  copperLayers: number;
  minTrackMm: number | null;
  minViaDrillMm: number | null;
  minAnnularRingMm: number | null;
  minEdgeClearanceMm: number | null;
  unroutedNets: number;
  estimatedPriceUsd5Pcs: number;
  checks: DfmCheckItem[];
}

export function getFabProfile(id: FabProfileId): FabCapabilityProfile {
  return FAB_PROFILES.find((p) => p.id === id) ?? FAB_PROFILES[0];
}

/**
 * Pure deterministic DFM validator evaluating actual PCB geometry,
 * stackup, tracks, vias, pad edge clearances, ratsnest, ERC/DRC/ECO, and BOM readiness
 * against a selected fabrication house capability profile.
 */
export function evaluatePcbDfm(
  project: ProjectGraph,
  profileId: FabProfileId = 'jlcpcb_std',
  precomputed?: { ercIssues?: RuleIssue[]; drcIssues?: RuleIssue[] }
): PcbDfmReport {
  const profile = getFabProfile(profileId);
  const ercIssues = precomputed?.ercIssues ?? runErc(project);
  const drcIssues = precomputed?.drcIssues ?? runDrc(project);
  const ecoChanges = computeEcoDiff(project);
  const ratsnest = computeRatsnest(project);
  const bomRows = generateBomRows(project);
  const activeCopper = getActiveCopperLayers(project.pcb.stackup);

  const boardW = nmToMm(project.pcb.widthNm);
  const boardH = nmToMm(project.pcb.heightNm);
  const boardAreaCm2 = Number(((boardW * boardH) / 100).toFixed(2));
  const copperLayers = project.pcb.stackup.layers || activeCopper.length;

  // Measure real minimum track width
  let minTrackMm: number | null = null;
  for (const tr of project.pcb.tracks) {
    const w = nmToMm(tr.widthNm);
    if (minTrackMm === null || w < minTrackMm) minTrackMm = w;
  }

  // Measure real minimum via drill & annular ring
  let minViaDrillMm: number | null = null;
  let minAnnularRingMm: number | null = null;
  for (const v of project.pcb.vias) {
    const drill = nmToMm(v.drillNm);
    const diam = nmToMm(v.diameterNm);
    const annular = (diam - drill) / 2;
    if (minViaDrillMm === null || drill < minViaDrillMm) minViaDrillMm = drill;
    if (minAnnularRingMm === null || annular < minAnnularRingMm) minAnnularRingMm = annular;
  }

  // Measure minimum edge-to-copper clearance across tracks, vias, and non-RF-edge pads
  let rawEdgeDistMm = Number.POSITIVE_INFINITY;
  const recordEdgeDist = (xMm: number, yMm: number, halfExtentMm: number) => {
    const d = Math.min(xMm - halfExtentMm, yMm - halfExtentMm, boardW - (xMm + halfExtentMm), boardH - (yMm + halfExtentMm));
    if (d < rawEdgeDistMm) rawEdgeDistMm = d;
  };
  for (const tr of project.pcb.tracks) {
    const halfW = nmToMm(tr.widthNm) / 2;
    for (const pt of tr.points) {
      recordEdgeDist(nmToMm(pt.xNm), nmToMm(pt.yNm), halfW);
    }
  }
  for (const v of project.pcb.vias) {
    recordEdgeDist(nmToMm(v.xNm), nmToMm(v.yNm), nmToMm(v.diameterNm) / 2);
  }
  for (const fp of project.pcb.footprints) {
    if (fp.footprintId === 'SMA_Edge') continue; // edge-launch RF connector sits intentionally at edge
    const pads = getFootprintPadsWorldMm(fp, project.pcb.customFootprints);
    for (const p of pads) {
      const r = Math.max(p.widthMm, p.heightMm) / 2;
      recordEdgeDist(p.xMm, p.yMm, r);
    }
  }
  const minEdgeClearanceMm: number | null = Number.isFinite(rawEdgeDistMm) ? rawEdgeDistMm : null;

  const unroutedNets = ratsnest.filter((r) => !r.routed).length;
  const ercErr = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErr = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const missingMpnCount = bomRows.filter((r) => !r.dnp && (!r.mpn || r.mpn === 'SIM-ONLY')).length;

  const checks: DfmCheckItem[] = [];

  // 1. Board Dimensions
  const dimOk =
    boardW >= profile.minBoardMm &&
    boardH >= profile.minBoardMm &&
    boardW <= profile.maxBoardMm &&
    boardH <= profile.maxBoardMm;
  checks.push({
    id: 'DFM-01',
    category: 'Geometry',
    titleEn: 'Board Outline Dimensions',
    titleTr: 'Kart Dış Ölçüleri (Edge.Cuts)',
    status: dimOk ? 'pass' : 'fail',
    measured: `${boardW.toFixed(1)} × ${boardH.toFixed(1)} mm (${boardAreaCm2} cm²)`,
    limit: `${profile.minBoardMm}–${profile.maxBoardMm} mm`,
    detailEn: dimOk
      ? 'Board size fits cleanly within standard fab panelization bounds.'
      : 'Board dimensions fall outside the selected fab-house process range.',
    detailTr: dimOk
      ? 'Kart boyutları seçili üreticinin standart panel sınırları içerisindedir.'
      : 'Kart boyutları seçili üreticinin izin verilen üretim aralığının dışındadır.',
  });

  // 2. Stackup Layer Count
  const layersOk = profile.supportedLayers.includes(copperLayers);
  checks.push({
    id: 'DFM-02',
    category: 'Geometry',
    titleEn: 'Copper Stackup Layer Count',
    titleTr: 'Bakır Katman Sayısı (Stackup)',
    status: layersOk ? 'pass' : 'fail',
    measured: `${copperLayers}L (${project.pcb.stackup.material})`,
    limit: `${profile.supportedLayers.join('/')}L`,
    detailEn: layersOk
      ? `${copperLayers}-layer stackup is directly supported by ${profile.vendor}.`
      : `Switch fab profile (e.g. JLCPCB Precision / Eurocircuits) to fabricate ${copperLayers} layers.`,
    detailTr: layersOk
      ? `${copperLayers} katmanlı yapı ${profile.vendor} tarafından doğrudan desteklenir.`
      : `${copperLayers} katmanlı üretim için yüksek hassasiyetli üretici profili seçin.`,
  });

  // 3. Minimum Trace Width
  const trackCheckVal = minTrackMm ?? nmToMm(project.pcb.minTrackWidthNm);
  const trackOk = trackCheckVal >= profile.minTrackWidthMm - 1e-6;
  checks.push({
    id: 'DFM-03',
    category: 'Copper & Drill',
    titleEn: 'Minimum Copper Trace Width',
    titleTr: 'Minimum Bakır Yol Genişliği',
    status: project.pcb.tracks.length === 0 ? 'warn' : trackOk ? 'pass' : 'fail',
    measured: minTrackMm !== null ? `${minTrackMm.toFixed(3)} mm` : 'No tracks yet',
    limit: `≥ ${profile.minTrackWidthMm.toFixed(3)} mm`,
    detailEn:
      project.pcb.tracks.length === 0
        ? 'No routed copper tracks present yet; route board before ordering.'
        : trackOk
        ? 'All routed traces meet fab etching width tolerance.'
        : `At least one trace (${minTrackMm?.toFixed(3)} mm) is narrower than ${profile.minTrackWidthMm} mm.`,
    detailTr:
      project.pcb.tracks.length === 0
        ? 'Henüz yönlendirilmiş bakır yol yok; üretim öncesi yolları çizin.'
        : trackOk
        ? 'Tüm bakır yollar üreticinin minimum aşındırma genişliğine uygundur.'
        : `En az bir yol (${minTrackMm?.toFixed(3)} mm), ${profile.minTrackWidthMm} mm sınırının altındadır.`,
  });

  // 4. Minimum Clearance
  const ruleClearanceMm = nmToMm(project.pcb.minClearanceNm);
  const clearanceOk = ruleClearanceMm >= profile.minClearanceMm - 1e-6 && drcErr === 0;
  checks.push({
    id: 'DFM-04',
    category: 'Copper & Drill',
    titleEn: 'Copper-to-Copper Clearance & Shorts',
    titleTr: 'Bakır Boşluk ve Kısa Devre Kontrolü',
    status: clearanceOk ? 'pass' : 'fail',
    measured: `${ruleClearanceMm.toFixed(3)} mm · ${drcErr} DRC err`,
    limit: `≥ ${profile.minClearanceMm.toFixed(3)} mm · 0 DRC`,
    detailEn: clearanceOk
      ? 'Design clearance rule and real copper geometry pass without shorts.'
      : 'Clearance rule is below fab minimum or active DRC errors exist.',
    detailTr: clearanceOk
      ? 'Bakır boşluk kuralı ve gerçek geometri kısa devre olmadan geçti.'
      : 'Boşluk kuralı üretici limitinin altında veya aktif DRC hatası mevcut.',
  });

  // 5. Via Drill & Annular Ring
  const viaOk =
    (minViaDrillMm === null || minViaDrillMm >= profile.minViaDrillMm - 1e-6) &&
    (minAnnularRingMm === null || minAnnularRingMm >= profile.minAnnularRingMm - 1e-6);
  checks.push({
    id: 'DFM-05',
    category: 'Copper & Drill',
    titleEn: 'Via Drill & Annular Ring',
    titleTr: 'Via Matkap Çapı ve Bakır Halka',
    status: viaOk ? 'pass' : 'fail',
    measured:
      minViaDrillMm !== null && minAnnularRingMm !== null
        ? `Ø${minViaDrillMm.toFixed(2)} mm / ring ${minAnnularRingMm.toFixed(2)} mm`
        : 'No vias (0)',
    limit: `Ø≥${profile.minViaDrillMm} mm / ring ≥${profile.minAnnularRingMm} mm`,
    detailEn: viaOk
      ? 'All plated through-vias satisfy mechanical drill and annular ring minimums.'
      : 'One or more vias violate minimum drill diameter or copper annular ring width.',
    detailTr: viaOk
      ? 'Tüm vialar minimum matkap çapı ve bakır halka (annular ring) şartlarını sağlıyor.'
      : 'Bir veya daha fazla via minimum matkap çapı veya bakır halka sınırını ihlal ediyor.',
  });

  // 6. Edge-to-Copper Clearance
  const edgeOk = minEdgeClearanceMm === null || minEdgeClearanceMm >= profile.minEdgeClearanceMm - 1e-6;
  const edgeMeasuredLabel = minEdgeClearanceMm !== null ? `${minEdgeClearanceMm.toFixed(2)} mm` : 'N/A';
  checks.push({
    id: 'DFM-06',
    category: 'Geometry',
    titleEn: 'Copper-to-Board-Edge Clearance',
    titleTr: 'Kart Kenarı – Bakır Mesafesi',
    status: edgeOk ? 'pass' : 'fail',
    measured: edgeMeasuredLabel,
    limit: `≥ ${profile.minEdgeClearanceMm.toFixed(2)} mm`,
    detailEn: edgeOk
      ? 'Copper tracks, vias, and pads maintain safe margin from milled board edges.'
      : `Copper feature lies ${edgeMeasuredLabel} from edge (risk of V-cut / router burr).`,
    detailTr: edgeOk
      ? 'Yollar, vialar ve padler kesim kenarından güvenli mesafede duruyor.'
      : `Bakır eleman kart kenarına ${edgeMeasuredLabel} yakında (freze/V-cut riski).`,
  });

  // 7. Routing Completion (Ratsnest)
  checks.push({
    id: 'DFM-07',
    category: 'Electrical',
    titleEn: 'Net Routing Completion (Ratsnest)',
    titleTr: 'Yönlendirme Tamamlanma (Ratsnest)',
    status: unroutedNets === 0 ? 'pass' : 'warn',
    measured: unroutedNets === 0 ? '100% routed (0 open)' : `${unroutedNets} unrouted net(s)`,
    limit: '0 open nets',
    detailEn:
      unroutedNets === 0
        ? 'Every electrical net on the board has verified copper continuity.'
        : 'Unrouted airwires remain. Run Auto-Router or finish manual traces in PCB Studio.',
    detailTr:
      unroutedNets === 0
        ? 'Karttaki tüm elektriksel ağların bakır bağlantısı tamamlanmıştır.'
        : 'Tamamlanmamış ratsnest bağlantıları var. PCB Editöründe Otomatik Yönlendiriciyi çalıştırabilirsiniz.',
  });

  // 8. ERC + ECO Sync Gate
  const syncOk = ercErr === 0 && ecoChanges.length === 0;
  checks.push({
    id: 'DFM-08',
    category: 'Electrical',
    titleEn: 'Schematic ERC & SCH↔PCB ECO Sync',
    titleTr: 'Şematik ERC ve SCH↔PCB ECO Senkronu',
    status: syncOk ? 'pass' : 'fail',
    measured: `ERC: ${ercErr} · ECO: ${ecoChanges.length}`,
    limit: 'ERC: 0 · ECO: 0',
    detailEn: syncOk
      ? 'Schematic electrical rules and PCB footprints are 100% synchronized.'
      : 'Resolve ERC errors or run F8 ECO sync before generating Gerbers.',
    detailTr: syncOk
      ? 'Şematik elektriksel kontrolleri ve PCB yerleşimi %100 senkronizedir.'
      : 'Gerber üretmeden önce ERC hatalarını giderin veya F8 ECO senkronizasyonu uygulayın.',
  });

  // 9. SMT Assembly BOM/CPL Readiness
  const smtReady = bomRows.length > 0 && missingMpnCount === 0;
  checks.push({
    id: 'DFM-09',
    category: 'Assembly',
    titleEn: 'SMT Assembly BOM & MPN Completeness',
    titleTr: 'SMT Dizgi BOM ve MPN Eksiksizliği',
    status: smtReady ? 'pass' : 'warn',
    measured: `${bomRows.length} BOM lines · ${missingMpnCount} missing MPN`,
    limit: 'All physical parts with MPN',
    detailEn: smtReady
      ? 'All physical components carry valid MPNs for turnkey SMT assembly.'
      : 'Some components lack an MPN; verify supplier codes before turnkey SMT ordering.',
    detailTr: smtReady
      ? 'Tüm fiziksel bileşenler anahtar teslim SMT dizgi için geçerli MPN içeriyor.'
      : 'Bazı bileşenlerde MPN eksik; dizgi siparişi öncesi tedarikçi kodlarını kontrol edin.',
  });

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const score = Math.round(((passCount + warnCount * 0.5) / checks.length) * 100);
  const manufacturable = failCount === 0;

  // Indicative fab cost estimate for 5 pcs based on layer count & board area
  const layerMultiplier = copperLayers <= 2 ? 1 : copperLayers === 4 ? 2.2 : copperLayers === 6 ? 4.5 : 7.0;
  const areaFactor = boardAreaCm2 > 100 ? boardAreaCm2 / 100 : 1;
  const estimatedPriceUsd5Pcs = Number((profile.basePriceUsd5Pcs * layerMultiplier * areaFactor).toFixed(2));

  return {
    profile,
    manufacturable,
    score,
    passCount,
    warnCount,
    failCount,
    boardWidthMm: boardW,
    boardHeightMm: boardH,
    boardAreaCm2,
    copperLayers,
    minTrackMm,
    minViaDrillMm,
    minAnnularRingMm,
    minEdgeClearanceMm,
    unroutedNets,
    estimatedPriceUsd5Pcs,
    checks,
  };
}

export function exportDfmReportMarkdown(project: ProjectGraph, report: PcbDfmReport): string {
  const lines = [
    `# HendeseLab EDA — PCB Manufacturability (DFM) Report`,
    ``,
    `- **Project:** ${project.name} (rev ${project.revision})`,
    `- **Fab Profile:** ${report.profile.name} (${report.profile.vendor})`,
    `- **Verdict:** ${report.manufacturable ? 'READY FOR FABRICATION (PASS)' : 'ACTION REQUIRED (FAIL)'} — Score ${report.score}/100`,
    `- **Board:** ${report.boardWidthMm.toFixed(1)} × ${report.boardHeightMm.toFixed(1)} mm (${report.boardAreaCm2} cm²), ${report.copperLayers} layers (${project.pcb.stackup.material})`,
    `- **Estimated 5-pc Bare PCB:** ~$${report.estimatedPriceUsd5Pcs.toFixed(2)} USD (${report.profile.leadTimeLabel})`,
    ``,
    `| Rule | Category | Check | Status | Measured | Fab Limit |`,
    `|------|----------|-------|--------|----------|-----------|`,
    ...report.checks.map(
      (c) =>
        `| ${c.id} | ${c.category} | ${c.titleEn} | ${c.status.toUpperCase()} | ${c.measured} | ${c.limit} |`
    ),
    ``,
    `Generated by HendeseLab EDA DFM Validator.`,
  ];
  return lines.join('\n');
}
