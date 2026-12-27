import React, { useMemo, useState } from 'react';
import {
  Cpu,
  CircuitBoard,
  ArrowRight,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  SlidersHorizontal,
  Layers,
  FolderOpen,
  Link2,
  BookOpen,
  LayoutGrid,
  Check,
  Network,
  Sparkles,
} from 'lucide-react';
import type {
  AcSimulationResult,
  EcoChange,
  ExtractedNet,
  ProjectGraph,
  RuleIssue,
  WorkspaceTab,
} from '../core/types';
import {
  DEFAULT_SHEET_ID,
  getItemSheetId,
  getProjectSheets,
  nmToMm,
} from '../core/library';
import { resolveFootprintDef } from '../core/edaRules';
import { getPcbAnalysis } from '../core/pcbAnalysis';
import { localizeText, pickLocale, t, type Language } from '../core/i18n';
import { HendeseLogo } from './HendeseLogo';
import { SchPcbLayeredArtwork } from './HomeWorkspace';

interface DesignStudioHubProps {
  lang: Language;
  project: ProjectGraph;
  nets: ExtractedNet[];
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  ecoChanges: EcoChange[];
  acResult: AcSimulationResult;
  onOpenSchematicSheet: (sheetId: string) => void;
  onAddSchematicSheet: () => void;
  onOpenPcb: (options?: { openImpedance?: boolean }) => void;
  onApplyEco: () => void;
  onLaunchModule: (tab: WorkspaceTab, options?: { openImpedance?: boolean }) => void;
  onAddNewProject?: () => void;
  onImportProject?: () => void;
  onOpenPrototypeGallery?: () => void;
}

type DocFilter = 'all' | 'sch' | 'pcb' | 'lib';

export const DesignStudioHub: React.FC<DesignStudioHubProps> = ({
  lang,
  project,
  nets,
  ercIssues,
  drcIssues,
  ecoChanges,
  onOpenSchematicSheet,
  onAddSchematicSheet,
  onOpenPcb,
  onApplyEco,
  onLaunchModule,
  onAddNewProject,
  onImportProject,
  onOpenPrototypeGallery,
}) => {
  const [docFilter, setDocFilter] = useState<DocFilter>('all');
  const sheets = useMemo(() => getProjectSheets(project), [project]);
  const primarySheet = sheets[0];

  const ercErrors = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErrors = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const physicalCount = project.components.filter((c) => c.role === 'physical').length;
  const unroutedCount = useMemo(
    () => getPcbAnalysis(project).ratsnest.filter((r) => !r.routed).length,
    [project]
  );

  // Live SVG mini-preview geometry for primary Schematic sheet
  const schPreview = useMemo(() => {
    const sid = primarySheet?.id ?? DEFAULT_SHEET_ID;
    const comps = project.components.filter(
      (c) => getItemSheetId(c, DEFAULT_SHEET_ID) === sid
    );
    const wires = project.wires.filter(
      (w) => getItemSheetId(w, DEFAULT_SHEET_ID) === sid
    );

    const xs: number[] = [];
    const ys: number[] = [];
    for (const c of comps) {
      xs.push(c.x - 2, c.x + 2);
      ys.push(c.y - 2, c.y + 2);
    }
    for (const w of wires) {
      for (const p of w.points) {
        xs.push(p.x);
        ys.push(p.y);
      }
    }
    if (xs.length === 0) {
      return { comps, wires, viewBox: '0 0 36 22' };
    }
    const minX = Math.min(...xs) - 2.5;
    const maxX = Math.max(...xs) + 2.5;
    const minY = Math.min(...ys) - 2.5;
    const maxY = Math.max(...ys) + 2.5;
    const w = Math.max(12, maxX - minX);
    const h = Math.max(8, maxY - minY);
    return { comps, wires, viewBox: `${minX} ${minY} ${w} ${h}` };
  }, [primarySheet, project.components, project.wires]);

  const pcbW = Math.max(10, nmToMm(project.pcb.widthNm));
  const pcbH = Math.max(10, nmToMm(project.pcb.heightNm));
  const pcbPad = Math.max(pcbW, pcbH) * 0.1;

  // Build real design document rows for the bottom table
  const designFiles = useMemo(() => {
    const rows: Array<{
      id: string;
      name: string;
      kind: 'sch' | 'pcb' | 'lib';
      typeLabel: string;
      projectLabel: string;
      meta: string;
      statusOk: boolean;
      statusText: string;
      onOpen: () => void;
    }> = [];

    sheets.forEach((sh, idx) => {
      rows.push({
        id: `sch-${sh.id}`,
        name: `${project.name}_${sh.name.replace(/\s+/g, '_')}.SchDoc`,
        kind: 'sch',
        typeLabel: 'SchDoc',
        projectLabel: project.name,
        meta: `${sh.size} · #${idx + 1}`,
        statusOk: ercErrors === 0,
        statusText: ercErrors === 0 ? t(lang, 'sch.ercClean') : `ERC: ${ercErrors}`,
        onOpen: () => onOpenSchematicSheet(sh.id),
      });
    });

    rows.push({
      id: `pcb-${project.uuid}`,
      name: `${project.name}.PcbDoc`,
      kind: 'pcb',
      typeLabel: 'PcbDoc',
      projectLabel: project.name,
      meta: `${project.pcb.stackup.layers}L · ${pcbW.toFixed(0)}×${pcbH.toFixed(0)}mm`,
      statusOk: drcErrors === 0,
      statusText: drcErrors === 0 ? t(lang, 'pcb.drcPass') : `DRC: ${drcErrors}`,
      onOpen: () => onOpenPcb(),
    });

    rows.push({
      id: `lib-${project.uuid}`,
      name: `HendeseLab_Integrated_Parts.IntLib`,
      kind: 'lib',
      typeLabel: 'IntLib',
      projectLabel: '—',
      meta: `${135 + Object.keys(project.pcb.customFootprints ?? {}).length} parts`,
      statusOk: true,
      statusText: pickLocale(lang, {
        tr: 'Güncel',
        en: 'Up to date',
        de: 'Aktuell',
        fr: 'À jour',
        es: 'Al día',
        it: 'Aggiornato',
      }),
      onOpen: () => onLaunchModule('library'),
    });

    if (docFilter === 'all') return rows;
    return rows.filter((r) => r.kind === docFilter);
  }, [
    sheets,
    project,
    ercErrors,
    drcErrors,
    pcbW,
    pcbH,
    lang,
    docFilter,
    onOpenSchematicSheet,
    onOpenPcb,
    onLaunchModule,
  ]);

  const heroTitleLeft = pickLocale(lang, {
    tr: 'Tasarım',
    en: 'Design',
    de: 'Design',
    fr: 'Centre',
    es: 'Centro de',
    it: 'Centro',
  });
  const heroTitleRight = pickLocale(lang, {
    tr: 'Merkezi',
    en: 'Center',
    de: 'Zentrum',
    fr: 'Conception',
    es: 'Diseño',
    it: 'Design',
  });
  const heroSub = pickLocale(lang, {
    tr: 'Şematik + PCB tasarımı için entegre tasarım ortamı',
    en: 'Integrated engineering environment for Schematic + PCB design',
    de: 'Integrierte Entwicklungsumgebung für Schaltplan- & PCB-Design',
    fr: 'Environnement intégré pour la conception Schéma + PCB',
    es: 'Entorno integrado para diseño de Esquemático + PCB',
    it: 'Ambiente integrato per progettazione Schema + PCB',
  });

  const flowTitle = pickLocale(lang, {
    tr: 'Tasarım Akışı',
    en: 'Design Workflow',
    de: 'Design-Ablauf',
    fr: 'Flux de conception',
    es: 'Flujo de diseño',
    it: 'Flusso di lavoro',
  });

  const flowSteps = [
    pickLocale(lang, {
      tr: 'Projeyi birlikte oluştur (SCH + PCB)',
      en: 'Create unified project (SCH + PCB)',
      de: 'Projekt gemeinsam anlegen (SCH + PCB)',
      fr: 'Créer le projet unifié (SCH + PCB)',
      es: 'Crear proyecto unificado (SCH + PCB)',
      it: 'Crea progetto unificato (SCH + PCB)',
    }),
    pickLocale(lang, {
      tr: 'Şematik (SchDoc) sayfasında tasarla',
      en: 'Capture schematic on .SchDoc sheets',
      de: 'Schaltplan in .SchDoc entwerfen',
      fr: 'Concevoir le schéma (.SchDoc)',
      es: 'Diseñar esquemático (.SchDoc)',
      it: 'Disegna lo schema (.SchDoc)',
    }),
    pickLocale(lang, {
      tr: 'PCB (PcbDoc) sayfasında yerleşim ve routing yap',
      en: 'Place components & route traces (.PcbDoc)',
      de: 'Platzieren & Routen auf .PcbDoc',
      fr: 'Placement et routage PCB (.PcbDoc)',
      es: 'Colocación y ruteo PCB (.PcbDoc)',
      it: 'Piazzamento e routing (.PcbDoc)',
    }),
    pickLocale(lang, {
      tr: 'Eşzamanlı güncelle, ECO ile senkronize et',
      en: 'Update & verify via live F8 ECO sync',
      de: 'Per F8 ECO live synchronisieren',
      fr: 'Synchroniser en direct via ECO F8',
      es: 'Sincronizar en vivo mediante ECO F8',
      it: 'Sincronizza in tempo reale con ECO F8',
    }),
  ];

  const syncedLabel = pickLocale(lang, {
    tr: 'Güncel ve Senkron',
    en: 'Synced',
    de: 'Synchron',
    fr: 'Synchronisé',
    es: 'Sincronizado',
    it: 'Sincronizzato',
  });

  const linkedBadge = pickLocale(lang, {
    tr: 'Bağlı',
    en: 'Linked',
    de: 'Verknüpft',
    fr: 'Lié',
    es: 'Enlazado',
    it: 'Collegato',
  });

  return (
    <div
      data-testid="design-studio-hub"
      className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <div className="max-w-[1340px] mx-auto px-5 py-4 space-y-4">
        {/* HERO BANNER — Matches Reference #3 (Tasarım Merkezi) */}
        <section className="rounded-2xl border border-[var(--border-hairline)] hl-hero-gradient p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4 min-w-0">
            <div className="flex items-center gap-3.5 shrink-0">
              <div
                className="w-13 h-13 rounded-2xl bg-[var(--bg-shell)] border flex items-center justify-center shrink-0"
                style={{
                  borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                }}
              >
                <HendeseLogo size={36} />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight leading-tight">
                  {heroTitleLeft}{' '}
                  <span style={{ color: 'var(--accent-gold)' }}>{heroTitleRight}</span>
                </h1>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">{heroSub}</p>
              </div>
            </div>

            <div className="hidden md:block w-px h-11 bg-[var(--border-hairline)] shrink-0" />

            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">
                {t(lang, 'home.activeWorkspace')}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <FolderOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
                <span
                  className="font-mono text-sm font-bold truncate"
                  style={{ color: 'var(--accent-cyan)' }}
                >
                  {project.name}
                </span>
              </div>
              <div className="flex items-center gap-2.5 mt-1 text-[11px] font-mono tabular-nums flex-wrap">
                <span style={{ color: 'var(--accent-gold)' }}>
                  {project.pcb.stackup.layers} {t(lang, 'home.layers')} PCB
                </span>
                <span className="text-[var(--text-muted)]">|</span>
                {ercErrors === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t(lang, 'sch.ercClean')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    ERC: {ercErrors}
                  </span>
                )}
                <span className="text-[var(--text-muted)]">|</span>
                {drcErrors === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t(lang, 'pcb.drcPass')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    DRC: {drcErrors}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {ecoChanges.length > 0 && (
              <button
                type="button"
                data-testid="hub-apply-eco-btn"
                onClick={onApplyEco}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent-gold)' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ECO ({ecoChanges.length})
              </button>
            )}
            {onAddNewProject && (
              <button
                type="button"
                onClick={onAddNewProject}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap"
                style={{
                  borderColor: 'rgba(var(--accent-primary-rgb), 0.6)',
                  backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus className="w-4 h-4" style={{ color: 'var(--accent-cyan)' }} />
                {t(lang, 'home.newProject')}
              </button>
            )}
            {onImportProject && (
              <button
                type="button"
                onClick={onImportProject}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)] transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4" style={{ color: 'var(--accent-gold)' }} />
                {t(lang, 'home.openProject')}
              </button>
            )}
            {onOpenPrototypeGallery && (
              <button
                type="button"
                data-testid="hub-open-prototypes-btn"
                onClick={onOpenPrototypeGallery}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
              >
                <LayoutGrid className="w-4 h-4" />
                {localizeText(lang, 'Prototipler', 'Prototypes')}
              </button>
            )}
            <button
              type="button"
              data-testid="hub-open-ai-btn"
              onClick={() => onLaunchModule('ai-studio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-cyan)' }}
            >
              <Sparkles className="w-4 h-4" />
              {t(lang, 'nav.aiStudioShort')}
            </button>
          </div>
        </section>

        {/* OVERVIEW STRIP: SCH + PCB Studio + 1->4 Workflow */}
        <section className="rounded-2xl border hl-card-primary bg-[var(--bg-panel)] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-3 flex justify-center">
            <SchPcbLayeredArtwork className="w-48 h-auto" />
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4" style={{ color: 'var(--accent-cyan)' }} />
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {t(lang, 'home.mod.hardware.title')}
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t(lang, 'home.mod.hardware.desc')}
            </p>
            <div className="flex items-center gap-2 flex-wrap pt-1 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--text-secondary)]">
                <Link2 className="w-3 h-3" style={{ color: 'var(--accent-cyan)' }} />
                {pickLocale(lang, {
                  tr: 'Bağlı Tasarım',
                  en: 'Linked Graph',
                  de: 'Verknüpft',
                  fr: 'Conception liée',
                  es: 'Diseño enlazado',
                  it: 'Progetto collegato',
                })}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--text-secondary)]">
                <RefreshCw className="w-3 h-3" style={{ color: 'var(--accent-cyan)' }} />
                ECO F8
              </span>
              {ecoChanges.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" />
                  {syncedLabel}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onApplyEco}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold"
                  style={{
                    borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                    backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                    color: 'var(--accent-gold)',
                  }}
                >
                  <RefreshCw className="w-3 h-3" />
                  ECO ({ecoChanges.length})
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 lg:border-l lg:border-[var(--border-subtle)] lg:pl-5 space-y-2">
            <div className="text-xs font-bold text-[var(--text-primary)]">{flowTitle}</div>
            <ol className="space-y-1.5">
              {flowSteps.map((step, i) => (
                <li key={i} className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
                  <span
                    className="w-5 h-5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums border"
                    style={
                      i === 0
                        ? {
                            backgroundColor: 'var(--accent-cyan)',
                            borderColor: 'var(--accent-cyan)',
                            color: '#07101C',
                          }
                        : {
                            backgroundColor: 'var(--bg-shell)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {i + 1}
                  </span>
                  <span className="leading-snug">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 3 CONNECTED WORKFLOW CARDS: Sheets/Overview <-> Schematic (SCH) <-> PCB */}
        <section className="grid grid-cols-1 xl:grid-cols-11 gap-3 items-stretch">
          {/* Card 1: Project Sheets & ECO Overview */}
          <div className="xl:col-span-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                    borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                    color: 'var(--accent-cyan)',
                  }}
                >
                  <LayoutGrid className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {t(lang, 'tree.schematicSheets')}
                  </h3>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                    {sheets.length} .SchDoc · {project.pcb.stackup.layers}L .PcbDoc
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)]/70 overflow-hidden">
                {sheets.map((sh, idx) => (
                  <button
                    key={sh.id}
                    type="button"
                    data-testid={`hub-open-sheet-${idx + 1}`}
                    onClick={() => onOpenSchematicSheet(sh.id)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[var(--bg-hover)]/60 transition-colors text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <FileSpreadsheet
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--accent-cyan)' }}
                      />
                      <span className="font-mono text-[var(--text-primary)] truncate">
                        {idx + 1}. {sh.name}.SchDoc
                      </span>
                    </span>
                    <span className="text-[10.5px] font-mono text-[var(--text-muted)] shrink-0">
                      {sh.size}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="hub-add-sheet-btn"
              onClick={onAddSchematicSheet}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-primary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.12)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'tree.addSheet').replace(/^\+\s*/, '')} (.SchDoc)
            </button>
          </div>

          {/* Bridge 1: <-> Linked */}
          <div className="hidden xl:flex xl:col-span-1 items-center justify-center">
            <div
              className="px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                color: 'var(--accent-gold)',
              }}
            >
              ↔ {linkedBadge}
            </div>
          </div>

          {/* Card 2: Schematic (.SchDoc) */}
          <div
            data-testid="hub-card-schematic"
            className="xl:col-span-3 rounded-2xl border hl-card-primary bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                      borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                      color: 'var(--accent-cyan)',
                    }}
                  >
                    <Cpu className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {t(lang, 'home.mod.hardware.openSch')} (SCH)
                    </h3>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      {physicalCount} {t(lang, 'home.parts')} · {nets.length} nets
                    </div>
                  </div>
                </div>
              </div>

              {/* Live SVG Schematic Preview */}
              <button
                type="button"
                onClick={() => onOpenSchematicSheet(primarySheet.id)}
                className="w-full h-32 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] overflow-hidden block"
              >
                <svg
                  viewBox={schPreview.viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  className="w-full h-full p-2.5"
                >
                  {schPreview.wires.map((w) => {
                    const d = w.points
                      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                      .join(' ');
                    return (
                      <path
                        key={w.uuid}
                        d={d}
                        fill="none"
                        stroke="var(--accent-cyan)"
                        strokeWidth={0.24}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}
                  {schPreview.comps.map((c) => {
                    const isPhys = c.role === 'physical';
                    return (
                      <g key={c.uuid} transform={`translate(${c.x}, ${c.y})`}>
                        <rect
                          x={-1.25}
                          y={-0.65}
                          width={2.5}
                          height={1.3}
                          rx={0.2}
                          fill={isPhys ? 'rgba(var(--accent-secondary-rgb), 0.18)' : 'rgba(var(--accent-primary-rgb), 0.16)'}
                          stroke={isPhys ? 'var(--accent-gold)' : 'var(--accent-cyan)'}
                          strokeWidth={0.18}
                        />
                        <text
                          x={0}
                          y={0.28}
                          textAnchor="middle"
                          fontSize={0.78}
                          fontFamily="JetBrains Mono, monospace"
                          fill="var(--text-primary)"
                        >
                          {c.refdes}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </button>

              <ul className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
                  <span>ISO 5457 multi-sheet (.SchDoc)</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
                  <span>ERC-001..018 &amp; selective wire delete</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              data-testid="hub-launch-schematic-btn"
              onClick={() => onOpenSchematicSheet(primarySheet.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-cyan)' }}
            >
              <Cpu className="w-3.5 h-3.5" />
              {pickLocale(lang, {
                tr: 'Şematik Sayfasını Aç',
                en: 'Open Schematic Page',
                de: 'Schaltplan öffnen',
                fr: 'Ouvrir le schéma',
                es: 'Abrir Esquemático',
                it: 'Apri Schema',
              })}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Bridge 2: ECO / Sync */}
          <div className="hidden xl:flex xl:col-span-1 items-center justify-center">
            <button
              type="button"
              onClick={ecoChanges.length > 0 ? onApplyEco : undefined}
              className="px-2 py-1 rounded-lg border text-[10.5px] font-semibold whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                color: 'var(--accent-gold)',
              }}
            >
              ECO / F8
            </button>
          </div>

          {/* Card 3: PCB (.PcbDoc) */}
          <div
            data-testid="hub-card-pcb"
            className="xl:col-span-3 rounded-2xl border hl-card-secondary bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                      borderColor: 'rgba(var(--accent-secondary-rgb), 0.4)',
                      color: 'var(--accent-gold)',
                    }}
                  >
                    <CircuitBoard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      PCB (.PcbDoc)
                    </h3>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      {pcbW.toFixed(0)}×{pcbH.toFixed(0)}mm · {project.pcb.tracks.length} tracks
                    </div>
                  </div>
                </div>
              </div>

              {/* Live SVG PCB Mini-Preview */}
              <button
                type="button"
                onClick={() => onOpenPcb()}
                className="w-full h-32 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] overflow-hidden block"
              >
                <svg
                  viewBox={`${-pcbPad} ${-pcbPad} ${pcbW + pcbPad * 2} ${pcbH + pcbPad * 2}`}
                  preserveAspectRatio="xMidYMid meet"
                  className="w-full h-full p-2.5"
                >
                  <rect
                    x={0}
                    y={0}
                    width={pcbW}
                    height={pcbH}
                    rx={1}
                    fill="#0d261c"
                    stroke="var(--accent-gold)"
                    strokeWidth={0.45}
                  />
                  {project.pcb.tracks.map((tr) => {
                    const d = tr.points
                      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${nmToMm(p.xNm)} ${nmToMm(p.yNm)}`)
                      .join(' ');
                    const strokeColor =
                      tr.layer === 'F.Cu'
                        ? 'var(--accent-gold)'
                        : tr.layer === 'B.Cu'
                        ? 'var(--accent-cyan)'
                        : '#A78BFA';
                    return (
                      <path
                        key={tr.uuid}
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={Math.max(0.35, nmToMm(tr.widthNm))}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.92}
                      />
                    );
                  })}
                  {project.pcb.vias.map((v) => (
                    <circle
                      key={v.uuid}
                      cx={nmToMm(v.xNm)}
                      cy={nmToMm(v.yNm)}
                      r={Math.max(0.45, nmToMm(v.diameterNm) / 2)}
                      fill="#94A3B8"
                      stroke="#0B121F"
                      strokeWidth={0.2}
                    />
                  ))}
                  {project.pcb.footprints.map((fp) => {
                    const def = resolveFootprintDef(fp.footprintId, project.pcb.customFootprints);
                    const fx = nmToMm(fp.xNm);
                    const fy = nmToMm(fp.yNm);
                    return (
                      <g key={fp.uuid} transform={`translate(${fx}, ${fy}) rotate(${fp.rotation})`}>
                        <rect
                          x={-def.courtyardW / 2}
                          y={-def.courtyardH / 2}
                          width={def.courtyardW}
                          height={def.courtyardH}
                          fill="#1e293b99"
                          stroke="#94A3B8"
                          strokeWidth={0.18}
                        />
                        {def.pads.map((pad, i) => (
                          <rect
                            key={i}
                            x={pad.xMm - pad.widthMm / 2}
                            y={pad.yMm - pad.heightMm / 2}
                            width={pad.widthMm}
                            height={pad.heightMm}
                            fill="#FBBF24"
                          />
                        ))}
                      </g>
                    );
                  })}
                </svg>
              </button>

              <ul className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-gold)' }} />
                  <span>DXF outline, 2/4/6/8L &amp; diff-pair</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-gold)' }} />
                  <span>DRC-001..018 &amp; 3D board view</span>
                </li>
              </ul>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPcb({ openImpedance: true })}
                title={t(lang, 'home.mod.imp.title')}
                className="p-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[var(--accent-gold)] hover:border-[var(--accent-gold)] transition-colors shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="hub-launch-pcb-btn"
                onClick={() => onOpenPcb()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent-gold)' }}
              >
                <CircuitBoard className="w-3.5 h-3.5" />
                {pickLocale(lang, {
                  tr: 'PCB Sayfasını Aç',
                  en: 'Open PCB Page',
                  de: 'PCB-Seite öffnen',
                  fr: 'Ouvrir le PCB',
                  es: 'Abrir PCB',
                  it: 'Apri PCB',
                })}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* BOTTOM SPLIT: Recent Design Files Table (7 cols) + Project Status KPIs (5 cols) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left: Design Documents Table */}
          <div className="lg:col-span-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4" style={{ color: 'var(--accent-gold)' }} />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  {pickLocale(lang, {
                    tr: 'Tasarım Dosyaları',
                    en: 'Design Documents',
                    de: 'Design-Dokumente',
                    fr: 'Documents de conception',
                    es: 'Documentos de diseño',
                    it: 'Documenti di progetto',
                  })}
                </h3>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: pickLocale(lang, { tr: 'Tümü', en: 'All', de: 'Alle', fr: 'Tous', es: 'Todos', it: 'Tutti' }) },
                    { id: 'sch', label: 'SchDoc' },
                    { id: 'pcb', label: 'PcbDoc' },
                    { id: 'lib', label: 'IntLib' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDocFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      docFilter === f.id
                        ? 'text-[#07101C] font-semibold'
                        : 'bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    style={
                      docFilter === f.id ? { backgroundColor: 'var(--accent-cyan)' } : undefined
                    }
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Document</th>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Spec</th>
                    <th className="px-3 py-2 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {designFiles.map((file) => (
                    <tr
                      key={file.id}
                      onClick={file.onOpen}
                      className="hover:bg-[var(--bg-hover)]/50 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono text-[var(--text-primary)]">
                        <span className="inline-flex items-center gap-2">
                          {file.kind === 'sch' ? (
                            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
                          ) : file.kind === 'pcb' ? (
                            <CircuitBoard className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-gold)' }} />
                          ) : (
                            <BookOpen className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
                          )}
                          <span className="truncate max-w-[260px]">{file.name}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded border"
                          style={{
                            borderColor:
                              file.kind === 'pcb'
                                ? 'rgba(var(--accent-secondary-rgb), 0.45)'
                                : 'rgba(var(--accent-primary-rgb), 0.45)',
                            color:
                              file.kind === 'pcb' ? 'var(--accent-gold)' : 'var(--accent-cyan)',
                          }}
                        >
                          {file.typeLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {file.meta}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            file.statusOk ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {file.statusOk ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          {file.statusText}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Project Status KPI Cards */}
          <div className="lg:col-span-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4" style={{ color: 'var(--accent-gold)' }} />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  {pickLocale(lang, {
                    tr: 'Proje Durumu',
                    en: 'Project Status',
                    de: 'Projektstatus',
                    fr: 'État du projet',
                    es: 'Estado del proyecto',
                    it: 'Stato del progetto',
                  })}
                </h3>
              </div>
              <span
                className="font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border truncate max-w-[190px]"
                style={{
                  borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                  color: 'var(--accent-cyan)',
                }}
              >
                {project.name}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                  <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-cyan)' }} />
                  <span className="capitalize">{t(lang, 'home.layers')}</span>
                </div>
                <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1">
                  {project.pcb.stackup.layers}L
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                  <Cpu className="w-3.5 h-3.5" style={{ color: 'var(--accent-gold)' }} />
                  <span className="capitalize">{t(lang, 'home.parts')}</span>
                </div>
                <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1">
                  {physicalCount}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                  <Network className="w-3.5 h-3.5" style={{ color: 'var(--accent-cyan)' }} />
                  <span>
                    {pickLocale(lang, {
                      tr: 'Ağlar',
                      en: 'Nets',
                      de: 'Netze',
                      fr: 'Réseaux',
                      es: 'Redes',
                      it: 'Reti',
                    })}
                  </span>
                </div>
                <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1">
                  {nets.length}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2.5 flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">ERC</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold ${
                    ercErrors === 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {ercErrors === 0 ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {ercErrors === 0 ? t(lang, 'sch.ercClean') : `${ercErrors}`}
                </span>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3 py-2.5 flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">DRC</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold ${
                    drcErrors === 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {drcErrors === 0 ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {drcErrors === 0 ? t(lang, 'pcb.drcPass') : `${drcErrors}`}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                <span className="text-[var(--text-secondary)] truncate">
                  SCH ↔ PCB · {unroutedCount} ratsnest
                </span>
              </div>
              {ecoChanges.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {syncedLabel}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onApplyEco}
                  className="px-2.5 py-1 rounded-lg text-[#07101C] text-[11px] font-bold shrink-0"
                  style={{ backgroundColor: 'var(--accent-gold)' }}
                >
                  ECO ({ecoChanges.length})
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
