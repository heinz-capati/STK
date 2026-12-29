import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import {
  generateFlexReceiptPng,
  type FlexReceiptData,
  type GeneratedReceipt,
} from '../lib/flexReceiptCanvas';

interface FlexReceiptModalProps {
  open: boolean;
  data: FlexReceiptData;
  onClose: () => void;
}

export function FlexReceiptModal({ open, data, onClose }: FlexReceiptModalProps) {
  const [receipt, setReceipt] = useState<GeneratedReceipt | null>(null);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setRendering(true);
    setError(null);
    setFeedback(null);

    void generateFlexReceiptPng(data)
      .then((result) => {
        if (active) setReceipt(result);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to generate receipt.');
        }
      })
      .finally(() => {
        if (active) setRendering(false);
      });

    return () => {
      active = false;
    };
  }, [open, data]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const triggerDownload = () => {
    if (!receipt) return;
    const link = document.createElement('a');
    link.href = receipt.dataUrl;
    link.download = receipt.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setFeedback(`Saved ${receipt.filename}`);
  };

  const handleShare = async () => {
    if (!receipt) return;
    try {
      const file = new File([receipt.blob], receipt.filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles && typeof navigator.share === 'function') {
        await navigator.share({
          files: [file],
          title: `STK · ${data.monthLabel}`,
        });
        setFeedback('Receipt shared.');
        return;
      }
      // Graceful fallback on browsers without file Web Share API
      triggerDownload();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      triggerDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0A0A0A]/92 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flex-receipt-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] bg-[#111111] border border-[#1F1F1F] p-4 max-h-[92dvh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#1F1F1F]">
          <h3
            id="flex-receipt-title"
            className="font-mono text-[11px] font-medium tracking-[0.18em] text-[#F5F5F5] uppercase"
          >
            FLEX RECEIPT · {data.monthLabel}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flex receipt preview"
            className="p-1 text-[#888888] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        {/* PNG Preview Frame */}
        <div className="bg-[#080A0D] border border-[#1F242B] aspect-[450/620] w-full flex items-center justify-center overflow-hidden">
          {rendering ? (
            <span className="font-mono text-[10px] tracking-[0.18em] text-[#555555] uppercase">
              RENDERING 3X PNG...
            </span>
          ) : error ? (
            <span className="font-mono text-[11px] text-[#F5F5F5] px-4 text-center">{error}</span>
          ) : receipt ? (
            <img
              src={receipt.dataUrl}
              alt={`STK Flex Receipt for ${data.monthLabel}`}
              className="w-full h-full object-contain block"
            />
          ) : null}
        </div>

        {feedback && (
          <div className="text-center font-mono text-[10px] tracking-[0.12em] text-[#888888]">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={triggerDownload}
            disabled={!receipt || rendering}
            className="bg-[#00E5FF] text-[#0A0A0A] font-mono text-[10px] font-semibold tracking-[0.14em] py-3 uppercase flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity duration-150 disabled:opacity-40 cursor-pointer"
          >
            <Download size={13} strokeWidth={2} />
            <span>DOWNLOAD PNG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={!receipt || rendering}
            className="bg-transparent border border-[#1F1F1F] text-[#F5F5F5] hover:bg-[#161616] font-mono text-[10px] tracking-[0.14em] py-3 uppercase flex items-center justify-center gap-1.5 transition-colors duration-150 disabled:opacity-40 cursor-pointer"
          >
            <Share size={13} strokeWidth={1.5} />
            <span>SHARE</span>
          </button>
        </div>
      </div>
    </div>
  );
}
