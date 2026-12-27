import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Language, localizeText } from '../core/i18n';
import { isBlock, isFreeBlock, placeShape, shapeBox } from '../core/schematicBlocks';
import type { SchematicAnnotation, SchematicSheet } from '../core/types';

const field = 'w-full px-2 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]';

/** Text that is taken over when it is finished, so one edit is one undo step */
export const DraftField: React.FC<{
  value: string;
  onCommit: (v: string) => void;
  label: string;
  testId?: string;
  rows?: number;
  numeric?: boolean;
  autoFocus?: boolean;
  className?: string;
}> = ({ value, onCommit, label, testId, rows, numeric, autoFocus, className = field }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const common = {
    'aria-label': label,
    'data-testid': testId,
    value: draft,
    autoFocus,
    className,
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => autoFocus && e.target.select(),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: () => draft !== value && onCommit(draft),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        setDraft(value);
        const el = e.currentTarget;
        window.setTimeout(() => el.blur());
      }
      if (e.key === 'Enter' && (!rows || e.ctrlKey)) e.currentTarget.blur();
    },
  };
  return rows ? <textarea {...common} rows={rows} /> : <input {...common} type="text" inputMode={numeric ? 'decimal' : undefined} />;
};

/** Properties of the selected block or shape on the schematic sheet */
export const BlockCard: React.FC<{
  slot: HTMLElement;
  lang: Language;
  block: SchematicAnnotation;
  sheets: SchematicSheet[];
  colors: string[];
  onChange: (next: SchematicAnnotation, what: string) => void;
  onSelectContents: () => void;
  onOpenSheet: (id: string) => void;
}> = ({ slot, lang, block, sheets, colors, onChange, onSelectContents, onOpenSheet }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const box = shapeBox(block);
  const [w, h] = [box.x2 - box.x, box.y2 - box.y];
  const set = (patch: Partial<SchematicAnnotation>, what: string) => onChange({ ...block, ...patch }, what);
  const place = (patch: Partial<{ x: number; y: number; w: number; h: number }>) => {
    const next = { x: box.x, y: box.y, w, h, ...patch };
    if (Object.values(next).every(Number.isFinite)) onChange(placeShape(block, next), L('yer ve ölçü', 'place and size'));
  };
  const num = (key: 'x' | 'y' | 'w' | 'h', label: string, v: number) => (
    <label key={key} className="flex items-center gap-1">
      <span className="w-6 text-[var(--text-muted)]">{label}</span>
      <DraftField numeric testId={`block-${key}`} label={label} value={String(Number(v.toFixed(2)))} onCommit={(t) => place({ [key]: Math.round(Number(t.replace(',', '.'))) })} />
    </label>
  );
  const color = block.color ?? '#3B82F6';
  const check = (testId: string, label: string, on: boolean, flip: () => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" data-testid={testId} checked={on} onChange={flip} className="accent-[#20B1C8]" />
      {label}
    </label>
  );

  return createPortal(
    <div data-testid="block-card" className="pb-3 border-b border-[var(--border-subtle)] space-y-2.5 text-[11px] text-[var(--text-secondary)]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs text-[var(--text-primary)]">
          {block.type === 'sheet-block'
            ? L('Sayfa bloğu', 'Sheet block')
            : isFreeBlock(block)
              ? L('Serbest blok', 'Free block')
              : block.type === 'section-box'
                ? L('Blok', 'Block')
                : L('Şekil', 'Shape')}
        </span>
        {isFreeBlock(block) && <span className="text-[10.5px] text-[var(--text-muted)]">{block.points!.length} {L('köşe', 'corners')}</span>}
      </div>

      {block.type === 'sheet-block' ? (
        <div className="space-y-1">
          <span>{L('Bağlı sayfa', 'Linked sheet')}</span>
          <div className="flex gap-1.5">
            <select
              data-testid="block-sheet"
              aria-label={L('Bağlı sayfa', 'Linked sheet')}
              value={block.targetSheetId ?? ''}
              onChange={(e) => set({ targetSheetId: e.target.value, text: sheets.find((s) => s.id === e.target.value)?.name ?? block.text }, L('bağlı sayfa', 'linked sheet'))}
              className={field}
            >
              {sheets.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {block.targetSheetId && (
              <button type="button" onClick={() => onOpenSheet(block.targetSheetId!)} className="px-2 rounded bg-[#20B1C8] text-[#0B121F] font-semibold whitespace-nowrap">
                {L('Aç', 'Open')}
              </button>
            )}
          </div>
        </div>
      ) : (
        (block.type === 'section-box' || block.type === 'textbox') && (
          <div className="space-y-1">
            <span>{block.type === 'textbox' ? L('Metin', 'Text') : L('Başlık', 'Title')}</span>
            <DraftField testId="block-title" label={L('Başlık', 'Title')} value={block.text ?? ''} onCommit={(text) => set({ text }, L('başlık', 'title'))} />
          </div>
        )
      )}

      {block.type === 'section-box' && (
        <div className="space-y-1">
          <span>{L('Açıklama', 'Description')}</span>
          <DraftField testId="block-note" rows={3} label={L('Açıklama', 'Description')} value={block.note ?? ''} onCommit={(note) => set({ note: note.trim() ? note : undefined }, L('açıklama', 'description'))} />
        </div>
      )}

      {isBlock(block) && (
        <div className="space-y-1">
          <span>{L('Renk', 'Colour')}</span>
          <div className="flex items-center gap-1.5">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`${L('Renk', 'Colour')} ${c}`}
                onClick={() => set({ color: c }, L('renk', 'colour'))}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border-2 ${color.toUpperCase() === c.toUpperCase() ? 'border-white' : 'border-transparent opacity-80 hover:opacity-100'}`}
              />
            ))}
            <input
              type="color"
              data-testid="block-color"
              aria-label={L('Başka renk', 'Other colour')}
              title={L('Başka renk', 'Other colour')}
              value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#3B82F6'}
              onChange={(e) => set({ color: e.target.value.toUpperCase() }, L('renk', 'colour'))}
              className="w-7 h-6 p-0 rounded bg-transparent border border-[var(--border-hairline)] cursor-pointer"
            />
          </div>
        </div>
      )}

      {block.type === 'section-box' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span>{L('Kenar', 'Border')}</span>
            <select data-testid="block-line" value={block.lineStyle ?? 'solid'} onChange={(e) => set({ lineStyle: e.target.value as SchematicAnnotation['lineStyle'] }, L('kenar', 'border'))} className={field}>
              <option value="solid">{L('Düz', 'Solid')}</option>
              <option value="dashed">{L('Kesikli', 'Dashed')}</option>
              <option value="dotted">{L('Noktalı', 'Dotted')}</option>
            </select>
          </label>
          <label className="space-y-1">
            <span>{L('Başlık boyutu', 'Title size')}</span>
            <DraftField
              numeric
              testId="block-font"
              label={L('Başlık boyutu', 'Title size')}
              value={String(block.fontSize ?? 10.5)}
              onCommit={(t) => {
                const v = Number(t.replace(',', '.'));
                if (Number.isFinite(v)) set({ fontSize: Math.min(48, Math.max(6, v)) }, L('başlık boyutu', 'title size'));
              }}
            />
          </label>
        </div>
      )}

      {block.type !== 'line' && block.type !== 'bus' && block.type !== 'circle' && (
        <div className="space-y-1">
          <span>{L('Yer ve ölçü (grid)', 'Place and size (grid)')}</span>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {num('x', 'X', box.x)}
            {num('w', L('En', 'W'), w)}
            {num('y', 'Y', box.y)}
            {num('h', L('Boy', 'H'), h)}
          </div>
        </div>
      )}

      {block.type === 'section-box' && (
        <>
          {check('block-fill', L('İçini renklendir', 'Tint the inside'), block.filled !== false, () => set({ filled: block.filled === false ? undefined : false }, L('dolgu', 'fill')))}
          {check('block-carry', L('Taşırken içindekileri de götür', 'Take the contents along when moving'), Boolean(block.carry), () => set({ carry: block.carry ? undefined : true }, L('birlikte taşıma', 'carry')))}
          <button type="button" data-testid="block-select-contents" onClick={onSelectContents} className="w-full px-2 py-1 rounded border border-[var(--border-hairline)] hover:border-[#20B1C8] text-[var(--text-primary)]">
            {L('İçindekileri seç', 'Select the contents')}
          </button>
        </>
      )}
      <p className="text-[10.5px] text-[var(--text-muted)] leading-relaxed">
        {isFreeBlock(block)
          ? L('Köşeyi sürükleyin; kenar ortasındaki noktayı çekmek yeni köşe ekler, köşeye çift tıklamak onu siler.', 'Drag a corner; pulling the dot on an edge adds a corner, double clicking a corner removes it.')
          : L('Kenar ve köşelerdeki noktaları sürükleyerek boyutlandırın.', 'Drag the dots on the border to resize.')}
      </p>
    </div>,
    slot
  );
};
