import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Lock,
  Maximize2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Square,
  Timer,
  Trophy,
  Tv,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { buildWsUrl, getActiveStaffToken, staffFetch } from '../lib/api.ts';
import { QuizmasterLiveControlRoom } from './QuizmasterLiveControlRoom.tsx';
import { ManualEvaluationPanel } from './ManualEvaluationPanel.tsx';
import {
  deterministicShuffle,
  formatCandidateAnswerText,
} from './LiveQuestionDisplay.tsx';
import {
  QUESTION_TYPE_LABELS,
  type CompetitionSummary,
  type IntegrityIncidentRecord,
  type LiveAnswerRecord,
  type LiveSessionState,
  type QuestionRecord,
  type QuestionType,
  type RankingEntry,
  type RegistrationRecord,
  type TeamStanding,
  type TieBreakerMethod,
} from '../types/quiz.ts';

interface LivePayload {
  competition: CompetitionSummary;
  session: LiveSessionState;
  questions: QuestionRecord[];
  participants: RegistrationRecord[];
  pendingRequestsCount: number;
  answers: LiveAnswerRecord[];
  incidents: IntegrityIncidentRecord[];
  rankings: RankingEntry[];
  teamStandings: TeamStanding[];
  tiedGroups: {
    rank: number;
    registrationIds: number[];
    participantCodes: string[];
    score: number;
  }[];
}

interface LiveQuizControlDeckProps {
  competitionId: number;
  onNavigateTab?: (tab: string) => void;
  onCompetitionChanged?: () => void;
}

export const LiveQuizControlDeck: React.FC<LiveQuizControlDeckProps> = ({
  competitionId,
  onNavigateTab,
  onCompetitionChanged,
}) => {
  const [data, setData] = useState<LivePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Authoritative synchronized countdown state
  const serverOffsetRef = useRef(0);
  const [remainingMs, setRemainingMs] = useState(0);

  // UI controls
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [rightRailTab, setRightRailTab] = useState<'participants' | 'standings'>('participants');
  const [participantFilter, setParticipantFilter] = useState<
    'all' | 'online' | 'answered' | 'locked'
  >('all');

  // Modals: Quick Add Live Question, Tie-Breaker Decision, Finalise Competition
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [qaText, setQaText] = useState('');
  const [qaType, setQaType] = useState<QuestionType>('mcq');
  const [qaOptA, setQaOptA] = useState('');
  const [qaOptB, setQaOptB] = useState('');
  const [qaOptC, setQaOptC] = useState('');
  const [qaOptD, setQaOptD] = useState('');
  const [qaCorrect, setQaCorrect] = useState('A');
  const [qaAcceptedAnswers, setQaAcceptedAnswers] = useState('');
  const [qaTime, setQaTime] = useState(30);
  const [qaMarks, setQaMarks] = useState(10);
  const [qaTieBreaker, setQaTieBreaker] = useState(false);
  const [manualEvalOpen, setManualEvalOpen] = useState(false);

  const [tieModalOpen, setTieModalOpen] = useState(false);
  const [selectedTieGroupIdx, setSelectedTieGroupIdx] = useState(0);
  const [selectedTbQuestionId, setSelectedTbQuestionId] = useState<number | ''>('');

  const [finaliseModalOpen, setFinaliseModalOpen] = useState(false);
  const [finaliseMethod, setFinaliseMethod] = useState<TieBreakerMethod>('answering_time');
  const [finaliseNotes, setFinaliseNotes] = useState('');
  const [controlRoomOpen, setControlRoomOpen] = useState(false);
  const [tvLinkCopied, setTvLinkCopied] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreActionsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreActionsRef.current && !moreActionsRef.current.contains(e.target as Node)) {
        setMoreActionsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreActionsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreActionsOpen]);

  const enterFullscreenSafely = () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // Ignore fullscreen blocks in embedded iframes
    }
  };

  const exitFullscreenSafely = () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Ignore
    }
  };

  const loadLiveState = async () => {
    try {
      const res = await staffFetch<LivePayload>(`/api/competitions/${competitionId}/live`);
      serverOffsetRef.current = res.session.serverNow - Date.now();
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load live control deck.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadLiveState();

    let ws: WebSocket | null = null;
    let alive = true;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      const token = await getActiveStaffToken();
      if (!alive || !token) return;
      ws = new WebSocket(buildWsUrl({ role: 'staff', competitionId, token }));

      ws.onopen = () => {
        if (alive) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.serverNow) {
            serverOffsetRef.current = msg.serverNow - Date.now();
          }

          if (msg.type === 'session:updated' && msg.session) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    competition: { ...prev.competition, status: msg.session.status },
                    session: msg.session,
                  }
                : prev,
            );
            onCompetitionChanged?.();
          } else if (msg.type === 'presence:updated') {
            const onlineSet = new Set<number>(msg.connectedRegistrationIds || []);
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    participants: prev.participants.map((p) => ({
                      ...p,
                      isConnected: onlineSet.has(p.id),
                    })),
                  }
                : prev,
            );
          } else if (msg.type === 'answer:submitted' && msg.answer) {
            setData((prev) => {
              if (!prev) return prev;
              const exists = prev.answers.some((a) => a.id === msg.answer.id);
              if (exists) return prev;
              return { ...prev, answers: [...prev.answers, msg.answer] };
            });
            // Refresh rankings cleanly in background
            loadLiveState();
          } else if (msg.type === 'tv:scoreboard_updated' && Array.isArray(msg.tvScoreboard)) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    session: {
                      ...prev.session,
                      tvScoreboard: msg.tvScoreboard,
                    },
                  }
                : prev,
            );
          } else if (
            msg.type === 'answers:recalculated' ||
            msg.type === 'scoring:updated' ||
            msg.type === 'incident:created' ||
            msg.type === 'incident:resolved' ||
            msg.type === 'participant:lock_changed' ||
            msg.type === 'registration:created' ||
            msg.type === 'registration:updated' ||
            msg.type === 'registration:removed' ||
            msg.type === 'questions:updated'
          ) {
            loadLiveState();
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!alive) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [competitionId]);

  // Smooth 100ms timer tick driven strictly by server timestamps
  useEffect(() => {
    const sess = data?.session;
    if (!sess) {
      setRemainingMs(0);
      return;
    }

    const computeRemaining = () => {
      if (sess.phase === 'question_ready') {
        return Math.max(0, sess.questionDurationMs || 0);
      }
      if (sess.phase === 'paused') {
        return Math.max(0, sess.pausedRemainingMs ?? 0);
      }
      if (sess.phase === 'question_open' && sess.questionStartedAt) {
        const serverNow = Date.now() + serverOffsetRef.current;
        const started = new Date(sess.questionStartedAt).getTime();
        return Math.max(0, sess.questionDurationMs - (serverNow - started));
      }
      return 0;
    };

    setRemainingMs(computeRemaining());
    if (sess.phase !== 'question_open') return;

    const interval = window.setInterval(() => {
      setRemainingMs(computeRemaining());
    }, 100);
    return () => clearInterval(interval);
  }, [
    data?.session?.phase,
    data?.session?.questionStartedAt,
    data?.session?.questionDurationMs,
    data?.session?.pausedRemainingMs,
  ]);

  const runAction = async (
    key: string,
    url: string,
    body?: Record<string, unknown>,
    successMsg?: string,
  ): Promise<boolean> => {
    setBusyAction(key);
    setError(null);
    try {
      await staffFetch(url, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      if (successMsg) {
        setNotice(successMsg);
        setTimeout(() => setNotice(null), 4000);
      }
      await loadLiveState();
      onCompetitionChanged?.();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleEvaluateAnswer = async (
    answerId: number,
    payload: {
      decision: 'full' | 'partial' | 'reject';
      awardedMarks?: number;
      notes?: string;
    },
  ): Promise<boolean> => {
    setError(null);
    try {
      await staffFetch(`/api/competitions/${competitionId}/answers/${answerId}/evaluate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadLiveState();
      onCompetitionChanged?.();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save manual evaluation.');
      return false;
    }
  };

  const regularQuestions = useMemo(
    () => (data?.questions || []).filter((q) => !q.isTieBreaker && q.isReviewed),
    [data?.questions],
  );
  const unreviewedRegularQuestions = useMemo(
    () => (data?.questions || []).filter((q) => !q.isTieBreaker && !q.isReviewed),
    [data?.questions],
  );
  const tieBreakerQuestions = useMemo(
    () => (data?.questions || []).filter((q) => q.isTieBreaker),
    [data?.questions],
  );

  const currentQuestion = data?.session.currentQuestion || null;
  const currentRegularIndex =
    currentQuestion && !currentQuestion.isTieBreaker
      ? regularQuestions.findIndex((q) => q.id === currentQuestion.id)
      : -1;

  const currentAnswers = useMemo(() => {
    if (!data || !currentQuestion) return [];
    return data.answers.filter((a) => a.questionId === currentQuestion.id);
  }, [data, currentQuestion]);

  const answeredRegIds = useMemo(
    () => new Set(currentAnswers.map((a) => a.registrationId)),
    [currentAnswers],
  );

  const pendingIncidents = useMemo(
    () => (data?.incidents || []).filter((inc) => inc.status === 'pending'),
    [data?.incidents],
  );

  // Compute live response breakdown for MCQ / True-False / Multi-Select / Odd-One-Out
  const optionBreakdown = useMemo(() => {
    if (!currentQuestion) return null;
    const opts = currentQuestion.contentJson?.options;
    if (!Array.isArray(opts) || opts.length === 0) return null;
    const total = currentAnswers.length || 1;
    return opts.map((opt) => {
      const count = currentAnswers.filter((a) => {
        if (Array.isArray(a.answerJson)) {
          return a.answerJson.map(String).includes(opt.id);
        }
        return String(a.answerJson) === opt.id;
      }).length;
      const isCorrectOpt = Array.isArray(currentQuestion.correctAnswerJson)
        ? currentQuestion.correctAnswerJson.map(String).includes(opt.id)
        : String(currentQuestion.correctAnswerJson) === opt.id;
      return {
        id: opt.id,
        text: opt.text,
        count,
        percent: Math.round((count / total) * 100),
        isCorrectOpt,
      };
    });
  }, [currentQuestion, currentAnswers]);

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('quick_add');
    setError(null);
    try {
      const contentJson: Record<string, unknown> = {};
      let correctAnswerJson: unknown = qaCorrect;
      if (qaType === 'mcq' || qaType === 'odd_one_out') {
        contentJson.options = [
          { id: 'A', text: qaOptA.trim() },
          { id: 'B', text: qaOptB.trim() },
          { id: 'C', text: qaOptC.trim() },
          { id: 'D', text: qaOptD.trim() },
        ].filter((o) => o.text);
      } else if (qaType === 'true_false') {
        contentJson.options = [
          { id: 'true', text: 'True' },
          { id: 'false', text: 'False' },
        ];
        correctAnswerJson = qaCorrect === 'false' ? 'false' : 'true';
      } else if (qaType === 'one_word' || qaType === 'fill_blank') {
        const extras = qaAcceptedAnswers
          .split(/[|,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        contentJson.acceptedAnswers = extras;
        correctAnswerJson = qaCorrect.trim();
      }

      const res = await staffFetch<{ question: QuestionRecord }>(
        `/api/competitions/${competitionId}/questions`,
        {
          method: 'POST',
          body: JSON.stringify({
            questionType: qaType,
            questionText: qaText.trim(),
            contentJson,
            correctAnswerJson,
            timeLimitSec: qaTime,
            originalMarks: qaMarks,
            isTieBreaker: qaTieBreaker,
            isReviewed: false,
          }),
        },
      );
      setQuickAddOpen(false);
      setQaText('');
      setQaOptA('');
      setQaOptB('');
      setQaOptC('');
      setQaOptD('');
      setQaAcceptedAnswers('');
      setNotice(
        `Question saved to Questions & Review (Q#${res.question.orderIndex}, pending review). Review and approve it before launching it in Live Control.`,
      );
      await loadLiveState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add live question.');
    } finally {
      setBusyAction(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="bg-white border border-[#E2E8E4] rounded-2xl p-12 text-center text-sm text-[#5A6165]">
        Synchronizing Live Quiz Control Deck…
      </div>
    );
  }

  const { competition, session, questions, participants, rankings, tiedGroups } = data;
  const durationMs = session.questionDurationMs || 30000;
  const timerPct = durationMs > 0 ? Math.min(100, Math.max(0, (remainingMs / durationMs) * 100)) : 0;
  const remainingSeconds = (remainingMs / 1000).toFixed(1);
  const timerUrgent = session.phase === 'question_open' && remainingMs > 0 && remainingMs <= 5000;
  const timerWarn = session.phase === 'question_open' && remainingMs > 5000 && remainingMs <= 10000;

  const onlineCount = participants.filter((p) => p.isConnected).length;
  const lockedCount = participants.filter((p) => p.isLocked).length;
  const eligibleCount =
    session.tieBreakerParticipantIds && session.tieBreakerParticipantIds.length > 0
      ? session.tieBreakerParticipantIds.length
      : participants.length;
  const correctCurrentCount = currentAnswers.filter((a) => a.isCorrect).length;
  const currentAccuracy =
    currentAnswers.length > 0
      ? Math.round((correctCurrentCount / currentAnswers.length) * 100)
      : 0;
  const fastestCorrect = currentAnswers
    .filter((a) => a.isCorrect)
    .sort((a, b) => a.elapsedMs - b.elapsedMs)[0];

  const filteredParticipants = participants.filter((p) => {
    if (participantFilter === 'online') return Boolean(p.isConnected);
    if (participantFilter === 'answered') return answeredRegIds.has(p.id);
    if (participantFilter === 'locked') return p.isLocked;
    return true;
  });

  const nextQuestion = !currentQuestion
    ? regularQuestions[0] || null
    : currentQuestion.isTieBreaker
      ? null
      : currentRegularIndex >= 0 && currentRegularIndex + 1 < regularQuestions.length
        ? regularQuestions[currentRegularIndex + 1]
        : null;
  const prevQuestion =
    currentQuestion && !currentQuestion.isTieBreaker && currentRegularIndex > 0
      ? regularQuestions[currentRegularIndex - 1]
      : null;
  const isCurrentTypedQuestion = Boolean(
    currentQuestion &&
      (currentQuestion.questionType === 'fill_blank' ||
        currentQuestion.questionType === 'one_word' ||
        ((currentQuestion.questionType === 'image_based' ||
          currentQuestion.questionType === 'audio_based') &&
          currentQuestion.contentJson?.responseSubtype === 'one_word')),
  );
  const pendingEvaluationCount = currentQuestion
    ? currentAnswers.filter((a) => a.evaluationStatus === 'pending_manual').length
    : 0;
  const isQuestionsCompleted = Boolean(
    session.questionsCompleted ||
      (currentQuestion &&
        !currentQuestion.isTieBreaker &&
        session.phase === 'answer_revealed' &&
        !nextQuestion),
  );
  const canAdvanceNextQuestion = Boolean(
    nextQuestion &&
      (!currentQuestion || session.phase === 'answer_revealed') &&
      pendingEvaluationCount === 0 &&
      busyAction === null,
  );

  return (
    <div className="space-y-5">
      {/* Error / Notice banners */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          {error.includes('Review') && onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('questions')}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium whitespace-nowrap"
            >
              Open Question Review
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TOP COMMAND DECK: Status, Authoritative Countdown Timer & Progression Controls */}
      <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
        {/* Progress bar across top */}
        <div className="h-1.5 w-full bg-[#EEF2EF]">
          <div
            className={`h-full transition-all duration-100 ${
              timerUrgent
                ? 'bg-[#F04E23]'
                : timerWarn
                  ? 'bg-[#F58220]'
                  : 'bg-noor-gradient-horizontal'
            }`}
            style={{ width: `${session.phase === 'question_ready' ? 100 : timerPct}%` }}
          />
        </div>

        <div className="p-5 space-y-4">
          {/* Top Row: Session Timer & Status Summary + Three-Dot More Actions Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-16 h-16 rounded-2xl flex flex-col items-center justify-center border tabular-nums ${
                  timerUrgent
                    ? 'bg-red-50 border-red-200 text-[#F04E23]'
                    : timerWarn
                      ? 'bg-amber-50 border-amber-200 text-[#F58220]'
                      : session.phase === 'question_open'
                        ? 'bg-emerald-50 border-emerald-200 text-[#1F9D42]'
                        : 'bg-[#F8FAF9] border-[#E2E8E4] text-[#231F20]'
                }`}
              >
                <span className="text-xl font-bold leading-none">{remainingSeconds}</span>
                <span className="text-[10px] font-medium opacity-80 mt-0.5">SEC</span>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`font-bold uppercase tracking-wide ${
                      competition.status === 'running'
                        ? 'text-[#1F9D42]'
                        : competition.status === 'paused'
                          ? 'text-[#F58220]'
                          : competition.status === 'completed'
                            ? 'text-[#662D91]'
                            : 'text-[#5A6165]'
                    }`}
                  >
                    {isQuestionsCompleted ? (
                      <span className="px-2 py-0.5 rounded bg-[#662D91]/10 text-[#662D91]">
                        QUESTIONS COMPLETED
                      </span>
                    ) : (
                      session.phase.replace('_', ' ')
                    )}
                  </span>
                  <span aria-hidden="true" className="text-[#CBD5CE]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#5A6165]">
                    {wsConnected ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-[#1F9D42]" />
                        <span>Live Synced</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <span>Reconnecting…</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-base font-bold text-[#231F20] mt-0.5 tabular-nums">
                  {currentQuestion
                    ? currentQuestion.isTieBreaker
                      ? 'Tie-Breaker Round'
                      : `Question ${currentRegularIndex + 1} of ${regularQuestions.length}`
                    : `Ready · ${regularQuestions.length} Approved Questions`}
                </p>
                <p className="text-xs text-[#5A6165] tabular-nums">
                  {onlineCount} / {participants.length} Connected
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {currentAnswers.length} / {eligibleCount} Answered
                  {data.pendingRequestsCount > 0 && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab?.('registrations')}
                        className="text-[#F04E23] font-medium hover:underline"
                      >
                        {data.pendingRequestsCount} Pending Requests
                      </button>
                    </>
                  )}
                </p>
                {session.phase === 'question_closed' &&
                  (session.allParticipantsAnswered ||
                    (eligibleCount > 0 && currentAnswers.length >= eligibleCount)) && (
                    <p className="text-xs font-bold text-[#1F9D42] mt-1">
                      ALL PARTICIPANTS HAVE ANSWERED! — Timer Stopped Automatically
                    </p>
                  )}
                {isQuestionsCompleted && (
                  <p className="text-xs font-bold text-[#662D91] mt-1">
                    ALL QUESTIONS COMPLETED! — End of Approved Question Set
                  </p>
                )}
              </div>
            </div>

            {/* GROUP C: Secondary Competition Tools — More Actions (Three-Dot Menu) */}
            <div className="relative" ref={moreActionsRef}>
              <button
                type="button"
                onClick={() => setMoreActionsOpen((v) => !v)}
                aria-expanded={moreActionsOpen}
                aria-haspopup="menu"
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  moreActionsOpen
                    ? 'border-[#231F20] bg-[#F2F5F3] text-[#231F20]'
                    : 'border-[#E2E8E4] bg-white text-[#231F20] hover:bg-[#F2F5F3]'
                }`}
              >
                <MoreVertical className="w-4 h-4 text-[#5A6165]" />
                <span>More Actions</span>
                {tiedGroups.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-[#F04E23] text-[10px] font-bold tabular-nums">
                    {tiedGroups.length}
                  </span>
                )}
              </button>

              {moreActionsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 max-w-[calc((100vw/var(--ns-mobile-zoom,1))-2rem)] bg-white border border-[#E2E8E4] rounded-2xl shadow-lg py-1.5 z-40"
                >
                  <div className="px-3.5 py-1.5 border-b border-[#E2E8E4] text-[11px] font-semibold text-[#5A6165]">
                    Secondary Competition Tools
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setQuickAddOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#231F20] hover:bg-[#F8FAF9] flex items-center gap-2.5"
                  >
                    <Plus className="w-4 h-4 text-[#662D91]" />
                    <span>Add Live Question</span>
                  </button>

                  {(competition.status === 'running' || competition.status === 'paused') &&
                    currentQuestion && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busyAction !== null}
                        onClick={() => {
                          setMoreActionsOpen(false);
                          runAction(
                            'extend',
                            `/api/competitions/${competitionId}/live/extend`,
                            { extraSeconds: 15 },
                            'Added +15 seconds to active timer across all devices.',
                          );
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#231F20] hover:bg-[#F8FAF9] disabled:opacity-40 flex items-center gap-2.5"
                      >
                        <Timer className="w-4 h-4 text-[#662D91]" />
                        <span>Add Extra Time (+15s)</span>
                      </button>
                    )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setTieModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#231F20] hover:bg-[#F8FAF9] flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Award className="w-4 h-4 text-[#F58220]" />
                      <span>Tie-Breaker</span>
                    </span>
                    {tiedGroups.length > 0 && (
                      <span className="text-[11px] font-bold text-[#F04E23] tabular-nums">
                        {tiedGroups.length} tie(s)
                      </span>
                    )}
                  </button>

                  {session.phase === 'question_open' && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busyAction !== null}
                      onClick={() => {
                        setMoreActionsOpen(false);
                        runAction('pause', `/api/competitions/${competitionId}/live/pause`);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-amber-800 hover:bg-amber-50/70 disabled:opacity-40 flex items-center gap-2.5"
                    >
                      <Pause className="w-4 h-4" />
                      <span>Pause Competition</span>
                    </button>
                  )}

                  {competition.status === 'paused' && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busyAction !== null}
                      onClick={() => {
                        setMoreActionsOpen(false);
                        runAction('resume', `/api/competitions/${competitionId}/live/resume`);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1F9D42] hover:bg-emerald-50/70 disabled:opacity-40 flex items-center gap-2.5"
                    >
                      <Play className="w-4 h-4" />
                      <span>Resume Timer</span>
                    </button>
                  )}

                  {competition.status === 'completed' && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busyAction !== null}
                      onClick={() => {
                        setMoreActionsOpen(false);
                        runAction(
                          'reopen',
                          `/api/competitions/${competitionId}/live/reopen`,
                          undefined,
                          'Competition resumed! Earlier finalisation snapshots remain preserved.',
                        );
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#662D91] hover:bg-[#662D91]/5 disabled:opacity-40 flex items-center gap-2.5"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Resume Finalised Competition</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Structured Action Groups Row: Group A (Primary Live Controls) + Group B (TV Display Controls) */}
          <div className="pt-4 border-t border-[#E2E8E4] flex flex-col lg:flex-row lg:items-stretch justify-between gap-4">
            {/* GROUP A: Primary Live Controls (Always Immediately Visible) */}
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#5A6165]">
                  Primary Live Controls
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {competition.status === 'upcoming' ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={async () => {
                      const ok = await runAction(
                        'start',
                        `/api/competitions/${competitionId}/live/start`,
                        undefined,
                        'Quiz started! Full-screen Live Control Room opened.',
                      );
                      if (ok) {
                        enterFullscreenSafely();
                        setControlRoomOpen(true);
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#1F9D42] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#198738] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Quiz</span>
                  </button>
                ) : competition.status === 'completed' ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction(
                        'reopen',
                        `/api/competitions/${competitionId}/live/reopen`,
                        undefined,
                        'Competition resumed! Earlier finalisation snapshots remain preserved.',
                      )
                    }
                    className="px-4 py-2.5 rounded-xl bg-[#662D91] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#55247A] whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Resume Finalised Competition</span>
                  </button>
                ) : (
                  <>
                    {/* 1. Full-Screen Live Control Room */}
                    <button
                      type="button"
                      onClick={() => {
                        enterFullscreenSafely();
                        setControlRoomOpen(true);
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-[#1F9D42]/40 bg-emerald-50/70 text-[#1F9D42] text-xs font-bold hover:bg-emerald-100/80 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Full-Screen Live Control Room</span>
                    </button>

                    {/* 2. Start Timer (Green Primary Action) / Contextual Stop or Show Answer */}
                    <button
                      type="button"
                      disabled={session.phase !== 'question_ready' || busyAction !== null}
                      onClick={() =>
                        runAction('start-timer', `/api/competitions/${competitionId}/live/start-timer`)
                      }
                      className="px-4 py-2.5 rounded-xl bg-[#1F9D42] text-white text-xs font-bold hover:bg-[#198738] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Timer</span>
                    </button>

                    {(session.phase === 'question_open' || session.phase === 'paused') && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runAction('stop-timer', `/api/competitions/${competitionId}/live/stop-timer`)
                        }
                        className="px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Stop Timer</span>
                      </button>
                    )}

                    {session.phase === 'question_closed' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runAction(
                            'reveal-answer',
                            `/api/competitions/${competitionId}/live/reveal-answer`,
                          )
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-[#662D91] text-white text-xs font-bold hover:bg-[#55247A] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show Answer</span>
                      </button>
                    )}

                    {/* 3. Previous Question */}
                    <button
                      type="button"
                      disabled={!prevQuestion || busyAction !== null}
                      onClick={() =>
                        prevQuestion &&
                        runAction('prev', `/api/competitions/${competitionId}/live/question`, {
                          questionId: prevQuestion.id,
                        })
                      }
                      className="px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous Question</span>
                    </button>

                    {/* 4. Next Question (never wraps around to Q1; disabled once final question is revealed or pending manual evaluations remain) */}
                    <button
                      type="button"
                      disabled={!canAdvanceNextQuestion}
                      onClick={() =>
                        nextQuestion &&
                        runAction('next', `/api/competitions/${competitionId}/live/question`, {
                          questionId: nextQuestion.id,
                          direction: 'next',
                        })
                      }
                      title={
                        pendingEvaluationCount > 0
                          ? 'Complete all manual evaluations before proceeding'
                          : isQuestionsCompleted
                            ? 'All approved questions completed'
                            : 'Move forward to the next approved question'
                      }
                      className="px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>{currentQuestion ? 'Next Question' : 'Push Q1'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {(isCurrentTypedQuestion || pendingEvaluationCount > 0) && currentQuestion && (
                      <button
                        type="button"
                        onClick={() => setManualEvalOpen((v) => !v)}
                        className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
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
                            ? `Manual Evaluation (${pendingEvaluationCount} Pending)`
                            : 'Manual Evaluation'}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {/* 5. Finalise Competition (Distinct Visual Style) */}
                {competition.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => setFinaliseModalOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-[#231F20] border border-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Flag className="w-3.5 h-3.5 text-[#FDB913]" />
                    <span>Finalise Competition</span>
                  </button>
                )}
              </div>
            </div>

            {/* GROUP B: TV Display Controls (Always Visible Dedicated Group) */}
            {competition.tvToken && (
              <div className="lg:pl-5 lg:border-l lg:border-[#E2E8E4] space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#662D91]">
                    TV Display
                  </span>
                  {session.presentationMode === 'SCOREBOARD' && (
                    <span className="text-[11px] font-bold text-[#F58220] whitespace-nowrap">
                      Scoreboard Live on TV
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`${window.location.origin}/tv/${competition.tvToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2.5 rounded-xl border border-[#662D91]/25 bg-[#662D91]/[0.04] text-xs font-medium text-[#662D91] hover:bg-[#662D91]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Tv className="w-3.5 h-3.5" />
                    <span>Open TV Display</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!competition.tvToken) return;
                      const url = `${window.location.origin}/tv/${competition.tvToken}`;
                      try {
                        await navigator.clipboard.writeText(url);
                        setTvLinkCopied(true);
                        setTimeout(() => setTvLinkCopied(false), 2500);
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-3 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {tvLinkCopied ? (
                      <Check className="w-3.5 h-3.5 text-[#1F9D42]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#5A6165]" />
                    )}
                    <span>{tvLinkCopied ? 'TV Link Copied' : 'Copy TV Link'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction(
                        'presentation',
                        `/api/competitions/${competitionId}/live/presentation`,
                        {
                          mode:
                            session.presentationMode === 'SCOREBOARD'
                              ? 'QUESTION'
                              : 'SCOREBOARD',
                        },
                      )
                    }
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 ${
                      session.presentationMode === 'SCOREBOARD'
                        ? 'bg-[#662D91] border-[#662D91] text-white hover:bg-[#55247A]'
                        : 'bg-white border-[#E2E8E4] text-[#231F20] hover:bg-[#F2F5F3]'
                    }`}
                  >
                    <Trophy
                      className={`w-3.5 h-3.5 ${
                        session.presentationMode === 'SCOREBOARD'
                          ? 'text-[#FDB913]'
                          : 'text-[#F58220]'
                      }`}
                    />
                    <span>
                      {session.presentationMode === 'SCOREBOARD'
                        ? 'Return to Question'
                        : 'Show Scoreboard on TV'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Question Jump Strip */}
        {questions.length > 0 && (
          <div className="px-5 py-3 border-t border-[#E2E8E4] bg-[#F8FAF9] flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] font-medium text-[#5A6165] mr-1 whitespace-nowrap">
              Jump to Question:
            </span>
            {questions.map((q, idx) => {
              const isCurrent = currentQuestion?.id === q.id;
              const qAnsCount = data.answers.filter((a) => a.questionId === q.id).length;
              const blockedUnreviewed = !q.isTieBreaker && !q.isReviewed;
              const blockedPendingEval = pendingEvaluationCount > 0 && currentQuestion?.id !== q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={
                    competition.status === 'upcoming' ||
                    blockedUnreviewed ||
                    blockedPendingEval ||
                    busyAction !== null
                  }
                  onClick={() =>
                    runAction(`jump-${q.id}`, `/api/competitions/${competitionId}/live/question`, {
                      questionId: q.id,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 border ${
                    isCurrent
                      ? 'bg-[#662D91] text-white border-[#662D91]'
                      : blockedUnreviewed
                        ? 'bg-[#F2F5F3] text-[#5A6165] border-dashed border-[#CBD5CE]'
                        : qAnsCount > 0
                          ? 'bg-emerald-50 text-[#1F9D42] border-emerald-200 hover:bg-emerald-100'
                          : q.isTieBreaker
                            ? 'bg-amber-50 text-[#F04E23] border-amber-200 hover:bg-amber-100'
                            : 'bg-white text-[#231F20] border-[#E2E8E4] hover:bg-[#F2F5F3]'
                  } disabled:opacity-50`}
                  title={
                    blockedPendingEval
                      ? 'Complete all manual evaluations before leaving the current question'
                      : blockedUnreviewed
                        ? `Pending Review: ${q.questionText}`
                        : `${q.isTieBreaker ? '[Tie-Breaker] ' : ''}${q.questionText}`
                  }
                >
                  {q.isTieBreaker ? `TB${idx + 1}` : `Q${idx + 1}`}
                  {qAnsCount > 0 ? ` (${qAnsCount})` : ''}
                  {blockedUnreviewed ? ' · Unreviewed' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ALL QUESTIONS COMPLETED! NOTIFICATION BANNER */}
      {isQuestionsCompleted && (
        <div className="bg-emerald-50 border border-[#1F9D42] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#1F9D42] tracking-tight">
              ALL QUESTIONS COMPLETED!
            </p>
            <p className="text-xs text-[#231F20] mt-0.5">
              There are no remaining questions in this competition. You have reached the end of the
              approved question set.
            </p>
            {unreviewedRegularQuestions.length > 0 && (
              <p className="text-[11px] text-[#662D91] font-medium mt-1">
                {unreviewedRegularQuestions.length} unreviewed question(s) are waiting in Questions
                &amp; Review. Approve them before continuing.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unreviewedRegularQuestions.length > 0 && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('questions')}
                className="px-3.5 py-2 rounded-xl border border-[#662D91]/30 bg-white text-xs font-bold text-[#662D91] hover:bg-[#662D91]/5 whitespace-nowrap"
              >
                Review Pending Questions ({unreviewedRegularQuestions.length})
              </button>
            )}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction('presentation', `/api/competitions/${competitionId}/live/presentation`, {
                  mode: 'SCOREBOARD',
                })
              }
              className="px-3.5 py-2 rounded-xl border border-[#1F9D42]/40 bg-white text-xs font-bold text-[#1F9D42] hover:bg-emerald-100/60 whitespace-nowrap"
            >
              Show Scoreboard on TV
            </button>
            {competition.status !== 'completed' && (
              <button
                type="button"
                onClick={() => setFinaliseModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] whitespace-nowrap"
              >
                Finalise Competition
              </button>
            )}
          </div>
        </div>
      )}

      {/* MANDATORY MANUAL EVALUATION BLOCKING BANNER */}
      {currentQuestion && pendingEvaluationCount > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                COMPLETE ALL MANUAL EVALUATIONS BEFORE PROCEEDING.
              </p>
              <p className="text-xs text-amber-800 mt-0.5 tabular-nums">
                Pending: {pendingEvaluationCount} typed answer
                {pendingEvaluationCount === 1 ? '' : 's'} require Quizmaster evaluation before moving
                to the next question.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setManualEvalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Open Manual Answer Evaluation</span>
          </button>
        </div>
      )}

      {currentQuestion &&
        session.phase === 'answer_revealed' &&
        isCurrentTypedQuestion &&
        pendingEvaluationCount === 0 &&
        currentAnswers.length > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1F9D42] inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>ALL ANSWERS EVALUATED — READY FOR NEXT QUESTION</span>
            </span>
            <button
              type="button"
              onClick={() => setManualEvalOpen((v) => !v)}
              className="text-xs font-bold text-[#662D91] hover:underline"
            >
              {manualEvalOpen ? 'Hide Evaluation Panel' : 'Open Manual Answer Evaluation'}
            </button>
          </div>
        )}

      {currentQuestion && (manualEvalOpen || (session.phase === 'answer_revealed' && pendingEvaluationCount > 0)) && (
        <ManualEvaluationPanel
          question={currentQuestion}
          questionNumber={currentRegularIndex >= 0 ? currentRegularIndex + 1 : 1}
          answers={currentAnswers}
          summary={session.manualEvaluationSummary || null}
          phase={session.phase}
          allowDecimalMarks={competition.allowDecimalMarks ?? true}
          onEvaluate={handleEvaluateAnswer}
          onClose={() => setManualEvalOpen(false)}
        />
      )}

      {/* MAIN LIVE WORKSPACE: 8-Col Active Question & Instant Answer Overview + 4-Col Live Participant Monitor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS: Active Question + Live Submitted Answers Overview */}
        <div className="xl:col-span-8 space-y-5">
          {/* Active Question Stage */}
          <div className="bg-white border border-[#E2E8E4] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[#5A6165]">
                <span className="font-bold text-[#231F20]">Active Question Broadcast</span>
                {currentQuestion && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#662D91]">
                      {QUESTION_TYPE_LABELS[currentQuestion.questionType]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-medium text-[#1F9D42]">
                      {currentQuestion.originalMarks} Original Marks
                    </span>
                  </>
                )}
              </div>
              {currentQuestion && (
                <button
                  type="button"
                  onClick={() => setShowAnswerKey((s) => !s)}
                  className="text-xs font-medium text-[#5A6165] hover:text-[#231F20] inline-flex items-center gap-1"
                >
                  {showAnswerKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showAnswerKey ? 'Hide Answer Key' : 'Show Answer Key'}</span>
                </button>
              )}
            </div>

            {!currentQuestion ? (
              <div className="py-10 text-center space-y-2 border border-dashed border-[#E2E8E4] rounded-xl bg-[#F8FAF9]">
                <Clock className="w-6 h-6 text-[#5A6165] mx-auto" />
                <p className="text-sm font-bold text-[#231F20]">
                  Waiting to Start Competition
                </p>
                <p className="text-xs text-[#5A6165] max-w-md mx-auto">
                  Approved candidates are currently viewing the official NOOR SHOW 26 Welcome &amp;
                  Waiting screen. Click <strong>Start Quiz</strong> above to enter the full-screen
                  Live Control Room and display Question 1 across all devices.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {session.tieBreakerParticipantIds && session.tieBreakerParticipantIds.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-[#F04E23] font-medium">
                    Sudden-Death Tie-Breaker Active — Delivered exclusively to{' '}
                    {session.tieBreakerParticipantIds.length} tied finalist(s).
                  </div>
                )}

                <p className="text-lg font-bold text-[#231F20] leading-snug">
                  {currentQuestion.questionText}
                </p>

                {currentQuestion.mediaUrl && currentQuestion.mediaType === 'image' && (
                  <img
                    src={currentQuestion.mediaUrl}
                    alt="Active question media"
                    className="max-h-52 rounded-xl border border-[#E2E8E4] object-contain bg-[#F8FAF9]"
                  />
                )}
                {currentQuestion.mediaUrl && currentQuestion.mediaType === 'audio' && (
                  <audio controls src={currentQuestion.mediaUrl} className="w-full max-w-md" />
                )}

                {showAnswerKey && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1F9D42]">Official Answer Key: </span>
                      <span className="font-medium text-[#231F20]">
                        {typeof currentQuestion.correctAnswerJson === 'string'
                          ? currentQuestion.correctAnswerJson
                          : JSON.stringify(currentQuestion.correctAnswerJson)}
                      </span>
                    </div>
                    {currentQuestion.explanation && (
                      <span className="text-[#5A6165]">{currentQuestion.explanation}</span>
                    )}
                  </div>
                )}

                {/* Instant Option Distribution Breakdown */}
                {optionBreakdown && (
                  <div className="pt-2 space-y-2">
                    <p className="text-xs font-medium text-[#5A6165]">
                      Live Option Response Distribution
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {optionBreakdown.map((opt) => {
                        const isRevealedOrKey =
                          showAnswerKey || session.phase === 'answer_revealed';
                        const highlightGreen = opt.isCorrectOpt && isRevealedOrKey;
                        return (
                          <div
                            key={opt.id}
                            className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                              highlightGreen
                                ? 'border-[#1F9D42] bg-[#1F9D42] text-white'
                                : 'border-[#E2E8E4] bg-[#F8FAF9] text-[#231F20]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium truncate">
                                {currentQuestion.questionType !== 'true_false' && (
                                  <strong
                                    className={`mr-1.5 ${
                                      highlightGreen ? 'text-white' : 'text-[#662D91]'
                                    }`}
                                  >
                                    {opt.id}.
                                  </strong>
                                )}
                                {opt.text}
                              </span>
                              <span className="font-bold tabular-nums shrink-0">
                                {opt.count} ({opt.percent}%)
                              </span>
                            </div>
                            <div
                              className={`h-1.5 w-full rounded-full overflow-hidden ${
                                highlightGreen ? 'bg-white/30' : 'bg-[#E2E8E4]'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  highlightGreen
                                    ? 'bg-white'
                                    : opt.isCorrectOpt
                                      ? 'bg-[#1F9D42]'
                                      : 'bg-[#662D91]'
                                }`}
                                style={{ width: `${opt.percent}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Match the Following Side-by-Side Preview (Items Left, Options Right) */}
                {currentQuestion.questionType === 'match' &&
                  Array.isArray(currentQuestion.contentJson?.pairs) &&
                  currentQuestion.contentJson.pairs.length > 0 && (
                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6165]">
                          Items
                        </p>
                        {currentQuestion.contentJson.pairs.map((pair, idx) => (
                          <div
                            key={pair.id}
                            className="px-3 py-2 rounded-xl border border-[#E2E8E4] bg-[#F8FAF9] text-xs font-semibold text-[#231F20] flex items-center gap-2"
                          >
                            <span className="text-[#662D91] font-bold tabular-nums">
                              {idx + 1}.
                            </span>
                            <span>{pair.left}</span>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6165]">
                          Options
                        </p>
                        {deterministicShuffle(
                          currentQuestion.contentJson.pairs.map((p) => p.right),
                          currentQuestion.id * 31,
                        ).map((choice, idx) => (
                          <div
                            key={`${choice}-${idx}`}
                            className="px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] flex items-center gap-2"
                          >
                            <span className="text-[#5A6165] font-bold">
                              {String.fromCharCode(65 + idx)}.
                            </span>
                            <span>{choice}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* Instant Overview of Submitted Answers */}
          <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[#231F20]">
                  Instant Submitted Answers Overview
                </h4>
                <p className="text-xs text-[#5A6165] mt-0.5 tabular-nums">
                  {currentAnswers.length} of {eligibleCount} submitted
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {correctCurrentCount} correct ({currentAccuracy}% accuracy)
                  {fastestCorrect && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#1F9D42] font-medium">
                        Fastest Correct: Code {fastestCorrect.participantCode} (
                        {(fastestCorrect.elapsedMs / 1000).toFixed(2)}s)
                      </span>
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="text-[#1F9D42] font-medium">Original Marks Only</span>
              </div>
            </div>

            {/* Mobile Card View (< md) for Instant Submitted Answers */}
            <div className="md:hidden divide-y divide-[#E2E8E4]">
              {currentAnswers.length === 0 && session.phase !== 'answer_revealed' && (
                <p className="py-8 px-4 text-center text-xs text-[#5A6165]">
                  {currentQuestion
                    ? 'Awaiting incoming answers from connected candidate devices…'
                    : 'Start the competition or push a question to view live submissions here.'}
                </p>
              )}
              {currentAnswers
                .slice()
                .reverse()
                .map((ans) => (
                  <div key={`mob-ans-${ans.id}`} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded-lg bg-[#662D91]/10 font-bold text-[#662D91] tabular-nums shrink-0">
                          {ans.participantCode}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-[#231F20] truncate">
                            {ans.members.map((m) => m.candidateName).join(', ')}
                          </p>
                          <p className="text-[11px] text-[#5A6165] truncate">
                            {Array.from(
                              new Set(ans.members.map((m) => m.noorShowTeam).filter(Boolean)),
                            ).join(' · ')}
                          </p>
                        </div>
                      </div>
                      <span className="font-bold tabular-nums text-[#231F20] shrink-0">
                        {ans.evaluationStatus === 'pending_manual'
                          ? 'Pending'
                          : `${ans.totalMarks.toFixed(2)} / ${ans.originalMarks.toFixed(1)}`}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] font-medium text-[#231F20] break-words">
                      {currentQuestion
                        ? formatCandidateAnswerText(currentQuestion, ans.answerJson)
                        : typeof ans.answerJson === 'string'
                          ? ans.answerJson
                          : JSON.stringify(ans.answerJson)}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      {ans.evaluationStatus === 'pending_manual' ? (
                        <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending Evaluation</span>
                        </span>
                      ) : ans.evaluationStatus === 'manual_partial' ? (
                        <span className="text-sky-700 font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Partially Correct</span>
                        </span>
                      ) : ans.isCorrect ||
                        ans.evaluationStatus === 'auto_correct' ||
                        ans.evaluationStatus === 'manual_full' ? (
                        <span className="text-[#1F9D42] font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {ans.evaluationMethod === 'manual' ? 'Manual Full' : 'Auto Correct'}
                          </span>
                        </span>
                      ) : (
                        <span className="text-red-600 font-medium inline-flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>
                            {ans.evaluationStatus === 'manual_rejected' ? 'Rejected' : 'Incorrect'}
                          </span>
                        </span>
                      )}
                      <span className="tabular-nums text-[#5A6165]">
                        Time: {(ans.elapsedMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                  </div>
                ))}
              {session.phase === 'answer_revealed' &&
                currentQuestion &&
                participants
                  .filter((p) => {
                    const tbIds = session.tieBreakerParticipantIds;
                    if (Array.isArray(tbIds) && tbIds.length > 0 && !tbIds.includes(p.id)) {
                      return false;
                    }
                    return !answeredRegIds.has(p.id);
                  })
                  .map((p) => (
                    <div
                      key={`mob-unans-${p.id}`}
                      className="p-4 bg-[#F8FAF9]/70 text-[#5A6165] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#662D91]">
                          Code {p.participantCode || '—'} ·{' '}
                          <span className="font-medium text-[#231F20]">
                            {p.membersJson.map((m) => m.candidateName).join(', ')}
                          </span>
                        </span>
                        <span className="font-bold tabular-nums">0.00</span>
                      </div>
                      <p className="text-[11px]">Unanswered (Not Answered)</p>
                    </div>
                  ))}
            </div>

            {/* Desktop Table View (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Participant</th>
                    <th className="py-2.5 px-3">Submitted Answer</th>
                    <th className="py-2.5 px-3">Result</th>
                    <th className="py-2.5 px-3 text-right">Response Time</th>
                    <th className="py-2.5 px-3 text-right">Question Marks</th>
                    <th className="py-2.5 px-3 text-right">Awarded Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E4] text-xs">
                  {currentAnswers.length === 0 && session.phase !== 'answer_revealed' && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#5A6165]">
                        {currentQuestion
                          ? 'Awaiting incoming answers from connected candidate devices…'
                          : 'Start the competition or push a question to view live submissions here.'}
                      </td>
                    </tr>
                  )}
                  {currentAnswers
                    .slice()
                    .reverse()
                    .map((ans) => (
                      <tr key={ans.id} className="hover:bg-[#F8FAF9]/60">
                        <td className="py-3 px-3 font-bold text-[#662D91]">
                          {ans.participantCode}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#231F20]">
                            {ans.members.map((m) => m.candidateName).join(', ')}
                          </div>
                          <div className="text-[11px] text-[#5A6165]">
                            {Array.from(
                              new Set(ans.members.map((m) => m.noorShowTeam).filter(Boolean)),
                            ).join(' · ')}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-[#231F20] max-w-[200px] truncate">
                          {currentQuestion
                            ? formatCandidateAnswerText(currentQuestion, ans.answerJson)
                            : typeof ans.answerJson === 'string'
                              ? ans.answerJson
                              : JSON.stringify(ans.answerJson)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {ans.evaluationStatus === 'pending_manual' ? (
                            <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Pending Evaluation</span>
                            </span>
                          ) : ans.evaluationStatus === 'manual_partial' ? (
                            <span className="text-sky-700 font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Partially Correct</span>
                            </span>
                          ) : ans.isCorrect ||
                            ans.evaluationStatus === 'auto_correct' ||
                            ans.evaluationStatus === 'manual_full' ? (
                            <span className="text-[#1F9D42] font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {ans.evaluationMethod === 'manual' ? 'Manual Full' : 'Auto Correct'}
                              </span>
                            </span>
                          ) : (
                            <span className="text-red-600 font-medium inline-flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>
                                {ans.evaluationStatus === 'manual_rejected'
                                  ? 'Rejected'
                                  : 'Incorrect'}
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                          {(ans.elapsedMs / 1000).toFixed(2)}s
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#5A6165]">
                          {ans.originalMarks.toFixed(1)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-[#231F20]">
                          {ans.evaluationStatus === 'pending_manual'
                            ? 'Pending'
                            : ans.totalMarks.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  {session.phase === 'answer_revealed' &&
                    currentQuestion &&
                    participants
                      .filter((p) => {
                        const tbIds = session.tieBreakerParticipantIds;
                        if (Array.isArray(tbIds) && tbIds.length > 0 && !tbIds.includes(p.id)) {
                          return false;
                        }
                        return !answeredRegIds.has(p.id);
                      })
                      .map((p) => (
                        <tr key={`unans-${p.id}`} className="bg-[#F8FAF9]/70 text-[#5A6165]">
                          <td className="py-3 px-3 font-bold text-[#662D91]">
                            {p.participantCode || '—'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#231F20]">
                              {p.membersJson.map((m) => m.candidateName).join(', ')}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-medium text-[#5A6165]">Not Answered</td>
                          <td className="py-3 px-3 whitespace-nowrap font-medium text-[#5A6165]">
                            Unanswered
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">—</td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {currentQuestion.originalMarks.toFixed(1)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-bold">0.00</td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT 4 COLS: Integrity Incident Alerts + Connected Participants Monitor / Live Standings */}
        <div className="xl:col-span-4 space-y-5">
          {/* Integrity Alerts Card */}
          {pendingIncidents.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-red-700">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Integrity Lock Review Required ({pendingIncidents.length})</span>
              </div>
              <div className="space-y-2.5">
                {pendingIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="p-3 rounded-xl bg-white border border-red-200 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#662D91]">
                        Code {inc.participantCode}
                      </span>
                      <span className="text-[11px] text-[#5A6165] tabular-nums">
                        {new Date(inc.occurredAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-xs text-red-700 font-medium">
                      Event: {inc.incidentType.replace(/_/g, ' ')}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            `allow-${inc.id}`,
                            `/api/competitions/${competitionId}/incidents/${inc.id}/resolve`,
                            { action: 'allow' },
                            `Allowed re-entry for Code ${inc.participantCode}.`,
                          )
                        }
                        className="py-2 px-2.5 rounded-lg bg-[#1F9D42] text-white text-xs font-medium hover:opacity-95"
                      >
                        Allow Re-entry
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            `lock-${inc.id}`,
                            `/api/competitions/${competitionId}/incidents/${inc.id}/resolve`,
                            { action: 'keep_locked' },
                            `Kept Code ${inc.participantCode} locked.`,
                          )
                        }
                        className="py-2 px-2.5 rounded-lg border border-red-300 bg-white text-red-700 text-xs font-medium hover:bg-red-50"
                      >
                        Keep Locked
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Participants Monitor & Live Standings Switcher */}
          <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
            <div className="p-3 border-b border-[#E2E8E4] flex items-center gap-1 bg-[#F8FAF9]">
              <button
                type="button"
                onClick={() => setRightRailTab('participants')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 ${
                  rightRailTab === 'participants'
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#1F9D42]" />
                <span>Live Monitor ({onlineCount}/{participants.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setRightRailTab('standings')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 ${
                  rightRailTab === 'standings'
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 text-[#662D91]" />
                <span>Standings</span>
              </button>
            </div>

            {rightRailTab === 'participants' ? (
              <div>
                <div className="px-3.5 py-2.5 border-b border-[#E2E8E4] flex items-center gap-1 overflow-x-auto">
                  {(
                    [
                      ['all', `All (${participants.length})`],
                      ['online', `Online (${onlineCount})`],
                      ['answered', `Answered (${currentAnswers.length})`],
                      ['locked', `Locked (${lockedCount})`],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setParticipantFilter(val)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                        participantFilter === val
                          ? 'bg-[#231F20] text-white'
                          : 'text-[#5A6165] hover:bg-[#F2F5F3]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="max-h-[460px] overflow-y-auto divide-y divide-[#E2E8E4]">
                  {filteredParticipants.length === 0 && (
                    <p className="p-8 text-center text-xs text-[#5A6165]">
                      No approved participants in this view.
                    </p>
                  )}
                  {filteredParticipants.map((p) => {
                    const ans = currentAnswers.find((a) => a.registrationId === p.id);
                    const hasAnswered = Boolean(ans);
                    const isRevealed = session.phase === 'answer_revealed';
                    return (
                      <div
                        key={p.id}
                        className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#F8FAF9]/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#662D91]/10 text-[#662D91] font-bold text-xs flex items-center justify-center shrink-0">
                            {p.participantCode}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#231F20] truncate">
                              {p.membersJson.map((m) => m.candidateName).join(', ')}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-[#5A6165]">
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  p.isConnected ? 'text-[#1F9D42]' : 'text-[#5A6165]'
                                }`}
                              >
                                {p.isConnected ? (
                                  <Wifi className="w-3 h-3" />
                                ) : (
                                  <WifiOff className="w-3 h-3" />
                                )}
                                <span>{p.isConnected ? 'Online' : 'Offline'}</span>
                              </span>
                              <span aria-hidden="true">·</span>
                              {p.isLocked ? (
                                <span className="text-red-600 font-medium">Locked</span>
                              ) : isRevealed ? (
                                !ans ? (
                                  <span className="text-[#5A6165] font-medium">Unanswered</span>
                                ) : ans.evaluationStatus === 'pending_manual' ? (
                                  <span className="text-amber-700 font-bold">⏳ Pending Review</span>
                                ) : ans.evaluationStatus === 'manual_partial' ? (
                                  <span className="text-sky-700 font-bold">
                                    ◐ Partial ({ans.totalMarks})
                                  </span>
                                ) : ans.isCorrect ||
                                  ans.evaluationStatus === 'auto_correct' ||
                                  ans.evaluationStatus === 'manual_full' ? (
                                  <span className="text-[#1F9D42] font-bold">✓ Correct</span>
                                ) : (
                                  <span className="text-red-600 font-bold">✗ Incorrect</span>
                                )
                              ) : hasAnswered ? (
                                <span className="text-[#1F9D42] font-medium">Submitted</span>
                              ) : (
                                <span>{currentQuestion ? 'Thinking' : 'Ready'}</span>
                              )}
                            </div>
                            {isRevealed && currentQuestion && (
                              <p className="text-[11px] text-[#5A6165] truncate mt-0.5">
                                {ans
                                  ? formatCandidateAnswerText(currentQuestion, ans.answerJson)
                                  : 'Not Answered'}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              `lock-toggle-${p.id}`,
                              `/api/competitions/${competitionId}/registrations/${p.id}/lock-toggle`,
                              { lock: !p.isLocked },
                            )
                          }
                          className={`p-1.5 rounded-lg shrink-0 ${
                            p.isLocked
                              ? 'text-[#1F9D42] hover:bg-emerald-50'
                              : 'text-[#5A6165] hover:text-red-600 hover:bg-red-50'
                          }`}
                          title={p.isLocked ? 'Unlock participant' : 'Lock participant'}
                        >
                          {p.isLocked ? (
                            <Unlock className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="max-h-[480px] overflow-y-auto divide-y divide-[#E2E8E4]">
                <div className="px-4 py-2 bg-[#F8FAF9] text-[11px] text-[#5A6165]">
                  Staff-only live leaderboard (hidden from candidates)
                </div>
                {rankings.length === 0 && (
                  <p className="p-8 text-center text-xs text-[#5A6165]">
                    No scores recorded yet.
                  </p>
                )}
                {rankings.map((r) => (
                  <div
                    key={r.registrationId}
                    className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 text-center font-bold tabular-nums ${
                          r.rank === 1 ? 'text-[#1F9D42]' : 'text-[#5A6165]'
                        }`}
                      >
                        #{r.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-[#231F20] truncate">
                          Code {r.participantCode}
                          {r.isTied && (
                            <span className="ml-1.5 text-[10px] font-medium text-[#F04E23]">
                              (Tied)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#5A6165] truncate tabular-nums">
                          {r.teams.join(' · ')} · {r.correctCount}✓ {r.incorrectCount}✗{' '}
                          {r.unansweredCount}— · {(r.totalElapsedMs / 1000).toFixed(1)}s
                        </p>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <p className="font-bold text-[#231F20]">
                        {Number.isInteger(r.totalScore) ? r.totalScore : r.totalScore.toFixed(2)}{' '}
                        <span className="text-[10px] font-medium text-[#5A6165]">
                          ({r.percentage.toFixed(1)}%)
                        </span>
                      </p>
                      <p className="text-[10px] text-[#5A6165]">
                        Time {(r.totalElapsedMs / 1000).toFixed(2)}s
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* QUICK ADD LIVE QUESTION MODAL */}
      {quickAddOpen && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h4 className="text-base font-bold text-[#231F20]">Add Question During Live Quiz</h4>
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickAddSubmit} className="p-5 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={qaType}
                  onChange={(e) => {
                    const next = e.target.value as QuestionType;
                    setQaType(next);
                    if (next === 'true_false') setQaCorrect('true');
                    else if (next === 'mcq') setQaCorrect('A');
                    else setQaCorrect('');
                  }}
                  className="px-2.5 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl bg-white"
                >
                  <option value="mcq">Multiple Choice</option>
                  <option value="true_false">True / False</option>
                  <option value="one_word">One-word Answer</option>
                  <option value="fill_blank">Fill in the Blanks</option>
                  <option value="odd_one_out">Odd One Out</option>
                </select>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={qaTime}
                  onChange={(e) => setQaTime(Number(e.target.value))}
                  placeholder="Seconds"
                  className="px-3 py-2.5 text-base sm:text-xs tabular-nums border border-[#E2E8E4] rounded-xl"
                />
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={qaMarks}
                  onChange={(e) => setQaMarks(Number(e.target.value))}
                  placeholder="Marks"
                  className="px-3 py-2.5 text-base sm:text-xs tabular-nums border border-[#E2E8E4] rounded-xl"
                />
              </div>

              <textarea
                required
                rows={2}
                value={qaText}
                onChange={(e) => setQaText(e.target.value)}
                placeholder="Enter live question prompt…"
                className="w-full px-3 py-2 text-base sm:text-sm border border-[#E2E8E4] rounded-xl"
              />

              {(qaType === 'mcq' || qaType === 'odd_one_out') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    required
                    value={qaOptA}
                    onChange={(e) => setQaOptA(e.target.value)}
                    placeholder="Option A"
                    className="px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                  />
                  <input
                    required
                    value={qaOptB}
                    onChange={(e) => setQaOptB(e.target.value)}
                    placeholder="Option B"
                    className="px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                  />
                  <input
                    value={qaOptC}
                    onChange={(e) => setQaOptC(e.target.value)}
                    placeholder="Option C"
                    className="px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                  />
                  <input
                    value={qaOptD}
                    onChange={(e) => setQaOptD(e.target.value)}
                    placeholder="Option D"
                    className="px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  Correct Answer
                </label>
                {qaType === 'mcq' || qaType === 'odd_one_out' ? (
                  <select
                    value={qaCorrect}
                    onChange={(e) => setQaCorrect(e.target.value)}
                    className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl bg-white"
                  >
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    <option value="C">Option C</option>
                    <option value="D">Option D</option>
                  </select>
                ) : qaType === 'true_false' ? (
                  <select
                    value={qaCorrect}
                    onChange={(e) => setQaCorrect(e.target.value)}
                    className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl bg-white"
                  >
                    <option value="true">True</option>
                    <option value="false">False</option>
                  </select>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      required
                      value={qaCorrect}
                      onChange={(e) => setQaCorrect(e.target.value)}
                      placeholder="Official Correct Answer (e.g. Bengaluru)"
                      className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl"
                    />
                    <input
                      value={qaAcceptedAnswers}
                      onChange={(e) => setQaAcceptedAnswers(e.target.value)}
                      placeholder="Additional Accepted Answers (optional, comma or | separated)"
                      className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl"
                    />
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs text-[#231F20]">
                <input
                  type="checkbox"
                  checked={qaTieBreaker}
                  onChange={(e) => setQaTieBreaker(e.target.checked)}
                  className="w-4 h-4 accent-[#662D91]"
                />
                <span>Mark as Tie-Breaker Question</span>
              </label>

              <p className="text-[11px] text-[#5A6165]">
                New questions added here go to <strong>Questions &amp; Review</strong> first and must
                be reviewed and approved before they can be launched.
              </p>

              <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95"
                >
                  Save for Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUIZMASTER TIE-BREAKER DECISION MODAL */}
      {tieModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <div>
                <h4 className="text-base font-bold text-[#231F20]">Tie-Breaker Decision Desk</h4>
                <p className="text-xs text-[#5A6165]">
                  Quizmaster decides how to resolve tied standings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTieModalOpen(false)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
              {tiedGroups.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  There are currently no tied scores in the leaderboard. You can still push a
                  tie-breaker question or finalise the competition anytime.
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#231F20]">Detected Tied Standings</p>
                  {tiedGroups.map((g, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setSelectedTieGroupIdx(idx)}
                      className={`w-full min-h-[44px] p-3 rounded-xl border text-left text-xs flex items-center justify-between ${
                        selectedTieGroupIdx === idx
                          ? 'border-[#662D91] bg-[#662D91]/5'
                          : 'border-[#E2E8E4] bg-[#F8FAF9]'
                      }`}
                    >
                      <span>
                        <strong className="text-[#662D91]">Rank #{g.rank} Tie:</strong> Codes{' '}
                        {g.participantCodes.join(', ')}
                      </span>
                      <span className="font-bold tabular-nums">{g.score.toFixed(2)} pts</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Option 1: Launch Sudden-Death Tie-Breaker Question */}
              <div className="p-4 rounded-xl border border-[#E2E8E4] space-y-3">
                <p className="text-xs font-bold text-[#231F20]">
                  Option A · Launch Sudden-Death Tie-Breaker Question
                </p>
                <p className="text-[11px] text-[#5A6165]">
                  Pushes a dedicated tie-breaker question strictly to the tied participants above.
                </p>
                <select
                  value={selectedTbQuestionId}
                  onChange={(e) => setSelectedTbQuestionId(Number(e.target.value) || '')}
                  className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-lg bg-white"
                >
                  <option value="">Select a Tie-Breaker question…</option>
                  {tieBreakerQuestions.map((q) => (
                    <option key={q.id} value={q.id}>
                      [TB] {q.questionText.slice(0, 70)}
                    </option>
                  ))}
                  {regularQuestions.map((q) => (
                    <option key={q.id} value={q.id}>
                      Q{q.orderIndex}: {q.questionText.slice(0, 70)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedTbQuestionId}
                  onClick={async () => {
                    const targetIds = tiedGroups[selectedTieGroupIdx]?.registrationIds || null;
                    await runAction(
                      'tb-launch',
                      `/api/competitions/${competitionId}/live/question`,
                      {
                        questionId: Number(selectedTbQuestionId),
                        tieBreakerParticipantIds: targetIds,
                      },
                      'Sudden-death tie-breaker question launched!',
                    );
                    setTieModalOpen(false);
                  }}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#662D91] text-white text-xs font-medium hover:bg-[#55247A] disabled:opacity-40"
                >
                  Push Sudden-Death Question to Tied Participants
                </button>
              </div>

              {/* Option B & C: Resolve during Finalisation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setFinaliseMethod('answering_time');
                    setTieModalOpen(false);
                    setFinaliseModalOpen(true);
                  }}
                  className="p-3 rounded-xl border border-[#E2E8E4] text-left hover:bg-[#F8FAF9]"
                >
                  <p className="text-xs font-bold text-[#1F9D42]">
                    Option B · Answering Time Tie-Break
                  </p>
                  <p className="text-[11px] text-[#5A6165] mt-0.5">
                    Break equal-mark ties strictly by lowest cumulative answering time.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFinaliseMethod('shared_rank');
                    setTieModalOpen(false);
                    setFinaliseModalOpen(true);
                  }}
                  className="p-3 rounded-xl border border-[#E2E8E4] text-left hover:bg-[#F8FAF9]"
                >
                  <p className="text-xs font-bold text-[#231F20]">Option C · Shared Ranks</p>
                  <p className="text-[11px] text-[#5A6165] mt-0.5">
                    Accept equal rankings and preserve shared podium positions.
                  </p>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FINALISE COMPETITION MODAL */}
      {finaliseModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h4 className="text-base font-bold text-[#231F20]">Finalise Competition</h4>
              <button
                type="button"
                onClick={() => setFinaliseModalOpen(false)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <p className="text-xs text-[#5A6165] leading-relaxed">
                Finalising ends the active session and records an immutable versioned snapshot of
                all rankings, Original Marks totals, total answering times, and NOOR SHOW Team
                standings. You can resume later if additional rounds are needed.
              </p>

              {tiedGroups.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {tiedGroups.length} tie group(s) detected. Choose your preferred tie resolution
                    method below.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  Tie Resolution Policy
                </label>
                <select
                  value={finaliseMethod}
                  onChange={(e) => setFinaliseMethod(e.target.value as TieBreakerMethod)}
                  className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl bg-white"
                >
                  <option value="answering_time">
                    Break Equal Marks by Lowest Total Answering Time
                  </option>
                  <option value="sudden_death">Sudden-Death Tie-Breaker Score</option>
                  <option value="shared_rank">Confirm Shared Ranks</option>
                  <option value="none">Standard Ranking</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  Official Notes (Optional)
                </label>
                <input
                  type="text"
                  value={finaliseNotes}
                  onChange={(e) => setFinaliseNotes(e.target.value)}
                  placeholder="e.g. Official Final Round Results"
                  className="w-full px-3 py-2.5 text-base sm:text-xs border border-[#E2E8E4] rounded-xl"
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFinaliseModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    const ok = await runAction(
                      'finalise',
                      `/api/competitions/${competitionId}/live/finalise`,
                      { tieBreakerMethod: finaliseMethod, notes: finaliseNotes },
                      'Competition finalised! Official snapshot saved to Competition History.',
                    );
                    if (ok) {
                      setFinaliseModalOpen(false);
                      exitFullscreenSafely();
                      setControlRoomOpen(false);
                    }
                  }}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95"
                >
                  Confirm &amp; Finalise
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEDICATED FULL-SCREEN QUIZMASTER LIVE CONTROL ROOM (80/20 HORIZONTAL DESKTOP SPLIT) */}
      {controlRoomOpen && data && (
        <QuizmasterLiveControlRoom
          competition={competition}
          session={session}
          questions={questions}
          participants={participants}
          answers={data.answers}
          incidents={data.incidents}
          rankings={rankings}
          remainingMs={remainingMs}
          wsConnected={wsConnected}
          busyAction={busyAction}
          error={error}
          onStartTimer={async () => {
            await runAction(
              'start-timer',
              `/api/competitions/${competitionId}/live/start-timer`,
            );
          }}
          onStopTimer={async () => {
            await runAction(
              'stop-timer',
              `/api/competitions/${competitionId}/live/stop-timer`,
            );
          }}
          onRevealAnswer={async () => {
            await runAction(
              'reveal-answer',
              `/api/competitions/${competitionId}/live/reveal-answer`,
            );
          }}
          onNextQuestion={async (nextQuestionId) => {
            await runAction('next-question', `/api/competitions/${competitionId}/live/question`, {
              questionId: nextQuestionId,
              direction: 'next',
              requireRevealed: true,
            });
          }}
          onEvaluateAnswer={handleEvaluateAnswer}
          onResolveIncident={async (incidentId, action) => {
            await runAction(
              `resolve-${incidentId}`,
              `/api/competitions/${competitionId}/incidents/${incidentId}/resolve`,
              { action },
            );
          }}
          onOpenFinalise={() => setFinaliseModalOpen(true)}
          onOpenTieBreaker={() => setTieModalOpen(true)}
          onTogglePresentationMode={async (nextMode) => {
            await runAction(
              'presentation',
              `/api/competitions/${competitionId}/live/presentation`,
              { mode: nextMode },
            );
          }}
          onExitControlRoom={() => {
            exitFullscreenSafely();
            setControlRoomOpen(false);
          }}
        />
      )}
    </div>
  );
};
