import React, { useMemo, useState } from 'react';
import { Play, Download, Copy, Check, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { AcSimulationResult, ProjectGraph, TransientSimulationResult } from '../core/types';
import { localizeText, type Language } from '../core/i18n';
import { formatSi, parseEngineeringValue, recommendAcSweepBounds, runAcSimulation } from '../core/math';
import { getComponentDef } from '../core/library';

interface SimulationStudioProps {
  lang: Language;
  project: ProjectGraph;
  acResult: AcSimulationResult;
  tranResult: TransientSimulationResult;
  onRerunSimulation: () => void;
  onDownloadText: (filename: string, content: string) => void;
}

type SimSubTab = 'ac' | 'transient' | 'sweep' | 'netlist';

export const SimulationStudio: React.FC<SimulationStudioProps> = ({
  lang,
  project,
  acResult,
  tranResult,
  onRerunSimulation,
  onDownloadText,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [subTab, setSubTab] = useState<SimSubTab>('ac');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tranHoverIdx, setTranHoverIdx] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // Parametric sweep state (sweeps R1 or first resistor across 4 decades/multipliers)
  const firstResistor = project.components.find(
    (c) => getComponentDef(c.definitionId).symbol === 'resistor'
  );
  const [sweepScale, setSweepScale] = useState<'0.5x-4x' | 'decade'>('0.5x-4x');
  const recBounds = useMemo(() => recommendAcSweepBounds(project), [project]);

  const sweepStartHz =
    acResult.points.length > 1 ? acResult.points[0].freqHz : recBounds.startHz;
  const sweepStopHz =
    acResult.points.length > 1
      ? acResult.points[acResult.points.length - 1].freqHz
      : recBounds.stopHz;

  const sweepCurves = useMemo(() => {
    if (subTab !== 'sweep' || !firstResistor) return [];
    const baseVal = parseEngineeringValue(firstResistor.value);
    if (!Number.isFinite(baseVal) || baseVal <= 0) return [];
    const multipliers = sweepScale === '0.5x-4x' ? [0.25, 0.5, 1, 2, 4] : [0.1, 0.5, 1, 5, 10];
    const colors = ['#38BDF8', '#20B1C8', '#E6A444', '#FB923C', '#A78BFA'];
    return multipliers.map((m, idx) => {
      const val = baseVal * m;
      const res = runAcSimulation(project, {
        startHz: recBounds.startHz,
        stopHz: recBounds.stopHz,
        pointsPerDecade: 60,
        overrideComponent: { refdes: firstResistor.refdes, value: val },
      });
      return {
        label: `${firstResistor.refdes} = ${formatSi(val, 'Ω', 2)}`,
        color: colors[idx % colors.length],
        result: res,
      };
    });
  }, [subTab, firstResistor, project, sweepScale, recBounds]);

  const handleCopyNetlist = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(acResult.netlist).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // Chart geometry constants
  const W = 760;
  const H_MAG = 195;
  const H_PHASE = 118;
  const PAD = { left: 58, right: 24, top: 16, bottom: 26 };
  const plotW = W - PAD.left - PAD.right;

  const logMin = Math.log10(Math.max(1e-3, sweepStartHz));
  const logMax = Math.max(logMin + 1, Math.log10(Math.max(sweepStartHz * 10, sweepStopHz)));
  const xForFreq = (f: number) =>
    PAD.left + ((Math.log10(Math.max(sweepStartHz, f)) - logMin) / (logMax - logMin)) * plotW;

  const decadeTicks = useMemo(() => {
    const minExp = Math.ceil(logMin - 1e-9);
    const maxExp = Math.floor(logMax + 1e-9);
    const ticks: number[] = [];
    for (let e = minExp; e <= maxExp; e++) {
      ticks.push(Math.pow(10, e));
    }
    return ticks.length >= 2 ? ticks : [sweepStartHz, sweepStopHz];
  }, [logMin, logMax, sweepStartHz, sweepStopHz]);

  const magMin = -60;
  const magMax = 10;
  const yForMag = (db: number) => {
    const clamped = Math.max(magMin, Math.min(magMax, db));
    return PAD.top + ((magMax - clamped) / (magMax - magMin)) * (H_MAG - PAD.top - PAD.bottom);
  };

  const yForPhase = (deg: number) => {
    const clamped = Math.max(-180, Math.min(90, deg));
    return PAD.top + ((90 - clamped) / 270) * (H_PHASE - PAD.top - PAD.bottom);
  };

  const magPath = useMemo(() => {
    if (!acResult.converged || acResult.points.length === 0) return '';
    return acResult.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForFreq(p.freqHz).toFixed(1)} ${yForMag(p.magDb).toFixed(1)}`)
      .join(' ');
  }, [acResult, sweepStartHz, logMin, logMax]);

  const phasePath = useMemo(() => {
    if (!acResult.converged || acResult.points.length === 0) return '';
    return acResult.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForFreq(p.freqHz).toFixed(1)} ${yForPhase(p.phaseDeg).toFixed(1)}`)
      .join(' ');
  }, [acResult, sweepStartHz, logMin, logMax]);

  const hoveredAcPoint =
    hoverIdx !== null && acResult.points[hoverIdx] ? acResult.points[hoverIdx] : null;

  const hoveredTranPoint =
    tranHoverIdx !== null && tranResult.points[tranHoverIdx]
      ? tranResult.points[tranHoverIdx]
      : null;

  return (
    <div className="flex flex-col h-full w-full bg-[var(--bg-canvas)] overflow-hidden">
      {/* Simulation Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-x-auto">
        <div className="flex items-center gap-1 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] shrink-0">
          {[
            {
              id: 'ac' as const,
              label: L(
                `AC Bode Analizi (${acResult.points.length || 501} Nokta)`,
                `AC Bode Analysis (${acResult.points.length || 501} pts)`
              ),
            },
            { id: 'transient' as const, label: L('Transient Basamak Yanıtı', 'Transient Step Response') },
            { id: 'sweep' as const, label: L('Parametrik Tarama (.step)', 'Parametric Sweep (.step)') },
            { id: 'netlist' as const, label: 'SPICE Netlist (.cir)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id
                  ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onDownloadText(`${project.name}.cir`, acResult.netlist)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {L('.cir İndir', 'Download .cir')}
          </button>
          <button
            type="button"
            onClick={onRerunSimulation}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded bg-[#20B1C8] text-[#0B121F] hover:bg-[#31c4db] transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {L('Çözücüyü Çalıştır', 'Run Solver')}
          </button>
        </div>
      </div>

      {/* Key Metrics Strip (unboxed hairline-separated engineering readout) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]/60 divide-x divide-[var(--border-subtle)]">
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[var(--text-muted)]">
            {L('Kesim Frekansı (−3 dB)', 'Cutoff Frequency (−3 dB)')}
          </div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[var(--text-primary)]" data-testid="sim-fc-readout">
            {acResult.fcHz ? formatSi(acResult.fcHz, 'Hz', 3) : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {acResult.analyticalFcHz
              ? `${L('Analitik', 'Analytical')}: ${formatSi(acResult.analyticalFcHz, 'Hz', 3)}`
              : `${L('Prob', 'Probe')}: ${acResult.probeNet}`}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[var(--text-muted)]" data-testid="sim-verification-header">
            {acResult.maxDeviationDb !== null
              ? L('Analitik Sapma Doğrulaması', 'Analytical Verification')
              : L('DC Geçiş Kazancı', 'DC Passband Gain')}
          </div>
          <div className="text-lg font-mono font-semibold tabular-nums text-emerald-400">
            {acResult.maxDeviationDb !== null
              ? `${acResult.maxDeviationDb.toFixed(4)} dB`
              : `${acResult.dcGainDb.toFixed(2)} dB`}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {acResult.maxDeviationDb !== null
              ? acResult.maxDeviationDb <= 0.1
                ? L('Kabul eşiği ≤ 0.1 dB (Geçti)', 'Tolerance ≤ 0.1 dB (Pass)')
                : L('Eşik aşıldı (> 0.1 dB)', 'Exceeded (> 0.1 dB)')
              : L(`DC Kazanç (${formatSi(sweepStartHz, 'Hz', 1)})`, `DC Gain (${formatSi(sweepStartHz, 'Hz', 1)})`)}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[var(--text-muted)]">
            {L('Zaman Sabiti & Yükselme', 'Time Constant & Rise Time')}
          </div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6A444]">
            {tranResult.riseTime1090S
              ? formatSi(tranResult.riseTime1090S, 's', 2)
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {tranResult.tauS
              ? `τ = ${formatSi(tranResult.tauS, 's', 2)} · t10–90%`
              : L('10% → 90% Yükselme', '10% → 90% Rise Time')}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[var(--text-muted)]">
            {L('Çözücü & Örnekleme', 'Solver & Sampling')}
          </div>
          <div className="text-sm font-mono font-medium tabular-nums text-[var(--text-primary)] mt-1">
            {acResult.points.length} {L('Nokta', 'Pts')} · {acResult.durationMs} ms
          </div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">
            {acResult.engine}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[var(--text-muted)]">Provenance (Netlist Hash)</div>
          <div className="text-xs font-mono tabular-nums text-[#20B1C8] mt-1 truncate" title={acResult.netlistHash}>
            {acResult.netlistHash.slice(0, 16)}…
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {L('Revizyon', 'Revision')} #{project.revision} · {L('Deterministik', 'Deterministic')}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4">
        {!acResult.converged && subTab !== 'netlist' ? (
          <div className="flex items-start gap-3 p-4 rounded border border-rose-500/40 bg-rose-500/10 text-sm text-rose-200">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {L('Simülasyon Yakınsamadı — Açık Hata Bildirimi', 'Simulation Did Not Converge')}
              </div>
              <p className="text-xs mt-1 text-rose-200/80">{acResult.error}</p>
            </div>
          </div>
        ) : subTab === 'ac' ? (
          <div className="flex flex-col gap-4 max-w-5xl">
            {/* Bode Magnitude Chart */}
            <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Bode Genlik Grafiği', 'Bode Magnitude Plot')} — |V({acResult.probeNet}) / V({acResult.sourceRefdes})| (dB)
                </div>
                <div className="text-xs font-mono tabular-nums text-[#20B1C8]">
                  {hoveredAcPoint
                    ? `f = ${formatSi(hoveredAcPoint.freqHz, 'Hz', 3)}  ·  ${L('Genlik', 'Mag')} = ${hoveredAcPoint.magDb.toFixed(2)} dB  ·  ${L('Faz', 'Phase')} = ${hoveredAcPoint.phaseDeg.toFixed(1)}°`
                    : L('Ölçüm için grafik üzerinde gezinin', 'Hover chart to inspect cursor readout')}
                </div>
              </div>
              <svg
                viewBox={`0 0 ${W} ${H_MAG}`}
                className="w-full h-auto cursor-crosshair"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const sx = ((e.clientX - rect.left) / rect.width) * W;
                  const frac = Math.max(0, Math.min(1, (sx - PAD.left) / plotW));
                  const idx = Math.round(frac * (acResult.points.length - 1));
                  setHoverIdx(idx);
                }}
                onMouseLeave={() => setHoverIdx(null)}
              >
                {/* Horizontal dB Grid */}
                {[0, -10, -20, -30, -40, -50, -60].map((db) => {
                  const y = yForMag(db);
                  return (
                    <g key={`db-${db}`}>
                      <line
                        x1={PAD.left}
                        y1={y}
                        x2={W - PAD.right}
                        y2={y}
                        stroke="var(--border-subtle)"
                        strokeDasharray={db === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={PAD.left - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="var(--text-muted)"
                      >
                        {db} dB
                      </text>
                    </g>
                  );
                })}

                {/* Decade Vertical Grid */}
                {decadeTicks.map((f) => {
                  const x = xForFreq(f);
                  return (
                    <g key={`f-${f}`}>
                      <line
                        x1={x}
                        y1={PAD.top}
                        x2={x}
                        y2={H_MAG - PAD.bottom}
                        stroke="var(--border-subtle)"
                      />
                      <text
                        x={x}
                        y={H_MAG - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="var(--text-muted)"
                      >
                        {formatSi(f, 'Hz', 1)}
                      </text>
                    </g>
                  );
                })}

                {/* -3 dB Cutoff Reference Marker */}
                {acResult.fcHz && (() => {
                  const fcX = xForFreq(acResult.fcHz);
                  const nearRight = fcX > W - PAD.right - 155;
                  return (
                    <g>
                      <line
                        x1={fcX}
                        y1={PAD.top}
                        x2={fcX}
                        y2={H_MAG - PAD.bottom}
                        stroke="#E6A444"
                        strokeWidth="1.2"
                        strokeDasharray="4 3"
                      />
                      <circle
                        cx={fcX}
                        cy={yForMag(acResult.dcGainDb - 3.01)}
                        r="4"
                        fill="#E6A444"
                      />
                      <text
                        x={nearRight ? fcX - 7 : fcX + 7}
                        y={yForMag(acResult.dcGainDb - 3.01) - 6}
                        textAnchor={nearRight ? 'end' : 'start'}
                        fontSize="10.5"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#E6A444"
                      >
                        fc = {formatSi(acResult.fcHz, 'Hz', 3)} (−3 dB)
                      </text>
                    </g>
                  );
                })()}

                {/* Primary Bode Magnitude Trace */}
                <path d={magPath} fill="none" stroke="#20B1C8" strokeWidth="2.2" />

                {/* Interactive Crosshair */}
                {hoveredAcPoint && (
                  <g>
                    <line
                      x1={xForFreq(hoveredAcPoint.freqHz)}
                      y1={PAD.top}
                      x2={xForFreq(hoveredAcPoint.freqHz)}
                      y2={H_MAG - PAD.bottom}
                      stroke="#F4F7FA"
                      strokeOpacity="0.45"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={xForFreq(hoveredAcPoint.freqHz)}
                      cy={yForMag(hoveredAcPoint.magDb)}
                      r="4"
                      fill="#20B1C8"
                      stroke="#F4F7FA"
                      strokeWidth="1.5"
                    />
                  </g>
                )}
              </svg>
            </div>

            {/* Bode Phase Chart */}
            <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-3">
              <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">
                {lang !== 'tr'
                  ? `Bode Phase Plot — ∠V(${acResult.probeNet}) (Degrees °)`
                  : `Bode Faz Grafiği — ∠V(${acResult.probeNet}) (Derece °)`}
              </div>
              <svg viewBox={`0 0 ${W} ${H_PHASE}`} className="w-full h-auto">
                {[0, -45, -90, -135, -180].map((deg) => {
                  const y = yForPhase(deg);
                  return (
                    <g key={`deg-${deg}`}>
                      <line
                        x1={PAD.left}
                        y1={y}
                        x2={W - PAD.right}
                        y2={y}
                        stroke="var(--border-subtle)"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={PAD.left - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="var(--text-muted)"
                      >
                        {deg}°
                      </text>
                    </g>
                  );
                })}
                <path d={phasePath} fill="none" stroke="#E6A444" strokeWidth="2" />
                {hoveredAcPoint && (
                  <circle
                    cx={xForFreq(hoveredAcPoint.freqHz)}
                    cy={yForPhase(hoveredAcPoint.phaseDeg)}
                    r="3.8"
                    fill="#E6A444"
                    stroke="#F4F7FA"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
            </div>
          </div>
        ) : subTab === 'transient' ? (
          <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 max-w-5xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Zaman Alanı Basamak Yanıtı (Transient Step Response)', 'Time-Domain Transient Step Response')}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Backward-Euler MNA · {L('Kararlı Durum', 'Steady State')} Vout = {tranResult.voutSteady.toFixed(3)} V
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-[#20B1C8]">
                {hoveredTranPoint
                  ? `t = ${formatSi(hoveredTranPoint.timeS, 's', 3)}  ·  Vin = ${hoveredTranPoint.vin.toFixed(2)} V  ·  Vout = ${hoveredTranPoint.vout.toFixed(4)} V`
                  : L('V(in): Kesikli · V(out): Sürekli', 'V(in): Dashed · V(out): Solid')}
              </div>
            </div>

            {!tranResult.converged || tranResult.points.length === 0 ? (
              <div className="p-4 rounded border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300">
                {tranResult.error ?? L('Transient çözümü için geçerli kaynak ve prob bağlantısı gereklidir.', 'Valid source and probe connections are required for transient analysis.')}
              </div>
            ) : (() => {
              const H_TR = 280;
              const maxT = tranResult.points[tranResult.points.length - 1].timeS;
              const maxV = Math.max(1.2, ...tranResult.points.map((p) => Math.max(p.vin, p.vout) * 1.15));
              const minV = Math.min(-0.1, ...tranResult.points.map((p) => Math.min(p.vin, p.vout) - 0.1));
              const xT = (t: number) => PAD.left + (t / Math.max(maxT, 1e-9)) * plotW;
              const yV = (v: number) =>
                PAD.top + ((maxV - v) / (maxV - minV)) * (H_TR - PAD.top - PAD.bottom);

              const vinPath = tranResult.points
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xT(p.timeS).toFixed(1)} ${yV(p.vin).toFixed(1)}`)
                .join(' ');
              const voutPath = tranResult.points
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xT(p.timeS).toFixed(1)} ${yV(p.vout).toFixed(1)}`)
                .join(' ');

              return (
                <svg
                  viewBox={`0 0 ${W} ${H_TR}`}
                  className="w-full h-auto cursor-crosshair"
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const sx = ((e.clientX - rect.left) / rect.width) * W;
                    const frac = Math.max(0, Math.min(1, (sx - PAD.left) / plotW));
                    setTranHoverIdx(Math.round(frac * (tranResult.points.length - 1)));
                  }}
                  onMouseLeave={() => setTranHoverIdx(null)}
                >
                  {[0, 0.25, 0.5, 0.75, 1.0].map((v) => (
                    <g key={`v-${v}`}>
                      <line
                        x1={PAD.left}
                        y1={yV(v)}
                        x2={W - PAD.right}
                        y2={yV(v)}
                        stroke="var(--border-subtle)"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={PAD.left - 8}
                        y={yV(v) + 3.5}
                        textAnchor="end"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="var(--text-muted)"
                      >
                        {v.toFixed(2)} V
                      </text>
                    </g>
                  ))}
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const t = frac * maxT;
                    return (
                      <text
                        key={`t-${frac}`}
                        x={xT(t)}
                        y={H_TR - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fill="var(--text-muted)"
                      >
                        {formatSi(t, 's', 2)}
                      </text>
                    );
                  })}
                  <path d={vinPath} fill="none" stroke="#E6A444" strokeWidth="1.5" strokeDasharray="5 4" />
                  <path d={voutPath} fill="none" stroke="#20B1C8" strokeWidth="2.4" />
                  {hoveredTranPoint && (
                    <circle
                      cx={xT(hoveredTranPoint.timeS)}
                      cy={yV(hoveredTranPoint.vout)}
                      r="4"
                      fill="#20B1C8"
                      stroke="#F4F7FA"
                      strokeWidth="1.5"
                    />
                  )}
                </svg>
              );
            })()}
          </div>
        ) : subTab === 'sweep' ? (
          <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 max-w-5xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Parametrik Tarama (.step)', 'Parametric Sweep (.step)')} —{' '}
                  {firstResistor
                    ? `${firstResistor.refdes} ${L('Direnç Ailesi', 'Resistor Family')}`
                    : L('Direnç Bulunamadı', 'No Resistor Found')}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {L(
                    'Her aday değer için bağımsız MNA AC çözümü yürütülür',
                    'Runs an independent MNA AC sweep for each stepped component value'
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-xs">
                <button
                  type="button"
                  onClick={() => setSweepScale('0.5x-4x')}
                  className={`px-2.5 py-1 rounded ${
                    sweepScale === '0.5x-4x' ? 'bg-[#E6A444]/20 text-[#E6A444]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  0.25× – 4×
                </button>
                <button
                  type="button"
                  onClick={() => setSweepScale('decade')}
                  className={`px-2.5 py-1 rounded ${
                    sweepScale === 'decade' ? 'bg-[#E6A444]/20 text-[#E6A444]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  0.1× – 10×
                </button>
              </div>
            </div>

            {sweepCurves.length === 0 ? (
              <div className="p-4 rounded border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300">
                {L(
                  'Parametrik tarama için şematikte en az bir direnç (R) bileşeni bulunmalıdır.',
                  'At least one resistor (R) must exist in the schematic to run a parametric sweep.'
                )}
              </div>
            ) : (
            <svg viewBox={`0 0 ${W} ${H_MAG + 20}`} className="w-full h-auto">
              {[0, -10, -20, -30, -40, -50, -60].map((db) => (
                <g key={`sw-db-${db}`}>
                  <line
                    x1={PAD.left}
                    y1={yForMag(db)}
                    x2={W - PAD.right}
                    y2={yForMag(db)}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={PAD.left - 8}
                    y={yForMag(db) + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fill="var(--text-muted)"
                  >
                    {db} dB
                  </text>
                </g>
              ))}
              {decadeTicks.map((f) => (
                <text
                  key={`sw-f-${f}`}
                  x={xForFreq(f)}
                  y={H_MAG + 10}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--text-muted)"
                >
                  {formatSi(f, 'Hz', 1)}
                </text>
              ))}
              {sweepCurves.map((curve) => {
                const path = curve.result.points
                  .map(
                    (p, i) =>
                      `${i === 0 ? 'M' : 'L'} ${xForFreq(p.freqHz).toFixed(1)} ${yForMag(p.magDb).toFixed(1)}`
                  )
                  .join(' ');
                return (
                  <path
                    key={curve.label}
                    d={path}
                    fill="none"
                    stroke={curve.color}
                    strokeWidth="2"
                  />
                );
              })}
            </svg>
            )}

            <div className="flex flex-wrap items-center gap-4 mt-3 pt-3 border-t border-[var(--border-subtle)] text-xs font-mono">
              {sweepCurves.map((c) => (
                <span key={c.label} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span className="w-3 h-0.5" style={{ backgroundColor: c.color }} />
                  {c.label}
                  <span className="text-[var(--text-muted)]">
                    (fc: {c.result.fcHz ? formatSi(c.result.fcHz, 'Hz', 2) : '—'})
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 max-w-4xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Üretilen SPICE Netlist (ngspice Uyumlu .cir Çıktısı)', 'Generated SPICE Netlist (ngspice Compatible .cir)')}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)]">
                  SHA-256 Provenance: {acResult.netlistHash}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyNetlist}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? L('Kopyalandı', 'Copied') : L('Kopyala', 'Copy')}
                </button>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {L('ProjectGraph Senkron', 'ProjectGraph Synced')}
                </span>
              </div>
            </div>
            <pre className="p-3.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] overflow-x-auto leading-relaxed">
              {acResult.netlist}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
