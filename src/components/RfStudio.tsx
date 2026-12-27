import React, { useMemo, useState } from 'react';
import { Upload, Download, AlertTriangle } from 'lucide-react';
import { TOUCHSTONE_FIXTURES } from '../core/library';
import {
  cAbs,
  cArgDeg,
  calculateMicrostrip,
  calculateRfLoadMetrics,
  formatSi,
  parseTouchstone,
} from '../core/math';
import type { TouchstoneDataset } from '../core/types';
import { localizeText, type Language } from '../core/i18n';

interface RfStudioProps {
  lang: Language;
  onDownloadText: (filename: string, content: string) => void;
}

export const RfStudio: React.FC<RfStudioProps> = ({ lang, onDownloadText }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  // Interactive Load Impedance Calculator
  const [z0, setZ0] = useState<number>(50);
  const [rlOhm, setRlOhm] = useState<number>(50);
  const [xlOhm, setXlOhm] = useState<number>(0);

  // Touchstone dataset state
  const [fixtureKey, setFixtureKey] = useState<string>('demo_lpf_50mhz');
  const [customTouchstone, setCustomTouchstone] = useState<{ name: string; content: string } | null>(null);
  const [touchstoneError, setTouchstoneError] = useState<string | null>(null);
  const [selectedFreqIdx, setSelectedFreqIdx] = useState<number>(6);

  // Microstrip Calculator state
  const [rfSubTab, setRfSubTab] = useState<'smith' | 'microstrip'>('smith');
  const [msWidth, setMsWidth] = useState<number>(3.0);
  const [msHeight, setMsHeight] = useState<number>(1.6);
  const [msEr, setMsEr] = useState<number>(4.4);
  const [msTanD, setMsTanD] = useState<number>(0.02);
  const [msFreqGHz, setMsFreqGHz] = useState<number>(2.4);
  const [msLenMm, setMsLenMm] = useState<number>(17.2);

  const loadMetrics = useMemo(
    () => calculateRfLoadMetrics(rlOhm, xlOhm, z0),
    [rlOhm, xlOhm, z0]
  );

  const touchstone: TouchstoneDataset = useMemo(() => {
    if (customTouchstone) {
      return parseTouchstone(customTouchstone.content, customTouchstone.name);
    }
    const fix = TOUCHSTONE_FIXTURES[fixtureKey] ?? TOUCHSTONE_FIXTURES.demo_lpf_50mhz;
    return parseTouchstone(fix.content, `${fixtureKey}.s2p`);
  }, [fixtureKey, customTouchstone]);

  const activePoint =
    touchstone.points[Math.min(selectedFreqIdx, Math.max(0, touchstone.points.length - 1))] ?? null;

  const microstrip = useMemo(
    () =>
      calculateMicrostrip({
        widthMm: msWidth,
        heightMm: msHeight,
        er: msEr,
        tanDelta: msTanD,
        freqGHz: msFreqGHz,
        lengthMm: msLenMm,
      }),
    [msWidth, msHeight, msEr, msTanD, msFreqGHz, msLenMm]
  );

  const handleUploadTouchstone = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const parsed = parseTouchstone(reader.result, file.name);
        if (parsed.points.length === 0) {
          setTouchstoneError(
            L(
              `"${file.name}" dosyasında geçerli Touchstone frekans noktası okunamadı. # GHz S RI/MA/DB R 50 biçimini doğrulayın.`,
              `No valid frequency points parsed from "${file.name}". Verify # GHz S RI/MA/DB R 50 format.`
            )
          );
          return;
        }
        setTouchstoneError(null);
        setCustomTouchstone({ name: file.name, content: reader.result });
        setSelectedFreqIdx(0);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Smith Chart SVG Geometry (Radius R = 155, Center (180, 180))
  const SC_CX = 180;
  const SC_CY = 180;
  const SC_R = 152;
  const toSmith = (re: number, im: number) => ({
    x: SC_CX + Math.max(-1.15, Math.min(1.15, re)) * SC_R,
    y: SC_CY - Math.max(-1.15, Math.min(1.15, im)) * SC_R,
  });

  const s11TracePath = useMemo(() => {
    if (touchstone.points.length === 0) return '';
    return touchstone.points
      .map((pt, idx) => {
        const p = toSmith(pt.s11.re, pt.s11.im);
        return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, [touchstone]);

  const liveMarker = toSmith(loadMetrics.gamma.re, loadMetrics.gamma.im);
  const s11Marker = activePoint ? toSmith(activePoint.s11.re, activePoint.s11.im) : null;

  // S-parameter dB chart helper
  const SW = 480;
  const SH = 165;
  const SPAD = { left: 48, right: 16, top: 12, bottom: 24 };

  return (
    <div className="flex flex-col h-full w-full bg-[var(--bg-canvas)] overflow-hidden">
      {/* RF Studio Top Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-x-auto">
        <div className="flex items-center gap-1 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setRfSubTab('smith')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              rfSubTab === 'smith'
                ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Smith Chart & S-Parametre (Touchstone)
          </button>
          <button
            type="button"
            onClick={() => setRfSubTab('microstrip')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              rfSubTab === 'microstrip'
                ? 'bg-[#20B1C8]/20 text-[#20B1C8]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {L('Mikroşerit Hat Hesaplayıcı', 'Microstrip Line Calculator')}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label={L('Touchstone Referans Dosyası Seç', 'Select Touchstone Fixture')}
            value={customTouchstone ? '__custom__' : fixtureKey}
            onChange={(e) => {
              if (e.target.value !== '__custom__') {
                setTouchstoneError(null);
                setCustomTouchstone(null);
                setFixtureKey(e.target.value);
                setSelectedFreqIdx(4);
              }
            }}
            className="text-xs px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          >
            {Object.entries(TOUCHSTONE_FIXTURES).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
            {customTouchstone && (
              <option value="__custom__">
                {customTouchstone.name} ({L('Yüklendi', 'Loaded')})
              </option>
            )}
          </select>

          <label className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            {L('.s1p / .s2p Yükle', 'Load .s1p / .s2p')}
            <input
              type="file"
              accept=".s1p,.s2p,.txt"
              onChange={handleUploadTouchstone}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const content =
                customTouchstone?.content ?? TOUCHSTONE_FIXTURES[fixtureKey].content;
              onDownloadText(touchstone.name, content);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {L('İndir', 'Download')}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {touchstoneError && (
          <div
            data-testid="rf-touchstone-error"
            className="max-w-6xl flex items-center justify-between gap-3 px-3.5 py-2.5 rounded border border-rose-500/45 bg-rose-500/12 text-xs text-rose-300"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{touchstoneError}</span>
            </div>
            <button
              type="button"
              onClick={() => setTouchstoneError(null)}
              className="px-2 py-0.5 rounded border border-rose-500/35 text-[11px] hover:bg-rose-500/20"
            >
              {L('Kapat', 'Dismiss')}
            </button>
          </div>
        )}
        {rfSubTab === 'smith' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 max-w-6xl">
            {/* Left Column: Interactive Smith Chart */}
            <div className="xl:col-span-5 border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4 flex flex-col items-center">
              <div className="w-full flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {L('İnteraktif Empedans Smith Grafiği', 'Interactive Impedance Smith Chart')}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)]">
                    Z₀ = {z0} Ω · {L('İz', 'Trace')}: {touchstone.name} ({touchstone.paramFormat})
                  </div>
                </div>
                {z0 !== touchstone.z0 && (
                  <span className="text-[11px] text-amber-400">
                    {L('Z₀ farkı', 'Z₀ mismatch')} ({touchstone.z0} Ω)
                  </span>
                )}
              </div>

              <svg
                viewBox="0 0 360 360"
                className="w-full max-w-[360px] h-auto"
                data-testid="smith-chart-svg"
              >
                <defs>
                  <clipPath id="smith-clip">
                    <circle cx={SC_CX} cy={SC_CY} r={SC_R} />
                  </clipPath>
                </defs>

                {/* Outer unit circle |Γ|=1 */}
                <circle
                  cx={SC_CX}
                  cy={SC_CY}
                  r={SC_R}
                  fill="var(--bg-shell)"
                  stroke="var(--border-hairline)"
                  strokeWidth="1.5"
                />

                {/* Constant Resistance Circles r = 0.2, 0.5, 1, 2, 5 */}
                <g clipPath="url(#smith-clip)">
                  {[0.2, 0.5, 1, 2, 5].map((r) => {
                    const cx = SC_CX + (r / (1 + r)) * SC_R;
                    const rad = (1 / (1 + r)) * SC_R;
                    return (
                      <circle
                        key={`r-${r}`}
                        cx={cx}
                        cy={SC_CY}
                        r={rad}
                        fill="none"
                        stroke={r === 1 ? '#20B1C8' : 'var(--border-hairline)'}
                        strokeOpacity={r === 1 ? '0.42' : '0.45'}
                        strokeWidth={r === 1 ? '1.2' : '0.8'}
                      />
                    );
                  })}

                  {/* Constant Reactance Arcs x = ±0.2, ±0.5, ±1, ±2, ±5 */}
                  {[0.2, 0.5, 1, 2, 5].map((x) => {
                    const rad = (1 / x) * SC_R;
                    const cx = SC_CX + SC_R;
                    return (
                      <g key={`x-${x}`}>
                        <circle
                          cx={cx}
                          cy={SC_CY - rad}
                          r={rad}
                          fill="none"
                          stroke="var(--border-hairline)"
                          strokeOpacity="0.4"
                          strokeWidth="0.8"
                        />
                        <circle
                          cx={cx}
                          cy={SC_CY + rad}
                          r={rad}
                          fill="none"
                          stroke="var(--border-hairline)"
                          strokeOpacity="0.4"
                          strokeWidth="0.8"
                        />
                      </g>
                    );
                  })}

                  {/* Horizontal Real Axis */}
                  <line
                    x1={SC_CX - SC_R}
                    y1={SC_CY}
                    x2={SC_CX + SC_R}
                    y2={SC_CY}
                    stroke="var(--border-hairline)"
                    strokeWidth="1"
                  />

                  {/* Touchstone S11 Sweep Trace */}
                  {s11TracePath && (
                    <path
                      d={s11TracePath}
                      fill="none"
                      stroke="#20B1C8"
                      strokeWidth="2.2"
                    />
                  )}
                </g>

                {/* Key Smith Labels */}
                <text x={SC_CX - SC_R - 4} y={SC_CY + 3} textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                  0
                </text>
                <text x={SC_CX + SC_R + 4} y={SC_CY + 3} textAnchor="start" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                  ∞
                </text>
                <text x={SC_CX} y={SC_CY - SC_R - 6} textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                  +j1 (Endüktif)
                </text>
                <text x={SC_CX} y={SC_CY + SC_R + 13} textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                  −j1 (Kapasitif)
                </text>

                {/* Active Touchstone Frequency Marker */}
                {s11Marker && (
                  <circle
                    cx={s11Marker.x}
                    cy={s11Marker.y}
                    r="4.5"
                    fill="#20B1C8"
                    stroke="#F4F7FA"
                    strokeWidth="1.5"
                  />
                )}

                {/* Interactive Load Impedance Marker (Gold) */}
                <g data-testid="smith-load-marker">
                  <circle
                    cx={liveMarker.x}
                    cy={liveMarker.y}
                    r="5.5"
                    fill="#E6A444"
                    stroke="#0B121F"
                    strokeWidth="1.6"
                  />
                </g>
              </svg>

              <div className="flex items-center gap-5 mt-2 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E6A444]" />
                  Yük Z_L ({rlOhm} {xlOhm >= 0 ? `+ j${xlOhm}` : `- j${Math.abs(xlOhm)}`} Ω)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#20B1C8]" />
                  Touchstone S11 İzi
                </span>
              </div>
            </div>

            {/* Right Column: Load Calculator + S-Parameter Chart & Stability */}
            <div className="xl:col-span-7 flex flex-col gap-4">
              {/* Passive / Active Load Impedance Calculator */}
              <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Yansıma Katsayısı (Γ), VSWR ve Geri Dönüş Kaybı Hesaplayıcı
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {[
                      { label: '50 Ω Eşleşmiş', r: 50, x: 0 },
                      { label: '75 + j25 Ω', r: 75, x: 25 },
                      { label: '25 − j50 Ω', r: 25, x: -50 },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setRlOhm(p.r);
                          setXlOhm(p.x);
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-4">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--text-muted)]">Referans Z₀ (Ω)</span>
                    <input
                      type="number"
                      aria-label="Referans Empedans Z0"
                      value={z0}
                      min={1}
                      step={5}
                      onChange={(e) => setZ0(Math.max(1, Number(e.target.value) || 50))}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--text-muted)]">Yük Direnci R_L (Ω)</span>
                    <input
                      type="number"
                      aria-label="Yük Direnci RL"
                      value={rlOhm}
                      step={5}
                      onChange={(e) => setRlOhm(Number(e.target.value) || 0)}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--text-muted)]">Reaktans X_L (jΩ)</span>
                    <input
                      type="number"
                      aria-label="Yük Reaktansı XL"
                      value={xlOhm}
                      step={5}
                      onChange={(e) => setXlOhm(Number(e.target.value) || 0)}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                    />
                  </label>
                </div>

                {loadMetrics.isActive && (
                  <div className="mb-3 flex items-center gap-2 px-3 py-1.5 rounded border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Aktif bölge tespit edildi (|Γ| &gt; 1): Negatif dirençli ağlar pasif Smith dairesinin dışındadır.
                  </div>
                )}

                <div className="grid grid-cols-4 gap-3 pt-3 border-t border-[var(--border-subtle)]">
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">|Γ| & Faz</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]" data-testid="rf-gamma-val">
                      {loadMetrics.gammaMag.toFixed(4)}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      ∠ {loadMetrics.gammaPhaseDeg.toFixed(1)}°
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">VSWR</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-[#E6A444]" data-testid="rf-vswr-val">
                      {Number.isFinite(loadMetrics.vswr) ? `${loadMetrics.vswr.toFixed(3)} : 1` : '∞ : 1'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">(1+|Γ|)/(1−|Γ|)</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">Return Loss (RL)</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400">
                      {loadMetrics.gammaMag < 1e-9 ? '∞ dB' : `${loadMetrics.returnLossDb.toFixed(2)} dB`}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">−20·log₁₀|Γ|</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">S11 (dB)</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-[#20B1C8]">
                      {loadMetrics.gammaMag < 1e-9 ? '−∞ dB' : `${loadMetrics.s11Db.toFixed(2)} dB`}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">+20·log₁₀|S11|</div>
                  </div>
                </div>
              </div>

              {/* Touchstone S11 / S21 Magnitude Plot & 2-Port Stability */}
              <div className="border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Touchstone {touchstone.ports}-Port {L('S-Parametre Yanıtı', 'S-Parameter Response')} ({touchstone.name})
                  </div>
                  {activePoint && (
                    <div className="text-xs font-mono tabular-nums text-[#20B1C8]">
                      f = {formatSi(activePoint.freqHz, 'Hz', 3)} · S11 = {(20 * Math.log10(Math.max(cAbs(activePoint.s11), 1e-9))).toFixed(2)} dB
                      {activePoint.s21 && ` · S21 = ${(20 * Math.log10(Math.max(cAbs(activePoint.s21), 1e-9))).toFixed(2)} dB`}
                    </div>
                  )}
                </div>

                {touchstone.points.length === 0 && (
                  <div className="p-3 rounded border border-rose-500/40 bg-rose-500/10 text-xs text-rose-300">
                    {L(
                      'Touchstone dosyasında geçerli frekans noktası okunamadı. # GHz S RI/MA/DB R 50 biçimini doğrulayın.',
                      'No valid frequency points parsed from this Touchstone file. Verify # GHz S RI/MA/DB R 50 format.'
                    )}
                  </div>
                )}

                {touchstone.points.length > 1 && (() => {
                  const fMin = touchstone.points[0].freqHz;
                  const fMax = touchstone.points[touchstone.points.length - 1].freqHz;
                  const xF = (f: number) =>
                    SPAD.left +
                    ((f - fMin) / Math.max(fMax - fMin, 1)) * (SW - SPAD.left - SPAD.right);
                  const yDb = (db: number) => {
                    const cl = Math.max(-50, Math.min(25, db));
                    return SPAD.top + ((25 - cl) / 75) * (SH - SPAD.top - SPAD.bottom);
                  };
                  const s11Path = touchstone.points
                    .map(
                      (p, i) =>
                        `${i === 0 ? 'M' : 'L'} ${xF(p.freqHz).toFixed(1)} ${yDb(
                          20 * Math.log10(Math.max(cAbs(p.s11), 1e-9))
                        ).toFixed(1)}`
                    )
                    .join(' ');
                  const s21Path =
                    touchstone.ports === 2
                      ? touchstone.points
                          .map(
                            (p, i) =>
                              `${i === 0 ? 'M' : 'L'} ${xF(p.freqHz).toFixed(1)} ${yDb(
                                20 * Math.log10(Math.max(cAbs(p.s21!), 1e-9))
                              ).toFixed(1)}`
                          )
                          .join(' ')
                      : '';

                  return (
                    <svg
                      viewBox={`0 0 ${SW} ${SH}`}
                      className="w-full h-auto cursor-crosshair"
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const sx = ((e.clientX - rect.left) / rect.width) * SW;
                        const frac = Math.max(
                          0,
                          Math.min(1, (sx - SPAD.left) / (SW - SPAD.left - SPAD.right))
                        );
                        setSelectedFreqIdx(
                          Math.round(frac * (touchstone.points.length - 1))
                        );
                      }}
                    >
                      {[20, 0, -10, -20, -30, -40, -50].map((db) => (
                        <g key={`sp-db-${db}`}>
                          <line
                            x1={SPAD.left}
                            y1={yDb(db)}
                            x2={SW - SPAD.right}
                            y2={yDb(db)}
                            stroke="var(--border-subtle)"
                            strokeDasharray={db === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={SPAD.left - 6}
                            y={yDb(db) + 3}
                            textAnchor="end"
                            fontSize="9.5"
                            fontFamily="JetBrains Mono, monospace"
                            fill="var(--text-muted)"
                          >
                            {db}
                          </text>
                        </g>
                      ))}
                      <path d={s11Path} fill="none" stroke="#20B1C8" strokeWidth="2" />
                      {s21Path && (
                        <path d={s21Path} fill="none" stroke="#E6A444" strokeWidth="2" />
                      )}
                      {activePoint && (
                        <line
                          x1={xF(activePoint.freqHz)}
                          y1={SPAD.top}
                          x2={xF(activePoint.freqHz)}
                          y2={SH - SPAD.bottom}
                          stroke="#F4F7FA"
                          strokeOpacity="0.4"
                          strokeDasharray="2 2"
                        />
                      )}
                      <text x={SPAD.left} y={SH - 6} fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                        {formatSi(fMin, 'Hz', 2)}
                      </text>
                      <text x={SW - SPAD.right} y={SH - 6} textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">
                        {formatSi(fMax, 'Hz', 2)}
                      </text>
                    </svg>
                  );
                })()}

                {/* 2-Port Stability Readout (Rollett K, |Δ|, μ) */}
                {activePoint && touchstone.ports === 2 && (
                  <div className="grid grid-cols-4 gap-3 pt-3 mt-2 border-t border-[var(--border-subtle)] text-xs">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Rollett K</div>
                      <div className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                        {activePoint.kFactor !== undefined && Number.isFinite(activePoint.kFactor)
                          ? activePoint.kFactor.toFixed(3)
                          : '∞'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">|Δ|</div>
                      <div className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                        {activePoint.deltaMag !== undefined ? activePoint.deltaMag.toFixed(3) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Edwards-Sinsky μ</div>
                      <div className="font-mono font-semibold tabular-nums text-[#20B1C8]">
                        {activePoint.muFactor !== undefined && Number.isFinite(activePoint.muFactor)
                          ? activePoint.muFactor.toFixed(3)
                          : '∞'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Kararlılık Durumu</div>
                      <div
                        className={`font-medium ${
                          (activePoint.kFactor ?? 0) >= 1 && (activePoint.deltaMag ?? 1) < 1
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {(activePoint.kFactor ?? 0) >= 1 && (activePoint.deltaMag ?? 1) < 1
                          ? 'Koşulsuz Kararlı'
                          : 'Koşullu Kararlı'}
                      </div>
                    </div>
                  </div>
                )}

                {activePoint && (
                  <div className="mt-2 text-[11px] font-mono text-[var(--text-muted)]">
                    S11 Faz: {cArgDeg(activePoint.s11).toFixed(1)}°
                    {activePoint.s21 && ` · S21 Faz: ${cArgDeg(activePoint.s21).toFixed(1)}°`}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Microstrip Line Calculator */
          <div className="max-w-4xl border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] p-5">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Mikroşerit İletim Hattı Sentez & Analiz Aracı (Hammerstad-Jensen)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                PCB stackup parametrelerinden karakteristik empedans Z₀, etkin dielektrik sabiti ε_eff, kılavuz dalga boyu λg ve çeyrek dalga uzunluğunu hesaplar.
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-5">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Hat Genişliği W (mm)</span>
                <input
                  type="number"
                  aria-label="Mikroşerit Genişlik W"
                  step={0.1}
                  min={0.1}
                  value={msWidth}
                  onChange={(e) => setMsWidth(Math.max(0.05, Number(e.target.value) || 0.1))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Dielektrik Kalınlık h (mm)</span>
                <input
                  type="number"
                  aria-label="Dielektrik Kalınlık h"
                  step={0.1}
                  min={0.1}
                  value={msHeight}
                  onChange={(e) => setMsHeight(Math.max(0.05, Number(e.target.value) || 0.1))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Bağıl Dielektrik εr</span>
                <input
                  type="number"
                  aria-label="Bağıl Dielektrik Sabiti"
                  step={0.1}
                  min={1}
                  value={msEr}
                  onChange={(e) => setMsEr(Math.max(1, Number(e.target.value) || 1))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Kayıp Tanjantı tanδ</span>
                <input
                  type="number"
                  step={0.001}
                  min={0}
                  value={msTanD}
                  onChange={(e) => setMsTanD(Math.max(0, Number(e.target.value) || 0))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Çalışma Frekansı (GHz)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.01}
                  value={msFreqGHz}
                  onChange={(e) => setMsFreqGHz(Math.max(0.01, Number(e.target.value) || 1))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--text-muted)]">Fiziksel Uzunluk L (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  value={msLenMm}
                  onChange={(e) => setMsLenMm(Math.max(0.1, Number(e.target.value) || 1))}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[var(--text-primary)]"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 mb-5 text-xs">
              <span className="text-[var(--text-muted)]">Hızlı Preset:</span>
              <button
                type="button"
                onClick={() => {
                  setMsWidth(3.0);
                  setMsHeight(1.6);
                  setMsEr(4.4);
                  setMsTanD(0.02);
                  setMsFreqGHz(2.4);
                }}
                className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                FR-4 1.6 mm (50 Ω)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMsWidth(1.1);
                  setMsHeight(0.508);
                  setMsEr(3.48);
                  setMsTanD(0.0037);
                  setMsFreqGHz(5.8);
                }}
                className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Rogers RO4350B 0.508 mm (50 Ω)
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 pt-4 border-t border-[var(--border-hairline)]">
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Karakteristik Empedans Z₀</div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-[#E6A444]" data-testid="ms-z0-val">
                  {microstrip.z0Ohm.toFixed(2)} <span className="text-xs text-[var(--text-muted)]">Ω</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Etkin Dielektrik ε_eff</div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {microstrip.erEff.toFixed(3)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Çeyrek Dalga λg/4</div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-[#20B1C8]">
                  {microstrip.quarterWaveMm.toFixed(2)} <span className="text-xs text-[var(--text-muted)]">mm</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Kılavuz Dalga Boyu λg</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {microstrip.lambdaGMm.toFixed(2)} mm
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Elektriksel Uzunluk (L={msLenMm} mm)</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {microstrip.electricalLenDeg.toFixed(1)}°
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Toplam Hat Kaybı (αc + αd)</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--text-secondary)]">
                  {(microstrip.conductorLossDbPerCm + microstrip.dielectricLossDbPerCm).toFixed(4)} dB/cm
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
