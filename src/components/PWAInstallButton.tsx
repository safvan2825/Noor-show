import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState<'ios' | 'browser' | null>(null);

  // Automatically suppress install UI when already launched as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowGuideModal('ios');
      return;
    }
    setShowGuideModal('browser');
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install NOOR SHOW 26 App"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-medium transition-all whitespace-nowrap ${
          isInstallable
            ? 'bg-noor-gradient border-transparent text-white shadow-xs hover:opacity-95'
            : 'bg-white border-[#E2E8E4] text-[#231F20] hover:border-[#1F9D42] hover:text-[#1F9D42]'
        } ${compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'} ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 no-print">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#E2E8E4] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1F9D42] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#231F20]">
                    {showGuideModal === 'ios'
                      ? 'Install on iPhone / iPad'
                      : 'Install NOOR SHOW 26 App'}
                  </h3>
                  <p className="text-[11px] text-[#5A6165]">Add directly to your home screen or desktop</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(null)}
                className="p-1.5 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showGuideModal === 'ios' ? (
              <ol className="space-y-2.5 text-xs text-[#231F20] bg-[#F8FAF9] border border-[#E2E8E4] rounded-xl p-4">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#662D91]">1.</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari&rsquo;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#662D91]">2.</span>
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#662D91]">3.</span>
                  <span>
                    Tap <strong>Add</strong> to launch NOOR SHOW 26 like a native app.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#231F20] bg-[#F8FAF9] border border-[#E2E8E4] rounded-xl p-4">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#662D91]">1.</span>
                  <span>
                    Open this app directly in <strong>Chrome</strong>, <strong>Edge</strong>, or your mobile browser (outside embedded preview frames).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#662D91]">2.</span>
                  <span>
                    Click the <strong>Install</strong> icon in the address bar or browser menu (<strong>Add to Home Screen / Install app</strong>).
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(null)}
              className="w-full py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-medium hover:bg-[#3A3537]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
