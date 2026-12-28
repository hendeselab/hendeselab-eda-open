import React, { useEffect, useMemo, useState } from 'react';
import { CircuitBoard, FileSpreadsheet, LayoutGrid, Plus, X } from 'lucide-react';
import { ContextMenu, type ContextItem } from '../ContextMenu';

const STORAGE_KEY = 'hendeselab_closed_tabs';
/** 'hub', 'pcb' or the id of a schematic sheet */
type DocId = string;

function loadClosed(): Record<string, DocId[]> {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

interface Doc {
  id: DocId;
  testId: string;
  label: string;
  kind: 'hub' | 'sheet' | 'pcb';
}

/**
 * Tabs of the open documents. Closing a tab only takes it off this bar: the document stays in the
 * project and comes back as soon as it is opened from anywhere (project panel, menus, commands).
 */
export const DocumentTabs: React.FC<{
  tr: boolean;
  projectId: string;
  sheets: Array<{ id: string; name: string }>;
  /** The document on screen */
  active: DocId;
  layers: number;
  ecoCount: number;
  hubLabel: string;
  addSheetLabel: string;
  onOpen: (id: DocId) => void;
  onAddSheet: () => void;
  /** The last tab was closed */
  onNoneLeft: () => void;
}> = ({ tr, projectId, sheets, active, layers, ecoCount, hubLabel, addSheetLabel, onOpen, onAddSheet, onNoneLeft }) => {
  const [closedBy, setClosedBy] = useState(loadClosed);
  const [menu, setMenu] = useState<{ x: number; y: number; id: DocId } | null>(null);
  const L = (a: string, b: string) => (tr ? a : b);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(closedBy));
    } catch {
      // Without storage the bar simply starts complete next time
    }
  }, [closedBy]);

  const docs = useMemo<Doc[]>(
    () => [
      { id: 'hub', testId: 'hub', label: hubLabel, kind: 'hub' },
      ...sheets.map((s, i): Doc => ({ id: s.id, testId: `sheet-${i + 1}`, label: `${i + 1}. ${s.name}.SchDoc`, kind: 'sheet' })),
      { id: 'pcb', testId: 'pcb', label: 'Board.PcbDoc', kind: 'pcb' },
    ],
    [hubLabel, sheets]
  );
  const closed = closedBy[projectId] ?? [];
  const store = (ids: DocId[]) => setClosedBy((all) => ({ ...all, [projectId]: ids }));

  // Opening a document brings its tab back
  useEffect(() => {
    setClosedBy((all) => (all[projectId]?.includes(active) ? { ...all, [projectId]: all[projectId].filter((d) => d !== active) } : all));
  }, [active, projectId]);

  const open = docs.filter((d) => d.id === active || !closed.includes(d.id));
  const close = (ids: DocId[]) => {
    const left = open.filter((d) => !ids.includes(d.id));
    store([...new Set([...closed, ...ids])].filter((id) => docs.some((d) => d.id === id)));
    if (!ids.includes(active)) return;
    if (left.length === 0) {
      onNoneLeft();
      return;
    }
    // The neighbour on the right, else the one on the left
    const at = docs.findIndex((d) => d.id === active);
    onOpen((left.find((d) => docs.indexOf(d) > at) ?? left[left.length - 1]).id);
  };

  const items = (id: DocId): ContextItem[] => [
    { id: 'tab-close', label: L('Sekmeyi kapat', 'Close tab'), onClick: () => close([id]) },
    {
      id: 'tab-close-others',
      label: L('Diğer sekmeleri kapat', 'Close other tabs'),
      disabled: open.length < 2,
      onClick: () => {
        store(docs.map((d) => d.id).filter((d) => d !== id));
        if (id !== active) onOpen(id);
      },
    },
    null,
    { id: 'tab-reopen-all', label: L('Kapatılan sekmeleri aç', 'Reopen closed tabs'), disabled: open.length === docs.length, onClick: () => store([]) },
  ];

  const tab = (d: Doc) => {
    const on = d.id === active;
    const pcb = d.kind === 'pcb';
    const Icon = pcb ? CircuitBoard : d.kind === 'hub' ? LayoutGrid : FileSpreadsheet;
    return (
      <div
        key={d.id}
        onAuxClick={(e) => {
          if (e.button === 1) close([d.id]);
        }}
        // Keeps the browser from starting its scroll mode on the middle button
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY, id: d.id });
        }}
        className={`group inline-flex items-center h-7 rounded-t border-t-2 transition-colors whitespace-nowrap shrink-0 ${
          on
            ? pcb
              ? 'border-[#E6A444] bg-[var(--bg-panel)] text-[#E6A444] font-semibold'
              : d.kind === 'hub'
                ? 'border-[#20B1C8] bg-[var(--bg-panel)] text-[#20B1C8] font-semibold'
                : 'border-[#20B1C8] bg-[var(--bg-panel)] text-[var(--text-primary)] font-semibold'
            : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
        }`}
      >
        <button type="button" data-testid={`doc-tab-${d.testId}`} aria-current={on ? 'page' : undefined} onClick={() => onOpen(d.id)} className="inline-flex items-center gap-1.5 pl-2.5 pr-1 h-full">
          <Icon className={`w-3.5 h-3.5 ${pcb ? 'text-[#E6A444]' : d.kind === 'sheet' ? 'text-[#20B1C8]' : ''}`} />
          <span>{d.label}</span>
          {pcb && <span className="font-mono text-[9.5px] opacity-80">{layers}L</span>}
          {pcb && ecoCount > 0 && <span className="px-1 rounded bg-[#E6A444] text-[#0B121F] font-mono text-[9px] font-bold">ECO {ecoCount}</span>}
        </button>
        <button
          type="button"
          data-testid={`doc-tab-close-${d.testId}`}
          onClick={() => close([d.id])}
          title={L('Sekmeyi kapat (belge projede kalır)', 'Close tab (the document stays in the project)')}
          aria-label={L(`${d.label} sekmesini kapat`, `Close tab ${d.label}`)}
          className={`mr-1 p-0.5 rounded text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-hover)] focus-visible:opacity-100 group-hover:opacity-100 ${on ? 'opacity-100' : 'opacity-50'}`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  };
  const divider = <span className="h-4 w-px bg-[var(--border-subtle)] mx-1 shrink-0" aria-hidden="true" />;
  const has = (kind: Doc['kind']) => open.some((d) => d.kind === kind);

  return (
    <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto">
      {open.filter((d) => d.kind === 'hub').map(tab)}
      {has('hub') && divider}
      {open.filter((d) => d.kind === 'sheet').map(tab)}
      <button type="button" onClick={onAddSheet} title={addSheetLabel} aria-label={addSheetLabel} className="p-1 rounded text-[var(--text-muted)] hover:text-[#20B1C8] hover:bg-[var(--bg-hover)] shrink-0">
        <Plus className="w-3.5 h-3.5" />
      </button>
      {has('pcb') && divider}
      {open.filter((d) => d.kind === 'pcb').map(tab)}
      {menu && <ContextMenu x={menu.x} y={menu.y} title={docs.find((d) => d.id === menu.id)?.label} items={items(menu.id)} onClose={() => setMenu(null)} />}
    </div>
  );
};
