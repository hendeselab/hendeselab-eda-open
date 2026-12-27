import React, { useMemo, useState } from 'react';
import {
  Download,
  CheckCircle2,
  AlertTriangle,
  FileCode2,
  Layers,
  ShieldCheck,
  XCircle,
  CircuitBoard,
  RefreshCw,
  Wrench,
  PackageCheck,
  Box,
} from 'lucide-react';
import type { CopperLayer, EcoChange, ProjectGraph, RuleIssue } from '../core/types';
import {
  generateBomCsv,
  generateBomRows,
  generateCplCsv,
  generateFabricationFiles,
  generateKicadPcbSExpr,
  generateReleaseManifest,
} from '../core/edaRules';
import { buildProductionZipArchive } from '../core/archive';
import { verifyFabrication } from '../core/camVerify';
import {
  evaluatePcbDfm,
  exportDfmReportMarkdown,
  FAB_PROFILES,
  type FabProfileId,
} from '../core/dfmEngine';
import { getActiveCopperLayers, nmToMm } from '../core/library';
import {
  getActiveVariant,
  getEffectiveComponentState,
  getProjectVariants,
} from '../core/services';
import { localizeText, type Language } from '../core/i18n';
import {
  exportPcbToGlb,
  exportPcbToObj,
  exportPcbToStl,
  exportPcbToWrl,
  MASK_3D_PALETTES,
  type Pcb3DMaskFinish,
  type Pcb3DSurfaceFinish,
} from '../core/export3d';
import { GerberCamViewer } from './GerberCamViewer';

interface ManufacturingStudioProps {
  lang: Language;
  project: ProjectGraph;
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  ecoChanges: EcoChange[];
  onDownloadText: (filename: string, content: string) => void;
  onDownloadBytes?: (filename: string, bytes: Uint8Array, mimeType?: string) => void;
  onSelectVariant?: (variantId: string) => void;
  onToggleComponentDnp?: (uuid: string) => void;
  onOpenPcb?: () => void;
  onAutoRoute?: () => void;
  onApplyEco?: () => void;
}

type PreviewKind =
  | CopperLayer
  | 'F.Mask'
  | 'B.Mask'
  | 'F.Paste'
  | 'B.Paste'
  | 'F.SilkS'
  | 'B.SilkS'
  | 'Edge.Cuts'
  | 'drill'
  | 'drill-npth'
  | 'ipc'
  | 'gbrjob'
  | 'kicad'
  | 'manifest';

export const ManufacturingStudio: React.FC<ManufacturingStudioProps> = ({
  lang,
  project,
  ercIssues,
  drcIssues,
  ecoChanges,
  onDownloadText,
  onDownloadBytes,
  onSelectVariant,
  onToggleComponentDnp,
  onOpenPcb,
  onAutoRoute,
  onApplyEco,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [previewKind, setPreviewKind] = useState<PreviewKind>('F.Cu');
  const [fabProfileId, setFabProfileId] = useState<FabProfileId>('jlcpcb_std');
  const [cadMaskFinish, setCadMaskFinish] = useState<Pcb3DMaskFinish>('green');
  const [cadSurfaceFinish, setCadSurfaceFinish] = useState<Pcb3DSurfaceFinish>('enig');

  const variants = useMemo(() => getProjectVariants(project), [project]);
  const activeVariant = useMemo(() => getActiveVariant(project), [project]);

  const activeCopperLayers = useMemo(
    () => getActiveCopperLayers(project.pcb.stackup),
    [project.pcb.stackup]
  );

  const bomRows = useMemo(
    () => generateBomRows(project, activeVariant.id),
    [activeVariant.id, project]
  );

  // Map component UUIDs by refdes for per-row DNP toggle
  const physicalCompByRef = useMemo(() => {
    const map = new Map<string, { uuid: string; dnp: boolean }>();
    for (const c of project.components) {
      if (c.role !== 'physical') continue;
      const eff = getEffectiveComponentState(project, c, activeVariant.id);
      map.set(c.refdes, { uuid: c.uuid, dnp: eff.dnp });
    }
    return map;
  }, [activeVariant.id, project]);

  // Filter Pick & Place CPL rows to match DNP exclusions of active variant
  const populatedFootprints = useMemo(
    () =>
      project.pcb.footprints.filter((fp) => {
        const comp = project.components.find((c) => c.uuid === fp.uuid);
        if (!comp) return true;
        return !getEffectiveComponentState(project, comp, activeVariant.id).dnp;
      }),
    [activeVariant.id, project]
  );

  // One export, read back and compared with the schematic before anything can be downloaded
  const fabFiles = useMemo(() => generateFabricationFiles(project), [project]);
  const cam = useMemo(() => verifyFabrication(project, fabFiles), [fabFiles, project]);
  const camErrors = cam.findings.filter((f) => f.severity === 'error').length;
  const kicadText = useMemo(() => generateKicadPcbSExpr(project), [project]);
  const manifestText = useMemo(
    () => generateReleaseManifest(project, activeVariant.id),
    [activeVariant.id, project]
  );

  const dfmReport = useMemo(
    () => evaluatePcbDfm(project, fabProfileId, { ercIssues, drcIssues }),
    [drcIssues, ercIssues, fabProfileId, project]
  );

  const ercErrors = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErrors = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const releaseGateBlocked = ercErrors > 0 || drcErrors > 0 || !cam.ok;
  const waivedCount =
    ercIssues.filter((i) => i.waived).length + drcIssues.filter((i) => i.waived).length;
  const physicalCount = project.components.filter((c) => c.role === 'physical').length;
  const simOnlyCount = project.components.filter((c) => c.role === 'simulation-only').length;
  const dnpCount = bomRows.filter((r) => r.dnp).length;
  const readyForRelease = !releaseGateBlocked && ecoChanges.length === 0;

  const handleDownloadFullBundle = () => {
    if (releaseGateBlocked) return;
    const bundle = buildProductionZipArchive(project, activeVariant.id, fabProfileId);
    const filename = `${project.name}-${fabProfileId}-production-bundle.zip`;
    if (onDownloadBytes) {
      onDownloadBytes(filename, bundle.zipBytes, 'application/zip');
      return;
    }
    const ab = new ArrayBuffer(bundle.zipBytes.byteLength);
    new Uint8Array(ab).set(bundle.zipBytes);
    const blob = new Blob([ab], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const downloadBinary = (filename: string, bytes: Uint8Array, mimeType: string) => {
    if (onDownloadBytes) {
      onDownloadBytes(filename, bytes, mimeType);
      return;
    }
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
  };

  const isStaticFabTab = (k: PreviewKind): boolean =>
    k === 'F.Mask' ||
    k === 'B.Mask' ||
    k === 'F.Paste' ||
    k === 'B.Paste' ||
    k === 'F.SilkS' ||
    k === 'B.SilkS' ||
    k === 'Edge.Cuts' ||
    k === 'drill' ||
    k === 'drill-npth' ||
    k === 'ipc' ||
    k === 'gbrjob' ||
    k === 'kicad' ||
    k === 'manifest';

  const effectivePreview: PreviewKind =
    !isStaticFabTab(previewKind) && !activeCopperLayers.includes(previewKind as CopperLayer)
      ? 'F.Cu'
      : previewKind;

  const PREVIEW_FILE: Partial<Record<PreviewKind, string>> = {
    drill: 'board-PTH.drl',
    'drill-npth': 'board-NPTH.drl',
    ipc: 'netlist.ipc',
    gbrjob: 'board.gbrjob',
  };
  const fabName = PREVIEW_FILE[effectivePreview] ?? `${effectivePreview}.gbr`;
  const previewContent =
    effectivePreview === 'kicad'
      ? kicadText
      : effectivePreview === 'manifest'
      ? manifestText
      : fabFiles[`fabrication/${fabName}`] ??
        L('Bu kartta bu dosyaya gerek yok (uygun delik bulunmuyor).', 'This board needs no such file (no matching holes).');

  const previewFilename =
    effectivePreview === 'kicad'
      ? `${project.name}.kicad_pcb`
      : effectivePreview === 'manifest'
      ? `${project.name}-manifest.json`
      : `${project.name}-${fabName}`;

  return (
    <div className="block h-full w-full bg-[var(--bg-canvas)] overflow-y-auto p-5 space-y-5">
      {/* Manufacturing Release Gate & Design Variant Strip */}
      <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              {readyForRelease ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {L('Üretim Çıkış Kapısı (Manufacturing Release Gate)', 'Manufacturing Release Gate')}
              </h2>
            </div>

            {/* Design Variant Switcher (PRD PRJ-07 / FAB-02) */}
            <label className="ml-1 inline-flex items-center gap-1.5 text-xs">
              <Layers className="w-3.5 h-3.5 text-[#20B1C8]" />
              <span className="text-[var(--text-muted)]">{L('Varyant:', 'Variant:')}</span>
              <select
                data-testid="mfg-variant-select"
                aria-label={L('Üretim Varyantı', 'Design Variant')}
                value={activeVariant.id}
                onChange={(e) => onSelectVariant?.(e.target.value)}
                className="px-2 py-0.5 rounded bg-[var(--bg-shell)] border border-[#20B1C8]/50 font-mono text-[11px] text-[#20B1C8]"
              >
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span>
              ERC: {ercErrors} {L('hata', 'errors')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              DRC: {drcErrors} {L('hata', 'errors')}
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="mfg-cam-status" className={cam.ok ? 'text-emerald-400' : 'text-rose-400'}>
              CAM: {cam.ok ? L('netlist eşleşti', 'netlist matches') : `${camErrors} ${L('hata', 'errors')}`}
            </span>
            {waivedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">
                  {waivedCount} {L('istisna', 'waived')}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {L('ECO Farkı', 'ECO Diff')}: {ecoChanges.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {physicalCount} {L('fiziksel', 'physical')} ({dnpCount} DNP), {simOnlyCount}{' '}
              {L('sim-only hariç', 'sim-only excluded')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() =>
              onDownloadText(
                `${project.name}-${activeVariant.id}-BOM.csv`,
                generateBomCsv(project, activeVariant.id)
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#E6A444]/60 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            BOM (.csv)
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadText(
                `${project.name}-${activeVariant.id}-CPL.csv`,
                generateCplCsv(project, activeVariant.id)
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#E6A444]/60 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Pick & Place (.csv)
          </button>
          <button
            type="button"
            data-testid="mfg-download-fcu-btn"
            disabled={releaseGateBlocked}
            title={
              releaseGateBlocked
                ? L('ERC/DRC hataları çözülmeden Gerber indirilemez', 'Resolve ERC/DRC errors before exporting Gerber')
                : undefined
            }
            onClick={() => onDownloadText(`${project.name}-F_Cu.gbr`, fabFiles['fabrication/F.Cu.gbr'])}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#20B1C8]/60 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Gerber F.Cu
          </button>
          <button
            type="button"
            data-testid="mfg-download-edge-btn"
            disabled={releaseGateBlocked}
            title={
              releaseGateBlocked
                ? L('ERC/DRC hataları çözülmeden Gerber indirilemez', 'Resolve ERC/DRC errors before exporting Gerber')
                : undefined
            }
            onClick={() =>
              onDownloadText(`${project.name}-Edge_Cuts.gbr`, fabFiles['fabrication/Edge.Cuts.gbr'])
            }
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#20B1C8]/60 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Edge.Cuts
          </button>
          <button
            type="button"
            data-testid="mfg-download-drill-btn"
            disabled={releaseGateBlocked || !fabFiles['fabrication/board-PTH.drl']}
            title={
              releaseGateBlocked
                ? L('ERC/DRC hataları çözülmeden delik dosyası indirilemez', 'Resolve ERC/DRC errors before exporting NC Drill')
                : undefined
            }
            onClick={() => {
              onDownloadText(`${project.name}-PTH.drl`, fabFiles['fabrication/board-PTH.drl']);
              const npth = fabFiles['fabrication/board-NPTH.drl'];
              if (npth) onDownloadText(`${project.name}-NPTH.drl`, npth);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#20B1C8]/60 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            NC Drill (.drl)
          </button>
          <button
            type="button"
            data-testid="mfg-download-manifest-btn"
            disabled={releaseGateBlocked}
            title={
              releaseGateBlocked
                ? L('ERC/DRC hataları çözülmeden üretim manifesti indirilemez', 'Resolve ERC/DRC errors before exporting Release Manifest')
                : undefined
            }
            onClick={() => onDownloadText(`${project.name}-manifest.json`, manifestText)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#E6A444] text-[#0B121F] hover:bg-[#f0b357] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            {L('Üretim Manifesti', 'Release Manifest')}
          </button>
        </div>
      </div>

      {releaseGateBlocked && (
        <div
          data-testid="mfg-release-gate-blocked"
          className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 py-3 flex items-center gap-3 text-xs text-rose-200"
        >
          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {L(
              `Üretim çıkışı kilitlendi: ${ercErrors} ERC, ${drcErrors} DRC ve ${camErrors} CAM hatası mevcut. Gerber, NC Drill, Manifest ve Üretim ZIP paketi hatalar giderilene kadar devre dışıdır.`,
              `Manufacturing release locked: ${ercErrors} ERC, ${drcErrors} DRC and ${camErrors} CAM error(s) detected. Gerber, NC Drill, Release Manifest, and ZIP bundle exports are disabled until resolved.`
            )}
          </span>
        </div>
      )}

      {/* PCB Manufacturability (DFM) & Fab-House Validator */}
      <div
        data-testid="dfm-validator-panel"
        className="border border-[var(--border-hairline)] rounded-xl bg-[var(--bg-panel)] p-4 space-y-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck className="w-4 h-4 text-[#20B1C8]" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {L(
                  'PCB Üretilebilirlik Doğrulayıcı (DFM Fab-House Check)',
                  'PCB Manufacturability Validator (DFM Fab-House Check)'
                )}
              </h3>
              <span
                data-testid="dfm-verdict-badge"
                className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
                  dfmReport.manufacturable
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-400'
                    : 'border-rose-500/45 bg-rose-500/15 text-rose-400'
                }`}
              >
                {dfmReport.manufacturable
                  ? L('ÜRETİME HAZIR', 'READY FOR FABRICATION')
                  : L('DÜZELTME GEREKLİ', 'FIXES REQUIRED')}{' '}
                · {dfmReport.score}/100
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {lang === 'tr' ? dfmReport.profile.notesTr : dfmReport.profile.notesEn}
            </p>
          </div>

          {/* Fab-House Profile Selector */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {FAB_PROFILES.map((fp) => {
              const active = fp.id === fabProfileId;
              return (
                <button
                  key={fp.id}
                  type="button"
                  data-testid={`dfm-profile-${fp.id}`}
                  onClick={() => setFabProfileId(fp.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#20B1C8] text-[#07101C]'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {fp.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scorecard KPIs & Action Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs font-mono tabular-nums">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2">
            <div className="text-[10px] text-[var(--text-muted)]">{L('DFM Puanı', 'DFM Score')}</div>
            <div
              data-testid="dfm-score-value"
              className={`text-base font-bold ${
                dfmReport.score >= 90
                  ? 'text-emerald-400'
                  : dfmReport.score >= 70
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            >
              {dfmReport.score} / 100
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2">
            <div className="text-[10px] text-[var(--text-muted)]">{L('Kart & Katman', 'Board & Stackup')}</div>
            <div className="text-sm font-bold text-[var(--text-primary)]">
              {dfmReport.boardWidthMm.toFixed(0)}×{dfmReport.boardHeightMm.toFixed(0)}mm · {dfmReport.copperLayers}L
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2">
            <div className="text-[10px] text-[var(--text-muted)]">{L('Alan', 'Board Area')}</div>
            <div className="text-sm font-bold text-[var(--text-primary)]">
              {dfmReport.boardAreaCm2} cm²
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2">
            <div className="text-[10px] text-[var(--text-muted)]">{L('Tahmini 5 Adet', 'Est. 5-pc Bare PCB')}</div>
            <div className="text-sm font-bold text-[#E6A444]">
              ~${dfmReport.estimatedPriceUsd5Pcs.toFixed(2)} USD
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2">
            <div className="text-[10px] text-[var(--text-muted)]">{L('Teslim Süresi', 'Fab Lead Time')}</div>
            <div className="text-sm font-bold text-[#20B1C8]">
              {dfmReport.profile.leadTimeLabel}
            </div>
          </div>
        </div>

        {/* Action & One-Click Fix Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {dfmReport.unroutedNets > 0 && onAutoRoute && (
              <button
                type="button"
                data-testid="dfm-fix-autoroute"
                onClick={onAutoRoute}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#20B1C8] text-[#07101C] text-xs font-bold hover:brightness-110 whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" />
                {L('Açık Ağları Otomatik Yönlendir', 'Auto-Route Unrouted Nets')} ({dfmReport.unroutedNets})
              </button>
            )}
            {ecoChanges.length > 0 && onApplyEco && (
              <button
                type="button"
                data-testid="dfm-fix-eco"
                onClick={onApplyEco}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6A444] text-[#07101C] text-xs font-bold hover:brightness-110 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {L('ECO Senkronunu Uygula', 'Apply ECO Sync')} ({ecoChanges.length})
              </button>
            )}
            {onOpenPcb && (
              <button
                type="button"
                onClick={onOpenPcb}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium text-[var(--text-primary)] hover:border-[#20B1C8] whitespace-nowrap"
              >
                <CircuitBoard className="w-3.5 h-3.5 text-[#E6A444]" />
                {L('PCB Editörüne Geç', 'Open PCB Editor')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="dfm-download-report-btn"
              onClick={() =>
                onDownloadText(
                  `${project.name}-${fabProfileId}-DFM.md`,
                  exportDfmReportMarkdown(project, dfmReport)
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium text-[var(--text-primary)] hover:border-[#20B1C8] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#20B1C8]" />
              {L('DFM Raporu (.md)', 'DFM Report (.md)')}
            </button>
            <button
              type="button"
              data-testid="dfm-download-bundle-btn"
              disabled={releaseGateBlocked}
              title={
                releaseGateBlocked
                  ? L('ERC/DRC hataları çözülmeden tam üretim paketi indirilemez', 'Resolve ERC/DRC errors before exporting production ZIP bundle')
                  : undefined
              }
              onClick={handleDownloadFullBundle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-[#07101C] text-xs font-bold hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              {L('Tam Üretim Paketi (.zip)', 'Complete Fab Bundle (.zip)')}
            </button>
          </div>
        </div>

        {/* 9-Check DFM Table */}
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60">
          <table className="w-full text-left border-collapse text-xs" data-testid="dfm-checks-table">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                <th className="py-2 px-3 font-medium">ID</th>
                <th className="py-2 px-3 font-medium">{L('Kontrol', 'Check')}</th>
                <th className="py-2 px-3 font-medium">{L('Durum', 'Status')}</th>
                <th className="py-2 px-3 font-medium">{L('Ölçülen', 'Measured')}</th>
                <th className="py-2 px-3 font-medium">{L('Üretici Limiti', 'Fab Limit')}</th>
                <th className="py-2 px-3 font-medium">{L('Açıklama', 'Engineering Detail')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {dfmReport.checks.map((chk) => (
                <tr key={chk.id} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="py-2 px-3 font-mono font-semibold text-[#20B1C8] whitespace-nowrap">
                    {chk.id}
                  </td>
                  <td className="py-2 px-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                    {lang === 'tr' ? chk.titleTr : chk.titleEn}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {chk.status === 'pass' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                      </span>
                    ) : chk.status === 'warn' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5" /> WARN
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-rose-400">
                        <XCircle className="w-3.5 h-3.5" /> FAIL
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[var(--text-primary)] whitespace-nowrap">
                    {chk.measured}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                    {chk.limit}
                  </td>
                  <td className="py-2 px-3 text-[var(--text-secondary)]">
                    {lang === 'tr' ? chk.detailTr : chk.detailEn}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* BOM & Pick-and-Place Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* BOM Table */}
        <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              {L(
                'Malzeme Listesi — BOM (Fiziksel + Varyant/DNP)',
                'Bill of Materials — BOM (Physical + Variant/DNP)'
              )}
            </h3>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {bomRows.length} {L('kalem', 'lines')} · {dnpCount} DNP
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs" data-testid="bom-table">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2 px-3 font-medium">RefDes</th>
                  <th className="py-2 px-3 font-medium">{L('Değer', 'Value')}</th>
                  <th className="py-2 px-3 font-medium">Footprint</th>
                  <th className="py-2 px-3 font-medium">{L('MPN / Üretici', 'MPN / Mfr')}</th>
                  <th className="py-2 px-3 font-medium text-center">DNP</th>
                  <th className="py-2 px-3 font-medium text-right">{L('Adet', 'Qty')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {bomRows.map((row) => {
                  const firstRef = row.refdes.split(',')[0]?.trim();
                  const compInfo = firstRef ? physicalCompByRef.get(firstRef) : undefined;
                  return (
                    <tr
                      key={`${row.refdes}-${row.mpn}-${row.dnp ? 'dnp' : 'pop'}`}
                      className={`hover:bg-[var(--bg-hover)]/40 ${row.dnp ? 'opacity-60' : ''}`}
                    >
                      <td className="py-2 px-3 font-mono font-medium text-[#E6A444]">
                        {row.refdes}
                      </td>
                      <td className="py-2 px-3 font-mono text-[var(--text-primary)]">
                        {row.value}
                      </td>
                      <td className="py-2 px-3 font-mono text-[var(--text-secondary)]">
                        {row.footprint}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-mono text-[var(--text-primary)]">{row.mpn}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {row.manufacturer} · {row.license}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center">
                        {onToggleComponentDnp && compInfo ? (
                          <button
                            type="button"
                            data-testid={`bom-dnp-toggle-${firstRef}`}
                            onClick={() => onToggleComponentDnp(compInfo.uuid)}
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] border transition-colors ${
                              row.dnp
                                ? 'border-amber-500/50 bg-amber-500/15 text-amber-400 font-semibold'
                                : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {row.dnp ? 'DNP' : L('Diz', 'Pop')}
                          </button>
                        ) : (
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            {row.dnp ? 'DNP' : 'NO'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-[var(--text-primary)]">
                        {row.quantity}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pick & Place (CPL) Table */}
        <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              {L(
                'Dizgi Koordinatları — Pick & Place (DNP Hariç)',
                'Component Placement List — Pick & Place (DNP Excluded)'
              )}
            </h3>
            <span
              data-testid="cpl-count-badge"
              className="text-[11px] font-mono text-[var(--text-muted)]"
            >
              {populatedFootprints.length} {L('yerleşim', 'placements')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs" data-testid="cpl-table">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2 px-3 font-medium">RefDes</th>
                  <th className="py-2 px-3 font-medium">{L('Paket', 'Package')}</th>
                  <th className="py-2 px-3 font-medium text-right">X (mm)</th>
                  <th className="py-2 px-3 font-medium text-right">Y (mm)</th>
                  <th className="py-2 px-3 font-medium text-right">{L('Açı (°)', 'Rot (°)')}</th>
                  <th className="py-2 px-3 font-medium">{L('Katman', 'Layer')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {populatedFootprints.map((fp) => (
                  <tr key={fp.uuid} className="hover:bg-[var(--bg-hover)]/40">
                    <td className="py-2 px-3 font-mono font-medium text-[#20B1C8]">{fp.refdes}</td>
                    <td className="py-2 px-3 font-mono text-[var(--text-secondary)]">
                      {fp.footprintId}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[var(--text-primary)]">
                      {nmToMm(fp.xNm).toFixed(2)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[var(--text-primary)]">
                      {nmToMm(fp.yNm).toFixed(2)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[var(--text-secondary)]">
                      {fp.rotation}°
                    </td>
                    <td className="py-2 px-3 font-mono text-[var(--text-muted)]">{fp.layer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Visual Gerber & NC Drill CAM Viewer */}
      <GerberCamViewer lang={lang} project={project} cam={cam} />

      {/* 3D Mechanical CAD Export Card (GLB / STL / OBJ / KiCad VRML97) */}
      <div
        data-testid="mfg-3d-export-section"
        className="border border-[var(--border-hairline)] rounded-xl bg-[var(--bg-panel)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Box className="w-4 h-4 text-[#20B1C8]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {L(
                '3B Mekanik ve CAD Dışa Aktarım (Kutu / Mekanik Montaj)',
                '3D Mechanical & CAD Export (Enclosure Fit & Assembly)'
              )}
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {L(
              'Kart dış hatları, delikler, bakır yollar ve 3B gövdeli bileşenlerle Blender, SolidWorks, Fusion 360, FreeCAD ve KiCad uyumlu 3B model indirin.',
              'Export accurate mm-scale PCB geometry with board outline, copper traces, pads, vias, and 3D component bodies for MCAD enclosure fit checks.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Mask Color Swatches */}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]">
            <span className="text-[11px] text-[var(--text-muted)] mr-1">{L('Maske:', 'Mask:')}</span>
            {(Object.keys(MASK_3D_PALETTES) as Pcb3DMaskFinish[]).map((mKey) => {
              const pal = MASK_3D_PALETTES[mKey];
              return (
                <button
                  key={mKey}
                  type="button"
                  data-testid={`mfg-3d-mask-${mKey}`}
                  onClick={() => setCadMaskFinish(mKey)}
                  title={lang === 'tr' ? pal.labelTr : pal.labelEn}
                  className={`w-4 h-4 rounded-full border transition-transform ${
                    cadMaskFinish === mKey
                      ? 'border-[#20B1C8] scale-125'
                      : 'border-[var(--border-hairline)] opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: pal.swatch }}
                />
              );
            })}
          </div>

          {/* Surface Finish Selector */}
          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] overflow-hidden">
            {(['enig', 'hasl'] as const).map((fin) => (
              <button
                key={fin}
                type="button"
                data-testid={`mfg-3d-finish-${fin}`}
                onClick={() => setCadSurfaceFinish(fin)}
                className={`px-2.5 py-1.5 text-[11px] font-mono uppercase transition-colors ${
                  cadSurfaceFinish === fin
                    ? 'bg-[#E6A444] text-[#07101C] font-bold'
                    : 'bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {fin}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="mfg-3d-export-glb"
            onClick={() =>
              downloadBinary(
                `${project.name}_3D.glb`,
                exportPcbToGlb(project, { maskFinish: cadMaskFinish, surfaceFinish: cadSurfaceFinish }),
                'model/gltf-binary'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#20B1C8] text-[#07101C] text-xs font-bold hover:brightness-110 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            glTF (.glb)
          </button>
          <button
            type="button"
            data-testid="mfg-3d-export-stl"
            onClick={() =>
              downloadBinary(
                `${project.name}_3D.stl`,
                exportPcbToStl(project, { maskFinish: cadMaskFinish, surfaceFinish: cadSurfaceFinish }),
                'model/stl'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-xs font-medium text-[var(--text-primary)] hover:border-[#20B1C8] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            STL (.stl)
          </button>
          <button
            type="button"
            data-testid="mfg-3d-export-obj"
            onClick={() =>
              onDownloadText(
                `${project.name}_3D.obj`,
                exportPcbToObj(project, { maskFinish: cadMaskFinish, surfaceFinish: cadSurfaceFinish })
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-xs font-medium text-[var(--text-primary)] hover:border-[#20B1C8] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            OBJ (.obj)
          </button>
          <button
            type="button"
            data-testid="mfg-3d-export-wrl"
            onClick={() =>
              onDownloadText(
                `${project.name}_3D.wrl`,
                exportPcbToWrl(project, { maskFinish: cadMaskFinish, surfaceFinish: cadSurfaceFinish })
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-xs font-medium text-[var(--text-primary)] hover:border-[#20B1C8] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            VRML (.wrl)
          </button>
        </div>
      </div>

      {/* Complete Gerber RS-274X / SolderMask / Silkscreen / Edge.Cuts / Drill / Release Manifest Preview */}
      <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] overflow-hidden">
        <div className="px-4 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {[
              ...activeCopperLayers.map((layer) => ({
                id: layer as PreviewKind,
                label: `${layer}`,
              })),
              { id: 'F.Mask' as PreviewKind, label: 'F.Mask' },
              { id: 'B.Mask' as PreviewKind, label: 'B.Mask' },
              { id: 'F.Paste' as PreviewKind, label: 'F.Paste' },
              { id: 'B.Paste' as PreviewKind, label: 'B.Paste' },
              { id: 'F.SilkS' as PreviewKind, label: 'F.SilkS' },
              { id: 'B.SilkS' as PreviewKind, label: 'B.SilkS' },
              { id: 'Edge.Cuts' as PreviewKind, label: 'Edge.Cuts' },
              { id: 'drill' as PreviewKind, label: 'PTH.drl' },
              { id: 'drill-npth' as PreviewKind, label: 'NPTH.drl' },
              { id: 'ipc' as PreviewKind, label: 'IPC-D-356A' },
              { id: 'gbrjob' as PreviewKind, label: '.gbrjob' },
              { id: 'kicad' as PreviewKind, label: '.kicad_pcb' },
              { id: 'manifest' as PreviewKind, label: 'manifest.json' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`mfg-preview-${item.id}`}
                onClick={() => setPreviewKind(item.id)}
                className={`px-2 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap ${
                  effectivePreview === item.id
                    ? 'bg-[#20B1C8]/20 text-[#20B1C8] font-medium'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="mfg-preview-download-btn"
            disabled={releaseGateBlocked}
            onClick={() => onDownloadText(previewFilename, previewContent)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            {previewFilename}
          </button>
        </div>
        <pre
          data-testid="mfg-preview-code"
          className="p-4 text-xs font-mono text-[var(--text-secondary)] bg-[var(--bg-shell)] max-h-64 overflow-auto leading-relaxed"
        >
          {previewContent}
        </pre>
      </div>
    </div>
  );
};
