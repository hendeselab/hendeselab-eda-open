import React, { useEffect, useRef, useState } from 'react';
import { ChevronsDown, ChevronsUp } from 'lucide-react';

/** Toolbar kept to one line; what does not fit appears below after pressing the arrow */
export const ToolbarRow: React.FC<{ label: string; tr: boolean; className?: string; children: React.ReactNode }> = ({ label, tr, className = '', children }) => {
  const inner = useRef<HTMLDivElement | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight > 38);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => ro.disconnect();
  });

  return (
    <div role="toolbar" aria-label={label} className={`shrink-0 flex items-start gap-1 px-2 text-[11px] ${className}`}>
      <div ref={inner} className={`flex-1 min-w-0 flex flex-wrap items-center gap-x-1 ${open ? '' : 'h-[34px] overflow-hidden'}`}>
        {children}
      </div>
      {(more || open) && (
        <button
          type="button"
          data-testid="toolbar-more"
          aria-expanded={open}
          aria-label={open ? (tr ? 'Çubuğu tek satıra indir' : 'Collapse toolbar') : tr ? 'Sığmayan araçları göster' : 'Show the tools that do not fit'}
          title={open ? (tr ? 'Tek satıra indir' : 'Collapse') : tr ? 'Diğer araçlar' : 'More tools'}
          onClick={() => setOpen((o) => !o)}
          className="shrink-0 mt-[6px] p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-cyan)] hover:bg-[var(--bg-hover)]"
        >
          {open ? <ChevronsUp className="w-3.5 h-3.5" /> : <ChevronsDown className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};
/** Tools that stay together when the bar breaks into lines */
export const ToolGroup: React.FC<{ children: React.ReactNode; end?: boolean }> = ({ children, end }) => (
  <div className={`h-[34px] flex items-center gap-1 shrink-0 ${end ? 'ml-auto' : ''}`}>{children}</div>
);
