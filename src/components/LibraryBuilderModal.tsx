import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Upload,
  Cpu,
  CircuitBoard,
  FileCode2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type {
  ComponentCategory,
  ComponentDefinition,
  CustomLibraryPack,
  FootprintDefinition,
  PinDefinition,
  SymbolType,
} from '../core/types';
import { getAllFootprints } from '../core/library';
import {
  buildCustomComponentDefinition,
  SAMPLE_EXTERNAL_LIBRARIES,
} from '../core/libraryRegistry';
import {
  parseAnyLibraryFile,
  SAMPLE_SUPPLIER_CSV,
  SAMPLE_ULTRALIBRARIAN_LBR,
} from '../core/supplierImporter';
import {
  createParametricFootprint,
  type FootprintWizardFamily,
} from '../core/pcbCadTools';
import { localizeText, type Language } from '../core/i18n';
import { FootprintPreviewSvg, SymbolPreviewSvg } from './LibrarySvgPreview';

export type BuilderModalTab = 'component' | 'footprint' | 'import';

interface LibraryBuilderModalProps {
  lang: Language;
  initialTab?: BuilderModalTab;
  customLibraries: CustomLibraryPack[];
  projectCustomFootprints?: Record<string, FootprintDefinition>;
  onClose: () => void;
  onAddLibraryPack: (pack: CustomLibraryPack) => void;
  onAddCustomComponent: (packId: string, newPackName: string, comp: ComponentDefinition) => void;
  onAddCustomFootprint: (packId: string, newPackName: string, fp: FootprintDefinition) => void;
}

interface DraftPin {
  number: string;
  name: string;
  type: PinDefinition['type'];
  side: 'left' | 'right' | 'top' | 'bottom';
}

const SYMBOL_SHAPE_OPTIONS: Array<{ value: SymbolType; labelTr: string; labelEn: string }> = [
  { value: 'ic_generic', labelTr: 'Genel Entegre / MCU Kutusu (Otomatik Pin)', labelEn: 'Generic IC / MCU Box (Auto-Pin)' },
  { value: 'connector_multi', labelTr: 'Çok Pinli Konnektör', labelEn: 'Multi-Pin Connector' },
  { value: 'resistor', labelTr: 'Direnç (IEEE)', labelEn: 'Resistor (IEEE)' },
  { value: 'capacitor', labelTr: 'Kapasitör', labelEn: 'Capacitor' },
  { value: 'cap_pol', labelTr: 'Kutuplu Kapasitör (+/-)', labelEn: 'Polarized Capacitor (+/-)' },
  { value: 'inductor', labelTr: 'İndüktör / Bobin', labelEn: 'Inductor / Coil' },
  { value: 'diode', labelTr: 'Diyot / Schottky', labelEn: 'Diode / Schottky' },
  { value: 'zener', labelTr: 'Zener Diyot', labelEn: 'Zener Diode' },
  { value: 'tvs', labelTr: 'TVS / ESD Koruma', labelEn: 'TVS / ESD Diode' },
  { value: 'led', labelTr: 'LED', labelEn: 'LED' },
  { value: 'nmos', labelTr: 'N-MOSFET', labelEn: 'N-MOSFET' },
  { value: 'pmos', labelTr: 'P-MOSFET', labelEn: 'P-MOSFET' },
  { value: 'bjt_npn', labelTr: 'NPN BJT Transistör', labelEn: 'NPN BJT Transistor' },
  { value: 'bjt_pnp', labelTr: 'PNP BJT Transistör', labelEn: 'PNP BJT Transistor' },
  { value: 'ldo', labelTr: 'Lineer LDO Regülatör', labelEn: 'Linear LDO Regulator' },
  { value: 'buck', labelTr: 'DC-DC Buck / Güç IC', labelEn: 'DC-DC Buck / Power IC' },
  { value: 'opamp', labelTr: 'Op-Amp (Üçgen)', labelEn: 'Op-Amp (Triangle)' },
  { value: 'crystal', labelTr: 'Kristal Rezonatör', labelEn: 'Crystal Resonator' },
  { value: 'switch', labelTr: 'Buton / Anahtar', labelEn: 'Switch / Button' },
  { value: 'relay', labelTr: 'Röle (SPDT)', labelEn: 'Relay (SPDT)' },
  { value: 'buzzer', labelTr: 'Buzzer / Ses Uyarıcı', labelEn: 'Buzzer' },
  { value: 'mounting_hole', labelTr: 'Montaj Deliği', labelEn: 'Mounting Hole' },
];

const CATEGORY_OPTIONS: Array<{ value: ComponentCategory; labelTr: string; labelEn: string }> = [
  { value: 'ic', labelTr: 'Entegre / MCU', labelEn: 'IC / MCU' },
  { value: 'passive', labelTr: 'Pasif Eleman', labelEn: 'Passive' },
  { value: 'semiconductor', labelTr: 'Yarı İletken', labelEn: 'Semiconductor' },
  { value: 'power_mgmt', labelTr: 'Güç Yönetimi', labelEn: 'Power Management' },
  { value: 'connector', labelTr: 'Konnektör', labelEn: 'Connector' },
  { value: 'rf', labelTr: 'RF / Kablosuz', labelEn: 'RF / Wireless' },
  { value: 'sensor', labelTr: 'Sensör', labelEn: 'Sensor' },
  { value: 'electromechanical', labelTr: 'Elektromekanik', labelEn: 'Electromechanical' },
];

export const LibraryBuilderModal: React.FC<LibraryBuilderModalProps> = ({
  lang,
  initialTab = 'component',
  customLibraries,
  projectCustomFootprints,
  onClose,
  onAddLibraryPack,
  onAddCustomComponent,
  onAddCustomFootprint,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [activeTab, setActiveTab] = useState<BuilderModalTab>(initialTab);

  // Target pack selection shared by component & footprint creators
  const [targetPackId, setTargetPackId] = useState<string>(
    customLibraries[0]?.id ?? '__new__'
  );
  const [newPackName, setNewPackName] = useState<string>('Kullanici_Ozel_Kutuphane');

  // ── Tab 1: Component / Symbol Builder State ──
  const [compName, setCompName] = useState('MCP23017 I2C 16-Bit IO Expander');
  const [refPrefix, setRefPrefix] = useState('U');
  const [category, setCategory] = useState<ComponentCategory>('ic');
  const [symbolShape, setSymbolShape] = useState<SymbolType>('ic_generic');
  const [defaultValue, setDefaultValue] = useState('MCP23017-E/SO');
  const [mpn, setMpn] = useState('MCP23017-E/SO');
  const [manufacturer, setManufacturer] = useState('Microchip');
  const [footprintId, setFootprintId] = useState<string>('SOIC_16');
  const [descriptionTr, setDescriptionTr] = useState(
    'I2C arayüzlü 16 kanallı dijital giriş/çıkış genişletici entegre.'
  );
  const [pins, setPins] = useState<DraftPin[]>([
    { number: '1', name: 'VDD', type: 'power', side: 'left' },
    { number: '2', name: 'SCL', type: 'input', side: 'left' },
    { number: '3', name: 'SDA', type: 'passive', side: 'left' },
    { number: '4', name: 'RESET', type: 'input', side: 'left' },
    { number: '5', name: 'GND', type: 'power', side: 'left' },
    { number: '6', name: 'GPA0', type: 'output', side: 'right' },
    { number: '7', name: 'GPA1', type: 'output', side: 'right' },
    { number: '8', name: 'GPB0', type: 'output', side: 'right' },
    { number: '9', name: 'GPB1', type: 'output', side: 'right' },
    { number: '10', name: 'INT', type: 'output', side: 'right' },
  ]);
  const [compError, setCompError] = useState<string | null>(null);

  // ── Tab 2: Parametric PCB Footprint Builder State ──
  const [fpId, setFpId] = useState('SOIC_10_Custom');
  const [fpName, setFpName] = useState('Custom_SO:SOIC-10_3.9x6.0mm_P1.27mm');
  const [fpFamily, setFpFamily] = useState<FootprintWizardFamily>('soic');
  const [fpPins, setFpPins] = useState(10);
  const [fpPitch, setFpPitch] = useState(1.27);
  const [fpSpan, setFpSpan] = useState(5.4);
  const [fpPadW, setFpPadW] = useState(1.55);
  const [fpPadH, setFpPadH] = useState(0.65);
  const [fpDrill, setFpDrill] = useState(1.0);
  const [fpError, setFpError] = useState<string | null>(null);

  // ── Tab 3: External Library Importer State ──
  const [importFilename, setImportFilename] = useState('custom_library.devrelib.json');
  const [importRawText, setImportRawText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const allFootprintsMap = useMemo(
    () => getAllFootprints(projectCustomFootprints),
    [projectCustomFootprints]
  );
  const allFootprintsList = useMemo(
    () => Object.values(allFootprintsMap).sort((a, b) => a.id.localeCompare(b.id)),
    [allFootprintsMap]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const previewComponent = useMemo<ComponentDefinition>(
    () =>
      buildCustomComponentDefinition({
        name: compName || 'Custom_Part',
        refPrefix,
        category,
        symbol: symbolShape,
        defaultValue,
        mpn,
        manufacturer,
        footprintId: footprintId || null,
        descriptionTr,
        pins,
      }),
    [
      compName,
      refPrefix,
      category,
      symbolShape,
      defaultValue,
      mpn,
      manufacturer,
      footprintId,
      descriptionTr,
      pins,
    ]
  );

  const previewFootprint = useMemo<FootprintDefinition>(
    () =>
      createParametricFootprint({
        family: fpFamily,
        id: fpId || 'Custom_FP',
        name: fpName || fpId || 'Custom_FP',
        pinCount: Math.max(1, Math.min(64, fpPins)),
        pitchMm: Math.max(0.4, fpPitch),
        spanMm: Math.max(0.6, fpSpan),
        padWidthMm: Math.max(0.25, fpPadW),
        padHeightMm: Math.max(0.25, fpPadH),
        drillMm: fpFamily === 'header-tht' || fpFamily === 'mounting-hole' ? Math.max(0.3, fpDrill) : 0,
      }),
    [fpFamily, fpId, fpName, fpPins, fpPitch, fpSpan, fpPadW, fpPadH, fpDrill]
  );

  const handleApplyFamilyDefaults = (family: FootprintWizardFamily) => {
    setFpFamily(family);
    if (family === 'smd-2pin') {
      setFpId('SMD_2512_Custom');
      setFpName('Custom_SMD:R_2512_6332Metric');
      setFpPins(2);
      setFpSpan(5.6);
      setFpPadW(1.5);
      setFpPadH(3.2);
      setFpDrill(0);
    } else if (family === 'soic') {
      setFpId('SOIC_10_Custom');
      setFpName('Custom_SO:SOIC-10_P1.27mm');
      setFpPins(10);
      setFpPitch(1.27);
      setFpSpan(5.4);
      setFpPadW(1.55);
      setFpPadH(0.65);
      setFpDrill(0);
    } else if (family === 'qfp') {
      setFpId('QFP_32_Custom');
      setFpName('Custom_QFP:LQFP-32_7x7mm_P0.8mm');
      setFpPins(32);
      setFpPitch(0.8);
      setFpSpan(8.4);
      setFpPadW(1.4);
      setFpPadH(0.45);
      setFpDrill(0);
    } else if (family === 'header-tht') {
      setFpId('Header_1x08_THT');
      setFpName('Custom_Conn:PinHeader_1x08_P2.54mm');
      setFpPins(8);
      setFpPitch(2.54);
      setFpSpan(2.54);
      setFpPadW(1.7);
      setFpPadH(1.7);
      setFpDrill(1.0);
    } else if (family === 'mounting-hole') {
      setFpId('MountingHole_M4');
      setFpName('Custom_Mech:MountingHole_4.3mm_M4');
      setFpPins(1);
      setFpSpan(0);
      setFpPadW(7.2);
      setFpPadH(7.2);
      setFpDrill(4.3);
    }
  };

  const handleSaveComponent = () => {
    if (!compName.trim()) {
      setCompError(L('Bileşen adı zorunludur.', 'Component name is required.'));
      return;
    }
    if (pins.length === 0) {
      setCompError(L('En az 1 pin tanımlanmalıdır.', 'At least 1 pin is required.'));
      return;
    }
    setCompError(null);
    const created = buildCustomComponentDefinition({
      name: compName,
      refPrefix,
      category,
      symbol: symbolShape,
      defaultValue,
      mpn,
      manufacturer,
      footprintId: footprintId || null,
      descriptionTr,
      pins,
    });
    onAddCustomComponent(targetPackId, newPackName, created);
    onClose();
  };

  const handleSaveFootprint = () => {
    if (!fpId.trim()) {
      setFpError(L('Footprint kimliği (ID) zorunludur.', 'Footprint ID is required.'));
      return;
    }
    setFpError(null);
    onAddCustomFootprint(targetPackId, newPackName, previewFootprint);
    onClose();
  };

  const runImportParse = (filename: string, raw: string) => {
    const res = parseAnyLibraryFile(filename, raw);
    if (!res.ok) {
      setImportFeedback({ ok: false, message: res.error });
      return;
    }
    onAddLibraryPack(res.pack);
    setImportFeedback({ ok: true, message: res.summary });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportRawText(reader.result);
        runImportParse(file.name, reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const linkedPreviewFp = footprintId ? allFootprintsMap[footprintId] : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-testid="library-builder-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#20B1C8]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {L(
                'Kütüphane & Bileşen Oluşturucu / İçe Aktarıcı',
                'Library & Part Builder / External Importer'
              )}
            </h2>
          </div>
          <button
            type="button"
            aria-label={L('Pencereyi Kapat', 'Close Modal')}
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 pt-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="builder-tab-component"
            onClick={() => setActiveTab('component')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'component'
                ? 'border-[#20B1C8] text-[#20B1C8]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {L('Yeni Sembol / Bileşen', 'New Symbol / Component')}
          </button>
          <button
            type="button"
            data-testid="builder-tab-footprint"
            onClick={() => setActiveTab('footprint')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'footprint'
                ? 'border-[#E6A444] text-[#E6A444]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <CircuitBoard className="w-3.5 h-3.5" />
            {L('Yeni PCB Ayak Kalıbı (IPC)', 'New PCB Footprint (IPC)')}
          </button>
          <button
            type="button"
            data-testid="builder-tab-import"
            onClick={() => setActiveTab('import')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'import'
                ? 'border-emerald-400 text-emerald-400'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            {L('Kütüphane İçe Aktar (.devrelib / KiCad)', 'Import Library (.devrelib / KiCad)')}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* ── TAB 1: NEW COMPONENT / SYMBOL ── */}
          {activeTab === 'component' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-3">
                {/* Target Library Pack */}
                <div className="p-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Hedef Özel Kütüphane Paketi', 'Target Custom Library Pack')}
                    </span>
                    <select
                      aria-label={L('Hedef Kütüphane Paketi', 'Target Library Pack')}
                      value={targetPackId}
                      onChange={(e) => setTargetPackId(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    >
                      <option value="__new__">
                        {L('+ Yeni Kütüphane Paketi Oluştur', '+ Create New Library Pack')}
                      </option>
                      {customLibraries.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.name} ({pack.components.length}S / {pack.footprints.length}F)
                        </option>
                      ))}
                    </select>
                  </label>
                  {targetPackId === '__new__' && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {L('Yeni Paket Adı', 'New Pack Name')}
                      </span>
                      <input
                        type="text"
                        value={newPackName}
                        onChange={(e) => setNewPackName(e.target.value)}
                        className="px-2 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                      />
                    </label>
                  )}
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Bileşen Adı', 'Component Name')}
                    </span>
                    <input
                      type="text"
                      data-testid="builder-comp-name"
                      value={compName}
                      onChange={(e) => setCompName(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('RefDes Öneki', 'RefDes Prefix')}
                    </span>
                    <input
                      type="text"
                      maxLength={4}
                      value={refPrefix}
                      onChange={(e) => setRefPrefix(e.target.value.toUpperCase())}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Kategori', 'Category')}
                    </span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ComponentCategory)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {lang !== 'tr' ? c.labelEn : c.labelTr}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Sembol Geometrisi', 'Symbol Shape')}
                    </span>
                    <select
                      value={symbolShape}
                      onChange={(e) => setSymbolShape(e.target.value as SymbolType)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    >
                      {SYMBOL_SHAPE_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {lang !== 'tr' ? s.labelEn : s.labelTr}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Varsayılan Değer', 'Default Value')}
                    </span>
                    <input
                      type="text"
                      value={defaultValue}
                      onChange={(e) => setDefaultValue(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Bağlı PCB Footprint', 'Linked PCB Footprint')}
                    </span>
                    <select
                      value={footprintId}
                      onChange={(e) => setFootprintId(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    >
                      <option value="">{L('— Yok (Sim-Only) —', '— None (Sim-Only) —')}</option>
                      {allFootprintsList.map((fp) => (
                        <option key={fp.id} value={fp.id}>
                          {fp.id} ({fp.pads.length}p · {fp.packageType})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">MPN</span>
                    <input
                      type="text"
                      value={mpn}
                      onChange={(e) => setMpn(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Üretici', 'Manufacturer')}
                    </span>
                    <input
                      type="text"
                      value={manufacturer}
                      onChange={(e) => setManufacturer(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {L('Mühendislik Açıklaması', 'Engineering Description')}
                  </span>
                  <input
                    type="text"
                    value={descriptionTr}
                    onChange={(e) => setDescriptionTr(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  />
                </label>

                {/* Interactive Pin Table */}
                <div className="border border-[var(--border-subtle)] rounded overflow-hidden">
                  <div className="px-3 py-2 bg-[var(--bg-shell)] border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                      {L(`Pin Tanımları (${pins.length} pin)`, `Pin Definitions (${pins.length} pins)`)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPins((prev) => [
                          ...prev,
                          {
                            number: String(prev.length + 1),
                            name: `IO${prev.length + 1}`,
                            type: 'passive',
                            side: prev.length % 2 === 0 ? 'left' : 'right',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#20B1C8]/15 border border-[#20B1C8]/40 text-[#20B1C8] hover:bg-[#20B1C8]/25 text-[11px]"
                    >
                      <Plus className="w-3 h-3" />
                      {L('Pin Ekle', 'Add Pin')}
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {pins.map((pin, idx) => (
                      <div
                        key={`pin-row-${idx}`}
                        className="px-2.5 py-1.5 grid grid-cols-12 gap-1.5 items-center bg-[var(--bg-panel)]"
                      >
                        <input
                          type="text"
                          aria-label={`Pin ${idx + 1} numarası`}
                          value={pin.number}
                          onChange={(e) =>
                            setPins((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, number: e.target.value } : p))
                            )
                          }
                          className="col-span-2 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)]"
                        />
                        <input
                          type="text"
                          aria-label={`Pin ${idx + 1} adı`}
                          value={pin.name}
                          onChange={(e) =>
                            setPins((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                            )
                          }
                          className="col-span-4 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)]"
                        />
                        <select
                          aria-label={`Pin ${idx + 1} tipi`}
                          value={pin.type}
                          onChange={(e) =>
                            setPins((prev) =>
                              prev.map((p, i) =>
                                i === idx
                                  ? { ...p, type: e.target.value as PinDefinition['type'] }
                                  : p
                              )
                            )
                          }
                          className="col-span-3 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)]"
                        >
                          <option value="passive">Passive</option>
                          <option value="input">Input</option>
                          <option value="output">Output</option>
                          <option value="power">Power</option>
                          <option value="rf">RF</option>
                        </select>
                        <select
                          aria-label={`Pin ${idx + 1} yönü`}
                          value={pin.side}
                          onChange={(e) =>
                            setPins((prev) =>
                              prev.map((p, i) =>
                                i === idx
                                  ? {
                                      ...p,
                                      side: e.target.value as 'left' | 'right' | 'top' | 'bottom',
                                    }
                                  : p
                              )
                            )
                          }
                          className="col-span-2 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)]"
                        >
                          <option value="left">{L('Sol', 'Left')}</option>
                          <option value="right">{L('Sağ', 'Right')}</option>
                          <option value="top">{L('Üst', 'Top')}</option>
                          <option value="bottom">{L('Alt', 'Bottom')}</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`Pin ${pin.number} sil`}
                          onClick={() => setPins((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 flex justify-center p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {compError && (
                  <div className="flex items-center gap-2 p-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{compError}</span>
                  </div>
                )}
              </div>

              {/* Right Live Preview Column */}
              <div className="lg:col-span-5 space-y-3">
                <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-shell)] overflow-hidden">
                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#20B1C8]">
                      {L('Canlı Şematik Sembol Önizlemesi', 'Live Schematic Symbol Preview')}
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">
                      {previewComponent.refPrefix}? · {previewComponent.pins.length}p
                    </span>
                  </div>
                  <div className="p-3 bg-[var(--bg-canvas)]">
                    <SymbolPreviewSvg def={previewComponent} className="w-full h-48" />
                  </div>
                </div>

                {linkedPreviewFp && (
                  <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-shell)] overflow-hidden">
                    <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#E6A444]">
                        {L('Bağlı PCB Ayak Kalıbı', 'Linked PCB Footprint')}
                      </span>
                      <span className="font-mono text-[var(--text-muted)]">
                        {linkedPreviewFp.id} ({linkedPreviewFp.pads.length} pad)
                      </span>
                    </div>
                    <div className="p-3 bg-[var(--bg-canvas)]">
                      <FootprintPreviewSvg fp={linkedPreviewFp} className="w-full h-36" />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="builder-save-component-btn"
                  onClick={handleSaveComponent}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#32c4db] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {L('Bileşeni Kütüphaneye Kaydet', 'Save Component to Library')}
                </button>
              </div>
            </div>
          )}

          {/* ── TAB 2: PARAMETRIC PCB FOOTPRINT BUILDER ── */}
          {activeTab === 'footprint' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-3">
                <div className="p-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Hedef Kütüphane Paketi', 'Target Library Pack')}
                    </span>
                    <select
                      value={targetPackId}
                      onChange={(e) => setTargetPackId(e.target.value)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                    >
                      <option value="__new__">
                        {L('+ Yeni Kütüphane Paketi Oluştur', '+ Create New Library Pack')}
                      </option>
                      {customLibraries.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.name} ({pack.footprints.length}F)
                        </option>
                      ))}
                    </select>
                  </label>
                  {targetPackId === '__new__' && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {L('Yeni Paket Adı', 'New Pack Name')}
                      </span>
                      <input
                        type="text"
                        value={newPackName}
                        onChange={(e) => setNewPackName(e.target.value)}
                        className="px-2 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                      />
                    </label>
                  )}
                </div>

                {/* Package Family Selector */}
                <div>
                  <div className="text-[11px] text-[var(--text-muted)] mb-1.5">
                    {L('IPC-7351 Paket Ailesi Şablonu', 'IPC-7351 Package Family Template')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'smd-2pin', label: 'SMD 2-Pin (Chip)' },
                        { id: 'soic', label: 'SOIC / SOP / TSSOP' },
                        { id: 'qfp', label: 'QFP / LQFP (4-Kenar)' },
                        { id: 'header-tht', label: 'Pin Header (THT)' },
                        { id: 'mounting-hole', label: 'Montaj Deliği (M3/M4)' },
                      ] as const
                    ).map((fam) => (
                      <button
                        key={fam.id}
                        type="button"
                        onClick={() => handleApplyFamilyDefaults(fam.id)}
                        className={`px-2.5 py-1.5 rounded border text-xs transition-colors ${
                          fpFamily === fam.id
                            ? 'border-[#E6A444] bg-[#E6A444]/15 text-[#E6A444] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {fam.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Footprint Kimliği (ID)', 'Footprint ID')}
                    </span>
                    <input
                      type="text"
                      data-testid="builder-fp-id"
                      value={fpId}
                      onChange={(e) => setFpId(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Standart Paket Adı', 'Full Standard Name')}
                    </span>
                    <input
                      type="text"
                      value={fpName}
                      onChange={(e) => setFpName(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[var(--text-primary)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Pin Sayısı', 'Pin Count')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={64}
                      value={fpPins}
                      onChange={(e) => setFpPins(Number(e.target.value) || 2)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Pin Aralığı (Pitch mm)', 'Pitch (mm)')}
                    </span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.4}
                      max={10}
                      value={fpPitch}
                      onChange={(e) => setFpPitch(Number(e.target.value) || 1.27)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Sıra Açıklığı (Span mm)', 'Row Span (mm)')}
                    </span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={50}
                      value={fpSpan}
                      onChange={(e) => setFpSpan(Number(e.target.value) || 0)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Pad Genişlik (mm)', 'Pad Width (mm)')}
                    </span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.25}
                      max={12}
                      value={fpPadW}
                      onChange={(e) => setFpPadW(Number(e.target.value) || 1.0)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Pad Yükseklik (mm)', 'Pad Height (mm)')}
                    </span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.25}
                      max={12}
                      value={fpPadH}
                      onChange={(e) => setFpPadH(Number(e.target.value) || 0.6)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {L('Delik Çapı (Drill mm)', 'Drill Dia (mm)')}
                    </span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={8}
                      disabled={fpFamily !== 'header-tht' && fpFamily !== 'mounting-hole'}
                      value={fpDrill}
                      onChange={(e) => setFpDrill(Number(e.target.value) || 0)}
                      className="px-2 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)] disabled:opacity-40"
                    />
                  </label>
                </div>

                {fpError && (
                  <div className="flex items-center gap-2 p-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{fpError}</span>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-3">
                <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-shell)] overflow-hidden">
                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#E6A444]">
                      {L('Canlı PCB Pad & Courtyard Önizlemesi', 'Live PCB Pad & Courtyard Preview')}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {previewFootprint.courtyardW}×{previewFootprint.courtyardH} mm
                    </span>
                  </div>
                  <div className="p-4 bg-[var(--bg-canvas)]">
                    <FootprintPreviewSvg fp={previewFootprint} className="w-full h-56" />
                  </div>
                  <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
                    <span>{previewFootprint.packageType}</span>
                    <span>{previewFootprint.pads.length} pad</span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="builder-save-footprint-btn"
                  onClick={handleSaveFootprint}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#E6A444] text-[#0B121F] font-semibold hover:bg-[#f0b458] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {L('PCB Ayak Kalıbını Kütüphaneye Kaydet', 'Save PCB Footprint to Library')}
                </button>
              </div>
            </div>
          )}

          {/* ── TAB 3: EXTERNAL LIBRARY IMPORTER (.devrelib.json / .kicad_sym / .kicad_mod) ── */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="p-3.5 rounded border border-dashed border-[var(--border-hairline)] bg-[var(--bg-shell)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        {L(
                          'Bilgisayardan Kütüphane Dosyası Yükle',
                          'Upload Library File from Disk'
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {L(
                          'Desteklenen biçimler: Ultra Librarian (.lbr / .kicad_mod / .kicad_sym), DigiKey/Mouser/Özdisan/JLCPCB (.csv), EasyEDA (.json), .devrelib.json',
                          'Supported formats: Ultra Librarian (.lbr / .kicad_mod / .kicad_sym), DigiKey/Mouser/Ozdisan/JLCPCB (.csv), EasyEDA (.json), .devrelib.json'
                        )}
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#32c4db] cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {L('Dosya Seç', 'Choose File')}
                      <input
                        type="file"
                        accept=".json,.devrelib,.kicad_sym,.kicad_mod,.lbr,.xml,.csv,.tsv"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {L(
                          'Veya Kütüphane İçeriğini Yapıştırın (.devrelib.json / .kicad_sym / .kicad_mod):',
                          'Or Paste Library Content (.devrelib.json / .kicad_sym / .kicad_mod):'
                        )}
                      </label>
                      <input
                        type="text"
                        aria-label={L('Dosya Adı', 'Filename')}
                        value={importFilename}
                        onChange={(e) => setImportFilename(e.target.value)}
                        className="px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)] w-52"
                      />
                    </div>
                    <textarea
                      rows={9}
                      data-testid="builder-import-textarea"
                      value={importRawText}
                      onChange={(e) => setImportRawText(e.target.value)}
                      placeholder={'(kicad_symbol_lib ... )  veya  (footprint ... )  veya  { "format": "devrelib-v1", "pack": { ... } }'}
                      className="w-full p-2.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8] resize-y"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        data-testid="builder-parse-import-btn"
                        disabled={!importRawText.trim()}
                        onClick={() => runImportParse(importFilename, importRawText)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-emerald-500 text-[#0B121F] font-semibold hover:bg-emerald-400 disabled:opacity-40"
                      >
                        <FileCode2 className="w-4 h-4" />
                        {L('Ayrıştır ve Kütüphaneye Ekle', 'Parse & Add to Library')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: 1-Click Ready Sample Libraries */}
                <div className="lg:col-span-5 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {L('Tek Tıkla Hazır Kütüphane Paketleri', '1-Click Sample External Libraries')}
                  </div>
                  <div className="space-y-2">
                    <div className="p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] space-y-2">
                      <div className="font-medium text-[var(--text-primary)]">
                        {lang !== 'tr'
                          ? SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.labelEn
                          : SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.labelTr}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        DRV8833 H-Köprü Motor Sürücü, INA219 I2C Akım Sensörü ve XT30 30A THT Konnektör (3 sembol + 1 özel footprint).
                      </p>
                      <button
                        type="button"
                        data-testid="import-sample-motor-pack"
                        onClick={() => {
                          setImportFilename(SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.filename);
                          setImportRawText(SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.content);
                          runImportParse(
                            SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.filename,
                            SAMPLE_EXTERNAL_LIBRARIES.motorPowerPack.content
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded border border-[#20B1C8]/50 bg-[#20B1C8]/15 text-[#20B1C8] font-semibold hover:bg-[#20B1C8]/25"
                      >
                        {L('Paketi İçe Aktar', 'Import Pack')}
                      </button>
                    </div>

                    <div className="p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] space-y-2">
                      <div className="font-medium text-[var(--text-primary)]">
                        {lang !== 'tr'
                          ? SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.labelEn
                          : SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.labelTr}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Gerçek KiCad S-expression sembol ayrıştırıcısı ile 7 pinli yüksek hızlı CAN alıcı-verici ekler.
                      </p>
                      <button
                        type="button"
                        data-testid="import-sample-kicad-sym"
                        onClick={() => {
                          setImportFilename(SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.filename);
                          setImportRawText(SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.content);
                          runImportParse(
                            SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.filename,
                            SAMPLE_EXTERNAL_LIBRARIES.kicadSymCan.content
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded border border-[#E6A444]/50 bg-[#E6A444]/15 text-[#E6A444] font-semibold hover:bg-[#E6A444]/25"
                      >
                        {L('KiCad Sembolü İçe Aktar', 'Import KiCad Symbol')}
                      </button>
                    </div>

                    <div className="p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] space-y-2">
                      <div className="font-medium text-[var(--text-primary)]">
                        {lang !== 'tr'
                          ? SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.labelEn
                          : SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.labelTr}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Gerçek KiCad .kicad_mod ayrıştırıcısı ile 4 pad&apos;li SOT-89 güç paketini PCB kütüphanesine ekler.
                      </p>
                      <button
                        type="button"
                        data-testid="import-sample-kicad-mod"
                        onClick={() => {
                          setImportFilename(SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.filename);
                          setImportRawText(SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.content);
                          runImportParse(
                            SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.filename,
                            SAMPLE_EXTERNAL_LIBRARIES.kicadModSot89.content
                          );
                        }}
                        className="w-full px-3 py-1.5 rounded border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-semibold hover:bg-emerald-500/25"
                      >
                        {L('KiCad Footprint İçe Aktar', 'Import KiCad Footprint')}
                      </button>
                    </div>

                    <div className="p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] space-y-2">
                      <div className="font-medium text-[var(--text-primary)]">
                        {L('Ultra Librarian Footprint (.lbr · QFN-32-EP)', 'Ultra Librarian Footprint (.lbr · QFN-32-EP)')}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Ultra Librarian / Eagle XML ayrıştırıcısı ile 33 pad&apos;li QFN-32 + termal pad paketi ekler.
                      </p>
                      <button
                        type="button"
                        data-testid="import-sample-ul-lbr"
                        onClick={() => {
                          setImportFilename('UL_QFN32_5x5_EP.lbr');
                          setImportRawText(SAMPLE_ULTRALIBRARIAN_LBR);
                          runImportParse('UL_QFN32_5x5_EP.lbr', SAMPLE_ULTRALIBRARIAN_LBR);
                        }}
                        className="w-full px-3 py-1.5 rounded border border-[#E6A444]/50 bg-[#E6A444]/15 text-[#E6A444] font-semibold hover:bg-[#E6A444]/25"
                      >
                        {L('Ultra Librarian .lbr İçe Aktar', 'Import Ultra Librarian .lbr')}
                      </button>
                    </div>

                    <div className="p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] space-y-2">
                      <div className="font-medium text-[var(--text-primary)]">
                        {L('Tedarikçi Parça Listesi (.csv · DigiKey/Mouser/Özdisan/JLC)', 'Supplier Parts List (.csv · DigiKey/Mouser/Ozdisan/JLC)')}
                      </div>
                      <button
                        type="button"
                        data-testid="import-sample-supplier-csv"
                        onClick={() => {
                          setImportFilename('Supplier_Parts_List.csv');
                          setImportRawText(SAMPLE_SUPPLIER_CSV);
                          runImportParse('Supplier_Parts_List.csv', SAMPLE_SUPPLIER_CSV);
                        }}
                        className="w-full px-3 py-1.5 rounded border border-[#20B1C8]/50 bg-[#20B1C8]/15 text-[#20B1C8] font-semibold hover:bg-[#20B1C8]/25"
                      >
                        {L('Tedarikçi CSV İçe Aktar', 'Import Supplier CSV')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {importFeedback && (
                <div
                  data-testid="library-import-feedback"
                  className={`flex items-start gap-2 p-3 rounded border text-xs ${
                    importFeedback.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {importFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">{importFeedback.message}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
