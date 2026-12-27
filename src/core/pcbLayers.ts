/** Board layer set: order, colours, names and export identity of every layer */
import { COPPER_LAYER_COLORS, getActiveCopperLayers } from './library';
import type { BoardStackup, CopperLayer, PcbLayerId, PcbTechLayer } from './types';

export interface PcbLayerInfo {
  id: PcbLayerId;
  /** Name shown in the layer manager */
  label: string;
  color: string;
  tr: string;
  en: string;
  /** Name inside .kicad_pcb files */
  kicad: string;
  /** Gerber X2 file function; null for layers written elsewhere */
  gerber: string | null;
}

const TECH: Array<[PcbTechLayer, string, string, string, string, string, string]> = [
  ['F.Adhes', 'F.Adhesive', '#840084', 'Üst yapıştırıcı', 'Top adhesive', 'F.Adhes', 'Glue,Top'],
  ['B.Adhes', 'B.Adhesive', '#3B3BD6', 'Alt yapıştırıcı', 'Bottom adhesive', 'B.Adhes', 'Glue,Bot'],
  ['F.Paste', 'F.Paste', '#B4A09A', 'Üst lehim pastası (elek)', 'Top solder paste (stencil)', 'F.Paste', 'Paste,Top'],
  ['B.Paste', 'B.Paste', '#00C2C2', 'Alt lehim pastası (elek)', 'Bottom solder paste (stencil)', 'B.Paste', 'Paste,Bot'],
  ['F.SilkS', 'F.Silkscreen', '#F2EDA1', 'Üst serigrafi', 'Top silkscreen', 'F.SilkS', 'Legend,Top'],
  ['B.SilkS', 'B.Silkscreen', '#E8B2A7', 'Alt serigrafi', 'Bottom silkscreen', 'B.SilkS', 'Legend,Bot'],
  ['F.Mask', 'F.Mask', '#D864FF', 'Üst lehim maskesi açıklıkları', 'Top solder mask openings', 'F.Mask', 'Soldermask,Top'],
  ['B.Mask', 'B.Mask', '#02FFEE', 'Alt lehim maskesi açıklıkları', 'Bottom solder mask openings', 'B.Mask', 'Soldermask,Bot'],
  ['User.Drawings', 'User.Drawings', '#C2C2C2', 'Mekanik çizimler ve ölçüler', 'Mechanical drawings and dimensions', 'Dwgs.User', 'Other,User'],
  ['User.Comments', 'User.Comments', '#5994DC', 'Açıklamalar', 'Comments', 'Cmts.User', 'Other,Comment'],
  ['User.Eco1', 'User.Eco1', '#B4DBD2', 'Mühendislik değişikliği 1', 'Engineering change 1', 'Eco1.User', 'Other,ECO1'],
  ['User.Eco2', 'User.Eco2', '#D8C852', 'Mühendislik değişikliği 2', 'Engineering change 2', 'Eco2.User', 'Other,ECO2'],
  ['Edge.Cuts', 'Edge.Cuts', '#E6E65C', 'Kart dış konturu ve iç kesimler', 'Board profile and cutouts', 'Edge.Cuts', 'Profile,NP'],
  ['Margin', 'Margin', '#FF26E2', 'Kenar boşluğu sınırı', 'Edge clearance limit', 'Margin', 'Other,Margin'],
  ['F.CrtYd', 'F.Courtyard', '#FF26E2', 'Üst yerleşim alanları', 'Top courtyards', 'F.CrtYd', 'Other,CourtyardTop'],
  ['B.CrtYd', 'B.Courtyard', '#26E9FF', 'Alt yerleşim alanları', 'Bottom courtyards', 'B.CrtYd', 'Other,CourtyardBot'],
  ['F.Fab', 'F.Fab', '#AFAFAF', 'Üst montaj resmi', 'Top assembly drawing', 'F.Fab', 'AssemblyDrawing,Top'],
  ['B.Fab', 'B.Fab', '#7A80C9', 'Alt montaj resmi', 'Bottom assembly drawing', 'B.Fab', 'AssemblyDrawing,Bot'],
];

const USER_COLORS = ['#C2C2C2', '#5994DC', '#B4DBD2', '#D8C852', '#C2C2C2', '#5994DC', '#B4DBD2', '#D8C852', '#E8B2A7'];

export const TECH_LAYERS: PcbLayerInfo[] = [
  ...TECH.map(([id, label, color, tr, en, kicad, gerber]) => ({ id, label, color, tr, en, kicad, gerber })),
  ...USER_COLORS.map((color, i) => ({
    id: `User.${i + 1}` as PcbTechLayer,
    label: `User.${i + 1}`,
    color,
    tr: `Kullanıcı katmanı ${i + 1}`,
    en: `User layer ${i + 1}`,
    kicad: `User.${i + 1}`,
    gerber: `Other,User${i + 1}`,
  })),
];

const COPPER_ROLE: Record<CopperLayer, [string, string]> = {
  'F.Cu': ['Üst bakır', 'Top copper'],
  'In1.Cu': ['İç katman 1', 'Inner layer 1'],
  'In2.Cu': ['İç katman 2', 'Inner layer 2'],
  'In3.Cu': ['İç katman 3', 'Inner layer 3'],
  'In4.Cu': ['İç katman 4', 'Inner layer 4'],
  'In5.Cu': ['İç katman 5', 'Inner layer 5'],
  'In6.Cu': ['İç katman 6', 'Inner layer 6'],
  'B.Cu': ['Alt bakır', 'Bottom copper'],
};

const copperInfo = (id: CopperLayer): PcbLayerInfo => ({
  id,
  label: id,
  color: COPPER_LAYER_COLORS[id],
  tr: COPPER_ROLE[id][0],
  en: COPPER_ROLE[id][1],
  kicad: id,
  gerber: null,
});

const BY_ID = new Map<PcbLayerId, PcbLayerInfo>([
  ...(Object.keys(COPPER_ROLE) as CopperLayer[]).map((l) => [l, copperInfo(l)] as const),
  ...TECH_LAYERS.map((l) => [l.id, l] as const),
]);

export const getLayerInfo = (id: PcbLayerId): PcbLayerInfo =>
  BY_ID.get(id) ?? (BY_ID.get('User.Drawings') as PcbLayerInfo);

export const isCopperLayer = (id: PcbLayerId): id is CopperLayer => id.endsWith('.Cu');

/** Artwork on the back side is drawn mirrored so that it reads correctly on the real board */
export const isBackLayer = (id: PcbLayerId): boolean => id.startsWith('B.');

/** Every layer of this board, copper first, in layer-manager order */
export function getBoardLayers(stackup: BoardStackup): PcbLayerInfo[] {
  return [...getActiveCopperLayers(stackup).map(copperInfo), ...TECH_LAYERS];
}

export type LayerPresetId =
  | 'all'
  | 'none'
  | 'copper'
  | 'inner'
  | 'front'
  | 'front-assembly'
  | 'back'
  | 'back-assembly'
  | 'mechanical';

export const LAYER_PRESETS: Array<{ id: LayerPresetId; tr: string; en: string }> = [
  { id: 'all', tr: 'Tüm katmanlar', en: 'All layers' },
  { id: 'none', tr: 'Tümünü gizle', en: 'Hide all' },
  { id: 'copper', tr: 'Tüm bakır katmanlar', en: 'All copper layers' },
  { id: 'inner', tr: 'İç bakır katmanlar', en: 'Inner copper layers' },
  { id: 'front', tr: 'Üst katmanlar', en: 'Front layers' },
  { id: 'front-assembly', tr: 'Üst montaj görünümü', en: 'Front assembly view' },
  { id: 'back', tr: 'Alt katmanlar', en: 'Back layers' },
  { id: 'back-assembly', tr: 'Alt montaj görünümü', en: 'Back assembly view' },
  { id: 'mechanical', tr: 'Mekanik görünüm', en: 'Mechanical view' },
];

export function layersOfPreset(preset: LayerPresetId, all: PcbLayerId[]): Set<PcbLayerId> {
  const keep = (test: (id: PcbLayerId) => boolean) =>
    new Set(all.filter((id) => (preset !== 'none' && id === 'Edge.Cuts') || test(id)));
  switch (preset) {
    case 'none':
      return new Set();
    case 'copper':
      return keep(isCopperLayer);
    case 'inner':
      return keep((id) => id.startsWith('In'));
    case 'front':
      return keep((id) => id.startsWith('F.'));
    case 'back':
      return keep((id) => id.startsWith('B.'));
    case 'front-assembly':
      return keep((id) => ['F.SilkS', 'F.Mask', 'F.Fab', 'F.CrtYd'].includes(id));
    case 'back-assembly':
      return keep((id) => ['B.SilkS', 'B.Mask', 'B.Fab', 'B.CrtYd'].includes(id));
    case 'mechanical':
      return keep((id) => ['Margin', 'User.Drawings', 'User.Comments', 'F.CrtYd', 'B.CrtYd'].includes(id));
    default:
      return new Set(all);
  }
}
