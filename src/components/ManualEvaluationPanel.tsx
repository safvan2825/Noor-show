import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Save,
  XCircle,
} from 'lucide-react';
import type {
  AnswerEvaluationStatus,
  LiveAnswerRecord,
  LivePhase,
  QuestionEvaluationSummary,
  QuestionRecord,
} from '../types/quiz.ts';

interface ManualEvaluationPanelProps {
  question: QuestionRecord;
  questionNumber: number;
  answers: LiveAnswerRecord[];
  summary: QuestionEvaluationSummary | null;
  phase: LivePhase;
  allowDecimalMarks: boolean;
  onEvaluate: (
    answerId: number,
    payload: {
      decision: 'full' | 'partial' | 'reject';
      awardedMarks?: number;
      notes?: string;
    },
  ) => Promise<boolean>;
  onClose?: () => void;
}

interface RowDraft {
  decision: 'full' | 'partial' | 'reject';
  partialMarks: string;
  notes: string;
}

function getAcceptedDisplay(question: QuestionRecord): {
  official: string;
  additional: string[];
} {
  const raw = Array.isArray(question.correctAnswerJson)
    ? question.correctAnswerJson.map((v) => String(v ?? '').trim()).filter(Boolean)
    : String(question.correctAnswerJson ?? '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
  const official = raw[0] || '';
  const fromJson = Array.isArray(question.contentJson?.acceptedAnswers)
    ? question.contentJson.acceptedAnswers.map((v) => String(v ?? '').trim()).filter(Boolean)
    : [];
  const seen = new Set<string>(official ? [official.toLowerCase()] : []);
  const additional: string[] = [];
  for (const item of [...raw.slice(1), ...fromJson]) {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    additional.push(item);
  }
  return { official, additional };
}

function getStatusDisplay(status: AnswerEvaluationStatus) {
  switch (status) {
    case 'auto_correct':
      return {
        label: 'Automatically Evaluated — Correct',
        badgeClass: 'bg-emerald-50 border-emerald-200 text-[#1F9D42]',
        rowAccent: 'border-emerald-200/80',
      };
    case 'manual_full':
      return {
        label: 'Manually Evaluated — Full Marks',
        badgeClass: 'bg-emerald-50 border-emerald-200 text-[#1F9D42]',
        rowAccent: 'border-emerald-200/80',
      };
    case 'manual_partial':
      return {
        label: 'Partially Correct',
        badgeClass: 'bg-sky-50 border-sky-200 text-sky-700',
        rowAccent: 'border-sky-200',
      };
    case 'manual_rejected':
    case 'auto_incorrect':
      return {
        label: status === 'manual_rejected' ? 'Rejected (0 Marks)' : 'Incorrect (0 Marks)',
        badgeClass: 'bg-red-50 border-red-200 text-red-700',
        rowAccent: 'border-red-200/80',
      };
    case 'pending_manual':
    default:
      return {
        label: 'Pending Evaluation',
        badgeClass: 'bg-amber-50 border-amber-300 text-amber-800',
        rowAccent: 'border-amber-300 bg-amber-50/20',
      };
  }
}

export const ManualEvaluationPanel: React.FC<ManualEvaluationPanelProps> = ({
  question,
  questionNumber,
  answers,
  summary,
  phase,
  allowDecimalMarks,
  onEvaluate,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'auto' | 'manual'>('all');
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [rowError, setRowError] = useState<Record<number, string>>({});
  const [openHistoryId, setOpenHistoryId] = useState<number | null>(null);

  const accepted = useMemo(() => getAcceptedDisplay(question), [question]);

  const localSummary = useMemo(() => {
    if (summary && summary.questionId === question.id) return summary;
    const totalSubmitted = answers.length;
    const autoCorrectCount = answers.filter((a) => a.evaluationStatus === 'auto_correct').length;
    const manualFullCount = answers.filter((a) => a.evaluationStatus === 'manual_full').length;
    const manualPartialCount = answers.filter((a) => a.evaluationStatus === 'manual_partial').length;
    const manualRejectedCount = answers.filter((a) => a.evaluationStatus === 'manual_rejected').length;
    const pendingCount = answers.filter((a) => a.evaluationStatus === 'pending_manual').length;
    const manualEvaluatedCount = manualFullCount + manualPartialCount + manualRejectedCount;
    const completedCount = totalSubmitted - pendingCount;
    const completionPercent =
      totalSubmitted > 0 ? Math.round((completedCount / totalSubmitted) * 100) : 100;
    return {
      questionId: question.id,
      isTypedQuestion: true,
      totalSubmitted,
      autoCorrectCount,
      manualFullCount,
      manualPartialCount,
      manualRejectedCount,
      manualEvaluatedCount,
      pendingCount,
      completedCount,
      completionPercent,
      allEvaluated: pendingCount === 0,
    };
  }, [summary, question.id, answers]);

  // Keep draft inputs aligned with incoming answers without clobbering active typing
  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const a of answers) {
        if (next[a.id]) continue;
        let defaultDecision: 'full' | 'partial' | 'reject' = 'full';
        if (a.evaluationStatus === 'manual_partial') defaultDecision = 'partial';
        else if (a.evaluationStatus === 'manual_rejected') defaultDecision = 'reject';
        else if (a.evaluationStatus === 'pending_manual') defaultDecision = 'partial';
        next[a.id] = {
          decision: defaultDecision,
          partialMarks:
            a.evaluationStatus === 'manual_partial'
              ? String(a.totalMarks)
              : allowDecimalMarks
                ? String(Number((question.originalMarks / 2).toFixed(2)))
                : String(Math.floor(question.originalMarks / 2)),
          notes: a.evaluationNotes || '',
        };
      }
      return next;
    });
  }, [answers, question.originalMarks, allowDecimalMarks]);

  const sortedAnswers = useMemo(() => {
    return [...answers].sort((a, b) => {
      const aPending = a.evaluationStatus === 'pending_manual' ? 0 : 1;
      const bPending = b.evaluationStatus === 'pending_manual' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return a.participantCode.localeCompare(b.participantCode, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });
  }, [answers]);

  const filteredAnswers = useMemo(() => {
    return sortedAnswers.filter((a) => {
      if (filter === 'pending') return a.evaluationStatus === 'pending_manual';
      if (filter === 'auto') return a.evaluationStatus === 'auto_correct';
      if (filter === 'manual') {
        return (
          a.evaluationStatus === 'manual_full' ||
          a.evaluationStatus === 'manual_partial' ||
          a.evaluationStatus === 'manual_rejected'
        );
      }
      return true;
    });
  }, [sortedAnswers, filter]);

  const getDraft = (ans: LiveAnswerRecord): RowDraft => {
    return (
      drafts[ans.id] || {
        decision:
          ans.evaluationStatus === 'manual_rejected'
            ? 'reject'
            : ans.evaluationStatus === 'manual_full' || ans.evaluationStatus === 'auto_correct'
              ? 'full'
              : 'partial',
        partialMarks: String(ans.totalMarks || 0),
        notes: ans.evaluationNotes || '',
      }
    );
  };

  const setRowDraft = (answerId: number, patch: Partial<RowDraft>) => {
    setDrafts((prev) => {
      const current = prev[answerId] || {
        decision: 'partial',
        partialMarks: '0',
        notes: '',
      };
      return { ...prev, [answerId]: { ...current, ...patch } };
    });
    setRowError((prev) => {
      if (!prev[answerId]) return prev;
      const copy = { ...prev };
      delete copy[answerId];
      return copy;
    });
  };

  const handleSaveRow = async (
    ans: LiveAnswerRecord,
    overrideDecision?: 'full' | 'partial' | 'reject',
  ) => {
    const draft = getDraft(ans);
    const decision = overrideDecision ?? draft.decision;
    let awardedMarks: number | undefined;

    if (decision === 'partial') {
      const num = Number(draft.partialMarks);
      if (!Number.isFinite(num) || num < 0 || num > question.originalMarks) {
        setRowError((prev) => ({
          ...prev,
          [ans.id]: `Enter marks between 0 and ${question.originalMarks}.`,
        }));
        return;
      }
      if (!allowDecimalMarks && !Number.isInteger(num)) {
        setRowError((prev) => ({
          ...prev,
          [ans.id]: 'Whole numbers only (decimal marks are disabled in competition settings).',
        }));
        return;
      }
      awardedMarks = Number(num.toFixed(2));
    }

    setSavingId(ans.id);
    const ok = await onEvaluate(ans.id, {
      decision,
      awardedMarks,
      notes: draft.notes.trim(),
    });
    setSavingId(null);

    if (ok && overrideDecision) {
      setRowDraft(ans.id, { decision: overrideDecision });
    }
  };

  return (
    <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden shadow-xs">
      {/* Header */}
      <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-[#E2E8E4] flex flex-wrap items-start justify-between gap-4 bg-[#F8FAF9]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#662D91]">
              <ClipboardCheck className="w-4 h-4" />
              <span>Manual Answer Evaluation</span>
            </span>
            <span className="text-[#CBD5CE]" aria-hidden="true">
              ·
            </span>
            <span className="font-bold text-[#231F20] tabular-nums">
              Question {questionNumber} ({question.originalMarks} Original Marks)
            </span>
          </div>

          <h3 className="text-base font-bold text-[#231F20] leading-snug break-words">
            {question.questionText}
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs pt-1">
            <span>
              <span className="font-semibold text-[#5A6165]">Official Correct Answer: </span>
              <span className="font-bold text-[#1F9D42]">{accepted.official || '—'}</span>
            </span>
            {accepted.additional.length > 0 && (
              <span>
                <span className="font-semibold text-[#5A6165]">Additional Accepted: </span>
                <span className="font-medium text-[#231F20]">
                  {accepted.additional.join(', ')}
                </span>
              </span>
            )}
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-bold text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Question View</span>
          </button>
        )}
      </div>

      {/* Progress & Mandatory Completion Status Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#E2E8E4] space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4]">
            <p className="text-[11px] text-[#5A6165] font-medium">Total Submitted</p>
            <p className="text-lg font-bold text-[#231F20] tabular-nums">
              {localSummary.totalSubmitted}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-[11px] text-[#1F9D42] font-medium">Automatically Correct</p>
            <p className="text-lg font-bold text-[#1F9D42] tabular-nums">
              {localSummary.autoCorrectCount}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200">
            <p className="text-[11px] text-sky-700 font-medium">Manually Evaluated</p>
            <p className="text-lg font-bold text-sky-700 tabular-nums">
              {localSummary.manualEvaluatedCount}
            </p>
          </div>
          <div
            className={`p-3 rounded-xl border ${
              localSummary.pendingCount > 0
                ? 'bg-amber-50 border-amber-300'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <p
              className={`text-[11px] font-medium ${
                localSummary.pendingCount > 0 ? 'text-amber-800' : 'text-[#1F9D42]'
              }`}
            >
              Pending Evaluation
            </p>
            <p
              className={`text-lg font-bold tabular-nums ${
                localSummary.pendingCount > 0 ? 'text-amber-800' : 'text-[#1F9D42]'
              }`}
            >
              {localSummary.pendingCount}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#231F20] tabular-nums">
              Manual Evaluation Progress: {localSummary.completedCount} / {localSummary.totalSubmitted}{' '}
              Completed ({localSummary.completionPercent}%)
            </span>
            <span className="text-[#5A6165] tabular-nums">
              Pending: {localSummary.pendingCount} Answer{localSummary.pendingCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#EEF2EF] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                localSummary.pendingCount > 0 ? 'bg-amber-500' : 'bg-[#1F9D42]'
              }`}
              style={{ width: `${localSummary.completionPercent}%` }}
            />
          </div>
        </div>

        {localSummary.pendingCount > 0 ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              COMPLETE ALL MANUAL EVALUATIONS BEFORE PROCEEDING. ({localSummary.pendingCount}{' '}
              response{localSummary.pendingCount === 1 ? '' : 's'} awaiting your review)
            </span>
          </div>
        ) : localSummary.totalSubmitted > 0 && phase === 'answer_revealed' ? (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#1F9D42] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>ALL ANSWERS EVALUATED — READY FOR NEXT QUESTION</span>
          </div>
        ) : null}

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All Responses (${answers.length})`],
                ['pending', `Pending Evaluation (${localSummary.pendingCount})`],
                ['auto', `Auto Correct (${localSummary.autoCorrectCount})`],
                ['manual', `Manually Evaluated (${localSummary.manualEvaluatedCount})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  filter === val
                    ? 'bg-[#231F20] text-white border-[#231F20]'
                    : 'bg-white text-[#5A6165] border-[#E2E8E4] hover:bg-[#F2F5F3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-[#5A6165]">
            Partial marks mode:{' '}
            <strong className="text-[#231F20]">
              {allowDecimalMarks ? 'Decimals Allowed' : 'Whole Marks Only'}
            </strong>
          </span>
        </div>
      </div>

      {/* Answer Evaluation Rows */}
      <div className="p-4 sm:p-6 space-y-3 max-h-[65dvh] lg:max-h-[60vh] overflow-y-auto">
        {filteredAnswers.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#5A6165]">
            {answers.length === 0
              ? 'No participant responses submitted for this question yet.'
              : 'No responses match the selected filter.'}
          </div>
        ) : (
          filteredAnswers.map((ans) => {
            const statusInfo = getStatusDisplay(ans.evaluationStatus);
            const draft = getDraft(ans);
            const memberNames = ans.members
              .map((m) => m.candidateName || m.admissionNumber)
              .filter(Boolean)
              .join(', ');
            const submittedText =
              typeof ans.answerJson === 'string'
                ? ans.answerJson
                : JSON.stringify(ans.answerJson);
            const err = rowError[ans.id];
            const history = ans.evaluationHistory || [];

            return (
              <div
                key={ans.id}
                className={`p-4 rounded-xl border ${statusInfo.rowAccent} space-y-3 transition-colors`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#662D91]/10 text-[#662D91] text-xs font-bold tabular-nums">
                        Code {ans.participantCode}
                      </span>
                      {memberNames && (
                        <span className="text-xs font-medium text-[#5A6165] truncate">
                          {memberNames}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${statusInfo.badgeClass}`}
                      >
                        {ans.evaluationStatus === 'pending_manual' && (
                          <Clock className="w-3 h-3" />
                        )}
                        {(ans.evaluationStatus === 'auto_correct' ||
                          ans.evaluationStatus === 'manual_full') && (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        {(ans.evaluationStatus === 'manual_rejected' ||
                          ans.evaluationStatus === 'auto_incorrect') && (
                          <XCircle className="w-3 h-3" />
                        )}
                        <span>{statusInfo.label}</span>
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-[#E2E8E4] mt-2">
                      <p className="text-[11px] font-medium text-[#5A6165] mb-0.5">
                        Candidate Submitted Answer
                      </p>
                      <p className="text-sm font-bold text-[#231F20] break-words">
                        {submittedText || '—'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-[#5A6165]">Awarded Marks</p>
                    <p className="text-xl font-bold text-[#231F20] tabular-nums">
                      {ans.evaluationStatus === 'pending_manual'
                        ? 'Pending'
                        : `${Number.isInteger(ans.totalMarks) ? ans.totalMarks : ans.totalMarks.toFixed(2)} / ${question.originalMarks}`}
                    </p>
                    <p className="text-[11px] text-[#5A6165] tabular-nums">
                      Time {(ans.elapsedMs / 1000).toFixed(2)}s
                    </p>
                  </div>
                </div>

                {/* Marking Controls */}
                <div className="pt-2 border-t border-[#E2E8E4]/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingId === ans.id}
                      onClick={() => handleSaveRow(ans, 'full')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5 ${
                        ans.evaluationStatus === 'manual_full' ||
                        (draft.decision === 'full' && ans.evaluationStatus === 'auto_correct')
                          ? 'bg-[#1F9D42] border-[#1F9D42] text-white'
                          : 'bg-white border-emerald-300 text-[#1F9D42] hover:bg-emerald-50'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Full Marks ({question.originalMarks})</span>
                    </button>

                    <button
                      type="button"
                      disabled={savingId === ans.id}
                      onClick={() => setRowDraft(ans.id, { decision: 'partial' })}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                        draft.decision === 'partial' || ans.evaluationStatus === 'manual_partial'
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'bg-white border-sky-300 text-sky-700 hover:bg-sky-50'
                      }`}
                    >
                      Partial Marks
                    </button>

                    <button
                      type="button"
                      disabled={savingId === ans.id}
                      onClick={() => handleSaveRow(ans, 'reject')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5 ${
                        ans.evaluationStatus === 'manual_rejected'
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-white border-red-300 text-red-700 hover:bg-red-50'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject (0)</span>
                    </button>

                    {draft.decision === 'partial' && (
                      <div className="min-h-[42px] flex items-center gap-1.5 bg-white border border-sky-300 rounded-xl px-2.5 py-1">
                        <input
                          type="number"
                          min={0}
                          max={question.originalMarks}
                          step={allowDecimalMarks ? '0.25' : '1'}
                          value={draft.partialMarks}
                          onChange={(e) =>
                            setRowDraft(ans.id, {
                              decision: 'partial',
                              partialMarks: e.target.value,
                            })
                          }
                          className="w-20 text-base sm:text-xs font-bold text-[#231F20] tabular-nums focus:outline-none"
                          aria-label="Partial marks"
                        />
                        <span className="text-[11px] text-[#5A6165]">
                          / {question.originalMarks}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto lg:max-w-md justify-end">
                    <input
                      type="text"
                      value={draft.notes}
                      onChange={(e) => setRowDraft(ans.id, { notes: e.target.value })}
                      placeholder="Optional evaluation note…"
                      className="w-full sm:flex-1 min-w-0 min-h-[40px] px-3 py-2 text-base sm:text-xs bg-white border border-[#E2E8E4] rounded-xl"
                    />
                    <button
                      type="button"
                      disabled={savingId === ans.id}
                      onClick={() => handleSaveRow(ans)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#231F20] text-white text-xs font-bold hover:bg-[#3A3537] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingId === ans.id
                          ? 'Saving…'
                          : ans.evaluationStatus === 'pending_manual'
                            ? 'Save Evaluation'
                            : 'Update Evaluation'}
                      </span>
                    </button>
                  </div>
                </div>

                {err && <p className="text-xs font-medium text-red-600">{err}</p>}

                {(ans.evaluatedBy || history.length > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6165] pt-1">
                    <span>
                      {ans.evaluatedBy
                        ? `Evaluated by ${ans.evaluatedBy} (${ans.evaluatedByRole || 'staff'})`
                        : 'Automatically graded'}
                      {ans.evaluatedAt
                        ? ` · ${new Date(ans.evaluatedAt).toLocaleTimeString()}`
                        : ''}
                    </span>
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenHistoryId((prev) => (prev === ans.id ? null : ans.id))
                        }
                        className="inline-flex items-center gap-1 font-medium text-[#662D91] hover:underline"
                      >
                        <History className="w-3 h-3" />
                        <span>Audit History ({history.length})</span>
                      </button>
                    )}
                  </div>
                )}

                {openHistoryId === ans.id && history.length > 0 && (
                  <div className="p-3 rounded-xl bg-white border border-[#E2E8E4] space-y-1.5 text-[11px]">
                    {history.map((h, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 text-[#5A6165]"
                      >
                        <span>
                          <strong className="text-[#231F20]">{h.changedBy}</strong> ({h.changedByRole}
                          ): {h.previousStatus} ({h.previousMarks}) →{' '}
                          <strong className="text-[#231F20]">
                            {h.newStatus} ({h.newMarks})
                          </strong>
                          {h.notes ? ` — "${h.notes}"` : ''}
                        </span>
                        <span className="tabular-nums">
                          {new Date(h.changedAt).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
