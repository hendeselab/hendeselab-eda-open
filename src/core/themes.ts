export type ThemePresetId =
  | 'cyber-navy'
  | 'arctic-light'
  | 'emerald-lab'
  | 'nordic-slate'
  | 'amethyst-synth'
  | 'solar-copper';

export type ThemeGlowLevel = 'minimal' | 'balanced' | 'vivid';

export interface ThemeTokens {
  bgShell: string;
  bgCanvas: string;
  bgPanel: string;
  bgPanelElevated: string;
  bgHover: string;
  borderHairline: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  gridDot: string;
}

export interface ThemePreset {
  id: ThemePresetId;
  name: string;
  polarity: 'dark' | 'light';
  swatches: [string, string, string];
  tokens: ThemeTokens;
}

export interface UserThemeConfig {
  presetId: ThemePresetId;
  customAccentPrimary: string | null;
  customAccentSecondary: string | null;
  glowLevel: ThemeGlowLevel;
}

export const THEME_STORAGE_KEY = 'hendeselab_eda_theme_v2';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'cyber-navy',
    name: 'Hendese Cyber Navy',
    polarity: 'dark',
    swatches: ['#060D17', '#1CD4E8', '#F2A93B'],
    tokens: {
      bgShell: '#070F1B',
      bgCanvas: '#0A1423',
      bgPanel: '#0F1C2E',
      bgPanelElevated: '#14253C',
      bgHover: '#1B314E',
      borderHairline: '#1F3A56',
      borderSubtle: '#162940',
      textPrimary: '#F2F7FC',
      textSecondary: '#B3C5DA',
      textMuted: '#7890AD',
      accentPrimary: '#1CD4E8',
      accentSecondary: '#F2A93B',
      gridDot: 'rgba(120, 160, 200, 0.16)',
    },
  },
  {
    id: 'arctic-light',
    name: 'Arctic Lab Light',
    polarity: 'light',
    swatches: ['#F4F7FB', '#0B8CA3', '#C97B16'],
    tokens: {
      bgShell: '#E9EFF6',
      bgCanvas: '#F4F7FB',
      bgPanel: '#FFFFFF',
      bgPanelElevated: '#F0F5FA',
      bgHover: '#E1EAF3',
      borderHairline: '#C6D4E3',
      borderSubtle: '#DCE5F0',
      textPrimary: '#0E1B2A',
      textSecondary: '#3E5168',
      textMuted: '#637890',
      accentPrimary: '#0B8CA3',
      accentSecondary: '#C97B16',
      gridDot: 'rgba(14, 27, 42, 0.14)',
    },
  },
  {
    id: 'emerald-lab',
    name: 'Emerald PCB Lab',
    polarity: 'dark',
    swatches: ['#071412', '#10B981', '#F59E0B'],
    tokens: {
      bgShell: '#061210',
      bgCanvas: '#091A17',
      bgPanel: '#0E2420',
      bgPanelElevated: '#13302B',
      bgHover: '#193D36',
      borderHairline: '#1D4A41',
      borderSubtle: '#15362F',
      textPrimary: '#EFFBF7',
      textSecondary: '#A9CEC3',
      textMuted: '#6E998D',
      accentPrimary: '#10B981',
      accentSecondary: '#F59E0B',
      gridDot: 'rgba(16, 185, 129, 0.16)',
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Slate',
    polarity: 'dark',
    swatches: ['#151B26', '#38BDF8', '#818CF8'],
    tokens: {
      bgShell: '#111722',
      bgCanvas: '#161E2C',
      bgPanel: '#1C2637',
      bgPanelElevated: '#232F44',
      bgHover: '#2B3A54',
      borderHairline: '#334563',
      borderSubtle: '#26344C',
      textPrimary: '#F1F5F9',
      textSecondary: '#BAC7D8',
      textMuted: '#8295B0',
      accentPrimary: '#38BDF8',
      accentSecondary: '#818CF8',
      gridDot: 'rgba(148, 163, 184, 0.16)',
    },
  },
  {
    id: 'amethyst-synth',
    name: 'Amethyst Studio',
    polarity: 'dark',
    swatches: ['#120E1E', '#A855F7', '#22D3EE'],
    tokens: {
      bgShell: '#0E0A19',
      bgCanvas: '#140F24',
      bgPanel: '#1B1530',
      bgPanelElevated: '#231B3E',
      bgHover: '#2D234E',
      borderHairline: '#3B2D66',
      borderSubtle: '#2A2049',
      textPrimary: '#F5F3FF',
      textSecondary: '#C8BFE3',
      textMuted: '#9084B3',
      accentPrimary: '#A855F7',
      accentSecondary: '#22D3EE',
      gridDot: 'rgba(168, 85, 247, 0.17)',
    },
  },
  {
    id: 'solar-copper',
    name: 'Solar Copper',
    polarity: 'dark',
    swatches: ['#16110E', '#F97316', '#EAB308'],
    tokens: {
      bgShell: '#120D0A',
      bgCanvas: '#19130F',
      bgPanel: '#221A15',
      bgPanelElevated: '#2C211B',
      bgHover: '#382A22',
      borderHairline: '#4A372B',
      borderSubtle: '#35271F',
      textPrimary: '#FDF7F2',
      textSecondary: '#D6C2B4',
      textMuted: '#9F8676',
      accentPrimary: '#F97316',
      accentSecondary: '#EAB308',
      gridDot: 'rgba(249, 115, 22, 0.15)',
    },
  },
];

export const ACCENT_SWATCHES = [
  '#1CD4E8',
  '#38BDF8',
  '#10B981',
  '#22C55E',
  '#F2A93B',
  '#F97316',
  '#A855F7',
  '#EC4899',
  '#6366F1',
  '#E11D48',
];

export const DEFAULT_THEME_CONFIG: UserThemeConfig = {
  presetId: 'cyber-navy',
  customAccentPrimary: null,
  customAccentSecondary: null,
  glowLevel: 'balanced',
};

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val.trim());
}

export function hexToRgbTuple(hex: string): string {
  const clean = isValidHexColor(hex) ? hex.trim().slice(1) : '1CD4E8';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

export function getThemePreset(id: ThemePresetId): ThemePreset {
  return THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0];
}

export function resolveThemeTokens(config: UserThemeConfig): {
  preset: ThemePreset;
  tokens: ThemeTokens;
  isDark: boolean;
  glowOpacity: number;
} {
  const preset = getThemePreset(config.presetId);
  const accentPrimary = isValidHexColor(config.customAccentPrimary)
    ? config.customAccentPrimary.trim()
    : preset.tokens.accentPrimary;
  const accentSecondary = isValidHexColor(config.customAccentSecondary)
    ? config.customAccentSecondary.trim()
    : preset.tokens.accentSecondary;

  const glowOpacity =
    config.glowLevel === 'minimal' ? 0.08 : config.glowLevel === 'vivid' ? 0.34 : 0.18;

  return {
    preset,
    tokens: {
      ...preset.tokens,
      accentPrimary,
      accentSecondary,
    },
    isDark: preset.polarity === 'dark',
    glowOpacity,
  };
}

export function loadThemeConfigFromStorage(): UserThemeConfig {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_CONFIG;
    const parsed = JSON.parse(raw) as Partial<UserThemeConfig>;
    const validPreset = THEME_PRESETS.some((p) => p.id === parsed.presetId)
      ? (parsed.presetId as ThemePresetId)
      : 'cyber-navy';
    const validGlow: ThemeGlowLevel =
      parsed.glowLevel === 'minimal' || parsed.glowLevel === 'vivid'
        ? parsed.glowLevel
        : 'balanced';
    return {
      presetId: validPreset,
      customAccentPrimary: isValidHexColor(parsed.customAccentPrimary)
        ? parsed.customAccentPrimary
        : null,
      customAccentSecondary: isValidHexColor(parsed.customAccentSecondary)
        ? parsed.customAccentSecondary
        : null,
      glowLevel: validGlow,
    };
  } catch {
    return DEFAULT_THEME_CONFIG;
  }
}

export function saveThemeConfigToStorage(config: UserThemeConfig): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyThemeToDocument(config: UserThemeConfig): void {
  if (typeof document === 'undefined') return;
  const { tokens, isDark, glowOpacity } = resolveThemeTokens(config);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.dataset.theme = config.presetId;

  root.style.setProperty('--bg-shell', tokens.bgShell);
  root.style.setProperty('--bg-canvas', tokens.bgCanvas);
  root.style.setProperty('--bg-panel', tokens.bgPanel);
  root.style.setProperty('--bg-panel-elevated', tokens.bgPanelElevated);
  root.style.setProperty('--bg-hover', tokens.bgHover);
  root.style.setProperty('--border-hairline', tokens.borderHairline);
  root.style.setProperty('--border-subtle', tokens.borderSubtle);
  root.style.setProperty('--text-primary', tokens.textPrimary);
  root.style.setProperty('--text-secondary', tokens.textSecondary);
  root.style.setProperty('--text-muted', tokens.textMuted);
  root.style.setProperty('--accent-cyan', tokens.accentPrimary);
  root.style.setProperty('--accent-gold', tokens.accentSecondary);
  root.style.setProperty('--accent-primary-rgb', hexToRgbTuple(tokens.accentPrimary));
  root.style.setProperty('--accent-secondary-rgb', hexToRgbTuple(tokens.accentSecondary));
  root.style.setProperty('--accent-glow-alpha', String(glowOpacity));
  root.style.setProperty('--grid-dot', tokens.gridDot);
}
