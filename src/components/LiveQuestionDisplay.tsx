import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  GripVertical,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS,
  type LivePhase,
  type QuestionOption,
  type QuestionRecord,
} from '../types/quiz.ts';

export function deterministicShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = seed || 1;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function formatCorrectAnswerText(question: QuestionRecord): string {
  const ans = question.correctAnswerJson;
  const effective =
    question.questionType === 'image_based' || question.questionType === 'audio_based'
      ? question.contentJson?.responseSubtype || 'mcq'
      : question.questionType;

  if (effective === 'true_false') {
    const opt = (question.contentJson?.options || []).find(
      (o) => o.id.toLowerCase() === String(ans).toLowerCase(),
    );
    if (opt) return opt.text;
    return String(ans).toLowerCase() === 'false' ? 'False' : 'True';
  }
  if (effective === 'mcq' || effective === 'odd_one_out') {
    const opt = (question.contentJson?.options || []).find(
      (o) => o.id.toLowerCase() === String(ans).toLowerCase(),
    );
    return opt ? `${opt.id.toUpperCase()}. ${opt.text}` : String(ans ?? '');
  }
  if (effective === 'multi_select') {
    const ids = Array.isArray(ans) ? ans.map((x) => String(x).toLowerCase()) : [];
    const opts = (question.contentJson?.options || []).filter((o) =>
      ids.includes(o.id.toLowerCase()),
    );
    return opts.length > 0
      ? opts.map((o) => `${o.id.toUpperCase()}. ${o.text}`).join(', ')
      : ids.join(', ');
  }
  if (effective === 'match') {
    const pairs = question.contentJson?.pairs || [];
    const ansObj = (ans && typeof ans === 'object' ? ans : {}) as Record<string, string>;
    return pairs
      .map((p) => `${p.left} -> ${ansObj[p.id] || p.right}`)
      .join(' · ');
  }
  if (effective === 'order') {
    const items = question.contentJson?.items || [];
    const byId = new Map(items.map((it) => [it.id, it.text]));
    const seq = Array.isArray(ans) ? ans.map(String) : [];
    return seq.map((id, idx) => `${idx + 1}. ${byId.get(id) || id}`).join(' -> ');
  }
  if (Array.isArray(ans)) return ans.map(String).join(' / ');
  if (effective === 'fill_blank' || effective === 'one_word') {
    const raw = String(ans ?? '');
    if (raw.includes('|')) {
      return raw.split('|')[0]?.trim() || raw;
    }
    return raw.trim();
  }
  return String(ans ?? '');
}

export function formatCandidateAnswerText(
  question: QuestionRecord,
  answerJson: unknown,
): string {
  if (answerJson === null || answerJson === undefined) return 'Not Answered';
  if (typeof answerJson === 'string' && answerJson.trim() === '') return 'Not Answered';
  if (Array.isArray(answerJson) && answerJson.length === 0) return 'Not Answered';

  const effective =
    question.questionType === 'image_based' || question.questionType === 'audio_based'
      ? question.contentJson?.responseSubtype || 'mcq'
      : question.questionType;

  if (effective === 'true_false') {
    const opt = (question.contentJson?.options || []).find(
      (o) => o.id.toLowerCase() === String(answerJson).toLowerCase(),
    );
    if (opt) return opt.text;
    const raw = String(answerJson).trim().toLowerCase();
    if (raw === 'true') return 'True';
    if (raw === 'false') return 'False';
    return String(answerJson);
  }
  if (effective === 'mcq' || effective === 'odd_one_out') {
    const opt = (question.contentJson?.options || []).find(
      (o) => o.id.toLowerCase() === String(answerJson).toLowerCase(),
    );
    return opt ? `${opt.id.toUpperCase()}. ${opt.text}` : String(answerJson);
  }
  if (effective === 'multi_select') {
    const ids = Array.isArray(answerJson) ? answerJson.map((x) => String(x).toLowerCase()) : [];
    const opts = (question.contentJson?.options || []).filter((o) =>
      ids.includes(o.id.toLowerCase()),
    );
    return opts.length > 0
      ? opts.map((o) => `${o.id.toUpperCase()}. ${o.text}`).join(', ')
      : ids.join(', ') || 'Not Answered';
  }
  if (effective === 'match') {
    if (typeof answerJson !== 'object' || answerJson === null) return 'Not Answered';
    const pairs = question.contentJson?.pairs || [];
    const ansObj = answerJson as Record<string, string>;
    if (pairs.length === 0) return JSON.stringify(answerJson);
    const parts = pairs.map((p) => `${p.left} -> ${ansObj[p.id] || '—'}`);
    return parts.join(' · ');
  }
  if (effective === 'order') {
    const items = question.contentJson?.items || [];
    const byId = new Map(items.map((it) => [it.id, it.text]));
    const seq = Array.isArray(answerJson) ? answerJson.map(String) : [];
    return seq.map((id, idx) => `${idx + 1}. ${byId.get(id) || id}`).join(' -> ');
  }
  if (Array.isArray(answerJson)) return answerJson.map(String).join(' / ');
  return String(answerJson);
}

interface LiveQuestionDisplayProps {
  viewerRole: 'quizmaster' | 'candidate' | 'tv';
  question: QuestionRecord;
  questionNumber: number;
  totalQuestions: number;
  phase: LivePhase;
  remainingMs: number;
  durationMs: number;
  // Candidate interactive state (ignored for quizmaster)
  alreadySubmitted?: boolean;
  isPaused?: boolean;
  singleChoice?: string;
  onSingleChoiceChange?: (val: string) => void;
  multiChoice?: string[];
  onMultiChoiceToggle?: (id: string) => void;
  textAnswer?: string;
  onTextAnswerChange?: (val: string) => void;
  matchAnswers?: Record<string, string>;
  onMatchAnswerChange?: (pairId: string, val: string) => void;
  orderList?: QuestionOption[];
  onReorderOrderItem?: (fromIndex: number, toIndex: number) => void;
  largeDesktop?: boolean;
  allParticipantsAnswered?: boolean;
}

export const LiveQuestionDisplay: React.FC<LiveQuestionDisplayProps> = ({
  viewerRole,
  question,
  questionNumber,
  totalQuestions,
  phase,
  remainingMs,
  durationMs,
  alreadySubmitted = false,
  isPaused = false,
  singleChoice = '',
  onSingleChoiceChange,
  multiChoice = [],
  onMultiChoiceToggle,
  textAnswer = '',
  onTextAnswerChange,
  matchAnswers = {},
  onMatchAnswerChange,
  orderList,
  onReorderOrderItem,
  largeDesktop = false,
  allParticipantsAnswered = false,
}) => {
  const effectiveType =
    question.questionType === 'image_based' || question.questionType === 'audio_based'
      ? question.contentJson?.responseSubtype || 'mcq'
      : question.questionType;

  const isRevealed = phase === 'answer_revealed';
  const isReady = phase === 'question_ready';
  const isOpen = phase === 'question_open';
  const isClosed = phase === 'question_closed';

  const isTv = viewerRole === 'tv';
  const interactive = viewerRole === 'candidate' && isOpen && !alreadySubmitted && !isPaused;

  const shuffledRightChoices = useMemo(() => {
    if (effectiveType !== 'match') return [];
    const pairs = question.contentJson?.pairs || [];
    return deterministicShuffle(
      pairs.map((p) => p.right),
      question.id * 31,
    );
  }, [question.id, effectiveType, question.contentJson?.pairs]);

  const displayOrderList = useMemo(() => {
    if (effectiveType !== 'order') return [];
    if (orderList && orderList.length > 0) return orderList;
    return deterministicShuffle(question.contentJson?.items || [], question.id * 17);
  }, [effectiveType, orderList, question.contentJson?.items, question.id]);

  const revealedOrderList = useMemo(() => {
    if (effectiveType !== 'order') return [];
    const items = question.contentJson?.items || [];
    const byId = new Map(items.map((it) => [it.id, it]));
    const seq = Array.isArray(question.correctAnswerJson)
      ? question.correctAnswerJson.map(String)
      : [];
    const ordered = seq
      .map((id) => byId.get(id))
      .filter((it): it is QuestionOption => Boolean(it));
    const seen = new Set(ordered.map((it) => it.id));
    const remaining = items.filter((it) => !seen.has(it.id));
    return [...ordered, ...remaining];
  }, [effectiveType, question.contentJson?.items, question.correctAnswerJson]);

  const renderedOrderList = isRevealed ? revealedOrderList : displayOrderList;

  // Pointer-based Drag & Drop state for Arrange in Order (supports mobile touch + desktop mouse)
  const orderItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragSessionRef = useRef<{
    itemId: string;
    fromIndex: number;
    targetIndex: number;
    pointerId: number;
    startY: number;
    slotStep: number;
    draggedMidY: number;
    rects: { midY: number }[];
  } | null>(null);
  const [dragState, setDragState] = useState<{
    itemId: string;
    fromIndex: number;
    targetIndex: number;
    deltaY: number;
    slotStep: number;
  } | null>(null);

  useEffect(() => {
    dragSessionRef.current = null;
    setDragState(null);
  }, [question.id, interactive]);

  const handleOrderPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    itemId: string,
    idx: number,
  ) => {
    if (viewerRole !== 'candidate' || !interactive || !onReorderOrderItem) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const measured = displayOrderList.map((it) => {
      const el = orderItemRefs.current[it.id];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height, midY: r.top + r.height / 2 };
    });
    if (measured.some((m) => m === null)) return;
    const valid = measured as { top: number; height: number; midY: number }[];
    const slotStep =
      valid.length > 1 ? valid[1].top - valid[0].top : valid[0].height + 10;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }

    dragSessionRef.current = {
      itemId,
      fromIndex: idx,
      targetIndex: idx,
      pointerId: e.pointerId,
      startY: e.clientY,
      slotStep,
      draggedMidY: valid[idx].midY,
      rects: valid.map((v) => ({ midY: v.midY })),
    };
    setDragState({
      itemId,
      fromIndex: idx,
      targetIndex: idx,
      deltaY: 0,
      slotStep,
    });
  };

  const handleOrderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    const deltaY = e.clientY - sess.startY;
    const currentMid = sess.draggedMidY + deltaY;
    let targetIndex = 0;
    for (let i = 0; i < sess.rects.length; i++) {
      if (i === sess.fromIndex) continue;
      if (sess.rects[i].midY < currentMid) targetIndex += 1;
    }
    sess.targetIndex = targetIndex;
    setDragState({
      itemId: sess.itemId,
      fromIndex: sess.fromIndex,
      targetIndex,
      deltaY,
      slotStep: sess.slotStep,
    });
  };

  const handleOrderPointerEnd = (
    e: React.PointerEvent<HTMLDivElement>,
    commit: boolean,
  ) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const finalTarget = sess.targetIndex;
    dragSessionRef.current = null;
    setDragState(null);
    if (commit && finalTarget !== sess.fromIndex) {
      onReorderOrderItem?.(sess.fromIndex, finalTarget);
    }
  };

  // FLIP animation when Arrange in Order transitions to Answer Revealed
  const prevOrderTopsRef = useRef<Record<string, number>>({});
  const prevRevealedStateRef = useRef<boolean>(isRevealed);
  const prevOrderQuestionIdRef = useRef<number>(question.id);

  useLayoutEffect(() => {
    if (effectiveType !== 'order') {
      prevOrderTopsRef.current = {};
      prevRevealedStateRef.current = isRevealed;
      prevOrderQuestionIdRef.current = question.id;
      return;
    }

    const sameQuestion = prevOrderQuestionIdRef.current === question.id;
    const justRevealed = sameQuestion && !prevRevealedStateRef.current && isRevealed;

    if (justRevealed) {
      const prevTops = prevOrderTopsRef.current;
      const cleanupTimers: number[] = [];

      renderedOrderList.forEach((item, idx) => {
        const el = orderItemRefs.current[item.id];
        if (!el) return;
        const newTop = el.getBoundingClientRect().top;
        const oldTop = prevTops[item.id];

        el.style.transition = 'none';
        if (typeof oldTop === 'number') {
          const dy = oldTop - newTop;
          el.style.transform = dy !== 0 ? `translateY(${dy}px)` : 'translateY(0)';
          el.style.opacity = '1';
        } else {
          el.style.transform = 'translateY(18px)';
          el.style.opacity = '0';
        }

        void el.offsetHeight;

        requestAnimationFrame(() => {
          const delay = idx * 45;
          el.style.transition = `transform 650ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, opacity 420ms ease ${delay}ms`;
          el.style.transform = 'translateY(0)';
          el.style.opacity = '1';
        });

        const t = window.setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.opacity = '';
        }, 780 + idx * 45);
        cleanupTimers.push(t);
      });

      prevOrderTopsRef.current = {};
      prevRevealedStateRef.current = isRevealed;
      prevOrderQuestionIdRef.current = question.id;

      return () => {
        cleanupTimers.forEach((id) => clearTimeout(id));
      };
    }

    if (!isRevealed) {
      const nextTops: Record<string, number> = {};
      displayOrderList.forEach((item) => {
        const el = orderItemRefs.current[item.id];
        if (el) {
          nextTops[item.id] = el.getBoundingClientRect().top;
        }
      });
      prevOrderTopsRef.current = nextTops;
    }

    prevRevealedStateRef.current = isRevealed;
    prevOrderQuestionIdRef.current = question.id;
  }, [effectiveType, isRevealed, question.id, displayOrderList, renderedOrderList]);

  const timerPct = durationMs > 0 ? Math.min(100, Math.max(0, (remainingMs / durationMs) * 100)) : 0;
  const displaySec = isReady
    ? Math.ceil(durationMs / 1000)
    : isOpen
      ? Math.ceil(remainingMs / 1000)
      : Math.ceil(remainingMs / 1000);
  const urgent = isOpen && remainingMs > 0 && remainingMs <= 5000;
  const warn = isOpen && remainingMs > 5000 && remainingMs <= 10000;

  const statusText = isPaused
    ? 'Paused'
    : isReady
      ? 'Ready — Waiting to Start Timer'
      : isOpen
        ? 'Timer Running — Submissions Open'
        : isClosed
          ? allParticipantsAnswered
            ? 'ALL PARTICIPANTS HAVE ANSWERED! — Timer Stopped'
            : 'Timer Stopped — Submissions Locked'
          : isRevealed
            ? 'Answer Revealed'
            : 'Live';

  const isCorrectOption = (optId: string): boolean => {
    if (!isRevealed) return false;
    const correct = question.correctAnswerJson;
    if (Array.isArray(correct)) {
      return correct.map((x) => String(x).toLowerCase()).includes(optId.toLowerCase());
    }
    return String(correct ?? '').toLowerCase() === optId.toLowerCase();
  };

  return (
    <div className="space-y-5">
      {/* Unified Question Status, Marks & Synchronized Timer Header */}
      <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
        <div className="h-1.5 w-full bg-[#EEF2EF]">
          <div
            className={`h-full transition-all duration-100 ${
              urgent
                ? 'bg-[#F04E23]'
                : warn
                  ? 'bg-[#F58220]'
                  : isRevealed
                    ? 'bg-[#662D91]'
                    : 'bg-noor-gradient-horizontal'
            }`}
            style={{ width: `${isReady ? 100 : timerPct}%` }}
          />
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6165]">
                <span className="font-bold text-[#662D91] tabular-nums">
                  {question.isTieBreaker
                    ? `Tie-Breaker`
                    : `Question ${questionNumber} of ${totalQuestions}`}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#231F20]">
                  {QUESTION_TYPE_LABELS[question.questionType]}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-[#1F9D42] tabular-nums">
                  {question.originalMarks} Marks
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`font-bold ${
                    isOpen || (isClosed && allParticipantsAnswered)
                      ? 'text-[#1F9D42]'
                      : isRevealed
                        ? 'text-[#662D91]'
                        : isPaused
                          ? 'text-[#F58220]'
                          : 'text-[#5A6165]'
                  }`}
                >
                  {statusText}
                </span>
              </div>
            </div>

            {/* Synchronized Countdown Timer */}
            <div
              className={`${isTv ? 'px-6 py-3.5 rounded-2xl gap-3.5' : 'px-4 py-2.5 rounded-xl gap-2.5'} border flex items-center tabular-nums shrink-0 ${
                urgent
                  ? 'bg-red-50 border-red-200 text-[#F04E23]'
                  : warn
                    ? 'bg-amber-50 border-amber-200 text-[#F58220]'
                    : isOpen
                      ? 'bg-emerald-50 border-emerald-200 text-[#1F9D42]'
                      : 'bg-[#F8FAF9] border-[#E2E8E4] text-[#231F20]'
              }`}
            >
              <Clock className={`${isTv ? 'w-6 h-6' : 'w-4 h-4'} shrink-0`} />
              <div className="text-right">
                <p
                  className={`${
                    isTv ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
                  } font-bold leading-none`}
                >
                  {largeDesktop && isOpen ? `${(remainingMs / 1000).toFixed(1)}s` : `${displaySec}s`}
                </p>
                <p className={`${isTv ? 'text-xs' : 'text-[10px]'} font-medium opacity-80`}>
                  {isReady ? 'Configured Time' : isOpen ? 'Time Left' : 'Remaining'}
                </p>
              </div>
            </div>
          </div>

          {/* Media Display (Identical across Quizmaster, Candidate, and TV) */}
          {question.mediaUrl && question.mediaType === 'image' && (
            <div className="bg-[#F8FAF9] border border-[#E2E8E4] rounded-xl p-3 flex justify-center">
              <img
                src={question.mediaUrl}
                alt="Official quiz question visual"
                referrerPolicy="no-referrer"
                className={`w-full object-contain rounded-lg ${
                  isTv ? 'max-h-96' : largeDesktop ? 'max-h-72' : 'max-h-64'
                }`}
              />
            </div>
          )}

          {question.mediaUrl && question.mediaType === 'audio' && (
            <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] flex items-center gap-3">
              <Volume2 className="w-5 h-5 text-[#662D91] shrink-0" />
              <audio controls src={question.mediaUrl} className="w-full" />
            </div>
          )}

          {/* Question Prompt */}
          <h2
            className={`font-bold text-[#231F20] leading-snug ${
              isTv
                ? 'text-2xl sm:text-3xl lg:text-4xl'
                : largeDesktop
                  ? 'text-2xl sm:text-[26px]'
                  : 'text-lg sm:text-xl'
            }`}
            style={{ textWrap: 'balance' }}
          >
            {question.questionText}
          </h2>
        </div>
      </div>

      {/* Quizmaster & TV All-Participants-Answered Banner when Timer Auto-Stopped */}
      {viewerRole !== 'candidate' && isClosed && allParticipantsAnswered && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-[#1F9D42] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F9D42] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-[#1F9D42] tracking-tight">
                ALL PARTICIPANTS HAVE ANSWERED!
              </p>
              <p className="text-xs text-[#231F20]">
                Timer stopped automatically and submissions are locked. Waiting for the Quizmaster
                to reveal the official answer.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Candidate Submission Confirmation Banner */}
      {viewerRole === 'candidate' && alreadySubmitted && !isRevealed && (
        <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#1F9D42] mx-auto" />
          <p className="text-base font-bold text-[#231F20]">
            {isClosed && allParticipantsAnswered
              ? 'ALL PARTICIPANTS HAVE ANSWERED!'
              : 'Answer Submitted!'}
          </p>
          <p className="text-xs text-[#5A6165]">
            {isClosed && allParticipantsAnswered
              ? 'Timer stopped automatically. Waiting for the Quizmaster to show the answer.'
              : 'Your response has been recorded. Waiting for the Quizmaster to reveal the answer.'}
          </p>
        </div>
      )}

      {/* Candidate Ready / Closed Notice above Options */}
      {viewerRole === 'candidate' && isReady && (
        <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] text-center text-xs font-medium text-[#5A6165]">
          Question is displayed. Answer submission opens as soon as the Quizmaster starts the timer.
        </div>
      )}

      {viewerRole === 'candidate' && isClosed && !alreadySubmitted && !isPaused && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-center text-xs font-medium text-[#231F20] space-y-1">
          {allParticipantsAnswered && (
            <p className="font-bold text-[#1F9D42]">ALL PARTICIPANTS HAVE ANSWERED!</p>
          )}
          <p>
            Submissions are locked for this question. Waiting for the Quizmaster to reveal the
            answer.
          </p>
        </div>
      )}

      {/* Answer Options / Question Content in Identical Original Order */}
      {!(viewerRole === 'candidate' && alreadySubmitted && !isRevealed) && (
        <div className="space-y-3">
          {/* MCQ / True-False / Odd One Out */}
          {(effectiveType === 'mcq' ||
            effectiveType === 'true_false' ||
            effectiveType === 'odd_one_out') && (
            <div className="space-y-2.5">
              {isRevealed && (
                <div className="flex items-center gap-2 text-xs font-bold text-[#1F9D42]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Official Correct Answer</span>
                </div>
              )}
              <div
                className={
                  largeDesktop && !isRevealed
                    ? 'grid grid-cols-1 lg:grid-cols-2 gap-3.5'
                    : 'space-y-2.5'
                }
              >
                {(question.contentJson?.options || [])
                  .filter((opt) => !isRevealed || isCorrectOption(opt.id))
                  .map((opt) => {
                    const selected = viewerRole === 'candidate' && singleChoice === opt.id;
                    const correct = isCorrectOption(opt.id);
                    const wrongSelected = isRevealed && selected && !correct;
                    const isTrueFalse = effectiveType === 'true_false';

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!interactive}
                        onClick={() => interactive && onSingleChoiceChange?.(opt.id)}
                        className={`w-full min-h-[58px] p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                          correct
                            ? 'bg-[#1F9D42] border-[#1F9D42] text-white shadow-md shadow-[#1F9D42]/20'
                            : wrongSelected
                              ? 'bg-red-50 border-red-300 text-[#231F20]'
                              : selected
                                ? 'bg-[#1F9D42]/10 border-[#1F9D42] text-[#231F20] ring-2 ring-[#1F9D42]/20'
                                : 'bg-white border-[#E2E8E4] text-[#231F20]'
                        } ${interactive ? 'hover:border-[#662D91]/45 cursor-pointer' : 'cursor-default'}`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {!isTrueFalse && (
                            <span
                              className={`${isTv ? 'w-11 h-11 text-base' : 'w-9 h-9 text-xs'} rounded-xl font-bold flex items-center justify-center shrink-0 ${
                                correct
                                  ? 'bg-white text-[#1F9D42]'
                                  : wrongSelected
                                    ? 'bg-red-600 text-white'
                                    : selected
                                      ? 'bg-[#1F9D42] text-white'
                                      : 'bg-[#F2F5F3] text-[#662D91]'
                              }`}
                            >
                              {opt.id.toUpperCase()}
                            </span>
                          )}
                          {isTrueFalse && viewerRole === 'candidate' && !isRevealed && (
                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                selected ? 'border-[#1F9D42] bg-[#1F9D42]' : 'border-[#CBD5CE] bg-white'
                              }`}
                            >
                              {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                            </span>
                          )}
                          <span
                            className={`${
                              isTv
                                ? 'text-xl lg:text-2xl'
                                : largeDesktop
                                  ? 'text-base lg:text-lg'
                                  : 'text-sm sm:text-base'
                            } ${correct || isTrueFalse ? 'font-bold' : 'font-medium'}`}
                          >
                            {opt.text}
                          </span>
                        </div>
                        {correct && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold text-white shrink-0 whitespace-nowrap">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Correct</span>
                          </span>
                        )}
                        {wrongSelected && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600 shrink-0 whitespace-nowrap">
                            <XCircle className="w-4 h-4" />
                            <span>Your Choice</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Multiple Select */}
          {effectiveType === 'multi_select' && (
            <div className="space-y-2.5">
              {isRevealed ? (
                <div className="flex items-center gap-2 text-xs font-bold text-[#1F9D42]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Official Correct Answer</span>
                </div>
              ) : (
                <p className="text-xs text-[#5A6165] font-medium">
                  Select all correct options:
                </p>
              )}
              <div
                className={
                  largeDesktop && !isRevealed
                    ? 'grid grid-cols-1 lg:grid-cols-2 gap-3.5'
                    : 'space-y-2.5'
                }
              >
                {(question.contentJson?.options || [])
                  .filter((opt) => !isRevealed || isCorrectOption(opt.id))
                  .map((opt) => {
                    const selected = viewerRole === 'candidate' && multiChoice.includes(opt.id);
                    const correct = isCorrectOption(opt.id);

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!interactive}
                        onClick={() => interactive && onMultiChoiceToggle?.(opt.id)}
                        className={`w-full min-h-[58px] p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3.5 ${
                          correct
                            ? 'bg-[#1F9D42] border-[#1F9D42] text-white shadow-md shadow-[#1F9D42]/20'
                            : selected
                              ? 'bg-[#662D91]/10 border-[#662D91] text-[#231F20]'
                              : 'bg-white border-[#E2E8E4] text-[#231F20]'
                        } ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                              correct
                                ? 'bg-white border-white text-[#1F9D42]'
                                : selected
                                  ? 'bg-[#662D91] border-[#662D91] text-white'
                                  : 'border-[#CBD5CE] bg-white'
                            }`}
                          >
                            {(selected || correct) && <CheckCircle2 className="w-4 h-4" />}
                          </span>
                          <span
                            className={`${
                              isTv ? 'text-xl lg:text-2xl' : largeDesktop ? 'text-base' : 'text-sm'
                            } ${correct ? 'font-bold' : 'font-medium'}`}
                          >
                            <strong
                              className={`mr-1.5 ${correct ? 'text-white/90' : 'text-[#662D91]'}`}
                            >
                              {opt.id}.
                            </strong>
                            {opt.text}
                          </span>
                        </div>
                        {correct && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold text-white shrink-0 whitespace-nowrap">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Correct</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Fill in the Blanks / One-word Answer (hidden once answer is revealed) */}
          {(effectiveType === 'fill_blank' || effectiveType === 'one_word') &&
            !isRevealed &&
            (viewerRole === 'candidate' ? (
              <div className="bg-white border border-[#E2E8E4] rounded-2xl p-5 space-y-2">
                <label className="block text-xs font-medium text-[#5A6165]">
                  {effectiveType === 'one_word'
                    ? 'One-word Answer:'
                    : 'Fill in the blank:'}
                </label>
                <input
                  type="text"
                  disabled={!interactive}
                  value={textAnswer}
                  onChange={(e) => onTextAnswerChange?.(e.target.value)}
                  placeholder="Enter your answer here…"
                  autoComplete="off"
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl border border-[#E2E8E4] text-base font-medium text-[#231F20] focus:outline-none focus:border-[#1F9D42] disabled:bg-[#F8FAF9]"
                />
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8E4] rounded-2xl p-5 text-sm text-[#5A6165] font-medium">
                {effectiveType === 'one_word'
                  ? 'One-word written response on candidate devices.'
                  : 'Fill-in-the-blank written response on candidate devices.'}
              </div>
            ))}

          {/* Match the Following */}
          {effectiveType === 'match' &&
            (isRevealed ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#1F9D42]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Official Correct Answer</span>
                </div>
                <div
                  className={
                    largeDesktop
                      ? 'grid grid-cols-1 lg:grid-cols-2 gap-3'
                      : 'space-y-2.5'
                  }
                >
                  {(question.contentJson?.pairs || []).map((pair, idx) => {
                    const ansObj =
                      question.correctAnswerJson &&
                      typeof question.correctAnswerJson === 'object'
                        ? (question.correctAnswerJson as Record<string, string>)
                        : {};
                    const matchedRight = ansObj[pair.id] || pair.right;
                    return (
                      <div
                        key={pair.id}
                        className="p-4 rounded-2xl bg-[#1F9D42] border border-[#1F9D42] text-white flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shadow-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-white text-[#1F9D42] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <span
                            className={`${
                              isTv ? 'text-lg lg:text-xl' : 'text-base'
                            } font-bold break-words`}
                          >
                            {pair.left}
                          </span>
                        </div>
                        <span className="px-3 py-1 rounded-xl bg-white/20 text-white text-sm font-bold max-w-full break-words sm:shrink-0">
                          → {matchedRight}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : viewerRole === 'tv' || viewerRole === 'quizmaster' ? (
              <div className="space-y-3">
                <p className="text-xs text-[#5A6165] font-medium">
                  Match each item on the left with its corresponding option on the right:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {/* LEFT SIDE: Prompt Items */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6165] px-1">
                      Items
                    </p>
                    {(question.contentJson?.pairs || []).map((pair, idx) => (
                      <div
                        key={pair.id}
                        className="p-4 rounded-2xl border bg-white border-[#E2E8E4] flex items-center gap-3"
                      >
                        <span className="w-8 h-8 rounded-xl bg-[#662D91]/10 text-[#662D91] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <span
                          className={`${
                            isTv ? 'text-lg lg:text-xl' : 'text-base'
                          } font-bold text-[#231F20]`}
                        >
                          {pair.left}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* RIGHT SIDE: Shuffled Matching Options */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6165] px-1">
                      Options
                    </p>
                    {shuffledRightChoices.map((choice, idx) => (
                      <div
                        key={`${choice}-${idx}`}
                        className="p-4 rounded-2xl bg-white border border-[#E2E8E4] flex items-center gap-3"
                      >
                        <span className="w-8 h-8 rounded-xl bg-[#F2F5F3] text-[#231F20] text-xs font-bold flex items-center justify-center shrink-0">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span
                          className={`${
                            isTv ? 'text-lg lg:text-xl' : 'text-base'
                          } font-semibold text-[#231F20]`}
                        >
                          {choice}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#5A6165] font-medium">
                  Match each item on the left with its corresponding partner:
                </p>
                <div className="space-y-3">
                  {(question.contentJson?.pairs || []).map((pair) => (
                    <div
                      key={pair.id}
                      className="p-4 rounded-2xl bg-white border border-[#E2E8E4] space-y-2"
                    >
                      <p className="text-sm font-bold text-[#231F20]">{pair.left}</p>
                      <select
                        disabled={!interactive}
                        value={matchAnswers[pair.id] || ''}
                        onChange={(e) => onMatchAnswerChange?.(pair.id, e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-base sm:text-sm bg-[#F8FAF9] text-[#231F20] disabled:opacity-75"
                      >
                        <option value="">Select matching option…</option>
                        {shuffledRightChoices.map((choice, i) => (
                          <option key={`${choice}-${i}`} value={choice}>
                            {choice}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            ))}

          {/* Arrange in Order (Drag & Drop on Candidate Devices + FLIP Reveal Animation) */}
          {effectiveType === 'order' && (
            <div className="space-y-2.5">
              {isRevealed ? (
                <div className="flex items-center gap-2 text-xs font-bold text-[#1F9D42]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Official Correct Order</span>
                </div>
              ) : (
                <p className="text-xs text-[#5A6165] font-medium">
                  {viewerRole === 'candidate'
                    ? 'Drag and drop the items to place them in the exact correct order:'
                    : 'Items presented in candidate order:'}
                </p>
              )}
              <div className="space-y-2.5">
                {renderedOrderList.map((item, idx) => {
                  const isDragged = !isRevealed && dragState?.itemId === item.id;
                  let translateY = 0;
                  let visualIndex = idx;

                  if (!isRevealed && dragState) {
                    const { fromIndex, targetIndex, deltaY, slotStep } = dragState;
                    if (isDragged) {
                      translateY = deltaY;
                      visualIndex = targetIndex;
                    } else if (fromIndex < targetIndex && idx > fromIndex && idx <= targetIndex) {
                      translateY = -slotStep;
                      visualIndex = idx - 1;
                    } else if (fromIndex > targetIndex && idx >= targetIndex && idx < fromIndex) {
                      translateY = slotStep;
                      visualIndex = idx + 1;
                    }
                  }

                  const canDrag = !isRevealed && viewerRole === 'candidate' && interactive;

                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        orderItemRefs.current[item.id] = el;
                      }}
                      onPointerDown={(e) => handleOrderPointerDown(e, item.id, idx)}
                      onPointerMove={handleOrderPointerMove}
                      onPointerUp={(e) => handleOrderPointerEnd(e, true)}
                      onPointerCancel={(e) => handleOrderPointerEnd(e, false)}
                      style={
                        !isRevealed && translateY !== 0
                          ? { transform: `translateY(${translateY}px)` }
                          : undefined
                      }
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                        isRevealed
                          ? 'bg-[#1F9D42] border-[#1F9D42] text-white shadow-sm'
                          : isDragged
                            ? 'relative z-20 bg-[#662D91]/[0.06] border-[#662D91] shadow-lg ring-2 ring-[#662D91]/20 transition-none'
                            : 'bg-white border-[#E2E8E4] text-[#231F20] transition-transform duration-150'
                      } ${
                        canDrag
                          ? 'touch-none select-none cursor-grab active:cursor-grabbing'
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                            isRevealed
                              ? 'bg-white text-[#1F9D42]'
                              : isDragged
                                ? 'bg-[#662D91] text-white'
                                : 'bg-[#662D91]/10 text-[#662D91]'
                          }`}
                        >
                          {visualIndex + 1}
                        </span>
                        <span
                          className={`${
                            isTv ? 'text-lg lg:text-xl' : largeDesktop ? 'text-base' : 'text-sm'
                          } ${isRevealed ? 'font-bold text-white' : 'font-medium text-[#231F20]'}`}
                        >
                          {item.text}
                        </span>
                      </div>
                      {!isRevealed && viewerRole === 'candidate' && (
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            canDrag ? 'text-[#662D91]/70' : 'text-[#CBD5CE]'
                          }`}
                          aria-hidden="true"
                        >
                          <GripVertical className="w-5 h-5" />
                        </div>
                      )}
                      {isRevealed && (
                        <CheckCircle2 className="w-4 h-4 text-white/90 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Official Revealed Correct Answer Banner for Text-Input Questions / Explanation */}
      {isRevealed &&
        question.correctAnswerJson !== undefined &&
        (effectiveType === 'fill_blank' || effectiveType === 'one_word') && (() => {
          const official = formatCorrectAnswerText(question);
          const rawLegacyParts =
            typeof question.correctAnswerJson === 'string' && question.correctAnswerJson.includes('|')
              ? question.correctAnswerJson.split('|').slice(1).map((s) => s.trim()).filter(Boolean)
              : [];
          const acceptedAlts = Array.from(
            new Set([
              ...(Array.isArray(question.contentJson?.acceptedAnswers)
                ? question.contentJson.acceptedAnswers.map((s) => String(s).trim()).filter(Boolean)
                : []),
              ...rawLegacyParts,
            ]),
          ).filter((alt) => alt.toLowerCase() !== official.toLowerCase());

          return (
            <div className="p-5 rounded-2xl bg-[#1F9D42] border border-[#1F9D42] text-white space-y-1.5 shadow-md shadow-[#1F9D42]/20">
              <div className="flex items-center gap-2 text-xs font-bold text-white/90">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Official Correct Answer</span>
              </div>
              <p className={`${isTv ? 'text-2xl' : largeDesktop ? 'text-xl' : 'text-lg'} font-bold`}>
                {official}
              </p>
              {viewerRole === 'quizmaster' && acceptedAlts.length > 0 && (
                <p className="text-xs text-white/90 pt-1">
                  Also Accepted: {acceptedAlts.join(' · ')}
                </p>
              )}
            </div>
          );
        })()}

      {isRevealed && question.explanation && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-[#1F9D42]/30 text-xs text-[#231F20] leading-relaxed">
          <strong className="text-[#1F9D42] mr-1.5">Explanation:</strong>
          {question.explanation}
        </div>
      )}
    </div>
  );
};
