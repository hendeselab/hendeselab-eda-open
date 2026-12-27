/** Pick a footprint that is placed straight on the board (mounting hole, fiducial, connector shell …) */
import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Language } from '../../core/i18n';
import { getAllFootprints } from '../../core/library';
import type { FootprintDefinition } from '../../core/types';
import { PX_PER_MM } from './BoardDrawings';

export const PadPreview: React.FC<{ def: FootprintDefinition; className?: string }> = ({ def, className }) => {
  const w = def.courtyardW + 0.6;
  const h = def.courtyardH + 0.6;
  return (
    <svg viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} className={className} aria-hidden="true">
      <FootprintGhost def={def} scale={1} />
    </svg>
  );
};

export const FootprintGhost: React.FC<{ def: FootprintDefinition; scale?: number }> = ({ def, scale = PX_PER_MM }) => (
  <g transform={`scale(${scale})`}>
    <rect x={-def.courtyardW / 2} y={-def.courtyardH / 2} width={def.courtyardW} height={def.courtyardH} fill="none" stroke="#94A3B8" strokeWidth={0.06} strokeDasharray="0.3 0.2" />
    {def.pads.map((p, i) => (
      <g key={i}>
        <rect x={p.xMm - p.widthMm / 2} y={p.yMm - p.heightMm / 2} width={p.widthMm} height={p.heightMm} rx={p.shape === 'rect' ? 0 : Math.min(p.widthMm, p.heightMm) / 2} fill="#E6A444" />
        {p.drillMm > 0 && <circle cx={p.xMm} cy={p.yMm} r={p.drillMm / 2} fill="#0B121F" />}
      </g>
    ))}
  </g>
);

export const FootprintPicker: React.FC<{
  lang: Language;
  custom?: Record<string, FootprintDefinition>;
  onPick: (id: string) => void;
  onClose: () => void;
}> = ({ lang, custom, onPick, onClose }) => {
  const tr = lang === 'tr';
  const [query, setQuery] = useState('');
  const all = useMemo(() => {
    // Board-only parts come first: they are what this tool is mostly used for
    const rank = (d: FootprintDefinition) => (/mount|hole|fid/i.test(`${d.id} ${d.name}`) ? 0 : 1);
    return Object.values(getAllFootprints(custom)).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  }, [custom]);
  const q = query.trim().toLowerCase();
  const list = all.filter((d) => `${d.id} ${d.name}`.toLowerCase().includes(q));
  return (
    <div data-testid="pcb-fp-picker" className="absolute top-2 right-2 z-30 w-[min(290px,calc(100%-16px))] max-h-[calc(100%-16px)] flex flex-col rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-2.5 text-[11px] gap-2">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs text-[var(--text-primary)]">{tr ? 'Karta footprint yerleştir' : 'Place footprint on board'}</span>
        <button type="button" aria-label={tr ? 'Kapat' : 'Close'} onClick={onClose} className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-[10.5px] text-[var(--text-muted)]">
        {tr ? 'Montaj deliği gibi şematikte sembolü olmayan parçalar için. Elektriksel parçaları şematikten ekleyin.' : 'For parts without a schematic symbol, such as mounting holes. Add electrical parts in the schematic.'}
      </p>
      <input
        autoFocus
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        placeholder={tr ? 'Footprint ara' : 'Find footprint'}
        className="px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
      />
      <div className="overflow-y-auto min-h-0">
        {list.map((d) => (
          <button key={d.id} type="button" data-testid={`pcb-fp-pick-${d.id}`} onClick={() => onPick(d.id)} className="w-full flex items-center gap-2 px-1 py-0.5 rounded text-left hover:bg-[var(--bg-hover)]">
            <PadPreview def={d} className="w-7 h-7 shrink-0 rounded bg-[#0E2923]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-[var(--text-primary)]">{d.id}</span>
              <span className="block truncate text-[10px] text-[var(--text-muted)]">{d.pads.length} pad · {d.courtyardW.toFixed(1)} × {d.courtyardH.toFixed(1)} mm</span>
            </span>
          </button>
        ))}
        {list.length === 0 && <div className="py-2 text-[var(--text-muted)]">{tr ? 'Eşleşen footprint yok' : 'No matching footprint'}</div>}
      </div>
    </div>
  );
};
