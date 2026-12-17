import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lock,
  Search,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { buildWsUrl, getActiveStaffToken, staffFetch } from '../lib/api.ts';
import type { CandidateRecord, CompetitionMode, RegistrationRecord } from '../types/quiz.ts';

interface PendingAndParticipantsPanelProps {
  competitionId: number;
  competitionMode: CompetitionMode;
  teamSize: number;
  onUpdated?: () => void;
}

export const PendingAndParticipantsPanel: React.FC<PendingAndParticipantsPanelProps> = ({
  competitionId,
  competitionMode,
  teamSize,
  onUpdated,
}) => {
  const [subTab, setSubTab] = useState<'pending' | 'registered'>('pending');
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [waitingCandidates, setWaitingCandidates] = useState<CandidateRecord[]>([]);
  const [suggestedCode, setSuggestedCode] = useState('A');
  const [codeInputs, setCodeInputs] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'connected' | 'locked'>('all');
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [inspecting, setInspecting] = useState<RegistrationRecord | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<RegistrationRecord | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  const loadData = async () => {
    try {
      const data = await staffFetch<{
        registrations: RegistrationRecord[];
        waitingCandidates: CandidateRecord[];
        suggestedNextCode: string;
      }>(`/api/competitions/${competitionId}/registrations`);
      setRegistrations(data.registrations);
      setWaitingCandidates(data.waitingCandidates);
      setSuggestedCode(data.suggestedNextCode);

      // Auto-populate suggested alphabetical codes for verified pending rows without an edited code
      setCodeInputs((prev) => {
        const next = { ...prev };
        const used = new Set(
          data.registrations
            .map((r) => r.participantCode?.toUpperCase())
            .filter(Boolean) as string[],
        );
        const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const nextAvailable = () => {
          for (let i = 0; i < alpha.length; i++) {
            if (!used.has(alpha[i])) {
              used.add(alpha[i]);
              return alpha[i];
            }
          }
          for (let i = 0; i < alpha.length; i++) {
            for (let j = 0; j < alpha.length; j++) {
              const code = `${alpha[i]}${alpha[j]}`;
              if (!used.has(code)) {
                used.add(code);
                return code;
              }
            }
          }
          return 'AA';
        };

        for (const r of data.registrations) {
          if (r.requestStatus === 'sent_verified' && !next[r.id]) {
            next[r.id] = nextAvailable();
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load registration requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadData();

    let ws: WebSocket | null = null;
    let alive = true;

    getActiveStaffToken().then((token) => {
      if (!alive || !token) return;
      ws = new WebSocket(buildWsUrl({ role: 'staff', competitionId, token }));
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (
            msg.type === 'registration:created' ||
            msg.type === 'registration:updated' ||
            msg.type === 'registration:removed' ||
            msg.type === 'participant:lock_changed'
          ) {
            loadData();
          } else if (msg.type === 'presence:updated') {
            const set = new Set<number>(msg.connectedRegistrationIds || []);
            setRegistrations((prev) =>
              prev.map((r) => ({ ...r, isConnected: set.has(r.id) })),
            );
          }
        } catch {
          // ignore
        }
      };
    });

    return () => {
      alive = false;
      ws?.close();
    };
  }, [competitionId]);

  const pendingList = registrations.filter(
    (r) =>
      r.requestStatus === 'sent_verified' ||
      r.requestStatus === 'sent_not_verified' ||
      r.requestStatus === 'waiting',
  );
  const approvedList = registrations
    .filter((r) => r.requestStatus === 'approved')
    .sort((a, b) => (a.participantCode || '').localeCompare(b.participantCode || ''));

  const usedCodes = new Set(
    approvedList.map((r) => r.participantCode?.toUpperCase()).filter(Boolean),
  );

  const handleApprove = async (reg: RegistrationRecord) => {
    const code = (codeInputs[reg.id] || suggestedCode).trim().toUpperCase();
    setApprovingId(reg.id);
    setError(null);
    try {
      await staffFetch(`/api/competitions/${competitionId}/registrations/${reg.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ participantCode: code }),
      });
      await loadData();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve participant.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleReject = async (regId: number) => {
    try {
      await staffFetch(`/api/competitions/${competitionId}/registrations/${regId}/reject`, {
        method: 'POST',
      });
      await loadData();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject request.');
    }
  };

  const handleToggleLock = async (reg: RegistrationRecord) => {
    try {
      await staffFetch(`/api/competitions/${competitionId}/registrations/${reg.id}/lock-toggle`, {
        method: 'POST',
        body: JSON.stringify({ lock: !reg.isLocked }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change lock state.');
    }
  };

  const handleRemoveParticipant = async (reg: RegistrationRecord) => {
    setRemovingId(reg.id);
    setError(null);
    try {
      await staffFetch(`/api/competitions/${competitionId}/registrations/${reg.id}`, {
        method: 'DELETE',
      });
      if (inspecting?.id === reg.id) setInspecting(null);
      setConfirmRemove(null);
      await loadData();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove participant.');
    } finally {
      setRemovingId(null);
    }
  };

  const filteredApproved = approvedList.filter((r) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      (r.participantCode || '').toLowerCase().includes(q) ||
      r.membersJson.some(
        (m) =>
          m.admissionNumber.toLowerCase().includes(q) ||
          (m.candidateName || '').toLowerCase().includes(q) ||
          (m.noorShowTeam || '').toLowerCase().includes(q),
      );
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'connected' && r.isConnected) ||
      (statusFilter === 'locked' && r.isLocked);
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#F2F5F3] rounded-xl w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('pending')}
            className={`min-h-[42px] px-3 sm:px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
              subTab === 'pending'
                ? 'bg-white text-[#231F20] shadow-xs'
                : 'text-[#5A6165] hover:text-[#231F20]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-[#F58220] shrink-0" />
            <span>Pending ({pendingList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('registered')}
            className={`min-h-[42px] px-3 sm:px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
              subTab === 'registered'
                ? 'bg-white text-[#231F20] shadow-xs'
                : 'text-[#5A6165] hover:text-[#231F20]'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" />
            <span>Registered ({approvedList.length})</span>
          </button>
        </div>

        <div className="text-xs text-[#5A6165]">
          Next alphabetical Participant Code:{' '}
          <strong className="text-[#662D91] font-bold">{suggestedCode}</strong>
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          <span>
            {competitionMode === 'team' ? `Team Mode (${teamSize} members)` : 'Individual Mode'}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {subTab === 'pending' && (
        <div className="space-y-5">
          {/* Exact 4-Column Pending Requests Table / Mobile Cards */}
          <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E2E8E4] flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-[#231F20]">Joining Requests Queue</h4>
                <p className="text-xs text-[#5A6165]">
                  Verify admission details, assign a unique alphabetical Participant Code (separate
                  from NOOR SHOW Team), and click Approve.
                </p>
              </div>
            </div>

            {/* Mobile Cards (< 768px) */}
            <div className="md:hidden divide-y divide-[#E2E8E4]">
              {loading && (
                <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
                  Loading requests…
                </div>
              )}
              {!loading && pendingList.length === 0 && (
                <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
                  No incoming joining requests right now. Share the competition QR code &amp;
                  passcode for candidates to join.
                </div>
              )}
              {pendingList.map((reg) => {
                const isVerified =
                  reg.requestStatus === 'sent_verified' &&
                  reg.membersJson.every((m) => m.verified);
                const codeVal = (codeInputs[reg.id] ?? '').toUpperCase();
                const codeValid =
                  /^[A-Z]{1,3}$/.test(codeVal) && !usedCodes.has(codeVal);
                const canApprove = isVerified && codeValid && approvingId !== reg.id;

                return (
                  <div key={reg.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium">
                      {reg.requestStatus === 'sent_verified' ? (
                        <span className="text-[#1F9D42] inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Sent Request · Verified</span>
                        </span>
                      ) : (
                        <span className="text-red-600 inline-flex items-center gap-1.5">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>Sent Request · Not Verified</span>
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 p-3 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4]">
                      {reg.membersJson.map((m, idx) => (
                        <div
                          key={`${reg.id}-mob-${idx}`}
                          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
                        >
                          <span className="font-bold text-[#231F20] tabular-nums">
                            {m.admissionNumber}
                          </span>
                          <span aria-hidden="true" className="text-[#CBD5CE]">
                            ·
                          </span>
                          <span className="font-medium text-[#231F20]">
                            {m.candidateName || 'Unregistered Admission Number'}
                          </span>
                          <span aria-hidden="true" className="text-[#CBD5CE]">
                            ·
                          </span>
                          <span className="font-medium text-[#662D91]">
                            {m.noorShowTeam || 'No Team'}
                          </span>
                          {!m.verified && (
                            <span className="text-[11px] text-red-600 font-medium">
                              ({m.error || 'Not verified'})
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-medium text-[#5A6165]">Code:</label>
                        <input
                          type="text"
                          maxLength={3}
                          disabled={!isVerified}
                          value={codeVal}
                          onChange={(e) =>
                            setCodeInputs((prev) => ({
                              ...prev,
                              [reg.id]: e.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                            }))
                          }
                          placeholder={suggestedCode}
                          className="w-20 min-h-[44px] px-3 py-1.5 text-base font-bold text-center uppercase text-[#662D91] border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#662D91] disabled:bg-[#F2F5F3] disabled:text-[#9CA3AF]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => handleApprove(reg)}
                        className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-40 whitespace-nowrap"
                      >
                        {approvingId === reg.id ? 'Approving…' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(reg.id)}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] hover:text-red-600 hover:border-red-200"
                      >
                        Dismiss
                      </button>
                    </div>
                    {codeVal && usedCodes.has(codeVal) && (
                      <p className="text-[11px] text-red-600">Code already used</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                    <th className="py-3 px-4">Candidate Details</th>
                    <th className="py-3 px-4">Request Status</th>
                    <th className="py-3 px-4">Participant Code</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E4] text-sm">
                  {loading && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-xs text-[#5A6165]">
                        Loading requests…
                      </td>
                    </tr>
                  )}
                  {!loading && pendingList.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-xs text-[#5A6165]">
                        No incoming joining requests right now. Share the competition QR code &amp;
                        passcode for candidates to join.
                      </td>
                    </tr>
                  )}
                  {pendingList.map((reg) => {
                    const isVerified =
                      reg.requestStatus === 'sent_verified' &&
                      reg.membersJson.every((m) => m.verified);
                    const codeVal = (codeInputs[reg.id] ?? '').toUpperCase();
                    const codeValid =
                      /^[A-Z]{1,3}$/.test(codeVal) && !usedCodes.has(codeVal);
                    const canApprove = isVerified && codeValid && approvingId !== reg.id;

                    return (
                      <tr key={reg.id} className="align-top hover:bg-[#F8FAF9]/60">
                        {/* Column 1: Candidate Details (All team members kept in same row!) */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-2">
                            {reg.membersJson.map((m, idx) => (
                              <div
                                key={`${reg.id}-${idx}`}
                                className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
                              >
                                <span className="font-bold text-[#231F20] tabular-nums">
                                  {m.admissionNumber}
                                </span>
                                <span aria-hidden="true" className="text-[#CBD5CE]">
                                  ·
                                </span>
                                <span className="font-medium text-[#231F20]">
                                  {m.candidateName || 'Unregistered Admission Number'}
                                </span>
                                <span aria-hidden="true" className="text-[#CBD5CE]">
                                  ·
                                </span>
                                <span className="font-medium text-[#662D91]">
                                  {m.noorShowTeam || 'No Team'}
                                </span>
                                {!m.verified && (
                                  <span className="text-[11px] text-red-600 font-medium">
                                    ({m.error || 'Not verified'})
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>

                        {/* Column 2: Request Status */}
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          {reg.requestStatus === 'sent_verified' ? (
                            <span className="text-[#1F9D42] inline-flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Sent Request · Verified</span>
                            </span>
                          ) : (
                            <span className="text-red-600 inline-flex items-center gap-1.5">
                              <XCircle className="w-4 h-4 shrink-0" />
                              <span>Sent Request · Not Verified</span>
                            </span>
                          )}
                        </td>

                        {/* Column 3: Participant Code */}
                        <td className="py-3.5 px-4">
                          <input
                            type="text"
                            maxLength={3}
                            disabled={!isVerified}
                            value={codeVal}
                            onChange={(e) =>
                              setCodeInputs((prev) => ({
                                ...prev,
                                [reg.id]: e.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                              }))
                            }
                            placeholder={suggestedCode}
                            className="w-20 px-3 py-1.5 text-sm font-bold text-center uppercase text-[#662D91] border border-[#E2E8E4] rounded-lg focus:outline-none focus:border-[#662D91] disabled:bg-[#F2F5F3] disabled:text-[#9CA3AF]"
                          />
                          {codeVal && usedCodes.has(codeVal) && (
                            <p className="text-[10px] text-red-600 mt-1">Code already used</p>
                          )}
                        </td>

                        {/* Column 4: Action */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!canApprove}
                              onClick={() => handleApprove(reg)}
                              className="px-4 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-40 whitespace-nowrap"
                            >
                              {approvingId === reg.id ? 'Approving…' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(reg.id)}
                              className="px-2.5 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] hover:text-red-600 hover:border-red-200"
                              title="Dismiss request"
                            >
                              Dismiss
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Waiting Candidates (Not Yet Submitted) */}
          {waitingCandidates.length > 0 && (
            <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8E4] flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#5A6165]">
                  Waiting — Official Candidates Who Have Not Joined Yet ({waitingCandidates.length})
                </h4>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-[#E2E8E4]">
                {waitingCandidates.map((c) => (
                  <div
                    key={c.id}
                    className="px-5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#231F20] tabular-nums">
                        {c.admissionNumber}
                      </span>
                      <span aria-hidden="true" className="text-[#CBD5CE]">
                        ·
                      </span>
                      <span className="text-[#231F20]">{c.candidateName}</span>
                      <span aria-hidden="true" className="text-[#CBD5CE]">
                        ·
                      </span>
                      <span className="text-[#662D91] font-medium">{c.noorShowTeam}</span>
                    </div>
                    <span className="text-amber-600 font-medium">Waiting</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'registered' && (
        <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#5A6165] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, name, admission number, or team…"
                className="w-full min-h-[42px] md:min-h-[36px] pl-9 pr-3 py-2 text-base md:text-xs border border-[#E2E8E4] rounded-lg focus:outline-none focus:border-[#1F9D42]"
              />
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#F2F5F3] rounded-lg">
              {(['all', 'connected', 'locked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-white text-[#231F20] shadow-xs'
                      : 'text-[#5A6165] hover:text-[#231F20]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Registered Participant Cards (< 768px) */}
          <div className="md:hidden divide-y divide-[#E2E8E4]">
            {filteredApproved.length === 0 && (
              <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
                No approved participants match this filter.
              </div>
            )}
            {filteredApproved.map((reg) => (
              <div key={reg.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#662D91]/10 text-[#662D91] font-bold text-sm shrink-0">
                      {reg.participantCode}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      {reg.membersJson.map((m, i) => (
                        <div key={i} className="text-xs break-words">
                          <span className="font-semibold text-[#231F20]">{m.candidateName}</span>{' '}
                          <span className="text-[#5A6165] tabular-nums">({m.admissionNumber})</span>
                        </div>
                      ))}
                      <p className="text-[11px] font-medium text-[#662D91]">
                        {Array.from(
                          new Set(reg.membersJson.map((m) => m.noorShowTeam).filter(Boolean)),
                        ).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 text-[11px] shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        reg.isConnected ? 'text-[#1F9D42]' : 'text-[#5A6165]'
                      }`}
                    >
                      {reg.isConnected ? (
                        <Wifi className="w-3.5 h-3.5" />
                      ) : (
                        <WifiOff className="w-3.5 h-3.5" />
                      )}
                      <span>{reg.isConnected ? 'Connected' : 'Offline'}</span>
                    </span>
                    {reg.isLocked && (
                      <span className="text-red-600 font-medium inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>Locked</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E2E8E4]">
                  <span className="text-[11px] text-[#5A6165] tabular-nums">
                    Approved: {reg.approvedAt ? new Date(reg.approvedAt).toLocaleTimeString() : '—'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspecting(reg)}
                      className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] inline-flex items-center justify-center"
                      title="Inspect participant details"
                      aria-label="Inspect participant details"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLock(reg)}
                      className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] inline-flex items-center justify-center ${
                        reg.isLocked ? 'text-[#1F9D42]' : 'text-[#5A6165] hover:text-red-600'
                      }`}
                      title={reg.isLocked ? 'Unlock participant' : 'Lock participant'}
                      aria-label={reg.isLocked ? 'Unlock participant' : 'Lock participant'}
                    >
                      {reg.isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(reg)}
                      className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-red-600 inline-flex items-center justify-center"
                      title="Remove participant"
                      aria-label="Remove participant"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Participant / Team Members</th>
                  <th className="py-3 px-4">NOOR SHOW Team</th>
                  <th className="py-3 px-4">Approved At</th>
                  <th className="py-3 px-4">Connection &amp; Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E4] text-sm">
                {filteredApproved.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-[#5A6165]">
                      No approved participants match this filter.
                    </td>
                  </tr>
                )}
                {filteredApproved.map((reg) => (
                  <tr key={reg.id} className="hover:bg-[#F8FAF9]/60">
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#662D91]/10 text-[#662D91] font-bold text-sm">
                        {reg.participantCode}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        {reg.membersJson.map((m, i) => (
                          <div key={i} className="text-xs">
                            <span className="font-medium text-[#231F20]">{m.candidateName}</span>{' '}
                            <span className="text-[#5A6165] tabular-nums">
                              ({m.admissionNumber})
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-[#662D91]">
                      {Array.from(
                        new Set(reg.membersJson.map((m) => m.noorShowTeam).filter(Boolean)),
                      ).join(' · ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A6165] tabular-nums">
                      {reg.approvedAt ? new Date(reg.approvedAt).toLocaleTimeString() : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            reg.isConnected ? 'text-[#1F9D42]' : 'text-[#5A6165]'
                          }`}
                        >
                          {reg.isConnected ? (
                            <Wifi className="w-3.5 h-3.5" />
                          ) : (
                            <WifiOff className="w-3.5 h-3.5" />
                          )}
                          <span>{reg.isConnected ? 'Connected' : 'Offline'}</span>
                        </span>
                        {reg.isLocked && (
                          <span className="text-red-600 font-medium inline-flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Locked</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspecting(reg)}
                          className="p-2 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                          title="Inspect participant details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleLock(reg)}
                          className={`p-2 rounded-lg ${
                            reg.isLocked
                              ? 'text-[#1F9D42] hover:bg-emerald-50'
                              : 'text-[#5A6165] hover:text-red-600 hover:bg-red-50'
                          }`}
                          title={reg.isLocked ? 'Unlock participant' : 'Lock participant'}
                        >
                          {reg.isLocked ? (
                            <Unlock className="w-4 h-4" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemove(reg)}
                          className="p-2 rounded-lg text-[#5A6165] hover:text-red-600 hover:bg-red-50"
                          title="Remove participant"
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
      )}

      {/* Inspect Participant Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h4 className="text-base font-bold text-[#231F20]">
                Participant Code: {inspecting.participantCode}
              </h4>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4]">
                <div>
                  <p className="text-[#5A6165]">Participant Code</p>
                  <p className="text-base font-bold text-[#662D91] mt-0.5">
                    {inspecting.participantCode}
                  </p>
                </div>
                <div>
                  <p className="text-[#5A6165]">Approved By</p>
                  <p className="text-sm font-medium text-[#231F20] mt-0.5">
                    {inspecting.approvedBy || '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-bold text-[#231F20]">Registered Member Details</p>
                {inspecting.membersJson.map((m, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-[#E2E8E4] flex items-center justify-between"
                  >
                    <div>
                      <p className="font-medium text-[#231F20]">{m.candidateName}</p>
                      <p className="text-[#5A6165] tabular-nums">{m.admissionNumber}</p>
                    </div>
                    <span className="font-medium text-[#662D91]">{m.noorShowTeam}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Remove Participant Confirmation Modal */}
      {confirmRemove && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h4 className="text-base font-bold text-[#231F20]">
                Remove Participant {confirmRemove.participantCode}
              </h4>
              <button
                type="button"
                disabled={removingId !== null}
                onClick={() => setConfirmRemove(null)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] space-y-1.5">
                {confirmRemove.membersJson.map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#231F20]">
                      {m.candidateName || 'Candidate'}{' '}
                      <span className="text-[#5A6165] tabular-nums">({m.admissionNumber})</span>
                    </span>
                    <span className="font-medium text-[#662D91]">{m.noorShowTeam}</span>
                  </div>
                ))}
              </div>
              <p className="text-[#5A6165] leading-relaxed">
                Removing this registered participant will revoke their active competition session,
                free Participant Code{' '}
                <strong className="text-[#231F20]">{confirmRemove.participantCode}</strong>, and
                delete any live answers recorded for them in this competition.
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={removingId !== null}
                  onClick={() => setConfirmRemove(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] hover:bg-[#F2F5F3]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={removingId !== null}
                  onClick={() => handleRemoveParticipant(confirmRemove)}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{removingId === confirmRemove.id ? 'Removing…' : 'Remove Participant'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
