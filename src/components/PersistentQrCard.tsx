import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Maximize2, QrCode } from 'lucide-react';
import { staffFetch } from '../lib/api.ts';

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

interface PersistentQrCardProps {
  competitionId: number;
  passcode: string;
  onOpenModal: () => void;
}

export const PersistentQrCard: React.FC<PersistentQrCardProps> = ({
  competitionId,
  passcode,
  onOpenModal,
}) => {
  const [data, setData] = useState<QrData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'passcode' | 'url' | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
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
  }, [competitionId, passcode]);

  const copyText = async (text: string, field: 'passcode' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // clipboard blocked fallback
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

  return (
    <aside
      aria-label="Live Competition QR Code and Passcode"
      className="bg-white border border-[#E2E8E4] rounded-2xl p-4 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#1F9D42]/10 text-[#1F9D42] flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#231F20] leading-tight">Scan to Join</p>
            <p className="text-[11px] text-[#5A6165] leading-tight">Candidate QR</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenModal}
          className="p-1.5 rounded-lg border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
          title="Expand & Print Official QR Sheet"
          aria-label="Expand and Print QR Sheet"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="bg-[#F8FAF9] border border-[#E2E8E4] rounded-xl p-3 flex flex-col items-center text-center">
        {loading ? (
          <div className="w-36 h-36 flex items-center justify-center text-[11px] text-[#5A6165]">
            Loading QR…
          </div>
        ) : error || !data ? (
          <div className="w-36 h-36 flex items-center justify-center text-[11px] text-red-600 px-2">
            {error || 'QR unavailable'}
          </div>
        ) : (
          <div className="p-2 bg-white border border-[#E2E8E4] rounded-lg">
            <img
              src={data.qrDataUrl}
              alt={`Join QR code for ${data.name}`}
              className="w-36 h-36 sm:w-40 sm:h-40 block"
            />
          </div>
        )}

        <div className="mt-2.5 w-full">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[#5A6165]">
            Passcode
          </p>
          <p className="text-base font-bold tracking-wider text-[#662D91] tabular-nums mt-0.5 break-all">
            {data?.passcode || passcode}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!data}
          onClick={() => data && copyText(data.joinUrl, 'url')}
          className="min-h-[38px] px-2.5 py-2 rounded-xl border border-[#E2E8E4] text-[11px] font-medium text-[#231F20] hover:bg-[#F2F5F3] disabled:opacity-50 inline-flex items-center justify-center gap-1 whitespace-nowrap"
        >
          {copiedField === 'url' ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#1F9D42]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#5A6165]" />
              <span>Copy Link</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={!data}
          onClick={() => data && copyText(data.passcode, 'passcode')}
          className="min-h-[38px] px-2.5 py-2 rounded-xl border border-[#E2E8E4] text-[11px] font-medium text-[#231F20] hover:bg-[#F2F5F3] disabled:opacity-50 inline-flex items-center justify-center gap-1 whitespace-nowrap"
        >
          {copiedField === 'passcode' ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#1F9D42]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#5A6165]" />
              <span>Copy Code</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!data}
          onClick={handleDownloadQr}
          className="min-h-[38px] px-2.5 py-2 rounded-xl bg-noor-gradient text-white text-[11px] font-medium hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Save QR</span>
        </button>

        <button
          type="button"
          onClick={onOpenModal}
          className="min-h-[38px] px-2.5 py-2 rounded-xl bg-[#231F20] text-white text-[11px] font-medium hover:bg-[#3A3537] inline-flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Expand</span>
        </button>
      </div>
    </aside>
  );
};
