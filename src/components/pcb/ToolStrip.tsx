/** Vertical tool bars at both sides of the board canvas */
import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Ban,
  Circle,
  CircleDot,
  CircuitBoard,
  Compass,
  Contrast,
  Crosshair,
  Eraser,
  GitFork,
  Grid3x3,
  Hand,
  Layers,
  LetterText,
  Magnet,
  MousePointer2,
  MoveHorizontal,
  Pentagon,
  Route,
  Ruler,
  Scissors,
  Settings2,
  Share2,
  Slash,
  Spline,
  Square,
  SquareDashed,
  Table,
  Type,
  Waypoints,
} from 'lucide-react';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const Svg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" {...stroke} aria-hidden="true">
    {children}
  </svg>
);
const word = (s: string) => <span className="font-mono text-[9.5px] font-bold leading-none">{s}</span>;

export const ICON = {
  select: <MousePointer2 className="w-4 h-4" />,
  pan: <Hand className="w-4 h-4" />,
  localRatsnest: <Share2 className="w-4 h-4" />,
  footprint: <CircuitBoard className="w-4 h-4" />,
  route: <Route className="w-4 h-4" />,
  diff: <GitFork className="w-4 h-4" />,
  tune: <AudioWaveform className="w-4 h-4" />,
  via: <CircleDot className="w-4 h-4" />,
  zone: (
    <Svg>
      <path d="M4 4h16v7h-5a3 3 0 0 0 0 6h5v3H4z" fill="currentColor" fillOpacity="0.35" />
    </Svg>
  ),
  zoneCut: (
    <Svg>
      <path fillRule="evenodd" d="M4 4h16v16H4zM9 9h6v6H9z" fill="currentColor" fillOpacity="0.35" />
    </Svg>
  ),
  ruleArea: <Ban className="w-4 h-4" />,
  line: <Slash className="w-4 h-4" />,
  arc: (
    <Svg>
      <path d="M4 20A16 16 0 0 1 20 4" />
      <circle cx="4" cy="20" r="1.4" fill="currentColor" />
      <circle cx="20" cy="4" r="1.4" fill="currentColor" />
    </Svg>
  ),
  rect: <Square className="w-4 h-4" />,
  circle: <Circle className="w-4 h-4" />,
  polygon: <Pentagon className="w-4 h-4" />,
  bezier: <Spline className="w-4 h-4" />,
  text: <Type className="w-4 h-4" />,
  textbox: <LetterText className="w-4 h-4" />,
  table: <Table className="w-4 h-4" />,
  dimension: <MoveHorizontal className="w-4 h-4" />,
  erase: <Eraser className="w-4 h-4" />,
  cut: <Scissors className="w-4 h-4" />,
  origin: <Crosshair className="w-4 h-4" />,
  measure: <Ruler className="w-4 h-4" />,
  boardShape: (
    <Svg>
      <path d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" />
      <path d="M8 8h3M8 8v3" />
    </Svg>
  ),
  grid: <Grid3x3 className="w-4 h-4" />,
  gridOverride: (
    <Svg>
      <path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16" strokeWidth="1.1" />
      <path d="M4 20 20 4" strokeWidth="2.2" />
    </Svg>
  ),
  polar: <Compass className="w-4 h-4" />,
  inch: word('in'),
  mil: word('mil'),
  mm: word('mm'),
  crosshair: (
    <Svg>
      <path d="M12 2v20M2 12h20" />
    </Svg>
  ),
  constrain: (
    <Svg>
      <path d="M4 20h16M4 20 17 7" />
      <path d="M11 20a7 7 0 0 0-2.2-5" strokeWidth="1.3" />
    </Svg>
  ),
  snap: <Magnet className="w-4 h-4" />,
  ratsnest: <Waypoints className="w-4 h-4" />,
  curved: (
    <Svg>
      <path d="M4 19C6 8 18 16 20 5" strokeDasharray="3 2.5" />
      <circle cx="4" cy="19" r="1.6" />
      <circle cx="20" cy="5" r="1.6" />
    </Svg>
  ),
  inactive: <Contrast className="w-4 h-4" />,
  netNames: (
    <Svg>
      <path d="M2 17h20" strokeWidth="3" opacity="0.45" />
      <path d="M5 12V4l5 8V4M14 4h5M16.5 4v8" strokeWidth="1.7" />
    </Svg>
  ),
  netDim: (
    <Svg>
      <path d="M3 7h7l4 5h7" strokeWidth="2.6" />
      <path d="M3 13h5l4 5h9" opacity="0.4" />
    </Svg>
  ),
  zoneFill: (
    <Svg>
      <path d="M4 4h16v16H4z" fill="currentColor" fillOpacity="0.45" />
    </Svg>
  ),
  zoneOutline: <SquareDashed className="w-4 h-4" />,
  sketchPads: (
    <Svg>
      <path d="M4 5h5v5H4zM4 14h5v5H4zM15 5h5v5h-5zM15 14h5v5h-5z" />
    </Svg>
  ),
  sketchVias: (
    <Svg>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  ),
  sketchTracks: (
    <Svg>
      <path d="M3 6h7l5 6h6M3 11h5l5 6h8" strokeWidth="1.3" />
    </Svg>
  ),
  layers: <Layers className="w-4 h-4" />,
  properties: <Settings2 className="w-4 h-4" />,
};

export interface StripItem {
  id: string;
  testId?: string;
  icon: React.ReactNode;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  /** Variants opened by a right click or the corner mark */
  more?: Array<{ id: string; testId?: string; icon: React.ReactNode; title: string; active?: boolean; onClick: () => void }>;
}

export const ToolStrip: React.FC<{
  side: 'left' | 'right';
  label: string;
  groups: StripItem[][];
}> = ({ side, label, groups }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const count = groups.reduce((n, g) => n + g.length, 0);

  // All tools stay reachable on low screens: the strip gets a second column instead of scrolling
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const fit = () => setColumns(el.clientHeight < count * 27 + groups.length * 7 + 8 ? 2 : 1);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [count, groups.length]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const btn = (active?: boolean) =>
    `relative w-[26px] h-[26px] flex items-center justify-center rounded border transition-colors disabled:opacity-35 ${
      active
        ? 'border-[#20B1C8]/70 bg-[#20B1C8]/20 text-[#20B1C8]'
        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
    }`;

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={label}
      aria-orientation="vertical"
      data-testid={`pcb-strip-${side}`}
      className={`shrink-0 bg-[var(--bg-panel)] border-[var(--border-hairline)] p-[3px] space-y-[3px] z-20 ${
        side === 'left' ? 'border-r' : 'border-l'
      }`}
    >
      {groups.map((items, gi) => (
        <div
          key={gi}
          className={`grid gap-px ${gi > 0 ? 'pt-[3px] border-t border-[var(--border-subtle)]' : ''}`}
          style={{ gridTemplateColumns: `repeat(${columns}, 26px)` }}
        >
          {items.map((it) => {
            const shown = it.more?.find((m) => m.active);
            return (
              <div key={it.id} className="relative">
                <button
                  type="button"
                  data-testid={it.testId ?? `pcb-strip-${it.id}`}
                  title={shown?.title ?? it.title}
                  aria-label={shown?.title ?? it.title}
                  aria-pressed={Boolean(it.active || shown)}
                  disabled={it.disabled}
                  onClick={shown?.onClick ?? it.onClick}
                  onContextMenu={(e) => {
                    if (!it.more) return;
                    e.preventDefault();
                    setOpen(it.id);
                  }}
                  className={btn(it.active || Boolean(shown))}
                >
                  {shown?.icon ?? it.icon}
                </button>
                {it.more && (
                  <button
                    type="button"
                    data-testid={`pcb-strip-${it.id}-more`}
                    aria-label={`${it.title} …`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setOpen((o) => (o === it.id ? null : it.id))}
                    className="absolute right-0 bottom-0 w-[9px] h-[9px] text-[var(--text-muted)] hover:text-[#20B1C8]"
                  >
                    <svg viewBox="0 0 8 8" aria-hidden="true">
                      <path d="M7 1v6H1z" fill="currentColor" />
                    </svg>
                  </button>
                )}
                {open === it.id && it.more && (
                  <div
                    onMouseDown={(e) => e.stopPropagation()}
                    className={`absolute top-0 z-40 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl p-1 w-max ${
                      side === 'left' ? 'left-[30px]' : 'right-[30px]'
                    }`}
                  >
                    {[{ ...it, active: it.active && !shown }, ...it.more].map((m, mi) => (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={mi === 0 ? undefined : (m.testId ?? `pcb-strip-${m.id}`)}
                        onClick={() => {
                          m.onClick();
                          setOpen(null);
                        }}
                        className={`w-full flex items-center gap-2 px-2 py-1 rounded text-[11px] text-left whitespace-nowrap ${
                          m.active ? 'text-[#20B1C8] bg-[#20B1C8]/12' : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {m.icon}
                        {m.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};
