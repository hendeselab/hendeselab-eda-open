/**
 * Canvas drawing of every non-copper layer: automatic content (paste, mask,
 * courtyards, assembly drawing, margin, silkscreen) plus the user's drawings.
 */
import React, { useMemo } from 'react';
import { buildAssemblyDrawing } from '../../core/assemblyDrawing';
import { graphicStrokes } from '../../core/boardGraphics';
import { getBoardGraphics } from '../../core/boardOutline';
import type { PtMm } from '../../core/geometry';
import { MASK_EXPANSION_MM, pasteWindows } from '../../core/gerber';
import { getPcbAnalysis } from '../../core/pcbAnalysis';
import { TECH_LAYERS, getLayerInfo, isBackLayer, isCopperLayer } from '../../core/pcbLayers';
import type { PcbGraphicItem, PcbLayerId, ProjectGraph } from '../../core/types';

export const PX_PER_MM = 12;
const f = (v: number) => (v * PX_PER_MM).toFixed(2);

export const pathOf = (points: PtMm[], close = false): string =>
  `M${points.map((p) => `${f(p.x)},${f(p.y)}`).join('L')}${close ? 'Z' : ''}`;

const boxPath = (x: number, y: number, w: number, h: number, r: number): string => {
  const l = x - w / 2;
  const t = y - h / 2;
  const k = Math.min(r, w / 2, h / 2);
  if (k < 0.01) return `M${f(l)},${f(t)}h${f(w)}v${f(h)}h${f(-w)}Z`;
  const a = `${f(k)},${f(k)} 0 0 1 `;
  return `M${f(l + k)},${f(t)}h${f(w - 2 * k)}a${a}${f(k)},${f(k)}v${f(h - 2 * k)}a${a}${f(-k)},${f(k)}h${f(2 * k - w)}a${a}${f(-k)},${f(-k)}v${f(2 * k - h)}a${a}${f(k)},${f(-k)}Z`;
};

/** One drawing, also used for previews */
export const GraphicShape: React.FC<{
  item: PcbGraphicItem;
  color: string;
  halo?: string;
  fillOpacity?: number;
  dashed?: boolean;
  minPx?: number;
}> = React.memo(({ item, color, halo, fillOpacity = 0.55, dashed, minPx = 1 }) => {
  const strokes = useMemo(() => graphicStrokes(item), [item]);
  return (
    <g data-testid={`pcb-gfx-${item.uuid}`} pointerEvents="none" strokeLinecap="round" strokeLinejoin="round">
      {halo && (
        <path
          d={strokes.map((s) => pathOf(s.points)).join('')}
          fill="none"
          stroke={halo}
          strokeOpacity="0.55"
          strokeWidth={Math.max(minPx, (strokes[0]?.widthMm ?? 0.15) * PX_PER_MM) + 5}
        />
      )}
      {strokes.map((s, i) => (
        <path
          key={i}
          d={pathOf(s.points)}
          fill={s.filled ? color : 'none'}
          fillOpacity={fillOpacity}
          stroke={color}
          strokeWidth={Math.max(minPx, s.widthMm * PX_PER_MM)}
          strokeDasharray={dashed ? '5 3' : undefined}
        />
      ))}
    </g>
  );
});
GraphicShape.displayName = 'GraphicShape';

interface AutoArt {
  /** Filled areas */
  fill?: string;
  lines: Array<{ d: string; widthMm: number }>;
}

/** Automatic content of one layer, grouped into a few paths */
function autoArt(project: ProjectGraph, layer: PcbLayerId, opts: { references: boolean; values: boolean }): AutoArt {
  const { model, silk } = getPcbAnalysis(project);
  const side = isBackLayer(layer) ? 'B.Cu' : 'F.Cu';
  if (layer.endsWith('.Mask')) {
    const g = MASK_EXPANSION_MM * 2;
    const pads = model.pads.filter((p) => p.layers.includes(side));
    const vias = project.pcb.vias.flatMap((v, i) => (v.protection === 'none' ? [model.vias[i]] : []));
    return {
      fill: [
        ...pads.map((p) => boxPath(p.x, p.y, p.w + g, p.h + g, p.shape === 'rect' ? 0 : (Math.min(p.w, p.h) + g) / 2)),
        ...vias.map((v) => boxPath(v.x, v.y, v.diaMm + g, v.diaMm + g, (v.diaMm + g) / 2)),
      ].join(''),
      lines: [],
    };
  }
  if (layer.endsWith('.Paste')) {
    return {
      fill: model.pads
        .filter((p) => p.drillMm <= 0 && p.layers.length === 1 && p.layers[0] === side)
        .flatMap((p) => {
          const win = pasteWindows(p);
          return win.map((w) => boxPath(w.x, w.y, w.w, w.h, win.length > 1 || p.shape === 'rect' ? 0 : Math.min(w.w, w.h) / 2));
        })
        .join(''),
      lines: [],
    };
  }
  const byWidth = new Map<number, string[]>();
  const put = (points: PtMm[], widthMm: number) => {
    const list = byWidth.get(widthMm);
    if (list) list.push(pathOf(points));
    else byWidth.set(widthMm, [pathOf(points)]);
  };
  if (layer.endsWith('.SilkS')) {
    for (const s of side === 'F.Cu' ? silk.front : silk.back) {
      if (s.kind === 'graphic' || (s.kind === 'refdes' && !opts.references)) continue;
      put(s.points, s.widthMm);
    }
  } else {
    for (const s of buildAssemblyDrawing(project, layer)) {
      if ((s.kind === 'reference' && !opts.references) || (s.kind === 'value' && !opts.values)) continue;
      put(s.points, s.widthMm);
    }
  }
  return { lines: [...byWidth].map(([widthMm, d]) => ({ widthMm, d: d.join('') })) };
}

export interface BoardDrawingsProps {
  /** Snapshot for the automatic content; may lag behind while something is dragged */
  settled: ProjectGraph;
  project: ProjectGraph;
  layers: PcbLayerId[];
  activeLayer: PcbLayerId;
  dimmed: number | null;
  shapes: boolean;
  shapeOpacity: number;
  references: boolean;
  values: boolean;
  anchors: boolean;
  selected: Set<string>;
  /** Minimum line width in board pixels, so thin lines stay visible when zoomed out */
  minPx: number;
}

export const BoardDrawings: React.FC<BoardDrawingsProps> = React.memo(
  ({ settled, project, layers, activeLayer, dimmed, shapes, shapeOpacity, references, values, anchors, selected, minPx }) => {
    const art = useMemo(
      () =>
        new Map<PcbLayerId, AutoArt>(
          layers.filter((l) => !isCopperLayer(l)).map((l) => [l, autoArt(settled, l, { references, values })] as const)
        ),
      [layers, references, settled, values]
    );
    const graphics = useMemo(() => getBoardGraphics(project.pcb), [project.pcb]);
    // Back side first, board profile and the active layer on top
    const order = useMemo(() => {
      const rank = (l: PcbLayerId) => (l === activeLayer ? 3 : l === 'Edge.Cuts' ? 2 : isBackLayer(l) ? 0 : 1);
      return [...layers].sort((a, b) => rank(a) - rank(b));
    }, [activeLayer, layers]);
    return (
      <g pointerEvents="none">
        {order.map((layer) => {
          const info = getLayerInfo(layer);
          const a = art.get(layer);
          const items = shapes ? graphics.filter((g) => g.layer === layer) : [];
          if (!a?.fill && !a?.lines.length && items.length === 0) return null;
          return (
            <g
              key={layer}
              data-testid={layer === 'F.SilkS' ? 'pcb-silk-front' : layer === 'B.SilkS' ? 'pcb-silk-back' : `pcb-layer-art-${layer}`}
              opacity={dimmed !== null && layer !== activeLayer && layer !== 'Edge.Cuts' ? dimmed : 1}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {a?.fill && <path d={a.fill} fill={info.color} fillOpacity={0.42} stroke={info.color} strokeOpacity={0.8} strokeWidth={0.6} />}
              {a?.lines.map((l) => (
                <path
                  key={l.widthMm}
                  d={l.d}
                  fill="none"
                  stroke={info.color}
                  strokeOpacity={layer.endsWith('CrtYd') ? 0.5 : 0.9}
                  strokeWidth={Math.max(minPx * 0.7, l.widthMm * PX_PER_MM)}
                />
              ))}
              <g opacity={shapeOpacity}>
                {items.map((g) => (
                  <GraphicShape
                    key={g.uuid}
                    item={g}
                    color={selected.has(g.uuid) ? '#FFFFFF' : info.color}
                    halo={selected.has(g.uuid) ? '#38BDF8' : undefined}
                    minPx={layer === 'Edge.Cuts' ? minPx * 1.6 : minPx}
                  />
                ))}
              </g>
              {anchors &&
                items
                  .filter((g) => g.kind === 'text')
                  .map((g) => (
                    <path
                      key={`a-${g.uuid}`}
                      d={`M${f(g.x1Mm - 0.4)},${f(g.y1Mm)}h${f(0.8)}M${f(g.x1Mm)},${f(g.y1Mm - 0.4)}v${f(0.8)}`}
                      stroke="#C084FC"
                      strokeWidth={minPx}
                    />
                  ))}
            </g>
          );
        })}
      </g>
    );
  }
);
BoardDrawings.displayName = 'BoardDrawings';

export const ALL_TECH_LAYER_IDS = TECH_LAYERS.map((l) => l.id);
