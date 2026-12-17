import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import type { CompetitionSummary, QuizmasterRecord } from '../types/quiz.ts';

interface QuizmastersManagerProps {
  competitions: CompetitionSummary[];
  onChanged: () => void;
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'NS26!';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const QuizmastersManager: React.FC<QuizmastersManagerProps> = ({
  competitions,
  onChanged,
}) => {
  const [list, setList] = useState<QuizmasterRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QuizmasterRecord | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [selectedCompIds, setSelectedCompIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadQuizmasters = async () => {
    setLoading(true);
    try {
      const data = await staffFetch<{ quizmasters: QuizmasterRecord[] }>('/api/quizmasters');
      setList(data.quizmasters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quizmasters.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizmasters();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setUsername('');
    setPassword(generateTempPassword());
    setSelectedCompIds([]);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (qm: QuizmasterRecord) => {
    setEditing(qm);
    setName(qm.name);
    setUsername(qm.username);
    setPassword('');
    setSelectedCompIds(qm.assignedCompetitions.map((c) => c.id));
    setError(null);
    setModalOpen(true);
  };

  const toggleComp = (id: number) => {
    setSelectedCompIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await staffFetch(`/api/quizmasters/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            username: username.trim().toLowerCase(),
            newPassword: password.trim() || undefined,
            competitionIds: selectedCompIds,
          }),
        });
      } else {
        await staffFetch('/api/quizmasters', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            username: username.trim().toLowerCase(),
            password: password.trim(),
            competitionIds: selectedCompIds,
            mustResetPassword: true,
          }),
        });
      }
      setModalOpen(false);
      await loadQuizmasters();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Quizmaster.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (qm: QuizmasterRecord) => {
    try {
      await staffFetch(`/api/quizmasters/${qm.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !qm.isActive }),
      });
      await loadQuizmasters();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    }
  };

  const handleDelete = async (qm: QuizmasterRecord) => {
    try {
      await staffFetch(`/api/quizmasters/${qm.id}`, { method: 'DELETE' });
      await loadQuizmasters();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete Quizmaster.');
    }
  };

  const filtered = list.filter(
    (q) =>
      q.name.toLowerCase().includes(search.toLowerCase()) ||
      q.username.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#231F20]">Quizmaster Accounts</h2>
          <p className="text-xs text-[#5A6165] mt-1">
            Create Quizmaster credentials and scope each account strictly to assigned competitions.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2.5 rounded-xl bg-noor-gradient text-white text-xs font-medium inline-flex items-center gap-2 hover:opacity-95 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Quizmaster</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E2E8E4] flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#5A6165] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Quizmaster name or username…"
              className="w-full min-h-[42px] md:min-h-[36px] pl-9 pr-3 py-2 text-base md:text-xs border border-[#E2E8E4] rounded-lg focus:outline-none focus:border-[#662D91]"
            />
          </div>
          <span className="text-xs text-[#5A6165] tabular-nums shrink-0">
            {filtered.length} account{filtered.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Mobile Quizmaster Cards (< 768px) */}
        <div className="md:hidden divide-y divide-[#E2E8E4]">
          {loading && (
            <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
              Loading Quizmaster accounts…
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
              No Quizmaster accounts created yet. Tap &ldquo;Create Quizmaster&rdquo; to add one.
            </div>
          )}
          {filtered.map((qm) => (
            <div key={qm.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#231F20] truncate">{qm.name}</p>
                  <p className="text-xs text-[#5A6165] font-mono">{qm.username}</p>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    qm.isActive ? 'text-[#1F9D42]' : 'text-red-600'
                  }`}
                >
                  {qm.isActive ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <p className="text-xs text-[#5A6165]">
                Assigned:{' '}
                <span className="text-[#231F20] font-medium">
                  {qm.assignedCompetitions.length > 0
                    ? qm.assignedCompetitions.map((c) => c.name).join(' · ')
                    : 'No competitions assigned'}
                </span>
              </p>
              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => openEdit(qm)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] inline-flex items-center justify-center"
                  title="Edit details & reset password"
                  aria-label="Edit details & reset password"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(qm)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#662D91] inline-flex items-center justify-center"
                  title={qm.isActive ? 'Deactivate account' : 'Activate account'}
                  aria-label={qm.isActive ? 'Deactivate account' : 'Activate account'}
                >
                  {qm.isActive ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(qm)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-red-600 inline-flex items-center justify-center"
                  title="Delete Quizmaster"
                  aria-label="Delete Quizmaster"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                <th className="py-3 px-4">Quizmaster</th>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Assigned Competitions</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E4] text-sm">
              {loading && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#5A6165]">
                    Loading Quizmaster accounts…
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#5A6165]">
                    No Quizmaster accounts created yet. Click &ldquo;Create Quizmaster&rdquo; to add one.
                  </td>
                </tr>
              )}
              {filtered.map((qm) => (
                <tr key={qm.id} className="hover:bg-[#F8FAF9]/60">
                  <td className="py-3.5 px-4 font-medium text-[#231F20]">{qm.name}</td>
                  <td className="py-3.5 px-4 text-xs text-[#5A6165] font-mono">{qm.username}</td>
                  <td className="py-3.5 px-4 text-xs text-[#231F20]">
                    {qm.assignedCompetitions.length > 0 ? (
                      qm.assignedCompetitions.map((c) => c.name).join(' · ')
                    ) : (
                      <span className="text-[#5A6165]">No competitions assigned</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-medium">
                    <span className={qm.isActive ? 'text-[#1F9D42]' : 'text-red-600'}>
                      {qm.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(qm)}
                        className="p-2 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                        title="Edit details & reset password"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(qm)}
                        className="p-2 rounded-lg text-[#5A6165] hover:text-[#662D91] hover:bg-[#F2F5F3]"
                        title={qm.isActive ? 'Deactivate account' : 'Activate account'}
                      >
                        {qm.isActive ? (
                          <UserX className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(qm)}
                        className="p-2 rounded-lg text-[#5A6165] hover:text-red-600 hover:bg-red-50"
                        title="Delete Quizmaster"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-[#231F20]">
                {editing ? 'Edit Quizmaster Account' : 'Create Quizmaster Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ustadh Salman Farisi"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#662D91]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                  placeholder="e.g. qm.salman"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#662D91]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  {editing ? 'Reset Password (leave blank to keep current)' : 'Temporary Password'}
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-[#5A6165] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required={!editing}
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={editing ? 'Enter new password to reset' : 'Minimum 6 characters'}
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm font-mono border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#662D91]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPassword(generateTempPassword())}
                    className="px-3 min-h-[42px] rounded-xl border border-[#E2E8E4] text-xs font-medium hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Generate</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-2">
                  Assigned Competitions ({selectedCompIds.length})
                </label>
                <div className="max-h-44 overflow-y-auto border border-[#E2E8E4] rounded-xl divide-y divide-[#E2E8E4]">
                  {competitions.length === 0 && (
                    <p className="p-3 text-xs text-[#5A6165]">
                      Create a competition first to assign it here.
                    </p>
                  )}
                  {competitions.map((c) => {
                    const checked = selectedCompIds.includes(c.id);
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => toggleComp(c.id)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[#F8FAF9]"
                      >
                        <div>
                          <p className="text-xs font-medium text-[#231F20]">{c.name}</p>
                          <p className="text-[11px] text-[#5A6165]">
                            {c.mode === 'team' ? `Team (${c.teamSize})` : 'Individual'} · {c.status}
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center ${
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

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] hover:bg-[#F2F5F3]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#662D91] text-white text-xs font-medium hover:bg-[#55247A] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
