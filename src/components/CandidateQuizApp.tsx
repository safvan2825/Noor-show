import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Maximize2,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { buildWsUrl, publicFetch } from '../lib/api.ts';
import { FourPointStar, NoorIcon, NoorLogoLockup } from './NoorBrand.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import {
  LiveQuestionDisplay,
  deterministicShuffle,
  formatCandidateAnswerText,
  formatCorrectAnswerText,
} from './LiveQuestionDisplay.tsx';
import {
  type AnswerEvaluationMethod,
  type AnswerEvaluationStatus,
  type LiveSessionState,
  type QuestionOption,
  type QuestionRecord,
  type RegistrationMember,
} from '../types/quiz.ts';

interface CandidateQuizAppProps {
  qrToken: string;
  initialPasscode?: string;
  onExitToPortal?: () => void;
}

interface JoinCompInfo {
  id: number;
  name: string;
  description: string;
  mode: 'individual' | 'team';
  teamSize: number;
  status: string;
}

interface CandidateRegState {
  id: number;
  competitionId: number;
  membersJson: RegistrationMember[];
  requestStatus: 'waiting' | 'sent_verified' | 'sent_not_verified' | 'approved' | 'rejected';
  participantCode: string | null;
  isLocked: boolean;
  lockReason: string | null;
}


export const CandidateQuizApp: React.FC<CandidateQuizAppProps> = ({
  qrToken,
  initialPasscode,
  onExitToPortal,
}) => {
  const storageKey = `ns26_cand_${qrToken}`;

  const [competition, setCompetition] = useState<JoinCompInfo | null>(null);
  const [passcode, setPasscode] = useState(initialPasscode || '');
  const [passcodeVerified, setPasscodeVerified] = useState(false);
  const [admissionInputs, setAdmissionInputs] = useState<string[]>(['']);
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [registration, setRegistration] = useState<CandidateRegState | null>(null);
  const [liveSession, setLiveSession] = useState<LiveSessionState | null>(null);
  const [submittedQuestionIds, setSubmittedQuestionIds] = useState<Set<number>>(new Set());
  const [candidateAnswersByQ, setCandidateAnswersByQ] = useState<
    Record<
      number,
      {
        questionId: number;
        answerJson: unknown;
        isCorrect?: boolean;
        evaluationMethod?: AnswerEvaluationMethod | null;
        evaluationStatus?: AnswerEvaluationStatus | null;
        originalMarks?: number;
        totalMarks?: number;
        submittedAt?: string;
      }
    >
  >({});

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Answer drafts for all 10 question types
  const [singleChoice, setSingleChoice] = useState('');
  const [multiChoice, setMultiChoice] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [matchAnswers, setMatchAnswers] = useState<Record<string, string>>({});
  const [orderList, setOrderList] = useState<QuestionOption[]>([]);

  // Synchronized countdown timer
  const serverOffsetRef = useRef(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const incidentCooldownRef = useRef(0);

  // 1. Load competition info from qrToken
  useEffect(() => {
    let active = true;
    setLoading(true);
    publicFetch<{ competition: JoinCompInfo }>(`/api/join/${qrToken}`)
      .then((res) => {
        if (!active) return;
        setCompetition(res.competition);
        const count = res.competition.mode === 'team' ? res.competition.teamSize : 1;
        setAdmissionInputs(Array.from({ length: count }, () => ''));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Competition link not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [qrToken]);

  // If initialPasscode was provided from Portal Entry, auto-verify it
  useEffect(() => {
    if (initialPasscode && competition && !passcodeVerified && !sessionToken) {
      publicFetch<{ verified: boolean }>(`/api/join/${qrToken}/verify-passcode`, {
        method: 'POST',
        body: JSON.stringify({ passcode: initialPasscode }),
      })
        .then(() => setPasscodeVerified(true))
        .catch(() => {});
    }
  }, [initialPasscode, competition, qrToken, passcodeVerified, sessionToken]);

  // 2. Restore candidate session & connect WebSocket once sessionToken exists
  const refreshSession = async (tok: string) => {
    try {
      const data = await publicFetch<{
        competition: JoinCompInfo;
        registration: CandidateRegState;
        session: LiveSessionState;
        existingAnswer: {
          questionId: number;
          answerJson: unknown;
          submittedAt?: string;
          isCorrect?: boolean;
          evaluationMethod?: AnswerEvaluationMethod | null;
          evaluationStatus?: AnswerEvaluationStatus | null;
          originalMarks?: number;
          totalMarks?: number;
        } | null;
      }>('/api/candidate/session', {
        headers: { 'x-candidate-token': tok },
      });
      serverOffsetRef.current = data.session.serverNow - Date.now();
      setCompetition(data.competition);
      setRegistration(data.registration);
      setLiveSession(data.session);
      if (data.existingAnswer) {
        const ans = data.existingAnswer;
        setSubmittedQuestionIds((prev) => new Set(prev).add(ans.questionId));
        setCandidateAnswersByQ((prev) => {
          const prior = prev[ans.questionId];
          return {
            ...prev,
            [ans.questionId]: {
              questionId: ans.questionId,
              answerJson: ans.answerJson,
              submittedAt: ans.submittedAt,
              ...(typeof ans.isCorrect === 'boolean'
                ? { isCorrect: ans.isCorrect }
                : typeof prior?.isCorrect === 'boolean'
                  ? { isCorrect: prior.isCorrect }
                  : {}),
              ...(ans.evaluationMethod
                ? { evaluationMethod: ans.evaluationMethod }
                : prior?.evaluationMethod
                  ? { evaluationMethod: prior.evaluationMethod }
                  : {}),
              ...(ans.evaluationStatus
                ? { evaluationStatus: ans.evaluationStatus }
                : prior?.evaluationStatus
                  ? { evaluationStatus: prior.evaluationStatus }
                  : {}),
              ...(typeof ans.originalMarks === 'number'
                ? { originalMarks: ans.originalMarks }
                : typeof prior?.originalMarks === 'number'
                  ? { originalMarks: prior.originalMarks }
                  : {}),
              ...(typeof ans.totalMarks === 'number'
                ? { totalMarks: ans.totalMarks }
                : typeof prior?.totalMarks === 'number'
                  ? { totalMarks: prior.totalMarks }
                  : {}),
            },
          };
        });
      }
    } catch {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      setSessionToken(null);
      setRegistration(null);
    }
  };

  useEffect(() => {
    if (!sessionToken || !competition) return;
    refreshSession(sessionToken);

    let ws: WebSocket | null = null;
    let alive = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(
        buildWsUrl({
          role: 'candidate',
          competitionId: competition.id,
          token: sessionToken,
        }),
      );

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.serverNow) {
            serverOffsetRef.current = msg.serverNow - Date.now();
          }
          if (msg.type === 'registration:approved') {
            setRegistration((prev) =>
              prev
                ? {
                    ...prev,
                    requestStatus: 'approved',
                    participantCode: msg.participantCode,
                    isLocked: false,
                  }
                : msg.registration,
            );
            refreshSession(sessionToken);
          } else if (msg.type === 'registration:rejected') {
            setRegistration((prev) => (prev ? { ...prev, requestStatus: 'rejected' } : prev));
          } else if (msg.type === 'registration:unlocked') {
            setRegistration((prev) =>
              prev ? { ...prev, isLocked: false, lockReason: null } : prev,
            );
            refreshSession(sessionToken);
          } else if (msg.type === 'registration:kept_locked') {
            setRegistration((prev) => (prev ? { ...prev, isLocked: true } : prev));
          } else if (
            (msg.type === 'candidate:answer_revealed' || msg.type === 'candidate:answer_evaluated') &&
            typeof msg.questionId === 'number'
          ) {
            if (msg.answer) {
              setSubmittedQuestionIds((prev) => new Set(prev).add(msg.questionId));
              setCandidateAnswersByQ((prev) => {
                const prior = prev[msg.questionId];
                return {
                  ...prev,
                  [msg.questionId]: {
                    questionId: msg.questionId,
                    answerJson: msg.answer.answerJson ?? prior?.answerJson,
                    isCorrect: Boolean(msg.answer.isCorrect),
                    evaluationMethod: msg.answer.evaluationMethod ?? prior?.evaluationMethod ?? null,
                    evaluationStatus: msg.answer.evaluationStatus ?? prior?.evaluationStatus ?? null,
                    originalMarks:
                      typeof msg.answer.originalMarks === 'number'
                        ? msg.answer.originalMarks
                        : prior?.originalMarks,
                    totalMarks:
                      typeof msg.answer.totalMarks === 'number'
                        ? msg.answer.totalMarks
                        : prior?.totalMarks,
                    submittedAt: msg.answer.submittedAt ?? prior?.submittedAt,
                  },
                };
              });
            }
          } else if (msg.type === 'session:updated' && msg.session) {
            setLiveSession(msg.session);
            if (msg.session.phase === 'answer_revealed') {
              refreshSession(sessionToken);
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!alive) return;
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [sessionToken, competition?.id]);

  // Reset answer inputs whenever a new question appears
  const currentQuestion: QuestionRecord | null = liveSession?.currentQuestion || null;
  useEffect(() => {
    if (!currentQuestion) return;
    setSingleChoice('');
    setMultiChoice([]);
    setTextAnswer('');
    setMatchAnswers({});
    setError(null);
    if (
      currentQuestion.questionType === 'order' &&
      Array.isArray(currentQuestion.contentJson?.items)
    ) {
      setOrderList(
        deterministicShuffle(currentQuestion.contentJson.items, currentQuestion.id * 17),
      );
    } else {
      setOrderList([]);
    }
  }, [currentQuestion?.id]);

  // Synchronized countdown timer
  useEffect(() => {
    if (!liveSession) {
      setRemainingMs(0);
      return;
    }
    const calc = () => {
      if (liveSession.phase === 'question_ready') {
        return Math.max(0, liveSession.questionDurationMs || 0);
      }
      if (liveSession.phase === 'paused') return Math.max(0, liveSession.pausedRemainingMs ?? 0);
      if (liveSession.phase === 'question_open' && liveSession.questionStartedAt) {
        const now = Date.now() + serverOffsetRef.current;
        const start = new Date(liveSession.questionStartedAt).getTime();
        return Math.max(0, liveSession.questionDurationMs - (now - start));
      }
      return 0;
    };
    setRemainingMs(calc());
    if (liveSession.phase !== 'question_open') return;
    const t = window.setInterval(() => setRemainingMs(calc()), 100);
    return () => clearInterval(t);
  }, [
    liveSession?.phase,
    liveSession?.questionStartedAt,
    liveSession?.questionDurationMs,
    liveSession?.pausedRemainingMs,
  ]);

  // Anti-switch / focus-loss detection during active running quiz
  useEffect(() => {
    if (
      !sessionToken ||
      !registration ||
      registration.requestStatus !== 'approved' ||
      registration.isLocked ||
      liveSession?.status !== 'running'
    ) {
      return;
    }

    const reportIncident = (incidentType: string) => {
      const now = Date.now();
      if (now - incidentCooldownRef.current < 3000) return;
      incidentCooldownRef.current = now;
      setRegistration((prev) => (prev ? { ...prev, isLocked: true, lockReason: incidentType } : prev));
      publicFetch('/api/candidate/incident', {
        method: 'POST',
        headers: { 'x-candidate-token': sessionToken },
        body: JSON.stringify({ incidentType }),
      }).catch(() => {});
    };

    const onVisibility = () => {
      if (document.hidden) reportIncident('tab_switch');
    };
    const onBlur = () => {
      reportIncident('window_blur');
    };
    const onFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && liveSession?.status === 'running') {
        reportIncident('fullscreen_exit');
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [sessionToken, registration?.requestStatus, registration?.isLocked, liveSession?.status]);

  const requestFullScreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // Some mobile browsers (iOS Safari) do not support Fullscreen API
    }
  };

  const handleVerifyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await publicFetch(`/api/join/${qrToken}/verify-passcode`, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcode.trim().toUpperCase() }),
      });
      setPasscodeVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await publicFetch<{
        sessionToken: string;
        registration: CandidateRegState;
        allVerified: boolean;
      }>(`/api/join/${qrToken}/request`, {
        method: 'POST',
        body: JSON.stringify({
          passcode: passcode.trim().toUpperCase(),
          admissionNumbers: admissionInputs.map((s) => s.trim().toUpperCase()),
        }),
      });
      try {
        sessionStorage.setItem(storageKey, res.sessionToken);
      } catch {
        // ignore
      }
      setSessionToken(res.sessionToken);
      setRegistration(res.registration);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration request.');
    } finally {
      setSubmitting(false);
    }
  };


  const buildSubmittedAnswer = (): unknown => {
    if (!currentQuestion) return null;
    const effective =
      currentQuestion.questionType === 'image_based' ||
      currentQuestion.questionType === 'audio_based'
        ? currentQuestion.contentJson?.responseSubtype || 'mcq'
        : currentQuestion.questionType;

    if (effective === 'mcq' || effective === 'true_false' || effective === 'odd_one_out') {
      return singleChoice;
    }
    if (effective === 'multi_select') return multiChoice;
    if (effective === 'fill_blank' || effective === 'one_word') return textAnswer.trim();
    if (effective === 'match') return matchAnswers;
    if (effective === 'order') return orderList.map((it) => it.id);
    return singleChoice;
  };

  const canSubmitCurrentAnswer = () => {
    if (!currentQuestion || !liveSession || liveSession.phase !== 'question_open') return false;
    if (submittedQuestionIds.has(currentQuestion.id)) return false;
    const val = buildSubmittedAnswer();
    if (typeof val === 'string') return val.trim().length > 0;
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'object' && val !== null) {
      const pairs = currentQuestion.contentJson?.pairs || [];
      return pairs.length > 0 && pairs.every((p) => Boolean((val as Record<string, string>)[p.id]));
    }
    return false;
  };

  const handleSubmitAnswer = async () => {
    if (!sessionToken || !currentQuestion || !canSubmitCurrentAnswer()) return;
    const submittedVal = buildSubmittedAnswer();
    setSubmitting(true);
    setError(null);
    try {
      const res = await publicFetch<{ submitted: boolean; questionId: number; submittedAt: string }>(
        '/api/candidate/answer',
        {
          method: 'POST',
          headers: { 'x-candidate-token': sessionToken },
          body: JSON.stringify({
            questionId: currentQuestion.id,
            answer: submittedVal,
          }),
        },
      );
      setSubmittedQuestionIds((prev) => new Set(prev).add(currentQuestion.id));
      setCandidateAnswersByQ((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          questionId: currentQuestion.id,
          answerJson: submittedVal,
          submittedAt: res.submittedAt,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit answer.');
    } finally {
      setSubmitting(false);
    }
  };

  const reorderOrderItem = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= orderList.length ||
      toIndex >= orderList.length
    ) {
      return;
    }
    const next = [...orderList];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setOrderList(next);
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#F8FAF9] flex flex-col items-center justify-center p-6 gap-4">
        <NoorIcon className="w-14 h-14 animate-pulse" />
        <p className="text-sm font-medium text-[#5A6165]">Loading official competition…</p>
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="min-h-dvh bg-[#F8FAF9] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <NoorLogoLockup compact />
        <p className="text-sm font-bold text-red-600">{error || 'Competition not found.'}</p>
        {onExitToPortal && (
          <button
            type="button"
            onClick={onExitToPortal}
            className="px-4 py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-medium"
          >
            Return to Portal
          </button>
        )}
      </div>
    );
  }

  // ==================== LOCKED OVERLAY (ANTI-SWITCH) ====================
  if (registration?.requestStatus === 'approved' && registration.isLocked) {
    return (
      <div className="min-h-dvh bg-[#F8FAF9] flex flex-col">
        <div className="h-1.5 w-full bg-noor-flame-gradient" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-[#F04E23]">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[#231F20] tracking-tight">
              QUIZ TEMPORARILY LOCKED
            </h1>
            <p className="text-sm text-[#5A6165] leading-relaxed">
              &ldquo;You have left the quiz screen. Please wait while the Quizmaster reviews your
              request.&rdquo;
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white border border-[#E2E8E4] w-full text-xs text-[#5A6165] space-y-1">
            <p className="font-bold text-[#662D91]">
              Participant Code: {registration.participantCode}
            </p>
            <p>Your previously submitted answers remain safely preserved.</p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== APPROVED EXPERIENCE ====================
  if (registration?.requestStatus === 'approved') {
    const isCompleted = liveSession?.status === 'completed' || liveSession?.phase === 'completed';
    const isWaitingToStart =
      !liveSession || liveSession.status === 'upcoming' || liveSession.phase === 'waiting';
    const isRestrictedTieBreaker =
      Array.isArray(liveSession?.tieBreakerParticipantIds) &&
      liveSession!.tieBreakerParticipantIds!.length > 0 &&
      !liveSession!.tieBreakerParticipantIds!.includes(registration.id);

    // Post-Quiz Completion Screen (never reveals others' scores/rankings)
    if (isCompleted) {
      return (
        <div className="min-h-dvh bg-[#F8FAF9] flex flex-col">
          <div className="h-1.5 w-full bg-noor-gradient-horizontal" />
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto space-y-5">
            <NoorLogoLockup />
            <div className="p-6 rounded-2xl bg-white border border-[#E2E8E4] w-full space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#1F9D42] mx-auto" />
              <h1 className="text-xl font-bold text-[#231F20]">Competition Completed</h1>
              <p className="text-sm text-[#5A6165]">
                Thank you for participating in <strong>{competition.name}</strong>. Official
                results will be announced by the NOOR SHOW 26 Quizmaster.
              </p>
              <div className="pt-2 border-t border-[#E2E8E4] text-xs text-[#662D91] font-bold">
                Participant Code: {registration.participantCode}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Official Welcome & Waiting Screen (Exact required copy!)
    if (isWaitingToStart) {
      return (
        <div className="min-h-dvh bg-[#F8FAF9] flex flex-col">
          <div className="h-1.5 w-full bg-noor-gradient-horizontal" />
          <div className="flex-1 flex flex-col items-center justify-center p-6 max-w-md mx-auto w-full text-center space-y-6">
            <NoorLogoLockup />

            <div className="bg-white border border-[#E2E8E4] rounded-3xl p-7 w-full space-y-5 shadow-xs">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F9D42]">
                <FourPointStar className="w-3.5 h-3.5" gradient="green" />
                <span>{competition.name}</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[#231F20] tracking-tight">
                WELCOME TO THE QUIZ!
              </h1>

              <div className="py-5 px-4 rounded-2xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1">
                <p className="text-xs font-medium text-[#5A6165]">Participant Code</p>
                <p className="text-4xl sm:text-5xl font-bold text-[#662D91] tracking-wider">
                  {registration.participantCode}
                </p>
                <p className="text-xs text-[#5A6165] pt-2">
                  NOOR SHOW Team:{' '}
                  <strong className="text-[#231F20]">
                    {Array.from(
                      new Set(registration.membersJson.map((m) => m.noorShowTeam).filter(Boolean)),
                    ).join(' · ')}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-lg font-bold text-[#1F9D42]">ALL THE BEST!</p>
                <p className="text-sm text-[#5A6165]">
                  &ldquo;Get ready to showcase your knowledge and talent.&rdquo;
                </p>
              </div>

              <div className="pt-3 border-t border-[#E2E8E4] flex items-center justify-center gap-2 text-xs font-medium text-[#231F20]">
                <Clock className="w-4 h-4 text-[#F58220] animate-pulse" />
                <span>Waiting for the quiz to begin.</span>
              </div>
            </div>

            {!isFullscreen && (
              <button
                type="button"
                onClick={requestFullScreen}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#231F20] text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#3A3537]"
              >
                <Maximize2 className="w-4 h-4" />
                <span>Enter Full Screen Mode</span>
              </button>
            )}

            <div className="flex justify-center">
              <PWAInstallButton />
            </div>

            <p className="text-[11px] text-[#5A6165] leading-relaxed">
              Keep this tab open and active during the quiz. Browser tab switches or exiting full
              screen will pause your screen for Quizmaster review. Standard web browsers cannot
              lock the entire device operating system.
            </p>
          </div>
        </div>
      );
    }

    // LIVE QUESTION SCREEN (Mobile-First Touch Ergonomics, identical display to Quizmaster 80% stage)
    const durationMs = liveSession?.questionDurationMs || 30000;
    const timerPct =
      liveSession?.phase === 'question_ready'
        ? 100
        : durationMs > 0
          ? Math.min(100, Math.max(0, (remainingMs / durationMs) * 100))
          : 0;
    const alreadySubmitted = currentQuestion ? submittedQuestionIds.has(currentQuestion.id) : false;
    const isPaused = liveSession?.phase === 'paused';
    const isOpen = liveSession?.phase === 'question_open';
    const timerUrgent = isOpen && remainingMs > 0 && remainingMs <= 5000;
    const timerWarn = isOpen && remainingMs > 5000 && remainingMs <= 10000;

    return (
      <div className="min-h-dvh bg-[#F8FAF9] flex flex-col pb-28">
        {/* Compact Sticky Top Header (<= 15% mobile viewport cap) */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8E4]">
          <div className="h-1.5 w-full bg-[#EEF2EF]">
            <div
              className={`h-full transition-all duration-100 ${
                timerUrgent
                  ? 'bg-[#F04E23]'
                  : timerWarn
                    ? 'bg-[#F58220]'
                    : 'bg-noor-gradient-horizontal'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-[#662D91] text-white font-bold text-xs flex items-center justify-center shrink-0">
                {registration.participantCode}
              </span>
              <span className="text-xs font-bold text-[#231F20] truncate">{competition.name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={requestFullScreen}
                  className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
                  title="Enter Full Screen"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}
              <span
                className={`text-lg font-bold tabular-nums ${
                  timerUrgent ? 'text-[#F04E23]' : 'text-[#1F9D42]'
                }`}
              >
                {Math.ceil(remainingMs / 1000)}s
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {isPaused && (
            <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-1">
              <p className="text-base font-bold text-[#231F20]">Quiz Paused by Quizmaster</p>
              <p className="text-xs text-[#5A6165]">
                Your timer is safely paused. Remain on this screen until resumed.
              </p>
            </div>
          )}

          {isRestrictedTieBreaker ? (
            <div className="p-8 rounded-2xl bg-white border border-[#E2E8E4] text-center space-y-3">
              <FourPointStar className="w-8 h-8 mx-auto" color="#662D91" />
              <h2 className="text-lg font-bold text-[#231F20]">Tie-Breaker Round in Progress</h2>
              <p className="text-sm text-[#5A6165]">
                This sudden-death tie-breaker question is currently active for tied finalists.
                Please stay on this screen for the official conclusion.
              </p>
            </div>
          ) : !currentQuestion ? (
            <div className="p-8 rounded-2xl bg-white border border-[#E2E8E4] text-center text-sm text-[#5A6165]">
              Waiting for the Quizmaster to push the next question…
            </div>
          ) : (
            <div className="space-y-5">
              {/* Personalised Candidate Result Feedback Card (Strictly Visible Only After Show Answer) */}
              {liveSession?.phase === 'answer_revealed' && (() => {
                const ownAnswer = candidateAnswersByQ[currentQuestion.id] || null;
                const hasSubmitted = Boolean(ownAnswer) || alreadySubmitted;
                const evalStatus = ownAnswer?.evaluationStatus ?? null;
                const isCorrectResult = ownAnswer?.isCorrect;
                const origMarks = ownAnswer?.originalMarks ?? currentQuestion.originalMarks ?? 0;
                const awardedMarks =
                  typeof ownAnswer?.totalMarks === 'number'
                    ? ownAnswer.totalMarks
                    : isCorrectResult
                      ? origMarks
                      : 0;
                const fmtMarks = (val: number) =>
                  Number.isInteger(val) ? String(val) : Number(val.toFixed(2)).toString();

                const correctText = formatCorrectAnswerText(currentQuestion);
                const yourAnswerText =
                  hasSubmitted && ownAnswer
                    ? formatCandidateAnswerText(currentQuestion, ownAnswer.answerJson)
                    : 'Not Answered';

                // Wait briefly only if submitted and awaiting initial verdict metadata
                if (hasSubmitted && !evalStatus && typeof isCorrectResult !== 'boolean') {
                  return (
                    <div className="p-5 rounded-3xl bg-white border border-[#E2E8E4] text-center text-xs font-medium text-[#5A6165]">
                      Calculating your official result…
                    </div>
                  );
                }

                // State 1: Pending Manual Evaluation (amber/neutral — never show 0 marks or "Incorrect")
                if (hasSubmitted && evalStatus === 'pending_manual') {
                  return (
                    <div className="rounded-3xl bg-amber-50/85 border-2 border-[#F58220] p-5 sm:p-6 shadow-xs">
                      <div className="text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-white border border-amber-300 flex items-center justify-center mx-auto text-[#F58220]">
                          <Clock className="w-6 h-6 animate-pulse" />
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-[#231F20] tracking-tight">
                          ANSWER UNDER REVIEW
                        </h2>
                        <p className="text-sm sm:text-base font-bold text-[#D97706]">
                          Status: Awaiting Quizmaster Evaluation
                        </p>
                        <p className="text-xs sm:text-sm text-[#5A6165] font-medium max-w-md mx-auto">
                          Your written answer has been submitted for manual review. Your awarded marks
                          will appear here live as soon as the Quizmaster completes evaluation.
                        </p>
                      </div>

                      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-2xl bg-white border border-amber-200 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">
                            Your Answer
                          </p>
                          <p className="text-sm font-bold text-[#231F20] break-words">
                            {yourAnswerText}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-[#1F9D42] text-white space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                            Official Correct Answer
                          </p>
                          <p className="text-sm font-bold break-words">{correctText}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                // State 2 & 3: Auto Correct OR Manual Full Marks (Celebratory Green Feedback)
                if (
                  hasSubmitted &&
                  (evalStatus === 'auto_correct' ||
                    evalStatus === 'manual_full' ||
                    (!evalStatus && isCorrectResult === true))
                ) {
                  const isManualFull = evalStatus === 'manual_full';
                  return (
                    <div className="relative overflow-hidden rounded-3xl bg-emerald-50 border-2 border-[#1F9D42] p-5 sm:p-6 shadow-sm">
                      {/* Non-obstructive celebratory floating balloons & confetti */}
                      <div
                        className="pointer-events-none absolute inset-x-0 top-0 h-20 overflow-hidden select-none"
                        aria-hidden="true"
                      >
                        <span className="ns-balloon-float absolute left-4 top-8 text-2xl">🎈</span>
                        <span
                          className="ns-confetti-drop absolute left-[18%] top-0 text-xl"
                          style={{ animationDelay: '0.2s' }}
                        >
                          🎊
                        </span>
                        <span
                          className="ns-balloon-float absolute left-[34%] top-9 text-2xl"
                          style={{ animationDelay: '0.7s' }}
                        >
                          🎈
                        </span>
                        <span
                          className="ns-confetti-drop absolute right-[32%] top-1 text-xl"
                          style={{ animationDelay: '0.4s' }}
                        >
                          ✨
                        </span>
                        <span
                          className="ns-confetti-drop absolute right-[16%] top-0 text-xl"
                          style={{ animationDelay: '0.9s' }}
                        >
                          🎉
                        </span>
                        <span
                          className="ns-balloon-float absolute right-4 top-8 text-2xl"
                          style={{ animationDelay: '1.2s' }}
                        >
                          🎈
                        </span>
                      </div>

                      <div className="relative z-10 text-center space-y-2 pt-2">
                        <div className="text-3xl sm:text-4xl leading-none" aria-hidden="true">
                          🎉 🏆 🎊
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-[#1F9D42] tracking-tight">
                          {isManualFull ? 'CONGRATULATIONS!' : '🎉 CONGRATULATIONS!'}
                        </h2>
                        <p className="text-sm sm:text-base font-bold text-[#231F20]">
                          {isManualFull
                            ? '🎊 Your answer has been accepted.'
                            : '🎊 Your answer is correct!'}
                        </p>
                        <p className="text-xs sm:text-sm text-[#1F9D42] font-medium">
                          Excellent work! Keep it up!
                        </p>
                        <div className="pt-1">
                          <span className="inline-block px-3.5 py-1 rounded-full bg-white border border-emerald-300 text-xs font-bold text-[#1F9D42] tabular-nums">
                            Marks Awarded: {fmtMarks(awardedMarks)} / {fmtMarks(origMarks)}
                          </span>
                        </div>
                      </div>

                      <div className="relative z-10 mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-2xl bg-white border border-emerald-200 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1F9D42]">
                            Your Answer
                          </p>
                          <p className="text-sm font-bold text-[#231F20] break-words">
                            {yourAnswerText}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-[#1F9D42] text-white space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                            Official Correct Answer
                          </p>
                          <p className="text-sm font-bold break-words">{correctText}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                // State 4: Manual Partial Marks (Distinct Sky-Blue Treatment)
                if (hasSubmitted && evalStatus === 'manual_partial') {
                  return (
                    <div className="rounded-3xl bg-sky-50 border-2 border-sky-500 p-5 sm:p-6 shadow-xs">
                      <div className="text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-white border border-sky-200 flex items-center justify-center mx-auto text-sky-600">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-sky-700 tracking-tight">
                          PARTIALLY CORRECT!
                        </h2>
                        <p className="text-sm sm:text-base font-bold text-[#231F20] tabular-nums">
                          Marks Awarded: {fmtMarks(awardedMarks)} / {fmtMarks(origMarks)}
                        </p>
                        <p className="text-xs sm:text-sm text-sky-800 font-medium max-w-md mx-auto">
                          You got part of it right. Keep improving!
                        </p>
                      </div>

                      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-2xl bg-white border border-sky-200 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
                            Your Answer
                          </p>
                          <p className="text-sm font-bold text-[#231F20] break-words">
                            {yourAnswerText}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-[#1F9D42] text-white space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                            Official Correct Answer
                          </p>
                          <p className="text-sm font-bold break-words">{correctText}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                // State 5: Incorrect / Manually Rejected
                if (
                  hasSubmitted &&
                  (evalStatus === 'manual_rejected' ||
                    evalStatus === 'auto_incorrect' ||
                    isCorrectResult === false)
                ) {
                  return (
                    <div className="relative overflow-hidden rounded-3xl bg-red-50/75 border-2 border-red-200 p-5 sm:p-6 shadow-xs">
                      <div className="text-center space-y-2">
                        <div className="inline-flex items-center justify-center gap-2 relative">
                          <span className="ns-sad-sway text-3xl sm:text-4xl inline-block" aria-hidden="true">
                            😢
                          </span>
                          <span
                            className="ns-tear-drop text-base absolute -bottom-2 left-4"
                            aria-hidden="true"
                          >
                            💧
                          </span>
                          <span className="text-2xl sm:text-3xl" aria-hidden="true">
                            💔
                          </span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-red-700 tracking-tight">
                          BETTER LUCK NEXT TIME!
                        </h2>
                        <p className="text-sm sm:text-base font-bold text-[#231F20]">
                          😢 Your answer is not correct.
                        </p>
                        <p className="text-xs sm:text-sm text-[#5A6165] font-medium max-w-md mx-auto">
                          Don&apos;t give up! Learn from this question and come back stronger.
                        </p>
                        <div className="pt-1">
                          <span className="inline-block px-3.5 py-1 rounded-full bg-white border border-red-200 text-xs font-bold text-red-700 tabular-nums">
                            Marks Awarded: 0 / {fmtMarks(origMarks)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-2xl bg-white border border-red-200 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-red-600">
                            Your Answer
                          </p>
                          <p className="text-sm font-bold text-[#231F20] break-words">
                            {yourAnswerText}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-[#1F9D42] text-white space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                            Official Correct Answer
                          </p>
                          <p className="text-sm font-bold break-words">{correctText}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                // State 6: Unanswered before timer closed
                return (
                  <div className="rounded-3xl bg-white border-2 border-[#CBD5CE] p-5 sm:p-6 shadow-xs">
                    <div className="text-center space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-[#F8FAF9] border border-[#E2E8E4] flex items-center justify-center mx-auto text-[#5A6165]">
                        <Clock className="w-6 h-6" />
                      </div>
                      <h2 className="text-xl sm:text-2xl font-bold text-[#231F20] tracking-tight">
                        TIME&apos;S UP!
                      </h2>
                      <p className="text-sm font-bold text-[#5A6165]">
                        Your Answer: Not Answered
                      </p>
                      <p className="text-xs sm:text-sm text-[#5A6165] font-medium max-w-md mx-auto">
                        There is always another opportunity!
                      </p>
                      <div className="pt-1">
                        <span className="inline-block px-3.5 py-1 rounded-full bg-[#F8FAF9] border border-[#E2E8E4] text-xs font-bold text-[#5A6165] tabular-nums">
                          Marks Awarded: 0 / {fmtMarks(currentQuestion.originalMarks || 0)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6165]">
                          Your Answer
                        </p>
                        <p className="text-sm font-bold text-[#5A6165]">Not Answered</p>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[#1F9D42] text-white space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                          Official Correct Answer
                        </p>
                        <p className="text-sm font-bold break-words">{correctText}</p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <LiveQuestionDisplay
                viewerRole="candidate"
                question={currentQuestion}
                questionNumber={liveSession?.questionNumber || currentQuestion.orderIndex}
                totalQuestions={liveSession?.totalQuestions || 1}
                phase={liveSession?.phase || 'question_ready'}
                remainingMs={remainingMs}
                durationMs={durationMs}
                alreadySubmitted={alreadySubmitted}
                isPaused={isPaused}
                allParticipantsAnswered={liveSession?.allParticipantsAnswered}
                singleChoice={singleChoice}
                onSingleChoiceChange={setSingleChoice}
                multiChoice={multiChoice}
                onMultiChoiceToggle={(optId) =>
                  setMultiChoice((prev) =>
                    prev.includes(optId) ? prev.filter((x) => x !== optId) : [...prev, optId],
                  )
                }
                textAnswer={textAnswer}
                onTextAnswerChange={setTextAnswer}
                matchAnswers={matchAnswers}
                onMatchAnswerChange={(pairId, val) =>
                  setMatchAnswers((prev) => ({ ...prev, [pairId]: val }))
                }
                orderList={orderList}
                onReorderOrderItem={reorderOrderItem}
              />
            </div>
          )}
        </main>

        {/* Sticky Bottom Thumb-Zone Submit Bar (active strictly while timer is running) */}
        {currentQuestion &&
          isOpen &&
          !alreadySubmitted &&
          !isPaused &&
          !isRestrictedTieBreaker && (
            <div className="fixed bottom-0 left-0 right-0 z-30 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-white via-white to-transparent">
              <div className="max-w-3xl mx-auto">
                <button
                  type="button"
                  disabled={!canSubmitCurrentAnswer() || submitting}
                  onClick={handleSubmitAnswer}
                  className="w-full min-h-[52px] rounded-2xl bg-noor-gradient text-white font-bold text-sm shadow-lg inline-flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-transform disabled:opacity-45"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Submitting Answer…' : 'Submit Official Answer'}</span>
                </button>
              </div>
            </div>
          )}
      </div>
    );
  }

  // ==================== REGISTRATION & VERIFICATION FLOW ====================
  return (
    <div className="min-h-dvh bg-[#F8FAF9] flex flex-col">
      <div className="h-1.5 w-full bg-noor-gradient-horizontal" />

      <div className="flex-1 w-full max-w-md mx-auto px-5 py-8 flex flex-col justify-center space-y-6">
        <div className="flex items-center justify-between gap-3">
          <NoorLogoLockup compact />
          <PWAInstallButton compact />
        </div>

        <div className="bg-white border border-[#E2E8E4] rounded-3xl p-6 space-y-5 shadow-xs">
          <div className="text-center space-y-1">
            <p className="text-xs font-medium text-[#662D91]">
              {competition.mode === 'team'
                ? `Team Competition · ${competition.teamSize} Members Required`
                : 'Individual Competition'}
            </p>
            <h1 className="text-xl font-bold text-[#231F20]">{competition.name}</h1>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Step 2: Passcode Gate */}
          {!passcodeVerified && !registration && (
            <form onSubmit={handleVerifyPasscode} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                  Enter Unique Competition Passcode
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#5A6165] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                    placeholder="NS26-XXXXXX"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm font-bold tracking-wider uppercase tabular-nums focus:outline-none focus:border-[#1F9D42]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-noor-gradient text-white text-sm font-medium hover:opacity-95 disabled:opacity-60"
              >
                {submitting ? 'Checking…' : 'Verify Passcode'}
              </button>
            </form>
          )}

          {/* Step 3: Admission Number Input */}
          {passcodeVerified && !registration && (
            <form onSubmit={handleSubmitJoinRequest} className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#1F9D42] font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Passcode verified. Enter official admission number(s) below.</span>
              </div>

              <div className="space-y-3">
                {admissionInputs.map((val, idx) => (
                  <div key={idx}>
                    <label className="block text-xs font-medium text-[#231F20] mb-1">
                      {competition.mode === 'team'
                        ? `Team Member ${idx + 1} Admission Number`
                        : 'Admission Number'}
                    </label>
                    <input
                      type="text"
                      required
                      value={val}
                      onChange={(e) =>
                        setAdmissionInputs((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value.toUpperCase() : v)),
                        )
                      }
                      placeholder="e.g. NS26-1001"
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm font-medium uppercase tabular-nums focus:outline-none focus:border-[#662D91]"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-noor-gradient text-white text-sm font-medium hover:opacity-95 disabled:opacity-60"
              >
                {submitting ? 'Verifying Admission Number…' : 'Submit Joining Request'}
              </button>
            </form>
          )}

          {/* Step 4 & 5: Verification Result & Waiting for Quizmaster Approval */}
          {registration && (
            <div className="space-y-4">
              {registration.requestStatus === 'sent_verified' && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#1F9D42]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Verified · Waiting for Quizmaster Approval</span>
                  </div>
                  <p className="text-xs text-[#5A6165]">
                    Your official details match the competition database. Stay on this page — your
                    Welcome Screen will open automatically once approved.
                  </p>
                </div>
              )}

              {registration.requestStatus === 'sent_not_verified' && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-red-700">
                    <XCircle className="w-4 h-4" />
                    <span>Not Verified</span>
                  </div>
                  <p className="text-xs text-red-700">
                    One or more admission numbers could not be verified. Please double-check and
                    re-enter.
                  </p>
                </div>
              )}

              {registration.requestStatus === 'rejected' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-800">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Request Dismissed</span>
                  </div>
                  <p className="text-xs text-amber-800">
                    The Quizmaster dismissed this request. Please verify your admission number and
                    submit again.
                  </p>
                </div>
              )}

              {/* Read-only Retrieved Official Records */}
              <div className="space-y-2.5">
                {registration.membersJson.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                      m.verified
                        ? 'bg-[#F8FAF9] border-emerald-200'
                        : 'bg-red-50/40 border-red-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#231F20] tabular-nums">
                        {m.admissionNumber}
                      </span>
                      <span
                        className={`font-bold ${m.verified ? 'text-[#1F9D42]' : 'text-red-600'}`}
                      >
                        {m.verified ? 'Verified' : 'Not Verified'}
                      </span>
                    </div>
                    {m.candidateName && (
                      <p className="text-sm font-bold text-[#231F20]">{m.candidateName}</p>
                    )}
                    {m.noorShowTeam && (
                      <p className="text-xs font-medium text-[#662D91]">
                        NOOR SHOW Team: {m.noorShowTeam}
                      </p>
                    )}
                    {m.error && <p className="text-[11px] text-red-600">{m.error}</p>}
                  </div>
                ))}
              </div>

              {(registration.requestStatus === 'sent_not_verified' ||
                registration.requestStatus === 'rejected') && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.removeItem(storageKey);
                    } catch {
                      // ignore
                    }
                    setSessionToken(null);
                    setRegistration(null);
                    setPasscodeVerified(true);
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-[#231F20] text-white text-xs font-medium"
                >
                  Re-Enter Admission Number(s)
                </button>
              )}
            </div>
          )}
        </div>

        {onExitToPortal && !registration && (
          <button
            type="button"
            onClick={onExitToPortal}
            className="text-xs font-medium text-[#5A6165] hover:text-[#231F20] text-center"
          >
            ← Back to NOOR SHOW 26 Portal
          </button>
        )}
      </div>
    </div>
  );
};
