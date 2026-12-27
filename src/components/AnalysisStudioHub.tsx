import React, { useMemo, useState } from 'react';
import {
  Activity,
  Radio,
  Layers,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  LayoutGrid,
  Cpu,
  CircuitBoard,
  ChevronRight,
  Maximize2,
  ArrowLeftRight,
  Pin,
  Clock,
  FileCode2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type {
  AcSimulationResult,
  ProjectGraph,
  RuleIssue,
  WorkspaceTab,
} from '../core/types';
import { formatSi } from '../core/math';
import { pickLocale, t, type Language } from '../core/i18n';

interface AnalysisStudioHubProps {
  lang: Language;
  project: ProjectGraph;
  acResult: AcSimulationResult;
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  onLaunchModule: (tab: WorkspaceTab, options?: { openImpedance?: boolean }) => void;
}

interface RecentAnalysisItem {
  id: string;
  title: string;
  tag: string;
  meta: string;
  domain: 'spice' | 'rf' | 'imp';
  tab: WorkspaceTab;
  openImpedance?: boolean;
}

export const AnalysisStudioHub: React.FC<AnalysisStudioHubProps> = ({
  lang,
  project,
  acResult,
  ercIssues,
  drcIssues,
  onLaunchModule,
}) => {
  const [recentFilter, setRecentFilter] = useState<'recent' | 'pinned' | 'all'>('recent');
  const [pinnedIds, setPinnedIds] = useState<string[]>(['ana-ac-bode']);

  const ercErr = ercIssues.filter((i) => i.severity === 'error' && !i.waived).length;
  const drcErr = drcIssues.filter((i) => i.severity === 'error' && !i.waived).length;

  // Build live SVG Bode path from real MNA AC simulation points
  const bodePaths = useMemo(() => {
    const pts = acResult.points;
    if (!pts || pts.length < 2) {
      return {
        magPath: 'M 26 70 C 80 70, 128 64, 165 26 C 188 52, 212 88, 248 102',
        phasePath: 'M 26 70 C 90 70, 134 74, 168 96 C 194 108, 220 112, 248 114',
      };
    }
    const minF = Math.log10(Math.max(1, pts[0].freqHz));
    const maxF = Math.log10(Math.max(10, pts[pts.length - 1].freqHz));
    const spanF = Math.max(0.5, maxF - minF);

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const magCoords: string[] = [];
    const phaseCoords: string[] = [];
    const step = Math.max(1, Math.floor(pts.length / 60));

    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i];
      const nx = (Math.log10(Math.max(1, p.freqHz)) - minF) / spanF;
      const x = 26 + nx * 222;
      // Map -40 dB .. +40 dB -> y 116 .. 16
      const dbClamped = clamp(p.magDb, -40, 40);
      const yMag = 116 - ((dbClamped + 40) / 80) * 100;
      // Map -180 .. +180 deg -> y 116 .. 16
      const phClamped = clamp(p.phaseDeg, -180, 180);
      const yPh = 116 - ((phClamped + 180) / 360) * 100;

      magCoords.push(`${magCoords.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yMag.toFixed(1)}`);
      phaseCoords.push(`${phaseCoords.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yPh.toFixed(1)}`);
    }

    return {
      magPath: magCoords.join(' '),
      phasePath: phaseCoords.join(' '),
    };
  }, [acResult.points]);

  // Dynamic stackup layer descriptors from live project.pcb.stackup
  const stackupLayers = useMemo(() => {
    const count = project.pcb.stackup.layers;
    if (count >= 6) {
      return [
        { code: 'L1', name: 'Signal (Microstrip)', thick: '35 µm', accent: 'primary' as const },
        { code: 'L2', name: 'GND (Reference)', thick: '18 µm', accent: 'secondary' as const },
        { code: 'L3', name: 'Signal (Stripline)', thick: '35 µm', accent: 'primary' as const },
        { code: 'L4', name: 'PWR (3V3 / 5V)', thick: '35 µm', accent: 'secondary' as const },
        { code: `L${count}`, name: 'Bottom Signal', thick: '35 µm', accent: 'primary' as const },
      ];
    }
    if (count >= 4) {
      return [
        { code: 'L1', name: 'Signal (Microstrip)', thick: '35 µm', accent: 'primary' as const },
        { code: 'L2', name: 'GND (Reference)', thick: '18 µm', accent: 'secondary' as const },
        { code: 'L3', name: 'Signal (Stripline)', thick: '35 µm', accent: 'primary' as const },
        { code: 'L4', name: 'GND / PWR Plane', thick: '35 µm', accent: 'secondary' as const },
      ];
    }
    return [
      { code: 'L1', name: 'F.Cu (Microstrip)', thick: '35 µm', accent: 'primary' as const },
      { code: 'FR4', name: `Dielectric (εr=${project.pcb.stackup.er})`, thick: `${project.pcb.stackup.thicknessMm} mm`, accent: 'secondary' as const },
      { code: 'L2', name: 'B.Cu (GND Return)', thick: '35 µm', accent: 'primary' as const },
    ];
  }, [project.pcb.stackup]);

  const recentAnalyses: RecentAnalysisItem[] = useMemo(
    () => [
      {
        id: 'ana-ac-bode',
        title: `${project.name}_AC_Bode`,
        tag: acResult.fcHz ? `fc=${formatSi(acResult.fcHz, 'Hz', 2)}` : 'AC, Bode',
        meta: `r${project.revision}`,
        domain: 'spice',
        tab: 'simulation',
      },
      {
        id: 'ana-rf-s11',
        title: `${project.name}_S11_RF`,
        tag: 'S-Parametre · 50Ω',
        meta: `r${project.revision}`,
        domain: 'rf',
        tab: 'rf',
      },
      {
        id: 'ana-imp-diff',
        title: `90ohm_100ohm_Stackup_${project.pcb.stackup.layers}L`,
        tag: `${project.pcb.stackup.layers}L · εr=${project.pcb.stackup.er}`,
        meta: `r${project.revision}`,
        domain: 'imp',
        tab: 'pcb',
        openImpedance: true,
      },
      {
        id: 'ana-transient',
        title: `${project.name}_Transient`,
        tag: 'Step · Time Domain',
        meta: `r${project.revision}`,
        domain: 'spice',
        tab: 'simulation',
      },
    ],
    [project.name, project.revision, project.pcb.stackup.layers, project.pcb.stackup.er, acResult.fcHz]
  );

  const visibleRecent = useMemo(() => {
    if (recentFilter === 'pinned') {
      return recentAnalyses.filter((a) => pinnedIds.includes(a.id));
    }
    return recentAnalyses;
  }, [recentAnalyses, recentFilter, pinnedIds]);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const quickSwitchTitle = pickLocale(lang, {
    tr: 'Hızlı Modül Geçişi',
    en: 'Quick Module Switch',
    de: 'Schnellwechsel',
    fr: 'Changement rapide',
    es: 'Cambio rápido',
    it: 'Cambio rapido',
  });
  const quickSwitchHint = pickLocale(lang, {
    tr: 'Tasarım modüllerine hızlıca dönün, analiz ve tasarımı aynı projede sürdürün.',
    en: 'Jump back to Design modules seamlessly on the exact same live project.',
    de: 'Kehren Sie nahtlos zu den Design-Modulen desselben Projekts zurück.',
    fr: 'Revenez instantanément aux modules de conception sur le même projet.',
    es: 'Vuelva al instante a los módulos de diseño en el mismo proyecto.',
    it: 'Torna subito ai moduli di progettazione sullo stesso progetto.',
  });

  const recentHeading = pickLocale(lang, {
    tr: 'Son Analizler',
    en: 'Recent Analyses',
    de: 'Letzte Analysen',
    fr: 'Analyses récentes',
    es: 'Análisis recientes',
    it: 'Analisi recenti',
  });

  return (
    <div
      data-testid="analysis-studio-hub"
      className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <div className="max-w-[1340px] mx-auto px-5 py-4 space-y-4">
        {/* HERO BANNER — Matches Reference #1 (Analiz Merkezi) */}
        <section className="rounded-2xl border border-[var(--border-hairline)] hl-hero-gradient p-5 relative overflow-hidden">
          {/* Decorative live waveform art on right */}
          <svg
            aria-hidden="true"
            viewBox="0 0 420 110"
            className="hidden xl:block absolute right-0 top-0 h-full w-[420px] opacity-30 pointer-events-none"
          >
            <path
              d="M0 62 C55 20, 110 95, 175 48 C235 8, 290 92, 350 38 C380 15, 400 45, 420 50"
              fill="none"
              stroke="var(--accent-cyan)"
              strokeWidth="2.2"
            />
            <path
              d="M0 72 C65 95, 130 22, 200 62 C265 98, 325 18, 420 55"
              fill="none"
              stroke="var(--accent-gold)"
              strokeWidth="1.8"
            />
          </svg>

          <div className="relative flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex items-center gap-3.5 shrink-0">
              <div
                className="w-13 h-13 rounded-2xl bg-[var(--bg-shell)] border flex items-center justify-center shrink-0"
                style={{
                  borderColor: 'rgba(var(--accent-secondary-rgb), 0.55)',
                  color: 'var(--accent-gold)',
                }}
              >
                <Activity className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight leading-tight">
                  {t(lang, 'nav.analysisHub')}
                </h1>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {t(lang, 'home.analysisHint')}
                </p>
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
                <span className="text-[var(--text-muted)]">·</span>
                {ercErr === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t(lang, 'sch.ercClean')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    ERC: {ercErr}
                  </span>
                )}
                <span className="text-[var(--text-muted)]">·</span>
                {drcErr === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t(lang, 'pcb.drcPass')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    DRC: {drcErr}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* QUICK MODULE SWITCH BAR */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap text-xs">
            <ArrowLeftRight className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-cyan)' }} />
            <span className="font-bold text-[var(--text-primary)]">{quickSwitchTitle}</span>
            <span className="text-[var(--border-hairline)] hidden sm:inline">|</span>
            <span className="text-[var(--text-secondary)]">{quickSwitchHint}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => onLaunchModule('design-hub')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-cyan)' }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {t(lang, 'home.mod.hardware.openHub')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onLaunchModule('schematic')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-primary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.1)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Cpu className="w-3.5 h-3.5" />
              {t(lang, 'home.mod.hardware.openSch')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onLaunchModule('pcb')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.1)',
                color: 'var(--accent-gold)',
              }}
            >
              <CircuitBoard className="w-3.5 h-3.5" />
              {t(lang, 'home.mod.hardware.openPcb')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* 3 MAIN ANALYSIS CARDS WITH SUB-MODE BUTTONS & LIVE PREVIEWS */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
          {/* CARD 1: SPICE SIMULATION STUDIO */}
          <div
            data-testid="analysis-card-spice"
            className="rounded-2xl border hl-card-primary bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                    borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                    color: 'var(--accent-cyan)',
                  }}
                >
                  <Activity className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {t(lang, 'home.mod.spice.title')}
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {t(lang, 'home.mod.spice.desc')}
                  </p>
                </div>
              </div>

              {/* 5 Sub-mode buttons */}
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: 'AC', icon: Activity },
                  { label: 'DC', icon: TrendingUp },
                  { label: 'Trans.', icon: Activity },
                  { label: 'Bode', icon: TrendingUp },
                  { label: 'Netlist', icon: FileCode2 },
                ].map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.label}
                      type="button"
                      onClick={() => onLaunchModule('simulation')}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-1.5 py-2 flex flex-col items-center gap-1 hover:border-[var(--accent-cyan)] transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--accent-cyan)' }} />
                      <span className="text-[10px] font-medium text-[var(--text-secondary)] truncate w-full text-center">
                        {mode.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Bode Preview Box */}
            <button
              type="button"
              onClick={() => onLaunchModule('simulation')}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3 text-left hover:border-[var(--accent-cyan)] transition-colors group"
            >
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-gold)' }} />
                  Bode ({acResult.fcHz ? `fc = ${formatSi(acResult.fcHz, 'Hz', 2)}` : 'AC Sweep'})
                </span>
                <Maximize2 className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-cyan)]" />
              </div>

              <svg viewBox="0 0 264 132" className="w-full h-36">
                {/* Grid lines */}
                {[24, 52, 80, 108].map((y) => (
                  <line
                    key={y}
                    x1="26"
                    y1={y}
                    x2="248"
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeWidth="0.8"
                  />
                ))}
                {[26, 82, 138, 194, 248].map((x) => (
                  <line
                    key={x}
                    x1={x}
                    y1="14"
                    x2={x}
                    y2="116"
                    stroke="var(--border-subtle)"
                    strokeWidth="0.8"
                  />
                ))}
                <path
                  d={bodePaths.magPath}
                  fill="none"
                  stroke="var(--accent-cyan)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d={bodePaths.phasePath}
                  fill="none"
                  stroke="var(--accent-gold)"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <text x="4" y="27" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  +20
                </text>
                <text x="4" y="68" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  0dB
                </text>
                <text x="4" y="112" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  -40
                </text>
                <text x="26" y="128" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  10Hz
                </text>
                <text x="128" y="128" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  10kHz
                </text>
                <text x="220" y="128" fontSize="8" fill="var(--text-muted)" fontFamily="JetBrains Mono, monospace">
                  1MHz
                </text>
              </svg>
            </button>
          </div>

          {/* CARD 2: RF STUDIO & SMITH CHART */}
          <div
            data-testid="analysis-card-rf"
            className="rounded-2xl border hl-card-secondary bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                    borderColor: 'rgba(var(--accent-secondary-rgb), 0.4)',
                    color: 'var(--accent-gold)',
                  }}
                >
                  <Radio className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {t(lang, 'home.mod.rf.title')}
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {t(lang, 'home.mod.rf.desc')}
                  </p>
                </div>
              </div>

              {/* 4 Sub-mode buttons */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'S-Param', icon: Radio },
                  { label: 'Touchstone', icon: FileCode2 },
                  { label: 'Smith', icon: Radio },
                  { label: 'Stability', icon: ShieldCheck },
                ].map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.label}
                      type="button"
                      onClick={() => onLaunchModule('rf')}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-1.5 py-2 flex flex-col items-center gap-1 hover:border-[var(--accent-gold)] transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--accent-cyan)' }} />
                      <span className="text-[10px] font-medium text-[var(--text-secondary)] truncate w-full text-center">
                        {mode.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Smith Chart Preview Box */}
            <button
              type="button"
              onClick={() => onLaunchModule('rf')}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3 text-left hover:border-[var(--accent-gold)] transition-colors group"
            >
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" style={{ color: 'var(--accent-gold)' }} />
                  Smith Chart (S11 · 50Ω)
                </span>
                <Maximize2 className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-gold)]" />
              </div>

              <div className="flex items-center justify-around gap-3 h-36">
                <svg viewBox="0 0 132 132" className="w-32 h-32 shrink-0">
                  <circle cx="66" cy="66" r="58" fill="none" stroke="var(--border-hairline)" strokeWidth="1.2" />
                  <circle cx="85" cy="66" r="39" fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
                  <circle cx="99" cy="66" r="25" fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
                  <circle cx="110" cy="66" r="14" fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
                  <line x1="8" y1="66" x2="124" y2="66" stroke="var(--border-subtle)" strokeWidth="1" />
                  <path
                    d="M66 8 A58 58 0 0 0 124 66"
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="0.9"
                  />
                  <path
                    d="M66 124 A58 58 0 0 1 124 66"
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="0.9"
                  />
                  {/* S11 locus */}
                  <path
                    d="M32 104 Q66 64 118 62"
                    fill="none"
                    stroke="var(--accent-cyan)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M38 110 Q74 68 120 66"
                    fill="none"
                    stroke="var(--accent-gold)"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  <circle cx="52" cy="91" r="3.5" fill="var(--accent-gold)" />
                </svg>

                <div className="space-y-2 text-[11px] font-mono">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 rounded" style={{ backgroundColor: 'var(--accent-cyan)' }} />
                    <span className="text-[var(--text-secondary)]">S11 (Sim)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0.5 rounded" style={{ backgroundColor: 'var(--accent-gold)' }} />
                    <span className="text-[var(--text-secondary)]">S11 (50Ω)</span>
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] pt-1">
                    Rollett K &gt; 1.0
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* CARD 3: IMPEDANCE / STACKUP CALCULATOR */}
          <div
            data-testid="analysis-card-imp"
            className="rounded-2xl border hl-card-secondary bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                    borderColor: 'rgba(var(--accent-secondary-rgb), 0.4)',
                    color: 'var(--accent-gold)',
                  }}
                >
                  <Layers className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {t(lang, 'home.mod.imp.title')}
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {t(lang, 'home.mod.imp.desc')}
                  </p>
                </div>
              </div>

              {/* 3 Sub-mode buttons */}
              <div className="grid grid-cols-3 gap-1.5">
                {['Microstrip', 'Stripline', '90Ω / 100Ω Diff'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onLaunchModule('pcb', { openImpedance: true })}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] px-2 py-2.5 text-[10.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] transition-colors text-center"
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Isometric Stackup Preview Box */}
            <button
              type="button"
              onClick={() => onLaunchModule('pcb', { openImpedance: true })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3 text-left hover:border-[var(--accent-gold)] transition-colors group"
            >
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-gold)' }} />
                  Stackup ({project.pcb.stackup.name})
                </span>
                <Maximize2 className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-gold)]" />
              </div>

              <div className="flex items-center justify-between gap-3 h-36">
                <svg viewBox="0 0 116 116" className="w-28 h-28 shrink-0">
                  {stackupLayers.slice(0, 4).map((lay, idx) => {
                    const y = 12 + idx * 22;
                    const color =
                      lay.accent === 'primary' ? 'var(--accent-cyan)' : 'var(--accent-gold)';
                    return (
                      <polygon
                        key={lay.code}
                        points={`58,${y} 108,${y + 14} 58,${y + 28} 8,${y + 14}`}
                        fill={color}
                        fillOpacity="0.22"
                        stroke={color}
                        strokeWidth="1.5"
                      />
                    );
                  })}
                </svg>

                <div className="flex-1 min-w-0 space-y-1.5 text-[10.5px] font-mono tabular-nums">
                  {stackupLayers.slice(0, 4).map((lay) => (
                    <div key={lay.code} className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{
                            backgroundColor:
                              lay.accent === 'primary'
                                ? 'var(--accent-cyan)'
                                : 'var(--accent-gold)',
                          }}
                        />
                        <span className="font-bold text-[var(--text-primary)]">{lay.code}</span>
                        <span className="text-[var(--text-secondary)] truncate">{lay.name}</span>
                      </span>
                      <span className="text-[var(--text-muted)] shrink-0">{lay.thick}</span>
                    </div>
                  ))}
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* RECENT ANALYSES STRIP */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4" style={{ color: 'var(--accent-gold)' }} />
                <h2 className="text-sm font-bold text-[var(--text-primary)]">{recentHeading}</h2>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]">
                {(
                  [
                    { id: 'recent', label: t(lang, 'home.filter.recent'), icon: Clock },
                    { id: 'pinned', label: t(lang, 'home.filter.pinned'), icon: Pin },
                    {
                      id: 'all',
                      label: pickLocale(lang, {
                        tr: 'Tüm Analizler',
                        en: 'All Analyses',
                        de: 'Alle Analysen',
                        fr: 'Toutes les analyses',
                        es: 'Todos los análisis',
                        it: 'Tutte le analisi',
                      }),
                      icon: Layers,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = recentFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRecentFilter(tab.id)}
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {visibleRecent.map((item, idx) => {
              const isPinned = pinnedIds.includes(item.id);
              const Icon =
                item.domain === 'spice' ? Activity : item.domain === 'rf' ? Radio : Layers;
              const isPrimary = idx === 0;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border p-3 flex items-center justify-between gap-2 transition-all"
                  style={
                    isPrimary
                      ? {
                          borderColor: 'var(--accent-cyan)',
                          backgroundColor: 'rgba(var(--accent-primary-rgb), 0.08)',
                        }
                      : {
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-shell)',
                        }
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchModule(item.tab, { openImpedance: item.openImpedance })
                    }
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <div
                      className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                      style={{
                        borderColor:
                          item.domain === 'spice'
                            ? 'rgba(var(--accent-primary-rgb), 0.45)'
                            : 'rgba(var(--accent-secondary-rgb), 0.45)',
                        backgroundColor:
                          item.domain === 'spice'
                            ? 'rgba(var(--accent-primary-rgb), 0.12)'
                            : 'rgba(var(--accent-secondary-rgb), 0.12)',
                        color:
                          item.domain === 'spice' ? 'var(--accent-cyan)' : 'var(--accent-gold)',
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[var(--text-primary)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {item.tag} · {item.meta}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={isPinned ? 'Unpin analysis' : 'Pin analysis'}
                    onClick={() => togglePin(item.id)}
                    className={`p-1 rounded shrink-0 ${
                      isPinned
                        ? 'text-[var(--accent-cyan)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
