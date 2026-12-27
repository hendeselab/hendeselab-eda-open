import React, { useState } from 'react';
import type { BoardTool } from './PcbStudio';
import {
  Save,
  Copy,
  RotateCcw,
  FolderInput,
  Download,
  Sliders,
  FileSpreadsheet,
  Printer,
  FileImage,
  Power,
  Undo2,
  Redo2,
  Scissors,
  Clipboard,
  ClipboardCheck,
  Trash2,
  CheckSquare,
  Square,
  Search,
  Replace,
  Eraser,
  Type,
  RefreshCw,
  Hash,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Grid3X3,
  Crosshair,
  Ruler,
  Sun,
  Moon,
  Cpu,
  Zap,
  Spline,
  GitFork,
  XCircle,
  CircleDot,
  Tag,
  Globe,
  Layers,
  SquareDashed,
  Circle,
  Minus,
  ShieldCheck,
  Activity,
  Radio,
  ListTree,
  ArrowRightLeft,
  CircuitBoard,
  BookOpen,
  Table2,
  ListOrdered,
  PackageCheck,
  FileSpreadsheet as BomIcon,
  Settings,
  Languages,
  HelpCircle,
  Keyboard,
  FileText,
  Info,
  ChevronRight,
  RotateCw,
  FlipHorizontal,
  PenTool,
  BoxSelect,
  FolderKanban,
  PanelsTopLeft,
  FilePlus2,
  HardDrive,
  X,
  Pentagon,
} from 'lucide-react';
import type { PanelId } from '../core/workspaceLayout';
import type { SchematicPreferences, SchematicTool, SchematicUnit } from '../core/types';
import { SUPPORTED_LANGUAGES, localizeText, t, type Language } from '../core/i18n';

export type MenuId =
  | 'file'
  | 'edit'
  | 'view'
  | 'place'
  | 'inspect'
  | 'tools'
  | 'preferences'
  | 'help';

export type SchematicDialogId =
  | 'place-symbol'
  | 'find-replace'
  | 'symbol-fields'
  | 'footprint-assign'
  | 'page-settings'
  | 'sheet-numbers'
  | 'schematic-setup'
  | 'preferences'
  | 'change-symbol'
  | 'hotkeys'
  | 'help'
  | 'about'
  | null;

export interface SchematicMenuActions {
  // File
  onNewProject: () => void;
  onDuplicate: () => void;
  /** Starts a drawing tool on the board */
  onBoardTool: (tool: BoardTool) => void;
  onSaveProject: () => void;
  onSaveProjectAs: () => void;
  onExportProjectJson: () => void;
  onCloseProject: () => void;
  onChooseSaveFolder: () => void;
  onSaveSheetCopy: () => void;
  onRevertProject: () => void;
  onImportProjectFile: () => void;
  onImportSheetFile: () => void;
  onExportSpiceNetlist: () => void;
  onExportBomCsv: () => void;
  onExportSvgPlot: () => void;
  onPrint: () => void;
  onLoadPreset: (preset: 'rc' | 'rlc' | 'rf50') => void;
  onCloseSheetOrSelection: () => void;

  // Edit
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onCopyAsText: () => void;
  onPaste: (preserveRefdes?: boolean) => void;
  onDeleteSelected: () => void;
  onSelectAll: () => void;
  onUnselectAll: () => void;
  onRotateSelected: () => void;
  onMirrorSelected: () => void;
  onToggleSelectedRole: () => void;

  // View
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onUpdatePrefs: (patch: Partial<SchematicPreferences>) => void;
  onToggleTheme: () => void;

  // Place
  onSelectTool: (tool: SchematicTool) => void;
  onPlacePowerSymbol: () => void;
  onAddSheet: () => void;

  // Inspect & Tools
  onRunErc: () => void;
  onRunSpice: () => void;
  onOpenRf: () => void;
  onInspectNetlist: () => void;
  onCrossProbePcb: () => void;
  onUpdatePcbFromSchematic: () => void;
  onSwitchToPcb: () => void;
  onSwitchToLibrary: () => void;
  onAnnotateSchematic: () => void;
  onOpenManufacturingBom: () => void;
  onBackAnnotateFromPcb: () => void;

  // Dialogs & Docs
  onOpenDialog: (dialog: SchematicDialogId, mode?: 'find' | 'replace') => void;
  onDownloadArchitecture: () => void;
  onOpenThemeCustomizer?: () => void;
  onOpenUserGuide?: () => void;
}

interface SchematicMenuBarProps {
  /** The board is on screen, so Place offers its tools */
  board?: boolean;
  lang: Language;
  onChangeLanguage: (lang: Language) => void;
  openMenu: MenuId | null;
  setOpenMenu: (menu: MenuId | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  hasClipboard: boolean;
  isDark: boolean;
  panels: Array<{ id: PanelId; title: string; icon: React.ReactNode; visible: boolean }>;
  onTogglePanel: (id: PanelId) => void;
  panelsHidden: boolean;
  onToggleAllPanels: () => void;
  wideArea: boolean;
  onToggleWideArea: () => void;
  onResetLayout: () => void;
  prefs: SchematicPreferences;
  actions: SchematicMenuActions;
}

const MENU_IDS: MenuId[] = [
  'file',
  'edit',
  'view',
  'place',
  'inspect',
  'tools',
  'preferences',
  'help',
];

export const SchematicMenuBar: React.FC<SchematicMenuBarProps> = ({
  board,
  lang,
  onChangeLanguage,
  openMenu,
  setOpenMenu,
  canUndo,
  canRedo,
  hasSelection,
  hasClipboard,
  isDark,
  panels,
  onTogglePanel,
  panelsHidden,
  onToggleAllPanels,
  wideArea,
  onToggleWideArea,
  onResetLayout,
  prefs,
  actions,
}) => {
  const [subMenu, setSubMenu] = useState<string | null>(null);
  const L = (tr: string, en: string) => localizeText(lang, tr, en);

  const run = (fn: () => void) => {
    setOpenMenu(null);
    setSubMenu(null);
    fn();
  };

  const MenuItem: React.FC<{
    icon?: React.ReactNode;
    label: string;
    shortcut?: string;
    disabled?: boolean;
    active?: boolean;
    testId?: string;
    onClick: () => void;
  }> = ({ icon, label, shortcut, disabled, active, testId, onClick }) => (
    <button
      type="button"
      disabled={disabled}
      data-testid={testId}
      onClick={() => run(onClick)}
      className={`w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between gap-4 transition-colors ${
        disabled
          ? 'opacity-40 cursor-not-allowed text-[var(--text-muted)]'
          : active
          ? 'bg-[#20B1C8]/15 text-[#20B1C8] font-medium'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-[var(--text-muted)]">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </span>
      {shortcut && (
        <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
          {shortcut}
        </span>
      )}
    </button>
  );

  const Divider = () => <div className="my-1 border-t border-[var(--border-subtle)]" />;

  const SubMenuGroup: React.FC<{
    id: string;
    icon?: React.ReactNode;
    label: string;
    children: React.ReactNode;
  }> = ({ id, icon, label, children }) => (
    <div
      className="relative"
      onMouseEnter={() => setSubMenu(id)}
      onMouseLeave={() => setSubMenu((cur) => (cur === id ? null : cur))}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSubMenu((cur) => (cur === id ? null : id));
        }}
        className="w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between gap-4 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-[var(--text-muted)]">
            {icon}
          </span>
          <span className="truncate">{label}</span>
        </span>
        <ChevronRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
      </button>
      {subMenu === id && (
        <div className="absolute left-full top-0 ml-0.5 w-56 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] py-1 shadow-xl z-50">
          {children}
        </div>
      )}
    </div>
  );

  const unitLabel: Record<SchematicUnit, string> = {
    mm: L('Milimetre (mm)', 'Millimeters (mm)'),
    mil: L('Mil (1/1000 in)', 'Mils (1/1000 in)'),
    in: L('İnç (in)', 'Inches (in)'),
  };

  return (
    <nav
      aria-label={L('Şematik Uygulama Menüsü', 'Application Menu Bar')}
      data-testid="schematic-menubar"
      className="hidden md:flex items-center gap-0.5 text-xs relative select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {MENU_IDS.map((menuId) => {
        const isOpen = openMenu === menuId;
        const menuLabel = t(lang, `menu.${menuId}` as const);
        return (
          <div key={menuId} className="relative">
            <button
              type="button"
              data-testid={`menu-trigger-${menuId}`}
              onClick={() => {
                setSubMenu(null);
                setOpenMenu(isOpen ? null : menuId);
              }}
              onMouseEnter={() => {
                if (openMenu && openMenu !== menuId) {
                  setSubMenu(null);
                  setOpenMenu(menuId);
                }
              }}
              className={`px-2 py-1 rounded text-xs transition-colors whitespace-nowrap ${
                isOpen
                  ? 'bg-[#20B1C8]/20 text-[#20B1C8] font-medium'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {menuLabel}
            </button>

            {isOpen && (
              <div
                data-testid={`menu-dropdown-${menuId}`}
                className="absolute left-0 top-full mt-1 w-72 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] py-1 shadow-2xl z-50"
              >
                {/* 1. FILE / DOSYA */}
                {menuId === 'file' && (
                  <>
                    <MenuItem
                      icon={<FilePlus2 className="w-3.5 h-3.5" />}
                      label={L('Yeni Proje...', 'New Project...')}
                      shortcut="Alt+N"
                      testId="menu-file-new"
                      onClick={actions.onNewProject}
                    />
                    <MenuItem
                      icon={<FolderInput className="w-3.5 h-3.5" />}
                      label={L('Proje Aç...', 'Open Project...')}
                      shortcut="Ctrl+O"
                      testId="menu-file-open"
                      onClick={actions.onImportProjectFile}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Save className="w-3.5 h-3.5" />}
                      label={L('Kaydet', 'Save')}
                      shortcut="Ctrl+S"
                      testId="menu-file-save"
                      onClick={actions.onSaveProject}
                    />
                    <MenuItem
                      icon={<Save className="w-3.5 h-3.5" />}
                      label={L('Farklı Kaydet...', 'Save As...')}
                      shortcut="Ctrl+Shift+S"
                      testId="menu-file-save-as"
                      onClick={actions.onSaveProjectAs}
                    />
                    <MenuItem
                      icon={<HardDrive className="w-3.5 h-3.5" />}
                      label={L('Varsayılan Kayıt Klasörü...', 'Default Save Folder...')}
                      testId="menu-file-folder"
                      onClick={actions.onChooseSaveFolder}
                    />
                    <MenuItem
                      icon={<Copy className="w-3.5 h-3.5" />}
                      label={L('Geçerli Sayfanın Kopyasını Kaydet...', 'Save Current Sheet Copy As...')}
                      onClick={actions.onSaveSheetCopy}
                    />
                    <MenuItem
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                      label={L('Son Kayda Geri Dön (Revert)', 'Revert Project')}
                      onClick={actions.onRevertProject}
                    />
                    <Divider />
                    <SubMenuGroup
                      id="file-import"
                      icon={<FolderInput className="w-3.5 h-3.5" />}
                      label={L('İçe Aktar', 'Import')}
                    >
                      <MenuItem
                        label={L('Şematik Sayfası İçe Aktar (.hleda-sheet.json)...', 'Import Schematic Sheet (.hleda-sheet.json)...')}
                        onClick={actions.onImportSheetFile}
                      />
                      <Divider />
                      <MenuItem
                        label={L('Şablon: RC Alçak Geçiren Filtre', 'Template: RC Low-Pass Filter')}
                        onClick={() => actions.onLoadPreset('rc')}
                      />
                      <MenuItem
                        label={L('Şablon: RLC Rezonans Kartı', 'Template: RLC Resonance Board')}
                        onClick={() => actions.onLoadPreset('rlc')}
                      />
                      <MenuItem
                        label={L('Şablon: 50 MHz RF Filtre', 'Template: 50 MHz RF Filter')}
                        onClick={() => actions.onLoadPreset('rf50')}
                      />
                    </SubMenuGroup>
                    <SubMenuGroup
                      id="file-export"
                      icon={<Download className="w-3.5 h-3.5" />}
                      label={L('Dışa Aktar', 'Export')}
                    >
                      <MenuItem
                        label="SPICE Netlist (.cir)"
                        onClick={actions.onExportSpiceNetlist}
                      />
                      <MenuItem
                        label={L('Malzeme Listesi BOM (.csv)', 'Bill of Materials BOM (.csv)')}
                        onClick={actions.onExportBomCsv}
                      />
                      <MenuItem
                        label={L('Aktif Sayfa Vektör Çizim (.svg)', 'Active Sheet Vector Plot (.svg)')}
                        onClick={actions.onExportSvgPlot}
                      />
                      <MenuItem
                        label={L('Proje Dosyasının Kopyası (.hleda.json)', 'Copy of the Project File (.hleda.json)')}
                        onClick={actions.onExportProjectJson}
                      />
                    </SubMenuGroup>
                    <Divider />
                    <MenuItem
                      icon={<Sliders className="w-3.5 h-3.5" />}
                      label={L('Şematik Kurulumu...', 'Schematic Setup...')}
                      testId="menu-file-setup"
                      onClick={() => actions.onOpenDialog('schematic-setup')}
                    />
                    <Divider />
                    <MenuItem
                      icon={<FileSpreadsheet className="w-3.5 h-3.5" />}
                      label={L('Sayfa Ayarları (ISO 5457)...', 'Page Settings (ISO 5457)...')}
                      testId="menu-file-page-settings"
                      onClick={() => actions.onOpenDialog('page-settings')}
                    />
                    <MenuItem
                      icon={<Printer className="w-3.5 h-3.5" />}
                      label={L('Yazdır...', 'Print...')}
                      shortcut="Ctrl+P"
                      onClick={actions.onPrint}
                    />
                    <MenuItem
                      icon={<FileImage className="w-3.5 h-3.5" />}
                      label={L('Çizdir / Plot (SVG)...', 'Plot (SVG)...')}
                      onClick={actions.onExportSvgPlot}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Power className="w-3.5 h-3.5" />}
                      label={L('Seçimi / Aktif Aracı Kapat', 'Clear Selection / Close Tool')}
                      shortcut="Esc"
                      onClick={actions.onCloseSheetOrSelection}
                    />
                    <Divider />
                    <MenuItem
                      icon={<X className="w-3.5 h-3.5" />}
                      label={L('Projeyi Kapat', 'Close Project')}
                      testId="menu-file-close"
                      onClick={actions.onCloseProject}
                    />
                  </>
                )}

                {/* 2. EDIT / DÜZENLE */}
                {menuId === 'edit' && (
                  <>
                    <MenuItem
                      icon={<Undo2 className="w-3.5 h-3.5" />}
                      label={L('Geri Al', 'Undo')}
                      shortcut="Ctrl+Z"
                      disabled={!canUndo}
                      onClick={actions.onUndo}
                    />
                    <MenuItem
                      icon={<Redo2 className="w-3.5 h-3.5" />}
                      label={L('İleri Al', 'Redo')}
                      shortcut="Ctrl+Y"
                      disabled={!canRedo}
                      onClick={actions.onRedo}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Scissors className="w-3.5 h-3.5" />}
                      label={L('Kes', 'Cut')}
                      shortcut="Ctrl+X"
                      disabled={!hasSelection}
                      onClick={actions.onCut}
                    />
                    <MenuItem
                      icon={<Copy className="w-3.5 h-3.5" />}
                      label={L('Kopyala', 'Copy')}
                      shortcut="Ctrl+C"
                      disabled={!hasSelection}
                      onClick={actions.onCopy}
                    />
                    <MenuItem
                      icon={<FileText className="w-3.5 h-3.5" />}
                      label={L('Metin Olarak Kopyala', 'Copy as Text')}
                      shortcut="Ctrl+Shift+C"
                      onClick={actions.onCopyAsText}
                    />
                    <MenuItem
                      icon={<Clipboard className="w-3.5 h-3.5" />}
                      label={L('Yapıştır', 'Paste')}
                      shortcut="Ctrl+V"
                      disabled={!hasClipboard}
                      onClick={() => actions.onPaste(false)}
                    />
                    <MenuItem
                      icon={<Copy className="w-3.5 h-3.5" />}
                      label={L('Çoğalt', 'Duplicate')}
                      shortcut="Ctrl+D"
                      testId="menu-edit-duplicate"
                      onClick={actions.onDuplicate}
                    />
                    <MenuItem
                      icon={<ClipboardCheck className="w-3.5 h-3.5" />}
                      label={L('Özel Yapıştır (RefDes Koru)', 'Paste Special (Keep RefDes)')}
                      shortcut="Ctrl+Shift+V"
                      disabled={!hasClipboard}
                      onClick={() => actions.onPaste(true)}
                    />
                    <MenuItem
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                      label={L('Sil', 'Delete')}
                      shortcut="Delete"
                      disabled={!hasSelection}
                      onClick={actions.onDeleteSelected}
                    />
                    <Divider />
                    <MenuItem
                      icon={<CheckSquare className="w-3.5 h-3.5" />}
                      label={L('Tümünü Seç', 'Select All')}
                      shortcut="Ctrl+A"
                      onClick={actions.onSelectAll}
                    />
                    <MenuItem
                      icon={<Square className="w-3.5 h-3.5" />}
                      label={L('Seçimi Temizle', 'Unselect All')}
                      shortcut="Ctrl+Shift+A"
                      onClick={actions.onUnselectAll}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Search className="w-3.5 h-3.5" />}
                      label={L('Bul...', 'Find...')}
                      shortcut="Ctrl+F"
                      testId="menu-edit-find"
                      onClick={() => actions.onOpenDialog('find-replace', 'find')}
                    />
                    <MenuItem
                      icon={<Replace className="w-3.5 h-3.5" />}
                      label={L('Bul ve Değiştir...', 'Find and Replace...')}
                      shortcut="Ctrl+Alt+F"
                      testId="menu-edit-find-replace"
                      onClick={() => actions.onOpenDialog('find-replace', 'replace')}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Eraser className="w-3.5 h-3.5" />}
                      label={L('Etkileşimli Silme Aracı', 'Interactive Delete Tool')}
                      onClick={() => actions.onSelectTool('delete')}
                    />
                    <MenuItem
                      icon={<Type className="w-3.5 h-3.5" />}
                      label={L('Metin ve Grafik Özellikleri...', 'Edit Text & Graphics Properties...')}
                      onClick={() => actions.onOpenDialog('schematic-setup')}
                    />
                    <MenuItem
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      label={L('Sembolleri Değiştir...', 'Change Symbols...')}
                      disabled={!hasSelection}
                      onClick={() => actions.onOpenDialog('change-symbol')}
                    />
                    <MenuItem
                      icon={<Hash className="w-3.5 h-3.5" />}
                      label={L('Sayfa Numarasını Düzenle...', 'Edit Sheet Page Number...')}
                      onClick={() => actions.onOpenDialog('sheet-numbers')}
                    />
                    <SubMenuGroup
                      id="edit-attrs"
                      icon={<Sliders className="w-3.5 h-3.5" />}
                      label={L('Nitelikler', 'Attributes')}
                    >
                      <MenuItem
                        icon={<RotateCw className="w-3.5 h-3.5" />}
                        label={L('90° Döndür', 'Rotate 90°')}
                        shortcut="R"
                        disabled={!hasSelection}
                        onClick={actions.onRotateSelected}
                      />
                      <MenuItem
                        icon={<FlipHorizontal className="w-3.5 h-3.5" />}
                        label={L('Yatay Yansıt', 'Mirror Horizontal')}
                        shortcut="X"
                        disabled={!hasSelection}
                        onClick={actions.onMirrorSelected}
                      />
                      <MenuItem
                        icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                        label={L('Fiziksel ↔ Sim-Only Değiştir', 'Toggle Physical ↔ Sim-Only')}
                        disabled={!hasSelection}
                        onClick={actions.onToggleSelectedRole}
                      />
                    </SubMenuGroup>
                  </>
                )}

                {/* 3. VIEW / GÖRÜNÜM */}
                {menuId === 'view' && (
                  <>
                    <MenuItem
                      icon={<ZoomIn className="w-3.5 h-3.5" />}
                      label={L('Yakınlaştır', 'Zoom In')}
                      shortcut="+"
                      onClick={actions.onZoomIn}
                    />
                    <MenuItem
                      icon={<ZoomOut className="w-3.5 h-3.5" />}
                      label={L('Uzaklaştır', 'Zoom Out')}
                      shortcut="-"
                      onClick={actions.onZoomOut}
                    />
                    <MenuItem
                      icon={<Maximize2 className="w-3.5 h-3.5" />}
                      label={L('Sayfaya Sığdır', 'Zoom to Fit')}
                      shortcut="Home"
                      onClick={actions.onZoomFit}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Grid3X3 className="w-3.5 h-3.5" />}
                      label={
                        prefs.showGrid
                          ? L('Izgarayı Gizle', 'Hide Grid')
                          : L('Izgarayı Göster', 'Show Grid')
                      }
                      active={prefs.showGrid}
                      onClick={() => actions.onUpdatePrefs({ showGrid: !prefs.showGrid })}
                    />
                    <MenuItem
                      icon={<Crosshair className="w-3.5 h-3.5" />}
                      label={
                        prefs.showCrosshair
                          ? L('Kılavuz Eksenini Gizle', 'Hide Crosshair')
                          : L('Kılavuz Eksenini Göster', 'Show Crosshair')
                      }
                      active={prefs.showCrosshair}
                      onClick={() =>
                        actions.onUpdatePrefs({ showCrosshair: !prefs.showCrosshair })
                      }
                    />
                    <MenuItem
                      icon={<Tag className="w-3.5 h-3.5" />}
                      label={L('Ağ Adlarını Göster', 'Show Net Names')}
                      active={prefs.showNetNames !== false}
                      onClick={() => actions.onUpdatePrefs({ showNetNames: prefs.showNetNames === false })}
                    />
                    <SubMenuGroup
                      id="view-units"
                      icon={<Ruler className="w-3.5 h-3.5" />}
                      label={`${L('Birimler', 'Units')} (${prefs.unit})`}
                    >
                      {(['mm', 'mil', 'in'] as SchematicUnit[]).map((u) => (
                        <MenuItem
                          key={u}
                          label={unitLabel[u]}
                          active={prefs.unit === u}
                          onClick={() => actions.onUpdatePrefs({ unit: u })}
                        />
                      ))}
                    </SubMenuGroup>
                    <Divider />
                    {panels.map((p) => (
                      <MenuItem key={p.id} icon={p.icon} label={p.title} active={p.visible} onClick={() => onTogglePanel(p.id)} />
                    ))}
                    <Divider />
                    <MenuItem
                      icon={<PanelsTopLeft className="w-3.5 h-3.5" />}
                      label={L('Tüm Panelleri Gizle', 'Hide All Panels')}
                      shortcut="F4"
                      active={panelsHidden}
                      onClick={onToggleAllPanels}
                    />
                    <MenuItem
                      icon={<Maximize2 className="w-3.5 h-3.5" />}
                      label={L('Geniş Alan', 'Wide Area')}
                      shortcut="F11"
                      active={wideArea}
                      onClick={onToggleWideArea}
                    />
                    <MenuItem icon={<RotateCcw className="w-3.5 h-3.5" />} label={L('Standart Düzene Dön', 'Reset Layout')} onClick={onResetLayout} />
                    <Divider />
                    <MenuItem
                      icon={
                        isDark ? (
                          <Sun className="w-3.5 h-3.5" />
                        ) : (
                          <Moon className="w-3.5 h-3.5" />
                        )
                      }
                      label={
                        isDark
                          ? L('Açık Tema (Laboratuvar)', 'Light Theme (Lab)')
                          : L('Koyu Tema (Deep Navy)', 'Dark Theme (Deep Navy)')
                      }
                      onClick={actions.onToggleTheme}
                    />
                    {actions.onOpenThemeCustomizer && (
                      <MenuItem
                        icon={<Sliders className="w-3.5 h-3.5" />}
                        label={L('Tema ve Renk Stüdyosu...', 'Theme & Color Studio...')}
                        onClick={actions.onOpenThemeCustomizer}
                      />
                    )}
                  </>
                )}

                {/* 4. PLACE / YERLEŞTİR */}
                {menuId === 'place' && board && (
                  <>
                    <MenuItem icon={<Spline className="w-3.5 h-3.5" />} label={L('Yol Çiz', 'Route Track')} shortcut="X" testId="menu-board-route" onClick={() => actions.onBoardTool('route')} />
                    <MenuItem icon={<GitFork className="w-3.5 h-3.5" />} label={L('Diferansiyel Çift Çiz', 'Route Differential Pair')} shortcut="D" testId="menu-board-diff-route" onClick={() => actions.onBoardTool('diff-route')} />
                    <MenuItem icon={<CircleDot className="w-3.5 h-3.5" />} label={L('Via', 'Via')} shortcut="V" testId="menu-board-via" onClick={() => actions.onBoardTool('via')} />
                    <Divider />
                    <MenuItem icon={<Pentagon className="w-3.5 h-3.5" />} label={L('Bakır Bölge (Poligon) Çiz', 'Draw Copper Zone (Polygon)')} testId="menu-board-draw-zone" onClick={() => actions.onBoardTool('draw-zone')} />
                    <MenuItem icon={<SquareDashed className="w-3.5 h-3.5" />} label={L('Bölgeden Alan Çıkar', 'Cut Out of a Zone')} testId="menu-board-draw-cutout" onClick={() => actions.onBoardTool('draw-cutout')} />
                    <MenuItem icon={<XCircle className="w-3.5 h-3.5" />} label={L('Yasak Bölge Çiz (Keepout)', 'Draw Rule Area (Keepout)')} testId="menu-board-draw-rulearea" onClick={() => actions.onBoardTool('draw-rulearea')} />
                    <Divider />
                    <MenuItem icon={<Minus className="w-3.5 h-3.5" />} label={L('Çizgi', 'Line')} testId="menu-board-draw-line" onClick={() => actions.onBoardTool('draw-line')} />
                    <MenuItem icon={<Pentagon className="w-3.5 h-3.5" />} label={L('Poligon (Çizim)', 'Polygon (Drawing)')} testId="menu-board-draw-polygon" onClick={() => actions.onBoardTool('draw-polygon')} />
                    <MenuItem icon={<Square className="w-3.5 h-3.5" />} label={L('Dikdörtgen', 'Rectangle')} testId="menu-board-draw-rect" onClick={() => actions.onBoardTool('draw-rect')} />
                    <MenuItem icon={<Circle className="w-3.5 h-3.5" />} label={L('Daire', 'Circle')} testId="menu-board-draw-circle" onClick={() => actions.onBoardTool('draw-circle')} />
                    <MenuItem icon={<Type className="w-3.5 h-3.5" />} label={L('Metin', 'Text')} testId="menu-board-draw-text" onClick={() => actions.onBoardTool('draw-text')} />
                    <MenuItem icon={<Minus className="w-3.5 h-3.5" />} label={L('Ölçü', 'Dimension')} testId="menu-board-draw-dimension" onClick={() => actions.onBoardTool('draw-dimension')} />
                    <Divider />
                    <MenuItem icon={<Sliders className="w-3.5 h-3.5" />} label={L('Mesafe Ölç', 'Measure Distance')} testId="menu-board-measure" onClick={() => actions.onBoardTool('measure')} />
                  </>
                )}
                {menuId === 'place' && !board && (
                  <>
                    <MenuItem
                      icon={<Cpu className="w-3.5 h-3.5" />}
                      label={L('Sembol Yerleştir...', 'Place Symbols...')}
                      shortcut="A"
                      testId="menu-place-symbol"
                      onClick={() => actions.onOpenDialog('place-symbol')}
                    />
                    <MenuItem
                      icon={<Zap className="w-3.5 h-3.5" />}
                      label={L('Güç Sembolü Yerleştir (GND)', 'Place Power Symbol (GND)')}
                      shortcut="P"
                      onClick={actions.onPlacePowerSymbol}
                    />
                    <MenuItem
                      icon={<Spline className="w-3.5 h-3.5" />}
                      label={L('Kablo Çiz (Wire)', 'Draw Wires')}
                      shortcut="W"
                      onClick={() => actions.onSelectTool('wire')}
                    />
                    <MenuItem
                      icon={<GitFork className="w-3.5 h-3.5" />}
                      label={L('Veri Yolu Çiz (Bus)', 'Draw Buses')}
                      shortcut="B"
                      onClick={() => actions.onSelectTool('bus')}
                    />
                    <MenuItem
                      icon={<XCircle className="w-3.5 h-3.5" />}
                      label={L('Bağlantısız Bayrağı (No-Connect)', 'Place No-Connect Flag')}
                      shortcut="Q"
                      testId="menu-place-noconnect"
                      onClick={() => actions.onSelectTool('no-connect')}
                    />
                    <MenuItem
                      icon={<CircleDot className="w-3.5 h-3.5" />}
                      label={L('Bağlantı Noktası (Junction)', 'Place Junction')}
                      shortcut="J"
                      onClick={() => actions.onSelectTool('junction')}
                    />
                    <MenuItem
                      icon={<Tag className="w-3.5 h-3.5" />}
                      label={L('Ağ Etiketi Yerleştir (Net Label)', 'Place Net Label')}
                      shortcut="L"
                      onClick={() => actions.onSelectTool('net-label')}
                    />
                    <MenuItem
                      icon={<Globe className="w-3.5 h-3.5" />}
                      label={L('Küresel Etiket Yerleştir (Global)', 'Place Global Label')}
                      shortcut="Ctrl+L"
                      testId="menu-place-global-label"
                      onClick={() => actions.onSelectTool('global-label')}
                    />
                    <Divider />
                    <MenuItem
                      icon={<FolderKanban className="w-3.5 h-3.5" />}
                      label={L('Hiyerarşik Sayfa Bloğu Çiz', 'Draw Hierarchical Sheet Block')}
                      testId="menu-place-sheet-block"
                      onClick={() => actions.onSelectTool('sheet-block')}
                    />
                    <MenuItem
                      icon={<Layers className="w-3.5 h-3.5" />}
                      label={L('Yeni Şematik Sayfası Ekle', 'Add New Schematic Sheet')}
                      shortcut="S"
                      onClick={actions.onAddSheet}
                    />
                    <MenuItem
                      icon={<FolderInput className="w-3.5 h-3.5" />}
                      label={L('Sayfa İçe Aktar...', 'Import Sheet...')}
                      onClick={actions.onImportSheetFile}
                    />
                    <Divider />
                    <MenuItem
                      icon={<BoxSelect className="w-3.5 h-3.5" />}
                      label={L('Bölüm Çerçevesi (Section Frame)', 'Draw Section Grouping Frame')}
                      testId="menu-place-section-box"
                      onClick={() => actions.onSelectTool('section-box')}
                    />
                    <MenuItem
                      icon={<Pentagon className="w-3.5 h-3.5" />}
                      label={L('Serbest Blok Çiz', 'Draw Free Block')}
                      testId="menu-place-free-block"
                      onClick={() => actions.onSelectTool('free-block')}
                    />
                    <MenuItem
                      icon={<PenTool className="w-3.5 h-3.5" />}
                      label={L('Serbest Çizim (Ayırma)', 'Freehand Draw (Separator)')}
                      testId="menu-place-freehand"
                      onClick={() => actions.onSelectTool('freehand')}
                    />
                    <MenuItem
                      icon={<Type className="w-3.5 h-3.5" />}
                      label={L('Metin Ekle', 'Draw Text')}
                      shortcut="T"
                      onClick={() => actions.onSelectTool('text')}
                    />
                    <MenuItem
                      icon={<FileSpreadsheet className="w-3.5 h-3.5" />}
                      label={L('Metin Kutusu Ekle', 'Draw Text Box')}
                      onClick={() => actions.onSelectTool('textbox')}
                    />
                    <MenuItem
                      icon={<SquareDashed className="w-3.5 h-3.5" />}
                      label={L('Dikdörtgen Çiz', 'Draw Rectangle')}
                      onClick={() => actions.onSelectTool('rect')}
                    />
                    <MenuItem
                      icon={<Circle className="w-3.5 h-3.5" />}
                      label={L('Çember Çiz', 'Draw Circle')}
                      onClick={() => actions.onSelectTool('circle')}
                    />
                    <MenuItem
                      icon={<Minus className="w-3.5 h-3.5" />}
                      label={L('Çizgi Çiz', 'Draw Line')}
                      shortcut="I"
                      onClick={() => actions.onSelectTool('line')}
                    />
                  </>
                )}

                {/* 5. INSPECT / DENETLE */}
                {menuId === 'inspect' && (
                  <>
                    <MenuItem
                      icon={<ShieldCheck className="w-3.5 h-3.5" />}
                      label={L('Elektriksel Kural Kontrolü (ERC)', 'Electrical Rules Checker (ERC)')}
                      testId="menu-inspect-erc"
                      onClick={actions.onRunErc}
                    />
                    <MenuItem
                      icon={<Activity className="w-3.5 h-3.5" />}
                      label={L('SPICE Simülatörünü Çalıştır', 'Launch SPICE Simulator')}
                      onClick={actions.onRunSpice}
                    />
                    <MenuItem
                      icon={<Radio className="w-3.5 h-3.5" />}
                      label={L('RF Studio & Smith Analizi', 'Open RF Studio & Smith Chart')}
                      onClick={actions.onOpenRf}
                    />
                    <Divider />
                    <MenuItem
                      icon={<ListTree className="w-3.5 h-3.5" />}
                      label={L('Netlist ve Pin Bağlantılarını İncele', 'Inspect Netlist & Pin Connections')}
                      onClick={actions.onInspectNetlist}
                    />
                    <MenuItem
                      icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                      label={L('PCB Çapraz Sorgulama (Cross-Probe)', 'Cross-Probe to PCB')}
                      disabled={!hasSelection}
                      onClick={actions.onCrossProbePcb}
                    />
                  </>
                )}

                {/* 6. TOOLS / ARAÇLAR */}
                {menuId === 'tools' && (
                  <>
                    <MenuItem
                      icon={<CircuitBoard className="w-3.5 h-3.5" />}
                      label={L("Şematikten PCB'yi Güncelle (ECO)...", 'Update PCB from Schematic (ECO)...')}
                      shortcut="F8"
                      testId="menu-tools-eco"
                      onClick={actions.onUpdatePcbFromSchematic}
                    />
                    <MenuItem
                      icon={<CircuitBoard className="w-3.5 h-3.5" />}
                      label={L('PCB Editörüne Geç', 'Switch to PCB Editor')}
                      onClick={actions.onSwitchToPcb}
                    />
                    <MenuItem
                      icon={<BookOpen className="w-3.5 h-3.5" />}
                      label={L('Kütüphane Yöneticisine Geç', 'Switch to Library Manager')}
                      onClick={actions.onSwitchToLibrary}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Table2 className="w-3.5 h-3.5" />}
                      label={L('Sembol Alanlarını Düzenle...', 'Edit Symbol Fields...')}
                      testId="menu-tools-symbol-fields"
                      onClick={() => actions.onOpenDialog('symbol-fields')}
                    />
                    <MenuItem
                      icon={<ListOrdered className="w-3.5 h-3.5" />}
                      label={L('Şematiği Otomatik Numaralandır...', 'Annotate Schematic...')}
                      testId="menu-tools-annotate"
                      onClick={actions.onAnnotateSchematic}
                    />
                    <MenuItem
                      icon={<PackageCheck className="w-3.5 h-3.5" />}
                      label={L('Footprint Ata...', 'Assign Footprints...')}
                      onClick={() => actions.onOpenDialog('footprint-assign')}
                    />
                    <Divider />
                    <MenuItem
                      icon={<BomIcon className="w-3.5 h-3.5" />}
                      label={L('Malzeme Listesi (BOM) Oluştur...', 'Generate Bill of Materials...')}
                      onClick={actions.onOpenManufacturingBom}
                    />
                    <MenuItem
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      label={L("PCB'den Şematiği Güncelle...", 'Update Schematic from PCB...')}
                      onClick={actions.onBackAnnotateFromPcb}
                    />
                  </>
                )}

                {/* 7. PREFERENCES / TERCİHLER */}
                {menuId === 'preferences' && (
                  <>
                    <MenuItem
                      icon={<BookOpen className="w-3.5 h-3.5" />}
                      label={L('Sembol Kütüphanelerini Yönet...', 'Manage Symbol Libraries...')}
                      onClick={actions.onSwitchToLibrary}
                    />
                    <SubMenuGroup
                      id="pref-blocks"
                      icon={<Layers className="w-3.5 h-3.5" />}
                      label={L('Tasarım Blokları & Şablonlar', 'Design Templates & Presets')}
                    >
                      <MenuItem
                        label={L('RC Alçak Geçiren Filtre (1k/100n)', 'RC Low-Pass Filter (1k/100n)')}
                        onClick={() => actions.onLoadPreset('rc')}
                      />
                      <MenuItem
                        label={L('RLC Seri Rezonans Devresi', 'RLC Series Resonance Circuit')}
                        onClick={() => actions.onLoadPreset('rlc')}
                      />
                      <MenuItem
                        label={L('50 MHz 50Ω RF Alçak Geçiren', '50 MHz 50Ω RF Low-Pass Filter')}
                        onClick={() => actions.onLoadPreset('rf50')}
                      />
                    </SubMenuGroup>
                    <Divider />
                    <MenuItem
                      icon={<Settings className="w-3.5 h-3.5" />}
                      label={L('Tercihler...', 'Preferences...')}
                      shortcut="Ctrl+,"
                      testId="menu-pref-open"
                      onClick={() => actions.onOpenDialog('preferences')}
                    />
                    <Divider />
                    <SubMenuGroup
                      id="pref-lang"
                      icon={<Languages className="w-3.5 h-3.5" />}
                      label={`${t(lang, 'common.language')} (${lang.toUpperCase()})`}
                    >
                      {SUPPORTED_LANGUAGES.map((item) => (
                        <MenuItem
                          key={item.code}
                          label={item.nativeName}
                          active={lang === item.code}
                          testId={`menu-lang-${item.code}`}
                          onClick={() => onChangeLanguage(item.code)}
                        />
                      ))}
                    </SubMenuGroup>
                  </>
                )}

                {/* 8. HELP / YARDIM */}
                {menuId === 'help' && (
                  <>
                    {actions.onOpenUserGuide && (
                      <MenuItem
                        icon={<BookOpen className="w-3.5 h-3.5" />}
                        label={L('Kapsamlı Kullanıcı Kılavuzu (6 Dil)', 'Open Full User Guide (6 Languages)')}
                        testId="menu-help-user-guide"
                        onClick={actions.onOpenUserGuide}
                      />
                    )}
                    <MenuItem
                      icon={<HelpCircle className="w-3.5 h-3.5" />}
                      label={L('HendeseLab EDA Başlangıç Rehberi', 'HendeseLab EDA Quickstart Guide')}
                      onClick={() => actions.onOpenDialog('help')}
                    />
                    <MenuItem
                      icon={<Keyboard className="w-3.5 h-3.5" />}
                      label={L('Kısayol Tuşları Listesi...', 'List Hotkeys...')}
                      shortcut="Ctrl+F1"
                      testId="menu-help-hotkeys"
                      onClick={() => actions.onOpenDialog('hotkeys')}
                    />
                    <Divider />
                    <MenuItem
                      icon={<FileText className="w-3.5 h-3.5" />}
                      label={L('Sistem Mimarisi (ARCHITECTURE.md)', 'System Architecture (ARCHITECTURE.md)')}
                      onClick={actions.onDownloadArchitecture}
                    />
                    <Divider />
                    <MenuItem
                      icon={<Info className="w-3.5 h-3.5" />}
                      label={L('HendeseLab EDA Hakkında', 'About HendeseLab EDA')}
                      testId="menu-help-about"
                      onClick={() => actions.onOpenDialog('about')}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
};
