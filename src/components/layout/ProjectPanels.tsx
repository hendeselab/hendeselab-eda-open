import React, { useState } from 'react';
import { ChevronDown, ChevronRight, CircuitBoard, FileSpreadsheet, FolderKanban, Search, X } from 'lucide-react';
import { DEFAULT_SHEET_ID, getActiveSheet, getItemSheetId, getProjectSheets } from '../../core/library';
import { t, type Language } from '../../core/i18n';
import { type ApplyNetRename, EditNetButton, NetNameEditor } from '../NetNameEditor';
import type { SaveState } from '../../core/projectFiles';
import type { ExtractedNet, ProjectGraph } from '../../core/types';

/** Open projects with their documents */
export const ProjectsPanel: React.FC<{
  lang: Language;
  workspaceName: string;
  projects: ProjectGraph[];
  project: ProjectGraph;
  activeTab: string;
  onSwitchProject: (uuid: string) => void;
  onCloseProject: (uuid: string) => void;
  onAddProject: () => void;
  onAddSheet: () => void;
  onOpenSheet: (projectUuid: string, sheetId: string) => void;
  onOpenBoard: (projectUuid: string) => void;
  saveStates: Record<string, SaveState>;
}> = ({ saveStates, lang, workspaceName, projects, project, activeTab, onSwitchProject, onCloseProject, onAddProject, onAddSheet, onOpenSheet, onOpenBoard }) => {
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  return (
    <div data-testid="project-group-sidebar" className="flex-1 min-h-0 overflow-y-auto p-2 text-xs">
      {/* Altium-Style Multi-Project Group Tree */}
      <div>
        <div className="flex items-center gap-1.5 px-1 pb-1.5 text-[11px] font-mono text-[var(--text-muted)]">
          <FolderKanban className="w-3.5 h-3.5 text-[#E6A444] shrink-0" />
          <span className="truncate">{workspaceName}</span>
          <span className="text-[10px]">({projects.length})</span>
          <button
            type="button"
            data-testid="sidebar-add-project-btn"
            onClick={onAddProject}
            className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-[#20B1C8]/15 text-[#20B1C8] hover:bg-[#20B1C8]/25 shrink-0"
          >
            {t(lang, 'tree.addProject')}
          </button>
        </div>

        <div className="space-y-1.5">
          {projects.map((proj) => {
            const isActProj = proj.uuid === project.uuid;
            const isExpanded = expandedProjects[proj.uuid] ?? isActProj;
            const projSheets = getProjectSheets(proj);
            const projActiveSheet = getActiveSheet(proj);
            return (
              <div
                key={proj.uuid}
                className={`rounded border transition-colors ${
                  isActProj
                    ? 'border-[#20B1C8]/45 bg-[#20B1C8]/5'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-shell)]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1 px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedProjects((prev) => ({
                        ...prev,
                        [proj.uuid]: !isExpanded,
                      }));
                      if (!isActProj) onSwitchProject(proj.uuid);
                    }}
                    className="flex items-center gap-1 min-w-0 flex-1 text-left"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span
                      className={`font-mono text-[11px] truncate ${
                        isActProj
                          ? 'font-semibold text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {proj.name}
                    </span>
                    {saveStates[proj.uuid] !== 'saved' && (
                      <span
                        data-testid={`unsaved-${proj.name}`}
                        title={lang !== 'tr' ? 'Not saved' : 'Kaydedilmedi'}
                        className="w-1.5 h-1.5 rounded-full bg-[#E6A444] shrink-0"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t(lang, 'tree.closeProject')} ${proj.name}`}
                    onClick={() => onCloseProject(proj.uuid)}
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-rose-400 shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="px-2 pb-1.5 pt-0.5 space-y-0.5 border-t border-[var(--border-subtle)]/70">
                    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] px-1 pt-0.5">
                      <span>{t(lang, 'tree.sourceDocs')}</span>
                      {isActProj && (
                        <button
                          type="button"
                          onClick={onAddSheet}
                          className="font-mono text-[#E6A444] hover:underline"
                        >
                          {t(lang, 'tree.addSheet')}
                        </button>
                      )}
                    </div>

                    {projSheets.map((sh, idx) => {
                      const isCurrentDoc =
                        isActProj &&
                        activeTab === 'schematic' &&
                        projActiveSheet.id === sh.id;
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() => onOpenSheet(proj.uuid, sh.id)}
                          className={`w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded text-[11px] text-left transition-colors ${
                            isCurrentDoc
                              ? 'bg-[#20B1C8]/20 text-[var(--text-primary)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <FileSpreadsheet className="w-3 h-3 text-[#20B1C8] shrink-0" />
                            <span className="truncate">
                              {idx + 1}. {sh.name}.SchDoc
                            </span>
                          </span>
                          <span className="font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
                            {sh.size}
                          </span>
                        </button>
                      );
                    })}

                    {/* Project PCB Document */}
                    <button
                      type="button"
                      onClick={() => onOpenBoard(proj.uuid)}
                      className={`w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded text-[11px] text-left transition-colors ${
                        isActProj && activeTab === 'pcb'
                          ? 'bg-[#E6A444]/20 text-[#E6A444] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <CircuitBoard className="w-3 h-3 text-[#E6A444] shrink-0" />
                        <span className="truncate">Board.PcbDoc</span>
                      </span>
                      <span className="font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
                        {proj.pcb.stackup.layers}L
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** Parts and nets of the active project */
export const NavigatorPanel: React.FC<{
  lang: Language;
  project: ProjectGraph;
  nets: ExtractedNet[];
  selectedUuid: string | null;
  highlightedNet: string | null;
  onPick: (uuid: string, sheetId: string, simulationOnly: boolean) => void;
  onHighlightNet: (name: string | null) => void;
  onRenameNet: ApplyNetRename;
}> = ({ lang, project, nets, selectedUuid, highlightedNet, onPick, onHighlightNet, onRenameNet }) => {
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase(lang);
  const matches = (...texts: string[]) => !q || texts.some((x) => x.toLocaleLowerCase(lang).includes(q));
  return (
    <>
      <div className="relative shrink-0 p-1.5 border-b border-[var(--border-subtle)]">
        <Search className="w-3 h-3 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          data-testid="navigator-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={lang === 'tr' ? 'Parça, değer veya ağ ara' : 'Find part, value or net'}
          className="w-full pl-6 pr-2 py-1 text-[11px] rounded bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-3 text-xs">
        {/* Active Project Physical Components */}
        <div>
          <div className="text-[11px] font-medium text-[#E6A444] mb-1.5 px-1 flex items-center justify-between">
            <span>{t(lang, 'tree.physicalParts')}</span>
            <span className="font-mono tabular-nums text-[var(--text-muted)]">
              {project.components.filter((c) => c.role === 'physical').length}
            </span>
          </div>
          <div className="space-y-0.5">
            {project.components
              .filter((c) => c.role === 'physical' && matches(c.refdes, c.value))
              .map((c) => (
                <button
                  key={c.uuid}
                  type="button"
                  onClick={() => onPick(c.uuid, getItemSheetId(c, DEFAULT_SHEET_ID), false)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-left transition-colors ${
                    selectedUuid === c.uuid
                      ? 'bg-[#20B1C8]/15 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <span className="font-mono font-medium">{c.refdes}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)] truncate ml-2">
                    {c.value}
                  </span>
                </button>
              ))}
          </div>
        </div>

        {/* Active Project Simulation-only Elements */}
        <div>
          <div className="text-[11px] font-medium text-[#20B1C8] mb-1.5 px-1 flex items-center justify-between">
            <span>{t(lang, 'tree.simParts')}</span>
            <span className="font-mono tabular-nums text-[var(--text-muted)]">
              {project.components.filter((c) => c.role === 'simulation-only').length}
            </span>
          </div>
          <div className="space-y-0.5">
            {project.components
              .filter((c) => c.role === 'simulation-only' && matches(c.refdes, c.value))
              .map((c) => (
                <button
                  key={c.uuid}
                  type="button"
                  onClick={() => onPick(c.uuid, getItemSheetId(c, DEFAULT_SHEET_ID), true)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-left transition-colors ${
                    selectedUuid === c.uuid
                      ? 'bg-[#20B1C8]/15 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <span className="font-mono font-medium">{c.refdes}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)] truncate ml-2">
                    {c.value}
                  </span>
                </button>
              ))}
          </div>
        </div>

        {/* Extracted Electrical Nets */}
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5 px-1 flex items-center justify-between">
            <span>{t(lang, 'tree.nets')}</span>
            {highlightedNet ? (
              <button
                type="button"
                onClick={() => onHighlightNet(null)}
                className="text-[10px] text-[#FBBF24] hover:underline"
              >
                {t(lang, 'tree.clear')}
              </button>
            ) : (
              <span className="font-mono tabular-nums">{nets.length}</span>
            )}
          </div>
          <div className="space-y-0.5">
            {nets.filter((n) => matches(n.name)).map((n) => {
              const isActiveNet = highlightedNet === n.name;
              if (editing === n.name) {
                return (
                  <div key={n.name} className="px-1 py-0.5">
                    <NetNameEditor tr={lang === 'tr'} project={project} target={{ name: n.name }} name={n.name} autoFocus onApply={onRenameNet} onDone={() => setEditing(null)} className="w-full" />
                  </div>
                );
              }
              return (
                <div
                  key={n.name}
                  className={`flex items-center gap-1 pr-1 rounded text-[11px] transition-colors ${
                    isActiveNet ? 'bg-[#FBBF24]/15 text-[#FBBF24] font-semibold' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`net-item-${n.name}`}
                    title={lang === 'tr' ? 'Tıkla: vurgula · Çift tıkla: adını değiştir' : 'Click: highlight · Double click: rename'}
                    onClick={() => onHighlightNet(isActiveNet ? null : n.name)}
                    onDoubleClick={() => setEditing(n.name)}
                    className="flex-1 min-w-0 flex items-center gap-1 pl-2 py-1 font-mono text-left"
                  >
                    <ChevronRight className="w-3 h-3 opacity-70 shrink-0" />
                    <span className={`truncate ${n.aliases ? '' : 'italic opacity-80'}`}>{n.name}</span>
                    <span className="ml-auto pl-1 tabular-nums font-normal text-[var(--text-muted)] whitespace-nowrap">{n.pins.length} pin</span>
                  </button>
                  <EditNetButton tr={lang === 'tr'} name={n.name} onClick={() => setEditing(n.name)} />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
};
