import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import { staffFetch } from '../lib/api.ts';
import { NoorLogoLockup } from './NoorBrand.tsx';

interface QrData {
  competitionId: number;
  name: string;
  mode: string;
  teamSize: number;
  passcode: string;
  qrToken: string;
  joinUrl: string;
  qrDataUrl: string;
}

interface QrPasscodeModalProps {
  competitionId: number;
  onClose: () => void;
  onPreviewCandidateJoin?: (qrToken: string) => void;
}

export const QrPasscodeModal: React.FC<QrPasscodeModalProps> = ({
  competitionId,
  onClose,
  onPreviewCandidateJoin,
}) => {
  const [data, setData] = useState<QrData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'passcode' | 'url' | null>(null);

  useEffect(() => {
    let active = true;
    staffFetch<QrData>(`/api/competitions/${competitionId}/qr`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load QR code.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [competitionId]);

  const copyText = async (text: string, field: 'passcode' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // clipboard blocked in sandbox fallback
    }
  };

  const handleDownloadQr = () => {
    if (!data) return;
    const a = document.createElement('a');
    a.href = data.qrDataUrl;
    a.download = `NOOR-SHOW-26-QR-${data.passcode}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E2E8E4] rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8E4] flex items-center justify-between no-print shrink-0">
          <h3 className="text-base font-bold text-[#231F20]">Competition Joining QR &amp; Passcode</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {loading && (
            <div className="py-12 text-center text-sm text-[#5A6165]">Generating official QR code…</div>
          )}
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {data && (
            <>
              {/* Printable Official Poster Card */}
              <div className="border border-[#E2E8E4] rounded-xl p-5 sm:p-6 text-center bg-[#F8FAF9] space-y-4">
                <div className="flex justify-center">
                  <NoorLogoLockup compact />
                </div>
                <div>
                  <h4 className="text-lg font-bold text-[#231F20]">{data.name}</h4>
                  <p className="text-xs text-[#5A6165] mt-0.5">
                    {data.mode === 'team' ? `Team Mode · ${data.teamSize} Members per Team` : 'Individual Mode'}
                  </p>
                </div>

                <div className="inline-block p-3 bg-white border border-[#E2E8E4] rounded-xl">
                  <img
                    src={data.qrDataUrl}
                    alt={`QR code for ${data.name}`}
                    className="w-44 h-44 sm:w-52 sm:h-52 mx-auto"
                  />
                </div>

                <div className="space-y-1">
                  <p className="text-xs text-[#5A6165] font-medium">Unique Competition Passcode</p>
                  <p className="text-2xl font-bold tracking-widest text-[#662D91] tabular-nums">
                    {data.passcode}
                  </p>
                </div>
              </div>

              {/* Copy Controls */}
              <div className="space-y-2.5 no-print">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={data.joinUrl}
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 text-xs bg-[#F8FAF9] border border-[#E2E8E4] rounded-lg text-[#5A6165] truncate"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(data.joinUrl, 'url')}
                    className="px-3 py-2 min-h-[42px] text-xs font-medium border border-[#E2E8E4] rounded-lg hover:bg-[#F2F5F3] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {copiedField === 'url' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1F9D42]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => copyText(data.passcode, 'passcode')}
                    className="min-h-[42px] px-3 py-2.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    {copiedField === 'passcode' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1F9D42]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Passcode</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="min-h-[42px] px-3 py-2.5 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="min-h-[42px] col-span-2 sm:col-span-1 px-3 py-2.5 rounded-xl bg-[#231F20] text-white text-xs font-medium hover:bg-[#3A3537] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Sheet</span>
                  </button>
                </div>

                {onPreviewCandidateJoin && (
                  <button
                    type="button"
                    onClick={() => onPreviewCandidateJoin(data.qrToken)}
                    className="w-full min-h-[40px] py-2 text-xs font-medium text-[#662D91] hover:underline inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Candidate Joining Screen in Preview</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
