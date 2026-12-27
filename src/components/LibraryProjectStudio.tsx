import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  FileText,
  Cpu,
  CircuitBoard,
  Package,
  Trash2,
  Eye,
  EyeOff,
  Globe,
  ExternalLink,
} from 'lucide-react';
import {
  COMPONENT_LIBRARY,
  FOOTPRINT_LIBRARY,
  getAllComponents,
  getAllFootprints,
} from '../core/library';
import { exportLibraryPackJson } from '../core/libraryRegistry';
import type {
  ComponentCategory,
  ComponentDefinition,
  CustomLibraryPack,
  FootprintDefinition,
  ProjectGraph,
} from '../core/types';
import { serializeProject } from '../core/edaRules';
import { localizeText, type Language } from '../core/i18n';
import architectureDoc from '../../ARCHITECTURE.md?raw';
import { FootprintPreviewSvg, SymbolPreviewSvg } from './LibrarySvgPreview';
import { LibraryBuilderModal, type BuilderModalTab } from './LibraryBuilderModal';
import { SupplierHubTab } from './SupplierHubTab';
import { buildSupplierExternalLinks } from '../core/supplierImporter';

interface LibraryProjectStudioProps {
  lang: Language;
  project: ProjectGraph;
  customLibraries: CustomLibraryPack[];
  libraryRevision: number;
  onAddComponentToSchematic: (definitionId: string) => void;
  onAddLibraryPack: (pack: CustomLibraryPack) => void;
  onToggleLibraryPack: (packId: string) => void;
  onDeleteLibraryPack: (packId: string) => void;
  onAddCustomComponent: (packId: string, newPackName: string, comp: ComponentDefinition) => void;
  onAddCustomFootprint: (packId: string, newPackName: string, fp: FootprintDefinition) => void;
  onImportProjectJson: (raw: string) => { ok: boolean; message: string };
  onDownloadText: (filename: string, content: string) => void;
}

type LibrarySubTab = 'symbols' | 'footprints' | 'suppliers' | 'packs';
type SymbolCategoryFilter =
  | 'all'
  | 'passive'
  | 'semiconductor'
  | 'ic'
  | 'power_mgmt'
  | 'connector_rf'
  | 'sensor_em'
  | 'power_sim'
  | 'custom';

export const LibraryProjectStudio: React.FC<LibraryProjectStudioProps> = ({
  lang,
  project,
  customLibraries,
  libraryRevision,
  onAddComponentToSchematic,
  onAddLibraryPack,
  onToggleLibraryPack,
  onDeleteLibraryPack,
  onAddCustomComponent,
  onAddCustomFootprint,
  onImportProjectJson,
  onDownloadText,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [subTab, setSubTab] = useState<LibrarySubTab>('symbols');
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<SymbolCategoryFilter>('all');
  const [fpQuery, setFpQuery] = useState('');
  const [fpTypeFilter, setFpTypeFilter] = useState<'all' | 'SMD' | 'THT' | 'RF-EDGE' | 'custom'>('all');
  const [selectedSymbolId, setSelectedSymbolId] = useState<string>('esp32_c6');
  const [builderModalTab, setBuilderModalTab] = useState<BuilderModalTab | null>(null);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const allComponents = useMemo(() => {
    void libraryRevision;
    return getAllComponents();
  }, [libraryRevision]);

  const allFootprintsMap = useMemo(() => {
    void libraryRevision;
    return getAllFootprints(project.pcb.customFootprints);
  }, [libraryRevision, project.pcb.customFootprints]);

  const allFootprintsList = useMemo(
    () => Object.values(allFootprintsMap).sort((a, b) => a.id.localeCompare(b.id)),
    [allFootprintsMap]
  );

  const filteredComponents = useMemo(() => {
    return allComponents.filter((c) => {
      if (catFilter === 'custom' && !c.libraryId) return false;
      if (catFilter === 'passive' && c.category !== 'passive') return false;
      if (catFilter === 'semiconductor' && c.category !== 'semiconductor') return false;
      if (catFilter === 'ic' && c.category !== 'ic') return false;
      if (catFilter === 'power_mgmt' && c.category !== 'power_mgmt') return false;
      if (catFilter === 'connector_rf' && c.category !== 'connector' && c.category !== 'rf') return false;
      if (catFilter === 'sensor_em' && c.category !== 'sensor' && c.category !== 'electromechanical') return false;
      if (
        catFilter === 'power_sim' &&
        c.category !== 'power' &&
        c.category !== 'source' &&
        c.category !== 'probe'
      ) {
        return false;
      }

      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.nameTr.toLowerCase().includes(q) ||
        c.mpn.toLowerCase().includes(q) ||
        c.manufacturer.toLowerCase().includes(q) ||
        (c.footprintId ?? '').toLowerCase().includes(q) ||
        (c.specs ?? '').toLowerCase().includes(q) ||
        (c.supplierCodes?.lcsc ?? '').toLowerCase().includes(q) ||
        (c.supplierCodes?.digikey ?? '').toLowerCase().includes(q) ||
        (c.supplierCodes?.mouser ?? '').toLowerCase().includes(q) ||
        (c.supplierCodes?.ozdisan ?? '').toLowerCase().includes(q) ||
        (c.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allComponents, catFilter, query]);

  const filteredFootprints = useMemo(() => {
    return allFootprintsList.filter((fp) => {
      if (fpTypeFilter === 'custom' && !fp.libraryId) return false;
      if (fpTypeFilter !== 'all' && fpTypeFilter !== 'custom' && fp.packageType !== fpTypeFilter) {
        return false;
      }
      if (!fpQuery.trim()) return true;
      const q = fpQuery.toLowerCase();
      return (
        fp.id.toLowerCase().includes(q) ||
        fp.name.toLowerCase().includes(q) ||
        (fp.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [allFootprintsList, fpTypeFilter, fpQuery]);

  const inspectedComponent = useMemo(() => {
    return (
      allComponents.find((c) => c.id === selectedSymbolId) ??
      filteredComponents[0] ??
      allComponents[0]
    );
  }, [allComponents, filteredComponents, selectedSymbolId]);

  const inspectedFootprint = useMemo(() => {
    if (!inspectedComponent?.footprintId) return undefined;
    return allFootprintsMap[inspectedComponent.footprintId];
  }, [inspectedComponent, allFootprintsMap]);

  const handleProjectFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = onImportProjectJson(reader.result);
        setImportStatus(res);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTestLegacyMigration = () => {
    const legacySample = JSON.stringify(
      {
        schema_version: 1,
        name: 'Aitium_v011_Legacy_RC',
        r_ohm: 2200,
        c_farad: 47e-9,
        notes: 'v0.1.1-dev test fixture',
      },
      null,
      2
    );
    const res = onImportProjectJson(legacySample);
    setImportStatus(res);
  };

  const categoryLabel = (cat: ComponentCategory): string => {
    const map: Record<ComponentCategory, { tr: string; en: string }> = {
      passive: { tr: 'Pasif', en: 'Passive' },
      semiconductor: { tr: 'Yarı İletken', en: 'Semi' },
      ic: { tr: 'Entegre / MCU', en: 'IC / MCU' },
      power_mgmt: { tr: 'Güç Yön.', en: 'Power Mgmt' },
      connector: { tr: 'Konnektör', en: 'Connector' },
      rf: { tr: 'RF', en: 'RF' },
      electromechanical: { tr: 'Elektromek.', en: 'Electromech' },
      sensor: { tr: 'Sensör', en: 'Sensor' },
      source: { tr: 'Kaynak', en: 'Source' },
      probe: { tr: 'Prob', en: 'Probe' },
      power: { tr: 'Güç Portu', en: 'Power Rail' },
    };
    return lang !== 'tr' ? map[cat].en : map[cat].tr;
  };

  const enabledCustomCount = customLibraries.filter((p) => p.enabled).length;

  return (
    <div className="block h-full w-full bg-[var(--bg-canvas)] overflow-y-auto p-5 space-y-5">
      {/* Main Unified Schematic + PCB Library Workspace */}
      <section className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] overflow-hidden">
        {/* Top Header */}
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {L(
                  'Kapsamlı Şematik & PCB Kütüphane Yöneticisi',
                  'Comprehensive Schematic & PCB Library Manager'
                )}
              </h2>
              <span
                data-testid="library-catalog-stats"
                className="font-mono text-[11px] tabular-nums text-[#20B1C8]"
              >
                {allComponents.length} {L('Sembol', 'Symbols')} · {allFootprintsList.length}{' '}
                {L('PCB Ayak Kalıbı', 'Footprints')} · {enabledCustomCount}{' '}
                {L('Özel Paket', 'Custom Packs')}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {L(
                'IPC-7351 ayak kalıpları, IEEE şematik sembolleri, özel bileşen oluşturucu ve KiCad (.kicad_sym / .kicad_mod) / .devrelib.json içe aktarma.',
                'IPC-7351 footprints, IEEE schematic symbols, custom part builder, and KiCad (.kicad_sym / .kicad_mod) / .devrelib.json importer.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="open-library-import-btn"
              onClick={() => setBuilderModalTab('import')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              {L('Kütüphane İçe Aktar', 'Import Library')}
            </button>
            <button
              type="button"
              data-testid="open-library-builder-btn"
              onClick={() => setBuilderModalTab('component')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#20B1C8] text-[#0B121F] hover:bg-[#33c4db] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {L('Kütüphane / Parça Ekle', 'Add Library / Part')}
            </button>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            data-testid="library-tab-symbols"
            onClick={() => setSubTab('symbols')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
              subTab === 'symbols'
                ? 'border-[#20B1C8] text-[#20B1C8]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {L('Şematik Semboller', 'Schematic Symbols')} ({allComponents.length})
          </button>
          <button
            type="button"
            data-testid="library-tab-footprints"
            onClick={() => setSubTab('footprints')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
              subTab === 'footprints'
                ? 'border-[#E6A444] text-[#E6A444]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <CircuitBoard className="w-3.5 h-3.5" />
            {L('PCB Ayak Kalıpları', 'PCB Footprints')} ({allFootprintsList.length})
          </button>
          <button
            type="button"
            data-testid="library-tab-suppliers"
            onClick={() => setSubTab('suppliers')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
              subTab === 'suppliers'
                ? 'border-[#20B1C8] text-[#20B1C8]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            {L('Tedarikçiler & Ultra Librarian', 'Suppliers & Ultra Librarian')}
          </button>
          <button
            type="button"
            data-testid="library-tab-packs"
            onClick={() => setSubTab('packs')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
              subTab === 'packs'
                ? 'border-emerald-400 text-emerald-400'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            {L('Kütüphane Paketleri', 'Library Packs')} ({1 + customLibraries.length})
          </button>
        </div>

        {/* ── SUB-TAB 1: SCHEMATIC SYMBOLS MASTER-DETAIL ── */}
        {subTab === 'symbols' && (
          <div className="p-4 space-y-3">
            {/* Search & Category Filter Row */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(
                  [
                    { id: 'all', tr: 'Tümü', en: 'All' },
                    { id: 'passive', tr: 'Pasif', en: 'Passive' },
                    { id: 'semiconductor', tr: 'Yarı İletken', en: 'Semi' },
                    { id: 'ic', tr: 'Entegre / MCU', en: 'IC / MCU' },
                    { id: 'power_mgmt', tr: 'Güç Yönetimi', en: 'Power' },
                    { id: 'connector_rf', tr: 'Konnektör / RF', en: 'Conn / RF' },
                    { id: 'sensor_em', tr: 'Sensör / EM', en: 'Sensor / EM' },
                    { id: 'power_sim', tr: 'Güç Portu / Sim', en: 'Rails / Sim' },
                    { id: 'custom', tr: '★ Özel', en: '★ Custom' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCatFilter(cat.id)}
                    className={`px-2.5 py-1 rounded border transition-colors ${
                      catFilter === cat.id
                        ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8] font-medium'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {lang !== 'tr' ? cat.en : cat.tr}
                  </button>
                ))}
              </div>

              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  data-testid="library-search-input"
                  aria-label={L('Kütüphanede Bileşen Ara', 'Search Component Library')}
                  placeholder={L('Bileşen, MPN, paket veya etiket ara...', 'Search part, MPN, footprint, tag...')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] w-full lg:w-64 focus:outline-none focus:border-[#20B1C8]"
                />
              </div>
            </div>

            {/* Master-Detail Split */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* Left: Scrollable Table */}
              <div className="xl:col-span-8 border border-[var(--border-subtle)] rounded overflow-hidden">
                <div className="max-h-[470px] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-[var(--bg-shell)]">
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        <th className="py-2 px-2.5 font-medium">{L('Bileşen', 'Component')}</th>
                        <th className="py-2 px-2 font-medium hidden 2xl:table-cell">{L('Kategori', 'Category')}</th>
                        <th className="py-2 px-2 font-medium">Footprint</th>
                        <th className="py-2 px-2 font-medium">MPN / LCSC</th>
                        <th className="py-2 px-2.5 font-medium text-right">{L('İşlem', 'Action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredComponents.map((item) => {
                        const isSelected = inspectedComponent?.id === item.id;
                        return (
                          <tr
                            key={item.id}
                            data-testid={`lib-row-${item.id}`}
                            onClick={() => setSelectedSymbolId(item.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#20B1C8]/12'
                                : 'hover:bg-[var(--bg-hover)]/45'
                            }`}
                          >
                            <td className="py-2 px-2.5 max-w-[230px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono text-[10.5px] text-[#E6A444] shrink-0">
                                  {item.refPrefix}?
                                </span>
                                <span className="font-medium text-[var(--text-primary)] truncate">
                                  {lang !== 'tr' ? item.name : item.nameTr}
                                </span>
                                {item.libraryId && (
                                  <span className="text-[10px] font-mono text-emerald-400 shrink-0">★</span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                                {categoryLabel(item.category)} · {item.descriptionTr}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-[11px] text-[var(--text-secondary)] whitespace-nowrap hidden 2xl:table-cell">
                              {categoryLabel(item.category)}
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap max-w-[125px] truncate">
                              {item.footprintId ?? 'Sim-Only'}
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap max-w-[165px]">
                              <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-primary)] truncate">
                                <span className="truncate">{item.mpn}</span>
                                {item.supplierCodes?.lcsc && (
                                  <span className="text-[10px] text-[#20B1C8] shrink-0">
                                    {item.supplierCodes.lcsc}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)] truncate">
                                {item.manufacturer}
                                {item.jlcpcbClass ? ` · JLC ${item.jlcpcbClass}` : ''}
                              </div>
                            </td>
                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                data-testid={`lib-add-sch-${item.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onAddComponentToSchematic(item.id);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#20B1C8] hover:text-[#20B1C8] transition-colors shrink-0"
                              >
                                <Plus className="w-3 h-3" />
                                {L('Ekle', 'Add')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredComponents.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-8 text-center text-xs text-[var(--text-muted)]"
                          >
                            {L(
                              'Seçili filtreyle eşleşen bileşen bulunamadı.',
                              'No components match the active filter.'
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right: Live Vector Symbol + Footprint Inspector */}
              {inspectedComponent && (
                <div
                  data-testid="library-symbol-inspector"
                  className="xl:col-span-4 border border-[var(--border-hairline)] rounded bg-[var(--bg-shell)] overflow-hidden space-y-3 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[var(--text-primary)]">
                        {lang !== 'tr' ? inspectedComponent.name : inspectedComponent.nameTr}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)] mt-0.5">
                        {inspectedComponent.mpn} · {inspectedComponent.manufacturer}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[#E6A444] shrink-0">
                      {inspectedComponent.refPrefix}?
                    </span>
                  </div>

                  {/* Symbol Vector Preview */}
                  <div className="border border-[var(--border-subtle)] rounded bg-[var(--bg-canvas)] overflow-hidden">
                    <div className="px-2.5 py-1 border-b border-[var(--border-subtle)] flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                      <span>{L('ŞEMATİK SEMBOL', 'SCHEMATIC SYMBOL')}</span>
                      <span>{inspectedComponent.pins.length} PIN</span>
                    </div>
                    <div className="p-2">
                      <SymbolPreviewSvg def={inspectedComponent} className="w-full h-36" />
                    </div>
                  </div>

                  {/* Linked PCB Footprint Vector Preview */}
                  {inspectedFootprint ? (
                    <div className="border border-[var(--border-subtle)] rounded bg-[var(--bg-canvas)] overflow-hidden">
                      <div className="px-2.5 py-1 border-b border-[var(--border-subtle)] flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                        <span>PCB: {inspectedFootprint.id}</span>
                        <span>
                          {inspectedFootprint.courtyardW}×{inspectedFootprint.courtyardH} mm ·{' '}
                          {inspectedFootprint.pads.length}P
                        </span>
                      </div>
                      <div className="p-2">
                        <FootprintPreviewSvg fp={inspectedFootprint} className="w-full h-28" />
                      </div>
                    </div>
                  ) : (
                    <div className="px-2.5 py-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] text-[#20B1C8]">
                      {L(
                        'Simülasyon / Global Güç Sembolü (Fiziksel PCB footprint gerektirmez).',
                        'Simulation / Global Power Symbol (No physical PCB footprint).'
                      )}
                    </div>
                  )}

                  {/* Technical Specs & Supplier Cross-References */}
                  <div className="space-y-1">
                    {inspectedComponent.specs && (
                      <div className="font-mono text-[11px] text-[#20B1C8]">
                        {inspectedComponent.specs}
                      </div>
                    )}
                    <div className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {inspectedComponent.descriptionTr}
                    </div>
                  </div>
                  {inspectedComponent.supplierCodes && (
                    <div
                      data-testid="inspector-supplier-codes"
                      className="grid grid-cols-2 gap-1 text-[10px] font-mono"
                    >
                      {inspectedComponent.supplierCodes.lcsc && (
                        <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate text-[#20B1C8]">
                          LCSC: {inspectedComponent.supplierCodes.lcsc}
                        </div>
                      )}
                      {inspectedComponent.supplierCodes.digikey && (
                        <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate text-[var(--text-secondary)]">
                          DK: {inspectedComponent.supplierCodes.digikey}
                        </div>
                      )}
                      {inspectedComponent.supplierCodes.mouser && (
                        <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate text-[var(--text-secondary)]">
                          MS: {inspectedComponent.supplierCodes.mouser}
                        </div>
                      )}
                      {inspectedComponent.supplierCodes.ozdisan && (
                        <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate text-[#E6A444]">
                          ÖZ: {inspectedComponent.supplierCodes.ozdisan}
                        </div>
                      )}
                    </div>
                  )}
                  {(() => {
                    const extLinks = buildSupplierExternalLinks(
                      inspectedComponent.mpn,
                      inspectedComponent.supplierCodes
                    );
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <a
                          href={extLinks.digikey}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[#20B1C8] hover:border-[#20B1C8]"
                        >
                          DigiKey <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={extLinks.mouser}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[#20B1C8] hover:border-[#20B1C8]"
                        >
                          Mouser <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={extLinks.ozdisan}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[#E6A444] hover:border-[#E6A444]"
                        >
                          Özdisan <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={extLinks.jlcpcb}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[#20B1C8] hover:border-[#20B1C8]"
                        >
                          JLCPCB <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={extLinks.ultralibrarian}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[#E6A444]/40 bg-[var(--bg-panel)] text-[#E6A444] hover:border-[#E6A444]"
                        >
                          UltraLib FP <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    );
                  })()}
                  <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-mono text-[var(--text-muted)]">
                    <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate">
                      SPICE: {inspectedComponent.spicePrefix}
                    </div>
                    <div className="px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] truncate">
                      {inspectedComponent.license}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="library-inspector-place-btn"
                    onClick={() => onAddComponentToSchematic(inspectedComponent.id)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    {L('Şematiğe Yerleştir', 'Place in Schematic')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── SUB-TAB 2: PCB FOOTPRINT GALLERY ── */}
        {subTab === 'footprints' && (
          <div className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(
                  [
                    { id: 'all', label: L('Tümü', 'All') },
                    { id: 'SMD', label: 'SMD' },
                    { id: 'THT', label: 'THT' },
                    { id: 'RF-EDGE', label: 'RF-EDGE' },
                    { id: 'custom', label: L('★ Özel / İçe Aktarılan', '★ Custom / Imported') },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFpTypeFilter(t.id)}
                    className={`px-2.5 py-1 rounded border transition-colors ${
                      fpTypeFilter === t.id
                        ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-medium'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={fpQuery}
                    onChange={(e) => setFpQuery(e.target.value)}
                    placeholder={L('Footprint ara (SOIC, QFN, USB...)', 'Search footprint (SOIC, QFN, USB...)')}
                    className="pl-8 pr-3 py-1.5 text-xs rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] w-60 focus:outline-none focus:border-[#E6A444]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setBuilderModalTab('footprint')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded border border-[#E6A444]/50 bg-[#E6A444]/15 text-[#E6A444] hover:bg-[#E6A444]/25 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {L('Yeni Footprint', 'New Footprint')}
                </button>
              </div>
            </div>

            <div
              data-testid="library-footprint-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"
            >
              {filteredFootprints.map((fp) => (
                <div
                  key={fp.id}
                  data-testid={`fp-card-${fp.id}`}
                  className="border border-[var(--border-subtle)] rounded bg-[var(--bg-shell)] overflow-hidden flex flex-col"
                >
                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)] truncate">
                      {fp.id}
                      {fp.libraryId ? ' ★' : ''}
                    </span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
                        fp.packageType === 'THT'
                          ? 'border-[#20B1C8]/40 text-[#20B1C8]'
                          : fp.packageType === 'RF-EDGE'
                          ? 'border-purple-400/40 text-purple-300'
                          : 'border-[#E6A444]/40 text-[#E6A444]'
                      }`}
                    >
                      {fp.packageType}
                    </span>
                  </div>
                  <div className="p-2.5 bg-[var(--bg-canvas)]">
                    <FootprintPreviewSvg fp={fp} className="w-full h-32" />
                  </div>
                  <div className="px-3 py-2 border-t border-[var(--border-subtle)] text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between font-mono tabular-nums text-[var(--text-secondary)]">
                      <span>{fp.pads.length} pad</span>
                      <span>
                        {fp.courtyardW} × {fp.courtyardH} mm
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] truncate" title={fp.name}>
                      {fp.name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── SUB-TAB 3: SUPPLIERS & ULTRA LIBRARIAN HUB ── */}
        {subTab === 'suppliers' && (
          <SupplierHubTab
            lang={lang}
            customLibraries={customLibraries}
            onAddLibraryPack={onAddLibraryPack}
            onAddCustomComponent={onAddCustomComponent}
            onAddCustomFootprint={onAddCustomFootprint}
            onAddComponentToSchematic={onAddComponentToSchematic}
          />
        )}

        {/* ── SUB-TAB 4: LIBRARY PACKS MANAGEMENT ── */}
        {subTab === 'packs' && (
          <div className="p-4 space-y-4">
            {/* Built-in Standard Library Card */}
            <div className="p-3.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-xs text-[var(--text-primary)]">
                    DevreEDA_Standard_EDA_Library (Yerleşik Çekirdek)
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#20B1C8]/15 text-[#20B1C8]">
                    v2.0 · Built-In
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  {COMPONENT_LIBRARY.length} {L('şematik sembol', 'schematic symbols')} ·{' '}
                  {Object.keys(FOOTPRINT_LIBRARY).length} IPC-7351 / JEDEC{' '}
                  {L('PCB ayak kalıbı (Pasif, MOSFET/BJT, LDO/Buck, ESP32-C6, STM32, USB-C, RF, Sensör).', 'PCB footprints (Passives, MOSFET/BJT, LDO/Buck, ESP32-C6, STM32, USB-C, RF, Sensors).')}
                </p>
              </div>
              <span className="font-mono text-[11px] text-emerald-400 shrink-0">
                {L('Her Zaman Aktif', 'Always Enabled')}
              </span>
            </div>

            {/* User Custom Library Packs */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Kullanıcı ve İçe Aktarılan Özel Kütüphaneler', 'User & Imported Custom Libraries')} ({customLibraries.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setBuilderModalTab('import')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {L('Yeni Kütüphane Ekle / İçe Aktar', 'Add / Import Library')}
                </button>
              </div>

              <div data-testid="custom-library-packs-list" className="space-y-2">
                {customLibraries.length === 0 ? (
                  <div className="p-6 rounded border border-dashed border-[var(--border-hairline)] bg-[var(--bg-shell)]/60 text-center space-y-2">
                    <div className="text-xs text-[var(--text-secondary)]">
                      {L(
                        'Henüz özel veya harici kütüphane paketi eklenmedi.',
                        'No custom or external library packs have been added yet.'
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {L(
                        'Kendi şematik sembolünüzü, IPC PCB ayak kalıbınızı oluşturabilir veya KiCad (.kicad_sym / .kicad_mod) ve .devrelib.json paketlerini içe aktarabilirsiniz.',
                        'Create your own schematic symbol, IPC footprint, or import KiCad (.kicad_sym / .kicad_mod) and .devrelib.json packs.'
                      )}
                    </p>
                    <div className="pt-1 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBuilderModalTab('component')}
                        className="px-3 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] text-xs font-semibold"
                      >
                        {L('+ Özel Bileşen Oluştur', '+ Build Custom Part')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBuilderModalTab('import')}
                        className="px-3 py-1.5 rounded border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        {L('KiCad / .devrelib İçe Aktar', 'Import KiCad / .devrelib')}
                      </button>
                    </div>
                  </div>
                ) : (
                  customLibraries.map((pack) => (
                    <div
                      key={pack.id}
                      data-testid={`custom-pack-${pack.id}`}
                      className="p-3.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-xs text-[var(--text-primary)]">
                            {pack.name}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[#E6A444]">
                            {pack.sourceFormat}
                          </span>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                            {pack.components.length} {L('Sembol', 'Symbols')} ·{' '}
                            {pack.footprints.length} {L('Footprint', 'Footprints')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">
                          {pack.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`pack-toggle-${pack.id}`}
                          onClick={() => onToggleLibraryPack(pack.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs ${
                            pack.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-muted)]'
                          }`}
                        >
                          {pack.enabled ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              {L('Aktif', 'Enabled')}
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              {L('Pasif', 'Disabled')}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDownloadText(`${pack.name}.devrelib.json`, exportLibraryPackJson(pack))
                          }
                          title={L('.devrelib.json Olarak Dışa Aktar', 'Export as .devrelib.json')}
                          className="p-1.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[#20B1C8] hover:border-[#20B1C8]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`pack-delete-${pack.id}`}
                          aria-label={`${pack.name} sil`}
                          onClick={() => onDeleteLibraryPack(pack.id)}
                          className="p-1.5 rounded border border-[var(--border-subtle)] text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Project Format Roundtrip, Legacy Migration & Local-First Governance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 flex flex-col gap-3">
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              {L(
                'Proje Dosya Biçimi (.devre.json) ve .aitium.json Göçü (FR-01)',
                'Project Format (.devre.json) & .aitium.json Migration (FR-01)'
              )}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {L(
                'ProjectGraph v1 dosyalarını yerel olarak kaydedin, tekrar açın veya eski .aitium.json (şema 1) dosyalarını doğrulayarak göç ettirin.',
                'Save or reopen ProjectGraph v1 files locally, or migrate legacy .aitium.json (schema v1) files.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onDownloadText(`${project.name}.devre.json`, serializeProject(project))
              }
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#20B1C8] text-[#0B121F] hover:bg-[#31c4db]"
            >
              <Download className="w-3.5 h-3.5" />
              .devre.json {L('Dışa Aktar', 'Export')}
            </button>

            <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#E6A444]/60 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              .devre / .aitium.json {L('İçe Aktar', 'Import')}
              <input
                type="file"
                accept=".json,.devre"
                onChange={handleProjectFileImport}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={handleTestLegacyMigration}
              className="px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              {L('Örnek .aitium.json Göçünü Dene', 'Try Legacy .aitium.json Migration')}
            </button>
          </div>

          {importStatus && (
            <div
              className={`flex items-start gap-2 p-2.5 rounded border text-xs ${
                importStatus.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              }`}
            >
              {importStatus.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{importStatus.message}</span>
            </div>
          )}
        </section>

        <section className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#E6A444]" />
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              {L(
                'Yerel Öncelikli Gizlilik & Deterministik Politika (ARCHITECTURE.md)',
                'Local-First Privacy & Deterministic Policy (ARCHITECTURE.md)'
              )}
            </h3>
          </div>
          <div className="text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
            <p>
              {L(
                'Temel EDA motoru ve tüm özel kütüphane paketleri tamamen çevrimdışı olarak yerel tarayıcı/masaüstü deposunda saklanır.',
                'The core EDA engine and all custom library packs stay strictly offline in local storage.'
              )}
            </p>
            <p className="text-[var(--text-muted)]">
              UUID: <span className="font-mono text-[var(--text-secondary)]">{project.uuid}</span> · Rev:{' '}
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">#{project.revision}</span>
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="download-architecture-btn"
                onClick={() => onDownloadText('ARCHITECTURE.md', architectureDoc)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[#20B1C8] hover:text-[#20B1C8] transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                ARCHITECTURE.md {L('İndir', 'Download')}
              </button>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {L('Kurulum .exe klasörü', 'Windows .exe folder')}: installation/ · npm run dist:win
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Interactive Library Builder & Importer Modal */}
      {builderModalTab && (
        <LibraryBuilderModal
          lang={lang}
          initialTab={builderModalTab}
          customLibraries={customLibraries}
          projectCustomFootprints={project.pcb.customFootprints}
          onClose={() => setBuilderModalTab(null)}
          onAddLibraryPack={onAddLibraryPack}
          onAddCustomComponent={onAddCustomComponent}
          onAddCustomFootprint={onAddCustomFootprint}
        />
      )}
    </div>
  );
};
