import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Eye,
  Flag,
  Minimize2,
  Play,
  ShieldAlert,
  Square,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { NoorLogoLockup } from './NoorBrand.tsx';
import { LiveQuestionDisplay, formatCandidateAnswerText } from './LiveQuestionDisplay.tsx';
import { ManualEvaluationPanel } from './ManualEvaluationPanel.tsx';
import type {
  CompetitionSummary,
  IntegrityIncidentRecord,
  LiveAnswerRecord,
  LiveSessionState,
  QuestionRecord,
  RankingEntry,
  RegistrationRecord,
} from '../types/quiz.ts';

interface QuizmasterLiveControlRoomProps {
  competition: CompetitionSummary;
  session: LiveSessionState;
  questions: QuestionRecord[];
  participants: RegistrationRecord[];
  answers: LiveAnswerRecord[];
  incidents: IntegrityIncidentRecord[];
  rankings: RankingEntry[];
  remainingMs: number;
  wsConnected: boolean;
  busyAction: string | null;
  error: string | null;
  onStartTimer: () => Promise<void>;
  onStopTimer: () => Promise<void>;
  onRevealAnswer: () => Promise<void>;
  onNextQuestion: (nextQuestionId: number) => Promise<void>;
  onEvaluateAnswer: (
    answerId: number,
    payload: {
      decision: 'full' | 'partial' | 'reject';
      awardedMarks?: number;
      notes?: string;
    },
  ) => Promise<boolean>;
  onResolveIncident: (incidentId: number, action: 'allow' | 'keep_locked') => Promise<void>;
  onOpenFinalise: () => void;
  onOpenTieBreaker: () => void;
  onTogglePresentationMode: (nextMode: 'SCOREBOARD' | 'QUESTION') => Promise<void>;
  onExitControlRoom: () => void;
}

function compareParticipantCodes(a: string | null, b: string | null): number {
  const codeA = (a || '').trim();
  const codeB = (b || '').trim();
  return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
}

export const QuizmasterLiveControlRoom: React.FC<QuizmasterLiveControlRoomProps> = ({
  competition,
  session,
  questions,
  participants,
  answers,
  incidents,
  rankings,
  remainingMs,
  wsConnected,
  busyAction,
  error,
  onStartTimer,
  onStopTimer,
  onRevealAnswer,
  onNextQuestion,
  onEvaluateAnswer,
  onResolveIncident,
  onOpenFinalise,
  onOpenTieBreaker,
  onTogglePresentationMode,
  onExitControlRoom,
}) => {
  const scoreboardOpen = session.presentationMode === 'SCOREBOARD';
  const [manualEvalOpen, setManualEvalOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'stage' | 'responses'>('stage');

  const regularQuestions = useMemo(
    () => questions.filter((q) => !q.isTieBreaker && q.isReviewed),
    [questions],
  );
  const unreviewedRegularCount = useMemo(
    () => questions.filter((q) => !q.isTieBreaker && !q.isReviewed).length,
    [questions],
  );

  const currentQuestion = session.currentQuestion;
  useEffect(() => {
    setManualEvalOpen(false);
  }, [currentQuestion?.id]);

  const isTypedQuestion = Boolean(
    currentQuestion &&
      (currentQuestion.questionType === 'fill_blank' ||
        currentQuestion.questionType === 'one_word' ||
        ((currentQuestion.questionType === 'image_based' ||
          currentQuestion.questionType === 'audio_based') &&
          currentQuestion.contentJson?.responseSubtype === 'one_word')),
  );
  const questionNumber = useMemo(() => {
    if (session.questionNumber && session.questionNumber > 0) return session.questionNumber;
    if (!currentQuestion) return 0;
    const idx = regularQuestions.findIndex((q) => q.id === currentQuestion.id);
    return idx >= 0 ? idx + 1 : questions.findIndex((q) => q.id === currentQuestion.id) + 1;
  }, [session.questionNumber, currentQuestion, regularQuestions, questions]);

  const totalQuestions = session.totalQuestions || regularQuestions.length;

  const nextRegularQuestion = useMemo(() => {
    if (!currentQuestion) return regularQuestions[0] || null;
    if (currentQuestion.isTieBreaker) return null;
    const idx = regularQuestions.findIndex((q) => q.id === currentQuestion.id);
    if (idx >= 0 && idx + 1 < regularQuestions.length) {
      return regularQuestions[idx + 1];
    }
    return null;
  }, [currentQuestion, regularQuestions]);

  // All registered (approved) participants sorted strictly in ascending participant-code order (A, B, C, D...)
  const sortedParticipants = useMemo(() => {
    return [...participants].sort((a, b) =>
      compareParticipantCodes(a.participantCode, b.participantCode),
    );
  }, [participants]);

  // Eligible participants for current question (supports tie-breaker filtering)
  const eligibleParticipantIds = useMemo(() => {
    if (session.tieBreakerParticipantIds && session.tieBreakerParticipantIds.length > 0) {
      return new Set(session.tieBreakerParticipantIds);
    }
    return null;
  }, [session.tieBreakerParticipantIds]);

  const displayedParticipants = useMemo(() => {
    if (!eligibleParticipantIds) return sortedParticipants;
    return sortedParticipants.filter((p) => eligibleParticipantIds.has(p.id));
  }, [sortedParticipants, eligibleParticipantIds]);

  const currentAnswers = useMemo(() => {
    if (!currentQuestion) return [];
    return answers.filter((a) => a.questionId === currentQuestion.id);
  }, [answers, currentQuestion]);

  const answeredRegIds = useMemo(
    () => new Set(currentAnswers.map((a) => a.registrationId)),
    [currentAnswers],
  );

  const answerByRegId = useMemo(() => {
    const map = new Map<number, LiveAnswerRecord>();
    for (const a of currentAnswers) {
      map.set(a.registrationId, a);
    }
    return map;
  }, [currentAnswers]);

  const eligibleCount = displayedParticipants.length;
  const answeredCount = displayedParticipants.filter((p) => answeredRegIds.has(p.id)).length;
  const allAnswered =
    Boolean(session.allParticipantsAnswered) ||
    (eligibleCount > 0 && answeredCount >= eligibleCount);

  const pendingIncidents = useMemo(
    () => incidents.filter((inc) => inc.status === 'pending'),
    [incidents],
  );

  // Scoreboard rows strictly in ascending participant-code order (A, B, C, D...), NOT rank order
  // Shows only Participant Code & Total Marks
  const scoreboardRows = useMemo(() => {
    if (Array.isArray(session.tvScoreboard) && session.tvScoreboard.length > 0) {
      return session.tvScoreboard;
    }
    const rankByRegId = new Map(rankings.map((r) => [r.registrationId, r]));
    return sortedParticipants.map((p) => {
      const r = rankByRegId.get(p.id);
      return {
        registrationId: p.id,
        participantCode: p.participantCode || '—',
        totalMarks: r?.totalScore ?? 0,
      };
    });
  }, [session.tvScoreboard, sortedParticipants, rankings]);

  const phase = session.phase;
  const pendingEvaluationCount = currentQuestion
    ? currentAnswers.filter((a) => a.evaluationStatus === 'pending_manual').length
    : 0;
  const isTimerRunning = phase === 'question_open' || phase === 'paused';
  const canStartTimer = phase === 'question_ready' && busyAction === null;
  const canStopTimer = isTimerRunning && busyAction === null;
  const canShowAnswer = phase === 'question_closed' && busyAction === null;
  const canNextQuestion =
    phase === 'answer_revealed' &&
    Boolean(nextRegularQuestion) &&
    pendingEvaluationCount === 0 &&
    busyAction === null;
  const isLastRegularQuestionRevealed = Boolean(
    session.questionsCompleted ||
      (currentQuestion &&
        !currentQuestion.isTieBreaker &&
        phase === 'answer_revealed' &&
        !nextRegularQuestion),
  );

  return (
    <div
      className="fixed inset-0 z-50 w-full h-dvh bg-[#F8FAF9] flex flex-col lg:flex-row overflow-hidden"
      role="region"
      aria-label="Quizmaster Live Control Room"
    >
      {/* LEFT SECTION — 80% OF DESKTOP SCREEN WIDTH: Candidate-Mirrored Question Display */}
      <div className="w-full lg:w-[80%] flex-1 lg:flex-none min-h-0 lg:h-full overflow-y-auto flex flex-col">
        {/* Minimal Official Header */}
        <header className="bg-white border-b border-[#E2E8E4] px-3 sm:px-5 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <NoorLogoLockup compact />
            <span className="hidden sm:inline text-[#CBD5CE]" aria-hidden="true">
              |
            </span>
            <div className="min-w-0 flex items-center gap-1.5 sm:gap-2 text-xs">
              <span className="font-bold text-[#231F20] truncate">{competition.name}</span>
              <span aria-hidden="true" className="hidden md:inline text-[#CBD5CE]">
                ·
              </span>
              <span className="hidden md:inline text-[#5A6165] whitespace-nowrap">
                Live Control Room
              </span>
              <span aria-hidden="true" className="text-[#CBD5CE]">
                ·
              </span>
              <span
                className={`font-medium whitespace-nowrap ${
                  wsConnected ? 'text-[#1F9D42]' : 'text-[#F58220]'
                }`}
              >
                {wsConnected ? 'Synced' : 'Reconnecting…'}
              </span>
              {isLastRegularQuestionRevealed && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-[#CBD5CE]">
                    ·
                  </span>
                  <span className="hidden sm:inline px-2 py-0.5 rounded bg-[#662D91]/10 text-[#662D91] font-bold uppercase tracking-wider whitespace-nowrap">
                    QUESTIONS COMPLETED
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {currentQuestion && (isTypedQuestion || currentAnswers.some((a) => a.evaluationStatus === 'pending_manual')) && (
              <button
                type="button"
                onClick={() => {
                  setMobilePane('stage');
                  setManualEvalOpen((v) => !v);
                }}
                className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  manualEvalOpen
                    ? 'bg-[#231F20] border-[#231F20] text-white'
                    : pendingEvaluationCount > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                      : 'bg-white border-[#E2E8E4] text-[#662D91] hover:bg-[#F2F5F3]'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {manualEvalOpen
                    ? 'Question View'
                    : pendingEvaluationCount > 0
                      ? `Manual Evaluation (${pendingEvaluationCount} Pending)`
                      : 'Manual Evaluation'}
                </span>
                <span className="sm:hidden">
                  {manualEvalOpen
                    ? 'Question'
                    : pendingEvaluationCount > 0
                      ? `Eval (${pendingEvaluationCount})`
                      : 'Evaluate'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitControlRoom}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#E2E8E4] bg-white text-xs font-medium text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exit Full Screen</span>
              <span className="sm:hidden">Exit</span>
            </button>
          </div>
        </header>

        {/* Mobile & Tablet (< lg) Compact Pane Switcher */}
        <div className="lg:hidden bg-white border-b border-[#E2E8E4] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 bg-[#F2F5F3] p-1 rounded-xl w-full sm:w-auto sm:min-w-[280px]">
            <button
              type="button"
              onClick={() => setMobilePane('stage')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors ${
                mobilePane === 'stage'
                  ? 'bg-white text-[#231F20] shadow-xs'
                  : 'text-[#5A6165]'
              }`}
            >
              Question Stage
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('responses')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors tabular-nums ${
                mobilePane === 'responses'
                  ? 'bg-white text-[#231F20] shadow-xs'
                  : 'text-[#5A6165]'
              }`}
            >
              Responses ({answeredCount}/{eligibleCount})
            </button>
          </div>

          {pendingIncidents.length > 0 && mobilePane !== 'responses' && (
            <button
              type="button"
              onClick={() => setMobilePane('responses')}
              className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-[11px] font-bold text-red-700 whitespace-nowrap shrink-0"
            >
              {pendingIncidents.length} Locked
            </button>
          )}
        </div>

        {/* Main 80% Stage: Manual Evaluation OR Scoreboard OR Question Display */}
        <main
          className={`flex-1 w-full max-w-5xl mx-auto px-4 sm:px-5 lg:px-8 py-4 sm:py-6 space-y-5 ${
            mobilePane === 'responses' ? 'hidden lg:block' : 'block'
          }`}
        >
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {manualEvalOpen && currentQuestion ? (
            <ManualEvaluationPanel
              question={currentQuestion}
              questionNumber={questionNumber}
              answers={currentAnswers}
              summary={session.manualEvaluationSummary || null}
              phase={phase}
              allowDecimalMarks={competition.allowDecimalMarks ?? true}
              onEvaluate={onEvaluateAnswer}
              onClose={() => setManualEvalOpen(false)}
            />
          ) : scoreboardOpen ? (
            <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden shadow-xs">
              <div className="px-6 py-5 border-b border-[#E2E8E4] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#662D91] font-bold">
                    <Trophy className="w-4 h-4 text-[#F58220]" />
                    <span>Quizmaster Scoreboard View</span>
                    <span aria-hidden="true" className="text-[#CBD5CE]">
                      ·
                    </span>
                    <span className="text-[#5A6165] font-medium tabular-nums">
                      {currentQuestion
                        ? `Q${questionNumber}/${totalQuestions} · ${(remainingMs / 1000).toFixed(1)}s`
                        : 'Live Session Active'}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-[#231F20] mt-1">
                    {competition.name} — Total Marks
                  </h2>
                  <p className="text-xs text-[#5A6165] mt-0.5">
                    Ordered by participant code (ascending). Synchronised across Live Control Room &amp;
                    TV Display; hidden from candidate devices.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => onTogglePresentationMode('QUESTION')}
                  className="px-4 py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] disabled:opacity-45 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Return to Question</span>
                </button>
              </div>

              <div className="p-6">
                {scoreboardRows.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#5A6165]">
                    No registered participants found.
                  </p>
                ) : (
                  <div className="border border-[#E2E8E4] rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#F8FAF9] border-b border-[#E2E8E4] text-xs font-semibold text-[#5A6165]">
                        <tr>
                          <th className="py-3.5 px-6">Participant Code</th>
                          <th className="py-3.5 px-6 text-right">Total Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8E4]">
                        {scoreboardRows.map((row) => (
                          <tr key={row.registrationId} className="hover:bg-[#F8FAF9]/60">
                            <td className="py-4 px-6 text-lg font-bold text-[#662D91] tabular-nums">
                              {row.participantCode}
                            </td>
                            <td className="py-4 px-6 text-right text-xl font-bold text-[#1F9D42] tabular-nums">
                              {Number.isInteger(row.totalMarks)
                                ? row.totalMarks
                                : row.totalMarks.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="space-y-4">
              {isLastRegularQuestionRevealed && (
                <div className="bg-emerald-50 border border-[#1F9D42] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#1F9D42] tracking-tight">
                      ALL QUESTIONS COMPLETED!
                    </p>
                    <p className="text-xs text-[#231F20] mt-0.5">
                      There are no remaining questions in this competition. You have reached the end
                      of the approved question set.
                    </p>
                    {unreviewedRegularCount > 0 && (
                      <p className="text-[11px] text-[#662D91] font-medium mt-1">
                        {unreviewedRegularCount} newly added question(s) are pending review in
                        Questions &amp; Review before they can be launched.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => onTogglePresentationMode('SCOREBOARD')}
                      className="px-3.5 py-2 rounded-xl border border-[#1F9D42]/40 bg-white text-xs font-bold text-[#1F9D42] hover:bg-emerald-100/60 whitespace-nowrap"
                    >
                      Show Scoreboard
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={onOpenFinalise}
                      className="px-3.5 py-2 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] whitespace-nowrap"
                    >
                      Finalise Quiz
                    </button>
                  </div>
                </div>
              )}

              {phase === 'answer_revealed' && pendingEvaluationCount > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-amber-900">
                        COMPLETE ALL MANUAL EVALUATIONS BEFORE PROCEEDING.
                      </p>
                      <p className="text-xs text-amber-800 mt-0.5 tabular-nums">
                        Pending: {pendingEvaluationCount} typed answer
                        {pendingEvaluationCount === 1 ? '' : 's'} awaiting Quizmaster evaluation.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualEvalOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Evaluate Pending Answers</span>
                  </button>
                </div>
              )}

              {phase === 'answer_revealed' &&
                isTypedQuestion &&
                pendingEvaluationCount === 0 &&
                currentAnswers.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-bold text-[#1F9D42] inline-flex items-center gap-2">
                      <Check className="w-4 h-4" />
                      <span>ALL ANSWERS EVALUATED — READY FOR NEXT QUESTION</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualEvalOpen(true)}
                      className="text-xs font-bold text-[#662D91] hover:underline"
                    >
                      Review / Correct Evaluations
                    </button>
                  </div>
                )}

              <LiveQuestionDisplay
                viewerRole="quizmaster"
                largeDesktop
                question={currentQuestion}
                questionNumber={questionNumber}
                totalQuestions={totalQuestions}
                phase={phase}
                remainingMs={remainingMs}
                durationMs={session.questionDurationMs || currentQuestion.timeLimitSec * 1000}
                isPaused={phase === 'paused'}
                allParticipantsAnswered={allAnswered}
              />
            </div>
          ) : (
            <div className="bg-white border border-[#E2E8E4] rounded-2xl p-12 text-center space-y-2">
              <p className="text-lg font-bold text-[#231F20]">No Question Selected</p>
              <p className="text-xs text-[#5A6165]">
                Exit to the Competition Workspace to review or load questions.
              </p>
            </div>
          )}
        </main>
        {/* Mobile/Tablet (< lg) Full-Width Responses View inside scrollable left pane */}
        {mobilePane === 'responses' && (
          <div className="lg:hidden flex-1 w-full max-w-5xl mx-auto px-4 sm:px-5 py-4 space-y-4">
            <div className="bg-white border border-[#E2E8E4] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8E4]">
                <h3 className="text-xs font-bold text-[#231F20]">Participant Responses</h3>
                <span className="text-xs font-bold text-[#1F9D42] tabular-nums">
                  {answeredCount} / {eligibleCount} Answered
                </span>
              </div>

              {allAnswered && phase === 'question_closed' && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-[#1F9D42] text-center">
                  <p className="text-xs font-bold text-[#1F9D42] tracking-tight">
                    ALL PARTICIPANTS HAVE ANSWERED!
                  </p>
                  <p className="text-[11px] text-[#231F20]">Timer stopped automatically.</p>
                </div>
              )}

              {displayedParticipants.length === 0 ? (
                <p className="text-xs text-[#5A6165] py-6 text-center">
                  No approved participants yet.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {displayedParticipants.map((p) => {
                      const ans = answerByRegId.get(p.id);
                      const submitted = Boolean(ans);
                      const isRevealedPhase = phase === 'answer_revealed';
                      const evalStatus = ans?.evaluationStatus;
                      const isPendingManual = evalStatus === 'pending_manual';
                      const isPartial = evalStatus === 'manual_partial';
                      const isCorrect =
                        Boolean(ans?.isCorrect) ||
                        evalStatus === 'auto_correct' ||
                        evalStatus === 'manual_full';
                      const label = p.participantCode || '—';
                      const tileClass = isRevealedPhase
                        ? !submitted
                          ? 'bg-[#F8FAF9] border-[#E2E8E4] text-[#5A6165]'
                          : isPendingManual
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : isPartial
                              ? 'bg-sky-50 border-sky-300 text-sky-700'
                              : isCorrect
                                ? 'bg-emerald-50 border-[#1F9D42] text-[#1F9D42]'
                                : 'bg-red-50 border-red-300 text-red-700'
                        : submitted
                          ? 'bg-emerald-50 border-[#1F9D42] text-[#1F9D42]'
                          : 'bg-[#F8FAF9] border-[#E2E8E4] text-[#5A6165]';

                      return (
                        <div
                          key={`mob-${p.id}`}
                          className={`h-10 px-2 rounded-lg border flex items-center justify-center gap-1 text-xs font-bold tabular-nums ${tileClass}`}
                        >
                          <span className="truncate">{label}</span>
                          {isRevealedPhase ? (
                            !submitted ? (
                              <span className="text-[10px] opacity-60 shrink-0">—</span>
                            ) : isPendingManual ? (
                              <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                            ) : isPartial ? (
                              <span className="text-[10px] font-bold text-sky-700 shrink-0">½</span>
                            ) : isCorrect ? (
                              <Check className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" strokeWidth={2.75} />
                            ) : (
                              <X className="w-3.5 h-3.5 text-red-600 shrink-0" strokeWidth={2.75} />
                            )
                          ) : (
                            submitted && (
                              <Check className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" strokeWidth={2.75} />
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {phase === 'answer_revealed' && currentQuestion && (
                    <div className="pt-3 border-t border-[#E2E8E4] grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {displayedParticipants.map((p) => {
                        const ans = answerByRegId.get(p.id);
                        const ansText = ans
                          ? formatCandidateAnswerText(currentQuestion, ans.answerJson)
                          : 'Not Answered';
                        const evalStatus = ans?.evaluationStatus;
                        const state = !ans
                          ? 'unanswered'
                          : evalStatus === 'pending_manual'
                            ? 'pending_manual'
                            : evalStatus === 'manual_partial'
                              ? 'partial'
                              : ans.isCorrect ||
                                  evalStatus === 'auto_correct' ||
                                  evalStatus === 'manual_full'
                                ? 'correct'
                                : 'incorrect';
                        return (
                          <div
                            key={`mob-detail-${p.id}`}
                            className={`p-2.5 rounded-xl border text-xs space-y-0.5 ${
                              state === 'correct'
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : state === 'partial'
                                  ? 'bg-sky-50/70 border-sky-200'
                                  : state === 'pending_manual'
                                    ? 'bg-amber-50/70 border-amber-300'
                                    : state === 'incorrect'
                                      ? 'bg-red-50/70 border-red-200'
                                      : 'bg-[#F8FAF9] border-[#E2E8E4]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#662D91] tabular-nums">
                                Code {p.participantCode || '—'}
                              </span>
                              <span className="font-bold text-[11px]">
                                {state === 'correct'
                                  ? '✓ Correct'
                                  : state === 'partial'
                                    ? `◐ Partial (${ans?.totalMarks ?? 0})`
                                    : state === 'pending_manual'
                                      ? '⏳ Pending'
                                      : state === 'incorrect'
                                        ? '✗ Incorrect'
                                        : 'Unanswered'}
                              </span>
                            </div>
                            <p className="text-[#231F20] font-medium break-words">{ansText}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {pendingIncidents.length > 0 && (
                <div className="pt-3 border-t border-[#E2E8E4] space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-red-700">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Locked Candidates ({pendingIncidents.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pendingIncidents.map((inc) => (
                      <div
                        key={`mob-inc-${inc.id}`}
                        className="flex items-center justify-between gap-2 text-xs bg-red-50 border border-red-200 rounded-xl px-3 py-2"
                      >
                        <span className="font-bold text-[#662D91]">Code {inc.participantCode}</span>
                        <button
                          type="button"
                          onClick={() => onResolveIncident(inc.id, 'allow')}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-[#1F9D42] inline-flex items-center gap-1"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlock</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MOBILE / TABLET (< lg) PINNED BOTTOM QUIZMASTER CONTROL DOCK */}
      <div className="lg:hidden bg-white border-t border-[#E2E8E4] px-3 py-2.5 pb-safe shrink-0 space-y-2">
        {phase === 'answer_revealed' && pendingEvaluationCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setMobilePane('stage');
              setManualEvalOpen(true);
            }}
            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 inline-flex items-center justify-center gap-1.5"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Evaluate {pendingEvaluationCount} Pending Answer(s) Before Next</span>
          </button>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {isTimerRunning ? (
            <button
              type="button"
              disabled={!canStopTimer}
              onClick={onStopTimer}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F04E23] text-white text-xs font-bold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              <span>{busyAction === 'stop-timer' ? 'Stopping…' : 'Stop Timer'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canStartTimer}
              onClick={onStartTimer}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-noor-gradient text-white text-xs font-bold disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{busyAction === 'start-timer' ? 'Starting…' : 'Start Timer'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!canShowAnswer}
            onClick={onRevealAnswer}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#662D91] text-white text-xs font-bold disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{busyAction === 'reveal-answer' ? 'Revealing…' : 'Show Answer'}</span>
          </button>

          {isLastRegularQuestionRevealed ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onOpenFinalise}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#1F9D42] text-white text-xs font-bold disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Finalise Quiz</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canNextQuestion}
              onClick={() => nextRegularQuestion && onNextQuestion(nextRegularQuestion.id)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#231F20] text-white text-xs font-bold disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <span>{busyAction === 'next-question' ? 'Loading…' : 'Next'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              onTogglePresentationMode(scoreboardOpen ? 'QUESTION' : 'SCOREBOARD')
            }
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 ${
              scoreboardOpen
                ? 'bg-[#662D91] border-[#662D91] text-white'
                : 'bg-white border-[#E2E8E4] text-[#231F20]'
            }`}
          >
            <Trophy className={`w-3.5 h-3.5 ${scoreboardOpen ? 'text-[#FDB913]' : 'text-[#F58220]'}`} />
            <span>{scoreboardOpen ? 'Question' : 'Scoreboard'}</span>
          </button>
        </div>
      </div>

      {/* RIGHT SIDEBAR — 20% OF DESKTOP SCREEN WIDTH (lg+): Participant Responses + Quiz Controls */}
      <aside className="hidden lg:flex w-[20%] h-full bg-white border-l border-[#E2E8E4] flex-col justify-between shrink-0 overflow-hidden">
        {/* A. TOP SECTION: Participant Response Monitoring */}
        <div className="p-3.5 flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8E4] shrink-0">
            <h3 className="text-xs font-bold text-[#231F20] whitespace-nowrap">Responses</h3>
            <span className="text-xs font-bold text-[#1F9D42] tabular-nums whitespace-nowrap">
              {answeredCount} / {eligibleCount} Answered
            </span>
          </div>

          {allAnswered && phase === 'question_closed' && (
            <div className="mt-2.5 p-2 rounded-xl bg-emerald-50 border border-[#1F9D42] text-center shrink-0">
              <p className="text-[11px] font-bold text-[#1F9D42] tracking-tight">
                ALL PARTICIPANTS HAVE ANSWERED!
              </p>
              <p className="text-[10px] text-[#231F20]">Timer stopped automatically.</p>
            </div>
          )}

          <div className="mt-3 flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3">
            {displayedParticipants.length === 0 ? (
              <p className="text-xs text-[#5A6165] py-4 text-center">
                No approved participants yet.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 xl:grid-cols-4 gap-1.5">
                  {displayedParticipants.map((p) => {
                    const ans = answerByRegId.get(p.id);
                    const submitted = Boolean(ans);
                    const isRevealedPhase = phase === 'answer_revealed';
                    const evalStatus = ans?.evaluationStatus;
                    const isPendingManual = evalStatus === 'pending_manual';
                    const isPartial = evalStatus === 'manual_partial';
                    const isCorrect =
                      Boolean(ans?.isCorrect) ||
                      evalStatus === 'auto_correct' ||
                      evalStatus === 'manual_full';
                    const label = p.participantCode || '—';
                    const memberNames = p.membersJson
                      .map((m) => m.candidateName || m.admissionNumber)
                      .join(', ');

                    const tileClass = isRevealedPhase
                      ? !submitted
                        ? 'bg-[#F8FAF9] border-[#E2E8E4] text-[#5A6165]'
                        : isPendingManual
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : isPartial
                            ? 'bg-sky-50 border-sky-300 text-sky-700'
                            : isCorrect
                              ? 'bg-emerald-50 border-[#1F9D42] text-[#1F9D42]'
                              : 'bg-red-50 border-red-300 text-red-700'
                      : submitted
                        ? 'bg-emerald-50 border-[#1F9D42] text-[#1F9D42]'
                        : 'bg-[#F8FAF9] border-[#E2E8E4] text-[#5A6165]';

                    const statusNote = isRevealedPhase
                      ? !submitted
                        ? 'Unanswered'
                        : isPendingManual
                          ? 'Pending Manual Evaluation'
                          : isPartial
                            ? `Partially Correct (${ans?.totalMarks ?? 0})`
                            : isCorrect
                              ? 'Correct'
                              : 'Incorrect'
                      : submitted
                        ? 'Submitted'
                        : 'Pending';

                    return (
                      <div
                        key={p.id}
                        title={`${label}: ${memberNames} (${statusNote})`}
                        className={`h-9 px-1.5 rounded-lg border flex items-center justify-center gap-1 text-xs font-bold tabular-nums transition-colors ${tileClass}`}
                      >
                        <span className="truncate">{label}</span>
                        {isRevealedPhase ? (
                          !submitted ? (
                            <span className="text-[10px] opacity-60 shrink-0">—</span>
                          ) : isPendingManual ? (
                            <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                          ) : isPartial ? (
                            <span className="text-[10px] font-bold text-sky-700 shrink-0">½</span>
                          ) : isCorrect ? (
                            <Check className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" strokeWidth={2.75} />
                          ) : (
                            <X className="w-3.5 h-3.5 text-red-600 shrink-0" strokeWidth={2.75} />
                          )
                        ) : (
                          submitted && (
                            <Check className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" strokeWidth={2.75} />
                          )
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Detailed Per-Participant Answer Monitoring Breakdown on Reveal */}
                {phase === 'answer_revealed' && currentQuestion && (
                  <div className="pt-2.5 border-t border-[#E2E8E4] space-y-1.5">
                    <p className="text-[11px] font-bold text-[#5A6165] uppercase tracking-wider">
                      Participant Answers
                    </p>
                    {displayedParticipants.map((p) => {
                      const ans = answerByRegId.get(p.id);
                      const ansText = ans
                        ? formatCandidateAnswerText(currentQuestion, ans.answerJson)
                        : 'Not Answered';
                      const evalStatus = ans?.evaluationStatus;
                      const state = !ans
                        ? 'unanswered'
                        : evalStatus === 'pending_manual'
                          ? 'pending_manual'
                          : evalStatus === 'manual_partial'
                            ? 'partial'
                            : ans.isCorrect ||
                                evalStatus === 'auto_correct' ||
                                evalStatus === 'manual_full'
                              ? 'correct'
                              : 'incorrect';

                      return (
                        <div
                          key={`detail-${p.id}`}
                          className={`p-2 rounded-xl border text-[11px] space-y-0.5 ${
                            state === 'correct'
                              ? 'bg-emerald-50/70 border-emerald-200'
                              : state === 'partial'
                                ? 'bg-sky-50/70 border-sky-200'
                                : state === 'pending_manual'
                                  ? 'bg-amber-50/70 border-amber-300'
                                  : state === 'incorrect'
                                    ? 'bg-red-50/70 border-red-200'
                                    : 'bg-[#F8FAF9] border-[#E2E8E4]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-bold text-[#662D91] tabular-nums">
                              Code {p.participantCode || '—'}
                            </span>
                            <span
                              className={`font-bold whitespace-nowrap ${
                                state === 'correct'
                                  ? 'text-[#1F9D42]'
                                  : state === 'partial'
                                    ? 'text-sky-700'
                                    : state === 'pending_manual'
                                      ? 'text-amber-800'
                                      : state === 'incorrect'
                                        ? 'text-red-700'
                                        : 'text-[#5A6165]'
                              }`}
                            >
                              {state === 'correct'
                                ? '✓ Correct'
                                : state === 'partial'
                                  ? `◐ Partial (${ans?.totalMarks ?? 0})`
                                  : state === 'pending_manual'
                                    ? '⏳ Pending'
                                    : state === 'incorrect'
                                      ? '✗ Incorrect'
                                      : 'Unanswered'}
                            </span>
                          </div>
                          <p className="text-[#231F20] font-medium break-words leading-snug">
                            {ansText}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Compact Integrity Lock Review Alert if triggered */}
          {pendingIncidents.length > 0 && (
            <div className="mt-2.5 p-2.5 rounded-xl bg-red-50 border border-red-200 space-y-1.5 shrink-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-700">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Locked ({pendingIncidents.length})</span>
              </div>
              {pendingIncidents.slice(0, 2).map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-center justify-between gap-1 text-[11px] bg-white border border-red-200 rounded-lg px-2 py-1"
                >
                  <span className="font-bold text-[#662D91]">Code {inc.participantCode}</span>
                  <button
                    type="button"
                    onClick={() => onResolveIncident(inc.id, 'allow')}
                    className="text-[11px] font-medium text-[#1F9D42] hover:underline inline-flex items-center gap-0.5 whitespace-nowrap"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Unlock</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* B. BOTTOM SECTION: Quiz Controls */}
        <div className="p-3.5 border-t border-[#E2E8E4] bg-[#F8FAF9] space-y-2 shrink-0">
          {/* 1. Start Timer OR 2. Stop Timer */}
          {isTimerRunning ? (
            <button
              type="button"
              disabled={!canStopTimer}
              onClick={onStopTimer}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F04E23] text-white text-xs font-bold hover:opacity-95 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
            >
              <Square className="w-3.5 h-3.5" />
              <span>{busyAction === 'stop-timer' ? 'Stopping…' : 'Stop Timer'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canStartTimer}
              onClick={onStartTimer}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-noor-gradient text-white text-xs font-bold hover:opacity-95 disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{busyAction === 'start-timer' ? 'Starting…' : 'Start Timer'}</span>
            </button>
          )}

          {/* 3. Show Answer */}
          <button
            type="button"
            disabled={!canShowAnswer}
            onClick={onRevealAnswer}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#662D91] text-white text-xs font-bold hover:bg-[#55247A] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{busyAction === 'reveal-answer' ? 'Revealing…' : 'Show Answer'}</span>
          </button>

          {/* 3.5 Manual Answer Evaluation Button & Blocking Notice */}
          {currentQuestion && (isTypedQuestion || pendingEvaluationCount > 0) && (
            <button
              type="button"
              onClick={() => setManualEvalOpen((v) => !v)}
              className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                pendingEvaluationCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : manualEvalOpen
                    ? 'bg-[#231F20] border-[#231F20] text-white'
                    : 'bg-white border-[#E2E8E4] text-[#662D91] hover:bg-[#F2F5F3]'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>
                {pendingEvaluationCount > 0
                  ? `Evaluate Answers (${pendingEvaluationCount} Pending)`
                  : manualEvalOpen
                    ? 'Back to Question'
                    : 'Manual Evaluations'}
              </span>
            </button>
          )}

          {phase === 'answer_revealed' && pendingEvaluationCount > 0 && (
            <p className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 text-center leading-snug">
              COMPLETE ALL MANUAL EVALUATIONS BEFORE PROCEEDING.
            </p>
          )}

          {/* 4. Next Question (never loops back to Question 1; disabled at end or while pending evaluations remain) */}
          <button
            type="button"
            disabled={!canNextQuestion}
            onClick={() => nextRegularQuestion && onNextQuestion(nextRegularQuestion.id)}
            title={
              pendingEvaluationCount > 0
                ? 'Complete all manual evaluations before proceeding to the next question'
                : isLastRegularQuestionRevealed
                  ? 'All approved questions completed — Next Question disabled'
                  : 'Advance to the next approved question'
            }
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
          >
            <span>{busyAction === 'next-question' ? 'Loading…' : 'Next Question'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>

          {isLastRegularQuestionRevealed && (
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={onOpenFinalise}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#1F9D42] text-white text-xs font-bold hover:bg-[#198738] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Finalise Quiz</span>
              </button>
              <button
                type="button"
                onClick={onOpenTieBreaker}
                className="w-full py-1.5 rounded-lg border border-[#E2E8E4] bg-white text-[11px] font-medium text-[#662D91] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Award className="w-3 h-3" />
                <span>Tie-Breaker</span>
              </button>
            </div>
          )}

          {/* 5. Show Scoreboard / Return to Question (synchronised across Control Room & TV Display) */}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              onTogglePresentationMode(scoreboardOpen ? 'QUESTION' : 'SCOREBOARD')
            }
            className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 ${
              scoreboardOpen
                ? 'bg-[#662D91] border-[#662D91] text-white hover:bg-[#55247A]'
                : 'bg-white border-[#E2E8E4] text-[#231F20] hover:bg-[#F2F5F3]'
            }`}
          >
            <Trophy className={`w-3.5 h-3.5 ${scoreboardOpen ? 'text-[#FDB913]' : 'text-[#F58220]'}`} />
            <span>{scoreboardOpen ? 'Return to Question' : 'Show Scoreboard'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
