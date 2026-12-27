import React, { useMemo, useState } from 'react';
import {
  CircuitBoard,
  CheckCircle2,
  Cpu,
  Layers,
  X,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  CIRCUIT_PROTOTYPES,
  getPrototypeSummary,
  getPrototypeTitle,
  type PrototypeCategory,
  type PrototypeId,
} from '../core/circuitPrototypes';
import { localizeText, pickLocale, type Language } from '../core/i18n';

interface PrototypeGalleryModalProps {
  lang: Language;
  onSelectPrototype: (id: PrototypeId, openTab?: 'pcb' | 'schematic') => void;
  onClose: () => void;
}

const CATEGORIES: Array<'All' | PrototypeCategory> = [
  'All',
  'Filter',
  'Power',
  'Analog',
  'RF',
  'MCU & IoT',
];

export const PrototypeGalleryModal: React.FC<PrototypeGalleryModalProps> = ({
  lang,
  onSelectPrototype,
  onClose,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [category, setCategory] = useState<'All' | PrototypeCategory>('All');

  const filtered = useMemo(
    () =>
      category === 'All'
        ? CIRCUIT_PROTOTYPES
        : CIRCUIT_PROTOTYPES.filter((p) => p.category === category),
    [category]
  );

  const categoryLabel = (c: 'All' | PrototypeCategory): string => {
    if (c === 'All') {
      return pickLocale(lang, {
        tr: `Tümü (${CIRCUIT_PROTOTYPES.length})`,
        en: `All (${CIRCUIT_PROTOTYPES.length})`,
        de: `Alle (${CIRCUIT_PROTOTYPES.length})`,
        fr: `Tous (${CIRCUIT_PROTOTYPES.length})`,
        es: `Todos (${CIRCUIT_PROTOTYPES.length})`,
        it: `Tutti (${CIRCUIT_PROTOTYPES.length})`,
      });
    }
    if (c === 'Filter') return L('Filtre', 'Filter');
    if (c === 'Power') return L('Güç Elektroniği', 'Power');
    if (c === 'Analog') return 'Analog';
    if (c === 'RF') return 'RF';
    return 'MCU & IoT';
  };

  return (
    <div
      data-testid="prototype-gallery-modal"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--text-primary)] truncate">
                {pickLocale(lang, {
                  tr: `Hazır Devre & Üretime Hazır PCB Prototipleri (${CIRCUIT_PROTOTYPES.length})`,
                  en: `Ready-to-Use Circuit & Fabrication PCB Prototypes (${CIRCUIT_PROTOTYPES.length})`,
                  de: `Fertige Schaltkreis- & PCB-Prototypen (${CIRCUIT_PROTOTYPES.length})`,
                  fr: `Prototypes de Circuits & PCB Prêts à Produire (${CIRCUIT_PROTOTYPES.length})`,
                  es: `Prototipos de Circuitos y PCB Listos para Fabricar (${CIRCUIT_PROTOTYPES.length})`,
                  it: `Prototipi di Circuiti e PCB Pronti alla Produzione (${CIRCUIT_PROTOTYPES.length})`,
                })}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {L(
                  'Tüm prototipler ERC=0, DRC=0, ECO=0 ve DFM 100/100 doğrulanmış olarak yüklenir.',
                  'Every prototype ships pre-verified with ERC=0, DRC=0, ECO=0, and DFM 100/100.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={L('Kapat', 'Close')}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Strip */}
        <div className="px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 flex items-center gap-1.5 flex-wrap">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`proto-filter-${cat}`}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#07101C]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                style={active ? { backgroundColor: 'var(--accent-cyan)' } : undefined}
              >
                {categoryLabel(cat)}
              </button>
            );
          })}
        </div>

        {/* Prototype Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((spec) => (
            <div
              key={spec.id}
              data-testid={`proto-card-${spec.id}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent-cyan)] transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded border border-[var(--accent-cyan)]/40 text-[#20B1C8]">
                        {spec.category}
                      </span>
                      <span className="font-mono text-[10.5px] text-[#E6A444] inline-flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        {spec.boardSizeLabel}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] mt-1.5">
                      {getPrototypeTitle(spec, lang)}
                    </h3>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    DFM 100
                  </span>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {getPrototypeSummary(spec, lang)}
                </p>

                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {spec.highlights.map((h) => (
                    <span
                      key={h}
                      className="px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--text-muted)]"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2.5 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  data-testid={`proto-load-${spec.id}`}
                  onClick={() => {
                    onSelectPrototype(spec.id, 'schematic');
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
                  style={{
                    borderColor: 'rgba(var(--accent-primary-rgb), 0.5)',
                    backgroundColor: 'rgba(var(--accent-primary-rgb), 0.12)',
                    color: 'var(--accent-cyan)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <Cpu className="w-3.5 h-3.5" />
                  {L('Çalışma Alanına Yükle', 'Load in Workspace')}
                </button>

                <button
                  type="button"
                  data-testid={`proto-open-pcb-${spec.id}`}
                  onClick={() => {
                    onSelectPrototype(spec.id, 'pcb');
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
                  style={{ backgroundColor: 'var(--accent-gold)' }}
                >
                  <CircuitBoard className="w-3.5 h-3.5" />
                  {L('PCB Aç', 'Open PCB')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
