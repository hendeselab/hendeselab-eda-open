/** Editing grid: preset steps, per-object overrides, snapping and display density */
import type { PcbGridConfig, PcbGridTarget } from './types';

export const MIL_MM = 0.0254;
export const MIN_GRID_MM = 0.001;
export const MAX_GRID_MM = 100;

export interface GridStep {
  xMm: number;
  yMm: number;
}

const mil = (v: number) => Number((v * MIL_MM).toFixed(6));
const square = (v: number): GridStep => ({ xMm: v, yMm: v });

export const GRID_PRESETS_MM: GridStep[] = [
  10, 5, 2.5, 2, 1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.025, 0.02, 0.01, 0.005, 0.002, 0.001,
].map(square);
export const GRID_PRESETS_MIL: GridStep[] = [
  1000, 500, 250, 200, 100, 50, 25, 20, 10, 5, 2.5, 2, 1, 0.5, 0.1,
].map((v) => square(mil(v)));

export const DEFAULT_GRID_CONFIG: PcbGridConfig = {
  stepMm: 0.5,
  unit: 'mm',
  style: 'lines',
  visible: true,
  snapEnabled: true,
  originXMm: 0,
  originYMm: 0,
};

export const gridStep = (g: PcbGridConfig): GridStep => ({ xMm: g.stepMm, yMm: g.stepYMm ?? g.stepMm });

export const sameStep = (a: GridStep, b: GridStep): boolean =>
  Math.abs(a.xMm - b.xMm) < 1e-6 && Math.abs(a.yMm - b.yMm) < 1e-6;

/** The step that applies to one kind of object */
export function gridStepFor(g: PcbGridConfig, target?: PcbGridTarget): GridStep {
  const own = target && g.overridesEnabled ? g.overrides?.[target] : undefined;
  return own ? square(own) : gridStep(g);
}

export const clampGrid = (mm: number): number => Math.min(MAX_GRID_MM, Math.max(MIN_GRID_MM, mm));

/** Every step offered to the user, coarse to fine */
export function gridChoices(g: PcbGridConfig): GridStep[] {
  const all = [...(g.unit === 'mm' ? GRID_PRESETS_MM : GRID_PRESETS_MIL), ...(g.customStepsMm ?? [])];
  const unique: GridStep[] = [];
  for (const s of all) if (!unique.some((u) => sameStep(u, s))) unique.push(s);
  return unique.sort((a, b) => b.xMm - a.xMm || b.yMm - a.yMm);
}

/** Next coarser (−1) or finer (+1) step of the list */
export function stepGrid(g: PcbGridConfig, direction: 1 | -1): PcbGridConfig {
  const list = gridChoices(g);
  const cur = gridStep(g);
  const next =
    direction === 1
      ? list.find((s) => s.xMm < cur.xMm - 1e-6)
      : [...list].reverse().find((s) => s.xMm > cur.xMm + 1e-6);
  return next ? withStep(g, next) : g;
}

export const withStep = (g: PcbGridConfig, s: GridStep): PcbGridConfig => ({
  ...g,
  stepMm: clampGrid(s.xMm),
  stepYMm: Math.abs(s.xMm - s.yMm) < 1e-6 ? undefined : clampGrid(s.yMm),
});

export function snapToGrid(g: PcbGridConfig, x: number, y: number, target?: PcbGridTarget): { x: number; y: number } {
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  if (!g.snapEnabled) return { x: r(x), y: r(y) };
  const s = gridStepFor(g, target);
  return {
    x: r(Math.round((x - g.originXMm) / s.xMm) * s.xMm + g.originXMm),
    y: r(Math.round((y - g.originYMm) / s.yMm) * s.yMm + g.originYMm),
  };
}

/**
 * Lines are only drawn when they are at least `minPx` apart: a fine grid shows
 * every 2nd, 5th, 10th … line, so what is drawn always lies on the real grid.
 */
export function displayMultiple(stepMm: number, pxPerMm: number, minPx = 9): number {
  let m = 1;
  const seq = [2, 2.5, 2];
  for (let i = 0; m * stepMm * pxPerMm < minPx && i < 30; i++) m *= seq[i % 3];
  return Math.round(m);
}

export function formatLength(mm: number, unit: PcbGridConfig['unit'], withUnit = true): string {
  const trim = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  if (unit === 'mil') return `${trim((mm / MIL_MM).toFixed(2))}${withUnit ? ' mil' : ''}`;
  if (unit === 'in') return `${trim((mm / 25.4).toFixed(5))}${withUnit ? ' in' : ''}`;
  return `${trim(mm.toFixed(4))}${withUnit ? ' mm' : ''}`;
}

export function formatStep(s: GridStep, unit: PcbGridConfig['unit']): string {
  return Math.abs(s.xMm - s.yMm) < 1e-6
    ? formatLength(s.xMm, unit)
    : `${formatLength(s.xMm, unit, false)} × ${formatLength(s.yMm, unit)}`;
}

/** Text typed by the user into millimetres; a unit suffix overrides the active unit */
export function parseLength(text: string, unit: PcbGridConfig['unit']): number | null {
  const m = /^\s*(-?\d+(?:[.,]\d+)?|-?[.,]\d+)\s*(mm|mil|in|inch|")?\s*$/i.exec(text);
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  const u = (m[2] ?? unit).toLowerCase();
  return u === 'mm' ? v : u === 'mil' ? v * MIL_MM : v * 25.4;
}
