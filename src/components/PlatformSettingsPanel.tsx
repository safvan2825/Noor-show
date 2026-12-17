import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { staffFetch } from '../lib/api.ts';

interface PlatformSettingsData {
  eventName: string;
  tagline: string;
  defaultQuestionTimeLimitSec: number;
  defaultQuestionMarks: number;
  strictFullScreenPrompt: boolean;
  integrityLockEnabled: boolean;
}

export const PlatformSettingsPanel: React.FC = () => {
  const [settings, setSettings] = useState<PlatformSettingsData>({
    eventName: 'NOOR SHOW 26',
    tagline: 'Rekindle the Legacy',
    defaultQuestionTimeLimitSec: 30,
    defaultQuestionMarks: 10,
    strictFullScreenPrompt: true,
    integrityLockEnabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    staffFetch<{ settings: PlatformSettingsData }>('/api/settings')
      .then((res) => setSettings(res.settings))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await staffFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E2E8E4] rounded-2xl p-10 text-center text-xs text-[#5A6165]">
        Loading platform settings…
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#231F20]">Platform Settings</h2>
        <p className="text-xs text-[#5A6165] mt-1">
          Configure official NOOR SHOW 26 defaults for new competitions, scoring, and integrity
          monitoring.
        </p>
      </div>

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Platform settings updated successfully.</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E2E8E4] rounded-2xl p-4 sm:p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">
              Official Event Title
            </label>
            <input
              type="text"
              value={settings.eventName}
              onChange={(e) => setSettings({ ...settings, eventName: e.target.value })}
              className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#E2E8E4] rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">Event Tagline</label>
            <input
              type="text"
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm border border-[#E2E8E4] rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">
              Default Time Limit (sec)
            </label>
            <input
              type="number"
              min={5}
              max={300}
              value={settings.defaultQuestionTimeLimitSec}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  defaultQuestionTimeLimitSec: Number(e.target.value),
                })
              }
              className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm tabular-nums border border-[#E2E8E4] rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231F20] mb-1">
              Default Question Marks
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={settings.defaultQuestionMarks}
              onChange={(e) =>
                setSettings({ ...settings, defaultQuestionMarks: Number(e.target.value) })
              }
              className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm tabular-nums border border-[#E2E8E4] rounded-xl"
            />
          </div>
        </div>

        <div className="pt-2 space-y-3 border-t border-[#E2E8E4]">
          <label className="flex items-center justify-between gap-4 py-1 text-xs cursor-pointer">
            <div>
              <p className="font-medium text-[#231F20]">Full-Screen Prompt on Candidate Welcome</p>
              <p className="text-[#5A6165]">
                Encourage candidates to enter full-screen mode before the quiz starts.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.strictFullScreenPrompt}
              onChange={(e) =>
                setSettings({ ...settings, strictFullScreenPrompt: e.target.checked })
              }
              className="w-5 h-5 accent-[#1F9D42] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-1 text-xs cursor-pointer">
            <div>
              <p className="font-medium text-[#231F20]">
                Temporary Lock on Tab Switch / Visibility Loss
              </p>
              <p className="text-[#5A6165]">
                Automatically pause candidate interaction and notify the Quizmaster for review.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.integrityLockEnabled}
              onChange={(e) =>
                setSettings({ ...settings, integrityLockEnabled: e.target.checked })
              }
              className="w-5 h-5 accent-[#1F9D42] shrink-0"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-[#E2E8E4] flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving…' : 'Save Platform Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
