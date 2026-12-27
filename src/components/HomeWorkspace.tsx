import React, { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  CircuitBoard,
  Activity,
  Radio,
  Factory,
  BookOpen,
  SlidersHorizontal,
  FolderOpen,
  Plus,
  Layers,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  X,
  FileSpreadsheet,
  LayoutGrid,
  Pin,
  ChevronRight,
  Clock,
  HelpCircle,
  Palette,
  Sparkles,
} from 'lucide-react';
import type { ProjectGraph, RuleIssue, WorkspaceTab } from '../core/types';
import type { PrototypeId } from '../core/circuitPrototypes';
import { getProjectSheets } from '../core/library';
import { localizeText, pickLocale, t, type Language } from '../core/i18n';
import { HendeseLogo } from './HendeseLogo';

interface HomeWorkspaceProps {
  lang: Language;
  projects: ProjectGraph[];
  activeProject: ProjectGraph;
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  onSwitchProject: (projectId: string) => void;
  onCloseProject: (projectId: string) => void;
  onAddTemplateProject: (kind: PrototypeId | 'blank', openTab?: 'pcb' | 'schematic') => void;
  onImportProjectFile: () => void;
  onLaunchModule: (tab: WorkspaceTab, options?: { openImpedance?: boolean }) => void;
  onOpenThemeCustomizer?: () => void;
  onOpenPrototypeGallery?: () => void;
}

const PINNED_STORAGE_KEY = 'hendeselab_pinned_projects_v1';

function loadPinnedIds(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Layered Schematic + PCB vector artwork synced with active theme CSS variables */
export const SchPcbLayeredArtwork: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 210 132"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="hlSchCardBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="var(--accent-cyan)" stopOpacity="0.22" />
        <stop offset="100%" stopColor="var(--bg-shell)" stopOpacity="0.9" />
      </linearGradient>
      <linearGradient id="hlPcbCardBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="var(--accent-gold)" stopOpacity="0.24" />
        <stop offset="100%" stopColor="var(--bg-shell)" stopOpacity="0.92" />
      </linearGradient>
    </defs>

    {/* Ambient base glow */}
    <ellipse cx="105" cy="118" rx="82" ry="9" fill="var(--accent-cyan)" opacity="0.16" />

    {/* Back tilted Schematic Sheet */}
    <g transform="translate(14, 10) skewY(-7)">
      <rect
        x="0"
        y="12"
        width="102"
        height="86"
        rx="8"
        fill="url(#hlSchCardBg)"
        stroke="var(--accent-cyan)"
        strokeWidth="1.6"
      />
      {/* Grid dots */}
      <circle cx="16" cy="28" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      <circle cx="34" cy="28" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      <circle cx="52" cy="28" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      <circle cx="70" cy="28" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      <circle cx="16" cy="82" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      <circle cx="34" cy="82" r="1" fill="var(--accent-cyan)" opacity="0.45" />
      {/* Op-amp schematic triangle */}
      <path
        d="M36 42 L68 56 L36 70 Z"
        fill="var(--accent-cyan)"
        fillOpacity="0.14"
        stroke="var(--accent-cyan)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <line x1="16" y1="49" x2="36" y2="49" stroke="var(--accent-cyan)" strokeWidth="1.5" />
      <line x1="16" y1="63" x2="36" y2="63" stroke="var(--accent-cyan)" strokeWidth="1.5" />
      <line x1="68" y1="56" x2="88" y2="56" stroke="var(--accent-cyan)" strokeWidth="1.5" />
      {/* + / - markers */}
      <line x1="41" y1="49" x2="46" y2="49" stroke="var(--accent-cyan)" strokeWidth="1.2" />
      <line x1="43.5" y1="46.5" x2="43.5" y2="51.5" stroke="var(--accent-cyan)" strokeWidth="1.2" />
      <line x1="41" y1="63" x2="46" y2="63" stroke="var(--accent-cyan)" strokeWidth="1.2" />
      {/* Feedback loop */}
      <path
        d="M28 63 V32 H76 V56"
        stroke="var(--accent-cyan)"
        strokeWidth="1.2"
        strokeDasharray="3 2"
        opacity="0.75"
      />
      <circle cx="28" cy="63" r="2.2" fill="var(--accent-cyan)" />
      <circle cx="76" cy="56" r="2.2" fill="var(--accent-cyan)" />
    </g>

    {/* Front tilted PCB Card */}
    <g transform="translate(86, 22) skewY(-7)">
      <rect
        x="0"
        y="14"
        width="106"
        height="84"
        rx="8"
        fill="url(#hlPcbCardBg)"
        stroke="var(--accent-gold)"
        strokeWidth="1.6"
      />
      {/* Copper traces */}
      <path
        d="M14 32 H34 L44 42 H74 L84 32 H94"
        stroke="var(--accent-gold)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 54 H30 L40 64 H66 L76 54 H92"
        stroke="var(--accent-cyan)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 78 H48 L58 68 H88"
        stroke="var(--accent-gold)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
      {/* Central QFN IC footprint */}
      <rect
        x="42"
        y="40"
        width="24"
        height="24"
        rx="3"
        fill="var(--bg-shell)"
        stroke="var(--accent-gold)"
        strokeWidth="1.5"
      />
      <rect x="48" y="46" width="12" height="12" rx="1.5" fill="var(--accent-gold)" opacity="0.28" />
      {/* Vias & Pads */}
      <circle cx="14" cy="32" r="3" fill="var(--bg-shell)" stroke="var(--accent-gold)" strokeWidth="1.5" />
      <circle cx="94" cy="32" r="3" fill="var(--bg-shell)" stroke="var(--accent-gold)" strokeWidth="1.5" />
      <circle cx="14" cy="54" r="2.8" fill="var(--bg-shell)" stroke="var(--accent-cyan)" strokeWidth="1.5" />
      <circle cx="92" cy="54" r="2.8" fill="var(--bg-shell)" stroke="var(--accent-cyan)" strokeWidth="1.5" />
      <circle cx="20" cy="78" r="2.8" fill="var(--bg-shell)" stroke="var(--accent-gold)" strokeWidth="1.5" />
      <circle cx="88" cy="68" r="2.8" fill="var(--bg-shell)" stroke="var(--accent-gold)" strokeWidth="1.5" />
    </g>
  </svg>
);

export const HomeWorkspace: React.FC<HomeWorkspaceProps> = ({
  lang,
  projects,
  activeProject,
  ercIssues,
  drcIssues,
  onSwitchProject,
  onCloseProject,
  onAddTemplateProject,
  onImportProjectFile,
  onLaunchModule,
  onOpenThemeCustomizer,
  onOpenPrototypeGallery,
}) => {
  const [projectFilter, setProjectFilter] = useState<'recent' | 'pinned' | 'all'>('recent');
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadPinnedIds());

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(pinnedIds));
    } catch {
      // ignore storage errors
    }
  }, [pinnedIds]);

  const togglePin = (projectId: string) => {
    setPinnedIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const ercErr = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErr = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const activeSheets = getProjectSheets(activeProject);
  const physicalCount = activeProject.components.filter((c) => c.role === 'physical').length;

  const visibleProjects = useMemo(() => {
    if (projectFilter === 'pinned') {
      const pinned = projects.filter((p) => pinnedIds.includes(p.uuid));
      return pinned.length > 0 ? pinned : [];
    }
    return projects;
  }, [projects, projectFilter, pinnedIds]);

  const noPinnedLabel = pickLocale(lang, {
    tr: 'Henüz sabitlenmiş proje yok. Kartın sağ üstündeki raptiye simgesiyle projeleri sabitleyebilirsiniz.',
    en: 'No pinned projects yet. Click the pin icon on any project card to pin it here.',
    de: 'Noch keine angehefteten Projekte. Klicken Sie auf das Pin-Symbol einer Projektkarte.',
    fr: 'Aucun projet épinglé. Cliquez sur l’icône d’épingle d’une carte projet.',
    es: 'No hay proyectos fijados. Haga clic en el icono de chincheta en cualquier proyecto.',
    it: 'Nessun progetto fissato. Fai clic sull’icona puntina su qualsiasi scheda progetto.',
  });

  const openAnalysisHubLabel = pickLocale(lang, {
    tr: 'Analiz Merkezi',
    en: 'Analysis Hub',
    de: 'Analyse-Zentrum',
    fr: 'Centre d’analyse',
    es: 'Centro de Análisis',
    it: 'Centro Analisi',
  });

  const openGuideLabel = t(lang, 'nav.guide');
  const customizeThemeLabel = t(lang, 'nav.themeSettings');

  return (
    <div
      data-testid="home-workspace"
      className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <div className="max-w-[1340px] mx-auto px-5 py-3 space-y-3">
        {/* HERO BANNER — Matches Reference #2 (Ana Giriş) */}
        <section className="rounded-2xl border border-[var(--border-hairline)] hl-hero-gradient px-5 py-4 relative overflow-hidden">
          {/* Subtle circuit lines backdrop on right */}
          <svg
            aria-hidden="true"
            viewBox="0 0 360 120"
            className="hidden lg:block absolute right-0 top-0 h-full w-96 opacity-20 pointer-events-none"
          >
            <path
              d="M40 20 H140 L165 45 H270 M70 65 H180 L210 95 H330 M120 105 H225 L255 75 H345"
              stroke="var(--accent-cyan)"
              strokeWidth="1.5"
              fill="none"
            />
            <circle cx="140" cy="20" r="3.5" fill="var(--accent-cyan)" />
            <circle cx="270" cy="45" r="3.5" fill="var(--accent-gold)" />
            <circle cx="180" cy="65" r="3.5" fill="var(--accent-cyan)" />
            <circle cx="330" cy="95" r="3.5" fill="var(--accent-gold)" />
          </svg>

          <div className="relative grid grid-cols-1 xl:grid-cols-12 xl:items-center gap-4">
            <div className="xl:col-span-7 flex flex-col md:flex-row md:items-center gap-4 min-w-0">
              {/* Brand identity */}
              <div className="flex items-center gap-3.5 shrink-0">
                <div
                  className="w-14 h-14 rounded-2xl bg-[var(--bg-shell)] border flex items-center justify-center shrink-0"
                  style={{
                    borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                    boxShadow: '0 0 24px -8px rgba(var(--accent-primary-rgb), 0.45)',
                  }}
                >
                  <HendeseLogo size={40} />
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight whitespace-nowrap">
                    HendeseLab{' '}
                    <span style={{ color: 'var(--accent-gold)' }}>EDA</span>
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-[260px]">
                    {t(lang, 'home.subtitle')}
                  </p>
                </div>
              </div>

              <div className="hidden md:block w-px h-12 bg-[var(--border-hairline)] shrink-0" />

              {/* Active Workspace Summary */}
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t(lang, 'home.activeWorkspace')}
                </div>
                <div className="flex items-center gap-2 mt-0.5 min-w-0">
                  <FolderOpen
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--accent-cyan)' }}
                  />
                  <span
                    className="font-mono text-sm font-bold truncate"
                    style={{ color: 'var(--accent-cyan)' }}
                    title={activeProject.name}
                  >
                    {activeProject.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-mono tabular-nums flex-wrap">
                  <span
                    className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)]/80 border border-[var(--border-subtle)] whitespace-nowrap"
                    style={{ color: 'var(--accent-gold)' }}
                  >
                    {activeProject.pcb.stackup.layers} {t(lang, 'home.layers')} PCB
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--bg-shell)]/80 border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap">
                    {activeSheets.length} {t(lang, 'home.sheets')} · {physicalCount}{' '}
                    {t(lang, 'home.parts')}
                  </span>
                  {ercErr === 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3" />
                      {t(lang, 'sch.ercClean')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 whitespace-nowrap">
                      <AlertTriangle className="w-3 h-3" />
                      ERC: {ercErr}
                    </span>
                  )}
                  {drcErr === 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3" />
                      {t(lang, 'pcb.drcPass')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 whitespace-nowrap">
                      <AlertTriangle className="w-3 h-3" />
                      DRC: {drcErr}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Hero Primary Actions */}
            <div className="xl:col-span-5 flex items-center xl:justify-end gap-2 flex-wrap">
              <button
                type="button"
                data-testid="home-new-project-btn"
                onClick={() => onAddTemplateProject('blank')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap hover:brightness-110"
                style={{
                  borderColor: 'rgba(var(--accent-primary-rgb), 0.65)',
                  backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
                {t(lang, 'home.newProject')}
              </button>
              <button
                type="button"
                onClick={onImportProjectFile}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/85 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)] transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-gold)' }} />
                {t(lang, 'home.openProject')}
              </button>
              {onOpenPrototypeGallery && (
                <button
                  type="button"
                  data-testid="home-open-prototypes-btn"
                  onClick={onOpenPrototypeGallery}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
                >
                  <LayoutGrid className="w-4 h-4 shrink-0" />
                  {localizeText(lang, 'Hazır Prototipler', 'Ready Prototypes')}
                </button>
              )}
              <button
                type="button"
                data-testid="home-open-ai-btn"
                onClick={() => onLaunchModule('ai-studio')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent-cyan)' }}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                {t(lang, 'nav.aiStudioShort')}
              </button>
            </div>
          </div>
        </section>

        {/* BAND 1: TASARIM MODÜLLERİ (Framed Primary Suite) */}
        <section className="rounded-2xl border hl-card-primary bg-[var(--bg-panel)] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Layers className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {t(lang, 'home.modulesTitle')}
              </h2>
              <span className="text-[var(--border-hairline)]">|</span>
              <span className="text-xs text-[var(--text-secondary)]">
                {t(lang, 'home.modulesHint')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onOpenThemeCustomizer && (
                <button
                  type="button"
                  data-testid="home-open-theme-btn"
                  onClick={onOpenThemeCustomizer}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent-cyan)' }} />
                  {customizeThemeLabel}
                </button>
              )}
              <button
                type="button"
                data-testid="home-open-guide-btn"
                onClick={() => onLaunchModule('guide')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-gold)] transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" style={{ color: 'var(--accent-gold)' }} />
                {openGuideLabel}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Featured SCH + PCB Unified Studio Card */}
            <div
              data-testid="module-card-hardware"
              className="lg:col-span-6 rounded-xl border bg-[var(--bg-shell)]/80 p-3.5 flex flex-col sm:flex-row items-center gap-3.5 transition-all"
              style={{
                borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
              }}
            >
              {/* Layered Schematic + PCB Graphic */}
              <div className="w-32 sm:w-36 shrink-0">
                <SchPcbLayeredArtwork className="w-full h-auto" />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center border"
                      style={{
                        backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                        borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                        color: 'var(--accent-cyan)',
                      }}
                    >
                      <Cpu className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-bold text-[var(--text-muted)]">+</span>
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center border"
                      style={{
                        backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                        borderColor: 'rgba(var(--accent-secondary-rgb), 0.4)',
                        color: 'var(--accent-gold)',
                      }}
                    >
                      <CircuitBoard className="w-4 h-4" />
                    </span>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {t(lang, 'home.mod.hardware.title')}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {t(lang, 'home.mod.hardware.desc')}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    data-testid="launch-design-hub-btn"
                    onClick={() => onLaunchModule('design-hub')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#07101C] text-[11.5px] font-bold hover:brightness-110 transition-all whitespace-nowrap"
                    style={{ backgroundColor: 'var(--accent-cyan)' }}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    {t(lang, 'home.mod.hardware.openHub')}
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="launch-schematic-btn"
                    onClick={() => onLaunchModule('schematic')}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors whitespace-nowrap hover:brightness-110"
                    style={{
                      borderColor: 'rgba(var(--accent-primary-rgb), 0.5)',
                      backgroundColor: 'rgba(var(--accent-primary-rgb), 0.1)',
                      color: 'var(--accent-cyan)',
                    }}
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    {t(lang, 'home.mod.hardware.openSch')}
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid="launch-pcb-btn"
                    onClick={() => onLaunchModule('pcb')}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors whitespace-nowrap hover:brightness-110"
                    style={{
                      borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                      backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.1)',
                      color: 'var(--accent-gold)',
                    }}
                  >
                    <CircuitBoard className="w-3.5 h-3.5" />
                    {t(lang, 'home.mod.hardware.openPcb')}
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Library Module Card */}
            <button
              type="button"
              data-testid="module-card-lib"
              onClick={() => onLaunchModule('library')}
              className="lg:col-span-3 text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/70 p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent-cyan)] hover:bg-[var(--bg-panel-elevated)]/60 transition-all group"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/35 text-indigo-400 flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)] transition-colors">
                      {t(lang, 'home.mod.lib.title')}
                    </h3>
                    <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">
                      135+ · DigiKey · Mouser · JLCPCB
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed min-h-[2.75rem]">
                  {t(lang, 'home.mod.lib.desc')}
                </p>
              </div>
              <div
                className="flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)] text-xs font-semibold"
                style={{ color: 'var(--accent-cyan)' }}
              >
                <span>{t(lang, 'home.mod.lib.cta')}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>

            {/* Manufacturing Module Card */}
            <button
              type="button"
              data-testid="module-card-fab"
              onClick={() => onLaunchModule('manufacturing')}
              className="lg:col-span-3 text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/70 p-4 flex flex-col justify-between gap-3 hover:border-emerald-400/80 hover:bg-[var(--bg-panel-elevated)]/60 transition-all group"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 flex items-center justify-center shrink-0">
                    <Factory className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-emerald-400 transition-colors">
                      {t(lang, 'home.mod.fab.title')}
                    </h3>
                    <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">
                      RS-274X · Excellon · BOM · CPL
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed min-h-[2.75rem]">
                  {t(lang, 'home.mod.fab.desc')}
                </p>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)] text-xs font-semibold text-emerald-400">
                <span>{t(lang, 'home.mod.fab.cta')}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          </div>
        </section>

        {/* BAND 2: ANALİZ VE SİMÜLASYON MODÜLLERİ (Framed Secondary Suite) */}
        <section className="rounded-2xl border hl-card-secondary bg-[var(--bg-panel)] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Activity className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-gold)' }} />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {t(lang, 'home.analysisTitle')}
              </h2>
              <span className="text-[var(--border-hairline)]">|</span>
              <span className="text-xs text-[var(--text-secondary)]">
                {t(lang, 'home.analysisHint')}
              </span>
            </div>

            <button
              type="button"
              data-testid="home-open-analysis-hub-btn"
              onClick={() => onLaunchModule('analysis-hub')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.12)',
                color: 'var(--accent-gold)',
              }}
            >
              <span>{openAnalysisHubLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* SPICE Card with mini Bode SVG */}
            <button
              type="button"
              data-testid="module-card-spice"
              onClick={() => onLaunchModule('simulation')}
              className="text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/75 p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent-cyan)] transition-all group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
                      style={{
                        backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                        borderColor: 'rgba(var(--accent-primary-rgb), 0.35)',
                        color: 'var(--accent-cyan)',
                      }}
                    >
                      <Activity className="w-5 h-5" />
                    </div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)] transition-colors">
                      {t(lang, 'home.mod.spice.title')}
                    </h3>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed min-h-[3.25rem]">
                    {t(lang, 'home.mod.spice.desc')}
                  </p>
                </div>

                {/* Mini Bode Preview */}
                <svg viewBox="0 0 84 62" className="w-20 h-14 shrink-0 opacity-90" aria-hidden="true">
                  <line x1="6" y1="54" x2="78" y2="54" stroke="var(--border-hairline)" strokeWidth="1" />
                  <line x1="6" y1="8" x2="6" y2="54" stroke="var(--border-hairline)" strokeWidth="1" />
                  <line x1="6" y1="32" x2="78" y2="32" stroke="var(--border-subtle)" strokeDasharray="2 2" />
                  <path
                    d="M8 44 C26 44, 42 42, 54 18 C62 32, 68 46, 78 50"
                    fill="none"
                    stroke="var(--accent-cyan)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M8 22 C30 22, 46 28, 60 44 C68 50, 74 51, 78 52"
                    fill="none"
                    stroke="var(--accent-gold)"
                    strokeWidth="1.4"
                    strokeDasharray="3 2"
                    opacity="0.8"
                  />
                </svg>
              </div>
              <div
                className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs font-semibold"
                style={{ color: 'var(--accent-gold)' }}
              >
                <span>{t(lang, 'home.mod.spice.cta')}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>

            {/* RF Studio Card with mini Smith Chart SVG */}
            <button
              type="button"
              data-testid="module-card-rf"
              onClick={() => onLaunchModule('rf')}
              className="text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/75 p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent-gold)] transition-all group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
                      style={{
                        backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                        borderColor: 'rgba(var(--accent-secondary-rgb), 0.35)',
                        color: 'var(--accent-gold)',
                      }}
                    >
                      <Radio className="w-5 h-5" />
                    </div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-gold)] transition-colors">
                      {t(lang, 'home.mod.rf.title')}
                    </h3>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed min-h-[3.25rem]">
                    {t(lang, 'home.mod.rf.desc')}
                  </p>
                </div>

                {/* Mini Smith Chart Preview */}
                <svg viewBox="0 0 66 66" className="w-16 h-16 shrink-0 opacity-90" aria-hidden="true">
                  <circle cx="33" cy="33" r="29" fill="none" stroke="var(--border-hairline)" strokeWidth="1.2" />
                  <circle cx="43" cy="33" r="19" fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
                  <circle cx="51" cy="33" r="11" fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
                  <line x1="4" y1="33" x2="62" y2="33" stroke="var(--border-subtle)" strokeWidth="1" />
                  <path
                    d="M16 50 Q32 30 58 31"
                    fill="none"
                    stroke="var(--accent-cyan)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M20 53 Q37 33 59 33"
                    fill="none"
                    stroke="var(--accent-gold)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div
                className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs font-semibold"
                style={{ color: 'var(--accent-gold)' }}
              >
                <span>{t(lang, 'home.mod.rf.cta')}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>

            {/* Impedance / Stackup Card with mini Isometric Stackup SVG */}
            <button
              type="button"
              data-testid="module-card-imp"
              onClick={() => onLaunchModule('pcb', { openImpedance: true })}
              className="text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)]/75 p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent-gold)] transition-all group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
                      style={{
                        backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                        borderColor: 'rgba(var(--accent-secondary-rgb), 0.35)',
                        color: 'var(--accent-gold)',
                      }}
                    >
                      <SlidersHorizontal className="w-5 h-5" />
                    </div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-gold)] transition-colors">
                      {t(lang, 'home.mod.imp.title')}
                    </h3>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed min-h-[3.25rem]">
                    {t(lang, 'home.mod.imp.desc')}
                  </p>
                </div>

                {/* Mini Isometric Stackup Preview */}
                <svg viewBox="0 0 76 62" className="w-18 h-14 shrink-0 opacity-95" aria-hidden="true">
                  {[0, 1, 2, 3].map((idx) => {
                    const y = 10 + idx * 11;
                    const color = idx % 2 === 0 ? 'var(--accent-cyan)' : 'var(--accent-gold)';
                    return (
                      <polygon
                        key={idx}
                        points={`38,${y} 70,${y + 8} 38,${y + 16} 6,${y + 8}`}
                        fill={color}
                        fillOpacity="0.22"
                        stroke={color}
                        strokeWidth="1.2"
                      />
                    );
                  })}
                </svg>
              </div>
              <div
                className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs font-semibold"
                style={{ color: 'var(--accent-gold)' }}
              >
                <span>{t(lang, 'home.mod.imp.cta')}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          </div>
        </section>

        {/* BAND 3: SON PROJELER — With Filter Tabs, Pinning & Quick Templates */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4" style={{ color: 'var(--accent-gold)' }} />
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  {t(lang, 'home.openProjectsTitle')}
                </h2>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  ({projects.length})
                </span>
              </div>

              {/* Filter Tabs */}
              <div className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]">
                {(
                  [
                    { id: 'recent', label: t(lang, 'home.filter.recent'), icon: Clock },
                    { id: 'pinned', label: t(lang, 'home.filter.pinned'), icon: Pin },
                    { id: 'all', label: t(lang, 'home.filter.all'), icon: Layers },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = projectFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setProjectFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[#07101C] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      style={active ? { backgroundColor: 'var(--accent-cyan)' } : undefined}
                    >
                      <Icon className="w-3 h-3" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Template Starters */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                data-testid="tpl-add-rc"
                onClick={() => onAddTemplateProject('rc')}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors whitespace-nowrap"
              >
                {t(lang, 'home.tpl.rc')}
              </button>
              <button
                type="button"
                data-testid="tpl-add-rlc"
                onClick={() => onAddTemplateProject('rlc')}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors whitespace-nowrap"
              >
                {t(lang, 'home.tpl.rlc')}
              </button>
              <button
                type="button"
                data-testid="tpl-add-rf50"
                onClick={() => onAddTemplateProject('rf50')}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-gold)] transition-colors whitespace-nowrap"
              >
                {t(lang, 'home.tpl.rf50')}
              </button>
              <button
                type="button"
                data-testid="tpl-add-mcu"
                onClick={() => onAddTemplateProject('mcu')}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap"
                style={{
                  borderColor: 'rgba(var(--accent-secondary-rgb), 0.45)',
                  backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.1)',
                  color: 'var(--accent-gold)',
                }}
              >
                {t(lang, 'home.tpl.mcu')}
              </button>
              {onOpenPrototypeGallery && (
                <button
                  type="button"
                  data-testid="tpl-open-gallery"
                  onClick={onOpenPrototypeGallery}
                  className="px-2.5 py-1 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
                >
                  {localizeText(lang, 'Tüm Prototipler...', 'All Prototypes...')}
                </button>
              )}
              <button
                type="button"
                data-testid="tpl-add-blank"
                onClick={() => onAddTemplateProject('blank')}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap"
                style={{
                  borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                  backgroundColor: 'rgba(var(--accent-primary-rgb), 0.1)',
                  color: 'var(--accent-cyan)',
                }}
              >
                {t(lang, 'home.tpl.blank')}
              </button>
            </div>
          </div>

          {visibleProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-shell)]/50 p-6 text-center text-xs text-[var(--text-muted)]">
              {noPinnedLabel}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {visibleProjects.map((proj) => {
                const isAct = proj.uuid === activeProject.uuid;
                const isPinned = pinnedIds.includes(proj.uuid);
                const pSheets = getProjectSheets(proj);
                return (
                  <div
                    key={proj.uuid}
                    data-testid={`open-project-card-${proj.uuid}`}
                    className="rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-all min-w-0"
                    style={
                      isAct
                        ? {
                            borderColor: 'var(--accent-cyan)',
                            backgroundColor: 'rgba(var(--accent-primary-rgb), 0.08)',
                            boxShadow:
                              '0 0 18px -8px rgba(var(--accent-primary-rgb), 0.45)',
                          }
                        : {
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-shell)',
                          }
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSwitchProject(proj.uuid)}
                        className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                      >
                        <div
                          className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            borderColor: isAct
                              ? 'rgba(var(--accent-primary-rgb), 0.5)'
                              : 'var(--border-hairline)',
                            backgroundColor: isAct
                              ? 'rgba(var(--accent-primary-rgb), 0.14)'
                              : 'var(--bg-panel)',
                            color: isAct ? 'var(--accent-cyan)' : 'var(--text-muted)',
                          }}
                        >
                          <CircuitBoard className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-[var(--text-primary)] truncate">
                            {proj.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 tabular-nums">
                            {pSheets.length} {t(lang, 'home.sheets')} · {proj.pcb.stackup.layers}L · r{proj.revision}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={isPinned ? 'Unpin project' : 'Pin project'}
                          onClick={() => togglePin(proj.uuid)}
                          className={`p-1 rounded transition-colors ${
                            isPinned
                              ? 'text-[var(--accent-cyan)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                          <button
                            type="button"
                            aria-label={`${t(lang, 'tree.closeProject')} ${proj.name}`}
                            onClick={() => onCloseProject(proj.uuid)}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/15"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)] text-[10.5px] font-mono">
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchProject(proj.uuid);
                          onLaunchModule('design-hub');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors"
                      >
                        <LayoutGrid className="w-3 h-3" style={{ color: 'var(--accent-cyan)' }} />
                        Hub
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchProject(proj.uuid);
                          onLaunchModule('schematic');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-cyan)] transition-colors"
                        style={{ color: 'var(--accent-cyan)' }}
                      >
                        <FileSpreadsheet className="w-3 h-3" />
                        Sch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchProject(proj.uuid);
                          onLaunchModule('pcb');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-gold)] transition-colors"
                        style={{ color: 'var(--accent-gold)' }}
                      >
                        <CircuitBoard className="w-3 h-3" />
                        PCB
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
