import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { downloadStaffFile, staffFetch } from '../lib/api.ts';
import { NOOR_SHOW_TEAMS, type CandidateRecord, type NoorShowTeam } from '../types/quiz.ts';

interface CandidateDatabasePanelProps {
  competitionId: number;
  competitionName: string;
  onUpdated?: () => void;
}

interface ParsedImportRow {
  admissionNumber: string;
  candidateName: string;
  noorShowTeam: string;
}

export const CandidateDatabasePanel: React.FC<CandidateDatabasePanelProps> = ({
  competitionId,
  competitionName,
  onUpdated,
}) => {
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual Entry Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [editing, setEditing] = useState<CandidateRecord | null>(null);
  const [admInput, setAdmInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [teamInput, setTeamInput] = useState<NoorShowTeam>('Victus');
  const [saving, setSaving] = useState(false);

  // Excel / CSV Import Wizard
  const [importOpen, setImportOpen] = useState(false);
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawMatrix, setRawMatrix] = useState<Record<string, string>[]>([]);
  const [colMap, setColMap] = useState({ adm: '', name: '', team: '' });
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importing, setImporting] = useState(false);

  const loadCandidates = async () => {
    setLoading(true);
    try {
      const data = await staffFetch<{ candidates: CandidateRecord[] }>(
        `/api/competitions/${competitionId}/candidates`,
      );
      setCandidates(data.candidates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCandidates();
  }, [competitionId]);

  const existingAdmSet = useMemo(
    () => new Set(candidates.map((c) => c.admissionNumber.toUpperCase())),
    [candidates],
  );

  const openManualCreate = () => {
    setEditing(null);
    setAdmInput('');
    setNameInput('');
    setTeamInput('Victus');
    setError(null);
    setManualOpen(true);
  };

  const openManualEdit = (c: CandidateRecord) => {
    setEditing(c);
    setAdmInput(c.admissionNumber);
    setNameInput(c.candidateName);
    setTeamInput(c.noorShowTeam);
    setError(null);
    setManualOpen(true);
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await staffFetch(`/api/competitions/${competitionId}/candidates/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            admissionNumber: admInput.trim().toUpperCase(),
            candidateName: nameInput.trim(),
            noorShowTeam: teamInput,
          }),
        });
      } else {
        await staffFetch(`/api/competitions/${competitionId}/candidates`, {
          method: 'POST',
          body: JSON.stringify({
            admissionNumber: admInput.trim().toUpperCase(),
            candidateName: nameInput.trim(),
            noorShowTeam: teamInput,
          }),
        });
      }
      setManualOpen(false);
      await loadCandidates();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save candidate.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await staffFetch(`/api/competitions/${competitionId}/candidates/${id}`, {
        method: 'DELETE',
      });
      await loadCandidates();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete candidate.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });
      if (rows.length === 0) {
        setError('The uploaded file contains no data rows.');
        return;
      }

      const headers = Object.keys(rows[0]);
      const strRows = rows.map((r) => {
        const out: Record<string, string> = {};
        for (const h of headers) out[h] = String(r[h] ?? '').trim();
        return out;
      });

      // Auto-detect columns
      const findCol = (keywords: string[]) =>
        headers.find((h) => keywords.some((k) => h.toLowerCase().includes(k))) || headers[0] || '';

      const detected = {
        adm: findCol(['admission', 'adm', 'id', 'no']),
        name: findCol(['name', 'candidate', 'student']),
        team: findCol(['team', 'house', 'noor']),
      };

      setRawHeaders(headers);
      setRawMatrix(strRows);
      setColMap(detected);
      setImportRows(
        strRows.map((r) => ({
          admissionNumber: (r[detected.adm] || '').toUpperCase(),
          candidateName: r[detected.name] || '',
          noorShowTeam: r[detected.team] || '',
        })),
      );
      setImportOpen(true);
    } catch {
      setError('Unable to read spreadsheet file. Please upload a valid .xlsx or .csv file.');
    } finally {
      e.target.value = '';
    }
  };

  const applyColumnMapping = (nextMap: { adm: string; name: string; team: string }) => {
    setColMap(nextMap);
    setImportRows(
      rawMatrix.map((r) => ({
        admissionNumber: (r[nextMap.adm] || '').toUpperCase(),
        candidateName: r[nextMap.name] || '',
        noorShowTeam: r[nextMap.team] || '',
      })),
    );
  };

  // Live validation across preview rows
  const validatedImportRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of importRows) {
      const k = r.admissionNumber.trim().toUpperCase();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }

    return importRows.map((r) => {
      const issues: string[] = [];
      const adm = r.admissionNumber.trim().toUpperCase();
      const name = r.candidateName.trim();
      const team = r.noorShowTeam.trim();
      const isEmptyRow = !adm && !name && !team;

      if (isEmptyRow) {
        issues.push('Empty row');
      } else {
        if (!adm) issues.push('Missing Admission Number');
        if (!name) issues.push('Missing Candidate Name');
        if (!(NOOR_SHOW_TEAMS as readonly string[]).includes(team)) {
          issues.push('Invalid NOOR SHOW Team (must be Victus, Gladius, Legion, or Titan)');
        }
        if (adm && existingAdmSet.has(adm)) {
          issues.push('Already exists in competition database');
        }
        if (adm && (counts.get(adm) || 0) > 1) {
          issues.push('Duplicate Admission Number in file');
        }
      }

      return { ...r, issues, isValid: issues.length === 0 };
    });
  }, [importRows, existingAdmSet]);

  const invalidCount = validatedImportRows.filter((r) => !r.isValid).length;

  const updateImportCell = (idx: number, field: keyof ParsedImportRow, val: string) => {
    setImportRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)),
    );
  };

  const removeImportRow = (idx: number) => {
    setImportRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmImport = async () => {
    if (invalidCount > 0 || importRows.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await staffFetch<{ importedCount: number }>(
        `/api/competitions/${competitionId}/candidates/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({ records: importRows }),
        },
      );
      setImportOpen(false);
      setNotice(`Successfully imported ${res.importedCount} candidates into ${competitionName}.`);
      setTimeout(() => setNotice(null), 5000);
      await loadCandidates();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save imported candidates.');
    } finally {
      setImporting(false);
    }
  };

  const filtered = candidates.filter((c) => {
    const matchesSearch =
      c.admissionNumber.toLowerCase().includes(search.toLowerCase()) ||
      c.candidateName.toLowerCase().includes(search.toLowerCase());
    const matchesTeam = teamFilter === 'all' || c.noorShowTeam === teamFilter;
    return matchesSearch && matchesTeam;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#231F20]">
            Candidate Database · {competitionName}
          </h3>
          <p className="text-xs text-[#5A6165] mt-0.5">
            Official admission-number registry strictly scoped to this competition.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadStaffFile(
                '/api/templates/candidates/xlsx',
                'noor-show-26-candidates-template.xlsx',
              )
            }
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Excel Template</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadStaffFile(
                '/api/templates/candidates/csv',
                'noor-show-26-candidates-template.csv',
              )
            }
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>CSV Template</span>
          </button>
          <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#662D91] text-[#662D91] bg-white text-xs font-medium hover:bg-[#662D91]/5 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Import Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={openManualCreate}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Candidate</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#5A6165] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search admission number or name…"
              className="w-full min-h-[42px] md:min-h-[36px] pl-9 pr-3 py-2 text-base md:text-xs border border-[#E2E8E4] rounded-lg focus:outline-none focus:border-[#1F9D42]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F2F5F3] rounded-lg overflow-x-auto">
            {(['all', ...NOOR_SHOW_TEAMS] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTeamFilter(t)}
                className={`min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  teamFilter === t
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                {t === 'all' ? `All (${candidates.length})` : t}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Candidate Cards (< 768px) */}
        <div className="md:hidden divide-y divide-[#E2E8E4]">
          {loading && (
            <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
              Loading candidate database…
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
              No candidates found. Add candidates manually or import an Excel/CSV file.
            </div>
          )}
          {filtered.map((c) => (
            <div key={c.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#231F20] truncate">{c.candidateName}</p>
                <p className="text-xs text-[#5A6165] tabular-nums mt-0.5">
                  {c.admissionNumber} ·{' '}
                  <span className="font-semibold text-[#662D91]">{c.noorShowTeam}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openManualEdit(c)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] inline-flex items-center justify-center"
                  title="Edit candidate"
                  aria-label="Edit candidate"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(c.id)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-red-600 inline-flex items-center justify-center"
                  title="Delete candidate"
                  aria-label="Delete candidate"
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
                <th className="py-3 px-4">Admission Number</th>
                <th className="py-3 px-4">Candidate Name</th>
                <th className="py-3 px-4">NOOR SHOW Team</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E4] text-sm">
              {loading && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-xs text-[#5A6165]">
                    Loading candidate database…
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-xs text-[#5A6165]">
                    No candidates found. Add candidates manually or import an Excel/CSV file.
                  </td>
                </tr>
              )}
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-[#F8FAF9]/60">
                  <td className="py-3 px-4 font-medium text-[#231F20] tabular-nums">
                    {c.admissionNumber}
                  </td>
                  <td className="py-3 px-4 text-[#231F20]">{c.candidateName}</td>
                  <td className="py-3 px-4 text-xs font-medium text-[#662D91]">
                    {c.noorShowTeam}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openManualEdit(c)}
                        className="p-2 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                        title="Edit candidate"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="p-2 rounded-lg text-[#5A6165] hover:text-red-600 hover:bg-red-50"
                        title="Delete candidate"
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

      {/* Manual Entry Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between shrink-0">
              <h4 className="text-base font-bold text-[#231F20]">
                {editing ? 'Edit Candidate Record' : 'Add Official Candidate'}
              </h4>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleManualSave} className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  Admission Number
                </label>
                <input
                  type="text"
                  required
                  value={admInput}
                  onChange={(e) => setAdmInput(e.target.value.toUpperCase())}
                  placeholder="e.g. NS26-1001"
                  className="w-full min-h-[42px] px-3 py-2 text-sm tabular-nums uppercase border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#1F9D42]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  Official Candidate Name
                </label>
                <input
                  type="text"
                  required
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Full registered name"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-[#E2E8E4] rounded-xl focus:outline-none focus:border-[#1F9D42]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231F20] mb-1">
                  NOOR SHOW Team
                </label>
                <select
                  value={teamInput}
                  onChange={(e) => setTeamInput(e.target.value as NoorShowTeam)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-[#E2E8E4] rounded-xl bg-white focus:outline-none focus:border-[#1F9D42]"
                >
                  {NOOR_SHOW_TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save Candidate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel / CSV Import Validation & Preview Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#1F9D42]" />
                <div>
                  <h4 className="text-base font-bold text-[#231F20]">
                    Import Candidates · Preview &amp; Validation
                  </h4>
                  <p className="text-xs text-[#5A6165]">
                    Map columns, review validation errors, and correct any issues before saving.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1.5 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 border-b border-[#E2E8E4] bg-[#F8FAF9] grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#5A6165] mb-1">
                  Admission Number Column
                </label>
                <select
                  value={colMap.adm}
                  onChange={(e) => applyColumnMapping({ ...colMap, adm: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8E4] rounded-lg"
                >
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A6165] mb-1">
                  Candidate Name Column
                </label>
                <select
                  value={colMap.name}
                  onChange={(e) => applyColumnMapping({ ...colMap, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8E4] rounded-lg"
                >
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5A6165] mb-1">
                  NOOR SHOW Team Column
                </label>
                <select
                  value={colMap.team}
                  onChange={(e) => applyColumnMapping({ ...colMap, team: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8E4] rounded-lg"
                >
                  {rawHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-6 py-3 border-b border-[#E2E8E4] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-medium text-[#231F20] tabular-nums">
                  Total Rows: {validatedImportRows.length}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#1F9D42] font-medium tabular-nums">
                  Valid: {validatedImportRows.length - invalidCount}
                </span>
                <span aria-hidden="true">·</span>
                <span className={invalidCount > 0 ? 'text-red-600 font-medium tabular-nums' : 'text-[#5A6165] tabular-nums'}>
                  Errors: {invalidCount}
                </span>
              </div>
              {invalidCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setImportRows((prev) =>
                      prev.filter((_, i) => validatedImportRows[i]?.isValid),
                    )
                  }
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  Remove All Invalid Rows
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              {/* Mobile Editable Import Cards (< 768px) */}
              <div className="md:hidden divide-y divide-[#E2E8E4]">
                {validatedImportRows.map((row, idx) => (
                  <div key={idx} className={`p-4 space-y-2.5 ${row.isValid ? '' : 'bg-red-50/60'}`}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#5A6165] tabular-nums">Row #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        {row.isValid ? (
                          <span className="text-[#1F9D42] font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid</span>
                          </span>
                        ) : (
                          <span className="text-red-600 font-medium inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Error</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeImportRow(idx)}
                          className="p-1.5 rounded-lg text-[#5A6165] hover:text-red-600"
                          aria-label="Remove row"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={row.admissionNumber}
                        onChange={(e) =>
                          updateImportCell(idx, 'admissionNumber', e.target.value.toUpperCase())
                        }
                        placeholder="Admission No."
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-[#E2E8E4] rounded-lg bg-white text-base sm:text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={row.candidateName}
                        onChange={(e) => updateImportCell(idx, 'candidateName', e.target.value)}
                        placeholder="Candidate Name"
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-[#E2E8E4] rounded-lg bg-white text-base sm:text-xs"
                      />
                      <select
                        value={row.noorShowTeam}
                        onChange={(e) => updateImportCell(idx, 'noorShowTeam', e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-[#E2E8E4] rounded-lg bg-white text-base sm:text-xs"
                      >
                        {!(NOOR_SHOW_TEAMS as readonly string[]).includes(row.noorShowTeam) && (
                          <option value={row.noorShowTeam}>
                            {row.noorShowTeam || '(Select Team)'}
                          </option>
                        )}
                        {NOOR_SHOW_TEAMS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    {!row.isValid && (
                      <p className="text-[11px] text-red-600 font-medium">{row.issues.join('; ')}</p>
                    )}
                  </div>
                ))}
              </div>

              <table className="hidden md:table w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#F8FAF9] border-b border-[#E2E8E4] text-[11px] font-medium text-[#5A6165]">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Admission Number</th>
                    <th className="py-2.5 px-3">Candidate Name</th>
                    <th className="py-2.5 px-3">NOOR SHOW Team</th>
                    <th className="py-2.5 px-3">Validation</th>
                    <th className="py-2.5 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E4] text-xs">
                  {validatedImportRows.map((row, idx) => (
                    <tr key={idx} className={row.isValid ? '' : 'bg-red-50/50'}>
                      <td className="py-2 px-3 text-[#5A6165] tabular-nums">{idx + 1}</td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.admissionNumber}
                          onChange={(e) =>
                            updateImportCell(idx, 'admissionNumber', e.target.value.toUpperCase())
                          }
                          className="w-full px-2 py-1 border border-[#E2E8E4] rounded bg-white text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.candidateName}
                          onChange={(e) => updateImportCell(idx, 'candidateName', e.target.value)}
                          className="w-full px-2 py-1 border border-[#E2E8E4] rounded bg-white text-xs"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={row.noorShowTeam}
                          onChange={(e) => updateImportCell(idx, 'noorShowTeam', e.target.value)}
                          className="w-full px-2 py-1 border border-[#E2E8E4] rounded bg-white text-xs"
                        >
                          {!(NOOR_SHOW_TEAMS as readonly string[]).includes(row.noorShowTeam) && (
                            <option value={row.noorShowTeam}>
                              {row.noorShowTeam || '(Select Team)'}
                            </option>
                          )}
                          {NOOR_SHOW_TEAMS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        {row.isValid ? (
                          <span className="text-[#1F9D42] font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid</span>
                          </span>
                        ) : (
                          <span className="text-red-600 font-medium inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{row.issues.join('; ')}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeImportRow(idx)}
                          className="p-1 text-[#5A6165] hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 sm:px-6 py-4 border-t border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAF9]">
              <p className="text-xs text-[#5A6165]">
                {invalidCount > 0
                  ? 'Fix or remove highlighted rows before importing.'
                  : 'All rows passed validation and are ready to import.'}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-medium text-[#5A6165]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={invalidCount > 0 || importRows.length === 0 || importing}
                  onClick={handleConfirmImport}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
                >
                  {importing ? 'Importing…' : `Confirm & Import (${importRows.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
