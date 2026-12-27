import React, { useEffect, useState } from 'react';
import {
  RotateCw,
  Trash2,
  ArrowRightLeft,
  FlipVertical2,
} from 'lucide-react';
import type {
  CopperLayer,
  ProjectGraph,
  SchematicSheet,
  SheetOrientation,
  SheetSize,
  WorkspaceTab,
} from '../core/types';
import {
  COPPER_LAYER_LABELS,
  getActiveCopperLayers,
  getActiveSheet,
  getAllFootprints,
  getComponentDef,
  getProjectSheets,
  mmToNm,
  nmToMm,
} from '../core/library';

import { localizeText, type Language } from '../core/i18n';

interface InspectorPanelProps {
  lang: Language;
  project: ProjectGraph;
  activeTab: WorkspaceTab;
  selectedUuid: string | null;
  /** Name, pins and copper of the selected or highlighted net */
  netCard?: React.ReactNode;
  /** Receives the element for the properties of the PCB selection */
  slotRef?: (el: HTMLElement | null) => void;
  onUpdateComponent: (
    uuid: string,
    patch: Partial<{
      refdes: string;
      value: string;
      role: 'physical' | 'simulation-only';
      footprintId: string | null;
      mpn: string;
    }>
  ) => void;
  onUpdateFootprint: (
    uuid: string,
    patch: Partial<{
      xNm: number;
      yNm: number;
      rotation: 0 | 90 | 180 | 270;
      layer: 'F.Cu' | 'B.Cu';
    }>
  ) => void;
  onUpdateSheet: (patch: Partial<SchematicSheet>) => void;
  onUpdatePcbSettings: (
    patch: Partial<{
      widthNm: number;
      heightNm: number;
      minTrackWidthNm: number;
      minClearanceNm: number;
      gndPourLayer: CopperLayer;
    }>
  ) => void;
  onCrossProbeJump: (targetTab: 'schematic' | 'pcb') => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
  onUpdateProjectMeta: (patch: { name?: string; description?: string }) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  lang,
  project,
  activeTab,
  selectedUuid,
  slotRef,
  netCard,
  onUpdateComponent,
  onUpdateFootprint,
  onUpdateSheet,
  onUpdatePcbSettings,
  onCrossProbeJump,
  onRotateSelected,
  onDeleteSelected,
  onUpdateProjectMeta,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const selectedComp = selectedUuid
    ? project.components.find((c) => c.uuid === selectedUuid) ?? null
    : null;
  const selectedFp = selectedUuid
    ? project.pcb.footprints.find((f) => f.uuid === selectedUuid) ?? null
    : null;

  const def = selectedComp ? getComponentDef(selectedComp.definitionId) : null;
  const sheetConfig = getActiveSheet(project);
  const sheets = getProjectSheets(project);
  const activeCopperLayers = getActiveCopperLayers(project.pcb.stackup);

  const [fpXDraft, setFpXDraft] = useState<string>('');
  const [fpYDraft, setFpYDraft] = useState<string>('');
  const [refdesDraft, setRefdesDraft] = useState<string>('');
  const [valueDraft, setValueDraft] = useState<string>('');
  const [mpnDraft, setMpnDraft] = useState<string>('');
  const [boardWidthDraft, setBoardWidthDraft] = useState<string>('');
  const [boardHeightDraft, setBoardHeightDraft] = useState<string>('');
  const [minTrackDraft, setMinTrackDraft] = useState<string>('');

  useEffect(() => {
    setFpXDraft(selectedFp ? String(Number(nmToMm(selectedFp.xNm).toFixed(2))) : '');
    setFpYDraft(selectedFp ? String(Number(nmToMm(selectedFp.yNm).toFixed(2))) : '');
  }, [selectedFp?.uuid, selectedFp?.xNm, selectedFp?.yNm]);

  useEffect(() => {
    setRefdesDraft(selectedComp?.refdes ?? '');
    setValueDraft(selectedComp?.value ?? '');
    setMpnDraft(selectedComp?.mpn ?? '');
  }, [selectedComp?.uuid, selectedComp?.refdes, selectedComp?.value, selectedComp?.mpn]);

  useEffect(() => {
    setBoardWidthDraft(String(Math.round(nmToMm(project.pcb.widthNm))));
    setBoardHeightDraft(String(Math.round(nmToMm(project.pcb.heightNm))));
    setMinTrackDraft(String(Number(nmToMm(project.pcb.minTrackWidthNm).toFixed(2))));
  }, [project.uuid, project.pcb.widthNm, project.pcb.heightNm, project.pcb.minTrackWidthNm]);

  const commitFpCoord = (axis: 'xNm' | 'yNm') => {
    if (!selectedFp) return;
    const raw = (axis === 'xNm' ? fpXDraft : fpYDraft).trim().replace(',', '.');
    const parsed = Number(raw);
    const currentFormatted = String(
      Number(nmToMm(axis === 'xNm' ? selectedFp.xNm : selectedFp.yNm).toFixed(2))
    );
    if (raw === '' || !Number.isFinite(parsed)) {
      if (axis === 'xNm') setFpXDraft(currentFormatted);
      else setFpYDraft(currentFormatted);
      return;
    }
    const nextNm = mmToNm(parsed);
    const currentNm = axis === 'xNm' ? selectedFp.xNm : selectedFp.yNm;
    if (nextNm !== currentNm) {
      onUpdateFootprint(selectedFp.uuid, { [axis]: nextNm });
    }
  };

  const commitCompField = (field: 'refdes' | 'value' | 'mpn') => {
    if (!selectedComp) return;
    const draft =
      field === 'refdes' ? refdesDraft : field === 'value' ? valueDraft : mpnDraft;
    const nextVal = field === 'refdes' ? draft.trim() : draft.trim();
    if (nextVal !== selectedComp[field]) {
      onUpdateComponent(selectedComp.uuid, { [field]: nextVal });
    } else if (draft !== selectedComp[field]) {
      if (field === 'refdes') setRefdesDraft(selectedComp.refdes);
      else if (field === 'value') setValueDraft(selectedComp.value);
      else setMpnDraft(selectedComp.mpn);
    }
  };

  const commitBoardDim = (dim: 'widthNm' | 'heightNm' | 'minTrackWidthNm') => {
    const raw = (
      dim === 'widthNm'
        ? boardWidthDraft
        : dim === 'heightNm'
        ? boardHeightDraft
        : minTrackDraft
    )
      .trim()
      .replace(',', '.');
    const parsed = Number(raw);
    const currentVal =
      dim === 'widthNm'
        ? Math.round(nmToMm(project.pcb.widthNm))
        : dim === 'heightNm'
        ? Math.round(nmToMm(project.pcb.heightNm))
        : Number(nmToMm(project.pcb.minTrackWidthNm).toFixed(2));
    if (raw === '' || !Number.isFinite(parsed)) {
      if (dim === 'widthNm') setBoardWidthDraft(String(currentVal));
      else if (dim === 'heightNm') setBoardHeightDraft(String(currentVal));
      else setMinTrackDraft(String(currentVal));
      return;
    }
    const clamped =
      dim === 'minTrackWidthNm'
        ? Math.max(0.1, Math.min(2.0, parsed))
        : Math.max(20, Math.min(300, parsed));
    const nextNm = mmToNm(clamped);
    if (nextNm !== project.pcb[dim]) {
      onUpdatePcbSettings({ [dim]: nextNm });
    }
    const formatted = String(dim === 'minTrackWidthNm' ? Number(clamped.toFixed(2)) : Math.round(clamped));
    if (dim === 'widthNm') setBoardWidthDraft(formatted);
    else if (dim === 'heightNm') setBoardHeightDraft(formatted);
    else setMinTrackDraft(formatted);
  };

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 text-xs">
        {/* The PCB editor renders the properties of its selection here (see PropertiesPanel) */}
        {(activeTab === 'pcb' || activeTab === 'schematic') && <div key={activeTab} ref={slotRef} className="empty:hidden" />}
        {netCard}
        {selectedComp && def ? (
          <>
            <div className="pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono font-semibold text-sm text-[var(--text-primary)]">
                  {selectedComp.refdes}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {lang !== 'tr' ? def.name : def.nameTr}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {selectedFp && (
                  <button
                    type="button"
                    onClick={() =>
                      onCrossProbeJump(activeTab === 'schematic' ? 'pcb' : 'schematic')
                    }
                    title={
                      activeTab === 'schematic'
                        ? L("Altium Cross-Probe: PCB'de Göster", 'Cross-Probe: Locate in PCB')
                        : L('Altium Cross-Probe: Şematikte Göster', 'Cross-Probe: Locate in Schematic')
                    }
                    aria-label={L('Cross-Probe Geçişi', 'Cross-Probe Jump')}
                    className="p-1.5 rounded border border-[var(--border-subtle)] text-[#20B1C8] hover:bg-[#20B1C8]/15"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRotateSelected}
                  aria-label={L('Denetçiden 90° Döndür', 'Rotate 90°')}
                  className="p-1.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                {activeTab === 'schematic' && (
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={L('Denetçiden Bileşeni Sil', 'Delete Component')}
                    className="p-1.5 rounded border border-[var(--border-subtle)] text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Precision PCB Footprint Placement Controls when on PCB tab */}
            {activeTab === 'pcb' && selectedFp && (
              <div className="pb-3 border-b border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#E6A444]">
                    {L('Hassas PCB Yerleşimi (mm)', 'Precision PCB Placement (mm)')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFootprint(selectedFp.uuid, {
                        layer: selectedFp.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu',
                      })
                    }
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[10.5px] font-mono text-[#20B1C8] hover:bg-[var(--bg-hover)]"
                  >
                    <FlipVertical2 className="w-3 h-3" />
                    {selectedFp.layer}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">X (mm)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={L('PCB X Koordinatı', 'PCB X Coordinate')}
                      value={fpXDraft}
                      onChange={(e) => setFpXDraft(e.target.value)}
                      onBlur={() => commitFpCoord('xNm')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setFpXDraft(String(Number(nmToMm(selectedFp.xNm).toFixed(2))));
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">Y (mm)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={L('PCB Y Koordinatı', 'PCB Y Coordinate')}
                      value={fpYDraft}
                      onChange={(e) => setFpYDraft(e.target.value)}
                      onBlur={() => commitFpCoord('yNm')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setFpYDraft(String(Number(nmToMm(selectedFp.yNm).toFixed(2))));
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Dönüş Açısı', 'Rotation Angle')}
                    </span>
                    <select
                      aria-label={L('PCB Dönüş Açısı', 'PCB Rotation Angle')}
                      value={selectedFp.rotation}
                      onChange={(e) =>
                        onUpdateFootprint(selectedFp.uuid, {
                          rotation: Number(e.target.value) as 0 | 90 | 180 | 270,
                        })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      <option value={0}>0°</option>
                      <option value={90}>90°</option>
                      <option value={180}>180°</option>
                      <option value={270}>270°</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Montaj Yüzeyi', 'Mounting Side')}
                    </span>
                    <select
                      aria-label={L('PCB Montaj Yüzeyi', 'PCB Mounting Side')}
                      value={selectedFp.layer}
                      onChange={(e) =>
                        onUpdateFootprint(selectedFp.uuid, {
                          layer: e.target.value as 'F.Cu' | 'B.Cu',
                        })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      <option value="F.Cu">{L('F.Cu (Üst)', 'F.Cu (Top)')}</option>
                      <option value="B.Cu">{L('B.Cu (Alt)', 'B.Cu (Bottom)')}</option>
                    </select>
                  </label>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {L('Referans Kodu (RefDes)', 'Designator (RefDes)')}
                </span>
                <input
                  type="text"
                  aria-label={L('Referans Kodu', 'Designator')}
                  value={refdesDraft}
                  onChange={(e) => setRefdesDraft(e.target.value)}
                  onBlur={() => commitCompField('refdes')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      setRefdesDraft(selectedComp.refdes);
                      e.currentTarget.blur();
                    }
                  }}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {L('Değer', 'Value')}{' '}
                  {def.unit
                    ? `(${def.unit} · ${L('SI öneki', 'SI prefix')}: k, M, u, n, p)`
                    : ''}
                </span>
                <input
                  type="text"
                  aria-label={L('Bileşen Değeri', 'Component Value')}
                  value={valueDraft}
                  onChange={(e) => setValueDraft(e.target.value)}
                  onBlur={() => commitCompField('value')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      setValueDraft(selectedComp.value);
                      e.currentTarget.blur();
                    }
                  }}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {L('Bileşen Rolü (Fiziksel / Sim-Only)', 'Component Role (Physical / Sim-Only)')}
                </span>
                <select
                  aria-label={L('Bileşen Rolü', 'Component Role')}
                  value={selectedComp.role}
                  onChange={(e) =>
                    onUpdateComponent(selectedComp.uuid, {
                      role: e.target.value as 'physical' | 'simulation-only',
                    })
                  }
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                >
                  <option value="physical">
                    {L('Fiziksel Eleman (PCB + BOM + SPICE)', 'Physical Part (PCB + BOM + SPICE)')}
                  </option>
                  <option value="simulation-only">
                    {L('Yalnızca Simülasyon (PCB/BOM Dışı)', 'Simulation Only (Excluded from PCB/BOM)')}
                  </option>
                </select>
              </label>

              {selectedComp.role === 'physical' && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">PCB Footprint</span>
                    <select
                      aria-label="PCB Footprint"
                      value={selectedComp.footprintId ?? ''}
                      onChange={(e) =>
                        onUpdateComponent(selectedComp.uuid, {
                          footprintId: e.target.value || null,
                        })
                      }
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      <option value="">{L('— Atanmadı —', '— Unassigned —')}</option>
                      {Object.values(getAllFootprints(project.pcb.customFootprints)).map((fp) => (
                        <option key={fp.id} value={fp.id}>
                          {fp.id} ({fp.packageType}){fp.libraryId ? ' ★' : ''}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Üretici Parça Kodu (MPN)', 'Manufacturer Part Number (MPN)')}
                    </span>
                    <input
                      type="text"
                      aria-label={L('Üretici Parça Kodu', 'Manufacturer Part Number')}
                      value={mpnDraft}
                      onChange={(e) => setMpnDraft(e.target.value)}
                      onBlur={() => commitCompField('mpn')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setMpnDraft(selectedComp.mpn);
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Kalıcı UUID', 'Persistent UUID')}</span>
                <span className="font-mono text-[var(--text-secondary)] truncate max-w-[140px]">
                  {selectedComp.uuid}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Şematik Konum', 'Schematic Pos')}</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  ({selectedComp.x}, {selectedComp.y}) · {selectedComp.rotation}°
                </span>
              </div>
              {selectedFp && (
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>{L('PCB Konum (nm→mm)', 'PCB Position (mm)')}</span>
                  <span className="font-mono tabular-nums text-[#E6A444]">
                    {nmToMm(selectedFp.xNm).toFixed(2)}, {nmToMm(selectedFp.yNm).toFixed(2)} mm
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Lisans / Model', 'License / Model')}</span>
                <span className="font-mono text-[var(--text-secondary)]">{def.license}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            {/* Contextual Sheet or Board Editor when nothing is selected */}
            {activeTab === 'schematic' && (
              <div className="pb-3 border-b border-[var(--border-subtle)] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#20B1C8] flex items-center justify-between">
                  <span>{L('ISO 5457 Sayfa Yapısı', 'ISO 5457 Sheet Settings')}</span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    {sheets.length} {L('sayfa', 'sheets')}
                  </span>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {L('Aktif Sayfa Adı', 'Active Sheet Name')}
                  </span>
                  <input
                    type="text"
                    aria-label={L('Aktif Sayfa Adı', 'Active Sheet Name')}
                    value={sheetConfig.name}
                    onChange={(e) => onUpdateSheet({ name: e.target.value })}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Kağıt Boyutu', 'Paper Size')}
                    </span>
                    <select
                      aria-label={L('Denetçi Kağıt Boyutu', 'Sheet Paper Size')}
                      value={sheetConfig.size}
                      onChange={(e) => onUpdateSheet({ size: e.target.value as SheetSize })}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      <option value="A4">A4</option>
                      <option value="A3">A3</option>
                      <option value="A2">A2</option>
                      <option value="A1">A1</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Yönelim', 'Orientation')}
                    </span>
                    <select
                      aria-label={L('Denetçi Sayfa Yönü', 'Sheet Orientation')}
                      value={sheetConfig.orientation}
                      onChange={(e) =>
                        onUpdateSheet({ orientation: e.target.value as SheetOrientation })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    >
                      <option value="landscape">{L('Yatay', 'Landscape')}</option>
                      <option value="portrait">{L('Dikey', 'Portrait')}</option>
                    </select>
                  </label>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {L('Kurum / Antet Başlığı', 'Company / Title Block')}
                  </span>
                  <input
                    type="text"
                    value={sheetConfig.company}
                    onChange={(e) => onUpdateSheet({ company: e.target.value })}
                    className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  />
                </label>
              </div>
            )}

            {activeTab === 'pcb' && (
              <div className="pb-3 border-b border-[var(--border-subtle)] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#E6A444]">
                  {L('Kart Boyutu & DRC Kuralları', 'Board Size & DRC Rules')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Genişlik (mm)', 'Width (mm)')}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={L('Genişlik (mm)', 'Width (mm)')}
                      value={boardWidthDraft}
                      onChange={(e) => setBoardWidthDraft(e.target.value)}
                      onBlur={() => commitBoardDim('widthNm')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setBoardWidthDraft(String(Math.round(nmToMm(project.pcb.widthNm))));
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Yükseklik (mm)', 'Height (mm)')}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={L('Yükseklik (mm)', 'Height (mm)')}
                      value={boardHeightDraft}
                      onChange={(e) => setBoardHeightDraft(e.target.value)}
                      onBlur={() => commitBoardDim('heightNm')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setBoardHeightDraft(String(Math.round(nmToMm(project.pcb.heightNm))));
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('Min Yol (mm)', 'Min Track (mm)')}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={L('Min Yol (mm)', 'Min Track (mm)')}
                      value={minTrackDraft}
                      onChange={(e) => setMinTrackDraft(e.target.value)}
                      onBlur={() => commitBoardDim('minTrackWidthNm')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setMinTrackDraft(
                            String(Number(nmToMm(project.pcb.minTrackWidthNm).toFixed(2)))
                          );
                          e.currentTarget.blur();
                        }
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      {L('GND Dolgu Katmanı', 'GND Pour Layer')}
                    </span>
                    <select
                      value={project.pcb.gndPourLayer ?? 'B.Cu'}
                      onChange={(e) =>
                        onUpdatePcbSettings({
                          gndPourLayer: e.target.value as CopperLayer,
                        })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      {activeCopperLayers.map((layer) => (
                        <option key={layer} value={layer}>
                          {COPPER_LAYER_LABELS[layer]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            <div>
              <div className="text-[11px] text-[var(--text-muted)] mb-1">
                {L('Aktif Proje Özellikleri', 'Active Project Properties')}
              </div>
              <label className="flex flex-col gap-1 mb-2.5">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {L('Proje Adı', 'Project Name')}
                </span>
                <input
                  type="text"
                  aria-label={L('Proje Adı', 'Project Name')}
                  value={project.name}
                  onChange={(e) => onUpdateProjectMeta({ name: e.target.value })}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {L('Mühendislik Açıklaması', 'Engineering Description')}
                </span>
                <textarea
                  rows={3}
                  aria-label={L('Mühendislik Açıklaması', 'Engineering Description')}
                  value={project.description}
                  onChange={(e) => onUpdateProjectMeta({ description: e.target.value })}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-secondary)] focus:outline-none focus:border-[#20B1C8] resize-none"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
              <div className="font-semibold text-[var(--text-primary)] mb-1">
                {L('ProjectGraph Özeti', 'ProjectGraph Summary')}
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Şema Biçimi', 'Schema Format')}</span>
                <span className="font-mono text-[var(--text-secondary)]">{project.format}</span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Revizyon', 'Revision')}</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  r{project.revision}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>{L('Sayfa / Kart', 'Sheet / Board')}</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                  {sheetConfig.size} · {nmToMm(project.pcb.widthNm).toFixed(0)}×{nmToMm(project.pcb.heightNm).toFixed(0)} mm
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
