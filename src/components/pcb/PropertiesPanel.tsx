/** Exact values of the current selection, editable in place */
import React from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import { graphicHandles, moveGraphicHandle } from '../../core/boardGraphics';
import { editGraphics, getBoardGraphics } from '../../core/boardOutline';
import { withBoardPourAsZone } from '../../core/copperPour';
import type { Language } from '../../core/i18n';
import { mmToNm, nmToMm } from '../../core/library';
import { getBoardLayers } from '../../core/pcbLayers';
import { type PcbItemKey, dragGraphicHandle, keyKind, keyUuid, moveItems } from '../../core/pcbSelection';
import type { CopperLayer, CopperPourConfig, PcbBoard, PcbGraphicItem, PcbGridConfig, PcbLayerId, ProjectGraph, ViaProtectionType } from '../../core/types';
import { LengthInput } from './GridPanel';

const sel = 'w-full px-1 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]';

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="grid grid-cols-[74px_1fr] items-center gap-1.5">
    <span className="text-[10.5px] text-[var(--text-muted)] truncate">{label}</span>
    <span className="min-w-0">{children}</span>
  </label>
);

export interface StitchSettings {
  pitchMm: number;
  fencePitchMm: number;
  fenceGapMm: number;
}

const action = 'w-full px-2 py-1 rounded border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] hover:border-[#20B1C8] disabled:opacity-40';

export const PropertiesPanel: React.FC<{
  lang: Language;
  project: ProjectGraph;
  selection: PcbItemKey[];
  unit: PcbGridConfig['unit'];
  netNames: string[];
  onChange: (update: (pcb: PcbBoard, project: ProjectGraph) => PcbBoard, detail: string) => void;
  onDelete: () => void;
  onRotate: () => void;
  /** Settings a zone uses where it has none of its own */
  pour: CopperPourConfig;
  stitch: StitchSettings;
  onStitchChange: (s: StitchSettings) => void;
  /** Vias inside a zone, or a fence of this net beside a track */
  onAddVias: (key: PcbItemKey, fenceNet?: string) => void;
  onClassSizes: () => void;
  onOutlineZone: (uuid: string) => void;
  onCutZone: () => void;
  onMergeZones: () => void;
  onClose: () => void;
  /** Place in the docked properties panel; without one the box floats over the board */
  slot: HTMLElement | null;
}> = ({ slot, lang, project, selection, unit, netNames, onChange, onDelete, onRotate, onClose, pour, stitch, onStitchChange, onAddVias, onClassSizes, onOutlineZone, onCutZone, onMergeZones }) => {
  const tr = lang === 'tr';
  const { pcb } = project;
  const [fenceNet, setFenceNet] = React.useState('GND');
  if (selection.length === 0) return null;
  const layers = getBoardLayers(pcb.stackup);
  const copper = layers.filter((l) => l.id.endsWith('.Cu'));
  const one = selection.length === 1 ? selection[0] : null;
  const kind = one ? keyKind(one) : null;
  const id = one ? keyUuid(one) : '';
  // The docked panel already has the full details of a part that comes from the schematic
  if (slot && kind === 'fp' && project.components.some((c) => c.uuid === id)) return null;
  const NAMES: Record<string, string> = tr
    ? { fp: 'Footprint', track: 'Bakır yol', via: 'Via', pad: 'Pad', gfx: 'Çizim', zone: 'Bakır bölge', keepout: 'Kural alanı' }
    : { fp: 'Footprint', track: 'Track', via: 'Via', pad: 'Pad', gfx: 'Drawing', zone: 'Zone', keepout: 'Rule area' };
  const len = (label: string, value: number, commit: (v: number) => void, testId?: string, min?: number) => (
    <Row label={label}>
      <LengthInput label={label} testId={testId} valueMm={value} unit={unit} min={min} onCommit={commit} />
    </Row>
  );
  const pick = (label: string, value: string, options: Array<[string, string]>, commit: (v: string) => void, testId?: string) => (
    <Row label={label}>
      <select aria-label={label} data-testid={testId} value={value} onChange={(e) => commit(e.target.value)} className={sel}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Row>
  );
  const nets: Array<[string, string]> = netNames.map((n) => [n, n]);
  const check = (key: string, label: string, on: boolean, flip: () => void) => (
    <label key={key} className="flex items-center gap-2 text-[11px]">
      <input type="checkbox" data-testid={`prop-${key}`} checked={on} onChange={flip} className="accent-[#20B1C8]" />
      {label}
    </label>
  );
  const head = (key: string, label: string) => (
    <div key={key} className="pt-1.5 mt-1 border-t border-[var(--border-subtle)] text-[10.5px] font-semibold text-[var(--text-secondary)]">{label}</div>
  );
  const body: React.ReactNode[] = [];
  let title = one ? NAMES[kind ?? ''] : `${selection.length} ${tr ? 'öğe seçili' : 'items selected'}`;
  let canDelete = kind !== 'pad';

  if (kind === 'fp') {
    const f = pcb.footprints.find((x) => x.uuid === id);
    if (!f) return null;
    title = f.refdes;
    const move = (axis: 'x' | 'y', v: number) =>
      onChange((_, p) => moveItems(p, [one as PcbItemKey], axis === 'x' ? v - nmToMm(f.xNm) : 0, axis === 'y' ? v - nmToMm(f.yNm) : 0), `${f.refdes} ${axis}=${v}`);
    body.push(
      <Row key="fp" label="Footprint"><span className="font-mono text-[10.5px] truncate block" title={f.footprintId}>{f.footprintId}</span></Row>,
      <React.Fragment key="x">{len('X', nmToMm(f.xNm), (v) => move('x', v), 'prop-x')}</React.Fragment>,
      <React.Fragment key="y">{len('Y', nmToMm(f.yNm), (v) => move('y', v), 'prop-y')}</React.Fragment>,
      <Row key="r" label={tr ? 'Açı' : 'Angle'}>
        <button type="button" onClick={onRotate} disabled={f.locked} className={`${sel} text-left disabled:opacity-50`}>{f.rotation}° ↻</button>
      </Row>,
      <Row key="l" label={tr ? 'Kilitli' : 'Locked'}>
        <input type="checkbox" checked={Boolean(f.locked)} onChange={() => onChange((b) => ({ ...b, footprints: b.footprints.map((x) => (x.uuid === id ? { ...x, locked: !x.locked } : x)) }), f.refdes)} className="accent-[#20B1C8]" />
      </Row>
    );
  } else if (kind === 'track') {
    const t = pcb.tracks.find((x) => x.uuid === id);
    if (!t) return null;
    const set = (patch: Partial<typeof t>, d: string) => onChange((b) => ({ ...b, tracks: b.tracks.map((x) => (x.uuid === id ? { ...x, ...patch } : x)) }), d);
    let l = 0;
    for (let i = 1; i < t.points.length; i++) l += Math.hypot(t.points[i].xNm - t.points[i - 1].xNm, t.points[i].yNm - t.points[i - 1].yNm);
    body.push(
      <React.Fragment key="w">{len(tr ? 'Genişlik' : 'Width', nmToMm(t.widthNm), (v) => set({ widthNm: mmToNm(v) }, `W=${v}`), 'prop-width', 0.05)}</React.Fragment>,
      <React.Fragment key="l">{pick(tr ? 'Katman' : 'Layer', t.layer, copper.map((c) => [c.id, c.id]), (v) => set({ layer: v as CopperLayer }, v), 'prop-layer')}</React.Fragment>,
      <React.Fragment key="n">{pick(tr ? 'Ağ' : 'Net', t.netName, nets.some(([n]) => n === t.netName) ? nets : [[t.netName, t.netName || '—'], ...nets], (v) => set({ netName: v }, v), 'prop-net')}</React.Fragment>,
      <Row key="len" label={tr ? 'Uzunluk' : 'Length'}><span className="font-mono">{nmToMm(l).toFixed(3)} mm</span></Row>,
      <button key="class" type="button" data-testid="prop-class-size" onClick={onClassSizes} className={action}>{tr ? 'Ağ sınıfı genişliğini uygula' : 'Use net class width'}</button>,
      <p key="hint" className="text-[10px] leading-relaxed text-[var(--text-muted)]">{tr ? 'Yolu tutup çekin: parça kaydırılır, köşeler takip eder. Köşeye çift tıklamak onu siler.' : 'Drag the track: the run slides and its corners follow. Double click a corner to remove it.'}</p>,
      head('fence', tr ? 'Yolun iki yanına via dizisi' : 'Via fence beside the track'),
      <React.Fragment key="fn">{pick(tr ? 'Ağ' : 'Net', fenceNet, nets, setFenceNet, 'fence-net')}</React.Fragment>,
      <React.Fragment key="fp">{len(tr ? 'Adım' : 'Pitch', stitch.fencePitchMm, (v) => onStitchChange({ ...stitch, fencePitchMm: v }), 'fence-pitch', 0.5)}</React.Fragment>,
      <React.Fragment key="fg">{len(tr ? 'Yola boşluk' : 'Gap', stitch.fenceGapMm, (v) => onStitchChange({ ...stitch, fenceGapMm: v }), 'fence-gap', 0.1)}</React.Fragment>,
      <button key="fa" type="button" data-testid="fence-add" disabled={fenceNet === t.netName} onClick={() => onAddVias(one as PcbItemKey, fenceNet)} className={action}>{tr ? 'Vialarını ekle' : 'Add vias'}</button>
    );
  } else if (kind === 'via') {
    const v0 = pcb.vias.find((x) => x.uuid === id);
    if (!v0) return null;
    const set = (patch: Partial<typeof v0>, d: string) => onChange((b) => ({ ...b, vias: b.vias.map((x) => (x.uuid === id ? { ...x, ...patch } : x)) }), d);
    body.push(
      <React.Fragment key="d">{len(tr ? 'Çap' : 'Diameter', nmToMm(v0.diameterNm), (v) => set({ diameterNm: mmToNm(Math.max(v, nmToMm(v0.drillNm) + 0.05)) }, `Ø${v}`), 'prop-via-dia', 0.15)}</React.Fragment>,
      <React.Fragment key="h">{len(tr ? 'Delik' : 'Drill', nmToMm(v0.drillNm), (v) => set({ drillNm: mmToNm(Math.min(v, nmToMm(v0.diameterNm) - 0.05)) }, `Ø${v}`), 'prop-via-drill', 0.1)}</React.Fragment>,
      <React.Fragment key="n">{pick(tr ? 'Ağ' : 'Net', v0.netName, nets.some(([n]) => n === v0.netName) ? nets : [[v0.netName, v0.netName || '—'], ...nets], (v) => set({ netName: v }, v))}</React.Fragment>,
      <React.Fragment key="p">{pick(tr ? 'Kaplama' : 'Protection', v0.protection ?? 'tented', [['tented', 'Tented'], ['plugged', 'Plugged'], ['capped', 'Capped'], ['none', tr ? 'Açık' : 'Open']], (v) => set({ protection: v as ViaProtectionType }, v))}</React.Fragment>
    );
  } else if (kind === 'zone') {
    const z = (withBoardPourAsZone(pcb).zones ?? []).find((x) => x.uuid === id);
    if (!z) return null;
    const set = (patch: Partial<typeof z>, d: string) =>
      onChange((board) => {
        const b = withBoardPourAsZone(board);
        return { ...b, zones: (b.zones ?? []).map((x) => (x.uuid === id ? { ...x, ...patch } : x)) };
      }, d);
    const cfg = { ...pour, ...z.config };
    const conf = (patch: Partial<CopperPourConfig>, d: string) => set({ config: { ...z.config, ...patch } }, d);
    const word = (a: string, b: string) => (tr ? a : b);
    body.push(
      <React.Fragment key="n">{pick(word('Ağ', 'Net'), z.netName, nets.some(([n]) => n === z.netName) ? nets : [[z.netName, z.netName], ...nets], (v) => set({ netName: v }, v), 'prop-net')}</React.Fragment>,
      <React.Fragment key="l">{pick(word('Katman', 'Layer'), z.layer, copper.map((c) => [c.id, c.id]), (v) => set({ layer: v as CopperLayer }, v), 'prop-layer')}</React.Fragment>,
      <Row key="p" label={word('Öncelik', 'Priority')}>
        <input type="number" min={0} max={99} value={z.priority ?? 0} title={word('Üst üste gelen bölgelerde büyük olan kazanır', 'Where zones overlap the higher one wins')} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => set({ priority: Math.max(0, Math.round(Number(e.target.value) || 0)) }, `P${e.target.value}`)} className={sel} />
      </Row>,
      <React.Fragment key="c">{len(word('Boşluk', 'Clearance'), cfg.clearanceMm, (v) => conf({ clearanceMm: v }, `C=${v}`), 'zone-clearance', 0.05)}</React.Fragment>,
      <React.Fragment key="mt">{len(word('En ince bakır', 'Min. width'), cfg.minThicknessMm ?? 0.2, (v) => conf({ minThicknessMm: v }, `T=${v}`), 'zone-min', 0.05)}</React.Fragment>,
      head('h-pads', word('Pad bağlantısı', 'Pad connection')),
      <React.Fragment key="ct">{pick(word('Biçim', 'Type'), cfg.connectionType, [['thermal', word('Termal köprü', 'Thermal relief')], ['solid', word('Tam dolu', 'Solid')], ['none', word('Bağlama', 'None')]], (v) => conf({ connectionType: v as CopperPourConfig['connectionType'] }, v), 'zone-connect')}</React.Fragment>,
      ...(cfg.connectionType === 'thermal'
        ? [
            <React.Fragment key="tg">{len(word('Hava boşluğu', 'Gap'), cfg.thermalGapMm, (v) => conf({ thermalGapMm: v }, `G=${v}`), 'zone-gap', 0.05)}</React.Fragment>,
            <React.Fragment key="tw">{len(word('Köprü eni', 'Spoke'), cfg.thermalSpokeWidthMm, (v) => conf({ thermalSpokeWidthMm: v }, `S=${v}`), 'zone-spoke', 0.1)}</React.Fragment>,
            <React.Fragment key="tc">{pick(word('Köprü sayısı', 'Spokes'), String(cfg.thermalSpokeCount), [['4', '4'], ['2', '2']], (v) => conf({ thermalSpokeCount: v === '2' ? 2 : 4 }, `x${v}`))}</React.Fragment>,
          ]
        : []),
      head('h-fill', word('Dolgu', 'Fill')),
      <React.Fragment key="fs">{pick(word('Biçim', 'Style'), cfg.hatch ? 'hatch' : 'solid', [['solid', word('Dolu', 'Solid')], ['hatch', word('Izgara', 'Hatched')]], (v) => conf({ hatch: v === 'hatch' ? { lineMm: 0.5, gapMm: 0.5 } : undefined }, v), 'zone-fill')}</React.Fragment>,
      ...(cfg.hatch
        ? [
            <React.Fragment key="hl">{len(word('Çizgi eni', 'Line'), cfg.hatch.lineMm, (v) => conf({ hatch: { ...cfg.hatch!, lineMm: v } }, `L=${v}`), 'zone-hatch-line', 0.1)}</React.Fragment>,
            <React.Fragment key="hg">{len(word('Çizgi arası', 'Opening'), cfg.hatch.gapMm, (v) => conf({ hatch: { ...cfg.hatch!, gapMm: v } }, `G=${v}`), 'zone-hatch-gap', 0.1)}</React.Fragment>,
          ]
        : []),
      <React.Fragment key="is">{pick(word('Bağlantısız ada', 'Islands'), cfg.islands ?? 'remove', [['remove', word('Sil', 'Remove')], ['keep', word('Bırak', 'Keep')], ['min-area', word('Küçükse sil', 'Remove small')]], (v) => conf({ islands: v as CopperPourConfig['islands'] }, v), 'zone-islands')}</React.Fragment>,
      ...(cfg.islands === 'min-area'
        ? [<Row key="ia" label={word('En az mm²', 'Min. mm²')}><input type="number" min={0} step={1} value={cfg.islandMinMm2 ?? 10} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => conf({ islandMinMm2: Math.max(0, Number(e.target.value) || 0) }, `A=${e.target.value}`)} className={sel} /></Row>]
        : []),
      ...(z.polygonMm
        ? [
            <React.Fragment key="co">{pick(word('Köşeler', 'Corners'), cfg.corners ?? 'sharp', [['sharp', word('Keskin', 'Sharp')], ['chamfer', word('Pahlı', 'Chamfered')], ['fillet', word('Yuvarlak', 'Rounded')]], (v) => conf({ corners: v as CopperPourConfig['corners'] }, v), 'zone-corners')}</React.Fragment>,
            ...(cfg.corners && cfg.corners !== 'sharp' ? [<React.Fragment key="cr">{len(word('Köşe ölçüsü', 'Corner size'), cfg.cornerMm ?? 1, (v) => conf({ cornerMm: v }, `R=${v}`), 'zone-corner-size', 0.1)}</React.Fragment>] : []),
          ]
        : []),
      head('h-shape', word('Sınır', 'Outline')),
      ...(z.polygonMm
        ? [
            <p key="i" className="text-[10px] leading-relaxed text-[var(--text-muted)]" data-testid="zone-shape">
              {word(`${z.polygonMm.length} köşe${z.holesMm?.length ? `, ${z.holesMm.length} boşluk` : ''}. Kareler köşeyi, noktalar kenarı çeker. Noktaya çift tıklamak köşe ekler, kareye çift tıklamak siler.`, `${z.polygonMm.length} corners${z.holesMm?.length ? `, ${z.holesMm.length} openings` : ''}. Squares pull a corner, dots pull an edge. Double click a dot to add a corner, a square to remove it.`)}
            </p>,
            <button key="cut" type="button" data-testid="zone-cut" disabled={z.locked} onClick={onCutZone} className={action}>{word('İçinden alan çıkar', 'Cut an opening')}</button>,
          ]
        : [
            <p key="i" className="text-[10px] text-[var(--text-muted)]">{word('Kartın tamamını kaplar.', 'Covers the whole board.')}</p>,
            <button key="ol" type="button" data-testid="zone-outline" onClick={() => onOutlineZone(id)} className={action}>{word('Sınırını düzenlenebilir yap', 'Make the outline editable')}</button>,
          ]),
      check('zone-locked', word('Kilitli', 'Locked'), Boolean(z.locked), () => set({ locked: !z.locked }, 'lock')),
      head('h-stitch', word('Via dikişi', 'Via stitching')),
      <React.Fragment key="sp">{len(word('Adım', 'Pitch'), stitch.pitchMm, (v) => onStitchChange({ ...stitch, pitchMm: v }), 'stitch-pitch', 0.5)}</React.Fragment>,
      <button key="sa" type="button" data-testid="stitch-add" onClick={() => onAddVias(one as PcbItemKey)} className={action}>{word('Bölgeye via ekle', 'Add vias to the zone')}</button>
    );
  } else if (kind === 'keepout') {
    const k = (pcb.keepoutZones ?? []).find((x) => x.uuid === id);
    if (!k) return null;
    const set = (patch: Partial<typeof k>, d: string) => onChange((b) => ({ ...b, keepoutZones: (b.keepoutZones ?? []).map((x) => (x.uuid === id ? { ...x, ...patch } : x)) }), d);
    body.push(
      <Row key="n" label={tr ? 'Ad' : 'Name'}><input type="text" value={k.reason ?? ''} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => set({ reason: e.target.value }, 'KO')} className={sel} /></Row>,
      <React.Fragment key="l">{pick(tr ? 'Katman' : 'Layer', k.layer, [['All', tr ? 'Tüm bakır' : 'All copper'], ...copper.map((c) => [c.id, c.id] as [string, string])], (v) => set({ layer: v as CopperLayer | 'All' }, v), 'prop-layer')}</React.Fragment>,
      head('h-ban', tr ? 'Buraya girmesin' : 'Keep out'),
      ...([['tracks', 'Yollar', 'Tracks'], ['vias', 'Vialar', 'Vias'], ['pour', 'Bakır dolgu', 'Copper pour']] as const).map(([key, a, b]) => check(`ban-${key}`, tr ? a : b, !k.allow?.[key], () => set({ allow: { ...k.allow, [key]: !k.allow?.[key] } }, key))),
      check('keepout-locked', tr ? 'Kilitli' : 'Locked', Boolean(k.locked), () => set({ locked: !k.locked }, 'lock'))
    );
  } else if (kind === 'pad') {
    canDelete = false;
    const [fpId, pin] = id.split(':');
    const f = pcb.footprints.find((x) => x.uuid === fpId);
    title = `${f?.refdes ?? '?'}.${pin}`;
    body.push(<Row key="i" label={tr ? 'Bilgi' : 'Info'}><span>{tr ? 'Pad, footprint tanımından gelir.' : 'Pads come from the footprint.'}</span></Row>);
  } else if (kind === 'gfx') {
    const g = getBoardGraphics(pcb).find((x) => x.uuid === id);
    if (!g) return null;
    const KIND: Record<PcbGraphicItem['kind'], [string, string]> = {
      line: ['Çizgi', 'Line'], arc: ['Yay', 'Arc'], rect: ['Dikdörtgen', 'Rectangle'], circle: ['Daire', 'Circle'], polygon: ['Poligon', 'Polygon'],
      bezier: ['Bezier eğrisi', 'Bezier curve'], text: ['Metin', 'Text'], textbox: ['Metin kutusu', 'Text box'], table: ['Tablo', 'Table'], dimension: ['Ölçü', 'Dimension'],
    };
    title = KIND[g.kind][tr ? 0 : 1];
    const set = (patch: Partial<PcbGraphicItem>, d: string) => onChange((b) => editGraphics(b, (items) => items.map((x) => (x.uuid === id ? { ...x, ...patch } : x))), d);
    const point = (i: number, label: string) => {
      const p = graphicHandles(g)[i];
      const to = (axis: 'x' | 'y', v: number) =>
        onChange(
          (b) => (g.layer === 'Edge.Cuts' ? dragGraphicHandle(b, id, i, { ...p, [axis]: v }) : editGraphics(b, (items) => items.map((x) => (x.uuid === id ? moveGraphicHandle(x, i, { ...p, [axis]: v }) : x)))),
          `${label} ${axis}=${v}`
        );
      return (
        <Row key={`p${i}`} label={label}>
          <span className="flex gap-1">
            <LengthInput label={`${label} X`} testId={`prop-p${i}-x`} valueMm={p.x} unit={unit} onCommit={(v) => to('x', v)} />
            <LengthInput label={`${label} Y`} testId={`prop-p${i}-y`} valueMm={p.y} unit={unit} onCommit={(v) => to('y', v)} />
          </span>
        </Row>
      );
    };
    body.push(<React.Fragment key="layer">{pick(tr ? 'Katman' : 'Layer', g.layer, layers.map((l) => [l.id, l.label]), (v) => set({ layer: v as PcbLayerId }, v), 'prop-layer')}</React.Fragment>);
    if (g.kind === 'line' || g.kind === 'dimension') body.push(point(0, tr ? 'Başlangıç' : 'Start'), point(1, tr ? 'Bitiş' : 'End'));
    else if (g.kind === 'rect' || g.kind === 'textbox') {
      const x = Math.min(g.x1Mm, g.x2Mm ?? 0);
      const y = Math.min(g.y1Mm, g.y2Mm ?? 0);
      const w = Math.abs((g.x2Mm ?? 0) - g.x1Mm);
      const h = Math.abs((g.y2Mm ?? 0) - g.y1Mm);
      const box = (nx: number, ny: number, nw: number, nh: number) => set({ x1Mm: nx, y1Mm: ny, x2Mm: Number((nx + nw).toFixed(4)), y2Mm: Number((ny + nh).toFixed(4)) }, 'box');
      body.push(
        <Row key="xy" label="X, Y"><span className="flex gap-1"><LengthInput label="X" valueMm={x} unit={unit} onCommit={(v) => box(v, y, w, h)} /><LengthInput label="Y" valueMm={y} unit={unit} onCommit={(v) => box(x, v, w, h)} /></span></Row>,
        <Row key="wh" label={tr ? 'En, boy' : 'Size'}><span className="flex gap-1"><LengthInput label={tr ? 'En' : 'Width'} testId="prop-w" min={0.05} valueMm={w} unit={unit} onCommit={(v) => box(x, y, v, h)} /><LengthInput label={tr ? 'Boy' : 'Height'} testId="prop-h" min={0.05} valueMm={h} unit={unit} onCommit={(v) => box(x, y, w, v)} /></span></Row>
      );
    } else if (g.kind === 'circle') {
      body.push(point(0, tr ? 'Merkez' : 'Centre'), <React.Fragment key="r">{len(tr ? 'Yarıçap' : 'Radius', g.radiusMm ?? 0, (v) => set({ radiusMm: v }, `R=${v}`), 'prop-radius', 0.05)}</React.Fragment>);
    } else if (g.kind === 'arc') body.push(point(0, tr ? 'Başlangıç' : 'Start'), point(1, tr ? 'Orta' : 'Middle'), point(2, tr ? 'Bitiş' : 'End'));
    else if (g.kind === 'text' || g.kind === 'table') body.push(point(0, tr ? 'Konum' : 'Position'));
    body.push(<React.Fragment key="w">{len(tr ? 'Çizgi' : 'Line', g.widthMm ?? 0.15, (v) => set({ widthMm: v }, `W=${v}`), 'prop-line-width', 0.01)}</React.Fragment>);
    if (['rect', 'circle', 'polygon'].includes(g.kind) && g.layer !== 'Edge.Cuts') {
      body.push(<Row key="f" label={tr ? 'Dolgulu' : 'Filled'}><input type="checkbox" checked={Boolean(g.filled)} onChange={() => set({ filled: !g.filled }, 'fill')} className="accent-[#20B1C8]" /></Row>);
    }
    if (g.kind === 'text' || g.kind === 'textbox') {
      body.push(
        <Row key="t" label={tr ? 'Metin' : 'Text'}>
          <textarea data-testid="prop-text" rows={2} value={g.text ?? ''} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => set({ text: e.target.value.slice(0, 500) }, 'text')} className={sel} />
        </Row>
      );
    }
    if (g.kind === 'table') {
      body.push(
        <Row key="t" label={tr ? 'Hücreler' : 'Cells'}>
          <textarea
            data-testid="prop-table"
            rows={4}
            title={tr ? 'Sütunları | ile ayırın' : 'Separate columns with |'}
            value={(g.rows ?? []).map((r) => r.join(' | ')).join('\n')}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={(e) => set({ rows: e.target.value.split('\n').slice(0, 60).map((r) => r.split('|').map((c) => c.trim())) }, 'table')}
            className={`${sel} font-mono text-[10px]`}
          />
        </Row>
      );
    }
    if (['text', 'textbox', 'table', 'dimension'].includes(g.kind)) {
      body.push(<React.Fragment key="h">{len(tr ? 'Yazı boyu' : 'Text height', g.textHeightMm ?? 1, (v) => set({ textHeightMm: v }, `H=${v}`), 'prop-text-height', 0.3)}</React.Fragment>);
    }
    if (g.kind === 'text') {
      body.push(
        <Row key="a" label={tr ? 'Açı (°)' : 'Angle (°)'}>
          <input type="number" step={15} value={g.rotation ?? 0} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => set({ rotation: Number(e.target.value) || 0 }, 'rot')} className={sel} />
        </Row>
      );
    }
    if (g.kind === 'dimension') {
      body.push(
        <React.Fragment key="ax">{pick(tr ? 'Yön' : 'Axis', g.dimAxis ?? 'aligned', [['aligned', tr ? 'Hizalı' : 'Aligned'], ['horizontal', tr ? 'Yatay' : 'Horizontal'], ['vertical', tr ? 'Dikey' : 'Vertical']], (v) => set({ dimAxis: v as PcbGraphicItem['dimAxis'] }, v))}</React.Fragment>,
        <React.Fragment key="un">{pick(tr ? 'Birim' : 'Unit', g.dimUnit ?? 'mm', [['mm', 'mm'], ['mil', 'mil'], ['in', 'in']], (v) => set({ dimUnit: v as PcbGraphicItem['dimUnit'] }, v))}</React.Fragment>
      );
    }
    body.push(<Row key="lk" label={tr ? 'Kilitli' : 'Locked'}><input type="checkbox" checked={Boolean(g.locked)} onChange={() => set({ locked: !g.locked }, 'lock')} className="accent-[#20B1C8]" /></Row>);
  } else {
    const counts = new Map<string, number>();
    for (const k of selection) counts.set(keyKind(k), (counts.get(keyKind(k)) ?? 0) + 1);
    for (const [k, n] of counts) body.push(<Row key={k} label={NAMES[k]}><span className="font-mono">{n}</span></Row>);
    // Tracks, vias and zones of the selection are changed together
    const ids = (k: string) => new Set(selection.filter((q) => keyKind(q) === k).map(keyUuid));
    const [tracks, vias, zones] = ['track', 'via', 'zone'].map(ids);
    const common = <T,>(list: T[]): T | null => (list.length > 0 && list.every((v) => v === list[0]) ? list[0] : null);
    if (tracks.size > 0) {
      const list = pcb.tracks.filter((t) => tracks.has(t.uuid));
      const all = (patch: Partial<(typeof list)[number]>, d: string) => onChange((b) => ({ ...b, tracks: b.tracks.map((t) => (tracks.has(t.uuid) ? { ...t, ...patch } : t)) }), d);
      const layer = common(list.map((t) => t.layer));
      body.push(
        <React.Fragment key="mw">{len(tr ? 'Yol genişliği' : 'Track width', nmToMm(common(list.map((t) => t.widthNm)) ?? 0), (v) => v > 0 && all({ widthNm: mmToNm(v) }, `W=${v}`), 'prop-multi-width')}</React.Fragment>,
        <React.Fragment key="ml">{pick(tr ? 'Yol katmanı' : 'Track layer', layer ?? '', [...(layer ? [] : ([['', tr ? 'Karışık' : 'Mixed']] as Array<[string, string]>)), ...copper.map((c) => [c.id, c.id] as [string, string])], (v) => v && all({ layer: v as CopperLayer }, v), 'prop-multi-layer')}</React.Fragment>
      );
    }
    if (vias.size > 0) {
      const list = pcb.vias.filter((v) => vias.has(v.uuid));
      body.push(
        <React.Fragment key="vd">{len(tr ? 'Via çapı' : 'Via diameter', nmToMm(common(list.map((v) => v.diameterNm)) ?? 0), (d) => d > 0 && onChange((b) => ({ ...b, vias: b.vias.map((v) => (vias.has(v.uuid) ? { ...v, diameterNm: mmToNm(Math.max(d, nmToMm(v.drillNm) + 0.05)) } : v)) }), `Ø${d}`), 'prop-multi-via')}</React.Fragment>
      );
    }
    if (tracks.size + vias.size > 0) body.push(<button key="mc" type="button" data-testid="prop-class-size" onClick={onClassSizes} className={action}>{tr ? 'Ağ sınıfı ölçülerini uygula' : 'Use net class sizes'}</button>);
    if (zones.size > 1) body.push(<button key="mz" type="button" data-testid="zone-merge" onClick={onMergeZones} className={action}>{tr ? 'Bölgeleri birleştir' : 'Merge zones'}</button>);
    const nudge = (dx: number, dy: number) => onChange((_, p) => moveItems(p, selection, dx, dy), `Δ ${dx}, ${dy}`);
    body.push(
      <React.Fragment key="dx">{len('ΔX', 0, (v) => nudge(v, 0), 'prop-dx')}</React.Fragment>,
      <React.Fragment key="dy">{len('ΔY', 0, (v) => nudge(0, v), 'prop-dy')}</React.Fragment>,
      <button key="r" type="button" onClick={onRotate} className={sel}>{tr ? 'Grubu 90° döndür (R)' : 'Rotate group 90° (R)'}</button>
    );
    canDelete = selection.some((k) => keyKind(k) !== 'pad');
  }

  const panel = (
    <div
      data-testid="pcb-properties"
      className={
        slot
          ? 'pb-3 border-b border-[var(--border-subtle)] text-[11px] space-y-1.5'
          : 'absolute bottom-3 right-3 z-20 w-[230px] max-h-[62%] overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)]/97 shadow-xl p-2 text-[11px] space-y-1.5'
      }
    >
      <div className="flex items-center gap-1">
        <span className="flex-1 truncate font-semibold text-[var(--text-primary)]" data-testid="pcb-properties-title">{title}</span>
        {canDelete && (
          <button type="button" data-testid="pcb-properties-delete" aria-label={tr ? 'Seçimi sil (Del)' : 'Delete selection (Del)'} title={tr ? 'Seçimi sil (Del)' : 'Delete selection (Del)'} onClick={onDelete} className="p-1 text-[var(--text-muted)] hover:text-rose-400">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
        <button type="button" aria-label={tr ? 'Özellikleri kapat' : 'Close properties'} onClick={onClose} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {body}
    </div>
  );
  return slot ? createPortal(panel, slot) : panel;
};
