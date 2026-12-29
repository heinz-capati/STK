import { X } from 'lucide-react';

interface UndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ message, onUndo, onDismiss }: UndoToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(8.25rem+env(safe-area-inset-bottom))] lg:bottom-5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-[360px] bg-[#111111] border border-[#1F1F1F] px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-2xl transition-all duration-150"
    >
      <span className="font-mono text-[11px] text-[#F5F5F5] truncate">{message}</span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#00E5FF] hover:opacity-80 uppercase transition-opacity duration-150 cursor-pointer"
        >
          UNDO
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-0.5 text-[#555555] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
