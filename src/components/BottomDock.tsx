import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldCheck,
  ShieldOff,
  Crosshair,
} from 'lucide-react';
import type { AuditEntry, RuleIssue } from '../core/types';
import { localizeText, type Language } from '../core/i18n';

export type DockTab = 'rules' | 'netlist' | 'audit';

/** Tabs of the messages panel, shown in the panel's header */
export const DockTabs: React.FC<{
  lang: Language;
  tab: DockTab;
  onTab: (tab: DockTab) => void;
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  auditCount: number;
}> = ({ lang, tab, onTab, ercIssues, drcIssues, auditCount }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const all = [...ercIssues, ...drcIssues];
  const errors = all.filter((i) => i.severity === 'error' && !i.waived).length;
  const warnings = all.filter((i) => i.severity === 'warning' && !i.waived).length;
  const waived = all.filter((i) => i.waived).length;
  const tabs: Array<[DockTab, string]> = [
    [
      'rules',
      `${L('ERC / DRC Bulguları', 'ERC / DRC Results')} (${errors} ${L('hata', 'errors')} · ${warnings} ${L('uyarı', 'warnings')}${
        waived > 0 ? ` · ${waived} ${L('istisna', 'waived')}` : ''
      })`,
    ],
    ['netlist', 'SPICE Netlist'],
    ['audit', `${L('Denetim Günlüğü', 'Audit Log')} (${auditCount})`],
  ];
  return (
    <>
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          data-testid={`dock-tab-${id}`}
          aria-pressed={tab === id}
          onClick={() => onTab(id)}
          title={label}
          className={`min-w-0 truncate px-2 h-[22px] rounded transition-colors ${
            tab === id ? 'bg-[var(--bg-panel)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {label}
        </button>
      ))}
    </>
  );
};

interface BottomDockProps {
  lang: Language;
  ercIssues: RuleIssue[];
  drcIssues: RuleIssue[];
  netlist: string;
  auditLog: AuditEntry[];
  tab: DockTab;
  onFocusComponent: (uuid: string) => void;
  onCrossProbeIssue?: (issue: RuleIssue) => void;
  onWaiveIssue?: (issue: RuleIssue) => void;
  onRevokeWaiver?: (waiverId: string) => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  lang,
  ercIssues,
  drcIssues,
  netlist,
  auditLog,
  tab,
  onFocusComponent,
  onCrossProbeIssue,
  onWaiveIssue,
  onRevokeWaiver,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const allIssues = [...ercIssues, ...drcIssues];
  return (
        <div className="flex-1 min-h-0 overflow-auto px-3 py-2 text-xs">
          {tab === 'rules' ? (
            allIssues.length === 0 ? (
              <div className="h-full flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {L(
                    'Tüm deterministik ERC ve DRC kontrolleri temiz — sıfır hata, sıfır yönlendirilmemiş bağlantı.',
                    'All deterministic ERC and DRC checks passed — zero errors, zero unrouted connections.'
                  )}
                </span>
              </div>
            ) : (
              <table className="w-full text-left border-collapse" data-testid="dock-issues-table">
                <thead>
                  <tr className="text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <th className="py-1 pr-3 font-medium">{L('Kural', 'Rule')}</th>
                    <th className="py-1 pr-3 font-medium">{L('Alan', 'Domain')}</th>
                    <th className="py-1 pr-3 font-medium">{L('Açıklama', 'Description')}</th>
                    <th className="py-1 pr-3 font-medium">{L('Konum', 'Location')}</th>
                    <th className="py-1 font-medium text-right">{L('İşlem', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {allIssues.map((issue) => (
                    <tr
                      key={issue.id}
                      data-testid={`issue-row-${issue.ruleId}`}
                      onClick={() => {
                        if (onCrossProbeIssue) {
                          onCrossProbeIssue(issue);
                        } else if (issue.targetUuid) {
                          onFocusComponent(issue.targetUuid);
                        }
                      }}
                      className={`transition-colors ${
                        issue.waived ? 'opacity-65' : ''
                      } ${
                        issue.targetUuid || onCrossProbeIssue
                          ? 'cursor-pointer hover:bg-[var(--bg-hover)]/50'
                          : ''
                      }`}
                    >
                      <td className="py-1.5 pr-3 font-mono whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            issue.waived
                              ? 'text-emerald-400 line-through'
                              : issue.severity === 'error'
                              ? 'text-rose-400'
                              : issue.severity === 'warning'
                              ? 'text-amber-400'
                              : 'text-[#20B1C8]'
                          }`}
                        >
                          {issue.waived ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : issue.severity === 'error' ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : (
                            <Info className="w-3 h-3" />
                          )}
                          {issue.ruleId}
                        </span>
                        {issue.winningRuleId && (
                          <span className="ml-1.5 text-[10px] px-1 py-0.2 rounded bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                            {issue.winningRuleId}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-[var(--text-muted)]">
                        {issue.domain}
                      </td>
                      <td className="py-1.5 pr-3 text-[var(--text-primary)]">
                        <span>{lang === 'tr' ? issue.message : issue.messageEn ?? issue.message}</span>
                        {issue.waived && (
                          <span className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                            {L('İstisna Onaylı', 'Waived')}
                            {issue.waiverReason ? `: ${issue.waiverReason}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {(issue.targetUuid || issue.atMm || issue.atGrid) && <Crosshair className="w-3 h-3 text-[#20B1C8]" />}
                          {issue.location}
                        </span>
                      </td>
                      <td
                        className="py-1.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {issue.waived && issue.waiverId && onRevokeWaiver ? (
                          <button
                            type="button"
                            data-testid={`revoke-waiver-${issue.ruleId}`}
                            onClick={() => onRevokeWaiver(issue.waiverId!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/40 text-[10.5px] text-rose-400 hover:bg-rose-500/15"
                          >
                            <ShieldOff className="w-3 h-3" />
                            {L('Kaldır', 'Revoke')}
                          </button>
                        ) : !issue.waived && onWaiveIssue ? (
                          <button
                            type="button"
                            data-testid={`waive-issue-${issue.ruleId}`}
                            onClick={() => onWaiveIssue(issue)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[10.5px] text-[var(--text-secondary)] hover:text-emerald-400 hover:border-emerald-500/50"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            {L('İstisna', 'Waive')}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : tab === 'netlist' ? (
            <pre className="font-mono text-[11px] text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
              {netlist}
            </pre>
          ) : (
            <div className="space-y-1.5">
              {auditLog.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-4 py-1 border-b border-[var(--border-subtle)] last:border-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] text-[#20B1C8] shrink-0">
                      {entry.module}
                    </span>
                    <span className="font-medium text-[var(--text-primary)] whitespace-nowrap">
                      {entry.action}
                    </span>
                    <span className="text-[var(--text-muted)] truncate">{entry.detail}</span>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {entry.timestamp.slice(11, 19)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
  );
};
