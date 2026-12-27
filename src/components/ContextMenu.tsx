import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ContextItem =
  | null // separator
  | { id: string; label: string; shortcut?: string; danger?: boolean; disabled?: boolean; onClick: () => void };

/** Menu at the pointer. Closes on Esc, on a click elsewhere and after a choice */
export const ContextMenu: React.FC<{ x: number; y: number; title?: string; items: ContextItem[]; onClose: () => void }> = ({ x, y, title, items, onClose }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState({ x, y });
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setAt({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) });
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const away = (e: Event) => {
      if (!(e.target instanceof Node && ref.current?.contains(e.target))) close.current();
    };
    window.addEventListener('mousedown', away, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('blur', away);
    return () => {
      window.removeEventListener('mousedown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', away);
    };
  }, []);
  // No separator at the edges or twice in a row
  const shown = items.filter((q, i, all) => q !== null || (i > 0 && all[i - 1] !== null && all.slice(i).some(Boolean)));
  const step = (d: number) => {
    const list = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    list[(i + d + list.length) % list.length]?.focus();
  };
  return createPortal(
    <div
      ref={ref}
      role="menu"
      data-testid="context-menu"
      style={{ left: at.x, top: at.y }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
        else if (e.key === 'ArrowDown') step(1);
        else if (e.key === 'ArrowUp') step(-1);
        else return;
        e.preventDefault();
      }}
      className="fixed z-[120] min-w-[210px] max-h-[90vh] overflow-y-auto py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl text-[11.5px] text-[var(--text-primary)]"
    >
      {title && <div className="px-3 py-1 mb-1 border-b border-[var(--border-subtle)] font-semibold truncate max-w-[280px] text-[var(--text-secondary)]">{title}</div>}
      {shown.map((q, i) =>
        q === null ? (
          <div key={`s${i}`} role="separator" className="my-1 h-px bg-[var(--border-subtle)]" />
        ) : (
          <button
            key={q.id}
            type="button"
            role="menuitem"
            data-testid={`ctx-${q.id}`}
            disabled={q.disabled}
            onClick={() => {
              onClose();
              q.onClick();
            }}
            className={`w-full flex items-center justify-between gap-6 px-3 py-1.5 text-left outline-none hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-hover)] disabled:opacity-40 ${q.danger ? 'text-rose-400' : ''}`}
          >
            <span>{q.label}</span>
            {q.shortcut && <span className="font-mono text-[10px] text-[var(--text-muted)]">{q.shortcut}</span>}
          </button>
        )
      )}
    </div>,
    document.body
  );
};
