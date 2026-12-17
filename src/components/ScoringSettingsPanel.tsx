import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, History, RefreshCw, ShieldCheck } from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import type { CompetitionSummary, ScoringAuditRecord } from '../types/quiz.ts';

interface ScoringSettingsPanelProps {
  competition: CompetitionSummary;
  onUpdated: () => void;
}

export const ScoringSettingsPanel: React.FC<ScoringSettingsPanelProps> = ({
  competition,
  onUpdated,
}) => {
  const [reason, setReason] = useState('');
  const [allowDecimalMarks, setAllowDecimalMarks] = useState<boolean>(
    competition.allowDecimalMarks ?? true,
  );
  const [auditLogs, setAuditLogs] = useState<ScoringAuditRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAudit = async () => {
    try {
      const res = await staffFetch<{ logs: ScoringAuditRecord[] }>(
        `/api/competitions/${competition.id}/scoring-audit`,
      );
      setAuditLogs(res.logs);
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    setReason('');
    setAllowDecimalMarks(competition.allowDecimalMarks ?? true);
    loadAudit();
  }, [competition.id, competition.status, competition.allowDecimalMarks]);

  const handleRecalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await staffFetch<{
        competition: CompetitionSummary;
        recalculatedExistingScores: boolean;
        affectedAnswersCount: number;
      }>(`/api/competitions/${competition.id}/scoring-settings`, {
        method: 'PUT',
        body: JSON.stringify({
          allowDecimalMarks,
          applyToExistingScores: true,
          reason: reason.trim() || 'Original marks score verification',
        }),
      });
      setReason('');
      setNotice(
        res.recalculatedExistingScores
          ? `Verified Original Marks scoring across all answers (${res.affectedAnswersCount} record(s) updated).`
          : 'Original Marks Only policy verified and recorded to the competition audit trail.',
      );
      await loadAudit();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify scoring.');
    } finally {
      setSaving(false);
    }
  };

  const exampleRows = [
    { q: 'Q1', original: 5, status: 'Correct', awarded: 5 },
    { q: 'Q2', original: 10, status: 'Incorrect', awarded: 0 },
    { q: 'Q3', original: 4, status: 'Correct', awarded: 4 },
    { q: 'Q4', original: 6, status: 'Unanswered', awarded: 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E2E8E4] rounded-2xl p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8E4] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#231F20]">
              Competition Marking Policy · Original Marks Only
            </h3>
            <p className="text-xs text-[#5A6165] mt-0.5">
              Scores are calculated exclusively from each question&apos;s assigned original marks.
              Response speed never adds bonus points.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F9D42] shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span>Original Marks Only</span>
          </span>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#1F9D42] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1.5">
            <p className="text-xs font-bold text-[#1F9D42]">Correct Answer</p>
            <p className="text-sm font-bold text-[#231F20]">Full Original Marks</p>
            <p className="text-[11px] text-[#5A6165]">
              Every correct submission receives 100% of the marks configured on that question.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1.5">
            <p className="text-xs font-bold text-[#5A6165]">Incorrect / Unanswered</p>
            <p className="text-sm font-bold text-[#231F20]">0 Marks (No Negative Marking)</p>
            <p className="text-[11px] text-[#5A6165]">
              Incorrect answers and unanswered questions receive 0 marks with no deductions.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1.5">
            <p className="text-xs font-bold text-[#662D91] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Leaderboard Tie-Breaker</span>
            </p>
            <p className="text-sm font-bold text-[#231F20]">Lower Total Answering Time</p>
            <p className="text-[11px] text-[#5A6165]">
              Higher total marks always rank first. Only equal total marks are compared by total
              answering time.
            </p>
          </div>
        </div>

        {/* Worked Example */}
        <div className="bg-[#F8FAF9] border border-[#E2E8E4] rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#231F20]">
              Scoring Breakdown Example (Total: 9 out of 25)
            </p>
            <span className="text-[11px] text-[#5A6165]">
              Answering speed does not change marks
            </span>
          </div>
          <div className="overflow-x-auto bg-white rounded-xl border border-[#E2E8E4]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F2F5F3] text-[11px] text-[#5A6165]">
                  <th className="py-2 px-3">Question</th>
                  <th className="py-2 px-3 text-right">Original Marks</th>
                  <th className="py-2 px-3">Candidate Answer</th>
                  <th className="py-2 px-3 text-right">Awarded Marks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] tabular-nums">
                {exampleRows.map((row) => (
                  <tr key={row.q}>
                    <td className="py-2 px-3 font-medium text-[#231F20]">{row.q}</td>
                    <td className="py-2 px-3 text-right text-[#5A6165]">{row.original}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`font-medium ${
                          row.status === 'Correct'
                            ? 'text-[#1F9D42]'
                            : row.status === 'Incorrect'
                              ? 'text-[#F04E23]'
                              : 'text-[#5A6165]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#231F20]">{row.awarded}</td>
                  </tr>
                ))}
                <tr className="bg-[#F8FAF9] font-bold">
                  <td className="py-2 px-3 text-[#231F20]">Total</td>
                  <td className="py-2 px-3 text-right text-[#231F20]">25</td>
                  <td className="py-2 px-3 text-[#5A6165]">Final Score</td>
                  <td className="py-2 px-3 text-right text-[#1F9D42]">9</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Manual Evaluation Partial Marks Rule & Score Recalculation */}
        <form
          onSubmit={handleRecalculate}
          className="pt-4 border-t border-[#E2E8E4] space-y-3"
        >
          <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#231F20]">
                Decimal Partial Marks for Manual Evaluation
              </p>
              <p className="text-[11px] text-[#5A6165]">
                Allow Quizmasters to award fractional partial marks (e.g. 0.5 or 1.5) when manually
                evaluating typed answers.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#231F20] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={allowDecimalMarks}
                onChange={(e) => setAllowDecimalMarks(e.target.checked)}
                className="w-5 h-5 rounded border-[#E2E8E4] accent-[#1F9D42]"
              />
              <span>{allowDecimalMarks ? 'Enabled' : 'Whole Marks Only'}</span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-[#231F20] mb-1">
                Verify / Re-sync Submitted Scores Against Current Question Marks (Optional Note)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Updated question marks in Question Studio"
                className="w-full min-h-[42px] px-3.5 py-2 text-base sm:text-xs bg-[#F8FAF9] border border-[#E2E8E4] rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${saving ? 'animate-spin' : ''}`} />
              <span>Save &amp; Sync Scores</span>
            </button>
          </div>
        </form>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#662D91]" />
            <h4 className="text-sm font-bold text-[#231F20]">Scoring Audit Trail</h4>
          </div>
          <span className="text-xs text-[#5A6165] tabular-nums">{auditLogs.length} record(s)</span>
        </div>

        {/* Mobile Audit Cards (< 768px) */}
        <div className="md:hidden divide-y divide-[#E2E8E4] text-xs">
          {auditLogs.length === 0 && (
            <div className="py-8 px-4 text-center text-[#5A6165]">
              No scoring audit entries logged yet.
            </div>
          )}
          {auditLogs.map((log) => (
            <div key={log.id} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#231F20]">
                  {log.actionType === 'scores_recalculated'
                    ? 'Synced & Recalculated'
                    : 'Policy Verified'}
                </span>
                <span className="text-[11px] text-[#5A6165] tabular-nums">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-[#5A6165]">
                By <span className="font-medium text-[#231F20]">{log.changedByName}</span>{' '}
                <span className="text-[#662D91] capitalize">({log.changedByRole})</span> ·{' '}
                {log.recalculatedExistingScores ? (
                  <span className="text-[#1F9D42] font-medium">
                    Updated ({log.affectedAnswersCount} answers)
                  </span>
                ) : (
                  'Preserved'
                )}
              </p>
              {log.reason && <p className="text-[#5A6165]">{log.reason}</p>}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Authorised By</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Policy</th>
                <th className="py-2.5 px-4">Existing Scores</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E4]">
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#5A6165]">
                    No scoring audit entries logged yet.
                  </td>
                </tr>
              )}
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-4 tabular-nums text-[#5A6165] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#231F20]">
                    {log.changedByName}{' '}
                    <span className="text-[11px] text-[#662D91] capitalize">
                      ({log.changedByRole})
                    </span>
                  </td>
                  <td className="py-3 px-4 font-medium text-[#231F20]">
                    {log.actionType === 'scores_recalculated'
                      ? 'Synced & Recalculated'
                      : 'Policy Verified'}
                  </td>
                  <td className="py-3 px-4 text-[#231F20]">Original Marks Only</td>
                  <td className="py-3 px-4 tabular-nums">
                    {log.recalculatedExistingScores ? (
                      <span className="text-[#1F9D42] font-medium">
                        Updated ({log.affectedAnswersCount} answers)
                      </span>
                    ) : (
                      <span className="text-[#5A6165]">Preserved</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[#5A6165]">{log.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
