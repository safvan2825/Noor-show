import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpenCheck,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Radio,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import {
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
} from '../lib/exports.ts';
import { LiveQuizControlDeck } from './LiveQuizControlDeck.tsx';
import { PendingAndParticipantsPanel } from './PendingAndParticipantsPanel.tsx';
import { QuestionStudioPanel } from './QuestionStudioPanel.tsx';
import { CandidateDatabasePanel } from './CandidateDatabasePanel.tsx';
import { ReportsAndResultsPanel } from './ReportsAndResultsPanel.tsx';
import { ScoringSettingsPanel } from './ScoringSettingsPanel.tsx';
import { PersistentQrCard } from './PersistentQrCard.tsx';
import type { CompetitionSummary, SnapshotRecord } from '../types/quiz.ts';

export type WorkspaceTab =
  | 'live'
  | 'registrations'
  | 'questions'
  | 'candidates'
  | 'scoring'
  | 'results'
  | 'history';

interface CompetitionWorkspaceProps {
  competition: CompetitionSummary;
  initialTab?: WorkspaceTab;
  onBack: () => void;
  onOpenQr: (competitionId: number) => void;
  onOpenGlobalHistory?: () => void;
  onRefreshCompetitions: () => void;
}

interface NavGroupItem {
  id: WorkspaceTab;
  label: string;
  icon: React.ReactNode;
  count?: number;
}

interface NavGroup {
  title: string;
  items: NavGroupItem[];
}

export const CompetitionWorkspace: React.FC<CompetitionWorkspaceProps> = ({
  competition,
  initialTab = 'live',
  onBack,
  onOpenQr,
  onOpenGlobalHistory,
  onRefreshCompetitions,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [compSnapshots, setCompSnapshots] = useState<SnapshotRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'history') return;
    let alive = true;
    setHistoryLoading(true);
    staffFetch<{ snapshots: SnapshotRecord[] }>(`/api/competitions/${competition.id}/results`)
      .then((res) => {
        if (alive) setCompSnapshots(res.snapshots || []);
      })
      .catch(() => {
        if (alive) setCompSnapshots([]);
      })
      .finally(() => {
        if (alive) setHistoryLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTab, competition.id]);

  const navGroups: NavGroup[] = [
    {
      title: 'Live Operations',
      items: [
        { id: 'live', label: 'Live Control Deck', icon: <Radio className="w-4 h-4" /> },
        {
          id: 'registrations',
          label: 'Pending & Participants',
          icon: <UserCheck className="w-4 h-4" />,
          count: competition.pendingCount,
        },
      ],
    },
    {
      title: 'Competition Setup',
      items: [
        {
          id: 'questions',
          label: 'Questions & Review',
          icon: <BookOpenCheck className="w-4 h-4" />,
          count: competition.questionCount,
        },
        {
          id: 'candidates',
          label: 'Candidate Database',
          icon: <Database className="w-4 h-4" />,
          count: competition.candidateCount,
        },
        {
          id: 'scoring',
          label: 'Scoring Settings',
          icon: <SlidersHorizontal className="w-4 h-4" />,
        },
      ],
    },
    {
      title: 'Reports',
      items: [
        { id: 'results', label: 'Results & Exports', icon: <BarChart3 className="w-4 h-4" /> },
        {
          id: 'history',
          label: 'Competition History',
          icon: <History className="w-4 h-4" />,
          count: competition.snapshotCount,
        },
      ],
    },
  ];

  return (
    <div className="flex flex-col xl:flex-row gap-5 items-start">
      {/* Main Left Workspace Column */}
      <div className="flex-1 min-w-0 w-full space-y-4 sm:space-y-5">
        {/* Contextual Competition Header */}
        <div className="flex items-start gap-3 no-print">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] bg-white text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center shrink-0"
            title="Back to competitions"
            aria-label="Back to competitions"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6165]">
              <span className="font-medium text-[#662D91]">{competition.category}</span>
              <span aria-hidden="true">·</span>
              <span>
                {competition.mode === 'team'
                  ? `Team Mode (${competition.teamSize} members)`
                  : 'Individual Mode'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Original Marks Only</span>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#231F20] tabular-nums">
                Passcode: {competition.passcode}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-bold capitalize ${
                  competition.status === 'running'
                    ? 'text-[#1F9D42]'
                    : competition.status === 'paused'
                      ? 'text-[#F58220]'
                      : competition.status === 'completed'
                        ? 'text-[#662D91]'
                        : 'text-[#5A6165]'
                }`}
              >
                {competition.status}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#231F20] mt-0.5">
              {competition.name}
            </h2>
          </div>
        </div>

        {/* Grouped Workspace Navigation: Live Operations | Competition Setup | Reports */}
        <nav
          aria-label="Competition Navigation"
          className="bg-white border border-[#E2E8E4] rounded-2xl px-3 sm:px-4 pt-3 pb-0 flex flex-nowrap md:flex-wrap overflow-x-auto md:overflow-visible items-end gap-y-3 gap-x-5 lg:gap-x-6 no-print"
        >
          {navGroups.map((group, gIdx) => (
            <div
              key={group.title}
              className={`flex flex-col gap-1 shrink-0 ${
                gIdx < navGroups.length - 1 ? 'xl:pr-6 xl:border-r xl:border-[#E2E8E4]' : ''
              }`}
            >
              <span className="text-[11px] font-semibold text-[#5A6165] px-1 whitespace-nowrap">
                {group.title}
              </span>
              <div className="flex flex-nowrap md:flex-wrap items-center gap-1">
                {group.items.map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`min-h-[42px] px-2.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#1F9D42] text-[#231F20] font-semibold'
                          : 'border-transparent text-[#5A6165] hover:text-[#231F20]'
                      }`}
                    >
                      <span className={active ? 'text-[#1F9D42]' : ''}>{t.icon}</span>
                      <span>{t.label}</span>
                      {typeof t.count === 'number' && t.count > 0 && (
                        <span className="text-[11px] font-bold text-[#662D91] tabular-nums">
                          ({t.count})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Active Workspace Tab */}
        {activeTab === 'live' && (
          <LiveQuizControlDeck
            competitionId={competition.id}
            onNavigateTab={(tab) => setActiveTab(tab as WorkspaceTab)}
            onCompetitionChanged={onRefreshCompetitions}
          />
        )}

        {activeTab === 'registrations' && (
          <>
            <div className="xl:hidden no-print">
              <PersistentQrCard
                competitionId={competition.id}
                passcode={competition.passcode}
                onOpenModal={() => onOpenQr(competition.id)}
              />
            </div>
            <PendingAndParticipantsPanel
              competitionId={competition.id}
              competitionMode={competition.mode}
              teamSize={competition.teamSize}
              onUpdated={onRefreshCompetitions}
            />
          </>
        )}

        {activeTab === 'questions' && (
          <QuestionStudioPanel
            competitionId={competition.id}
            competitionName={competition.name}
            reviewCompleted={competition.reviewCompleted}
            onUpdated={onRefreshCompetitions}
          />
        )}

        {activeTab === 'candidates' && (
          <CandidateDatabasePanel
            competitionId={competition.id}
            competitionName={competition.name}
            onUpdated={onRefreshCompetitions}
          />
        )}

        {activeTab === 'scoring' && (
          <ScoringSettingsPanel
            competition={competition}
            onUpdated={onRefreshCompetitions}
          />
        )}

        {activeTab === 'results' && (
          <ReportsAndResultsPanel
            competitionId={competition.id}
            onResumed={onRefreshCompetitions}
          />
        )}

        {activeTab === 'history' && (
          <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-[#E2E8E4] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#231F20]">
                  Finalisation Snapshots Archive
                </h3>
                <p className="text-xs text-[#5A6165] mt-0.5">
                  Permanent versioned snapshots saved each time this competition was finalised.
                </p>
              </div>
              {onOpenGlobalHistory && (
                <button
                  type="button"
                  onClick={onOpenGlobalHistory}
                  className="px-3.5 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] whitespace-nowrap"
                >
                  All Competitions History
                </button>
              )}
            </div>

            {historyLoading ? (
              <div className="p-10 text-center text-xs text-[#5A6165]">
                Loading finalisation snapshots…
              </div>
            ) : compSnapshots.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-bold text-[#231F20]">No Finalisation Snapshots Yet</p>
                <p className="text-xs text-[#5A6165] max-w-md mx-auto">
                  When the Quizmaster finalises this competition, an official immutable snapshot will
                  be archived here for inspection and exports.
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E2E8E4]">
                  {compSnapshots.map((s) => (
                    <div key={s.id} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#662D91] tabular-nums">
                          v{s.version}
                        </span>
                        <span className="text-[11px] text-[#5A6165] tabular-nums">
                          {new Date(s.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-[#231F20]">
                        Finalised by <span className="font-semibold">{s.finalisedBy}</span> ·{' '}
                        <span className="capitalize">{s.tieBreakerMethod.replace('_', ' ')}</span>
                      </p>
                      {s.notes && <p className="text-xs text-[#5A6165]">{s.notes}</p>}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            exportReportToExcel({
                              competitionName: competition.name,
                              competitionMode: competition.mode,
                              scoringPolicyLabel: s.isLegacySpeedBonus
                                ? 'Legacy Speed-Bonus Method Snapshot'
                                : 'Scoring: Original Marks Only (Time for Tie-Break)',
                              snapshotVersion: s.version,
                              finalisedAt: s.createdAt,
                              finalisedBy: s.finalisedBy,
                              rankings: s.rankingsJson,
                              teamStandings: s.teamStandingsJson,
                            })
                          }
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#1F9D42] inline-flex items-center gap-1"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>Excel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportReportToCsv({
                              competitionName: competition.name,
                              competitionMode: competition.mode,
                              snapshotVersion: s.version,
                              rankings: s.rankingsJson,
                              teamStandings: s.teamStandingsJson,
                            })
                          }
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportReportToPdf({
                              competitionName: competition.name,
                              competitionMode: competition.mode,
                              scoringPolicyLabel: s.isLegacySpeedBonus
                                ? 'Legacy Speed-Bonus Method Snapshot'
                                : 'Scoring: Original Marks Only (Time for Tie-Break)',
                              snapshotVersion: s.version,
                              finalisedAt: s.createdAt,
                              finalisedBy: s.finalisedBy,
                              rankings: s.rankingsJson,
                              teamStandings: s.teamStandingsJson,
                            })
                          }
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#662D91] inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('results')}
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#231F20]"
                        >
                          Inspect Results
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                      <th className="py-3 px-4">Version</th>
                      <th className="py-3 px-4">Finalised By</th>
                      <th className="py-3 px-4">Tie Policy</th>
                      <th className="py-3 px-4">Notes</th>
                      <th className="py-3 px-4">Date &amp; Time</th>
                      <th className="py-3 px-4 text-right">Exports &amp; Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E4] text-xs">
                    {compSnapshots.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F8FAF9]/60">
                        <td className="py-3.5 px-4 font-bold text-[#662D91] tabular-nums">
                          <span>v{s.version}</span>
                          {s.isLegacySpeedBonus && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Legacy Speed-Bonus
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[#231F20] font-medium">
                          {s.finalisedBy}
                        </td>
                        <td className="py-3.5 px-4 text-[#5A6165] capitalize">
                          {s.tieBreakerMethod.replace('_', ' ')}
                        </td>
                        <td className="py-3.5 px-4 text-[#5A6165]">
                          {s.notes || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-[#5A6165] tabular-nums whitespace-nowrap">
                          {new Date(s.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                exportReportToExcel({
                                  competitionName: competition.name,
                                  competitionMode: competition.mode,
                                  scoringPolicyLabel: s.isLegacySpeedBonus
                                    ? 'Legacy Speed-Bonus Method Snapshot'
                                    : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                  snapshotVersion: s.version,
                                  finalisedAt: s.createdAt,
                                  finalisedBy: s.finalisedBy,
                                  rankings: s.rankingsJson,
                                  teamStandings: s.teamStandingsJson,
                                })
                              }
                              className="p-2 rounded-lg text-[#1F9D42] hover:bg-emerald-50"
                              title="Download Excel"
                            >
                              <FileSpreadsheet className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportReportToCsv({
                                  competitionName: competition.name,
                                  competitionMode: competition.mode,
                                  snapshotVersion: s.version,
                                  rankings: s.rankingsJson,
                                  teamStandings: s.teamStandingsJson,
                                })
                              }
                              className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
                              title="Download CSV"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportReportToPdf({
                                  competitionName: competition.name,
                                  competitionMode: competition.mode,
                                  scoringPolicyLabel: s.isLegacySpeedBonus
                                    ? 'Legacy Speed-Bonus Method Snapshot'
                                    : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                  snapshotVersion: s.version,
                                  finalisedAt: s.createdAt,
                                  finalisedBy: s.finalisedBy,
                                  rankings: s.rankingsJson,
                                  teamStandings: s.teamStandingsJson,
                                })
                              }
                              className="p-2 rounded-lg text-[#662D91] hover:bg-[#662D91]/5"
                              title="Download PDF"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('results')}
                              className="px-2.5 py-1.5 rounded-lg border border-[#E2E8E4] text-[11px] font-medium text-[#231F20] hover:bg-[#F2F5F3]"
                            >
                              Inspect Results
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Always-Visible Right QR Code Rail on Desktop Pending & Participants Page */}
      {activeTab === 'registrations' && (
        <div className="hidden xl:block w-64 shrink-0 sticky top-20 no-print">
          <PersistentQrCard
            competitionId={competition.id}
            passcode={competition.passcode}
            onOpenModal={() => onOpenQr(competition.id)}
          />
        </div>
      )}
    </div>
  );
};
