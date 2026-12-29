import { useEffect } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { formatCountdownDuration, formatTime12h } from '../lib/dateUtils';
import type { OverdueAnchorItem } from '../types/stk';

interface OverdueModalProps {
  items: OverdueAnchorItem[];
  onMarkDone: (anchorId: string) => void;
  onSnooze1h: (anchorId: string) => void;
}

/**
 * Overdue Hard-Stop Interstitial:
 * STRICT: NO close (X) button, NO backdrop click dismiss, Escape blocked.
 * ONLY two actions: "MARK DONE" and "Snooze 1h".
 */
export function OverdueModal({ items, onMarkDone, onSnooze1h }: OverdueModalProps) {
  const current = items[0];

  useEffect(() => {
    if (!current) return;
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockEscape, true);
    return () => window.removeEventListener('keydown', blockEscape, true);
  }, [current]);

  if (!current) return null;

  const { anchor, overdueMs } = current;

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0A0A0A]/98 backdrop-blur-md flex items-center justify-center px-5"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="overdue-anchor-title"
    >
      <div className="w-full max-w-[380px] bg-[#111111] border border-[#1F1F1F] p-6">
        <div className="flex items-center justify-between pb-4 border-b border-[#1F1F1F]">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#F5F5F5] uppercase">
            <AlertTriangle size={13} strokeWidth={1.5} />
            <span>OVERDUE ANCHOR</span>
          </div>
          {items.length > 1 && (
            <span className="font-mono text-[10px] tracking-[0.14em] text-[#888888] tabular-nums">
              1 / {items.length}
            </span>
          )}
        </div>

        <div className="py-7">
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#888888] uppercase">
            {anchor.period} ANCHOR
            {anchor.duration_minutes ? ` · ${anchor.duration_minutes}M` : ''}
          </div>
          <h2
            id="overdue-anchor-title"
            className="mt-2 text-[22px] font-medium tracking-[-0.02em] text-[#F5F5F5] leading-snug"
          >
            {anchor.title}
          </h2>
          <div className="mt-3 flex items-center gap-2 font-mono text-[12px] text-[#888888] tabular-nums">
            <Clock size={13} strokeWidth={1.5} />
            <span>
              {anchor.due_time ? `DUE ${formatTime12h(anchor.due_time)}` : 'PAST DUE'}
            </span>
            <span className="text-[#555555]">·</span>
            <span className="text-[#F5F5F5]">+{formatCountdownDuration(overdueMs)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <button
            type="button"
            onClick={() => onMarkDone(anchor.id)}
            className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[12px] font-semibold tracking-[0.16em] py-3 uppercase hover:opacity-90 transition-opacity cursor-pointer"
          >
            MARK DONE
          </button>
          <button
            type="button"
            onClick={() => onSnooze1h(anchor.id)}
            className="w-full bg-[#0A0A0A] border border-[#1F1F1F] text-[#F5F5F5] font-mono text-[12px] tracking-[0.1em] py-3 hover:bg-[#161616] transition-colors cursor-pointer"
          >
            Snooze 1h
          </button>
        </div>
      </div>
    </div>
  );
}
