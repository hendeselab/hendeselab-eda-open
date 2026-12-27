import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  Ruler,
  Sparkles,
  RotateCcw,
  Layers,
} from 'lucide-react';
import type { Language } from '../core/i18n';
import type {
  FootprintDefinition,
  PcbTrack,
  ProjectGraph,
} from '../core/types';
import {
  exportBoardOutlineToDxf,
  parseDxfToBoardOutline,
  SAMPLE_DXF_PROFILES,
  type DxfImportResult,
  type DxfUnitMode,
} from '../core/dxfImporter';
import {
  computeNetLengthSummary,
  createParametricFootprint,
  generateLengthTunedTrack,
  PCB_DESIGN_BLOCKS,
  type FootprintWizardFamily,
} from '../core/pcbCadTools';
import { nmToMm } from '../core/library';

// ── 1. DXF / DWG Board Outline & Cutout Import Modal ────────────────────────

interface DxfImportModalProps {
  lang: Language;
  project: ProjectGraph;
  onClose: () => void;
  onApplyDxf: (result: DxfImportResult) => void;
  onResetOutline: () => void;
  onDownloadText: (filename: string, content: string) => void;
}

export const DxfImportModal: React.FC<DxfImportModalProps> = ({
  lang,
  project,
  onClose,
  onApplyDxf,
  onResetOutline,
  onDownloadText,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [unitOverride, setUnitOverride] = useState<DxfUnitMode>('auto');
  const [flipY, setFlipY] = useState<boolean>(true);
  const [rawDxf, setRawDxf] = useState<string>(SAMPLE_DXF_PROFILES[0].dxfContent);
  const [sourceLabel, setSourceLabel] = useState<string>(
    lang !== 'tr' ? SAMPLE_DXF_PROFILES[0].nameEn : SAMPLE_DXF_PROFILES[0].nameTr
  );

  const parsed = useMemo(
    () => parseDxfToBoardOutline(rawDxf, { unitOverride, flipY }),
    [flipY, rawDxf, unitOverride]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceLabel(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawDxf(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const previewScale = useMemo(() => {
    if (!parsed.ok || parsed.widthMm <= 0 || parsed.heightMm <= 0) return 1;
    return Math.min(270 / parsed.widthMm, 165 / parsed.heightMm);
  }, [parsed]);

  return (
    <div
      data-testid="dxf-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
          <div className="flex items-center gap-2">
            <FileUp className="w-4 h-4 text-[#E6A444]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {lang !== 'tr'
                ? 'DXF / DWG Board Outline & Cutouts (Edge.Cuts)'
                : 'DXF / DWG Kart Sınırı ve Kesim İçe Aktarma (Edge.Cuts)'}
            </h2>
          </div>
          <button
            type="button"
            aria-label={lang !== 'tr' ? 'Close DXF modal' : 'DXF penceresini kapat'}
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Upload + Options Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".dxf,.dwg,.DXF,.DWG"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                data-testid="dxf-upload-btn"
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] transition-colors"
              >
                <FileUp className="w-3.5 h-3.5" />
                {lang !== 'tr' ? 'Choose .DXF / .DWG File' : '.DXF / .DWG Dosyası Seç'}
              </button>
              <button
                type="button"
                data-testid="dxf-export-btn"
                onClick={() =>
                  onDownloadText(`${project.name}_outline.dxf`, exportBoardOutlineToDxf(project.pcb))
                }
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#E6A444]" />
                {lang !== 'tr' ? 'Export Current .DXF' : 'Mevcut Kartı .DXF İndir'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span>{lang !== 'tr' ? 'Units:' : 'Birim:'}</span>
                <select
                  aria-label="DXF Birimi"
                  value={unitOverride}
                  onChange={(e) => setUnitOverride(e.target.value as DxfUnitMode)}
                  className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)]"
                >
                  <option value="auto">{lang !== 'tr' ? 'Auto ($INSUNITS)' : 'Otomatik'}</option>
                  <option value="mm">mm</option>
                  <option value="in">inch (in)</option>
                  <option value="mil">mil</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={flipY}
                  onChange={(e) => setFlipY(e.target.checked)}
                  className="accent-[#20B1C8]"
                />
                <span>{lang !== 'tr' ? 'Flip CAD Y-Axis' : 'CAD Y Ekseni Çevir'}</span>
              </label>
            </div>
          </div>

          {/* Built-in Ready-to-Use Mechanical DXF Profiles */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              {lang !== 'tr'
                ? 'Ready Mechanical DXF Templates (1-Click Load):'
                : 'Hazır Mekanik DXF Profilleri (Tek Tıkla Yükle):'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SAMPLE_DXF_PROFILES.map((sample) => {
                const isSelected = rawDxf === sample.dxfContent;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    data-testid={`dxf-sample-${sample.id}`}
                    onClick={() => {
                      setRawDxf(sample.dxfContent);
                      setSourceLabel(lang !== 'tr' ? sample.nameEn : sample.nameTr);
                    }}
                    className={`p-2.5 rounded border text-left transition-colors ${
                      isSelected
                        ? 'border-[#E6A444] bg-[#E6A444]/10 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 text-[var(--text-secondary)] hover:border-[#20B1C8]/60'
                    }`}
                  >
                    <div className="font-semibold text-[11px] leading-snug">
                      {lang !== 'tr' ? sample.nameEn : sample.nameTr}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-1 leading-relaxed">
                      {lang !== 'tr' ? sample.descEn : sample.descTr}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Vector Preview + Parsed Diagnostics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
            <div className="rounded border border-[var(--border-subtle)] bg-[#0B121F] p-3 flex flex-col items-center justify-center min-h-[205px]">
              {parsed.ok ? (
                <svg viewBox="0 0 320 200" className="w-full h-[190px]">
                  <g
                    transform={`translate(${(320 - parsed.widthMm * previewScale) / 2}, ${
                      (200 - parsed.heightMm * previewScale) / 2
                    })`}
                  >
                    <polygon
                      points={parsed.outlinePolygonMm
                        .map((p) => `${p.xMm * previewScale},${p.yMm * previewScale}`)
                        .join(' ')}
                      fill="#0E2923"
                      stroke="#E6A444"
                      strokeWidth="1.8"
                    />
                    {parsed.cutouts.map((cut) => {
                      if (
                        cut.shape === 'circle' &&
                        cut.cxMm !== undefined &&
                        cut.cyMm !== undefined &&
                        cut.radiusMm
                      ) {
                        return (
                          <circle
                            key={cut.uuid}
                            cx={cut.cxMm * previewScale}
                            cy={cut.cyMm * previewScale}
                            r={cut.radiusMm * previewScale}
                            fill="#0B121F"
                            stroke="#20B1C8"
                            strokeWidth="1.3"
                          />
                        );
                      }
                      if (cut.shape === 'polygon' && cut.points) {
                        return (
                          <polygon
                            key={cut.uuid}
                            points={cut.points
                              .map((p) => `${p.xMm * previewScale},${p.yMm * previewScale}`)
                              .join(' ')}
                            fill="#0B121F"
                            stroke="#20B1C8"
                            strokeWidth="1.3"
                          />
                        );
                      }
                      return null;
                    })}
                  </g>
                </svg>
              ) : (
                <div className="text-center space-y-2 px-3">
                  <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                  <p className="text-[11px] text-amber-300 leading-relaxed">{parsed.error}</p>
                  {parsed.format === 'dwg-binary' && (
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {lang !== 'tr'
                        ? 'Tip: In AutoCAD / SolidWorks / FreeCAD choose Save As -> ASCII DXF (R2000/R2018).'
                        : 'İpucu: AutoCAD / SolidWorks / FreeCAD içinde Farklı Kaydet -> ASCII DXF (R2000/R2018) seçin.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 p-3 flex flex-col justify-between space-y-2.5">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {sourceLabel}
                </div>
                {parsed.ok ? (
                  <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
                    <div className="flex items-center gap-1.5 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {lang !== 'tr' ? 'Valid Edge.Cuts Contour' : 'Geçerli Edge.Cuts Konturu'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{lang !== 'tr' ? 'Dimensions' : 'Kart Boyutu'}</span>
                      <span className="text-[var(--text-primary)] font-semibold">
                        {parsed.widthMm.toFixed(1)} × {parsed.heightMm.toFixed(1)} mm
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{lang !== 'tr' ? 'Outline Vertices' : 'Kontur Noktası'}</span>
                      <span className="text-[var(--text-primary)]">
                        {parsed.outlinePolygonMm.length}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{lang !== 'tr' ? 'Cutouts / Holes' : 'İç Kesim / Delik'}</span>
                      <span className="text-[#20B1C8] font-semibold">{parsed.cutouts.length}</span>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{lang !== 'tr' ? 'DXF Entities / Unit' : 'Varlık / Birim'}</span>
                      <span>
                        {parsed.entityCount} · {parsed.detectedUnit}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-rose-400">
                    {parsed.dwgVersion ? `Format: ${parsed.dwgVersion}` : parsed.error}
                  </div>
                )}
              </div>

              <div className="text-[10.5px] text-[var(--text-muted)] leading-relaxed border-t border-[var(--border-subtle)] pt-2">
                {lang !== 'tr'
                  ? 'Supports ASCII DXF entities: LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC. Automatically exports to Edge.Cuts.gbr & .kicad_pcb.'
                  : 'Desteklenen ASCII DXF varlıkları: LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC. Edge.Cuts.gbr ve .kicad_pcb çıktısına otomatik aktarılır.'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              data-testid="dxf-reset-rect-btn"
              onClick={() => {
                onResetOutline();
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang !== 'tr' ? 'Reset to Rectangle' : 'Dikdörtgen Karta Dön'}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {lang !== 'tr' ? 'Cancel' : 'İptal'}
              </button>
              <button
                type="button"
                data-testid="dxf-apply-board-btn"
                disabled={!parsed.ok}
                onClick={() => {
                  if (parsed.ok) {
                    onApplyDxf(parsed);
                    onClose();
                  }
                }}
                className="px-4 py-1.5 rounded bg-[#E6A444] text-[#0B121F] font-semibold hover:bg-[#f0b357] disabled:opacity-40 transition-colors"
              >
                {lang !== 'tr' ? 'Apply Outline to PCB' : 'Sınırı PCB Kartına Uygula'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ── 2. IPC-Compliant Footprint Wizard Modal (PDF P-02) ──────────────────────

interface FootprintWizardModalProps {
  lang: Language;
  onClose: () => void;
  onCreateFootprint: (fp: FootprintDefinition, placeOnBoard: boolean) => void;
}

export const FootprintWizardModal: React.FC<FootprintWizardModalProps> = ({
  lang,
  onClose,
  onCreateFootprint,
}) => {
  const [family, setFamily] = useState<FootprintWizardFamily>('soic');
  const [id, setId] = useState<string>('SOIC_8_Custom');
  const [pinCount, setPinCount] = useState<number>(8);
  const [pitchMm, setPitchMm] = useState<number>(1.27);
  const [spanMm, setSpanMm] = useState<number>(5.4);
  const [padWidthMm, setPadWidthMm] = useState<number>(1.55);
  const [padHeightMm, setPadHeightMm] = useState<number>(0.6);
  const [drillMm, setDrillMm] = useState<number>(1.0);
  const [placeOnBoard, setPlaceOnBoard] = useState<boolean>(true);

  const applyPreset = (fam: FootprintWizardFamily) => {
    setFamily(fam);
    if (fam === 'smd-2pin') {
      setId('SMD_0603_Custom');
      setPinCount(2);
      setSpanMm(1.65);
      setPadWidthMm(0.9);
      setPadHeightMm(0.95);
    } else if (fam === 'soic') {
      setId('SOIC_8_Custom');
      setPinCount(8);
      setPitchMm(1.27);
      setSpanMm(5.4);
      setPadWidthMm(1.55);
      setPadHeightMm(0.6);
    } else if (fam === 'qfp') {
      setId('QFP_16_Custom');
      setPinCount(16);
      setPitchMm(0.8);
      setSpanMm(7.2);
      setPadWidthMm(1.4);
      setPadHeightMm(0.45);
    } else if (fam === 'header-tht') {
      setId('Header_1x04_Custom');
      setPinCount(4);
      setPitchMm(2.54);
      setSpanMm(0);
      setPadWidthMm(1.7);
      setPadHeightMm(1.7);
      setDrillMm(1.0);
    } else {
      setId('MountHole_M3');
      setPinCount(1);
      setPadWidthMm(5.6);
      setPadHeightMm(5.6);
      setDrillMm(3.2);
    }
  };

  const generated = useMemo(
    () =>
      createParametricFootprint({
        family,
        id,
        name: `HendeseLab_IPC:${id}`,
        pinCount,
        pitchMm,
        spanMm,
        padWidthMm,
        padHeightMm,
        drillMm,
      }),
    [drillMm, family, id, padHeightMm, padWidthMm, pinCount, pitchMm, spanMm]
  );

  const previewScale = useMemo(() => {
    const maxDim = Math.max(generated.courtyardW, generated.courtyardH, 4);
    return 130 / maxDim;
  }, [generated]);

  return (
    <div
      data-testid="footprint-wizard-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#20B1C8]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {lang !== 'tr'
                ? 'IPC-7351 Footprint Wizard & Editor'
                : 'IPC-7351 Ayak Kalıbı (Footprint) Sihirbazı'}
            </h2>
          </div>
          <button
            type="button"
            aria-label={lang !== 'tr' ? 'Close wizard' : 'Sihirbazı kapat'}
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Package Family Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'soic' as const, label: 'SOIC / SOP' },
                { id: 'qfp' as const, label: 'LQFP / QFP' },
                { id: 'smd-2pin' as const, label: 'SMD 2-Pin' },
                { id: 'header-tht' as const, label: 'Pin Header THT' },
                { id: 'mounting-hole' as const, label: lang !== 'tr' ? 'Mounting Hole' : 'Montaj Deliği' },
              ]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`fp-family-${f.id}`}
                onClick={() => applyPreset(f.id)}
                className={`px-2.5 py-1 rounded border font-mono text-[11px] transition-colors ${
                  family === f.id
                    ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8] font-semibold'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Live IPC Preview */}
            <div className="rounded border border-[var(--border-subtle)] bg-[#0B121F] p-3 flex flex-col items-center justify-center">
              <svg viewBox="-90 -90 180 180" className="w-full h-[180px]">
                <line x1="-85" y1="0" x2="85" y2="0" stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
                <line x1="0" y1="-85" x2="0" y2="85" stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
                {/* Courtyard */}
                <rect
                  x={(-generated.courtyardW / 2) * previewScale}
                  y={(-generated.courtyardH / 2) * previewScale}
                  width={generated.courtyardW * previewScale}
                  height={generated.courtyardH * previewScale}
                  fill="rgba(32,177,200,0.06)"
                  stroke="#94A3B8"
                  strokeWidth="1"
                  strokeDasharray="3 2"
                />
                {/* Pads */}
                {generated.pads.map((pad) => {
                  const px = pad.xMm * previewScale;
                  const py = pad.yMm * previewScale;
                  const pw = pad.widthMm * previewScale;
                  const ph = pad.heightMm * previewScale;
                  return (
                    <g key={`${pad.pinNumber}-${pad.xMm}-${pad.yMm}`}>
                      {pad.shape === 'round' ? (
                        <circle cx={px} cy={py} r={pw / 2} fill="#E6A444" />
                      ) : (
                        <rect
                          x={px - pw / 2}
                          y={py - ph / 2}
                          width={pw}
                          height={ph}
                          rx="1.2"
                          fill={pad.pinNumber === '1' ? '#20B1C8' : '#E6A444'}
                        />
                      )}
                      {pad.drillMm > 0 && (
                        <circle cx={px} cy={py} r={(pad.drillMm / 2) * previewScale} fill="#0B121F" />
                      )}
                    </g>
                  );
                })}
              </svg>
              <div className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                {generated.pads.length} pad · {generated.courtyardW} × {generated.courtyardH} mm ({generated.packageType})
              </div>
            </div>

            {/* Parameters */}
            <div className="grid grid-cols-2 gap-2 content-start">
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  {lang !== 'tr' ? 'Footprint ID' : 'Ayak Kalıbı Kimliği'}
                </span>
                <input
                  type="text"
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)]"
                />
              </label>

              {family !== 'smd-2pin' && family !== 'mounting-hole' && (
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Pins' : 'Pin Sayısı'}
                  </span>
                  <input
                    type="number"
                    min={family === 'qfp' ? 8 : 2}
                    max={64}
                    step={family === 'qfp' ? 4 : family === 'soic' ? 2 : 1}
                    value={pinCount}
                    onChange={(e) => setPinCount(Math.max(2, Number(e.target.value)))}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
              )}

              {family !== 'smd-2pin' && family !== 'mounting-hole' && (
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">Pitch (mm)</span>
                  <input
                    type="number"
                    min={0.4}
                    max={5.08}
                    step={0.05}
                    value={pitchMm}
                    onChange={(e) => setPitchMm(Math.max(0.4, Number(e.target.value)))}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
              )}

              {(family === 'smd-2pin' || family === 'soic' || family === 'qfp') && (
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">Span (mm)</span>
                  <input
                    type="number"
                    min={0.8}
                    max={25}
                    step={0.1}
                    value={spanMm}
                    onChange={(e) => setSpanMm(Math.max(0.8, Number(e.target.value)))}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] text-[var(--text-muted)]">Pad W (mm)</span>
                <input
                  type="number"
                  min={0.3}
                  max={10}
                  step={0.05}
                  value={padWidthMm}
                  onChange={(e) => setPadWidthMm(Math.max(0.3, Number(e.target.value)))}
                  className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] text-[var(--text-muted)]">Pad H (mm)</span>
                <input
                  type="number"
                  min={0.3}
                  max={10}
                  step={0.05}
                  value={padHeightMm}
                  onChange={(e) => setPadHeightMm(Math.max(0.3, Number(e.target.value)))}
                  className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>

              {(family === 'header-tht' || family === 'mounting-hole') && (
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">Drill (mm)</span>
                  <input
                    type="number"
                    min={0.4}
                    max={8}
                    step={0.1}
                    value={drillMm}
                    onChange={(e) => setDrillMm(Math.max(0.4, Number(e.target.value)))}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
              )}

              <label className="col-span-2 flex items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={placeOnBoard}
                  onChange={(e) => setPlaceOnBoard(e.target.checked)}
                  className="accent-[#E6A444]"
                />
                <span>
                  {lang !== 'tr'
                    ? 'Place new footprint directly on PCB center'
                    : 'Oluşturulan kalıbı doğrudan PCB kartına yerleştir'}
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {lang !== 'tr' ? 'Cancel' : 'İptal'}
            </button>
            <button
              type="button"
              data-testid="fp-wizard-create-btn"
              onClick={() => {
                onCreateFootprint(generated, placeOnBoard);
                onClose();
              }}
              className="px-4 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] transition-colors"
            >
              {lang !== 'tr' ? 'Save & Add Footprint' : 'Kaydet ve Karta Ekle'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ── 3. Length Matching (Meander) & PCB Design Blocks Modal (PDF P-07 & §3.3) ─

interface LengthAndBlocksModalProps {
  lang: Language;
  project: ProjectGraph;
  initialTab?: 'length' | 'blocks';
  onClose: () => void;
  onReplaceTrack: (track: PcbTrack) => void;
  onInsertBlock: (blockId: string) => void;
}

export const LengthAndBlocksModal: React.FC<LengthAndBlocksModalProps> = ({
  lang,
  project,
  initialTab = 'length',
  onClose,
  onReplaceTrack,
  onInsertBlock,
}) => {
  const [tab, setTab] = useState<'length' | 'blocks'>(initialTab);
  const [targetMm, setTargetMm] = useState<number>(25);
  const [ampMm, setAmpMm] = useState<number>(2.0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const netMetrics = useMemo(() => computeNetLengthSummary(project), [project]);

  const handleTuneNet = (netName: string) => {
    const netTracks = project.pcb.tracks.filter((t) => t.netName === netName);
    if (netTracks.length === 0) return;
    // Pick longest track on this net to add meander tuning
    let best = netTracks[0];
    let bestLen = 0;
    let totalOther = 0;
    for (const tr of netTracks) {
      let len = 0;
      for (let i = 1; i < tr.points.length; i++) {
        len += Math.hypot(
          nmToMm(tr.points[i].xNm - tr.points[i - 1].xNm),
          nmToMm(tr.points[i].yNm - tr.points[i - 1].yNm)
        );
      }
      totalOther += len;
      if (len > bestLen) {
        bestLen = len;
        best = tr;
      }
    }
    const otherLen = totalOther - bestLen;
    const singleTrackTarget = Math.max(bestLen, targetMm - otherLen);
    const tuned = generateLengthTunedTrack(best, singleTrackTarget, { amplitudeMm: ampMm });
    if (tuned.addedLengthMm > 0.05) {
      onReplaceTrack(tuned.track);
      setStatusMsg(
        lang !== 'tr'
          ? `${netName}: +${tuned.addedLengthMm.toFixed(2)} mm meander added (total ${(otherLen + tuned.achievedLengthMm).toFixed(2)} mm)`
          : `${netName}: +${tuned.addedLengthMm.toFixed(2)} mm meander eklendi (toplam ${(otherLen + tuned.achievedLengthMm).toFixed(2)} mm)`
      );
    } else {
      setStatusMsg(
        lang !== 'tr'
          ? `${netName} already meets or exceeds ${targetMm} mm target.`
          : `${netName} zaten ${targetMm} mm hedefine ulaşmış veya aşmış.`
      );
    }
  };

  return (
    <div
      data-testid="length-blocks-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="modal-tab-length"
              onClick={() => setTab('length')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded font-semibold transition-colors ${
                tab === 'length'
                  ? 'bg-[#E6A444]/15 text-[#E6A444]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              {lang !== 'tr' ? 'Time-Domain Track Tuning' : 'Zaman Alanı Uzunluk Eşleme'}
            </button>
            <button
              type="button"
              data-testid="modal-tab-blocks"
              onClick={() => setTab('blocks')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded font-semibold transition-colors ${
                tab === 'blocks'
                  ? 'bg-[#20B1C8]/15 text-[#20B1C8]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {lang !== 'tr' ? 'PCB Design Blocks' : 'PCB Tasarım Blokları'}
            </button>
          </div>
          <button
            type="button"
            aria-label={lang !== 'tr' ? 'Close' : 'Kapat'}
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {tab === 'length' ? (
            <>
              <div className="flex flex-wrap items-end gap-3 p-2.5 rounded bg-[var(--bg-shell)]/70 border border-[var(--border-subtle)]">
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Target Net Length (mm)' : 'Hedef Yol Uzunluğu (mm)'}
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    step={1}
                    value={targetMm}
                    onChange={(e) => setTargetMm(Math.max(5, Number(e.target.value)))}
                    className="w-28 px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {lang !== 'tr' ? 'Meander Amplitude (mm)' : 'Meander Genliği (mm)'}
                  </span>
                  <input
                    type="number"
                    min={0.6}
                    max={6}
                    step={0.2}
                    value={ampMm}
                    onChange={(e) => setAmpMm(Math.max(0.6, Number(e.target.value)))}
                    className="w-28 px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                  />
                </label>
                <div className="text-[10.5px] text-[var(--text-muted)] ml-auto">
                  {lang !== 'tr'
                    ? '45° chamfered accordion trombone generator'
                    : '45° pahlı akordeon/trombon gecikme eşleyici'}
                </div>
              </div>

              {statusMsg && (
                <div className="px-3 py-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-[11px]">
                  {statusMsg}
                </div>
              )}

              <div className="max-h-60 overflow-y-auto border border-[var(--border-subtle)] rounded">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[var(--bg-shell)] text-[10.5px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <tr>
                      <th className="py-1.5 px-2.5">Net</th>
                      <th className="py-1.5 px-2.5">{lang !== 'tr' ? 'Length' : 'Uzunluk'}</th>
                      <th className="py-1.5 px-2.5">{lang !== 'tr' ? 'Delay' : 'Gecikme'}</th>
                      <th className="py-1.5 px-2.5">{lang !== 'tr' ? 'Delta' : 'Fark'}</th>
                      <th className="py-1.5 px-2.5 text-right">{lang !== 'tr' ? 'Action' : 'İşlem'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums text-[11px]">
                    {netMetrics.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">
                          {lang !== 'tr' ? 'No routed copper tracks yet.' : 'Henüz yönlendirilmiş bakır yol yok.'}
                        </td>
                      </tr>
                    ) : (
                      netMetrics.map((m) => {
                        const delta = targetMm - m.totalLengthMm;
                        return (
                          <tr key={m.netName} className="hover:bg-[var(--bg-hover)]/40">
                            <td className="py-1.5 px-2.5 font-semibold text-[#20B1C8]">{m.netName}</td>
                            <td className="py-1.5 px-2.5 text-[var(--text-primary)]">
                              {m.totalLengthMm.toFixed(2)} mm
                            </td>
                            <td className="py-1.5 px-2.5 text-[var(--text-secondary)]">
                              {m.delayPs.toFixed(1)} ps
                            </td>
                            <td
                              className={`py-1.5 px-2.5 ${
                                Math.abs(delta) <= 0.5
                                  ? 'text-emerald-400'
                                  : delta > 0
                                  ? 'text-amber-400'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {delta > 0 ? `-${delta.toFixed(2)} mm` : `+${Math.abs(delta).toFixed(2)} mm`}
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <button
                                type="button"
                                data-testid={`tune-net-${m.netName}`}
                                onClick={() => handleTuneNet(m.netName)}
                                className="px-2 py-0.5 rounded bg-[#E6A444]/15 text-[#E6A444] hover:bg-[#E6A444] hover:text-[#0B121F] font-sans font-semibold text-[10.5px] transition-colors"
                              >
                                {lang !== 'tr' ? 'Tune Meander' : 'Meander Uygula'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] text-[var(--text-muted)]">
                {lang !== 'tr'
                  ? 'Reusable PCB layout blocks (KiCad 10 Design Block workflow): insert directly into active board.'
                  : 'Yeniden kullanılabilir PCB yerleşim blokları (KiCad 10 Tasarım Bloğu akışı): aktif karta doğrudan ekleyin.'}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {PCB_DESIGN_BLOCKS.map((blk) => (
                  <div
                    key={blk.id}
                    className="flex items-center justify-between gap-3 p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        {lang !== 'tr' ? blk.nameEn : blk.nameTr}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {lang !== 'tr' ? blk.descEn : blk.descTr}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`insert-block-${blk.id}`}
                      onClick={() => {
                        onInsertBlock(blk.id);
                        onClose();
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] transition-colors shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {lang !== 'tr' ? 'Insert Block' : 'Bloğu Ekle'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
