import React, { useEffect } from 'react';
import { X, Palette, RotateCcw, Check, Sparkles, Sun, Moon } from 'lucide-react';
import {
  ACCENT_SWATCHES,
  DEFAULT_THEME_CONFIG,
  THEME_PRESETS,
  resolveThemeTokens,
  type ThemeGlowLevel,
  type ThemePresetId,
  type UserThemeConfig,
} from '../core/themes';
import { pickLocale, type Language } from '../core/i18n';

interface ThemeCustomizerModalProps {
  lang: Language;
  config: UserThemeConfig;
  onChange: (next: UserThemeConfig) => void;
  onClose: () => void;
}

export const ThemeCustomizerModal: React.FC<ThemeCustomizerModalProps> = ({
  lang,
  config,
  onChange,
  onClose,
}) => {
  const resolved = resolveThemeTokens(config);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title = pickLocale(lang, {
    tr: 'Tema ve Arayüz Özelleştirme',
    en: 'Theme & Appearance Studio',
    de: 'Theme & Erscheinungsbild',
    fr: 'Thème & Apparence',
    es: 'Tema y Apariencia',
    it: 'Tema e Aspetto',
  });

  const subtitle = pickLocale(lang, {
    tr: 'Koyu, açık veya özel laboratuvar temalarını seçin; birincil/ikincil vurgu renklerini dilediğiniz gibi özelleştirin.',
    en: 'Choose dark, light, or engineering studio palettes and customize primary & secondary accent colors live.',
    de: 'Wählen Sie dunkle, helle oder Labor-Themes und passen Sie Akzentfarben live an.',
    fr: 'Choisissez un thème sombre, clair ou atelier et personnalisez les couleurs d’accent en direct.',
    es: 'Elija temas oscuros, claros o de laboratorio y personalice los colores de acento en tiempo real.',
    it: 'Scegli temi scuri, chiari o da laboratorio e personalizza i colori di accento dal vivo.',
  });

  const presetsHeading = pickLocale(lang, {
    tr: 'Hazır Tema Paletleri (6)',
    en: 'Curated Theme Presets (6)',
    de: 'Kuratierte Theme-Paletten (6)',
    fr: 'Palettes de thèmes (6)',
    es: 'Paletas de temas (6)',
    it: 'Palette temi (6)',
  });

  const primaryAccentLabel = pickLocale(lang, {
    tr: 'Birincil Vurgu Rengi (Tasarım / Aktif)',
    en: 'Primary Accent Color (Design / Active)',
    de: 'Primäre Akzentfarbe (Design / Aktiv)',
    fr: 'Couleur d’accent principale (Conception)',
    es: 'Color de acento primario (Diseño)',
    it: 'Colore accento primario (Design)',
  });

  const secondaryAccentLabel = pickLocale(lang, {
    tr: 'İkincil Vurgu Rengi (Analiz / PCB / Simülasyon)',
    en: 'Secondary Accent Color (Analysis / PCB / Sim)',
    de: 'Sekundäre Akzentfarbe (Analyse / PCB)',
    fr: 'Couleur d’accent secondaire (Analyse / PCB)',
    es: 'Color de acento secundario (Análisis / PCB)',
    it: 'Colore accento secondario (Analisi / PCB)',
  });

  const glowHeading = pickLocale(lang, {
    tr: 'Kart Kenarlık ve Işık Yoğunluğu',
    en: 'Card Glow & Highlight Intensity',
    de: 'Rahmen- & Leuchtintensität',
    fr: 'Intensité des bordures lumineuses',
    es: 'Intensidad de brillo en paneles',
    it: 'Intensità bordi luminosi',
  });

  const resetLabel = pickLocale(lang, {
    tr: 'Varsayılana Sıfırla',
    en: 'Reset Defaults',
    de: 'Zurücksetzen',
    fr: 'Réinitialiser',
    es: 'Restablecer',
    it: 'Ripristina predefiniti',
  });

  const doneLabel = pickLocale(lang, {
    tr: 'Uygula ve Kapat',
    en: 'Done',
    de: 'Fertig',
    fr: 'Terminer',
    es: 'Listo',
    it: 'Fatto',
  });

  const presetDefaultLabel = pickLocale(lang, {
    tr: 'Tema Varsayılanı',
    en: 'Preset Default',
    de: 'Standard',
    fr: 'Par défaut',
    es: 'Por defecto',
    it: 'Predefinito',
  });

  const glowOptions: Array<{ id: ThemeGlowLevel; label: string }> = [
    {
      id: 'minimal',
      label: pickLocale(lang, {
        tr: 'Minimal',
        en: 'Minimal',
        de: 'Minimal',
        fr: 'Minimal',
        es: 'Mínimo',
        it: 'Minimale',
      }),
    },
    {
      id: 'balanced',
      label: pickLocale(lang, {
        tr: 'Dengeli',
        en: 'Balanced',
        de: 'Ausgewogen',
        fr: 'Équilibré',
        es: 'Equilibrado',
        it: 'Bilanciato',
      }),
    },
    {
      id: 'vivid',
      label: pickLocale(lang, {
        tr: 'Canlı',
        en: 'Vivid',
        de: 'Lebendig',
        fr: 'Vif',
        es: 'Intenso',
        it: 'Vivido',
      }),
    },
  ];

  const handleSelectPreset = (presetId: ThemePresetId) => {
    onChange({
      ...config,
      presetId,
      customAccentPrimary: null,
      customAccentSecondary: null,
    });
  };

  return (
    <div
      data-testid="theme-customizer-modal"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 hl-hero-gradient">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">{title}</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            data-testid="theme-modal-close-btn"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* 1. Theme Presets */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              {presetsHeading}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {THEME_PRESETS.map((preset) => {
                const isSelected = config.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`theme-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset.id)}
                    className="rounded-xl p-3 text-left border transition-all flex flex-col gap-2.5 relative"
                    style={{
                      backgroundColor: preset.tokens.bgPanel,
                      borderColor: isSelected
                        ? preset.tokens.accentPrimary
                        : preset.tokens.borderHairline,
                      boxShadow: isSelected
                        ? `0 0 0 1px ${preset.tokens.accentPrimary}, 0 6px 20px -8px ${preset.tokens.accentPrimary}`
                        : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-bold truncate"
                        style={{ color: preset.tokens.textPrimary }}
                      >
                        {preset.name}
                      </span>
                      {isSelected ? (
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: preset.tokens.accentPrimary,
                            color: '#07101C',
                          }}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      ) : preset.polarity === 'light' ? (
                        <Sun
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: preset.tokens.textMuted }}
                        />
                      ) : (
                        <Moon
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: preset.tokens.textMuted }}
                        />
                      )}
                    </div>

                    {/* 3-color preview bar */}
                    <div className="flex items-center gap-1.5">
                      {preset.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3.5 flex-1 rounded-sm border border-black/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Primary & Secondary Custom Accent Pickers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Primary Accent */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {primaryAccentLabel}
                </span>
                {config.customAccentPrimary && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, customAccentPrimary: null })}
                    className="text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--accent-cyan)] underline"
                  >
                    {presetDefaultLabel}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ACCENT_SWATCHES.map((hex) => {
                  const active =
                    resolved.tokens.accentPrimary.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Primary accent ${hex}`}
                      onClick={() => onChange({ ...config, customAccentPrimary: hex })}
                      className="w-6 h-6 rounded-md border transition-transform hover:scale-110 flex items-center justify-center"
                      style={{
                        backgroundColor: hex,
                        borderColor: active ? '#FFFFFF' : 'rgba(0,0,0,0.25)',
                      }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-[#07101C]" />}
                    </button>
                  );
                })}
                <label className="inline-flex items-center gap-1.5 ml-1 px-2 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] cursor-pointer text-[11px] font-mono">
                  <input
                    type="color"
                    data-testid="theme-custom-primary-input"
                    value={resolved.tokens.accentPrimary}
                    onChange={(e) =>
                      onChange({ ...config, customAccentPrimary: e.target.value })
                    }
                    className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                  />
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {resolved.tokens.accentPrimary.toUpperCase()}
                  </span>
                </label>
              </div>
            </div>

            {/* Secondary Accent */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {secondaryAccentLabel}
                </span>
                {config.customAccentSecondary && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, customAccentSecondary: null })}
                    className="text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--accent-gold)] underline"
                  >
                    {presetDefaultLabel}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ACCENT_SWATCHES.map((hex) => {
                  const active =
                    resolved.tokens.accentSecondary.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Secondary accent ${hex}`}
                      onClick={() => onChange({ ...config, customAccentSecondary: hex })}
                      className="w-6 h-6 rounded-md border transition-transform hover:scale-110 flex items-center justify-center"
                      style={{
                        backgroundColor: hex,
                        borderColor: active ? '#FFFFFF' : 'rgba(0,0,0,0.25)',
                      }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-[#07101C]" />}
                    </button>
                  );
                })}
                <label className="inline-flex items-center gap-1.5 ml-1 px-2 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] cursor-pointer text-[11px] font-mono">
                  <input
                    type="color"
                    data-testid="theme-custom-secondary-input"
                    value={resolved.tokens.accentSecondary}
                    onChange={(e) =>
                      onChange({ ...config, customAccentSecondary: e.target.value })
                    }
                    className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                  />
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {resolved.tokens.accentSecondary.toUpperCase()}
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* 3. Glow Intensity */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <Sparkles className="w-4 h-4 text-[var(--accent-cyan)]" />
              <span>{glowHeading}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {glowOptions.map((opt) => {
                const isAct = config.glowLevel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`theme-glow-${opt.id}`}
                    onClick={() => onChange({ ...config, glowLevel: opt.id })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      isAct
                        ? 'text-[#07101C] font-semibold'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    style={
                      isAct
                        ? {
                            backgroundColor: 'var(--accent-cyan)',
                            borderColor: 'var(--accent-cyan)',
                          }
                        : undefined
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)] flex items-center justify-between gap-3">
          <button
            type="button"
            data-testid="theme-reset-btn"
            onClick={() => onChange(DEFAULT_THEME_CONFIG)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetLabel}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#07101C] transition-colors whitespace-nowrap"
            style={{ backgroundColor: 'var(--accent-cyan)' }}
          >
            {doneLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
