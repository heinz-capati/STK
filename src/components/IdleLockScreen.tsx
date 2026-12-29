import { useEffect, useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { formatShiftHMS, formatShortDateHeader } from '../lib/dateUtils';
import { StkLogo } from './StkLogo';

interface IdleLockScreenProps {
  hasPin: boolean;
  pinError: string | null;
  onUnlock: (pin?: string) => boolean;
  onClearError: () => void;
  onSignOut: () => void;
}

export function IdleLockScreen({
  hasPin,
  pinError,
  onUnlock,
  onClearError,
  onSignOut,
}: IdleLockScreenProps) {
  const [now, setNow] = useState(() => new Date());
  const [pinInput, setPinInput] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const clockSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ok = onUnlock(pinInput);
    if (!ok) {
      setPinInput('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0A] flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-[340px] flex flex-col items-center text-center">
        <div className="mb-8">
          <StkLogo size={24} />
        </div>

        <div className="font-mono text-[44px] font-medium leading-none tracking-[-0.03em] text-[#F5F5F5] tabular-nums">
          {formatShiftHMS(clockSeconds)}
        </div>
        <div className="mt-2 font-mono text-[11px] tracking-[0.18em] text-[#888888]">
          {formatShortDateHeader(now)}
        </div>

        <div className="mt-8 w-full border border-[#1F1F1F] bg-[#111111] p-5">
          <div className="flex items-center justify-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#888888] mb-4">
            <Lock size={12} strokeWidth={1.5} />
            <span>TERMINAL LOCKED · 5M IDLE</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {hasPin && (
              <div className="space-y-1.5">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    onClearError();
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  }}
                  placeholder="4-DIGIT PIN"
                  className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2.5 text-center font-mono text-[16px] tracking-[0.4em] text-[#F5F5F5] placeholder:text-[#555555] placeholder:tracking-[0.18em] placeholder:text-[11px] focus:outline-none focus:border-[#00E5FF]"
                />
                {pinError && (
                  <div className="font-mono text-[10px] tracking-[0.14em] text-[#F5F5F5]">
                    {pinError}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[12px] font-semibold tracking-[0.18em] py-2.5 uppercase hover:opacity-90 transition-opacity cursor-pointer"
            >
              UNLOCK
            </button>
          </form>

          <button
            type="button"
            onClick={onSignOut}
            className="mt-4 font-mono text-[10px] tracking-[0.14em] text-[#555555] hover:text-[#888888] uppercase cursor-pointer"
          >
            SIGN OUT
          </button>
        </div>
      </div>
    </div>
  );
}
