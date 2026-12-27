import React, { useEffect, useRef, useState } from 'react';
import { PanelsTopLeft, Pin, PinOff, Save, Trash2 } from 'lucide-react';
import { type PanelId, type PresetId, type RailMode, type WorkspaceLayout, PRESET_IDS, presetLayout, setPanelMode } from '../../core/workspaceLayout';
import type { LayoutApi } from './useWorkspaceLayout';
import type { PanelDef } from './WorkspaceFrame';

export const PRESET_NAMES: Record<PresetId, [string, string]> = {
  standard: ['Standart', 'Standard'],
  schematic: ['Şematik çizimi', 'Schematic drawing'],
  pcb: ['PCB yerleşim ve yol', 'PCB placement and routing'],
  review: ['Kontrol ve hata ayıklama', 'Review and debugging'],
  minimal: ['Sade: paneller kenarda', 'Minimal: panels at the edge'],
};

type Bars = WorkspaceLayout['bars'];

/** One place to show, tuck away or close every panel and bar, and to switch whole layouts */
export const PanelsMenu: React.FC<{
  tr: boolean;
  api: LayoutApi;
  available: PanelId[];
  panels: Record<PanelId, PanelDef>;
  /** Bars the current editor has */
  bars: Array<{ id: Exclude<keyof Bars, 'rail'>; title: string }>;
  opens: 'up' | 'down';
  testId: string;
}> = ({ tr, api, available, panels, bars, opens, testId }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const root = useRef<HTMLDivElement | null>(null);
  const L = (a: string, b: string) => (tr ? a : b);
  const { stored, update } = api;

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  const apply = (l: WorkspaceLayout) => {
    update(() => l);
    api.setPanelsHidden(false);
    api.setFocus(false);
    api.setFlyout(null);
  };
  const same = (l: WorkspaceLayout) => JSON.stringify(l) === JSON.stringify(stored);
  const setBars = (patch: Partial<Bars>) => update((l) => ({ ...l, bars: { ...l.bars, ...patch } }));

  const head = 'px-2 pt-2 pb-1 text-[10px] font-semibold text-[var(--text-muted)]';
  const row = 'flex items-center gap-2 px-2 py-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-primary)]';
  const small = 'p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-cyan)]';

  return (
    <div ref={root} className="relative shrink-0" data-panels-menu>
      <button
        type="button"
        data-testid={testId}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={L('Panelleri, çubukları ve düzeni seçin', 'Choose panels, bars and layout')}
        className={`inline-flex items-center gap-1.5 px-2 h-6 rounded border text-[11px] font-medium transition-colors ${
          open
            ? 'border-[var(--accent-cyan)] text-[var(--accent-cyan)] bg-[var(--bg-panel)]'
            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-panel)]'
        }`}
      >
        <PanelsTopLeft className="w-3.5 h-3.5" />
        {L('Paneller', 'Panels')}
      </button>
      {open && (
        <div
          data-testid="panels-menu"
          className={`absolute right-0 z-50 w-[270px] max-h-[78vh] overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-1 text-[11.5px] font-sans ${
            opens === 'up' ? 'bottom-8' : 'top-8'
          }`}
        >
          <div className={head}>{L('Paneller', 'Panels')}</div>
          {available.map((id) => {
            const { mode } = stored.panels[id];
            return (
              <div key={id} className={row}>
                <label className="flex-1 min-w-0 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid={`panels-menu-${id}`}
                    checked={mode !== 'closed'}
                    onChange={(e) => update((l) => setPanelMode(l, id, e.target.checked ? 'pinned' : 'closed'))}
                    className="accent-[var(--accent-cyan)]"
                  />
                  <span className="text-[var(--text-muted)]">{panels[id].icon}</span>
                  <span className="truncate">{panels[id].title}</span>
                </label>
                {mode !== 'closed' && (
                  <button
                    type="button"
                    data-testid={`panels-menu-pin-${id}`}
                    title={mode === 'pinned' ? L('Kenara gizle', 'Auto-hide at the edge') : L('Sabitle', 'Pin')}
                    aria-label={`${panels[id].title}: ${mode === 'pinned' ? L('kenara gizle', 'auto-hide') : L('sabitle', 'pin')}`}
                    onClick={() => update((l) => setPanelMode(l, id, mode === 'pinned' ? 'auto' : 'pinned'))}
                    className={small}
                  >
                    {mode === 'pinned' ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                  </button>
                )}
              </div>
            );
          })}

          {bars.length > 0 && (
            <>
              <div className={`${head} mt-1 border-t border-[var(--border-subtle)]`}>{L('Çubuklar', 'Bars')}</div>
              {bars.map((b) => (
                <label key={b.id} className={`${row} cursor-pointer`}>
                  <input
                    type="checkbox"
                    data-testid={`panels-menu-bar-${b.id}`}
                    checked={stored.bars[b.id]}
                    onChange={(e) => setBars({ [b.id]: e.target.checked })}
                    className="accent-[var(--accent-cyan)]"
                  />
                  {b.title}
                </label>
              ))}
              <div className={`${row} justify-between hover:bg-transparent`}>
                <span>{L('Modül şeridi', 'Module rail')}</span>
                <select
                  data-testid="panels-menu-rail"
                  aria-label={L('Modül şeridi', 'Module rail')}
                  value={stored.bars.rail}
                  onChange={(e) => setBars({ rail: e.target.value as RailMode })}
                  className="px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px]"
                >
                  <option value="full">{L('Yazılı', 'With labels')}</option>
                  <option value="icons">{L('Yalnız simge', 'Icons only')}</option>
                  <option value="hidden">{L('Gizli', 'Hidden')}</option>
                </select>
              </div>
            </>
          )}

          <div className={`${head} mt-1 border-t border-[var(--border-subtle)]`}>{L('Düzenler', 'Layouts')}</div>
          {PRESET_IDS.map((id) => (
            <button key={id} type="button" data-testid={`layout-preset-${id}`} onClick={() => apply(presetLayout(id))} className={`${row} w-full text-left`}>
              <span className={`w-1.5 h-1.5 rounded-full ${same(presetLayout(id)) ? 'bg-[var(--accent-cyan)]' : 'bg-transparent'}`} />
              {L(...PRESET_NAMES[id])}
            </button>
          ))}
          {Object.entries(api.saved).map(([n, l]) => (
            <div key={n} className={row}>
              <button type="button" data-testid={`layout-saved-${n}`} onClick={() => apply(l)} className="flex-1 min-w-0 flex items-center gap-2 text-left">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${same(l) ? 'bg-[var(--accent-cyan)]' : 'bg-transparent'}`} />
                <span className="truncate">{n}</span>
              </button>
              <button type="button" aria-label={`${n}: ${L('sil', 'delete')}`} title={L('Kayıtlı düzeni sil', 'Delete saved layout')} onClick={() => api.removeSaved(n)} className={small}>
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
          <form
            className="flex items-center gap-1 px-2 py-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              api.saveAs(name.trim());
              setName('');
            }}
          >
            <input
              data-testid="layout-save-name"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder={L('Bu düzeni adla kaydet', 'Save this layout as')}
              className="flex-1 min-w-0 px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
            />
            <button type="submit" data-testid="layout-save-btn" disabled={!name.trim()} aria-label={L('Düzeni kaydet', 'Save layout')} className={`${small} disabled:opacity-40`}>
              <Save className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="mt-1 pt-1 border-t border-[var(--border-subtle)]">
            <button type="button" data-testid="panels-hide-all" onClick={() => api.setPanelsHidden((h) => !h)} className={`${row} w-full justify-between`}>
              {api.panelsHidden ? L('Panelleri geri getir', 'Bring the panels back') : L('Tüm panelleri gizle', 'Hide all panels')}
              <kbd className="font-mono text-[10px] text-[var(--text-muted)]">F4</kbd>
            </button>
            <button type="button" data-testid="panels-focus" onClick={() => api.setFocus((f) => !f)} className={`${row} w-full justify-between`}>
              {api.focus ? L('Geniş alandan çık', 'Leave the wide area') : L('Geniş alan', 'Wide area')}
              <kbd className="font-mono text-[10px] text-[var(--text-muted)]">F11</kbd>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
