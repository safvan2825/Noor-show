import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Music,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { downloadStaffFile, getActiveStaffToken, staffFetch } from '../lib/api.ts';
import {
  QUESTION_TYPE_LABELS,
  type MatchPair,
  type QuestionContent,
  type QuestionOption,
  type QuestionRecord,
  type QuestionType,
} from '../types/quiz.ts';

interface QuestionStudioPanelProps {
  competitionId: number;
  competitionName: string;
  reviewCompleted: boolean;
  onUpdated?: () => void;
}

interface AiParsedQuestion {
  orderIndex: number;
  questionType: QuestionType;
  questionText: string;
  contentJson: QuestionContent;
  correctAnswerJson: unknown;
  timeLimitSec: number;
  originalMarks: number;
  explanation: string;
  mediaReference?: string;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

const DEFAULT_OPTIONS: QuestionOption[] = [
  { id: 'A', text: '' },
  { id: 'B', text: '' },
  { id: 'C', text: '' },
  { id: 'D', text: '' },
];

const DEFAULT_PAIRS: MatchPair[] = [
  { id: 'p1', left: '', right: '' },
  { id: 'p2', left: '', right: '' },
  { id: 'p3', left: '', right: '' },
];

const DEFAULT_ITEMS: QuestionOption[] = [
  { id: 'i1', text: '' },
  { id: 'i2', text: '' },
  { id: 'i3', text: '' },
];

export const QuestionStudioPanel: React.FC<QuestionStudioPanelProps> = ({
  competitionId,
  competitionName,
  reviewCompleted,
  onUpdated,
}) => {
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<QuestionRecord | null>(null);
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qText, setQText] = useState('');
  const [options, setOptions] = useState<QuestionOption[]>(DEFAULT_OPTIONS);
  const [pairs, setPairs] = useState<MatchPair[]>(DEFAULT_PAIRS);
  const [orderItems, setOrderItems] = useState<QuestionOption[]>(DEFAULT_ITEMS);
  const [responseSubtype, setResponseSubtype] = useState<'mcq' | 'multi_select' | 'one_word'>('mcq');
  const [correctSingle, setCorrectSingle] = useState('A');
  const [correctMulti, setCorrectMulti] = useState<string[]>([]);
  const [correctText, setCorrectText] = useState('');
  const [acceptedAnswers, setAcceptedAnswers] = useState<string[]>([]);
  const [acceptedDraft, setAcceptedDraft] = useState('');
  const [timeLimitSec, setTimeLimitSec] = useState(30);
  const [originalMarks, setOriginalMarks] = useState(10);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'image' | 'audio' | null>(null);
  const [explanation, setExplanation] = useState('');
  const [isTieBreaker, setIsTieBreaker] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Bulk Word & Excel Import state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiQuestions, setAiQuestions] = useState<AiParsedQuestion[]>([]);
  const [aiExtractionMethod, setAiExtractionMethod] = useState<'structured_table' | 'ai_extraction' | null>(null);
  const [aiModalError, setAiModalError] = useState<string | null>(null);
  const [aiSaving, setAiSaving] = useState(false);
  const [completingReview, setCompletingReview] = useState(false);

  const loadQuestions = async () => {
    setLoading(true);
    try {
      const data = await staffFetch<{ questions: QuestionRecord[] }>(
        `/api/competitions/${competitionId}/questions`,
      );
      setQuestions(data.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load questions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [competitionId]);

  const openNewQuestion = (tieBreaker = false) => {
    setEditing(null);
    setQType('mcq');
    setQText('');
    setOptions(DEFAULT_OPTIONS.map((o) => ({ ...o })));
    setPairs(DEFAULT_PAIRS.map((p) => ({ ...p })));
    setOrderItems(DEFAULT_ITEMS.map((i) => ({ ...i })));
    setResponseSubtype('mcq');
    setCorrectSingle('A');
    setCorrectMulti([]);
    setCorrectText('');
    setAcceptedAnswers([]);
    setAcceptedDraft('');
    setTimeLimitSec(30);
    setOriginalMarks(10);
    setMediaUrl(null);
    setMediaType(null);
    setExplanation('');
    setIsTieBreaker(tieBreaker);
    setPreviewMode(false);
    setError(null);
    setEditorOpen(true);
  };

  const openEditQuestion = (q: QuestionRecord) => {
    setEditing(q);
    setQType(q.questionType);
    setQText(q.questionText);
    const content = q.contentJson || {};
    setOptions(
      Array.isArray(content.options) && content.options.length > 0
        ? content.options
        : DEFAULT_OPTIONS.map((o) => ({ ...o })),
    );
    setPairs(
      Array.isArray(content.pairs) && content.pairs.length > 0
        ? content.pairs
        : DEFAULT_PAIRS.map((p) => ({ ...p })),
    );
    setOrderItems(
      Array.isArray(content.items) && content.items.length > 0
        ? content.items
        : DEFAULT_ITEMS.map((i) => ({ ...i })),
    );
    setResponseSubtype(content.responseSubtype || 'mcq');
    const isTyped =
      q.questionType === 'fill_blank' ||
      q.questionType === 'one_word' ||
      ((q.questionType === 'image_based' || q.questionType === 'audio_based') &&
        content.responseSubtype === 'one_word');

    if (isTyped) {
      const rawList = Array.isArray(q.correctAnswerJson)
        ? q.correctAnswerJson.map((v) => String(v ?? '').trim()).filter(Boolean)
        : String(q.correctAnswerJson ?? '')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean);
      const primary = rawList[0] || '';
      const fromJson = Array.isArray(content.acceptedAnswers)
        ? content.acceptedAnswers.map((v) => String(v ?? '').trim()).filter(Boolean)
        : [];
      const seen = new Set<string>(primary ? [primary.toLowerCase()] : []);
      const extras: string[] = [];
      for (const item of [...rawList.slice(1), ...fromJson]) {
        const key = item.toLowerCase();
        if (!item || seen.has(key)) continue;
        seen.add(key);
        extras.push(item);
      }
      setCorrectText(primary);
      setAcceptedAnswers(extras);
      setAcceptedDraft('');
      setCorrectSingle('A');
      setCorrectMulti([]);
    } else if (Array.isArray(q.correctAnswerJson)) {
      setCorrectMulti(q.correctAnswerJson.map(String));
      setCorrectSingle(String(q.correctAnswerJson[0] || 'A'));
      setCorrectText(q.correctAnswerJson.join(' | '));
      setAcceptedAnswers([]);
      setAcceptedDraft('');
    } else if (typeof q.correctAnswerJson === 'string') {
      setCorrectSingle(q.correctAnswerJson);
      setCorrectText(q.correctAnswerJson);
      setCorrectMulti([]);
      setAcceptedAnswers([]);
      setAcceptedDraft('');
    } else {
      setCorrectSingle('A');
      setCorrectText('');
      setCorrectMulti([]);
      setAcceptedAnswers([]);
      setAcceptedDraft('');
    }
    setTimeLimitSec(q.timeLimitSec);
    setOriginalMarks(q.originalMarks);
    setMediaUrl(q.mediaUrl);
    setMediaType(q.mediaType);
    setExplanation(q.explanation || '');
    setIsTieBreaker(q.isTieBreaker);
    setPreviewMode(false);
    setError(null);
    setEditorOpen(true);
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const token = await getActiveStaffToken();
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads/media', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Media upload failed.');
      setMediaUrl(data.mediaUrl);
      setMediaType(data.mediaType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload media.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const addAcceptedFromInput = (raw: string) => {
    const tokens = raw
      .split(/[|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    setAcceptedAnswers((prev) => {
      const primaryKey = correctText.trim().toLowerCase();
      const seen = new Set(prev.map((p) => p.toLowerCase()));
      if (primaryKey) seen.add(primaryKey);
      const next = [...prev];
      for (const t of tokens) {
        const key = t.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          next.push(t);
        }
      }
      return next;
    });
    setAcceptedDraft('');
  };

  const buildPayloadFromEditor = () => {
    const contentJson: QuestionContent = {};
    let correctAnswerJson: unknown = correctSingle;

    const cleanExtras = (() => {
      const merged = [
        ...acceptedAnswers,
        ...acceptedDraft
          .split(/[|\n]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      ];
      const primaryKey = correctText.trim().toLowerCase();
      const seen = new Set<string>(primaryKey ? [primaryKey] : []);
      const out: string[] = [];
      for (const item of merged) {
        const key = item.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item.trim());
      }
      return out;
    })();

    if (qType === 'true_false') {
      contentJson.options = [
        { id: 'true', text: 'True' },
        { id: 'false', text: 'False' },
      ];
      correctAnswerJson = correctSingle === 'false' ? 'false' : 'true';
    } else if (qType === 'mcq' || qType === 'odd_one_out') {
      contentJson.options = options.filter((o) => o.text.trim());
      correctAnswerJson = correctSingle;
    } else if (qType === 'multi_select') {
      contentJson.options = options.filter((o) => o.text.trim());
      correctAnswerJson = correctMulti;
    } else if (qType === 'match') {
      const cleanPairs = pairs.filter((p) => p.left.trim() && p.right.trim());
      contentJson.pairs = cleanPairs;
      const map: Record<string, string> = {};
      for (const p of cleanPairs) map[p.id] = p.right.trim();
      correctAnswerJson = map;
    } else if (qType === 'order') {
      const cleanItems = orderItems.filter((it) => it.text.trim());
      contentJson.items = cleanItems;
      // Author enters items in the exact correct order; candidate screen displays them deterministically shuffled!
      correctAnswerJson = cleanItems.map((it) => it.id);
    } else if (qType === 'fill_blank' || qType === 'one_word') {
      correctAnswerJson = correctText.trim();
      contentJson.acceptedAnswers = cleanExtras;
    } else if (qType === 'image_based' || qType === 'audio_based') {
      contentJson.responseSubtype = responseSubtype;
      if (responseSubtype === 'mcq') {
        contentJson.options = options.filter((o) => o.text.trim());
        correctAnswerJson = correctSingle;
      } else if (responseSubtype === 'multi_select') {
        contentJson.options = options.filter((o) => o.text.trim());
        correctAnswerJson = correctMulti;
      } else {
        correctAnswerJson = correctText.trim();
        contentJson.acceptedAnswers = cleanExtras;
      }
    }

    return {
      questionType: qType,
      questionText: qText.trim(),
      contentJson,
      correctAnswerJson,
      timeLimitSec: Number(timeLimitSec) || 30,
      originalMarks: Number(originalMarks) || 10,
      mediaUrl,
      mediaType,
      explanation: explanation.trim(),
      isTieBreaker,
      isReviewed: false,
    };
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = buildPayloadFromEditor();
      if (editing) {
        await staffFetch(`/api/competitions/${competitionId}/questions/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await staffFetch(`/api/competitions/${competitionId}/questions`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setEditorOpen(false);
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (q: QuestionRecord) => {
    try {
      await staffFetch(`/api/competitions/${competitionId}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          questionType: q.questionType,
          questionText: `${q.questionText} (Copy)`,
          contentJson: q.contentJson,
          correctAnswerJson: q.correctAnswerJson,
          timeLimitSec: q.timeLimitSec,
          originalMarks: q.originalMarks,
          mediaUrl: q.mediaUrl,
          mediaType: q.mediaType,
          explanation: q.explanation,
          isTieBreaker: q.isTieBreaker,
          isReviewed: false,
        }),
      });
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to duplicate question.');
    }
  };

  const handleDelete = async (qId: number) => {
    try {
      await staffFetch(`/api/competitions/${competitionId}/questions/${qId}`, {
        method: 'DELETE',
      });
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete question.');
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const reordered = [...questions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setQuestions(reordered);
    try {
      await staffFetch(`/api/competitions/${competitionId}/questions/reorder`, {
        method: 'POST',
        body: JSON.stringify({ orderedIds: reordered.map((q) => q.id) }),
      });
      await loadQuestions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reorder questions.');
    }
  };

  const handleToggleReviewed = async (q: QuestionRecord) => {
    const isTyped =
      q.questionType === 'fill_blank' ||
      q.questionType === 'one_word' ||
      ((q.questionType === 'image_based' || q.questionType === 'audio_based') &&
        q.contentJson?.responseSubtype === 'one_word');
    if (!q.isReviewed && isTyped && !String(q.correctAnswerJson ?? '').trim()) {
      setError('Configure the Official Correct Answer for this typed question before approving it.');
      return;
    }
    try {
      await staffFetch(`/api/competitions/${competitionId}/questions/${q.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isReviewed: !q.isReviewed }),
      });
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update review state.');
    }
  };

  const handleCompleteReview = async () => {
    setCompletingReview(true);
    setError(null);
    try {
      await staffFetch(`/api/competitions/${competitionId}/review-complete`, {
        method: 'POST',
      });
      setNotice('Mandatory Pre-Competition Question Review completed. Ready to launch live!');
      setTimeout(() => setNotice(null), 5000);
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete review.');
    } finally {
      setCompletingReview(false);
    }
  };

  const handleBulkFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiModalOpen(true);
    setAiLoading(true);
    setAiQuestions([]);
    setAiExtractionMethod(null);
    setAiModalError(null);
    setError(null);
    try {
      const token = await getActiveStaffToken();
      if (!token) {
        throw new Error('Authentication required. Please sign in again.');
      }
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/competitions/${competitionId}/questions/ai-import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        questions?: AiParsedQuestion[];
        extractionMethod?: 'structured_table' | 'ai_extraction';
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { error: res.ok ? 'Invalid response from server.' : `Import failed (${res.status}).` };
      }
      if (!res.ok) throw new Error(data.error || 'Bulk question extraction failed.');
      const imported = data.questions || [];
      if (imported.length === 0) {
        throw new Error('No questions were detected in the uploaded file.');
      }
      setAiQuestions(imported);
      setAiExtractionMethod(data.extractionMethod || null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to extract questions from the uploaded file.';
      setError(msg);
      setAiModalError(msg);
      setAiModalOpen(false);
    } finally {
      setAiLoading(false);
      e.target.value = '';
    }
  };

  const handleConfirmAiImport = async () => {
    if (aiQuestions.length === 0) return;
    if (aiQuestions.some((q) => !q.questionText.trim())) {
      setAiModalError('Every question must have question text before importing.');
      return;
    }
    setAiSaving(true);
    setAiModalError(null);
    setError(null);
    try {
      await staffFetch(`/api/competitions/${competitionId}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          questions: aiQuestions.map((q) => ({
            questionType: q.questionType,
            questionText: q.questionText.trim(),
            contentJson: q.contentJson,
            correctAnswerJson: q.correctAnswerJson,
            timeLimitSec: q.timeLimitSec,
            originalMarks: q.originalMarks,
            explanation: q.explanation,
            isTieBreaker: false,
            isReviewed: false,
          })),
        }),
      });
      setAiModalOpen(false);
      setNotice(
        `Imported ${aiQuestions.length} questions. Please review every question before starting the competition.`,
      );
      await loadQuestions();
      onUpdated?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save imported questions.';
      setAiModalError(msg);
      setError(msg);
    } finally {
      setAiSaving(false);
    }
  };

  const reviewedCount = questions.filter((q) => q.isReviewed).length;

  return (
    <div className="space-y-5">
      {/* Mandatory Pre-Competition Review Gate Banner */}
      <div
        className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          reviewCompleted
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-amber-50/70 border-amber-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {reviewCompleted ? (
            <CheckCircle2 className="w-5 h-5 text-[#1F9D42] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-bold text-[#231F20]">
              {reviewCompleted
                ? 'Pre-Competition Question Review Verified'
                : 'Mandatory Pre-Competition Question Review Required'}
            </p>
            <p className="text-xs text-[#5A6165] mt-0.5 tabular-nums">
              {reviewedCount} of {questions.length} questions individually verified · Starting the
              live competition requires confirming all prompts, answer keys, timers, and marks.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={questions.length === 0 || completingReview}
          onClick={handleCompleteReview}
          className={`px-4 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-opacity disabled:opacity-50 ${
            reviewCompleted
              ? 'bg-white border border-emerald-300 text-[#1F9D42] hover:bg-emerald-50'
              : 'bg-noor-gradient text-white hover:opacity-95'
          }`}
        >
          {completingReview
            ? 'Confirming…'
            : reviewCompleted
              ? 'Re-Confirm Review'
              : 'Confirm & Approve Question Set'}
        </button>
      </div>

      {/* Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#231F20]">
            Question Set · {competitionName}
          </h3>
          <p className="text-xs text-[#5A6165] mt-0.5">
            Supports all 10 interactive formats with per-question timer, original marks, and media.
          </p>
        </div>

        <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadStaffFile(
                '/api/templates/questions.docx',
                'noor-show-26-question-template.docx',
              )
            }
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Word Template (.docx)</span>
          </button>

          <button
            type="button"
            onClick={() =>
              downloadStaffFile(
                '/api/templates/questions.xlsx',
                'noor-show-26-question-template.xlsx',
              )
            }
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" />
            <span>Excel Template (.xlsx)</span>
          </button>

          <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#662D91] text-[#662D91] bg-white text-xs font-medium hover:bg-[#662D91]/5 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Bulk Import (Word / Excel)</span>
            <input
              type="file"
              accept=".docx,.xlsx,.xls,.csv"
              onChange={handleBulkFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => openNewQuestion(true)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#662D91] hover:bg-[#F2F5F3] whitespace-nowrap"
          >
            + Tie-Breaker Q
          </button>

          <button
            type="button"
            onClick={() => openNewQuestion(false)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Question</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Question List */}
      <div className="bg-white border border-[#E2E8E4] rounded-2xl divide-y divide-[#E2E8E4]">
        {loading && (
          <div className="py-12 text-center text-xs text-[#5A6165]">Loading questions…</div>
        )}
        {!loading && questions.length === 0 && (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-sm font-bold text-[#231F20]">No questions added yet</p>
            <p className="text-xs text-[#5A6165]">
              Create questions manually across 10 interactive formats or bulk import using the Word
              (.docx) or Excel (.xlsx / .csv) template.
            </p>
          </div>
        )}

        {questions.map((q, idx) => (
          <div
            key={q.id}
            className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F8FAF9]/60"
          >
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => handleToggleReviewed(q)}
                title={q.isReviewed ? 'Reviewed' : 'Mark as reviewed'}
                className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  q.isReviewed
                    ? 'bg-[#1F9D42] border-[#1F9D42] text-white'
                    : 'border-[#CBD5CE] bg-white text-transparent hover:border-[#1F9D42]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5A6165]">
                  <span className="font-bold text-[#231F20] tabular-nums">Q{idx + 1}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#662D91]">
                    {QUESTION_TYPE_LABELS[q.questionType] || q.questionType}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{q.timeLimitSec}s</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{q.originalMarks} marks</span>
                  {q.isTieBreaker && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-[#F04E23]">Tie-Breaker</span>
                    </>
                  )}
                  {q.mediaUrl && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#1F9D42]">
                        {q.mediaType === 'audio' ? (
                          <Music className="w-3 h-3" />
                        ) : (
                          <ImageIcon className="w-3 h-3" />
                        )}
                        <span>Media Attached</span>
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm font-medium text-[#231F20] leading-snug">{q.questionText}</p>
                <div className="text-xs text-[#1F9D42] font-medium flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Official Answer:{' '}
                    {typeof q.correctAnswerJson === 'string'
                      ? q.correctAnswerJson
                      : JSON.stringify(q.correctAnswerJson)}
                  </span>
                  {Array.isArray(q.contentJson?.acceptedAnswers) &&
                    q.contentJson.acceptedAnswers.length > 0 && (
                      <span className="text-[#5A6165]">
                        · Also Accepted: {q.contentJson.acceptedAnswers.join(', ')}
                      </span>
                    )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 self-end lg:self-center">
              <button
                type="button"
                onClick={() => handleMove(idx, -1)}
                disabled={idx === 0}
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3] disabled:opacity-30 inline-flex items-center justify-center"
                title="Move up"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleMove(idx, 1)}
                disabled={idx === questions.length - 1}
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3] disabled:opacity-30 inline-flex items-center justify-center"
                title="Move down"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openEditQuestion(q)}
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center"
                title="Edit"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDuplicate(q)}
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-[#5A6165] hover:text-[#662D91] hover:bg-[#F2F5F3] inline-flex items-center justify-center"
                title="Duplicate"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(q.id)}
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-[#5A6165] hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Question Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between">
              <h4 className="text-base font-bold text-[#231F20]">
                {editing ? 'Edit Question' : 'Create Competition Question'}
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewMode((p) => !p)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E4] text-xs font-medium text-[#662D91] inline-flex items-center gap-1.5 hover:bg-[#F2F5F3]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{previewMode ? 'Back to Editor' : 'Candidate Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="p-1.5 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewMode ? (
              <div className="p-6 overflow-y-auto space-y-4">
                <div className="max-w-sm mx-auto border border-[#E2E8E4] rounded-2xl p-5 bg-[#F8FAF9] space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#5A6165]">
                    <span className="font-bold text-[#662D91]">
                      {QUESTION_TYPE_LABELS[qType]}
                    </span>
                    <span className="tabular-nums font-bold text-[#1F9D42]">
                      {timeLimitSec}s · {originalMarks} pts
                    </span>
                  </div>
                  {mediaUrl && mediaType === 'image' && (
                    <img
                      src={mediaUrl}
                      alt="Question visual"
                      className="w-full h-44 object-contain bg-white rounded-xl border border-[#E2E8E4]"
                    />
                  )}
                  {mediaUrl && mediaType === 'audio' && (
                    <audio controls src={mediaUrl} className="w-full" />
                  )}
                  <p className="text-base font-bold text-[#231F20]">{qText || 'Question prompt…'}</p>
                  {(qType === 'mcq' ||
                    qType === 'odd_one_out' ||
                    qType === 'multi_select' ||
                    ((qType === 'image_based' || qType === 'audio_based') &&
                      responseSubtype !== 'one_word')) && (
                    <div className="space-y-2">
                      {options
                        .filter((o) => o.text.trim())
                        .map((o) => (
                          <div
                            key={o.id}
                            className="p-3 rounded-xl bg-white border border-[#E2E8E4] text-xs font-medium text-[#231F20]"
                          >
                            <span className="font-bold text-[#662D91] mr-2">{o.id}.</span>
                            {o.text}
                          </div>
                        ))}
                    </div>
                  )}
                  {qType === 'true_false' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-3 text-center rounded-xl bg-white border border-[#E2E8E4] text-xs font-bold">
                        True
                      </div>
                      <div className="p-3 text-center rounded-xl bg-white border border-[#E2E8E4] text-xs font-bold">
                        False
                      </div>
                    </div>
                  )}
                  {(qType === 'fill_blank' || qType === 'one_word') && (
                    <div className="p-3 rounded-xl bg-white border border-[#E2E8E4] text-xs text-[#5A6165]">
                      Candidate types answer here…
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveQuestion} className="p-6 overflow-y-auto space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-medium text-[#231F20] mb-1">
                      Question Format
                    </label>
                    <select
                      value={qType}
                      onChange={(e) => {
                        const next = e.target.value as QuestionType;
                        setQType(next);
                        if (next === 'true_false') setCorrectSingle('true');
                        else if (next === 'mcq' || next === 'odd_one_out') setCorrectSingle('A');
                      }}
                      className="w-full min-h-[40px] px-3 py-2 text-xs border border-[#E2E8E4] rounded-xl bg-white"
                    >
                      {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((k) => (
                        <option key={k} value={k}>
                          {QUESTION_TYPE_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#231F20] mb-1">
                      Time Limit (sec)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      required
                      value={timeLimitSec}
                      onChange={(e) => setTimeLimitSec(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums border border-[#E2E8E4] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#231F20] mb-1">
                      Original Marks
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={originalMarks}
                      onChange={(e) => setOriginalMarks(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums border border-[#E2E8E4] rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
                    Question Prompt
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    placeholder={
                      qType === 'fill_blank'
                        ? 'Use ___ for the blank (e.g. The capital of Andalusia was ___.)'
                        : 'Enter the official competition question…'
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#1F9D42]"
                  />
                </div>

                {/* Media Uploader (always available, highlighted for Image/Audio types) */}
                {(qType === 'image_based' || qType === 'audio_based' || mediaUrl) && (
                  <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#231F20]">
                        {qType === 'audio_based' ? 'Audio Clip Attachment' : 'Image Attachment'}
                      </span>
                      <label className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E8E4] text-xs font-medium text-[#662D91] hover:bg-[#F2F5F3] cursor-pointer inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingMedia ? 'Uploading…' : 'Upload File'}</span>
                        <input
                          type="file"
                          accept={qType === 'audio_based' ? 'audio/*' : 'image/*'}
                          onChange={handleMediaUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {mediaUrl && mediaType === 'image' && (
                      <img
                        src={mediaUrl}
                        alt="Uploaded question visual"
                        className="h-32 rounded-lg border border-[#E2E8E4] object-contain bg-white"
                      />
                    )}
                    {mediaUrl && mediaType === 'audio' && (
                      <audio controls src={mediaUrl} className="w-full" />
                    )}
                    {(qType === 'image_based' || qType === 'audio_based') && (
                      <div>
                        <label className="block text-[11px] font-medium text-[#5A6165] mb-1">
                          Candidate Response Input Style
                        </label>
                        <select
                          value={responseSubtype}
                          onChange={(e) =>
                            setResponseSubtype(
                              e.target.value as 'mcq' | 'multi_select' | 'one_word',
                            )
                          }
                          className="px-3 py-1.5 text-xs border border-[#E2E8E4] rounded-lg bg-white"
                        >
                          <option value="mcq">Multiple Choice Options</option>
                          <option value="multi_select">Multiple Select Checkboxes</option>
                          <option value="one_word">Short Text / One-word Answer</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Format-Specific Editors */}
                {(qType === 'mcq' ||
                  qType === 'odd_one_out' ||
                  qType === 'multi_select' ||
                  ((qType === 'image_based' || qType === 'audio_based') &&
                    responseSubtype !== 'one_word')) && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[#231F20]">
                        Options (mark correct answer
                        {qType === 'multi_select' || responseSubtype === 'multi_select' ? 's' : ''})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const letter = String.fromCharCode(65 + options.length);
                          setOptions([...options, { id: letter, text: '' }]);
                        }}
                        className="text-xs font-medium text-[#1F9D42] hover:underline"
                      >
                        + Add Option
                      </button>
                    </div>
                    {options.map((opt, idx) => {
                      const isMulti =
                        qType === 'multi_select' ||
                        ((qType === 'image_based' || qType === 'audio_based') &&
                          responseSubtype === 'multi_select');
                      const isSelected = isMulti
                        ? correctMulti.includes(opt.id)
                        : correctSingle === opt.id;
                      return (
                        <div key={opt.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isMulti) {
                                setCorrectMulti((prev) =>
                                  prev.includes(opt.id)
                                    ? prev.filter((x) => x !== opt.id)
                                    : [...prev, opt.id],
                                );
                              } else {
                                setCorrectSingle(opt.id);
                              }
                            }}
                            className={`w-8 h-9 rounded-lg text-xs font-bold border shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-[#1F9D42] border-[#1F9D42] text-white'
                                : 'bg-white border-[#E2E8E4] text-[#5A6165]'
                            }`}
                          >
                            {opt.id}
                          </button>
                          <input
                            type="text"
                            required={idx < 2}
                            value={opt.text}
                            onChange={(e) =>
                              setOptions((prev) =>
                                prev.map((o, i) =>
                                  i === idx ? { ...o, text: e.target.value } : o,
                                ),
                              )
                            }
                            placeholder={`Option ${opt.id}`}
                            className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-[#E2E8E4] rounded-lg"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {qType === 'true_false' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#231F20]">Correct Answer</label>
                    <div className="grid grid-cols-2 gap-3">
                      {(['true', 'false'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setCorrectSingle(v)}
                          className={`py-2.5 rounded-xl border text-xs font-bold capitalize ${
                            correctSingle === v
                              ? 'bg-[#1F9D42] border-[#1F9D42] text-white'
                              : 'bg-white border-[#E2E8E4] text-[#231F20]'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(qType === 'fill_blank' ||
                  qType === 'one_word' ||
                  ((qType === 'image_based' || qType === 'audio_based') &&
                    responseSubtype === 'one_word')) && (
                  <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#231F20] mb-1">
                        Official Correct Answer
                      </label>
                      <input
                        type="text"
                        required
                        value={correctText}
                        onChange={(e) => setCorrectText(e.target.value)}
                        placeholder="e.g. Bengaluru"
                        className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#1F9D42]"
                      />
                      <p className="text-[11px] text-[#5A6165] mt-1">
                        Exact match (case-insensitive, trimmed) automatically awards full marks.
                        Unmatched candidate responses go to Manual Answer Evaluation.
                      </p>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E2E8E4]">
                      <label className="block text-xs font-medium text-[#231F20]">
                        Additional Accepted Answers (Optional)
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          value={acceptedDraft}
                          onChange={(e) => setAcceptedDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addAcceptedFromInput(acceptedDraft);
                            }
                          }}
                          placeholder="e.g. Bangalore (press Enter or click Add)"
                          className="flex-1 min-h-[40px] px-3 py-1.5 text-base sm:text-xs bg-white border border-[#E2E8E4] rounded-xl"
                        />
                        <button
                          type="button"
                          onClick={() => addAcceptedFromInput(acceptedDraft)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#1F9D42]/40 bg-white text-xs font-medium text-[#1F9D42] hover:bg-emerald-50 shrink-0"
                        >
                          + Add Alternative
                        </button>
                      </div>

                      {acceptedAnswers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {acceptedAnswers.map((alt, altIdx) => (
                            <span
                              key={`${alt}-${altIdx}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#E2E8E4] text-xs font-medium text-[#231F20]"
                            >
                              <span>{alt}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setAcceptedAnswers((prev) =>
                                    prev.filter((_, i) => i !== altIdx),
                                  )
                                }
                                className="text-[#5A6165] hover:text-red-600"
                                title="Remove accepted answer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {qType === 'match' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[#231F20]">
                        Matching Pairs (Left Item → Correct Right Match)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setPairs([...pairs, { id: `p${pairs.length + 1}`, left: '', right: '' }])
                        }
                        className="text-xs font-medium text-[#1F9D42] hover:underline"
                      >
                        + Add Pair
                      </button>
                    </div>
                    {pairs.map((p, idx) => (
                      <div key={p.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required={idx < 2}
                          value={p.left}
                          onChange={(e) =>
                            setPairs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, left: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder={`Left item ${idx + 1}`}
                          className="min-h-[40px] px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                        />
                        <input
                          type="text"
                          required={idx < 2}
                          value={p.right}
                          onChange={(e) =>
                            setPairs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, right: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder={`Matching right value ${idx + 1}`}
                          className="min-h-[40px] px-3 py-2 text-base sm:text-xs border border-[#E2E8E4] rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {qType === 'order' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[#231F20]">
                        Items in Exact Correct Order (candidates receive them shuffled)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setOrderItems([
                            ...orderItems,
                            { id: `i${orderItems.length + 1}`, text: '' },
                          ])
                        }
                        className="text-xs font-medium text-[#1F9D42] hover:underline"
                      >
                        + Add Item
                      </button>
                    </div>
                    {orderItems.map((it, idx) => (
                      <div key={it.id} className="flex items-center gap-2">
                        <span className="w-7 text-xs font-bold text-[#662D91] tabular-nums">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          required={idx < 2}
                          value={it.text}
                          onChange={(e) =>
                            setOrderItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, text: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder={`Step / Item #${idx + 1}`}
                          className="flex-1 px-3 py-2 text-xs border border-[#E2E8E4] rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-[#231F20] mb-1">
                      Optional Explanation / Reference
                    </label>
                    <input
                      type="text"
                      value={explanation}
                      onChange={(e) => setExplanation(e.target.value)}
                      placeholder="Shown only to Admin / Quizmaster"
                      className="w-full px-3 py-2 text-xs border border-[#E2E8E4] rounded-xl"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#231F20] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isTieBreaker}
                        onChange={(e) => setIsTieBreaker(e.target.checked)}
                        className="rounded border-[#E2E8E4] accent-[#662D91]"
                      />
                      <span>Reserve as Tie-Breaker Question</span>
                    </label>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E2E8E4] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-60"
                  >
                    {saving ? 'Saving…' : 'Save Question'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Bulk Word & Excel Import Review Modal */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-[#662D91]" />
                <div>
                  <h4 className="text-base font-bold text-[#231F20]">
                    Bulk Question Import Preview
                  </h4>
                  <p className="text-xs text-[#5A6165]">
                    {aiExtractionMethod === 'structured_table'
                      ? `Extracted ${aiQuestions.length} questions from template table. Review and edit before saving.`
                      : aiExtractionMethod === 'ai_extraction'
                        ? `AI extracted ${aiQuestions.length} questions from document. Review and edit before saving.`
                        : 'Review extracted formats, check warnings, and edit fields before saving.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="p-1.5 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {aiModalError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {aiModalError}
                </div>
              )}

              {aiLoading && (
                <div className="py-16 text-center space-y-2">
                  <Sparkles className="w-7 h-7 text-[#662D91] mx-auto animate-pulse" />
                  <p className="text-sm font-bold text-[#231F20]">
                    Extracting &amp; structuring uploaded questions…
                  </p>
                  <p className="text-xs text-[#5A6165]">
                    Parsing prompts, options, matching pairs, sequence order, timers, and marks.
                  </p>
                </div>
              )}

              {!aiLoading &&
                aiQuestions.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-[#E2E8E4] bg-[#F8FAF9] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#231F20]">Q{idx + 1}</span>
                        <select
                          value={q.questionType}
                          onChange={(e) =>
                            setAiQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, questionType: e.target.value as QuestionType }
                                  : item,
                              ),
                            )
                          }
                          className="px-2 py-1 border border-[#E2E8E4] rounded-lg bg-white text-xs font-medium text-[#662D91]"
                        >
                          {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((k) => (
                            <option key={k} value={k}>
                              {QUESTION_TYPE_LABELS[k]}
                            </option>
                          ))}
                        </select>
                        <span
                          className={`font-medium ${
                            q.confidence === 'high'
                              ? 'text-[#1F9D42]'
                              : q.confidence === 'medium'
                                ? 'text-amber-600'
                                : 'text-red-600'
                          }`}
                        >
                          Confidence: {q.confidence}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={q.timeLimitSec}
                          onChange={(e) =>
                            setAiQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, timeLimitSec: Number(e.target.value) || 30 }
                                  : item,
                              ),
                            )
                          }
                          className="w-16 px-2 py-1 border border-[#E2E8E4] rounded bg-white text-xs tabular-nums"
                          title="Time limit (s)"
                        />
                        <span className="text-[#5A6165]">sec</span>
                        <input
                          type="number"
                          value={q.originalMarks}
                          onChange={(e) =>
                            setAiQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, originalMarks: Number(e.target.value) || 10 }
                                  : item,
                              ),
                            )
                          }
                          className="w-16 px-2 py-1 border border-[#E2E8E4] rounded bg-white text-xs tabular-nums"
                          title="Marks"
                        />
                        <span className="text-[#5A6165]">pts</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAiQuestions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-[#5A6165] hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={q.questionText}
                      onChange={(e) =>
                        setAiQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, questionText: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8E4] rounded-lg"
                    />

                    {Array.isArray(q.contentJson?.options) && q.contentJson.options.length > 0 && (
                      <div className="text-[11px] text-[#5A6165] flex flex-wrap gap-2">
                        {q.contentJson.options.map((o) => (
                          <span
                            key={o.id}
                            className="px-2 py-0.5 rounded bg-white border border-[#E2E8E4]"
                          >
                            <strong className="text-[#231F20]">{o.id})</strong> {o.text}
                          </span>
                        ))}
                      </div>
                    )}

                    {Array.isArray(q.contentJson?.pairs) && q.contentJson.pairs.length > 0 && (
                      <div className="text-[11px] text-[#5A6165] flex flex-wrap gap-2">
                        {q.contentJson.pairs.map((p) => (
                          <span
                            key={p.id}
                            className="px-2 py-0.5 rounded bg-white border border-[#E2E8E4]"
                          >
                            {p.left} → {p.right}
                          </span>
                        ))}
                      </div>
                    )}

                    {Array.isArray(q.contentJson?.items) && q.contentJson.items.length > 0 && (
                      <div className="text-[11px] text-[#5A6165] flex flex-wrap gap-2">
                        {q.contentJson.items.map((it, i) => (
                          <span
                            key={it.id}
                            className="px-2 py-0.5 rounded bg-white border border-[#E2E8E4]"
                          >
                            {i + 1}) {it.text}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-xs text-[#1F9D42] font-medium">
                      Recognised Answer Key:{' '}
                      {typeof q.correctAnswerJson === 'string'
                        ? q.correctAnswerJson
                        : JSON.stringify(q.correctAnswerJson)}
                    </div>

                    {q.warnings.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{q.warnings.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                ))}
            </div>

            <div className="px-4 sm:px-6 py-4 border-t border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAF9]">
              <p className="text-xs text-[#5A6165]">
                Imported questions remain unreviewed until verified in the Question Studio.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAiModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#5A6165]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={aiLoading || aiQuestions.length === 0 || aiSaving}
                  onClick={handleConfirmAiImport}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
                >
                  {aiSaving ? 'Saving…' : `Import ${aiQuestions.length} Questions`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
