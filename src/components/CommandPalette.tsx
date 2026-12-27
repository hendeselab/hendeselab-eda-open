import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Command, CornerDownLeft, X } from 'lucide-react';
import { localizeText, type Language } from '../core/i18n';

export interface PaletteCommand {
  id: string;
  labelTr: string;
  labelEn: string;
  categoryTr: string;
  categoryEn: string;
  shortcut?: string;
  keywords?: string;
  onExecute: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  lang: Language;
  commands: PaletteCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  lang,
  commands,
  onClose,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((cmd) => {
      const localLabel = localizeText(lang, cmd.labelTr, cmd.labelEn);
      const localCat = localizeText(lang, cmd.categoryTr, cmd.categoryEn);
      const hay = `${cmd.labelTr} ${cmd.labelEn} ${localLabel} ${cmd.categoryTr} ${cmd.categoryEn} ${localCat} ${cmd.keywords ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [commands, lang, query]);

  useEffect(() => {
    if (activeIdx >= filtered.length) {
      setActiveIdx(0);
    }
  }, [activeIdx, filtered.length]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      const cmd = filtered[activeIdx];
      onClose();
      cmd.onExecute();
    }
  };

  return (
    <div
      data-testid="command-palette-overlay"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        data-testid="command-palette-modal"
        className="w-full max-w-xl rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
          <Search className="w-4 h-4 text-[#20B1C8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L(
              'Bir komut yazın (örn. PCB, MCU, ERC, Empedans, Gerber, AI, DFM)...',
              'Type a command (e.g. PCB, MCU, ERC, Impedance, Gerber, AI, DFM)...'
            )}
            className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={L('Komut Paletini Kapat', 'Close Command Palette')}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5 divide-y divide-[var(--border-subtle)]/40">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
              {L('Eşleşen komut bulunamadı.', 'No matching commands found.')}
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const isActive = idx === activeIdx;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  data-testid={`palette-cmd-${cmd.id}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onClose();
                    cmd.onExecute();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? 'bg-[#20B1C8]/15 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[#20B1C8] shrink-0">
                      {L(cmd.categoryTr, cmd.categoryEn)}
                    </span>
                    <span className="truncate font-medium">
                      {L(cmd.labelTr, cmd.labelEn)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cmd.shortcut && (
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-muted)]">
                        {cmd.shortcut}
                      </kbd>
                    )}
                    {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-[#20B1C8]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)]/80 flex items-center justify-between text-[10.5px] font-mono text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <Command className="w-3 h-3 text-[#E6A444]" />
            HendeseLab Command Palette
          </span>
          <span>
            ↑↓ {L('gezin', 'navigate')} · Enter {L('çalıştır', 'run')} · Esc
          </span>
        </div>
      </div>
    </div>
  );
};
