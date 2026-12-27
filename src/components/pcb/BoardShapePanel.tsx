/** Board size and shape: ready-made profiles, exact sizes, corner table, new contour */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { type BoardShape, editGraphics, getEdgeGraphics, resolveBoardProfile, setBoardShape } from '../../core/boardOutline';
import type { Language } from '../../core/i18n';
import { nmToMm } from '../../core/library';
import { dragGraphicHandle } from '../../core/pcbSelection';
import type { PcbBoard, PcbGridConfig, ProjectGraph } from '../../core/types';
import { LengthInput } from './GridPanel';

const btn = 'px-2 py-1 rounded border border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#20B1C8]/70 hover:text-[#20B1C8]';

export const BoardShapePanel: React.FC<{
  lang: Language;
  project: ProjectGraph;
  unit: PcbGridConfig['unit'];
  onApply: (update: (pcb: PcbBoard) => PcbBoard, detail: string) => void;
  onDrawNew: () => void;
  onAddDimensions: () => void;
  onSelectEdge: (uuid: string) => void;
  onOpenDxf: () => void;
  onClose: () => void;
}> = ({ lang, project, unit, onApply, onDrawNew, onAddDimensions, onSelectEdge, onOpenDxf, onClose }) => {
  const tr = lang === 'tr';
  const w = nmToMm(project.pcb.widthNm);
  const h = nmToMm(project.pcb.heightNm);
  const edges = useMemo(() => getEdgeGraphics(project.pcb), [project.pcb]);
  const profile = useMemo(() => resolveBoardProfile(edges), [edges]);
  const outer = edges.filter((g) => profile.outerUuids.includes(g.uuid));
  const arcR = outer.find((g) => g.kind === 'arc');
  const [shape, setShape] = useState<BoardShape>(
    outer.length === 1 && outer[0].kind === 'circle' ? 'circle' : arcR ? 'rounded' : outer.length === 6 ? 'l-shape' : outer.length === 8 ? 'chamfer' : 'rect'
  );
  const [size, setSize] = useState({ w, h, corner: 3, nw: w / 2, nh: h / 2 });
  const SHAPES: Array<[BoardShape, string]> = [
    ['rect', tr ? 'Dikdörtgen' : 'Rectangle'],
    ['rounded', tr ? 'Yuvarlak köşeli' : 'Rounded'],
    ['chamfer', tr ? 'Pahlı köşeli' : 'Chamfered'],
    ['circle', tr ? 'Daire' : 'Circle'],
    ['l-shape', tr ? 'L biçimli' : 'L-shaped'],
  ];
  const apply = (s = shape, z = size) =>
    onApply(
      (pcb) => setBoardShape(pcb, { shape: s, widthMm: z.w, heightMm: s === 'circle' ? z.w : z.h, cornerMm: z.corner, notchWMm: z.nw, notchHMm: z.nh }),
      `${z.w} × ${s === 'circle' ? z.w : z.h} mm (${s})`
    );
  const field = (label: string, value: number, key: keyof typeof size, testId: string, min = 1) => (
    <label className="flex-1 min-w-0">
      <span className="text-[10.5px] text-[var(--text-muted)]">{label}</span>
      <LengthInput
        label={label}
        testId={testId}
        valueMm={value}
        unit={unit}
        min={min}
        max={1500}
        onCommit={(v) => {
          const next = { ...size, w, h, [key]: v };
          setSize(next);
          apply(shape, next);
        }}
      />
    </label>
  );
  // Corners exist as shared line ends only when the contour is made of lines and arcs
  const lines = outer.filter((g) => g.kind === 'line' || g.kind === 'arc');
  const startOf = (g: (typeof lines)[number]) => (g.kind === 'line' ? { x: g.x1Mm, y: g.y1Mm } : { x: g.points?.[0].xMm ?? 0, y: g.points?.[0].yMm ?? 0 });
  return (
    <div
      data-testid="pcb-shape-panel"
      className="absolute top-2 left-2 z-30 w-[min(300px,calc(100%-16px))] max-h-[calc(100%-16px)] overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-2.5 text-[11px] space-y-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs text-[var(--text-primary)]">{tr ? 'Kart boyutu ve şekli (Edge.Cuts)' : 'Board size and shape (Edge.Cuts)'}</span>
        <button type="button" aria-label={tr ? 'Kapat' : 'Close'} onClick={onClose} className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {SHAPES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`board-shape-${id}`}
            aria-pressed={shape === id}
            onClick={() => {
              setShape(id);
              const next = { ...size, w, h, nw: Math.min(size.nw, w - 1), nh: Math.min(size.nh, h - 1) };
              setSize(next);
              apply(id, next);
            }}
            className={`py-1 px-1 rounded border text-[10.5px] ${shape === id ? 'border-[#E6E65C]/70 bg-[#E6E65C]/12 text-[#C9B72E]' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        {field(shape === 'circle' ? (tr ? 'Çap' : 'Diameter') : tr ? 'Genişlik (X)' : 'Width (X)', w, 'w', 'board-width-input')}
        {shape !== 'circle' && field(tr ? 'Yükseklik (Y)' : 'Height (Y)', h, 'h', 'board-height-input')}
        {(shape === 'rounded' || shape === 'chamfer') &&
          field(shape === 'rounded' ? (tr ? 'Köşe R' : 'Corner R') : tr ? 'Pah' : 'Chamfer', size.corner, 'corner', 'board-corner-input', 0)}
      </div>
      {shape === 'l-shape' && (
        <div className="flex gap-1.5">
          {field(tr ? 'Çentik X' : 'Notch X', size.nw, 'nw', 'board-notch-w-input')}
          {field(tr ? 'Çentik Y' : 'Notch Y', size.nh, 'nh', 'board-notch-h-input')}
        </div>
      )}
      <div
        data-testid="board-profile-status"
        className={`flex items-start gap-1.5 ${profile.outline && profile.problems.length === 0 ? 'text-emerald-500' : 'text-rose-400'}`}
      >
        {profile.outline && profile.problems.length === 0 ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
        <span>
          {profile.outline && profile.problems.length === 0
            ? `${tr ? 'Kontur kapalı' : 'Contour closed'} · ${w.toFixed(2)} × ${h.toFixed(2)} mm · ${profile.cutouts.length} ${tr ? 'iç kesim' : 'cutouts'}`
            : tr
              ? `Kontur kapalı değil (${profile.problems.length} sorun). Üretim için uçları birleştirin.`
              : `Contour is not closed (${profile.problems.length} problems). Join the ends before fabrication.`}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" data-testid="board-draw-new-btn" onClick={onDrawNew} className={btn}>
          {tr ? 'Konturu elle çiz' : 'Draw contour'}
        </button>
        <button type="button" data-testid="board-add-dimensions-btn" onClick={onAddDimensions} className={btn}>
          {tr ? 'Dış ölçüleri ekle' : 'Add dimensions'}
        </button>
        <button type="button" onClick={onOpenDxf} className={btn}>
          DXF
        </button>
      </div>
      {lines.length > 0 && lines.length <= 40 && (
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
          <div className="text-[10.5px] text-[var(--text-muted)]">{tr ? 'Köşeler (X, Y). Karttaki tutamaçları da sürükleyebilirsiniz.' : 'Corners (X, Y). You can also drag the handles on the board.'}</div>
          {lines.map((g, i) => {
            const c = startOf(g);
            return (
              <div key={g.uuid} className="flex items-center gap-1" onMouseEnter={() => onSelectEdge(g.uuid)}>
                <span className="w-4 text-[10px] text-[var(--text-muted)]">{i + 1}</span>
                {(['x', 'y'] as const).map((axis) => (
                  <LengthInput
                    key={axis}
                    label={`${tr ? 'Köşe' : 'Corner'} ${i + 1} ${axis.toUpperCase()}`}
                    testId={`board-corner-${i + 1}-${axis}`}
                    valueMm={c[axis]}
                    unit={unit}
                    onCommit={(v) => onApply((pcb) => dragGraphicHandle(pcb, g.uuid, 0, { ...c, [axis]: v }), `${tr ? 'Köşe' : 'Corner'} ${i + 1}`)}
                  />
                ))}
                <button
                  type="button"
                  title={tr ? 'Bu kenarı ikiye böl' : 'Split this edge'}
                  aria-label={tr ? `${i + 1}. kenarı böl` : `Split edge ${i + 1}`}
                  disabled={g.kind !== 'line'}
                  onClick={() =>
                    onApply(
                      (pcb) =>
                        editGraphics(pcb, (items) =>
                          items.flatMap((it) => {
                            if (it.uuid !== g.uuid || it.x2Mm === undefined || it.y2Mm === undefined) return [it];
                            const mx = Number(((it.x1Mm + it.x2Mm) / 2).toFixed(4));
                            const my = Number(((it.y1Mm + it.y2Mm) / 2).toFixed(4));
                            return [
                              { ...it, x2Mm: mx, y2Mm: my },
                              { ...it, uuid: `gfx-${Date.now()}`, x1Mm: mx, y1Mm: my },
                            ];
                          })
                        ),
                      tr ? 'Kenar bölündü' : 'Edge split'
                    )
                  }
                  className="p-1 text-[var(--text-muted)] hover:text-[#20B1C8] disabled:opacity-30"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label={tr ? `${i + 1}. köşeyi sil` : `Delete corner ${i + 1}`}
                  disabled={lines.length <= 3 || g.kind !== 'line'}
                  onClick={() =>
                    onApply((pcb) => {
                      // The previous edge takes over this edge's far end
                      const prev = lines[(i + lines.length - 1) % lines.length];
                      return editGraphics(pcb, (items) =>
                        items
                          .filter((it) => it.uuid !== g.uuid)
                          .map((it) => {
                            if (it.uuid !== prev.uuid) return it;
                            if (it.kind === 'line') return { ...it, x2Mm: g.x2Mm, y2Mm: g.y2Mm };
                            const points = it.points?.map((p, k) => (k === 2 ? { xMm: g.x2Mm ?? p.xMm, yMm: g.y2Mm ?? p.yMm } : p));
                            return { ...it, points };
                          })
                      );
                    }, tr ? 'Köşe silindi' : 'Corner deleted')
                  }
                  className="p-1 text-[var(--text-muted)] hover:text-rose-400 disabled:opacity-30"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
