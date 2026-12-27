import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import {
  type GridStep,
  MAX_GRID_MM,
  MIN_GRID_MM,
  clampGrid,
  formatLength,
  formatStep,
  gridChoices,
  gridStep,
  parseLength,
  sameStep,
  stepGrid,
  withStep,
} from '../../core/pcbGrid';
import type { Language } from '../../core/i18n';
import type { PcbGridConfig, PcbGridTarget } from '../../core/types';

const field =
  'px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono tabular-nums text-[11px] text-[var(--text-primary)] min-w-0 w-full';

/** Length input that accepts "0,25", "10mil" or "0.1in" and commits on Enter or blur */
export const LengthInput: React.FC<{
  valueMm: number;
  unit: PcbGridConfig['unit'];
  onCommit: (mm: number) => void;
  testId?: string;
  label: string;
  min?: number;
  max?: number;
  disabled?: boolean;
}> = ({ valueMm, unit, onCommit, testId, label, min = -10000, max = 10000, disabled }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null ? valueMm : parseLength(draft, unit);
  const bad = parsed === null || parsed < min - 1e-9 || parsed > max + 1e-9;
  const commit = () => {
    if (draft !== null && !bad && parsed !== null && Math.abs(parsed - valueMm) > 1e-7) onCommit(parsed);
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      aria-invalid={bad}
      data-testid={testId}
      disabled={disabled}
      value={draft ?? formatLength(valueMm, unit, false)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
      className={`${field} text-right disabled:opacity-50 ${bad ? 'border-rose-500' : ''}`}
    />
  );
};

export const GridPanel: React.FC<{
  lang: Language;
  grid: PcbGridConfig;
  onChange: (next: PcbGridConfig) => void;
  onPickOrigin: () => void;
  onClose: () => void;
}> = ({ lang, grid, onChange, onPickOrigin, onClose }) => {
  const tr = lang === 'tr';
  const cur = gridStep(grid);
  const choices = gridChoices(grid);
  const [linked, setLinked] = useState(Math.abs(cur.xMm - cur.yMm) < 1e-6);
  const isCustom = (s: GridStep) => (grid.customStepsMm ?? []).some((c) => sameStep(c, s));
  const known = choices.some((s) => sameStep(s, cur));
  const set = (patch: Partial<PcbGridConfig>) => onChange({ ...grid, ...patch });
  const TARGETS: Array<[PcbGridTarget, string]> = [
    ['footprints', tr ? 'Footprint' : 'Footprints'],
    ['tracks', tr ? 'Bakır yol' : 'Tracks'],
    ['vias', 'Via'],
    ['graphics', tr ? 'Çizim' : 'Graphics'],
    ['text', tr ? 'Metin' : 'Text'],
  ];
  const seg = <T extends string>(value: T, options: Array<[T, string]>, onPick: (v: T) => void, prefix: string) => (
    <div className="flex gap-0.5 p-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)]">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          data-testid={`${prefix}-${id}`}
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className={`flex-1 py-0.5 px-1 rounded text-[10.5px] ${
            value === id ? 'bg-[#20B1C8] text-[#0B121F] font-bold' : 'text-[var(--text-secondary)]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <div
      data-testid="pcb-grid-popover"
      className="absolute top-2 left-2 z-30 w-[min(300px,calc(100%-16px))] max-h-[calc(100%-16px)] overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-2.5 text-[11px] space-y-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs text-[var(--text-primary)]">{tr ? 'Grid ayarları' : 'Grid settings'}</span>
        <button type="button" aria-label={tr ? 'Kapat' : 'Close'} onClick={onClose} className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {seg(grid.unit, [['mm', 'mm'], ['mil', 'mil'], ['in', 'in']], (unit) => set({ unit }), 'grid-unit')}
        {seg(
          grid.style,
          [['lines', tr ? 'Çizgi' : 'Lines'], ['dots', tr ? 'Nokta' : 'Dots'], ['cross', tr ? 'Artı' : 'Cross']],
          (style) => set({ style }),
          'grid-style'
        )}
      </div>

      <div className="flex items-center gap-1">
        <select
          data-testid="grid-step-select"
          aria-label={tr ? 'Grid adımı' : 'Grid step'}
          value={known ? choices.findIndex((s) => sameStep(s, cur)) : -1}
          onChange={(e) => {
            const s = choices[Number(e.target.value)];
            if (!s) return;
            onChange(withStep(grid, s));
            setLinked(Math.abs(s.xMm - s.yMm) < 1e-6);
          }}
          className={field}
        >
          {!known && <option value={-1}>{formatStep(cur, grid.unit)}</option>}
          {choices.map((s, i) => (
            <option key={i} value={i}>
              {formatStep(s, grid.unit)}
              {'  ('}
              {formatStep(s, grid.unit === 'mm' ? 'mil' : 'mm')}
              {')'}
              {isCustom(s) ? ' ★' : ''}
            </option>
          ))}
        </select>
        <button type="button" data-testid="grid-coarser-btn" title={tr ? 'Daha kaba (Shift+N)' : 'Coarser (Shift+N)'} onClick={() => onChange(stepGrid(grid, -1))} className="p-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]">
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button type="button" data-testid="grid-finer-btn" title={tr ? 'Daha ince (N)' : 'Finer (N)'} onClick={() => onChange(stepGrid(grid, 1))} className="p-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]">
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
          <span>
            {tr ? 'Özel adım' : 'Custom step'} ({formatLength(MIN_GRID_MM, 'mm')} – {formatLength(MAX_GRID_MM, 'mm')})
          </span>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              data-testid="grid-link-xy"
              checked={linked}
              onChange={(e) => {
                setLinked(e.target.checked);
                if (e.target.checked) onChange(withStep(grid, { xMm: cur.xMm, yMm: cur.xMm }));
              }}
              className="accent-[#20B1C8]"
            />
            X = Y
          </label>
        </div>
        <div className="flex items-center gap-1">
          <LengthInput
            label={tr ? 'Yatay grid adımı' : 'Horizontal grid step'}
            testId="grid-custom-step-input"
            valueMm={cur.xMm}
            unit={grid.unit}
            min={MIN_GRID_MM}
            max={MAX_GRID_MM}
            onCommit={(v) => onChange(withStep(grid, { xMm: v, yMm: linked ? v : cur.yMm }))}
          />
          <span className="text-[var(--text-muted)]">×</span>
          <LengthInput
            label={tr ? 'Dikey grid adımı' : 'Vertical grid step'}
            testId="grid-custom-step-y-input"
            valueMm={cur.yMm}
            unit={grid.unit}
            min={MIN_GRID_MM}
            max={MAX_GRID_MM}
            disabled={linked}
            onCommit={(v) => onChange(withStep(grid, { xMm: cur.xMm, yMm: v }))}
          />
          <button
            type="button"
            data-testid="grid-save-custom-btn"
            disabled={known}
            title={tr ? 'Listeye ekle' : 'Add to list'}
            onClick={() => set({ customStepsMm: [...(grid.customStepsMm ?? []), cur] })}
            className="p-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        {(grid.customStepsMm ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {(grid.customStepsMm ?? []).map((s, i) => (
              <span key={i} className="inline-flex items-center gap-1 px-1.5 rounded border border-[var(--border-subtle)] font-mono text-[10px]">
                <button type="button" onClick={() => onChange(withStep(grid, s))}>{formatStep(s, grid.unit)}</button>
                <button
                  type="button"
                  aria-label={tr ? 'Listeden çıkar' : 'Remove from list'}
                  onClick={() => set({ customStepsMm: (grid.customStepsMm ?? []).filter((_, k) => k !== i) })}
                  className="text-[var(--text-muted)] hover:text-rose-400"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
        <div className="text-[10.5px] text-[var(--text-muted)]">{tr ? 'Grid başlangıcı (X, Y)' : 'Grid origin (X, Y)'}</div>
        <div className="flex items-center gap-1">
          <LengthInput label="X₀" testId="grid-origin-x" valueMm={grid.originXMm} unit={grid.unit} onCommit={(v) => set({ originXMm: v })} />
          <LengthInput label="Y₀" testId="grid-origin-y" valueMm={grid.originYMm} unit={grid.unit} onCommit={(v) => set({ originYMm: v })} />
          <button type="button" data-testid="grid-pick-origin-btn" onClick={onPickOrigin} className="px-1.5 py-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] whitespace-nowrap">
            {tr ? 'Karttan seç' : 'Pick'}
          </button>
        </div>
      </div>

      <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
        <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)]">
          <input
            type="checkbox"
            data-testid="grid-overrides-toggle"
            checked={Boolean(grid.overridesEnabled)}
            onChange={(e) => set({ overridesEnabled: e.target.checked })}
            className="accent-[#20B1C8]"
          />
          {tr ? 'Nesne türüne göre ayrı grid' : 'Separate grid per object type'}
        </label>
        {grid.overridesEnabled &&
          TARGETS.map(([id, label]) => (
            <label key={id} className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">{label}</span>
              <select
                data-testid={`grid-override-${id}`}
                value={grid.overrides?.[id] ?? ''}
                onChange={(e) =>
                  set({
                    overrides: { ...grid.overrides, [id]: e.target.value ? clampGrid(Number(e.target.value)) : undefined },
                  })
                }
                className={`${field} !w-40`}
              >
                <option value="">{tr ? 'Genel grid' : 'General grid'}</option>
                {choices
                  .filter((s) => Math.abs(s.xMm - s.yMm) < 1e-6)
                  .map((s) => (
                    <option key={s.xMm} value={s.xMm}>
                      {formatStep(s, grid.unit)}
                    </option>
                  ))}
              </select>
            </label>
          ))}
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={grid.visible} onChange={(e) => set({ visible: e.target.checked })} className="accent-[#20B1C8]" />
          {tr ? 'Grid görünsün' : 'Show grid'}
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={grid.snapEnabled} onChange={(e) => set({ snapEnabled: e.target.checked })} className="accent-[#E6A444]" />
          {tr ? 'Gride yapış' : 'Snap to grid'}
        </label>
      </div>
    </div>
  );
};
