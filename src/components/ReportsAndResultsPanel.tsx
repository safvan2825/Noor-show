import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  ListChecks,
  Printer,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import {
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
} from '../lib/exports.ts';
import type {
  AnswerEvaluationMethod,
  AnswerEvaluationStatus,
  CompetitionSummary,
  EvaluationAuditEntry,
  RankingEntry,
  ScoringAuditRecord,
  SnapshotRecord,
  TeamStanding,
} from '../types/quiz.ts';

interface QuestionMetaItem {
  id: number;
  orderIndex: number;
  questionType: string;
  questionText: string;
  originalMarks: number;
  timeLimitSec: number;
  isTieBreaker: boolean;
}

interface AnswerLedgerItem {
  id: number;
  registrationId: number;
  participantCode: string;
  questionId: number;
  questionOrder: number;
  questionText: string;
  isTieBreaker: boolean;
  answerJson: unknown;
  isCorrect: boolean;
  elapsedMs: number;
  originalMarks: number;
  totalMarks: number;
  evaluationMethod?: AnswerEvaluationMethod;
  evaluationStatus?: AnswerEvaluationStatus;
  evaluatedBy?: string | null;
  evaluatedByRole?: string | null;
  evaluatedAt?: string | null;
  evaluationNotes?: string;
  evaluationHistory?: EvaluationAuditEntry[];
}

interface ResultsPayload {
  competition: CompetitionSummary;
  questions: QuestionMetaItem[];
  rankings: RankingEntry[];
  teamStandings: TeamStanding[];
  questionAnalytics: Array<{
    questionId: number;
    orderIndex: number;
    questionType: string;
    questionText: string;
    originalMarks: number;
    timeLimitSec: number;
    isTieBreaker: boolean;
    totalResponses: number;
    correctResponses: number;
    autoCorrectCount?: number;
    manualEvaluatedCount?: number;
    pendingEvaluationCount?: number;
    accuracyPercent: number;
    avgElapsedMs: number;
  }>;
  answerLedger: AnswerLedgerItem[];
  snapshots: SnapshotRecord[];
  scoringAuditLogs?: ScoringAuditRecord[];
}

interface ReportsAndResultsPanelProps {
  competitionId: number;
  onResumed?: () => void;
}

export const ReportsAndResultsPanel: React.FC<ReportsAndResultsPanelProps> = ({
  competitionId,
  onResumed,
}) => {
  const [data, setData] = useState<ResultsPayload | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<number | 'live'>('live');
  const [subTab, setSubTab] = useState<
    'rankings' | 'breakdown' | 'teams' | 'questions' | 'ledger'
  >('rankings');
  const [selectedParticipantId, setSelectedParticipantId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);

  const loadResults = async () => {
    setLoading(true);
    try {
      const res = await staffFetch<ResultsPayload>(`/api/competitions/${competitionId}/results`);
      setData(res);
      if (res.rankings.length > 0) {
        setSelectedParticipantId((prev) =>
          prev && res.rankings.some((r) => r.registrationId === prev)
            ? prev
            : res.rankings[0].registrationId,
        );
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load competition results.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedSnapshotId('live');
    setSelectedParticipantId(null);
    loadResults();
  }, [competitionId]);

  if (loading) {
    return (
      <div className="bg-white border border-[#E2E8E4] rounded-2xl p-12 text-center text-xs text-[#5A6165]">
        Compiling official results &amp; analytics…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
        {error || 'Results unavailable.'}
      </div>
    );
  }

  const activeSnapshot =
    selectedSnapshotId === 'live'
      ? null
      : data.snapshots.find((s) => s.id === selectedSnapshotId) || null;

  const activeRankings = activeSnapshot ? activeSnapshot.rankingsJson : data.rankings;
  const activeTeamStandings = activeSnapshot
    ? activeSnapshot.teamStandingsJson
    : data.teamStandings;

  const isLegacySnapshot = Boolean(activeSnapshot?.isLegacySpeedBonus);
  const scoringPolicyLabel = isLegacySnapshot
    ? 'Legacy Speed-Bonus Method Snapshot'
    : 'Scoring: Original Marks Only (Time for Tie-Break)';

  const buildExportPayload = () => ({
    competitionName: data.competition.name,
    competitionMode: data.competition.mode,
    scoringPolicyLabel,
    snapshotVersion: activeSnapshot?.version,
    finalisedAt: activeSnapshot?.createdAt,
    finalisedBy: activeSnapshot?.finalisedBy,
    tieBreakerMethod: activeSnapshot?.tieBreakerMethod,
    rankings: activeRankings,
    teamStandings: activeTeamStandings,
    questionAnalytics: data.questionAnalytics,
    answerLedger: data.answerLedger,
  });

  const handleResumeFinalised = async () => {
    setResuming(true);
    try {
      await staffFetch(`/api/competitions/${competitionId}/live/reopen`, { method: 'POST' });
      await loadResults();
      onResumed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resume competition.');
    } finally {
      setResuming(false);
    }
  };

  const selectedParticipant =
    activeRankings.find((r) => r.registrationId === selectedParticipantId) ||
    activeRankings[0] ||
    null;

  const participantAnswersByQId = new Map<number, AnswerLedgerItem>();
  if (selectedParticipant) {
    for (const a of data.answerLedger) {
      if (a.registrationId === selectedParticipant.registrationId) {
        participantAnswersByQId.set(a.questionId, a);
      }
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Export Suite */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print">
        <div>
          <h3 className="text-base font-bold text-[#231F20]">
            Official Results &amp; Reports · {data.competition.name}
          </h3>
          <p className="text-xs text-[#5A6165] mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>
              {activeSnapshot
                ? `Viewing Finalisation Snapshot v${activeSnapshot.version} · Finalised by ${activeSnapshot.finalisedBy} on ${new Date(activeSnapshot.createdAt).toLocaleString()}`
                : `Viewing Current Standings · ${data.snapshots.length} historical snapshot(s) archived`}
            </span>
            <span aria-hidden="true">·</span>
            <span className={isLegacySnapshot ? 'font-semibold text-amber-700' : 'text-[#1F9D42] font-medium'}>
              {scoringPolicyLabel}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.snapshots.length > 0 && (
            <div className="w-full sm:w-auto min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs">
              <History className="w-3.5 h-3.5 text-[#662D91] shrink-0" />
              <select
                value={selectedSnapshotId}
                onChange={(e) =>
                  setSelectedSnapshotId(
                    e.target.value === 'live' ? 'live' : Number(e.target.value),
                  )
                }
                className="w-full sm:w-auto bg-transparent font-medium text-[#231F20] focus:outline-none text-base sm:text-xs"
              >
                <option value="live">Current / Latest Standings</option>
                {data.snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Snapshot v{s.version} ({new Date(s.createdAt).toLocaleDateString()})
                    {s.isLegacySpeedBonus ? ' · Legacy' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {data.competition.status === 'completed' && (
            <button
              type="button"
              disabled={resuming}
              onClick={handleResumeFinalised}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#662D91] text-white text-xs font-medium hover:bg-[#55247A] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resuming ? 'Resuming…' : 'Resume Competition'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => exportReportToExcel(buildExportPayload())}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#1F9D42] hover:bg-emerald-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => exportReportToCsv(buildExportPayload())}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportReportToPdf(buildExportPayload())}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#231F20] text-white text-xs font-medium hover:bg-[#3A3537] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* NOOR SHOW House Standings Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {activeTeamStandings.map((t, idx) => (
          <div
            key={t.team}
            className="bg-white border border-[#E2E8E4] rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#662D91]">{t.team}</span>
              <span className="text-[#5A6165] tabular-nums">#{idx + 1}</span>
            </div>
            <p className="text-2xl font-bold text-[#231F20] tabular-nums">
              {Number.isInteger(t.totalScore) ? t.totalScore : t.totalScore.toFixed(2)}
            </p>
            <p className="text-[11px] text-[#5A6165] tabular-nums">
              {t.participantsCount} entries · Avg {t.averageScore.toFixed(2)} marks
            </p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-[#F2F5F3] rounded-xl self-start inline-flex overflow-x-auto max-w-full no-print">
        {(
          [
            ['rankings', 'Scoreboard & Rankings'],
            ['breakdown', 'Participant Question Breakdown'],
            ['teams', 'NOOR SHOW Teams'],
            ['questions', 'Question Analytics'],
            ['ledger', 'Full Answer Ledger'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === id
                ? 'bg-white text-[#231F20] shadow-xs'
                : 'text-[#5A6165] hover:text-[#231F20]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Scoreboard & Rankings Table */}
      {subTab === 'rankings' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-[#E2E8E4]">
            {activeRankings.length === 0 ? (
              <p className="py-10 px-4 text-center text-xs text-[#5A6165]">
                No participant scores recorded yet.
              </p>
            ) : (
              activeRankings.map((r) => {
                const incorrect =
                  typeof r.incorrectCount === 'number'
                    ? r.incorrectCount
                    : Math.max(0, r.answeredCount - r.correctCount);
                const unanswered = typeof r.unansweredCount === 'number' ? r.unansweredCount : 0;
                const pct = typeof r.percentage === 'number' ? r.percentage : 0;
                return (
                  <button
                    key={`mob-rank-${r.registrationId}`}
                    type="button"
                    onClick={() => {
                      setSelectedParticipantId(r.registrationId);
                      setSubTab('breakdown');
                    }}
                    className="w-full p-4 text-left hover:bg-[#F8FAF9] space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-bold tabular-nums shrink-0 ${
                            r.rank === 1
                              ? 'text-[#1F9D42]'
                              : r.rank <= 3
                                ? 'text-[#662D91]'
                                : 'text-[#231F20]'
                          }`}
                        >
                          #{r.rank}
                          {r.isTied ? ' (Tied)' : ''}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#662D91]/10 font-bold text-[#662D91] tabular-nums shrink-0">
                          {r.participantCode}
                        </span>
                        <span className="font-medium text-[#662D91] truncate">
                          {r.teams.join(' · ')}
                        </span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-sm font-bold text-[#231F20]">
                          {Number.isInteger(r.totalScore) ? r.totalScore : r.totalScore.toFixed(2)} pts
                        </p>
                        <p className="text-[11px] text-[#5A6165]">{pct.toFixed(1)}%</p>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      {r.members.map((m, i) => (
                        <div key={i}>
                          <span className="font-medium text-[#231F20]">{m.candidateName}</span>{' '}
                          <span className="text-[#5A6165] tabular-nums">({m.admissionNumber})</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-[#E2E8E4]/70 tabular-nums">
                      <div className="flex items-center gap-3">
                        <span className="text-[#1F9D42] font-medium">{r.correctCount} Correct</span>
                        <span className="text-red-600">{incorrect} Wrong</span>
                        <span className="text-[#5A6165]">{unanswered} Unans.</span>
                      </div>
                      <span className="text-[#5A6165]">
                        Time: {(r.totalElapsedMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                  <th className="py-3 px-3">Rank</th>
                  <th className="py-3 px-3">Code</th>
                  <th className="py-3 px-3">Candidate / Team Members</th>
                  <th className="py-3 px-3">Team</th>
                  <th className="py-3 px-3 text-right">Correct</th>
                  <th className="py-3 px-3 text-right">Incorrect</th>
                  <th className="py-3 px-3 text-right">Unans.</th>
                  <th className="py-3 px-3 text-right">Total Marks</th>
                  <th className="py-3 px-3 text-right">%</th>
                  <th className="py-3 px-3 text-right">Answer Time (Tie-Break)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] text-xs">
                {activeRankings.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-[#5A6165]">
                      No participant scores recorded yet.
                    </td>
                  </tr>
                )}
                {activeRankings.map((r) => {
                  const incorrect =
                    typeof r.incorrectCount === 'number'
                      ? r.incorrectCount
                      : Math.max(0, r.answeredCount - r.correctCount);
                  const unanswered = typeof r.unansweredCount === 'number' ? r.unansweredCount : 0;
                  const pct = typeof r.percentage === 'number' ? r.percentage : 0;
                  return (
                    <tr
                      key={r.registrationId}
                      onClick={() => {
                        setSelectedParticipantId(r.registrationId);
                        setSubTab('breakdown');
                      }}
                      className="hover:bg-[#F8FAF9] cursor-pointer"
                      title="Click to view question-by-question breakdown"
                    >
                      <td className="py-3.5 px-3 font-bold tabular-nums">
                        <span
                          className={
                            r.rank === 1
                              ? 'text-[#1F9D42]'
                              : r.rank <= 3
                                ? 'text-[#662D91]'
                                : 'text-[#231F20]'
                          }
                        >
                          #{r.rank}
                          {r.isTied ? ' (Tied)' : ''}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-bold text-[#662D91]">
                        {r.participantCode}
                      </td>
                      <td className="py-3.5 px-3">
                        {r.members.map((m, i) => (
                          <div key={i}>
                            <span className="font-medium text-[#231F20]">{m.candidateName}</span>{' '}
                            <span className="text-[#5A6165] tabular-nums">
                              ({m.admissionNumber})
                            </span>
                          </div>
                        ))}
                      </td>
                      <td className="py-3.5 px-3 font-medium text-[#662D91]">
                        {r.teams.join(' · ')}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#1F9D42] font-medium">
                        {r.correctCount}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-red-600">
                        {incorrect}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#5A6165]">
                        {unanswered}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-bold text-[#231F20]">
                        {Number.isInteger(r.totalScore) ? r.totalScore : r.totalScore.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#231F20]">
                        {pct.toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#5A6165]">
                        {(r.totalElapsedMs / 1000).toFixed(2)}s
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {activeRankings.length > 0 && (
            <div className="px-4 py-2.5 bg-[#F8FAF9] border-t border-[#E2E8E4] text-[11px] text-[#5A6165] no-print">
              <span className="hidden md:inline">Click any participant row to inspect their complete question-by-question score breakdown.</span>
              <span className="md:hidden">Tap any participant card to inspect their question-by-question breakdown.</span>
            </div>
          )}
        </div>
      )}

      {/* Participant Question-by-Question Breakdown */}
      {subTab === 'breakdown' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#231F20]">
              <ListChecks className="w-4 h-4 text-[#1F9D42]" />
              <span>Question-by-Question Score Breakdown</span>
            </div>

            {activeRankings.length > 0 && (
              <select
                value={selectedParticipant?.registrationId || ''}
                onChange={(e) => setSelectedParticipantId(Number(e.target.value))}
                className="w-full sm:w-auto max-w-full min-h-[42px] px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-xl bg-white font-medium text-[#231F20]"
              >
                {activeRankings.map((r) => (
                  <option key={r.registrationId} value={r.registrationId}>
                    Code {r.participantCode} —{' '}
                    {r.members.map((m) => m.candidateName).join(', ')} (Total{' '}
                    {r.totalScore.toFixed(2)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {!selectedParticipant ? (
            <div className="p-10 text-center text-xs text-[#5A6165]">
              No approved participants available yet.
            </div>
          ) : (
            <div>
              <div className="px-4 py-3 bg-[#F8FAF9] border-b border-[#E2E8E4] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                <span>
                  <strong className="text-[#662D91]">Code {selectedParticipant.participantCode}</strong>{' '}
                  · {selectedParticipant.teams.join(' · ')}
                </span>
                <span className="font-bold text-[#231F20]">
                  Total Marks:{' '}
                  {Number.isInteger(selectedParticipant.totalScore)
                    ? selectedParticipant.totalScore
                    : selectedParticipant.totalScore.toFixed(2)}{' '}
                  ({(selectedParticipant.percentage ?? 0).toFixed(1)}%)
                </span>
                <span className="text-[#5A6165]">
                  Total Answer Time (Tie-Break):{' '}
                  {(selectedParticipant.totalElapsedMs / 1000).toFixed(2)}s
                </span>
              </div>

              {/* Mobile Breakdown Cards (< md) */}
              <div className="md:hidden divide-y divide-[#E2E8E4] text-xs">
                {data.questions.map((q) => {
                  const ans = participantAnswersByQId.get(q.id);
                  const answered = Boolean(ans);
                  const evalStatus =
                    ans?.evaluationStatus || (ans?.isCorrect ? 'auto_correct' : 'auto_incorrect');
                  const evalMethod = ans?.evaluationMethod || 'automatic';
                  return (
                    <div key={`mob-bk-${q.id}`} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#662D91] tabular-nums">
                          {q.isTieBreaker ? `TB${q.orderIndex}` : `Q${q.orderIndex}`}
                        </span>
                        <span className="font-bold text-[#231F20] tabular-nums">
                          {answered
                            ? Number.isInteger(ans!.totalMarks)
                              ? ans!.totalMarks
                              : ans!.totalMarks.toFixed(2)
                            : '0'}{' '}
                          /{' '}
                          {Number.isInteger(q.originalMarks)
                            ? q.originalMarks
                            : q.originalMarks.toFixed(1)}{' '}
                          marks
                        </span>
                      </div>
                      <p className="font-medium text-[#231F20]">{q.questionText}</p>
                      <div className="p-2.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] text-[#231F20] break-words">
                        <span className="text-[11px] text-[#5A6165]">Answer: </span>
                        {answered
                          ? typeof ans!.answerJson === 'string'
                            ? ans!.answerJson
                            : JSON.stringify(ans!.answerJson)
                          : '—'}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium">
                          {!answered ? (
                            <span className="text-[#5A6165]">Unanswered</span>
                          ) : evalStatus === 'auto_correct' ? (
                            <span className="text-[#1F9D42]">Auto Correct</span>
                          ) : evalStatus === 'manual_full' ? (
                            <span className="text-[#1F9D42]">Manual Full</span>
                          ) : evalStatus === 'manual_partial' ? (
                            <span className="text-sky-700">Partially Correct</span>
                          ) : evalStatus === 'pending_manual' ? (
                            <span className="text-amber-700">Pending Review</span>
                          ) : evalStatus === 'manual_rejected' ? (
                            <span className="text-red-600">Rejected</span>
                          ) : (
                            <span className="text-red-600">Incorrect</span>
                          )}
                          {answered && (
                            <span className="text-[#5A6165] ml-1.5">
                              ({evalMethod === 'manual' ? 'Manual' : 'Automatic'})
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-[#5A6165]">
                          {answered ? `${(ans!.elapsedMs / 1000).toFixed(2)}s` : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Breakdown Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                      <th className="py-3 px-3">Q#</th>
                      <th className="py-3 px-3">Question</th>
                      <th className="py-3 px-3 text-right">Original Marks</th>
                      <th className="py-3 px-3">Submitted Answer</th>
                      <th className="py-3 px-3">Evaluation Method</th>
                      <th className="py-3 px-3">Evaluation Status</th>
                      <th className="py-3 px-3 text-right">Awarded Marks</th>
                      <th className="py-3 px-3 text-right">Response Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E4] text-xs">
                    {data.questions.map((q) => {
                      const ans = participantAnswersByQId.get(q.id);
                      const answered = Boolean(ans);
                      const evalStatus = ans?.evaluationStatus || (ans?.isCorrect ? 'auto_correct' : 'auto_incorrect');
                      const evalMethod = ans?.evaluationMethod || 'automatic';
                      return (
                        <tr key={q.id}>
                          <td className="py-3 px-3 font-bold tabular-nums">
                            {q.isTieBreaker ? `TB${q.orderIndex}` : `Q${q.orderIndex}`}
                          </td>
                          <td className="py-3 px-3 max-w-xs truncate text-[#231F20]">
                            {q.questionText}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                            {Number.isInteger(q.originalMarks)
                              ? q.originalMarks
                              : q.originalMarks.toFixed(1)}
                          </td>
                          <td className="py-3 px-3 max-w-[160px] truncate text-[#231F20]">
                            {answered
                              ? typeof ans!.answerJson === 'string'
                                ? ans!.answerJson
                                : JSON.stringify(ans!.answerJson)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-[#5A6165]">
                            {!answered ? '—' : evalMethod === 'manual' ? 'Manual' : 'Automatic'}
                          </td>
                          <td className="py-3 px-3 font-medium">
                            {!answered ? (
                              <span className="text-[#5A6165]">Unanswered</span>
                            ) : evalStatus === 'auto_correct' ? (
                              <span className="text-[#1F9D42]">Auto Correct</span>
                            ) : evalStatus === 'manual_full' ? (
                              <span className="text-[#1F9D42]">Manual Full</span>
                            ) : evalStatus === 'manual_partial' ? (
                              <span className="text-sky-700">Partially Correct</span>
                            ) : evalStatus === 'pending_manual' ? (
                              <span className="text-amber-700">Pending Review</span>
                            ) : evalStatus === 'manual_rejected' ? (
                              <span className="text-red-600">Rejected</span>
                            ) : (
                              <span className="text-red-600">Incorrect</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-bold text-[#231F20]">
                            {answered
                              ? Number.isInteger(ans!.totalMarks)
                                ? ans!.totalMarks
                                : ans!.totalMarks.toFixed(2)
                              : '0'}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                            {answered ? `${(ans!.elapsedMs / 1000).toFixed(2)}s` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'teams' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8E4] flex items-center gap-2 text-xs font-bold text-[#231F20]">
            <Trophy className="w-4 h-4 text-[#1F9D42]" />
            <span>NOOR SHOW Official Teams Comparison</span>
          </div>

          {/* Mobile Team Cards (< md) */}
          <div className="md:hidden divide-y divide-[#E2E8E4] text-xs">
            {activeTeamStandings.map((t, i) => (
              <div key={`mob-team-${t.team}`} className="p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-[#5A6165]">#{i + 1}</span>
                    <span className="font-bold text-[#662D91] text-sm">{t.team}</span>
                  </div>
                  <p className="text-[11px] text-[#5A6165] tabular-nums">
                    {t.participantsCount} entries · Avg {t.averageScore.toFixed(2)}
                  </p>
                </div>
                <p className="text-base font-bold tabular-nums text-[#231F20]">
                  {Number.isInteger(t.totalScore) ? t.totalScore : t.totalScore.toFixed(2)} pts
                </p>
              </div>
            ))}
          </div>

          {/* Desktop Team Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                  <th className="py-3 px-4">Position</th>
                  <th className="py-3 px-4">NOOR SHOW Team</th>
                  <th className="py-3 px-4 text-right">Participants</th>
                  <th className="py-3 px-4 text-right">Total Marks</th>
                  <th className="py-3 px-4 text-right">Average per Entry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] text-xs">
                {activeTeamStandings.map((t, i) => (
                  <tr key={t.team}>
                    <td className="py-3.5 px-4 font-bold tabular-nums">#{i + 1}</td>
                    <td className="py-3.5 px-4 font-bold text-[#662D91]">{t.team}</td>
                    <td className="py-3.5 px-4 text-right tabular-nums">{t.participantsCount}</td>
                    <td className="py-3.5 px-4 text-right tabular-nums font-bold text-[#231F20]">
                      {Number.isInteger(t.totalScore) ? t.totalScore : t.totalScore.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-[#5A6165]">
                      {t.averageScore.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'questions' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8E4] flex items-center gap-2 text-xs font-bold text-[#231F20]">
            <BarChart3 className="w-4 h-4 text-[#662D91]" />
            <span>Question-by-Question Performance Analytics</span>
          </div>

          {/* Mobile Question Analytics Cards (< md) */}
          <div className="md:hidden divide-y divide-[#E2E8E4] text-xs">
            {data.questionAnalytics.map((q) => (
              <div key={`mob-qa-${q.questionId}`} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-[#231F20]">
                      {q.isTieBreaker ? `TB${q.orderIndex}` : `Q${q.orderIndex}`}
                    </span>
                    <span className="text-[#662D91] font-medium">{q.questionType}</span>
                  </div>
                  <span className="font-bold tabular-nums text-[#1F9D42]">
                    {q.accuracyPercent}% accuracy
                  </span>
                </div>
                <p className="text-[#231F20] font-medium">{q.questionText}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6165] tabular-nums">
                  <span>
                    {q.correctResponses}/{q.totalResponses} correct · {q.originalMarks.toFixed(1)} marks
                  </span>
                  <span>Avg {(q.avgElapsedMs / 1000).toFixed(2)}s</span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Question Analytics Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                  <th className="py-3 px-4">Q#</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4">Question</th>
                  <th className="py-3 px-4 text-right">Original Marks</th>
                  <th className="py-3 px-4 text-right">Responses</th>
                  <th className="py-3 px-4 text-right">Correct</th>
                  <th className="py-3 px-4 text-right">Accuracy</th>
                  <th className="py-3 px-4 text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] text-xs">
                {data.questionAnalytics.map((q) => (
                  <tr key={q.questionId}>
                    <td className="py-3 px-4 font-bold tabular-nums">
                      {q.isTieBreaker ? `TB${q.orderIndex}` : `Q${q.orderIndex}`}
                    </td>
                    <td className="py-3 px-4 text-[#662D91] font-medium">{q.questionType}</td>
                    <td className="py-3 px-4 text-[#231F20] max-w-md truncate">{q.questionText}</td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {q.originalMarks.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{q.totalResponses}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#1F9D42] font-medium">
                      {q.correctResponses}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold">
                      {q.accuracyPercent}%
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#5A6165]">
                      {(q.avgElapsedMs / 1000).toFixed(2)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'ledger' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          {/* Mobile Answer Ledger Cards (< md) */}
          <div className="md:hidden divide-y divide-[#E2E8E4] text-xs">
            {data.answerLedger.length === 0 ? (
              <p className="py-10 px-4 text-center text-[#5A6165]">
                No answer submissions logged yet.
              </p>
            ) : (
              data.answerLedger.map((a) => {
                const evalStatus =
                  a.evaluationStatus || (a.isCorrect ? 'auto_correct' : 'auto_incorrect');
                const evalMethod = a.evaluationMethod || 'automatic';
                return (
                  <div key={`mob-led-${a.id}`} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-[#662D91]/10 font-bold text-[#662D91] tabular-nums">
                          {a.participantCode}
                        </span>
                        <span className="font-bold tabular-nums text-[#231F20]">
                          Q{a.questionOrder}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-[#231F20]">
                        {Number.isInteger(a.totalMarks)
                          ? a.totalMarks
                          : a.totalMarks.toFixed(2)}{' '}
                        /{' '}
                        {Number.isInteger(a.originalMarks)
                          ? a.originalMarks
                          : a.originalMarks.toFixed(1)}{' '}
                        pts
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] break-words">
                      {typeof a.answerJson === 'string'
                        ? a.answerJson
                        : JSON.stringify(a.answerJson)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium">
                        {evalStatus === 'auto_correct' ? (
                          <span className="text-[#1F9D42]">Auto Correct</span>
                        ) : evalStatus === 'manual_full' ? (
                          <span className="text-[#1F9D42]">Manual Full</span>
                        ) : evalStatus === 'manual_partial' ? (
                          <span className="text-sky-700">Partially Correct</span>
                        ) : evalStatus === 'pending_manual' ? (
                          <span className="text-amber-700">Pending Review</span>
                        ) : evalStatus === 'manual_rejected' ? (
                          <span className="text-red-600">Rejected</span>
                        ) : (
                          <span className="text-red-600">Incorrect</span>
                        )}
                        <span className="text-[#5A6165] ml-1.5">
                          ({evalMethod === 'manual' ? 'Manual' : 'Automatic'})
                        </span>
                      </span>
                      <span className="tabular-nums text-[#5A6165]">
                        {(a.elapsedMs / 1000).toFixed(2)}s
                        {a.evaluatedBy ? ` · ${a.evaluatedBy}` : ''}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Answer Ledger Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                  <th className="py-3 px-3">Code</th>
                  <th className="py-3 px-3">Q#</th>
                  <th className="py-3 px-3">Submitted Answer</th>
                  <th className="py-3 px-3">Evaluation Method</th>
                  <th className="py-3 px-3">Evaluation Status</th>
                  <th className="py-3 px-3 text-right">Response Time</th>
                  <th className="py-3 px-3 text-right">Original Marks</th>
                  <th className="py-3 px-3 text-right">Awarded Marks</th>
                  <th className="py-3 px-3">Evaluator &amp; History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] text-xs">
                {data.answerLedger.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-[#5A6165]">
                      No answer submissions logged yet.
                    </td>
                  </tr>
                )}
                {data.answerLedger.map((a) => {
                  const evalStatus = a.evaluationStatus || (a.isCorrect ? 'auto_correct' : 'auto_incorrect');
                  const evalMethod = a.evaluationMethod || 'automatic';
                  const historyCount = a.evaluationHistory?.length || 0;
                  return (
                    <tr key={a.id}>
                      <td className="py-3 px-3 font-bold text-[#662D91]">{a.participantCode}</td>
                      <td className="py-3 px-3 tabular-nums">Q{a.questionOrder}</td>
                      <td className="py-3 px-3 max-w-xs truncate">
                        {typeof a.answerJson === 'string'
                          ? a.answerJson
                          : JSON.stringify(a.answerJson)}
                      </td>
                      <td className="py-3 px-3 text-[#5A6165]">
                        {evalMethod === 'manual' ? 'Manual' : 'Automatic'}
                      </td>
                      <td className="py-3 px-3 font-medium whitespace-nowrap">
                        {evalStatus === 'auto_correct' ? (
                          <span className="text-[#1F9D42]">Auto Correct</span>
                        ) : evalStatus === 'manual_full' ? (
                          <span className="text-[#1F9D42]">Manual Full</span>
                        ) : evalStatus === 'manual_partial' ? (
                          <span className="text-sky-700">Partially Correct</span>
                        ) : evalStatus === 'pending_manual' ? (
                          <span className="text-amber-700">Pending Review</span>
                        ) : evalStatus === 'manual_rejected' ? (
                          <span className="text-red-600">Rejected</span>
                        ) : (
                          <span className="text-red-600">Incorrect</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                        {(a.elapsedMs / 1000).toFixed(2)}s
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                        {Number.isInteger(a.originalMarks)
                          ? a.originalMarks
                          : a.originalMarks.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold">
                        {Number.isInteger(a.totalMarks)
                          ? a.totalMarks
                          : a.totalMarks.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-[#5A6165]">
                        {a.evaluatedBy ? (
                          <div>
                            <span className="font-medium text-[#231F20]">{a.evaluatedBy}</span>
                            {a.evaluatedAt && (
                              <span className="block text-[10px]">
                                {new Date(a.evaluatedAt).toLocaleString()}
                              </span>
                            )}
                            {a.evaluationNotes && (
                              <span className="block italic truncate max-w-[180px]" title={a.evaluationNotes}>
                                &ldquo;{a.evaluationNotes}&rdquo;
                              </span>
                            )}
                            {historyCount > 1 && (
                              <span className="text-[#662D91] font-medium">
                                {historyCount} evaluation edits
                              </span>
                            )}
                          </div>
                        ) : (
                          <span>System</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scoring Audit Log Summary if present */}
      {data.scoringAuditLogs && data.scoringAuditLogs.length > 0 && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#231F20]">
            <History className="w-3.5 h-3.5 text-[#662D91]" />
            <span>Scoring Configuration Audit Records ({data.scoringAuditLogs.length})</span>
          </div>
          <div className="divide-y divide-[#E2E8E4] text-xs">
            {data.scoringAuditLogs.map((log) => (
              <div
                key={log.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-medium text-[#231F20]">{log.changedByName}</span>{' '}
                  <span className="text-[#5A6165]">({log.changedByRole})</span> ·{' '}
                  <span className="text-[#231F20]">{log.reason}</span>
                </div>
                <div className="text-[11px] text-[#5A6165] tabular-nums">
                  {log.recalculatedExistingScores
                    ? `Recalculated ${log.affectedAnswersCount} answer(s)`
                    : 'Previous scores preserved'}{' '}
                  · {new Date(log.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
