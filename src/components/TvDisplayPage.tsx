import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, PauseCircle, Trophy } from 'lucide-react';
import { buildWsUrl, publicFetch } from '../lib/api.ts';
import { FourPointStar, NoorIcon, NoorLogoLockup } from './NoorBrand.tsx';
import { LiveQuestionDisplay } from './LiveQuestionDisplay.tsx';
import type {
  CompetitionMode,
  CompetitionStatus,
  LiveSessionState,
} from '../types/quiz.ts';

interface TvCompetitionInfo {
  id: number;
  name: string;
  description: string;
  category: string;
  mode: CompetitionMode;
  teamSize: number;
  status: CompetitionStatus;
}

interface TvParticipantItem {
  id: number;
  participantCode: string;
}

interface TvPayload {
  competition: TvCompetitionInfo;
  session: LiveSessionState;
  participants: TvParticipantItem[];
  answeredRegistrationIds: number[];
}

interface TvDisplayPageProps {
  tvToken: string;
}

export const TvDisplayPage: React.FC<TvDisplayPageProps> = ({ tvToken }) => {
  const [data, setData] = useState<TvPayload | null>(null);
  const [answeredIds, setAnsweredIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const serverOffsetRef = useRef(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const activeQuestionIdRef = useRef<number | null>(null);

  const loadTvState = useCallback(async () => {
    try {
      const res = await publicFetch<TvPayload>(`/api/tv/${encodeURIComponent(tvToken)}`);
      serverOffsetRef.current = res.session.serverNow - Date.now();
      activeQuestionIdRef.current = res.session.currentQuestionId;
      setData(res);
      setAnsweredIds(new Set(res.answeredRegistrationIds || []));
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect to live competition display.',
      );
    } finally {
      setLoading(false);
    }
  }, [tvToken]);

  useEffect(() => {
    setLoading(true);
    loadTvState();
  }, [loadTvState]);

  const compId = data?.competition.id;

  // Authoritative read-only WebSocket listener with automatic state restoration on reconnect
  useEffect(() => {
    if (!compId) return;

    let ws: WebSocket | null = null;
    let alive = true;
    let reconnectTimer: number | null = null;
    let hasConnectedOnce = false;

    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(
        buildWsUrl({
          role: 'tv',
          competitionId: compId,
          token: tvToken,
        }),
      );

      ws.onopen = () => {
        if (!alive) return;
        setWsConnected(true);
        if (hasConnectedOnce) {
          // Restore exact question, timer state, response ticks & reveal state after disconnect
          loadTvState();
        }
        hasConnectedOnce = true;
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.serverNow) {
            serverOffsetRef.current = msg.serverNow - Date.now();
          }

          if (msg.type === 'session:updated' && msg.session) {
            const nextSession: LiveSessionState = msg.session;
            const prevQId = activeQuestionIdRef.current;
            activeQuestionIdRef.current = nextSession.currentQuestionId;

            setData((prev) =>
              prev
                ? {
                    ...prev,
                    competition: {
                      ...prev.competition,
                      status: nextSession.status,
                    },
                    session: nextSession,
                  }
                : prev,
            );

            if (prevQId !== nextSession.currentQuestionId) {
              setAnsweredIds(new Set());
              loadTvState();
            }
          } else if (msg.type === 'tv:answer_recorded') {
            if (
              typeof msg.registrationId === 'number' &&
              msg.questionId === activeQuestionIdRef.current
            ) {
              setAnsweredIds((prev) => {
                if (prev.has(msg.registrationId)) return prev;
                const next = new Set(prev);
                next.add(msg.registrationId);
                return next;
              });
            }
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
          } else if (msg.type === 'tv:participants_updated') {
            loadTvState();
          }
        } catch {
          // ignore malformed messages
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
  }, [compId, tvToken, loadTvState]);

  // Gentle fallback sync if WebSocket drops
  useEffect(() => {
    if (wsConnected) return;
    const t = window.setInterval(() => {
      loadTvState();
    }, 8000);
    return () => clearInterval(t);
  }, [wsConnected, loadTvState]);

  // Synchronized countdown timer driven strictly by server timestamps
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
        const now = Date.now() + serverOffsetRef.current;
        const started = new Date(sess.questionStartedAt).getTime();
        return Math.max(0, sess.questionDurationMs - (now - started));
      }
      return 0;
    };

    setRemainingMs(computeRemaining());
    if (sess.phase !== 'question_open') return;
    const t = window.setInterval(() => setRemainingMs(computeRemaining()), 100);
    return () => clearInterval(t);
  }, [
    data?.session?.phase,
    data?.session?.questionStartedAt,
    data?.session?.questionDurationMs,
    data?.session?.pausedRemainingMs,
  ]);

  const displayedParticipants = useMemo(() => {
    if (!data) return [];
    const tbIds = data.session.tieBreakerParticipantIds;
    if (Array.isArray(tbIds) && tbIds.length > 0) {
      const allowed = new Set(tbIds);
      return data.participants.filter((p) => allowed.has(p.id));
    }
    return data.participants;
  }, [data]);

  if (loading) {
    return (
      <div className="min-h-dvh w-full bg-[#F8FAF9] flex flex-col items-center justify-center p-6 sm:p-8 gap-4">
        <NoorIcon className="w-16 h-16 sm:w-20 sm:h-20 animate-pulse" />
        <p className="text-base sm:text-lg font-medium text-[#5A6165] text-center">
          Connecting to NOOR SHOW 26 Display…
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-dvh w-full bg-[#F8FAF9] flex flex-col items-center justify-center p-6 sm:p-8 text-center space-y-4">
        <NoorLogoLockup />
        <p className="text-base sm:text-lg font-bold text-red-600">
          {error || 'TV Display link not found or invalid.'}
        </p>
      </div>
    );
  }

  const { competition, session } = data;
  const effectiveMode =
    session.presentationMode ||
    (competition.status === 'completed' || session.phase === 'completed'
      ? 'COMPLETED'
      : competition.status === 'upcoming' || session.phase === 'waiting'
        ? 'WELCOME'
        : session.phase === 'paused' || competition.status === 'paused'
          ? 'PAUSED'
          : session.phase === 'answer_revealed'
            ? 'ANSWER_REVEAL'
            : 'QUESTION');

  const isScoreboardMode = effectiveMode === 'SCOREBOARD';
  const isWaiting = effectiveMode === 'WELCOME';
  const isCompleted = effectiveMode === 'COMPLETED';
  const isPaused = effectiveMode === 'PAUSED' || session.phase === 'paused' || competition.status === 'paused';

  // ==================== 1. WELCOME SCREEN (BEFORE QUIZ STARTS) ====================
  if (isWaiting) {
    return (
      <div className="min-h-dvh w-full bg-[#F8FAF9] flex flex-col">
        <div className="h-2.5 w-full bg-noor-gradient-horizontal" />
        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-8 sm:py-12 text-center max-w-5xl mx-auto w-full space-y-8 sm:space-y-10">
          <div className="sm:scale-125 lg:scale-150">
            <NoorLogoLockup />
          </div>

          <div className="w-full bg-white border border-[#E2E8E4] rounded-3xl px-6 py-10 sm:px-14 sm:py-16 shadow-sm space-y-5 sm:space-y-6">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 text-sm sm:text-xl font-bold text-[#662D91]">
              <FourPointStar className="w-5 h-5" gradient="green" />
              <span>{competition.name}</span>
              <span aria-hidden="true" className="text-[#CBD5CE]">
                ·
              </span>
              <span className="text-[#5A6165] font-medium">{competition.category}</span>
            </div>

            <h1 className="text-3xl sm:text-6xl lg:text-7xl font-bold text-[#231F20] tracking-tight leading-tight">
              WELCOME TO NOOR SHOW 26!
            </h1>

            <p className="text-xl sm:text-3xl lg:text-4xl font-bold text-[#1F9D42] tracking-tight">
              GET READY FOR THE CHALLENGE!
            </p>

            <p className="text-base sm:text-2xl text-[#5A6165] font-medium max-w-3xl mx-auto pt-2">
              &ldquo;Test your knowledge. Think fast. Give it your best!&rdquo;
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2. COMPLETION SCREEN (AFTER FINALISE) ====================
  if (isCompleted) {
    return (
      <div className="min-h-dvh w-full bg-[#F8FAF9] flex flex-col">
        <div className="h-2.5 w-full bg-noor-gradient-horizontal" />
        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-8 sm:py-12 text-center max-w-4xl mx-auto w-full space-y-8 sm:space-y-10">
          <div className="sm:scale-125">
            <NoorLogoLockup />
          </div>

          <div className="w-full bg-white border border-[#E2E8E4] rounded-3xl px-6 sm:px-10 py-10 sm:py-14 shadow-sm space-y-5">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-[#1F9D42]">
              <Trophy className="w-8 h-8 sm:w-10 sm:h-10" />
            </div>
            <p className="text-base sm:text-lg font-bold text-[#662D91]">{competition.name}</p>
            <h1 className="text-2xl sm:text-5xl font-bold text-[#231F20] tracking-tight">
              COMPETITION COMPLETED
            </h1>
            <p className="text-base sm:text-xl text-[#5A6165] max-w-2xl mx-auto">
              Thank you for participating in NOOR SHOW 26! Official results will be announced by the
              Quizmaster.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 3. LIVE PRESENTATION DISPLAY (READ-ONLY) ====================
  const currentQuestion = session.currentQuestion;
  const eligibleCount = displayedParticipants.length;
  const answeredCount = displayedParticipants.filter((p) => answeredIds.has(p.id)).length;
  const allAnswered =
    Boolean(session.allParticipantsAnswered) ||
    (eligibleCount > 0 && answeredCount >= eligibleCount);

  return (
    <div
      className="min-h-dvh lg:h-dvh w-full bg-[#F8FAF9] flex flex-col lg:flex-row lg:overflow-hidden"
      role="region"
      aria-label="NOOR SHOW 26 Live TV Display"
    >
      {/* LEFT MAIN STAGE (~78% Desktop Width): Large-Format Question & Options */}
      <div className="w-full lg:w-[78%] flex flex-col min-h-0 lg:overflow-y-auto">
        <header className="bg-white border-b border-[#E2E8E4] px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3 sm:gap-4 shrink-0">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <NoorLogoLockup compact />
            <span className="hidden sm:inline text-[#CBD5CE]" aria-hidden="true">
              |
            </span>
            <span className="text-sm sm:text-lg font-bold text-[#231F20] truncate">
              {competition.name}
            </span>
            <span className="hidden md:inline text-xs font-medium text-[#662D91] whitespace-nowrap">
              {competition.category}
            </span>
          </div>

          <span
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              wsConnected ? 'text-[#1F9D42]' : 'text-[#F58220]'
            }`}
          >
            {wsConnected ? 'Live Synced' : 'Reconnecting…'}
          </span>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8 space-y-6">
          {isPaused && !isScoreboardMode && (
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-center justify-center gap-3 text-center">
              <PauseCircle className="w-6 h-6 sm:w-7 sm:h-7 text-[#F58220] shrink-0" />
              <div>
                <p className="text-base sm:text-xl font-bold text-[#231F20]">
                  COMPETITION PAUSED BY QUIZMASTER
                </p>
                <p className="text-xs sm:text-sm text-[#5A6165]">
                  Timer and submissions are temporarily paused.
                </p>
              </div>
            </div>
          )}

          {isScoreboardMode ? (
            <div className="bg-white border border-[#E2E8E4] rounded-3xl overflow-hidden shadow-sm">
              <div className="px-5 sm:px-8 py-5 sm:py-6 border-b border-[#E2E8E4] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#662D91]">
                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-[#F58220]" />
                    <span>NOOR SHOW 26 LIVE SCOREBOARD</span>
                  </div>
                  <h2 className="text-xl sm:text-3xl font-bold text-[#231F20] mt-1">
                    {competition.name} — Total Marks
                  </h2>
                </div>
                {currentQuestion && (
                  <span className="text-xs sm:text-base font-bold text-[#5A6165] tabular-nums">
                    Question {session.questionNumber || currentQuestion.orderIndex} of{' '}
                    {session.totalQuestions || 1}
                    {session.phase === 'question_open' && ` · ${(remainingMs / 1000).toFixed(1)}s`}
                  </span>
                )}
              </div>

              <div className="p-4 sm:p-8">
                {!session.tvScoreboard || session.tvScoreboard.length === 0 ? (
                  <p className="py-12 text-center text-base sm:text-lg text-[#5A6165]">
                    No registered participants yet.
                  </p>
                ) : (
                  <div className="border border-[#E2E8E4] rounded-2xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#F8FAF9] border-b border-[#E2E8E4] text-xs sm:text-sm font-semibold text-[#5A6165]">
                        <tr>
                          <th className="py-3.5 sm:py-4 px-5 sm:px-8">Participant Code</th>
                          <th className="py-3.5 sm:py-4 px-5 sm:px-8 text-right">Total Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8E4]">
                        {session.tvScoreboard.map((row) => (
                          <tr key={row.registrationId} className="hover:bg-[#F8FAF9]/60">
                            <td className="py-4 sm:py-5 px-5 sm:px-8 text-xl sm:text-3xl font-bold text-[#662D91] tabular-nums">
                              {row.participantCode}
                            </td>
                            <td className="py-4 sm:py-5 px-5 sm:px-8 text-right text-xl sm:text-3xl font-bold text-[#1F9D42] tabular-nums">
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
              <LiveQuestionDisplay
                viewerRole="tv"
                largeDesktop
                question={currentQuestion}
                questionNumber={session.questionNumber || currentQuestion.orderIndex}
                totalQuestions={session.totalQuestions || 1}
                phase={session.phase}
                remainingMs={remainingMs}
                durationMs={session.questionDurationMs || currentQuestion.timeLimitSec * 1000}
                isPaused={isPaused}
                allParticipantsAnswered={allAnswered}
              />
              {session.questionsCompleted && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[#662D91]/5 border-2 border-[#662D91] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Trophy className="w-6 h-6 text-[#662D91] shrink-0" />
                    <div>
                      <p className="text-base sm:text-lg font-bold text-[#662D91] tracking-tight">
                        QUESTIONS COMPLETED
                      </p>
                      <p className="text-xs sm:text-sm text-[#231F20]">
                        All approved competition questions have been presented. Waiting for the
                        Quizmaster to show final standings or finalise results.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-[#E2E8E4] rounded-3xl p-16 text-center space-y-3">
              <NoorIcon className="w-12 h-12 mx-auto" />
              <p className="text-2xl font-bold text-[#231F20]">Stand By</p>
              <p className="text-base text-[#5A6165]">
                Preparing the next official competition question…
              </p>
            </div>
          )}
        </main>
      </div>

      {/* RIGHT READ-ONLY PARTICIPANT RESPONSE MONITORING (~22% Desktop Width) */}
      <aside className="w-full lg:w-[22%] bg-white border-t lg:border-t-0 lg:border-l border-[#E2E8E4] flex flex-col shrink-0">
        <div className="p-5 border-b border-[#E2E8E4] flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#231F20] uppercase tracking-wider">
            Responses
          </h3>
          <span className="text-base font-bold text-[#1F9D42] tabular-nums whitespace-nowrap">
            {answeredCount} / {eligibleCount} Answered
          </span>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {allAnswered && session.phase === 'question_closed' && (
            <div className="p-3 rounded-xl bg-emerald-50 border-2 border-[#1F9D42] text-center space-y-0.5">
              <p className="text-xs font-bold text-[#1F9D42] tracking-tight">
                ALL PARTICIPANTS HAVE ANSWERED!
              </p>
              <p className="text-[11px] text-[#231F20]">Timer stopped automatically</p>
            </div>
          )}

          {displayedParticipants.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5A6165]">
              No registered participants yet.
            </p>
          ) : (
            <div className="grid grid-cols-4 lg:grid-cols-3 gap-2.5">
              {displayedParticipants.map((p) => {
                const submitted = answeredIds.has(p.id);
                return (
                  <div
                    key={p.id}
                    className={`h-12 px-2 rounded-xl border flex items-center justify-center gap-1.5 text-base font-bold tabular-nums transition-colors ${
                      submitted
                        ? 'bg-emerald-50 border-[#1F9D42] text-[#1F9D42]'
                        : 'bg-[#F8FAF9] border-[#E2E8E4] text-[#5A6165]'
                    }`}
                  >
                    <span>{p.participantCode}</span>
                    {submitted && (
                      <Check className="w-4 h-4 text-[#1F9D42] shrink-0" strokeWidth={3} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
