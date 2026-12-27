import React, { useMemo, useState } from 'react';
import {
  X,
  Search,
  Replace,
  Plus,
  Cpu,
  Table2,
  FileSpreadsheet,
  Sliders,
  Keyboard,
  HelpCircle,
  Info,
  ArrowUp,
  ArrowDown,
  Trash2,
  RefreshCw,
  Bot,
  Sparkles,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type {
  ProjectGraph,
  SchematicComponent,
  SchematicPreferences,
  SchematicSheet,
  SchematicUnit,
  SheetOrientation,
  SheetSize,
} from '../core/types';
import {
  DEFAULT_SHEET_ID,
  getActiveSheet,
  getAllComponents,
  getAllFootprints,
  getComponentDef,
  getItemSheetId,
  getProjectSheets,
} from '../core/library';
import type { AiControlSettings } from '../core/aiCommandEngine';
import { findAndReplaceInSchematic } from '../core/edaRules';
import { localizeText, pickLocale, SUPPORTED_LANGUAGES, t, type Language } from '../core/i18n';
import type { SchematicDialogId } from './SchematicMenuBar';

interface SchematicDialogsProps {
  lang: Language;
  onChangeLanguage: (lang: Language) => void;
  dialog: SchematicDialogId;
  initialFindMode: 'find' | 'replace';
  project: ProjectGraph;
  selectedComponent: SchematicComponent | null;
  prefs: SchematicPreferences;
  isDark: boolean;
  onClose: () => void;
  onAddComponent: (definitionId: string) => void;
  onUpdateComponent: (
    uuid: string,
    patch: Partial<{
      refdes: string;
      value: string;
      role: 'physical' | 'simulation-only';
      footprintId: string | null;
      mpn: string;
      definitionId: string;
    }>
  ) => void;
  onJumpToMatch: (sheetId: string, uuid: string, kind: 'component' | 'wire' | 'annotation') => void;
  onApplyFindReplace: (
    query: string,
    replaceWith: string,
    field: 'all' | 'refdes' | 'value' | 'mpn' | 'net'
  ) => void;
  onUpdateSheet: (patch: Partial<SchematicSheet>) => void;
  onReorderSheets: (sheets: SchematicSheet[]) => void;
  onAddSheet: () => void;
  onDeleteSheet: (sheetId: string) => void;
  onUpdatePrefs: (patch: Partial<SchematicPreferences>) => void;
  onToggleTheme: () => void;
  libraryRevision?: number;
  aiControl?: AiControlSettings;
  onUpdateAiControl?: (patch: Partial<AiControlSettings>) => void;
  onRunAutoDesign?: () => void;
  onLaunchAiStudio?: () => void;
}

const HOTKEY_ROWS: Array<{ group: string; keys: string; desc: string }> = [
  { group: 'Dosya & Proje', keys: 'Ctrl + S / Ctrl + Shift + S', desc: 'Kaydet / Farklı kaydet' },
  { group: 'Dosya & Proje', keys: 'Alt + N / Ctrl + O', desc: 'Yeni proje / Proje aç' },
  { group: 'Dosya & Proje', keys: 'Ctrl + P', desc: 'Aktif şematik sayfasını yazdır' },
  { group: 'Düzenleme', keys: 'Ctrl + Z / Ctrl + Y', desc: 'Geri Al / İleri Al' },
  { group: 'Düzenleme', keys: 'Ctrl + X / C / V', desc: 'Seçili elemanı Kes / Kopyala / Yapıştır' },
  { group: 'Düzenleme', keys: 'Ctrl + D', desc: 'Seçimi çoğalt' },
  { group: 'Düzenleme', keys: 'Sağ tık', desc: 'İşlem menüsü' },
  { group: 'Düzenleme', keys: 'Yolu / kabloyu sürükle', desc: 'Parçayı kaydır, köşeyi çek' },
  { group: 'Düzenleme', keys: 'Ctrl + F / Ctrl + Alt + F', desc: 'Bul / Bul ve Değiştir (tüm sayfalar)' },
  { group: 'Düzenleme', keys: 'R / X / Delete', desc: '90° Döndür / Yatay Yansıt / Sil' },
  { group: 'Düzenleme', keys: 'Farenin yan tuşları', desc: 'Geri Al / İleri Al' },
  { group: 'Düzenleme', keys: 'Tekerlek / Orta tuş', desc: 'İmlece yakınlaş / Görünümü kaydır' },
  { group: 'Düzenleme', keys: 'Boş alandan sol sürükle', desc: 'Kutu ile seç (sağa: içindekiler, sola: dokunulanlar)' },
  { group: 'Düzenleme', keys: 'Sürükle / Ctrl + Sürükle', desc: 'Bağlı hatları uzat / Hatlardan ayırarak taşı' },
  { group: 'Yerleştirme', keys: 'A / P', desc: 'Sembol Yerleştir Seçici / Güç Sembolü (GND)' },
  { group: 'Yerleştirme', keys: 'W / B', desc: 'Kablo Çiz (Wire) / Veri Yolu Çiz (Bus)' },
  { group: 'Yerleştirme', keys: 'L / Ctrl + L', desc: 'Ağ Etiketi (Local) / Küresel Etiket (Cross-Sheet)' },
  { group: 'Yerleştirme', keys: 'Q / J / T / I', desc: 'No-Connect / Junction / Metin / Çizgi' },
  { group: 'Yerleştirme', keys: 'S', desc: 'Yeni Şematik Sayfası Ekle' },
  { group: 'PCB & Araçlar', keys: 'F4 / F11', desc: 'Panelleri gizle / Geniş alan' },
  { group: 'PCB & Araçlar', keys: 'F8', desc: 'Şematikten PCB Güncelle (ECO)' },
  { group: 'PCB & Araçlar', keys: 'V / F / /', desc: 'PCB Via + Katman Değiştir / Arka Yüzey / Köşe' },
  { group: 'PCB & Araçlar', keys: 'X / N / Shift + N', desc: 'Yol Çiz / Sonraki ve önceki grid adımı' },
  { group: 'PCB & Araçlar', keys: 'Shift + P / Shift + O', desc: 'Katman ön ayarı / Kayıtlı görünüm değiştir' },
  { group: 'Tercihler & Yardım', keys: 'Ctrl + , / Ctrl + F1', desc: 'Tercihler / Kısayol Tuşları Listesi' },
];

export const SchematicDialogs: React.FC<SchematicDialogsProps> = ({
  lang,
  onChangeLanguage,
  dialog,
  initialFindMode,
  project,
  selectedComponent,
  prefs,
  isDark,
  onClose,
  onAddComponent,
  onUpdateComponent,
  onJumpToMatch,
  onApplyFindReplace,
  onUpdateSheet,
  onReorderSheets,
  onAddSheet,
  onDeleteSheet,
  onUpdatePrefs,
  onToggleTheme,
  libraryRevision = 0,
  aiControl,
  onUpdateAiControl,
  onRunAutoDesign,
  onLaunchAiStudio,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [symbolQuery, setSymbolQuery] = useState('');
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [findField, setFindField] = useState<'all' | 'refdes' | 'value' | 'mpn' | 'net'>('all');
  const [showReplace, setShowReplace] = useState(initialFindMode === 'replace');
  const [fieldFilter, setFieldFilter] = useState('');
  const [targetSymbolDefId, setTargetSymbolDefId] = useState<string>(
    selectedComponent?.definitionId ?? 'resistor'
  );

  const activeSheet = useMemo(() => getActiveSheet(project), [project]);
  const sheets = useMemo(() => getProjectSheets(project), [project]);
  const allComponents = useMemo(() => {
    void libraryRevision;
    return getAllComponents();
  }, [libraryRevision]);
  const allFootprints = useMemo(() => {
    void libraryRevision;
    return Object.values(getAllFootprints(project.pcb.customFootprints));
  }, [libraryRevision, project.pcb.customFootprints]);

  const filteredSymbols = useMemo(() => {
    const q = symbolQuery.trim().toLowerCase();
    if (!q) return allComponents;
    return allComponents.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nameTr.toLowerCase().includes(q) ||
        c.refPrefix.toLowerCase().includes(q) ||
        c.mpn.toLowerCase().includes(q) ||
        (c.footprintId ?? '').toLowerCase().includes(q)
    );
  }, [allComponents, symbolQuery]);

  const searchMatches = useMemo(() => {
    if (dialog !== 'find-replace') return [];
    return findAndReplaceInSchematic(project, findQuery, { field: findField }).matches;
  }, [dialog, project, findQuery, findField]);

  if (!dialog) return null;

  const modalWidth =
    dialog === 'symbol-fields' || dialog === 'footprint-assign'
      ? 'max-w-4xl'
      : dialog === 'hotkeys' || dialog === 'place-symbol'
      ? 'max-w-2xl'
      : 'max-w-lg';

  const titleMap: Record<Exclude<SchematicDialogId, null>, { icon: React.ReactNode; label: string }> = {
    'place-symbol': { icon: <Cpu className="w-4 h-4 text-[#20B1C8]" />, label: L('Sembol Yerleştir (Kütüphane Seçici)', 'Place Symbol (Library Picker)') },
    'find-replace': { icon: <Search className="w-4 h-4 text-[#E6A444]" />, label: L('Şematikte Bul ve Değiştir (Tüm Sayfalar)', 'Find & Replace in Schematic (All Sheets)') },
    'symbol-fields': { icon: <Table2 className="w-4 h-4 text-[#20B1C8]" />, label: L('Sembol Alanlarını Toplu Düzenle', 'Edit Symbol Fields Table') },
    'footprint-assign': { icon: <Table2 className="w-4 h-4 text-[#E6A444]" />, label: L('PCB Footprint Atama Tablosu', 'Assign PCB Footprints') },
    'page-settings': { icon: <FileSpreadsheet className="w-4 h-4 text-[#20B1C8]" />, label: L('Sayfa Ayarları (ISO 5457)', 'Page Settings (ISO 5457)') },
    'sheet-numbers': { icon: <FileSpreadsheet className="w-4 h-4 text-[#E6A444]" />, label: L('Sayfa Numaraları ve Hiyerarşi Sırası', 'Sheet Page Numbers & Order') },
    'schematic-setup': { icon: <Sliders className="w-4 h-4 text-[#20B1C8]" />, label: L('Şematik Kurulumu ve Grafik Ayarları', 'Schematic Setup & Graphics') },
    preferences: {
      icon: <Sliders className="w-4 h-4 text-[#E6A444]" />,
      label: pickLocale(lang, {
        tr: 'Program Ayarları & Yapay Zekâ Kontrolü',
        en: 'Settings & AI Automation Control',
        de: 'Einstellungen & KI-Steuerung',
        fr: 'Paramètres & Contrôle IA',
        es: 'Ajustes y Control de IA',
        it: 'Impostazioni e Controllo IA',
      }),
    },
    'change-symbol': { icon: <RefreshCw className="w-4 h-4 text-[#20B1C8]" />, label: L('Seçili Sembolü Değiştir', 'Change Selected Symbol') },
    hotkeys: { icon: <Keyboard className="w-4 h-4 text-[#20B1C8]" />, label: L('Klavye Kısayolları Listesi', 'Keyboard Shortcuts Reference') },
    help: { icon: <HelpCircle className="w-4 h-4 text-[#20B1C8]" />, label: L('HendeseLab EDA — Hızlı Başlangıç Rehberi', 'HendeseLab EDA — Quickstart Guide') },
    about: { icon: <Info className="w-4 h-4 text-[#E6A444]" />, label: L('HendeseLab EDA Hakkında', 'About HendeseLab EDA') },
  };

  const currentMeta = titleMap[dialog];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-testid={`dialog-${dialog}`}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${modalWidth} max-h-[82vh] flex flex-col rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden text-xs`}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            {currentMeta.icon}
            <span>{currentMeta.label}</span>
          </div>
          <button
            type="button"
            aria-label="Pencereyi Kapat"
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {/* 1. PLACE SYMBOL PICKER */}
          {dialog === 'place-symbol' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  autoFocus
                  data-testid="place-symbol-search"
                  placeholder="Sembol adı, RefDes öneki (R, C, L, U, J) veya MPN ara..."
                  value={symbolQuery}
                  onChange={(e) => setSymbolQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                />
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded overflow-hidden">
                {filteredSymbols.map((def) => (
                  <div
                    key={def.id}
                    className="px-3 py-2 flex items-center justify-between gap-3 bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)]/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#20B1C8]">
                          {def.refPrefix}?
                        </span>
                        <span className="font-medium text-[var(--text-primary)]">
                          {def.nameTr}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {def.footprintId ?? 'Sim-Only'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {def.descriptionTr} · {def.pins.length} pin · MPN: {def.mpn}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`pick-symbol-${def.id}`}
                      onClick={() => {
                        onAddComponent(def.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#33c4db] shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Yerleştir
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* 2. FIND & REPLACE */}
          {dialog === 'find-replace' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    autoFocus
                    data-testid="find-query-input"
                    placeholder="RefDes (R1), Değer (1k), MPN veya Ağ (VOUT) ara..."
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                  />
                </div>
                <select
                  aria-label="Arama Alanı"
                  value={findField}
                  onChange={(e) =>
                    setFindField(e.target.value as 'all' | 'refdes' | 'value' | 'mpn' | 'net')
                  }
                  className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                >
                  <option value="all">Tüm Alanlar</option>
                  <option value="refdes">RefDes</option>
                  <option value="value">Değer (Value)</option>
                  <option value="mpn">MPN</option>
                  <option value="net">Ağ & Etiket</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowReplace((s) => !s)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#E6A444] hover:underline"
                >
                  <Replace className="w-3.5 h-3.5" />
                  {showReplace ? 'Değiştirme Alanını Gizle' : 'Değiştir Modunu Aç'}
                </button>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {searchMatches.length} eşleşme
                </span>
              </div>

              {showReplace && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="replace-value-input"
                    placeholder="Yeni değer ile değiştir..."
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#E6A444]"
                  />
                  <button
                    type="button"
                    data-testid="apply-replace-all-btn"
                    disabled={!findQuery.trim() || searchMatches.length === 0}
                    onClick={() => onApplyFindReplace(findQuery, replaceText, findField)}
                    className="px-3 py-1.5 rounded bg-[#E6A444] text-[#0B121F] font-semibold hover:bg-[#f0b357] disabled:opacity-40 whitespace-nowrap"
                  >
                    Tümünü Değiştir ({searchMatches.length})
                  </button>
                </div>
              )}

              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded">
                {searchMatches.length === 0 ? (
                  <div className="p-4 text-center text-[var(--text-muted)]">
                    {findQuery.trim()
                      ? 'Eşleşen bileşen, ağ veya etiket bulunamadı.'
                      : 'Aramak için yukarıya metin yazın.'}
                  </div>
                ) : (
                  searchMatches.map((m) => (
                    <button
                      key={`${m.kind}-${m.uuid}`}
                      type="button"
                      onClick={() => {
                        onJumpToMatch(m.sheetId, m.uuid, m.kind);
                        onClose();
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)]/60 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-[var(--text-primary)] truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {m.subtitle}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[#20B1C8] shrink-0">
                        {m.sheetName}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          {/* 3. SYMBOL FIELDS / FOOTPRINT ASSIGNMENT SPREADSHEET */}
          {(dialog === 'symbol-fields' || dialog === 'footprint-assign') && (
            <>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  placeholder="RefDes, değer veya footprint filtrele..."
                  value={fieldFilter}
                  onChange={(e) => setFieldFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] w-64 focus:outline-none focus:border-[#20B1C8]"
                />
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Toplam {project.components.length} sembol ({sheets.length} sayfa)
                </span>
              </div>
              <div className="overflow-x-auto border border-[var(--border-subtle)] rounded">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] text-[var(--text-muted)]">
                      <th className="py-2 px-2.5 font-medium">Sayfa</th>
                      <th className="py-2 px-2.5 font-medium">RefDes</th>
                      <th className="py-2 px-2.5 font-medium">Değer</th>
                      <th className="py-2 px-2.5 font-medium">Rol</th>
                      <th className="py-2 px-2.5 font-medium">PCB Footprint</th>
                      <th className="py-2 px-2.5 font-medium">MPN</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {project.components
                      .filter((c) => {
                        const q = fieldFilter.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          c.refdes.toLowerCase().includes(q) ||
                          c.value.toLowerCase().includes(q) ||
                          (c.footprintId ?? '').toLowerCase().includes(q) ||
                          c.mpn.toLowerCase().includes(q)
                        );
                      })
                      .map((c) => {
                        const sheetObj = sheets.find(
                          (s) => s.id === getItemSheetId(c, DEFAULT_SHEET_ID)
                        );
                        return (
                          <tr key={c.uuid} className="hover:bg-[var(--bg-hover)]/35">
                            <td className="py-1.5 px-2.5 font-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                              {sheetObj?.name ?? 'Ana Sayfa'}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={c.refdes}
                                onChange={(e) =>
                                  onUpdateComponent(c.uuid, { refdes: e.target.value })
                                }
                                className="w-20 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[var(--text-primary)]"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={c.value}
                                onChange={(e) =>
                                  onUpdateComponent(c.uuid, { value: e.target.value })
                                }
                                className="w-24 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[var(--text-primary)]"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={c.role}
                                onChange={(e) =>
                                  onUpdateComponent(c.uuid, {
                                    role: e.target.value as 'physical' | 'simulation-only',
                                  })
                                }
                                className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                              >
                                <option value="physical">Fiziksel</option>
                                <option value="simulation-only">Sim-Only</option>
                              </select>
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={c.footprintId ?? ''}
                                onChange={(e) =>
                                  onUpdateComponent(c.uuid, {
                                    footprintId: e.target.value || null,
                                  })
                                }
                                className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[var(--text-primary)]"
                              >
                                <option value="">— Yok —</option>
                                {allFootprints.map((fp) => (
                                  <option key={fp.id} value={fp.id}>
                                    {fp.id} ({fp.packageType})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={c.mpn}
                                onChange={(e) =>
                                  onUpdateComponent(c.uuid, { mpn: e.target.value })
                                }
                                className="w-40 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[var(--text-primary)]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* 4. PAGE SETTINGS (ISO 5457) */}
          {dialog === 'page-settings' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Aktif Sayfa Adı</span>
                  <input
                    type="text"
                    value={activeSheet.name}
                    onChange={(e) => onUpdateSheet({ name: e.target.value })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Tarih (ISO)</span>
                  <input
                    type="text"
                    value={activeSheet.date}
                    onChange={(e) => onUpdateSheet({ date: e.target.value })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Kağıt Boyutu</span>
                  <select
                    value={activeSheet.size}
                    onChange={(e) => onUpdateSheet({ size: e.target.value as SheetSize })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                  >
                    <option value="A4">A4 (297 × 210 mm)</option>
                    <option value="A3">A3 (420 × 297 mm)</option>
                    <option value="A2">A2 (594 × 420 mm)</option>
                    <option value="A1">A1 (841 × 594 mm)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Sayfa Yönelimi</span>
                  <select
                    value={activeSheet.orientation}
                    onChange={(e) =>
                      onUpdateSheet({ orientation: e.target.value as SheetOrientation })
                    }
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    <option value="landscape">Yatay (Landscape)</option>
                    <option value="portrait">Dikey (Portrait)</option>
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">Kurum / Antet Başlığı</span>
                <input
                  type="text"
                  value={activeSheet.company}
                  onChange={(e) => onUpdateSheet({ company: e.target.value })}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </label>
            </div>
          )}

          {/* 5. SHEET PAGE NUMBERS & ORDER */}
          {dialog === 'sheet-numbers' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-[var(--text-muted)]">
                  Şematik sayfalarının sırası ISO 5457 antetindeki sayfa numarasını (1/N) ve otomatik numaralandırma (Annotate) sırasını belirler.
                </p>
                <button
                  type="button"
                  onClick={onAddSheet}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#20B1C8] text-[#0B121F] font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Sayfa Ekle
                </button>
              </div>
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded">
                {sheets.map((sh, idx) => (
                  <div
                    key={sh.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-panel)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-[#E6A444] w-8">
                        #{idx + 1}
                      </span>
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {sh.name}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {sh.size} · {sh.orientation === 'landscape' ? 'Yatay' : 'Dikey'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label="Yukarı Taşı"
                        onClick={() => {
                          const next = [...sheets];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          onReorderSheets(next);
                        }}
                        className="p-1 rounded border border-[var(--border-subtle)] disabled:opacity-35 hover:bg-[var(--bg-hover)]"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sheets.length - 1}
                        aria-label="Aşağı Taşı"
                        onClick={() => {
                          const next = [...sheets];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          onReorderSheets(next);
                        }}
                        className="p-1 rounded border border-[var(--border-subtle)] disabled:opacity-35 hover:bg-[var(--bg-hover)]"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {sheets.length > 1 && (
                        <button
                          type="button"
                          aria-label="Sayfayı Sil"
                          onClick={() => onDeleteSheet(sh.id)}
                          className="p-1 rounded border border-[var(--border-subtle)] text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. SCHEMATIC SETUP & PREFERENCES */}
          {(dialog === 'schematic-setup' || dialog === 'preferences') && (
            <div className="space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Izgara Adımı (Grid)',
                      en: 'Grid Step',
                      de: 'Rasterabstand (Grid)',
                      fr: 'Pas de grille (Grid)',
                      es: 'Paso de cuadrícula (Grid)',
                      it: 'Passo griglia (Grid)',
                    })}
                  </span>
                  <select
                    value={String(prefs.gridStepMm)}
                    onChange={(e) => onUpdatePrefs({ gridStepMm: Number(e.target.value) })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                  >
                    <option value="0.635">0.635 mm (25 mil)</option>
                    <option value="1.27">1.27 mm (50 mil)</option>
                    <option value="2.54">2.54 mm (100 mil)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Görüntüleme Birimi',
                      en: 'Display Units',
                      de: 'Anzeigeeinheit',
                      fr: 'Unité d’affichage',
                      es: 'Unidad de medida',
                      it: 'Unità di misura',
                    })}
                  </span>
                  <select
                    value={prefs.unit}
                    onChange={(e) => onUpdatePrefs({ unit: e.target.value as SchematicUnit })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                  >
                    <option value="mm">Millimeters (mm)</option>
                    <option value="mil">Mil (1/1000 in)</option>
                    <option value="in">Inches (in)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Kablo Yönlendirme Modu',
                      en: 'Wire Routing Mode',
                      de: 'Leitungsführung',
                      fr: 'Mode de routage fil',
                      es: 'Modo de cableado',
                      it: 'Modalità fili',
                    })}
                  </span>
                  <select
                    value={prefs.wireMode}
                    onChange={(e) =>
                      onUpdatePrefs({
                        wireMode: e.target.value as SchematicPreferences['wireMode'],
                      })
                    }
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    <option value="ortho">90° Orthogonal</option>
                    <option value="45-deg">45° Chamfer</option>
                    <option value="free">Free Angle</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Metin & Etiket Ölçeği',
                      en: 'Label Scale',
                      de: 'Textskalierung',
                      fr: 'Échelle du texte',
                      es: 'Escala de texto',
                      it: 'Scala testo',
                    })}
                  </span>
                  <select
                    value={String(prefs.fontScale)}
                    onChange={(e) => onUpdatePrefs({ fontScale: Number(e.target.value) })}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                  >
                    <option value="0.9">90%</option>
                    <option value="1">100%</option>
                    <option value="1.15">115%</option>
                  </select>
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-[var(--text-secondary)]">
                    {t(lang, 'common.language')}
                  </span>
                  <select
                    aria-label={t(lang, 'common.language')}
                    data-testid="pref-lang-select"
                    value={lang}
                    onChange={(e) => onChangeLanguage(e.target.value as Language)}
                    className="px-2.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    {SUPPORTED_LANGUAGES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.nativeName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[var(--text-secondary)]">
                    {pickLocale(lang, {
                      tr: 'Şematik ızgara noktalarını göster',
                      en: 'Show schematic grid dots',
                      de: 'Schaltplan-Rasterpunkte anzeigen',
                      fr: 'Afficher les points de grille',
                      es: 'Mostrar puntos de cuadrícula',
                      it: 'Mostra punti griglia schematico',
                    })}
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs.showGrid}
                    onChange={() => onUpdatePrefs({ showGrid: !prefs.showGrid })}
                    className="accent-[#20B1C8]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[var(--text-secondary)]">
                    {pickLocale(lang, {
                      tr: 'Tam ekran kılavuz ekseni (Crosshair)',
                      en: 'Full-screen crosshair cursor',
                      de: 'Vollbild-Fadenkreuz anzeigen',
                      fr: 'Curseur réticule plein écran',
                      es: 'Cursor de cruceta completa',
                      it: 'Cursore a mirino intero',
                    })}
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs.showCrosshair}
                    onChange={() => onUpdatePrefs({ showCrosshair: !prefs.showCrosshair })}
                    className="accent-[#20B1C8]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[var(--text-secondary)]">
                    {pickLocale(lang, {
                      tr: 'Koyu tema (Deep Navy CAD)',
                      en: 'Dark theme (Deep Navy CAD)',
                      de: 'Dunkles Design (Deep Navy CAD)',
                      fr: 'Thème sombre (Deep Navy CAD)',
                      es: 'Tema oscuro (Deep Navy CAD)',
                      it: 'Tema scuro (Deep Navy CAD)',
                    })}
                  </span>
                  <input
                    type="checkbox"
                    checked={isDark}
                    onChange={onToggleTheme}
                    className="accent-[#20B1C8]"
                  />
                </label>
              </div>

              {/* AI Control Permission & Automatic Design Section */}
              {dialog === 'preferences' && aiControl && onUpdateAiControl && (
                <div
                  data-testid="pref-ai-control-section"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-[#20B1C8]" />
                      <span className="font-bold text-[var(--text-primary)]">
                        {pickLocale(lang, {
                          tr: 'Yapay Zekâ Kontrol İzni & Otomatik Tasarım',
                          en: 'AI Control Permission & Auto-Design',
                          de: 'KI-Steuerungsfreigabe & Auto-Design',
                          fr: 'Autorisation IA & Conception Auto',
                          es: 'Permiso de Control IA y Auto-Diseño',
                          it: 'Permesso Controllo IA & Auto-Progetto',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="pref-ai-control-toggle"
                      onClick={() =>
                        onUpdateAiControl({
                          allowAutonomousControl: !aiControl.allowAutonomousControl,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                        aiControl.allowAutonomousControl
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-500/45 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {aiControl.allowAutonomousControl
                        ? pickLocale(lang, {
                            tr: 'Kontrol Açık (Otonom)',
                            en: 'Control Granted (Autonomous)',
                            de: 'Freigabe Aktiv (Autonom)',
                            fr: 'Contrôle Actif (Autonome)',
                            es: 'Control Activo (Autónomo)',
                            it: 'Controllo Attivo (Autonomo)',
                          })
                        : pickLocale(lang, {
                            tr: 'Salt Okunur (Önizleme)',
                            en: 'Read-Only (Review Diffs)',
                            de: 'Schreibgeschützt (Vorschau)',
                            fr: 'Lecture Seule (Aperçu)',
                            es: 'Solo Lectura (Vista Previa)',
                            it: 'Sola Lettura (Anteprima)',
                          })}
                    </button>
                  </div>

                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    {pickLocale(lang, {
                      tr: 'İzin verildiğinde yapay zekâ komutları doğrudan şematik → ECO → PCB yerleşim → A* yol yönlendirme → GND dolgu → DFM adımlarını otomatik yürütür.',
                      en: 'When granted, AI commands autonomously run Schematic → ECO → Placement → A* Routing → GND Pour → DFM verification.',
                      de: 'Bei Freigabe führt KI Schaltplan → ECO → Platzierung → A*-Routing → GND-Fläche → DFM automatisch aus.',
                      fr: 'Si autorisé, l’IA exécute automatiquement Schéma → ECO → Placement → Routage A* → Plan GND → DFM.',
                      es: 'Al conceder permiso, la IA ejecuta automáticamente Esquema → ECO → Colocación → Ruteo A* → Plano GND → DFM.',
                      it: 'Se autorizzato, l’IA esegue automaticamente Schema → ECO → Posizionamento → Routing A* → Piano GND → DFM.',
                    })}
                  </p>

                  <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)] text-[11px]">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-[var(--text-secondary)]">
                        {pickLocale(lang, {
                          tr: 'Değişiklik sonrası otomatik ECO (Şematik → PCB)',
                          en: 'Auto-apply ECO sync after schematic edits',
                          de: 'ECO-Sync nach Änderungen automatisch ausführen',
                          fr: 'Appliquer ECO automatiquement après modification',
                          es: 'Aplicar ECO automáticamente tras editar esquema',
                          it: 'Applica ECO automaticamente dopo modifiche',
                        })}
                      </span>
                      <input
                        type="checkbox"
                        checked={aiControl.autoEcoSync}
                        onChange={() => onUpdateAiControl({ autoEcoSync: !aiControl.autoEcoSync })}
                        className="accent-[#20B1C8]"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-[var(--text-secondary)]">
                        {pickLocale(lang, {
                          tr: 'Otomatik yerleşim & çok katmanlı A* yol çizimi',
                          en: 'Auto-place footprints & multi-layer A* routing',
                          de: 'Auto-Platzierung & Multi-Layer A*-Routing',
                          fr: 'Placement auto & routage A* multicouche',
                          es: 'Auto-colocación y ruteo A* multicapa',
                          it: 'Auto-posizionamento e routing A* multistrato',
                        })}
                      </span>
                      <input
                        type="checkbox"
                        checked={aiControl.autoPlaceAndRoute}
                        onChange={() =>
                          onUpdateAiControl({ autoPlaceAndRoute: !aiControl.autoPlaceAndRoute })
                        }
                        className="accent-[#20B1C8]"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-[var(--text-secondary)]">
                        {pickLocale(lang, {
                          tr: 'Otomatik GND dolgu & JLCPCB DFM kural uyumu',
                          en: 'Auto-enable GND pour & JLCPCB DFM rules',
                          de: 'Auto-GND-Kupferfläche & JLCPCB-DFM-Regeln',
                          fr: 'Plan GND auto & règles DFM JLCPCB',
                          es: 'Plano GND automático y reglas DFM JLCPCB',
                          it: 'Piano GND auto e regole DFM JLCPCB',
                        })}
                      </span>
                      <input
                        type="checkbox"
                        checked={aiControl.autoGndPourAndDfm}
                        onChange={() =>
                          onUpdateAiControl({ autoGndPourAndDfm: !aiControl.autoGndPourAndDfm })
                        }
                        className="accent-[#20B1C8]"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-[var(--text-secondary)]">
                        {pickLocale(lang, {
                          tr: 'Otomatik tasarım tamamlanınca PCB görünümünü aç',
                          en: 'Open PCB editor when auto-design finishes',
                          de: 'Nach Auto-Design zum PCB-Editor wechseln',
                          fr: 'Ouvrir l’éditeur PCB à la fin',
                          es: 'Abrir editor PCB al finalizar auto-diseño',
                          it: 'Apri editor PCB al termine dell’auto-progetto',
                        })}
                      </span>
                      <input
                        type="checkbox"
                        checked={aiControl.autoOpenPcbOnComplete}
                        onChange={() =>
                          onUpdateAiControl({
                            autoOpenPcbOnComplete: !aiControl.autoOpenPcbOnComplete,
                          })
                        }
                        className="accent-[#20B1C8]"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5">
                    <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      {pickLocale(lang, {
                        tr: 'API anahtarları sunucu .env üzerinden yönetilir.',
                        en: 'Server AI secrets are managed via .env.',
                        de: 'KI-Schlüssel werden über .env verwaltet.',
                        fr: 'Les clés IA sont gérées via .env.',
                        es: 'Las claves de IA se gestionan en .env.',
                        it: 'Le chiavi IA sono gestite in .env.',
                      })}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onLaunchAiStudio && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onLaunchAiStudio();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-cyan)]"
                        >
                          <Sparkles className="w-3 h-3 text-[#20B1C8]" />
                          {t(lang, 'nav.aiStudioShort')}
                        </button>
                      )}
                      {onRunAutoDesign && (
                        <button
                          type="button"
                          data-testid="pref-run-autodesign-btn"
                          onClick={() => {
                            onUpdateAiControl({ allowAutonomousControl: true });
                            onClose();
                            onRunAutoDesign();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#20B1C8] text-[#07101C] text-[11px] font-bold hover:brightness-110"
                        >
                          <Zap className="w-3 h-3" />
                          {pickLocale(lang, {
                            tr: 'Otomatik Tasarıma Geç',
                            en: 'Auto-Design Board',
                            de: 'Auto-Design starten',
                            fr: 'Lancer Auto-Design',
                            es: 'Iniciar Auto-Diseño',
                            it: 'Avvia Auto-Progetto',
                          })}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. CHANGE SYMBOL */}
          {dialog === 'change-symbol' && (
            <div className="space-y-3">
              {selectedComponent ? (
                <>
                  <p className="text-[var(--text-secondary)]">
                    Seçili bileşen <strong className="font-mono text-[#E6A444]">{selectedComponent.refdes}</strong> ({getComponentDef(selectedComponent.definitionId).nameTr}) için yeni sembol tanımı seçin:
                  </p>
                  <select
                    value={targetSymbolDefId}
                    onChange={(e) => setTargetSymbolDefId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    {allComponents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameTr} ({c.refPrefix} · {c.footprintId ?? 'Sim-Only'})
                      </option>
                    ))}
                  </select>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const def = getComponentDef(targetSymbolDefId);
                        onUpdateComponent(selectedComponent.uuid, {
                          definitionId: def.id,
                          footprintId: def.footprintId,
                          mpn: def.mpn,
                          role: def.defaultRole,
                        });
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold"
                    >
                      Sembolü Değiştir
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-[var(--text-muted)]">Önce şematikten bir bileşen seçin.</p>
              )}
            </div>
          )}

          {/* 8. HOTKEYS REFERENCE */}
          {dialog === 'hotkeys' && (
            <div className="border border-[var(--border-subtle)] rounded overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-shell)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3">Kısayol</th>
                    <th className="py-2 px-3">İşlev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {HOTKEY_ROWS.map((row) => (
                    <tr key={`${row.group}-${row.keys}`}>
                      <td className="py-1.5 px-3 text-[var(--text-muted)] whitespace-nowrap">
                        {row.group}
                      </td>
                      <td className="py-1.5 px-3 font-mono text-[#E6A444] whitespace-nowrap">
                        {row.keys}
                      </td>
                      <td className="py-1.5 px-3 text-[var(--text-primary)]">{row.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 9. HELP / QUICKSTART */}
          {dialog === 'help' && (
            <div className="space-y-2.5 text-[var(--text-secondary)] leading-relaxed">
              <p className="text-[var(--text-primary)] font-medium">
                HendeseLab EDA — Tek Graf (ProjectGraph) Tabanlı Mühendislik İş Akışı:
              </p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  <strong>Şematik Çizimi & Çoklu Sayfa:</strong> <code className="font-mono text-[#20B1C8]">Yerleştir → Sembol (A)</code> ve <code className="font-mono text-[#20B1C8]">Kablo (W)</code> ile devrenizi oluşturun. Farklı sayfaları bağlamak için <code className="font-mono text-[#E6A444]">Küresel Etiket (Ctrl+L)</code> kullanın.
                </li>
                <li>
                  <strong>Bağlı Sürükleme & Ayırma:</strong> Elemanı sürüklediğinizde bağlı yollar otomatik uzar; <code className="font-mono text-[#E6A444]">Ctrl</code> basılıyken sürüklerseniz elemandan ayrılır.
                </li>
                <li>
                  <strong>ERC, Numaralandırma & ECO:</strong> <code className="font-mono text-[#20B1C8]">Araçlar → Otomatik Numaralandır</code> ve <code className="font-mono text-[#20B1C8]">F8 (ECO)</code> ile fiziksel parçaları PCB&apos;ye senkronize edin.
                </li>
                <li>
                  <strong>Çok Katmanlı PCB & Empedans:</strong> 2/4/6 katmanlı stackup seçip <code className="font-mono text-[#E6A444]">Z₀ Empedans Sentezleyici</code> ile 50Ω/90Ω/100Ω yol genişliğini tek tıkla uygulayın.
                </li>
                <li>
                  <strong>Üretim & SPICE:</strong> SPICE AC/Transient analizi, RF Smith Abağı, RS-274X Gerber, Excellon delik ve KiCad <code className="font-mono">.kicad_pcb</code> dışa aktarımı tamamen çevrimdışı çalışır.
                </li>
              </ol>
            </div>
          )}

          {/* 10. ABOUT */}
          {dialog === 'about' && (
            <div className="space-y-2 text-[var(--text-secondary)]">
              <div className="text-sm font-bold text-[var(--text-primary)]">
                HendeseLab EDA — Circuit Studio v1.0.0
              </div>
              <p>
                Tamamen çevrimdışı çalışan, nanometre-tam sayı koordinatlı, deterministik şematik, çok katmanlı PCB, kontrollü empedans, SPICE ve RF tasarım platformu.
              </p>
              <div className="p-2.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[11px] space-y-1">
                <div>Şema Biçimi: ProjectGraph v1 (.hleda.json)</div>
                <div>Çoklu Sayfa: ISO 5457 (A4 / A3 / A2 / A1)</div>
                <div>PCB Motoru: 2 / 4 / 6 Katman · Microstrip & IPC-2141 Stripline</div>
                <div>Masaüstü Paketleme: Electron x64 (Windows .exe / NSIS)</div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {t(lang, 'common.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
