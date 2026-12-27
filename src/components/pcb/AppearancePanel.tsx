/** Layers / Objects / Nets tabs, presets, viewports and the selection filter */
import React, { useMemo, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Save, Trash2 } from 'lucide-react';
import { getBoardGraphics } from '../../core/boardOutline';
import { type ApplyNetRename, EditNetButton, NetNameEditor } from '../NetNameEditor';
import type { Language } from '../../core/i18n';
import { LAYER_PRESETS, type LayerPresetId, getBoardLayers, layersOfPreset } from '../../core/pcbLayers';
import type { SelectionFilter } from '../../core/pcbSelection';
import { getProjectNetClasses, resolveNetClassForNet } from '../../core/services';
import type { ExtractedNet, PcbLayerId, ProjectGraph } from '../../core/types';
import type { OpacityKey, PcbObjectKey, PcbView, SavedViewport } from './pcbView';

type Patch = (p: Partial<PcbView> | ((v: PcbView) => Partial<PcbView>)) => void;

const EyeButton: React.FC<{ on: boolean; label: string; onClick: (e: React.MouseEvent) => void; testId?: string }> = ({ on, label, onClick, testId }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={on}
    data-testid={testId}
    onClick={onClick}
    className={`p-0.5 rounded shrink-0 ${on ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]' : 'text-[var(--text-muted)]/45 hover:text-[var(--text-secondary)]'}`}
  >
    {on ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
  </button>
);

const select =
  'w-full text-[11px] px-1.5 py-1 rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]';

export const LayersTab: React.FC<{
  lang: Language;
  project: ProjectGraph;
  view: PcbView;
  patch: Patch;
  activeLayer: PcbLayerId;
  onActiveLayer: (l: PcbLayerId) => void;
  stackupControl: React.ReactNode;
}> = ({ lang, project, view, patch, activeLayer, onActiveLayer, stackupControl }) => {
  const tr = lang === 'tr';
  const layers = useMemo(() => getBoardLayers(project.pcb.stackup), [project.pcb.stackup]);
  const hidden = new Set(view.hidden);
  const [options, setOptions] = useState(false);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of getBoardGraphics(project.pcb)) m.set(g.layer, (m.get(g.layer) ?? 0) + 1);
    return m;
  }, [project.pcb]);
  const toggle = (id: PcbLayerId, only: boolean) =>
    patch((v) => {
      if (only) {
        const others = layers.map((l) => l.id).filter((l) => l !== id);
        const alone = !v.hidden.includes(id) && others.every((l) => v.hidden.includes(l));
        return { hidden: alone ? [] : others };
      }
      return { hidden: v.hidden.includes(id) ? v.hidden.filter((l) => l !== id) : [...v.hidden, id] };
    });
  return (
    <div className="space-y-2">
      <div data-testid="pcb-layer-list">
        {layers.map((l) => {
          const act = l.id === activeLayer;
          const vis = !hidden.has(l.id);
          return (
            <div
              key={l.id}
              className={`flex items-center gap-1 pl-0.5 pr-1 rounded h-[21px] ${act ? 'bg-[#20B1C8]/15' : 'hover:bg-[var(--bg-hover)]/60'}`}
            >
              <ChevronRight className={`w-3 h-3 shrink-0 ${act ? 'text-[#20B1C8]' : 'opacity-0'}`} strokeWidth={3} />
              <span className="w-3 h-3 rounded-xs shrink-0" style={{ backgroundColor: l.color, opacity: vis ? 1 : 0.3 }} />
              <EyeButton
                on={vis}
                testId={`pcb-layer-eye-${l.id}`}
                label={`${l.label} ${tr ? 'görünürlüğü' : 'visibility'}`}
                onClick={(e) => toggle(l.id, e.altKey)}
              />
              <button
                type="button"
                data-testid={`pcb-layer-row-${l.id}`}
                title={`${tr ? l.tr : l.en}${tr ? ' · Alt+göz: yalnız bu katman' : ' · Alt+eye: only this layer'}`}
                onClick={() => {
                  onActiveLayer(l.id);
                  if (!vis) toggle(l.id, false);
                }}
                className={`flex-1 min-w-0 truncate text-left text-[11.5px] ${act ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
              >
                {l.label}
              </button>
              {(counts.get(l.id) ?? 0) > 0 && (
                <span className="text-[9.5px] font-mono text-[var(--text-muted)]" title={tr ? 'Çizim sayısı' : 'Drawings'}>
                  {counts.get(l.id)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded border border-[var(--border-subtle)]">
        <button
          type="button"
          data-testid="pcb-layer-options-toggle"
          aria-expanded={options}
          onClick={() => setOptions((o) => !o)}
          className="w-full flex items-center gap-1 px-1.5 py-1 text-[11px] text-[var(--text-secondary)]"
        >
          <ChevronRight className={`w-3 h-3 transition-transform ${options ? 'rotate-90' : ''}`} />
          {tr ? 'Katman gösterim seçenekleri' : 'Layer display options'}
        </button>
        {options && (
          <div className="px-2 pb-2 space-y-1.5 text-[11px]">
            <div className="text-[10.5px] text-[var(--text-muted)]">{tr ? 'Etkin olmayan katmanlar' : 'Inactive layers'}</div>
            <div className="flex gap-0.5">
              {(
                [
                  ['normal', tr ? 'Normal' : 'Normal'],
                  ['dim', tr ? 'Soluk' : 'Dim'],
                  ['hide', tr ? 'Gizli' : 'Hide'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`pcb-inactive-${id}`}
                  aria-pressed={view.inactive === id}
                  onClick={() => patch({ inactive: id })}
                  className={`flex-1 py-0.5 rounded border ${view.inactive === id ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8]' : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">{tr ? 'Solukluk' : 'Dim level'}</span>
              <input
                type="range"
                min={0.05}
                max={0.65}
                step={0.05}
                value={view.inactiveOpacity}
                onChange={(e) => patch({ inactiveOpacity: Number(e.target.value) })}
                className="flex-1 accent-[#20B1C8]"
              />
            </label>
          </div>
        )}
      </div>
      {stackupControl}
    </div>
  );
};

export const ObjectsTab: React.FC<{ lang: Language; view: PcbView; patch: Patch; gridVisible: boolean; onGridVisible: (v: boolean) => void }> = ({
  lang,
  view,
  patch,
  gridVisible,
  onGridVisible,
}) => {
  const tr = lang === 'tr';
  const WITH_OPACITY: Array<[OpacityKey, string]> = [
    ['tracks', tr ? 'Bakır yollar' : 'Tracks'],
    ['vias', 'Via'],
    ['pads', tr ? 'Padler' : 'Pads'],
    ['zones', tr ? 'Bakır bölgeler' : 'Zones'],
    ['shapes', tr ? 'Çizimler ve metinler' : 'Drawings and text'],
  ];
  const PLAIN: Array<[PcbObjectKey, string]> = [
    ['footprintsFront', tr ? 'Üst footprintler' : 'Footprints front'],
    ['footprintsBack', tr ? 'Alt footprintler' : 'Footprints back'],
    ['references', tr ? 'Referanslar (R1, U2…)' : 'References (R1, U2…)'],
    ['values', tr ? 'Değerler (Fab katmanı)' : 'Values (Fab layer)'],
    ['ratsnest', 'Ratsnest'],
    ['netNames', tr ? 'Ağ adları (ped ve yol)' : 'Net names (pads and tracks)'],
    ['drcErrors', tr ? 'DRC hataları' : 'DRC errors'],
    ['drcWarnings', tr ? 'DRC uyarıları' : 'DRC warnings'],
    ['drcExclusions', tr ? 'DRC istisnaları' : 'DRC exclusions'],
    ['anchors', tr ? 'Tutamaç noktaları' : 'Anchors'],
    ['lockedShadow', tr ? 'Kilitli öğe gölgesi' : 'Locked item shadow'],
    ['boardBody', tr ? 'Kart zemini' : 'Board body'],
    ['origin', tr ? 'Grid başlangıcı' : 'Grid origin'],
  ];
  const flip = (k: PcbObjectKey) => patch((v) => ({ objects: { ...v.objects, [k]: !v.objects[k] } }));
  return (
    <div className="space-y-0.5 text-[11.5px]" data-testid="pcb-objects-tab">
      {WITH_OPACITY.map(([k, label]) => (
        <div key={k} className="flex items-center gap-1.5 h-[23px]">
          <EyeButton on={view.objects[k]} testId={`pcb-object-${k}`} label={label} onClick={() => flip(k)} />
          <span className="flex-1 truncate text-[var(--text-secondary)]">{label}</span>
          <input
            type="range"
            aria-label={`${label} ${tr ? 'opaklığı' : 'opacity'}`}
            data-testid={`pcb-opacity-${k}`}
            min={0.1}
            max={1}
            step={0.05}
            value={view.opacity[k]}
            onChange={(e) => patch((v) => ({ opacity: { ...v.opacity, [k]: Number(e.target.value) } }))}
            className="w-20 accent-[#20B1C8]"
          />
        </div>
      ))}
      <div className="border-t border-[var(--border-subtle)] pt-1 mt-1">
        {PLAIN.map(([k, label]) => (
          <div key={k} className="flex items-center gap-1.5 h-[21px]">
            <EyeButton on={view.objects[k]} testId={`pcb-object-${k}`} label={label} onClick={() => flip(k)} />
            <span className="truncate text-[var(--text-secondary)]">{label}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5 h-[21px]">
          <EyeButton on={gridVisible} testId="pcb-object-grid" label="Grid" onClick={() => onGridVisible(!gridVisible)} />
          <span className="text-[var(--text-secondary)]">Grid</span>
        </div>
      </div>
    </div>
  );
};

const NET_COLORS = ['#F43F5E', '#F59E0B', '#FACC15', '#22C55E', '#14B8A6', '#3B82F6', '#A855F7', '#EC4899'];

export const NetsTab: React.FC<{
  lang: Language;
  project: ProjectGraph;
  nets: ExtractedNet[];
  view: PcbView;
  patch: Patch;
  highlighted: string | null;
  onHighlight: (net: string | null) => void;
  onSelectNet: (net: string) => void;
  onRenameNet: ApplyNetRename;
}> = ({ lang, project, nets, view, patch, highlighted, onHighlight, onSelectNet, onRenameNet }) => {
  const [editing, setEditing] = useState<string | null>(null);
  const tr = lang === 'tr';
  const [query, setQuery] = useState('');
  const hidden = new Set(view.hiddenRatsnest);
  const q = query.trim().toLocaleLowerCase('tr');
  const shown = nets
    .filter((n) => n.name.toLocaleLowerCase('tr').includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const setHidden = (names: string[], hide: boolean) =>
    patch((v) => {
      const s = new Set(v.hiddenRatsnest);
      for (const n of names) hide ? s.add(n) : s.delete(n);
      return { hiddenRatsnest: [...s] };
    });
  const setColor = (names: string[], color: string | null) =>
    patch((v) => {
      const c = { ...v.netColors };
      for (const n of names) color ? (c[n] = color) : delete c[n];
      return { netColors: c };
    });
  const Swatch: React.FC<{ color: string | undefined; label: string; onPick: (c: string | null) => void }> = ({ color, label, onPick }) => {
    const [open, setOpen] = useState(false);
    return (
      <span className="relative shrink-0">
        <button
          type="button"
          aria-label={`${label} ${tr ? 'rengi' : 'colour'}`}
          onClick={() => setOpen((o) => !o)}
          className="block w-3 h-3 rounded-xs border border-[var(--border-hairline)]"
          style={{ background: color ?? 'repeating-linear-gradient(45deg,#475569 0 2px,transparent 2px 4px)' }}
        />
        {open && (
          <span className="absolute left-0 top-4 z-40 flex gap-1 p-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-xl">
            {NET_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} onClick={() => { onPick(c); setOpen(false); }} className="w-3.5 h-3.5 rounded-xs" style={{ backgroundColor: c }} />
            ))}
            <button type="button" aria-label={tr ? 'Rengi kaldır' : 'Clear colour'} onClick={() => { onPick(null); setOpen(false); }} className="w-3.5 h-3.5 rounded-xs border border-[var(--border-hairline)] text-[9px] leading-none">
              ×
            </button>
          </span>
        )}
      </span>
    );
  };
  const classes = getProjectNetClasses(project).map((c) => ({
    c,
    names: nets.filter((n) => resolveNetClassForNet(project, n.name).id === c.id).map((n) => n.name),
  }));
  return (
    <div className="space-y-2 text-[11.5px]">
      <div className="flex gap-1">
        <input
          type="search"
          data-testid="pcb-net-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr ? 'Ağ ara' : 'Find net'}
          className={select}
        />
        {highlighted && (
          <button type="button" onClick={() => onHighlight(null)} className="px-1.5 text-[10.5px] text-[#E6A444] whitespace-nowrap">
            {tr ? 'Vurguyu kaldır' : 'Clear'}
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)]">
        <span className="whitespace-nowrap">{tr ? 'Ağ renkleri' : 'Net colours'}</span>
        <select
          data-testid="pcb-net-color-mode"
          value={view.netColorMode}
          onChange={(e) => patch({ netColorMode: e.target.value as PcbView['netColorMode'] })}
          className={select}
        >
          <option value="all">{tr ? 'Yol ve ratsnest' : 'Tracks and ratsnest'}</option>
          <option value="ratsnest">{tr ? 'Yalnız ratsnest' : 'Ratsnest only'}</option>
          <option value="off">{tr ? 'Kapalı' : 'Off'}</option>
        </select>
      </label>
      <div data-testid="pcb-net-list">
        {shown.map((n) =>
          editing === n.name ? (
            <div key={n.name} className="py-0.5">
              <NetNameEditor tr={tr} project={project} target={{ name: n.name }} name={n.name} autoFocus onApply={onRenameNet} onDone={() => setEditing(null)} className="w-full" />
            </div>
          ) : (
          <div key={n.name} className={`flex items-center gap-1.5 px-0.5 h-[21px] rounded ${highlighted === n.name ? 'bg-[#FBBF24]/15' : 'hover:bg-[var(--bg-hover)]/60'}`}>
            <Swatch color={view.netColors[n.name]} label={n.name} onPick={(c) => setColor([n.name], c)} />
            <EyeButton on={!hidden.has(n.name)} label={`${n.name} ratsnest`} testId={`pcb-net-eye-${n.name}`} onClick={() => setHidden([n.name], !hidden.has(n.name))} />
            <button
              type="button"
              data-testid={`pcb-net-row-${n.name}`}
              title={tr ? 'Tıkla: vurgula · Çift tıkla: bakırını seç' : 'Click: highlight · Double click: select its copper'}
              onClick={() => onHighlight(highlighted === n.name ? null : n.name)}
              onDoubleClick={() => onSelectNet(n.name)}
              className={`flex-1 min-w-0 truncate text-left font-mono text-[11px] ${highlighted === n.name ? 'text-[#FBBF24] font-semibold' : 'text-[var(--text-secondary)]'}`}
            >
              {n.name}
            </button>
            <span className="text-[9.5px] text-[var(--text-muted)]">{n.pins.length}p</span>
            <EditNetButton tr={tr} name={n.name} onClick={() => setEditing(n.name)} />
          </div>
          )
        )}
        {shown.length === 0 && <div className="px-1 py-2 text-[var(--text-muted)]">{tr ? 'Eşleşen ağ yok' : 'No matching net'}</div>}
      </div>
      <div className="pt-1.5 border-t border-[var(--border-subtle)]">
        <div className="text-[10.5px] text-[var(--text-muted)] mb-0.5">{tr ? 'Ağ sınıfları' : 'Net classes'}</div>
        {classes.map(({ c, names }) => (
          <div key={c.id} className="flex items-center gap-1.5 px-0.5 h-[21px]" title={`${c.minWidthMm} / ${c.clearanceMm} mm · Via ${c.viaDiameterMm}/${c.viaDrillMm}`}>
            <Swatch color={names.length && names.every((n) => view.netColors[n] === view.netColors[names[0]]) ? view.netColors[names[0]] : undefined} label={c.name} onPick={(x) => setColor(names, x)} />
            <EyeButton on={!names.length || names.some((n) => !hidden.has(n))} label={`${c.name} ratsnest`} onClick={() => setHidden(names, names.some((n) => !hidden.has(n)))} />
            <span className="flex-1 truncate text-[var(--text-secondary)]">{c.name}</span>
            <span className="text-[9.5px] font-mono text-[var(--text-muted)]">{names.length}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ViewFooter: React.FC<{
  lang: Language;
  project: ProjectGraph;
  view: PcbView;
  patch: Patch;
  viewports: SavedViewport[];
  onViewports: (v: SavedViewport[]) => void;
  currentViewport: () => Omit<SavedViewport, 'name'>;
  onGoTo: (v: SavedViewport) => void;
}> = ({ lang, project, view, patch, viewports, onViewports, currentViewport, onGoTo }) => {
  const tr = lang === 'tr';
  const all = getBoardLayers(project.pcb.stackup).map((l) => l.id);
  const [naming, setNaming] = useState<'preset' | 'viewport' | null>(null);
  const [name, setName] = useState('');
  const same = (h: PcbLayerId[]) => {
    const a = view.hidden.filter((l) => all.includes(l));
    const b = h.filter((l) => all.includes(l));
    return a.length === b.length && a.every((l) => b.includes(l));
  };
  const builtin = LAYER_PRESETS.map((p) => {
    const vis = layersOfPreset(p.id as LayerPresetId, all);
    return { ...p, hidden: all.filter((l) => !vis.has(l)) };
  });
  const current = builtin.find((p) => same(p.hidden))?.id ?? view.userPresets.find((p) => same(p.hidden))?.name;
  const [vpName, setVpName] = useState('');
  const save = () => {
    const n = name.trim();
    if (n && naming === 'preset') {
      patch((v) => ({ userPresets: [...v.userPresets.filter((p) => p.name !== n), { name: n, hidden: v.hidden }] }));
    } else if (n && naming === 'viewport') {
      onViewports([...viewports.filter((v) => v.name !== n), { name: n, ...currentViewport() }]);
      setVpName(n);
    }
    setNaming(null);
    setName('');
  };
  const iconBtn = 'p-1 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]';
  const user = view.userPresets.find((p) => p.name === current);
  const FILTERS: Array<[keyof SelectionFilter, string]> = [
    ['lockedItems', tr ? 'Kilitli öğeler' : 'Locked items'],
    ['footprints', 'Footprint'],
    ['text', tr ? 'Metin' : 'Text'],
    ['tracks', tr ? 'Yollar' : 'Tracks'],
    ['vias', 'Via'],
    ['pads', tr ? 'Padler' : 'Pads'],
    ['graphics', tr ? 'Çizimler' : 'Graphics'],
    ['zones', tr ? 'Bölgeler' : 'Zones'],
    ['ruleAreas', tr ? 'Kural alanları' : 'Rule areas'],
    ['dimensions', tr ? 'Ölçüler' : 'Dimensions'],
    ['otherItems', tr ? 'Diğer öğeler' : 'Other items'],
  ];
  const allOn = FILTERS.every(([k]) => view.filter[k]);
  return (
    <div className="shrink-0 border-t border-[var(--border-hairline)] text-[11px]">
      <div className="p-2 grid grid-cols-2 gap-1.5">
        <div className="flex items-end gap-1 min-w-0">
          <label className="flex-1 min-w-0">
            <span className="text-[10.5px] text-[var(--text-muted)] whitespace-nowrap" title="Shift+P">{tr ? 'Ön ayarlar' : 'Presets'}</span>
            <select
              data-testid="pcb-preset-select"
              value={current ?? ''}
              onChange={(e) => {
                const p = builtin.find((b) => b.id === e.target.value) ?? view.userPresets.find((b) => b.name === e.target.value);
                if (p) patch({ hidden: p.hidden });
              }}
              className={select}
            >
              <option value="" disabled>
                ---
              </option>
              {builtin.map((p) => (
                <option key={p.id} value={p.id}>
                  {tr ? p.tr : p.en}
                </option>
              ))}
              {view.userPresets.map((p) => (
                <option key={p.name} value={p.name}>
                  ★ {p.name}
                </option>
              ))}
            </select>
          </label>
          {user ? (
            <button type="button" className={iconBtn} title={tr ? 'Ön ayarı sil' : 'Delete preset'} aria-label={tr ? 'Ön ayarı sil' : 'Delete preset'} onClick={() => patch((v) => ({ userPresets: v.userPresets.filter((p) => p !== user) }))}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button type="button" data-testid="pcb-preset-save" className={iconBtn} title={tr ? 'Görünen katmanları kaydet' : 'Save visible layers'} aria-label={tr ? 'Ön ayar kaydet' : 'Save preset'} onClick={() => setNaming('preset')}>
              <Save className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-end gap-1 min-w-0">
          <label className="flex-1 min-w-0">
            <span className="text-[10.5px] text-[var(--text-muted)] whitespace-nowrap" title="Shift+O">{tr ? 'Görünümler' : 'Viewports'}</span>
            <select
              data-testid="pcb-viewport-select"
              value={viewports.some((v) => v.name === vpName) ? vpName : ''}
              onChange={(e) => {
                const v = viewports.find((x) => x.name === e.target.value);
                if (!v) return;
                setVpName(v.name);
                onGoTo(v);
              }}
              className={select}
            >
              <option value="" disabled>
                ---
              </option>
              {viewports.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" data-testid="pcb-viewport-save" className={iconBtn} title={tr ? 'Bu görünümü kaydet' : 'Save this view'} aria-label={tr ? 'Görünüm kaydet' : 'Save viewport'} onClick={() => setNaming('viewport')}>
            <Save className="w-3.5 h-3.5" />
          </button>
          {viewports.some((v) => v.name === vpName) && (
            <button type="button" className={iconBtn} aria-label={tr ? 'Görünümü sil' : 'Delete viewport'} onClick={() => onViewports(viewports.filter((v) => v.name !== vpName))}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {naming && (
          <form
            className="flex gap-1 col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              autoFocus
              data-testid="pcb-view-name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
              placeholder={tr ? 'Ad verin' : 'Name'}
              className={select}
            />
            <button type="submit" className="px-2 rounded bg-[#20B1C8] text-[#0B121F] font-semibold">
              {tr ? 'Kaydet' : 'Save'}
            </button>
          </form>
        )}
      </div>
      <div className="px-2 pb-2 pt-1.5 border-t border-[var(--border-subtle)]" data-testid="pcb-selection-filter">
        <div className="font-semibold text-[var(--text-primary)] mb-0.5">{tr ? 'Seçim filtresi' : 'Selection filter'}</div>
        <div className="grid grid-cols-2 gap-x-2">
          <label className="flex items-center gap-1.5 h-[18px] cursor-pointer text-[var(--text-secondary)]">
            <input
              type="checkbox"
              data-testid="pcb-filter-all"
              checked={allOn}
              onChange={() => patch((v) => ({ filter: Object.fromEntries(Object.keys(v.filter).map((k) => [k, !allOn])) as unknown as SelectionFilter }))}
              className="accent-[#20B1C8]"
            />
            {tr ? 'Tüm öğeler' : 'All items'}
          </label>
          {FILTERS.map(([k, label]) => (
            <label
              key={k}
              title={tr ? 'Sağ tık: yalnız bunu seçilebilir yap' : 'Right click: only this'}
              onContextMenu={(e) => {
                e.preventDefault();
                patch((v) => ({ filter: Object.fromEntries(Object.keys(v.filter).map((x) => [x, x === k || x === 'lockedItems'])) as unknown as SelectionFilter }));
              }}
              className="flex items-center gap-1.5 h-[18px] cursor-pointer text-[var(--text-secondary)] truncate"
            >
              <input
                type="checkbox"
                data-testid={`pcb-filter-${k}`}
                checked={view.filter[k]}
                onChange={() => patch((v) => ({ filter: { ...v.filter, [k]: !v.filter[k] } }))}
                className="accent-[#20B1C8]"
              />
              {label}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
