import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, FlipHorizontal2, RotateCcw, XCircle, ZoomIn, ZoomOut } from 'lucide-react';
import type { CamReport } from '../core/camVerify';
import type { PolyMm } from '../core/geometry';
import { localizeText, type Language } from '../core/i18n';
import { COPPER_LAYER_COLORS, getActiveCopperLayers, nmToMm } from '../core/library';
import type { ProjectGraph } from '../core/types';

interface GerberCamViewerProps {
  lang: Language;
  project: ProjectGraph;
  /** Result of reading the generated files back; the viewer draws nothing else */
  cam: CamReport;
}

const ring = (p: PolyMm) => `M${p.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`).join('L')}Z`;
const regionPath = (polys: PolyMm[]) => polys.map(ring).join('');

const FILE_COLORS: Record<string, string> = {
  'F.Mask': '#8B5CF6',
  'B.Mask': '#6366F1',
  'F.Paste': '#94A3B8',
  'B.Paste': '#64748B',
  'F.SilkS': '#E2E8F0',
  'B.SilkS': '#7DD3FC',
  'Edge.Cuts': '#FACC15',
};

export const GerberCamViewer: React.FC<GerberCamViewerProps> = ({ lang, project, cam }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const copper = useMemo(() => getActiveCopperLayers(project.pcb.stackup), [project.pcb.stackup]);
  const [hidden, setHidden] = useState<Record<string, boolean>>({
    'F.Mask': true, 'B.Mask': true, 'F.Paste': true, 'B.Paste': true, 'B.SilkS': true,
    'B.Cu': true, 'In1.Cu': true, 'In2.Cu': true, 'In3.Cu': true, 'In4.Cu': true, 'In5.Cu': true, 'In6.Cu': true,
  });
  const [mirror, setMirror] = useState(false);
  const [zoom, setZoom] = useState(1);

  const boardW = nmToMm(project.pcb.widthNm);
  const boardH = nmToMm(project.pcb.heightNm);
  const m = 4;
  const vbW = (boardW + m * 2) / zoom;
  const vbH = (boardH + m * 2) / zoom;

  const paths = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [name, file] of Object.entries(cam.layers)) {
      if (name !== 'Edge.Cuts') out[name] = regionPath(file.region);
    }
    return out;
  }, [cam]);
  const profile = cam.layers['Edge.Cuts']?.strokes ?? [];

  const items = [
    ...copper.map((l) => ({ id: l as string, color: COPPER_LAYER_COLORS[l] })),
    ...Object.entries(FILE_COLORS).map(([id, color]) => ({ id, color })),
    { id: 'Drill', color: '#F43F5E' },
  ];
  const order = [...copper].reverse() as string[];
  const minDrill = Math.min(...[...cam.holes.pth, ...cam.holes.npth].map((h) => h.diaMm));

  return (
    <div
      data-testid="gerber-cam-viewer"
      className="shrink-0 border border-[var(--border-hairline)] rounded bg-[var(--bg-panel)] overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            {L('CAM İnceleyici: üretilen dosyaların kendisi', 'CAM viewer: the generated files themselves')}
          </h3>
          <span
            data-testid="cam-verify-badge"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
              cam.ok
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-400'
                : 'border-rose-500/45 bg-rose-500/12 text-rose-400'
            }`}
          >
            {cam.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
            {cam.ok
              ? L(
                  `Netlist eşleşti: ${cam.netsChecked} ağ, ${cam.padsChecked} pad`,
                  `Netlist matches: ${cam.netsChecked} nets, ${cam.padsChecked} pads`
                )
              : L('Dosyalar şematikle eşleşmiyor', 'Files do not match the schematic')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            data-testid="cam-mirror-btn"
            onClick={() => setMirror((v) => !v)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] ${
              mirror
                ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FlipHorizontal2 className="w-3 h-3" />
            {mirror ? L('Alttan bakış', 'Bottom view') : L('Üstten bakış', 'Top view')}
          </button>
          {(
            [
              ['CAM Zoom Out', ZoomOut, () => setZoom((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))],
              ['CAM Zoom In', ZoomIn, () => setZoom((z) => Math.min(8, Number((z * 1.25).toFixed(2))))],
              ['CAM Reset Zoom', RotateCcw, () => { setZoom(1); setMirror(false); }],
            ] as const
          ).map(([label, Icon, run]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onClick={run}
              className="p-1 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Icon className="w-3 h-3" />
            </button>
          ))}
        </div>
      </div>

      {cam.findings.length > 0 && (
        <ul data-testid="cam-findings" className="px-4 py-2 space-y-1 border-b border-[var(--border-subtle)] text-xs">
          {cam.findings.slice(0, 8).map((f, i) => (
            <li key={i} className={f.severity === 'error' ? 'text-rose-400' : 'text-amber-400'}>
              {lang === 'tr' ? f.message : f.messageEn}
            </li>
          ))}
          {cam.findings.length > 8 && (
            <li className="text-[var(--text-muted)]">
              {L(`ve ${cam.findings.length - 8} bulgu daha`, `and ${cam.findings.length - 8} more`)}
            </li>
          )}
        </ul>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[170px_1fr]">
        <div className="border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] p-2 bg-[var(--bg-shell)] space-y-0.5">
          {items.map((it) => {
            const on = !hidden[it.id];
            return (
              <button
                key={it.id}
                type="button"
                data-testid={`cam-layer-${it.id}`}
                aria-pressed={on}
                onClick={() => setHidden((h) => ({ ...h, [it.id]: !h[it.id] }))}
                className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                  on
                    ? 'bg-[var(--bg-panel)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]/40'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: it.color, opacity: on ? 1 : 0.3 }} />
                  {it.id}
                </span>
                {on ? <Eye className="w-3 h-3 text-[#20B1C8]" /> : <EyeOff className="w-3 h-3 opacity-50" />}
              </button>
            );
          })}
        </div>

        <div className="bg-[#060A11] flex flex-col">
          <div className="h-[420px] w-full overflow-hidden">
            <svg
              className="w-full h-full"
              viewBox={`${boardW / 2 - vbW / 2} ${boardH / 2 - vbH / 2} ${vbW} ${vbH}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {/* File space is Y-up; mirroring turns the board over */}
              <g transform={`${mirror ? `translate(${boardW} 0) scale(-1 1) ` : ''}translate(0 ${boardH}) scale(1 -1)`}>
                {profile.map((s, i) => (
                  <path key={i} d={ring(s.points)} fill={i === 0 ? '#0B131E' : '#060A11'} />
                ))}
                {order.map((l) =>
                  hidden[l] || !paths[l] ? null : (
                    <path key={l} data-testid={`cam-image-${l}`} d={paths[l]} fillRule="evenodd" fill={COPPER_LAYER_COLORS[l as keyof typeof COPPER_LAYER_COLORS]} fillOpacity="0.85" />
                  )
                )}
                {Object.entries(FILE_COLORS).map(([id, color]) =>
                  hidden[id] || !paths[id] ? null : (
                    <path key={id} d={paths[id]} fillRule="evenodd" fill={color} fillOpacity={id.endsWith('SilkS') ? 0.95 : 0.5} />
                  )
                )}
                {!hidden['Edge.Cuts'] &&
                  profile.map((s, i) => (
                    <path key={i} d={ring(s.points)} fill="none" stroke="#FACC15" strokeWidth={Math.max(0.15, s.widthMm)} />
                  ))}
                {!hidden.Drill &&
                  [...cam.holes.pth.map((h) => ({ h, c: '#F43F5E' })), ...cam.holes.npth.map((h) => ({ h, c: '#FACC15' }))].map(({ h, c }, i) => (
                    <path key={i} d={ring(h.poly)} fill="#060A11" stroke={c} strokeWidth="0.1" />
                  ))}
                {cam.findings.map((f, i) =>
                  f.atMm ? (
                    <circle key={i} cx={f.atMm.x} cy={boardH - f.atMm.y} r="1.4" fill="none" stroke={f.severity === 'error' ? '#F43F5E' : '#F59E0B'} strokeWidth="0.3" />
                  ) : null
                )}
              </g>
            </svg>
          </div>
          <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums text-[var(--text-secondary)]">
            <span>
              {L('Kart', 'Board')} {boardW.toFixed(1)} × {boardH.toFixed(1)} mm, {copper.length}L
            </span>
            <span>
              {L('Kaplamalı delik', 'Plated holes')} {cam.platedHoles}
            </span>
            <span>
              {L('Kaplamasız delik', 'Non-plated holes')} {cam.nonPlatedHoles}
            </span>
            {Number.isFinite(minDrill) && (
              <span>
                {L('En küçük delik', 'Smallest hole')} {minDrill.toFixed(2)} mm
              </span>
            )}
            {copper.map((l) => (
              <span key={l}>
                {l} {((100 * (cam.copperAreaMm2[l] ?? 0)) / (boardW * boardH)).toFixed(0)}% {L('bakır', 'copper')}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
