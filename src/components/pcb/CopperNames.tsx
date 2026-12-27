import React, { useMemo } from 'react';
import { nmToMm } from '../../core/library';
import type { CopperLayer, PcbTrack } from '../../core/types';
import { PX_PER_MM } from './BoardDrawings';

export interface NamedPad {
  key: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  drilled: boolean;
  layer: CopperLayer | 'All';
  number: string;
  net: string | null;
}

/** Smallest text that can still be read, in screen px */
const MIN_FONT = 6;
const FONT = 'JetBrains Mono, monospace';
const textWidth = (s: string, size: number) => s.length * size * 0.61;

/**
 * Net names on pads and tracks. Names sit inside the copper as soon as it is big enough on screen;
 * for thinner tracks each net gets one outlined name per layer on its longest straight.
 */
export const CopperNames: React.FC<{
  tracks: PcbTrack[];
  pads: NamedPad[];
  showNames: boolean;
  showTracks: boolean;
  visible: (layer: CopperLayer) => boolean;
  zoom: number;
  /** Part of the board on screen, in mm */
  area: { minX: number; minY: number; maxX: number; maxY: number };
  highlighted: string | null;
  dimOthers: boolean;
}> = ({ tracks, pads, showNames, showTracks, visible, zoom, area, highlighted, dimOthers }) => {
  const scale = PX_PER_MM * zoom;
  const { minX, minY, maxX, maxY } = area;

  const labels = useMemo(() => {
    const out: Array<{ key: string; net: string; x: number; y: number; angle: number; size: number; inside: boolean }> = [];
    if (!showNames || !showTracks) return out;
    const inside = (x: number, y: number) => x >= minX && x <= maxX && y >= minY && y <= maxY;
    const thin: Array<{ id: string; net: string; x: number; y: number; angle: number; len: number }> = [];
    // Room taken by names, as circles along the text, in screen px
    const taken: Array<[number, number, number]> = [];
    const circles = (x: number, y: number, angle: number, width: number, size: number) => {
      const n = Math.max(1, Math.ceil(width / size));
      const [dx, dy] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      return Array.from({ length: n }, (_, i): [number, number, number] => {
        const d = ((i + 0.5) / n - 0.5) * width;
        return [x * scale + dx * d, y * scale + dy * d, size * 0.6];
      });
    };
    const named = new Set<string>();
    for (const t of tracks) {
      if (!t.netName || !visible(t.layer)) continue;
      const id = `${t.layer}|${t.netName}`;
      const size = Math.min(nmToMm(t.widthNm) * scale * 0.78, 12);
      const need = textWidth(t.netName, size) + 8;
      for (let i = 1; i < t.points.length; i++) {
        const [a, b] = [t.points[i - 1], t.points[i]];
        const [ax, ay, bx, by] = [nmToMm(a.xNm), nmToMm(a.yNm), nmToMm(b.xNm), nmToMm(b.yNm)];
        const len = Math.hypot(bx - ax, by - ay) * scale;
        let angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
        if (angle > 90 || angle <= -90) angle += 180;
        if (size >= MIN_FONT && len >= need) {
          // Long tracks repeat the name so that it stays in sight
          const n = Math.max(1, Math.floor(len / 260));
          for (let k = 0; k < n; k++) {
            const f = (k + 0.5) / n;
            const [x, y] = [ax + (bx - ax) * f, ay + (by - ay) * f];
            if (!inside(x, y)) continue;
            named.add(id);
            taken.push(...circles(x, y, angle, textWidth(t.netName, size), size));
            out.push({ key: `${t.uuid}-${i}-${k}`, net: t.netName, x, y, angle, size, inside: true });
          }
        } else {
          const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
          if (inside(x, y)) thin.push({ id, net: t.netName, x, y, angle, len });
        }
      }
    }
    for (const b of thin.sort((p, q) => q.len - p.len)) {
      const size = 8.5;
      const width = textWidth(b.net, size);
      if (named.has(b.id) || b.len < width) continue;
      // The next straight of the net gets its turn when this place is taken
      const c = circles(b.x, b.y, b.angle, width, size);
      if (c.some(([x, y, r]) => taken.some(([u, v, q]) => Math.hypot(x - u, y - v) < r + q))) continue;
      taken.push(...c);
      named.add(b.id);
      out.push({ key: `b-${b.id}`, net: b.net, x: b.x, y: b.y, angle: b.angle, size, inside: false });
    }
    return out;
  }, [tracks, showNames, showTracks, visible, scale, minX, minY, maxX, maxY]);

  const faded = (net: string | null) => (highlighted && dimOthers && net !== highlighted ? 0.2 : 1);
  return (
    <g data-testid="pcb-copper-names" pointerEvents="none" fontFamily={FONT} textAnchor="middle">
      {labels.map((l) => (
        <text
          key={l.key}
          data-net={l.net}
          transform={`translate(${l.x * PX_PER_MM} ${l.y * PX_PER_MM}) rotate(${l.angle}) scale(${1 / zoom})`}
          dy={l.size * 0.35}
          fontSize={l.size}
          fontWeight="700"
          opacity={faded(l.net)}
          fill={l.inside ? '#0B121F' : '#F4F7FA'}
          {...(l.inside ? {} : { stroke: '#0B121F', strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' })}
        >
          {l.net}
        </text>
      ))}
      {pads.map((p) => {
        if (p.xMm < minX || p.xMm > maxX || p.yMm < minY || p.yMm > maxY) return null;
        // Text runs along the longer side of the pad
        const upright = p.heightMm > p.widthMm * 1.35;
        const w = (upright ? p.heightMm : p.widthMm) * scale;
        const h = (upright ? p.widthMm : p.heightMm) * scale;
        const net = showNames ? p.net : null;
        const fit = (s: string, room: number) => Math.min(room, (w * 0.92) / Math.max(1, s.length * 0.61), 13);
        const both = net && p.number ? Math.min(fit(net, h * 0.4), h * 0.4) : 0;
        const lines: Array<{ text: string; size: number; dy: number }> = [];
        if (net && both >= MIN_FONT) {
          lines.push({ text: p.number, size: fit(p.number, h * 0.4), dy: -h * 0.08 }, { text: net, size: both, dy: h * 0.36 });
        } else if (net && fit(net, h * 0.72) >= MIN_FONT) {
          const s = fit(net, h * 0.72);
          lines.push({ text: net, size: s, dy: s * 0.35 });
        } else if (p.number && fit(p.number, h * 0.6) >= MIN_FONT) {
          const s = fit(p.number, h * 0.6);
          lines.push({ text: p.number, size: s, dy: s * 0.35 });
        }
        if (lines.length === 0) return null;
        return (
          <g key={p.key} opacity={faded(p.net)} transform={`translate(${p.xMm * PX_PER_MM} ${p.yMm * PX_PER_MM})${upright ? ' rotate(-90)' : ''} scale(${1 / zoom})`}>
            {lines.map((l, i) => (
              <text
                key={i}
                dy={l.dy}
                fontSize={l.size}
                fontWeight="700"
                fill={p.drilled ? '#F4F7FA' : '#1E1504'}
                {...(p.drilled ? { stroke: '#0B121F', strokeWidth: 2.4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' } : {})}
              >
                {l.text}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
};
