/** An empty project with the sheet and the board the user asked for */
import { DEFAULT_SHEET_ID, STACKUP_PRESETS, mmToNm } from './library';
import type { ProjectGraph, SheetOrientation, SheetSize } from './types';

export interface NewProjectOptions {
  name: string;
  description?: string;
  /** Goes into the title block; may stay empty */
  company?: string;
  sheetSize: SheetSize;
  orientation?: SheetOrientation;
  boardWidthMm: number;
  boardHeightMm: number;
  layers: 2 | 4 | 6 | 8;
}

export const BOARD_LIMITS_MM = { min: 5, max: 600 };

export function createEmptyProject(o: NewProjectOptions): ProjectGraph {
  const now = new Date();
  const stackup = STACKUP_PRESETS.find((s) => s.layers === o.layers) ?? STACKUP_PRESETS[0];
  const size = (v: number) => mmToNm(Math.min(BOARD_LIMITS_MM.max, Math.max(BOARD_LIMITS_MM.min, v)));
  return {
    schemaVersion: 1,
    format: 'hleda-v1',
    uuid: `proj-${now.getTime().toString(36)}-${Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, '0')}`,
    revision: 1,
    name: o.name,
    description: o.description ?? '',
    updatedAt: now.toISOString(),
    sheets: [
      {
        id: DEFAULT_SHEET_ID,
        name: 'Ana Sayfa',
        size: o.sheetSize,
        orientation: o.orientation ?? 'landscape',
        company: o.company ?? '',
        date: now.toISOString().slice(0, 10),
      },
    ],
    activeSheetId: DEFAULT_SHEET_ID,
    components: [],
    wires: [],
    annotations: [],
    pcb: {
      widthNm: size(o.boardWidthMm),
      heightNm: size(o.boardHeightMm),
      minTrackWidthNm: mmToNm(0.2),
      minClearanceNm: mmToNm(0.2),
      stackup,
      footprints: [],
      tracks: [],
      vias: [],
    },
    auditLog: [{ id: `new-${now.getTime()}`, timestamp: now.toISOString(), action: 'PROJECT_INIT', module: 'Project', detail: `${o.name} oluşturuldu.` }],
  };
}
