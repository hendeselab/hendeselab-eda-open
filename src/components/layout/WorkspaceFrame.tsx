import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MoreVertical, Pin, PinOff, X } from 'lucide-react';
import {
  type DockSide,
  type PanelId,
  activate,
  activePanel,
  movePanel,
  panelsOf,
  presetLayout,
  resizeSide,
  setPanelMode,
  shiftDivider,
  toggleSplit,
} from '../../core/workspaceLayout';
import type { LayoutApi } from './useWorkspaceLayout';

export interface PanelDef {
  title: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  body: React.ReactNode;
  /** Replaces the title in the panel's header, for panels that have tabs of their own */
  header?: React.ReactNode;
}

const EDGE_PX = 24;
const HOVER_OPEN_MS = 260;
const HOVER_CLOSE_MS = 550;

const SIDE_NAMES: Record<DockSide, [string, string]> = {
  left: ['Sola yerleştir', 'Dock left'],
  right: ['Sağa yerleştir', 'Dock right'],
  bottom: ['Alta yerleştir', 'Dock at the bottom'],
};

const DOCK_NAMES: Record<DockSide, [string, string]> = {
  left: ['Sol paneller', 'Left panels'],
  right: ['Sağ paneller', 'Right panels'],
  bottom: ['Alt paneller', 'Bottom panels'],
};

/** Follows the pointer until release; returns nothing to clean up because it removes itself */
function track(e: React.PointerEvent, onMove: (dx: number, dy: number, ev: PointerEvent) => void, onEnd?: (ev: PointerEvent | null) => void) {
  e.preventDefault();
  const { clientX, clientY } = e;
  const move = (ev: PointerEvent) => onMove(ev.clientX - clientX, ev.clientY - clientY, ev);
  const end = (ev: PointerEvent | null) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    onEnd?.(ev);
  };
  const up = (ev: PointerEvent) => end(ev);
  const cancel = () => end(null);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.stopPropagation();
    end(null);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}

/** The drawing area with panels docked around it */
export const WorkspaceFrame: React.FC<{
  tr: boolean;
  api: LayoutApi;
  available: PanelId[];
  panels: Record<PanelId, PanelDef>;
  children: React.ReactNode;
}> = ({ tr, api, available, panels, children }) => {
  const { shown: layout, update, flyout, setFlyout } = api;
  const covered = api.focus || api.panelsHidden;
  const frame = useRef<HTMLDivElement | null>(null);
  const flyRef = useRef<HTMLElement | null>(null);
  const timer = useRef<number>(0);
  const [menu, setMenu] = useState<PanelId | null>(null);
  const [drag, setDrag] = useState<{ id: PanelId; x: number; y: number; side: DockSide | null } | null>(null);
  const L = (a: string, b: string) => (tr ? a : b);

  const later = (ms: number, f: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(f, ms);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // A flyout belongs to a panel this screen has
  useEffect(() => {
    if (flyout && !available.includes(flyout.id)) setFlyout(null);
  }, [available, flyout, setFlyout]);

  const flyId = flyout?.id;
  useEffect(() => {
    if (!flyId) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || flyRef.current?.contains(t) || t.closest('[data-edge-tab],[data-panels-menu]')) return;
      setFlyout(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyout(null);
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [flyId, setFlyout]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest('[data-panel-menu]')) setMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [menu]);

  const startDrag = useCallback(
    (e: React.PointerEvent, id: PanelId) => {
      if (e.button !== 0) return;
      let live = false;
      const sideAt = (x: number, y: number): DockSide | null => {
        const r = frame.current?.getBoundingClientRect();
        if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
        const u = (x - r.left) / r.width;
        const v = (y - r.top) / r.height;
        if (u < 0.24) return 'left';
        if (u > 0.76) return 'right';
        return v > 0.66 ? 'bottom' : null;
      };
      track(
        e,
        (dx, dy, ev) => {
          if (!live && Math.hypot(dx, dy) < 7) return;
          live = true;
          setDrag({ id, x: ev.clientX, y: ev.clientY, side: sideAt(ev.clientX, ev.clientY) });
        },
        (ev) => {
          setDrag(null);
          if (!ev || !live) return;
          const side = sideAt(ev.clientX, ev.clientY);
          if (!side) return;
          const under = document
            .elementsFromPoint(ev.clientX, ev.clientY)
            .map((el) => el.closest<HTMLElement>('[data-panel]'))
            .find((el) => el && el.dataset.panel !== id);
          setFlyout(null);
          update((l) => {
            const over = under?.dataset.panel as PanelId | undefined;
            const same = over && l.panels[over].side === side;
            const r = under?.getBoundingClientRect();
            const first = r && (side === 'bottom' ? ev.clientX < r.left + r.width / 2 : ev.clientY < r.top + r.height / 2);
            return movePanel(l, id, side, same && first ? over : undefined);
          });
        }
      );
    },
    [setFlyout, update]
  );

  const iconBtn = 'p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors';

  const renderPanel = (id: PanelId, floating: boolean) => {
    const def = panels[id];
    const { side } = layout.panels[id];
    const siblings = panelsOf(layout, side, 'pinned', available).length;
    return (
      <>
        <div
          data-testid={`panel-header-${id}`}
          className="h-7 shrink-0 flex items-center gap-1 pl-2 pr-1 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] select-none"
        >
          <span
            onPointerDown={(e) => startDrag(e, id)}
            onDoubleClick={() => update((l) => setPanelMode(l, id, floating ? 'pinned' : 'auto'))}
            title={L('Başka kenara taşımak için sürükleyin', 'Drag to another side')}
            className={`inline-flex items-center gap-1.5 min-w-0 cursor-grab touch-none font-semibold text-[var(--text-primary)] ${def.header ? 'shrink-0' : 'flex-1'}`}
          >
            <span className="shrink-0 text-[var(--accent-cyan)]">{def.icon}</span>
            {!def.header && <span className="truncate">{def.title}</span>}
          </span>
          {def.header && <div className="flex-1 min-w-0 flex items-center gap-0.5 overflow-hidden">{def.header}</div>}
          {def.badge}
          <span className="relative shrink-0" data-panel-menu>
            <button
              type="button"
              data-testid={`panel-menu-${id}`}
              aria-label={`${def.title}: ${L('yerleşim', 'placement')}`}
              title={L('Yerleşim', 'Placement')}
              onClick={() => setMenu((m) => (m === id ? null : id))}
              className={iconBtn}
            >
              <MoreVertical className="w-3 h-3" />
            </button>
            {menu === id && (
              <div
                className={`absolute z-40 right-0 w-max rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-1 ${
                  side === 'bottom' ? 'bottom-6' : 'top-6'
                }`}
              >
                {(['left', 'right', 'bottom'] as const)
                  .filter((s) => floating || s !== side)
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      data-testid={`panel-dock-${id}-${s}`}
                      onClick={() => {
                        setMenu(null);
                        setFlyout(null);
                        update((l) => movePanel(l, id, s));
                      }}
                      className="block w-full px-2 py-1 rounded text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      {L(...SIDE_NAMES[s])}
                    </button>
                  ))}
                {!floating && siblings > 1 && (
                  <button
                    type="button"
                    data-testid={`panel-split-${side}`}
                    onClick={() => {
                      setMenu(null);
                      update((l) => toggleSplit(activate(l, id), side));
                    }}
                    className="block w-full px-2 py-1 mt-1 border-t border-[var(--border-subtle)] text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    {layout.split[side] ? L('Bu kenarı sekmeli göster', 'Show this side as tabs') : L('Bu kenarı bölünmüş göster', 'Split this side')}
                  </button>
                )}
              </div>
            )}
          </span>
          <button
            type="button"
            data-testid={`panel-pin-${id}`}
            aria-label={`${def.title}: ${floating ? L('sabitle', 'pin') : L('kenara gizle', 'auto-hide')}`}
            title={floating ? L('Sabitle', 'Pin') : L('Kenara gizle', 'Auto-hide at the edge')}
            onClick={() => {
              setFlyout(null);
              update((l) => setPanelMode(l, id, floating ? 'pinned' : 'auto'));
            }}
            className={`${iconBtn} shrink-0`}
          >
            {floating ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
          <button
            type="button"
            data-testid={`panel-close-${id}`}
            aria-label={`${def.title}: ${L('kapat', 'close')}`}
            title={L('Kapat', 'Close')}
            onClick={() => {
              setFlyout(null);
              update((l) => setPanelMode(l, id, 'closed'));
            }}
            className={`${iconBtn} shrink-0`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
        <div className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col">{def.body}</div>
      </>
    );
  };

  const renderSide = (side: DockSide) => {
    if (covered) return null;
    const ids = panelsOf(layout, side, 'pinned', available);
    if (ids.length === 0) return null;
    const flat = side === 'bottom';
    const split = layout.split[side] && ids.length > 1;
    const front = activePanel(layout, side, available)!;
    const visible = split ? ids : [front];
    const total = visible.reduce((n, id) => n + layout.weight[id], 0);
    const edge = { left: 'border-r', right: 'border-l', bottom: 'border-t' }[side];
    return (
      <section
        data-testid={`dock-${side}`}
        aria-label={L(...DOCK_NAMES[side])}
        style={flat ? { height: layout.size.bottom, maxHeight: '60%' } : { width: layout.size[side], maxWidth: '45%' }}
        className={`relative shrink-0 min-w-0 min-h-0 flex flex-col bg-[var(--bg-panel)] border-[var(--border-hairline)] ${edge}`}
      >
        <div
          role="separator"
          aria-orientation={flat ? 'horizontal' : 'vertical'}
          data-testid={`dock-resize-${side}`}
          title={L('Boyutlandırmak için sürükleyin, çift tık sıfırlar', 'Drag to resize, double click resets')}
          onDoubleClick={() => update((l) => resizeSide(l, side, presetLayout('standard').size[side]))}
          onPointerDown={(e) => {
            const from = layout.size[side];
            track(e, (dx, dy) => update((l) => resizeSide(l, side, from + (side === 'left' ? dx : side === 'right' ? -dx : -dy))));
          }}
          className={`absolute z-20 touch-none hover:bg-[var(--accent-cyan)]/50 transition-colors ${
            flat ? 'left-0 right-0 -top-[3px] h-[5px] cursor-row-resize' : `top-0 bottom-0 w-[5px] cursor-col-resize ${side === 'left' ? '-right-[3px]' : '-left-[3px]'}`
          }`}
        />
        <div className={`flex-1 min-h-0 min-w-0 flex ${flat ? 'flex-row' : 'flex-col'}`}>
          {visible.map((id, i) => (
            <React.Fragment key={id}>
              {i > 0 && (
                <div
                  role="separator"
                  aria-orientation={flat ? 'vertical' : 'horizontal'}
                  data-testid={`dock-divider-${side}-${i}`}
                  onPointerDown={(e) => {
                    const box = e.currentTarget.parentElement!.getBoundingClientRect();
                    const prev = visible[i - 1];
                    const start = api.stored;
                    // Pointer travel as a share of what the two panels occupy together
                    const room = ((flat ? box.width : box.height) * (layout.weight[prev] + layout.weight[id])) / total;
                    track(e, (dx, dy) => update((l) => ({ ...l, weight: shiftDivider(start, prev, id, (flat ? dx : dy) / room).weight })));
                  }}
                  className={`shrink-0 touch-none bg-[var(--border-hairline)] hover:bg-[var(--accent-cyan)]/60 transition-colors ${
                    flat ? 'w-[4px] cursor-col-resize' : 'h-[4px] cursor-row-resize'
                  }`}
                />
              )}
              <div data-panel={id} data-testid={`panel-${id}`} style={{ flex: `${layout.weight[id] / total} 1 0` }} className="min-h-0 min-w-0 flex flex-col overflow-hidden">
                {renderPanel(id, false)}
              </div>
            </React.Fragment>
          ))}
        </div>
        {!split && ids.length > 1 && (
          <div role="tablist" className="h-6 shrink-0 flex items-stretch gap-px px-1 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[10.5px] overflow-hidden">
            {ids.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === front}
                data-testid={`panel-tab-${id}`}
                onPointerDown={(e) => startDrag(e, id)}
                onClick={() => update((l) => activate(l, id))}
                className={`min-w-0 px-2 truncate border-t-2 transition-colors ${
                  id === front
                    ? 'border-[var(--accent-cyan)] bg-[var(--bg-panel)] text-[var(--text-primary)] font-medium'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {panels[id].title}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  };

  const renderEdge = (side: DockSide) => {
    if (covered) return null;
    const ids = panelsOf(layout, side, 'auto', available);
    if (ids.length === 0) return null;
    const flat = side === 'bottom';
    return (
      <div
        data-testid={`edge-${side}`}
        style={flat ? { height: EDGE_PX } : { width: EDGE_PX }}
        className={`shrink-0 flex gap-1 p-[2px] bg-[var(--bg-shell)] border-[var(--border-hairline)] ${
          flat ? 'flex-row border-t px-2' : `flex-col py-2 ${side === 'left' ? 'border-r' : 'border-l'}`
        }`}
      >
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            data-edge-tab={id}
            data-testid={`edge-tab-${id}`}
            aria-expanded={flyout?.id === id}
            title={panels[id].title}
            onPointerDown={(e) => startDrag(e, id)}
            onPointerEnter={(e) => {
              if (e.buttons === 0) later(HOVER_OPEN_MS, () => setFlyout((f) => (f?.id === id ? f : { id, sticky: false })));
            }}
            onPointerLeave={() => later(HOVER_CLOSE_MS, closeIfIdle)}
            onClick={() => {
              window.clearTimeout(timer.current);
              setFlyout((f) => (f?.id === id && f.sticky ? null : { id, sticky: true }));
            }}
            style={flat ? undefined : { writingMode: 'vertical-rl', transform: side === 'left' ? 'rotate(180deg)' : undefined }}
            className={`inline-flex items-center gap-1.5 rounded text-[10.5px] whitespace-nowrap touch-none transition-colors ${flat ? 'px-2' : 'py-2'} ${
              flyout?.id === id
                ? 'bg-[var(--bg-hover)] text-[var(--accent-cyan)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            {panels[id].icon}
            {panels[id].title}
          </button>
        ))}
      </div>
    );
  };

  /** Hovered-open flyouts close once the pointer is gone, except while something is typed in them */
  const closeIfIdle = () => {
    const el = document.activeElement;
    if (el && flyRef.current?.contains(el) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
    setFlyout((f) => (f && !f.sticky ? null : f));
  };

  const renderFlyout = (flat: boolean) => {
    if (!flyout || !available.includes(flyout.id)) return null;
    const { side } = layout.panels[flyout.id];
    if ((side === 'bottom') !== flat) return null;
    const edge = !covered && panelsOf(layout, side, 'auto', available).length > 0 ? EDGE_PX : 0;
    const place: React.CSSProperties =
      side === 'bottom'
        ? { left: 0, right: 0, bottom: edge, height: Math.max(170, layout.size.bottom), maxHeight: '75%' }
        : { top: 0, bottom: 0, [side]: edge, width: Math.max(240, layout.size[side]), maxWidth: '80%' };
    return (
      <section
        ref={flyRef}
        data-testid={`flyout-${flyout.id}`}
        aria-label={panels[flyout.id].title}
        style={place}
        onPointerEnter={() => window.clearTimeout(timer.current)}
        onPointerLeave={(e) => {
          if (e.buttons === 0) later(HOVER_CLOSE_MS, closeIfIdle);
        }}
        className="absolute z-[25] flex flex-col overflow-hidden bg-[var(--bg-panel)] border border-[var(--border-hairline)] shadow-2xl"
      >
        {renderPanel(flyout.id, true)}
      </section>
    );
  };

  return (
    <div ref={frame} className="relative flex-1 min-w-0 min-h-0 flex overflow-hidden">
      {renderEdge('left')}
      {renderSide('left')}
      <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {children}
        {renderSide('bottom')}
        {renderEdge('bottom')}
        {renderFlyout(true)}
      </div>
      {renderSide('right')}
      {renderEdge('right')}
      {renderFlyout(false)}

      {drag && (
        <div className="absolute inset-0 z-[26] cursor-grabbing" data-testid="dock-drop-zones">
          {(['left', 'right', 'bottom'] as const).map((s) => (
            <div
              key={s}
              data-testid={`dock-drop-${s}`}
              className={`absolute rounded border-2 border-dashed flex items-center justify-center text-xs font-medium transition-colors ${
                { left: 'left-1 top-1 bottom-1 w-[22%]', right: 'right-1 top-1 bottom-1 w-[22%]', bottom: 'left-[24%] right-[24%] bottom-1 h-[32%]' }[s]
              } ${
                drag.side === s
                  ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan)]/25 text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-shell)]/50 text-[var(--text-muted)]'
              }`}
            >
              {L(...SIDE_NAMES[s])}
            </div>
          ))}
          <div
            style={{ left: drag.x + 12, top: drag.y + 10 }}
            className="fixed z-50 pointer-events-none inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[var(--accent-cyan)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-primary)] shadow-xl"
          >
            {panels[drag.id].icon}
            {panels[drag.id].title}
          </div>
        </div>
      )}
    </div>
  );
};
