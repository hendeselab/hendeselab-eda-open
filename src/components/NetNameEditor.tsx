import React, { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { type NetRef, cleanNetName, renameNet } from '../core/netNames';
import type { ProjectGraph } from '../core/types';

/** Applies a rename that has been checked; `from` and `to` are the net names before and after */
export type ApplyNetRename = (next: ProjectGraph, from: string, to: string) => void;

/**
 * Text box for a net name. Nothing changes while typing: Enter or leaving the box applies the name
 * to the whole net, Escape drops it. Joining two nets is asked for first.
 */
export const NetNameEditor: React.FC<{
  tr: boolean;
  project: ProjectGraph;
  target: NetRef;
  name: string;
  onApply: ApplyNetRename;
  onDone?: () => void;
  autoFocus?: boolean;
  /** Offers to rename only the wires drawn into this one */
  branchChoice?: boolean;
  testId?: string;
  className?: string;
}> = ({ tr, project, target, name, onApply, onDone, autoFocus, branchChoice, testId = 'net-name-input', className = '' }) => {
  const [draft, setDraft] = useState(name);
  const [branch, setBranch] = useState(false);
  const [note, setNote] = useState<{ text: string; joins?: boolean } | null>(null);
  const root = useRef<HTMLSpanElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const settled = useRef(false);
  /** Gives the keyboard back to the editor, so that Ctrl+Z undoes the rename and not the typing */
  const leave = () => {
    settled.current = true;
    input.current?.blur();
    settled.current = false;
    onDone?.();
  };
  const L = (a: string, b: string) => (tr ? a : b);

  useEffect(() => {
    setDraft(name);
    setNote(null);
  }, [name]);
  useEffect(() => {
    if (!autoFocus) return;
    input.current?.focus();
    input.current?.select();
  }, [autoFocus]);

  const commit = (confirmed: boolean, leaving = false) => {
    if (draft === name || cleanNetName(draft) === name) return leaving ? onDone?.() : leave();
    const r = renameNet(project, target, draft, { scope: branch ? 'branch' : 'net', tag: Date.now().toString(36) });
    if (r.ok === false) {
      if (leaving) setDraft(name);
      setNote({
        text:
          r.reason === 'ground'
            ? L('Bu ağın adını toprak sembolü belirliyor.', 'The ground symbol sets the name of this net.')
            : r.reason === 'fixed'
              ? L('Bu ağın adını güç sembolü belirliyor.', 'A power symbol sets the name of this net.')
              : L('Ağ bulunamadı.', 'Net not found.'),
      });
      return;
    }
    if (r.joins && !confirmed) {
      setNote({ text: L(`${r.name} adında bir ağ var. İkisi tek ağ olacak.`, `${r.name} already exists. Both become one net.`), joins: true });
      return;
    }
    onApply(r.project, name, r.name);
    leave();
  };
  const cancel = () => {
    setDraft(name);
    setBranch(false);
    setNote(null);
    leave();
  };

  return (
    <span
      ref={root}
      className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}
      onBlur={(e) => {
        if (settled.current || root.current?.contains(e.relatedTarget as Node | null)) return;
        // Joining needs a clear yes, so simply leaving the box drops it
        if (note) cancel();
        else commit(false, true);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') cancel();
        if (e.key === 'Enter' && e.target === input.current) commit(Boolean(note?.joins));
      }}
    >
      <input
        ref={input}
        type="text"
        data-testid={testId}
        aria-label={L('Ağ adı', 'Net name')}
        value={draft}
        placeholder={L('Ağ adı', 'Net name')}
        spellCheck={false}
        onChange={(e) => {
          setDraft(e.target.value);
          setNote(null);
        }}
        className="flex-1 min-w-[90px] w-28 px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] font-mono text-[11px] text-[#20B1C8] focus:outline-none focus:border-[#20B1C8]"
      />
      {branchChoice && (
        <select
          data-testid={`${testId}-scope`}
          aria-label={L('Neyin adı değişsin', 'What to rename')}
          value={branch ? 'branch' : 'net'}
          onChange={(e) => {
            setBranch(e.target.value === 'branch');
            input.current?.focus();
          }}
          className="px-1 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
        >
          <option value="net">{L('Tüm ağ', 'Whole net')}</option>
          <option value="branch">{L('Yalnız bu hat', 'This branch only')}</option>
        </select>
      )}
      {note && (
        <span data-testid={`${testId}-note`} role="status" className="basis-full flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#E6A444]">
          {note.text}
          {note.joins && (
            <>
              <button type="button" data-testid={`${testId}-join`} onClick={() => commit(true)} className="px-1.5 py-0.5 rounded bg-[#E6A444] text-[#0B121F] font-semibold">
                {L('Birleştir', 'Join')}
              </button>
              <button type="button" onClick={cancel} className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {L('Vazgeç', 'Cancel')}
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
};

/** Pencil that turns a net's row into its editor */
export const EditNetButton: React.FC<{ tr: boolean; name: string; onClick: () => void }> = ({ tr, name, onClick }) => (
  <button
    type="button"
    data-testid={`net-edit-${name}`}
    aria-label={tr ? `${name} adını değiştir` : `Rename ${name}`}
    title={tr ? 'Adını değiştir' : 'Rename'}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className="shrink-0 p-0.5 rounded text-[var(--text-muted)] hover:text-[#20B1C8] hover:bg-[var(--bg-hover)]"
  >
    <Pencil className="w-3 h-3" />
  </button>
);
