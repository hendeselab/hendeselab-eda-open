import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  Download,
  ArrowRight,
  Keyboard,
  ShieldCheck,
  FileCode2,
  Lightbulb,
  X,
  CheckCircle2,
  Layers,
  Globe,
} from 'lucide-react';
import type { WorkspaceTab } from '../core/types';
import { SUPPORTED_LANGUAGES, pickLocale, type Language } from '../core/i18n';
import {
  getUserGuide,
  exportUserGuideMarkdown,
} from '../core/userGuideContent';

interface UserGuideStudioProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onLaunchModule: (tab: WorkspaceTab) => void;
}

type GuideViewTab = 'chapters' | 'shortcuts' | 'rules' | 'formats';

export const UserGuideStudio: React.FC<UserGuideStudioProps> = ({
  lang,
  onChangeLang,
  onLaunchModule,
}) => {
  const guide = useMemo(() => getUserGuide(lang), [lang]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<GuideViewTab>('chapters');
  const [activeChapterId, setActiveChapterId] = useState<string>(
    guide.chapters[0]?.id ?? 'getting-started'
  );
  const [ruleDomainFilter, setRuleDomainFilter] = useState<'ALL' | 'ERC' | 'DRC'>('ALL');
  const [downloadedNotice, setDownloadedNotice] = useState(false);

  const q = searchQuery.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (!q) return guide.chapters;
    return guide.chapters.filter((ch) => {
      if (
        ch.title.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.number.includes(q)
      ) {
        return true;
      }
      return ch.sections.some(
        (s) =>
          s.heading.toLowerCase().includes(q) ||
          s.body.toLowerCase().includes(q) ||
          (s.tip && s.tip.toLowerCase().includes(q)) ||
          (s.steps && s.steps.some((st) => st.toLowerCase().includes(q)))
      );
    });
  }, [guide.chapters, q]);

  const filteredShortcuts = useMemo(() => {
    if (!q) return guide.shortcuts;
    return guide.shortcuts.filter(
      (sc) =>
        sc.keys.toLowerCase().includes(q) ||
        sc.scope.toLowerCase().includes(q) ||
        sc.action.toLowerCase().includes(q)
    );
  }, [guide.shortcuts, q]);

  const filteredRules = useMemo(() => {
    return guide.rules.filter((r) => {
      if (ruleDomainFilter !== 'ALL' && r.domain !== ruleDomainFilter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [guide.rules, ruleDomainFilter, q]);

  const filteredFormats = useMemo(() => {
    if (!q) return guide.formats;
    return guide.formats.filter(
      (f) =>
        f.ext.toLowerCase().includes(q) ||
        f.direction.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
    );
  }, [guide.formats, q]);

  const handleDownloadMarkdown = () => {
    const md = exportUserGuideMarkdown(lang);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HendeseLab_EDA_UserGuide_${lang.toUpperCase()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloadedNotice(true);
    setTimeout(() => setDownloadedNotice(false), 2600);
  };

  const scrollToChapter = (chapterId: string) => {
    setActiveTab('chapters');
    setActiveChapterId(chapterId);
    setTimeout(() => {
      const el = document.getElementById(`guide-chapter-${chapterId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const noResultsText = pickLocale(lang, {
    tr: 'Aramanızla eşleşen kılavuz içeriği bulunamadı.',
    en: 'No guide entries match your search query.',
    de: 'Keine Einträge für Ihre Suchanfrage gefunden.',
    fr: 'Aucune rubrique ne correspond à votre recherche.',
    es: 'No hay resultados para su búsqueda.',
    it: 'Nessun risultato trovato per la ricerca.',
  });

  const allLabel = pickLocale(lang, {
    tr: 'Tümü',
    en: 'All',
    de: 'Alle',
    fr: 'Tous',
    es: 'Todos',
    it: 'Tutti',
  });

  const tipLabel = pickLocale(lang, {
    tr: 'Mühendislik İpucu',
    en: 'Engineering Tip',
    de: 'Praxis-Tipp',
    fr: 'Conseil d’ingénierie',
    es: 'Consejo técnico',
    it: 'Suggerimento tecnico',
  });

  const tocLabel = pickLocale(lang, {
    tr: 'İçindekiler',
    en: 'Contents',
    de: 'Inhaltsverzeichnis',
    fr: 'Sommaire',
    es: 'Contenido',
    it: 'Indice',
  });

  const languageLabel = pickLocale(lang, {
    tr: 'Kılavuz Dili',
    en: 'Guide Language',
    de: 'Sprache',
    fr: 'Langue du guide',
    es: 'Idioma de la guía',
    it: 'Lingua della guida',
  });

  const downloadedText = pickLocale(lang, {
    tr: 'Markdown İndirildi',
    en: 'Markdown Saved',
    de: 'Markdown gespeichert',
    fr: 'Markdown téléchargé',
    es: 'Markdown descargado',
    it: 'Markdown scaricato',
  });

  return (
    <div
      data-testid="user-guide-studio"
      className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <div className="max-w-[1340px] mx-auto px-6 py-5 space-y-5">
        {/* Hero Header */}
        <section className="rounded-xl border border-[var(--border-hairline)] hl-hero-gradient p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                color: 'var(--accent-cyan)',
              }}
            >
              <BookOpen className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                {guide.title}
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-2xl leading-relaxed">
                {guide.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            {/* 6-Language Switcher Bar */}
            <div className="flex items-center gap-1 p-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)]">
              <span className="inline-flex items-center gap-1 px-2 text-[11px] text-[var(--text-muted)]">
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{languageLabel}:</span>
              </span>
              {SUPPORTED_LANGUAGES.map((item) => {
                const isAct = lang === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    data-testid={`guide-lang-${item.code}`}
                    onClick={() => onChangeLang(item.code)}
                    title={`${item.nativeName} (${item.region})`}
                    className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                      isAct
                        ? 'text-[#07101C]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                    style={
                      isAct
                        ? { backgroundColor: 'var(--accent-cyan)' }
                        : undefined
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="guide-download-md-btn"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                borderColor: 'rgba(var(--accent-secondary-rgb), 0.5)',
                backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.14)',
                color: 'var(--accent-gold)',
              }}
            >
              {downloadedNotice ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">{downloadedText}</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  {guide.downloadMdLabel}
                </>
              )}
            </button>
          </div>
        </section>

        {/* Search & Section Filter Bar */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="guide-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={guide.searchPlaceholder}
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-cyan)]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {(
              [
                {
                  id: 'chapters',
                  label: guide.chaptersHeading,
                  count: filteredChapters.length,
                  icon: Layers,
                },
                {
                  id: 'shortcuts',
                  label: guide.shortcutsHeading,
                  count: filteredShortcuts.length,
                  icon: Keyboard,
                },
                {
                  id: 'rules',
                  label: guide.rulesHeading,
                  count: filteredRules.length,
                  icon: ShieldCheck,
                },
                {
                  id: 'formats',
                  label: guide.formatsHeading,
                  count: filteredFormats.length,
                  icon: FileCode2,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`guide-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    isAct
                      ? 'text-[#07101C] font-semibold'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isAct ? 'opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Main 2-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Sticky TOC */}
          <aside className="lg:col-span-3 lg:sticky lg:top-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3.5 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-1.5 pb-1 border-b border-[var(--border-subtle)]">
              {tocLabel}
            </div>
            <nav className="space-y-1">
              {guide.chapters.map((ch) => {
                const isAct = activeTab === 'chapters' && activeChapterId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => scrollToChapter(ch.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start gap-2.5 transition-colors ${
                      isAct
                        ? 'text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
                    }`}
                    style={
                      isAct
                        ? {
                            backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                            border: '1px solid rgba(var(--accent-primary-rgb), 0.35)',
                          }
                        : { border: '1px solid transparent' }
                    }
                  >
                    <span
                      className="font-mono text-[11px] font-bold shrink-0 mt-0.5 tabular-nums"
                      style={{ color: 'var(--accent-cyan)' }}
                    >
                      {ch.number}
                    </span>
                    <span className="leading-snug">{ch.title}</span>
                  </button>
                );
              })}
            </nav>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab('shortcuts')}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 flex items-center gap-2"
              >
                <Keyboard className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                <span>{guide.shortcutsHeading}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rules')}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 flex items-center gap-2"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>{guide.rulesHeading}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('formats')}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 flex items-center gap-2"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                <span>{guide.formatsHeading}</span>
              </button>
            </div>
          </aside>

          {/* Right Content Pane */}
          <div className="lg:col-span-9 space-y-4">
            {activeTab === 'chapters' && (
              <>
                {filteredChapters.length === 0 ? (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-8 text-center text-xs text-[var(--text-muted)]">
                    {noResultsText}
                  </div>
                ) : (
                  filteredChapters.map((ch) => (
                    <article
                      key={ch.id}
                      id={`guide-chapter-${ch.id}`}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                        <div className="flex items-start gap-3">
                          <span
                            className="w-9 h-9 rounded-lg font-mono text-sm font-bold flex items-center justify-center shrink-0 tabular-nums border"
                            style={{
                              backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                              borderColor: 'rgba(var(--accent-primary-rgb), 0.35)',
                              color: 'var(--accent-cyan)',
                            }}
                          >
                            {ch.number}
                          </span>
                          <div>
                            <h2 className="text-base font-bold text-[var(--text-primary)]">
                              {ch.title}
                            </h2>
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">
                              {ch.summary}
                            </p>
                          </div>
                        </div>

                        {ch.targetModule && (
                          <button
                            type="button"
                            onClick={() => onLaunchModule(ch.targetModule!)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                            style={{
                              borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                              backgroundColor: 'rgba(var(--accent-primary-rgb), 0.12)',
                              color: 'var(--accent-cyan)',
                            }}
                          >
                            <span>{guide.openModuleLabel}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-4">
                        {ch.sections.map((sec, sIdx) => (
                          <div key={sIdx} className="space-y-2">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {sec.heading}
                            </h3>
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                              {sec.body}
                            </p>

                            {sec.steps && sec.steps.length > 0 && (
                              <ol className="space-y-1.5 pl-1 pt-1">
                                {sec.steps.map((step, stIdx) => (
                                  <li
                                    key={stIdx}
                                    className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] leading-relaxed"
                                  >
                                    <span
                                      className="w-5 h-5 rounded-md font-mono text-[10.5px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                                      style={{
                                        backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                                        color: 'var(--accent-cyan)',
                                      }}
                                    >
                                      {stIdx + 1}
                                    </span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ol>
                            )}

                            {sec.tip && (
                              <div
                                className="rounded-lg border px-3.5 py-2.5 flex items-start gap-2.5 text-xs mt-2"
                                style={{
                                  backgroundColor: 'rgba(var(--accent-secondary-rgb), 0.08)',
                                  borderColor: 'rgba(var(--accent-secondary-rgb), 0.35)',
                                }}
                              >
                                <Lightbulb
                                  className="w-4 h-4 shrink-0 mt-0.5"
                                  style={{ color: 'var(--accent-gold)' }}
                                />
                                <div>
                                  <span
                                    className="font-semibold mr-1.5"
                                    style={{ color: 'var(--accent-gold)' }}
                                  >
                                    {tipLabel}:
                                  </span>
                                  <span className="text-[var(--text-secondary)]">
                                    {sec.tip}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </article>
                  ))
                )}
              </>
            )}

            {activeTab === 'shortcuts' && (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-[var(--accent-gold)]" />
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {guide.shortcutsHeading}
                  </h2>
                </div>
                {filteredShortcuts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                    {noResultsText}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[var(--bg-shell)] text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold w-44">Shortcut</th>
                          <th className="px-4 py-2.5 font-semibold w-36">Scope</th>
                          <th className="px-4 py-2.5 font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredShortcuts.map((sc, idx) => (
                          <tr
                            key={idx}
                            className="hover:bg-[var(--bg-hover)]/40 transition-colors"
                          >
                            <td className="px-4 py-2.5 font-mono">
                              <kbd className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[11px] font-semibold text-[var(--accent-cyan)]">
                                {sc.keys}
                              </kbd>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--accent-gold)]">
                              {sc.scope}
                            </td>
                            <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                              {sc.action}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {activeTab === 'rules' && (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {guide.rulesHeading}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1">
                    {(['ALL', 'ERC', 'DRC'] as const).map((dom) => (
                      <button
                        key={dom}
                        type="button"
                        onClick={() => setRuleDomainFilter(dom)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors ${
                          ruleDomainFilter === dom
                            ? 'text-[#07101C]'
                            : 'bg-[var(--bg-shell)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                        style={
                          ruleDomainFilter === dom
                            ? { backgroundColor: 'var(--accent-cyan)' }
                            : undefined
                        }
                      >
                        {dom === 'ALL' ? allLabel : dom}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredRules.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                    {noResultsText}
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {filteredRules.map((rule) => (
                      <div
                        key={rule.code}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-3 hover:bg-[var(--bg-hover)]/35 transition-colors"
                      >
                        <div className="flex items-center gap-2 shrink-0 w-36">
                          <span
                            className="font-mono text-xs font-bold px-2 py-0.5 rounded border"
                            style={{
                              borderColor:
                                rule.domain === 'ERC'
                                  ? 'rgba(var(--accent-primary-rgb), 0.45)'
                                  : 'rgba(var(--accent-secondary-rgb), 0.45)',
                              backgroundColor:
                                rule.domain === 'ERC'
                                  ? 'rgba(var(--accent-primary-rgb), 0.12)'
                                  : 'rgba(var(--accent-secondary-rgb), 0.12)',
                              color:
                                rule.domain === 'ERC'
                                  ? 'var(--accent-cyan)'
                                  : 'var(--accent-gold)',
                            }}
                          >
                            {rule.code}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            {rule.title}
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                            {rule.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'formats' && (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[var(--accent-cyan)]" />
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {guide.formatsHeading}
                  </h2>
                </div>
                {filteredFormats.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                    {noResultsText}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[var(--bg-shell)] text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold w-40">Format</th>
                          <th className="px-4 py-2.5 font-semibold w-36">I/O</th>
                          <th className="px-4 py-2.5 font-semibold">Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredFormats.map((fmt, idx) => (
                          <tr
                            key={idx}
                            className="hover:bg-[var(--bg-hover)]/40 transition-colors"
                          >
                            <td className="px-4 py-2.5 font-mono font-semibold text-[var(--accent-cyan)]">
                              {fmt.ext}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--accent-gold)]">
                              {fmt.direction}
                            </td>
                            <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                              {fmt.description}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
