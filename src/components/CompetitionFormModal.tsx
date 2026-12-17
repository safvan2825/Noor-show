import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import type {
  CompetitionMode,
  CompetitionSummary,
  QuizmasterRecord,
} from '../types/quiz.ts';

interface CompetitionFormModalProps {
  competition: CompetitionSummary | null;
  quizmasters: QuizmasterRecord[];
  onClose: () => void;
  onSaved: () => void;
}

export const CompetitionFormModal: React.FC<CompetitionFormModalProps> = ({
  competition,
  quizmasters,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState(competition?.name || '');
  const [description, setDescription] = useState(competition?.description || '');
  const [category, setCategory] = useState(competition?.category || 'General');
  const [mode, setMode] = useState<CompetitionMode>(competition?.mode || 'individual');
  const [teamSize, setTeamSize] = useState(competition?.teamSize || 2);
  const [scheduledAt, setScheduledAt] = useState(
    competition?.scheduledAt ? competition.scheduledAt.slice(0, 16) : '',
  );
  const [selectedQmIds, setSelectedQmIds] = useState<number[]>(
    competition?.assignedQuizmasters.map((q) => q.id) || [],
  );
  const [allowDecimalMarks, setAllowDecimalMarks] = useState<boolean>(
    competition?.allowDecimalMarks ?? true,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modeLocked = Boolean(competition && (competition.approvedCount > 0 || competition.pendingCount > 0));

  const toggleQm = (id: number) => {
    setSelectedQmIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'General',
        mode,
        teamSize: mode === 'team' ? Math.max(2, Number(teamSize) || 2) : 1,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        allowDecimalMarks,
        quizmasterIds: selectedQmIds,
      };
      if (competition) {
        await staffFetch(`/api/competitions/${competition.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await staffFetch('/api/competitions', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save competition.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-[#231F20]">
              {competition ? 'Edit Competition Settings' : 'Create Official Competition'}
            </h3>
            <p className="text-xs text-[#5A6165]">
              A unique QR code and passcode are generated automatically on creation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">
              Competition Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Senior Heritage & Science Quiz"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#1F9D42]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#231F20] mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Senior Division"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm border border-[#E2E8E4] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#231F20] mb-1">
                Planned Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-xs border border-[#E2E8E4] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of rounds, rules, or division"
              className="w-full px-3.5 py-2 text-sm border border-[#E2E8E4] rounded-xl"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                  Participation Mode
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['individual', 'team'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={modeLocked}
                      onClick={() => setMode(m)}
                      className={`py-2 px-3 rounded-lg text-xs font-medium border capitalize transition-colors disabled:opacity-50 ${
                        mode === m
                          ? 'bg-[#231F20] text-white border-[#231F20]'
                          : 'bg-white text-[#5A6165] border-[#E2E8E4]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'team' && (
                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                    Required Members per Team
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    disabled={modeLocked}
                    value={teamSize}
                    onChange={(e) => setTeamSize(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm tabular-nums bg-white border border-[#E2E8E4] rounded-lg disabled:opacity-50"
                  />
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#E2E8E4] space-y-2.5">
              <p className="text-xs font-bold text-[#231F20]">
                Marking Policy · Original Marks Only
              </p>
              <p className="text-[11px] text-[#5A6165]">
                Every correct answer awards the question&apos;s full original marks (0 for
                incorrect or unanswered). Total answering time is recorded strictly to break ties
                when participants finish with identical marks.
              </p>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#231F20] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={allowDecimalMarks}
                  onChange={(e) => setAllowDecimalMarks(e.target.checked)}
                  className="rounded border-[#E2E8E4] accent-[#1F9D42]"
                />
                <span>Allow decimal partial marks during Manual Answer Evaluation (e.g. 0.5, 1.5)</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1.5">
              Assign Quizmasters ({selectedQmIds.length})
            </label>
            <div className="max-h-36 overflow-y-auto border border-[#E2E8E4] rounded-xl divide-y divide-[#E2E8E4]">
              {quizmasters.length === 0 && (
                <p className="p-3 text-xs text-[#5A6165]">
                  No Quizmaster accounts yet. You can create and assign them anytime.
                </p>
              )}
              {quizmasters.map((q) => {
                const checked = selectedQmIds.includes(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => toggleQm(q.id)}
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-left hover:bg-[#F8FAF9]"
                  >
                    <div>
                      <p className="text-xs font-medium text-[#231F20]">{q.name}</p>
                      <p className="text-[11px] text-[#5A6165] font-mono">{q.username}</p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-[#662D91] border-[#662D91] text-white'
                          : 'border-[#CBD5CE] bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2E8E4] flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'Saving…' : competition ? 'Save Changes' : 'Create Competition'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
