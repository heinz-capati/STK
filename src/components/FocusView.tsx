import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Pause, Play, ShieldCheck, X } from 'lucide-react';
import { formatMinutesCompact, formatTimerMMSS } from '../lib/dateUtils';
import type { FocusPhase } from '../lib/focusAntiCheat';
import type { FocusTarget } from '../types/stk';

interface FocusViewProps {
  phase: FocusPhase;
  activeTarget: FocusTarget;
  targetSeconds: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  recordedSeconds: number;
  progress: number;
  isRunning: boolean;
  isOpenMode: boolean;
  isServerSynced: boolean;
  canConfirm: boolean;
  confirmRemainingSeconds: number;
  onToggleRunning: () => void;
  onAbandonSession: () => void;
  onRestartSession: () => void;
  onConfirmDone: () => void;
  onFinishAndLog: () => void;
  onBackToToday: () => void;
  onClearTarget: () => void;
  onQuickPreset: (minutes: number) => void;
  onSelectOpenMode: () => void;
}

const PRESETS = [15, 30, 45, 60];
const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function FocusView({
  phase,
  activeTarget,
  targetSeconds,
  remainingSeconds,
  elapsedSeconds,
  recordedSeconds,
  progress,
  isRunning,
  isOpenMode,
  isServerSynced,
  canConfirm,
  confirmRemainingSeconds,
  onToggleRunning,
  onAbandonSession,
  onRestartSession,
  onConfirmDone,
  onFinishAndLog,
  onBackToToday,
  onClearTarget,
  onQuickPreset,
  onSelectOpenMode,
}: FocusViewProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState('75');

  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);
  const isFree = activeTarget.kind === 'free';

  const isRunningState = phase === 'RUNNING' || phase === 'PAUSED';
  const isElapsedState = !isOpenMode && canConfirm && phase === 'AWAITING_CONFIRM';
  const isVerifiedState = phase === 'CONFIRMED';
  const isUnverifiedState = phase === 'UNVERIFIED';

  const isCustomPresetActive =
    isFree && !isOpenMode && !PRESETS.includes(activeTarget.durationMinutes);
  const canEarlyLogFree = isFree && isRunningState && elapsedSeconds >= 60;
  const loggedMinutes = Math.floor(elapsedSeconds / 60);

  const sessionDurationLabel = isOpenMode
    ? 'OPEN SESSION'
    : `${formatMinutesCompact(Math.max(1, Math.round(targetSeconds / 60)))} SESSION`;

  const displayClockSeconds = isOpenMode ? elapsedSeconds : remainingSeconds;

  const handleApplyCustom = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(customDraft));
    if (!Number.isFinite(parsed) || parsed < 1) return;
    const clamped = Math.min(720, parsed);
    onQuickPreset(clamped);
    setCustomDraft(String(clamped));
    setCustomOpen(false);
  };

  return (
    <div className="flex flex-col items-center justify-between min-h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] lg:min-h-[calc(100dvh-3.25rem)] px-6 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:py-8">
      {/* Header / Active Target Meta */}
      <div className="w-full flex flex-col items-center text-center">
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-[#888888] uppercase">
          <span>
            {isFree
              ? 'FOCUS'
              : activeTarget.kind === 'anchor'
                ? `${activeTarget.period ?? ''} ANCHOR`
                : 'TASK'}
          </span>
          <span className="text-[#555555]">·</span>
          <span className="tabular-nums">{sessionDurationLabel}</span>
          {activeTarget.tag && (
            <>
              <span className="text-[#555555]">·</span>
              <span>#{activeTarget.tag}</span>
            </>
          )}
        </div>

        <div className="mt-2 flex items-center justify-center gap-2 max-w-full">
          <h2 className="text-[18px] font-medium tracking-[-0.02em] text-[#F5F5F5] truncate">
            {activeTarget.title}
          </h2>
          {!isFree && !isRunningState && !isElapsedState && (
            <button
              type="button"
              onClick={onClearTarget}
              aria-label="Detach target"
              className="p-1 text-[#555555] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          )}
        </div>

        {/* Preset pills + OPEN + CUSTOM when idle in Free Focus */}
        {isFree && !isRunningState && !isElapsedState && !isVerifiedState && (
          <div className="mt-5 flex flex-col items-center gap-2.5 w-full">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {PRESETS.map((minutes) => {
                const selected = !isOpenMode && activeTarget.durationMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => {
                      setCustomOpen(false);
                      onQuickPreset(minutes);
                    }}
                    className={`h-7 px-3 rounded-full border font-mono text-[10px] tracking-[0.12em] tabular-nums transition-colors duration-150 cursor-pointer ${
                      selected
                        ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/5'
                        : 'border-[#1F1F1F] text-[#888888] bg-[#111111] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {formatMinutesCompact(minutes)}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setCustomOpen(false);
                  onSelectOpenMode();
                }}
                className={`h-7 px-3 rounded-full border font-mono text-[10px] tracking-[0.12em] transition-colors duration-150 cursor-pointer ${
                  isOpenMode
                    ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/5'
                    : 'border-[#1F1F1F] text-[#888888] bg-[#111111] hover:text-[#F5F5F5]'
                }`}
              >
                OPEN
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!customOpen && isCustomPresetActive) {
                    setCustomDraft(String(activeTarget.durationMinutes));
                  }
                  setCustomOpen((prev) => !prev);
                }}
                className={`h-7 px-3 rounded-full border font-mono text-[10px] tracking-[0.12em] tabular-nums transition-colors duration-150 cursor-pointer ${
                  customOpen || isCustomPresetActive
                    ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/5'
                    : 'border-[#1F1F1F] text-[#888888] bg-[#111111] hover:text-[#F5F5F5]'
                }`}
              >
                {isCustomPresetActive
                  ? `CUSTOM · ${formatMinutesCompact(activeTarget.durationMinutes)}`
                  : 'CUSTOM'}
              </button>
            </div>

            {customOpen && (
              <form
                onSubmit={handleApplyCustom}
                className="flex items-center gap-2 bg-[#111111] border border-[#1F1F1F] px-2.5 py-1.5"
              >
                <input
                  id="focus-custom-minutes"
                  name="custom_minutes"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={720}
                  step={1}
                  autoFocus
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  aria-label="Custom duration in minutes"
                  className="w-16 bg-transparent font-mono text-base lg:text-[11px] text-[#F5F5F5] tabular-nums focus:outline-none text-right"
                />
                <span className="font-mono text-[9px] tracking-[0.14em] text-[#555555]">MIN</span>
                <button
                  type="submit"
                  className="h-6 px-2.5 bg-[#00E5FF] text-[#0A0A0A] font-mono text-[9px] font-semibold tracking-[0.14em] uppercase hover:opacity-90 transition-opacity cursor-pointer"
                >
                  SET
                </button>
              </form>
            )}
          </div>
        )}

        {/* Discreet SERVER SYNCED badge during active/elapsed anti-cheat states */}
        {(isRunningState || isElapsedState) && (
          <div className="mt-4 inline-flex items-center gap-1.5 px-2.5 py-0.5 border border-[#1F1F1F] bg-[#111111] font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase">
            <ShieldCheck
              size={11}
              strokeWidth={1.5}
              className={isServerSynced ? 'text-[#00E5FF]' : 'text-[#555555]'}
            />
            <span>{isServerSynced ? 'SERVER SYNCED' : 'SYNCING'}</span>
          </div>
        )}
      </div>

      {/* State 3 — VERIFIED replaces countdown ring with crisp verification state */}
      {isVerifiedState ? (
        <div className="my-10 flex flex-col items-center text-center space-y-3">
          <CheckCircle2 size={56} strokeWidth={1.25} className="text-[#00E5FF]" />
          <div className="font-mono text-[12px] tracking-[0.22em] text-[#00E5FF] uppercase">
            SESSION VERIFIED
          </div>
          <div className="font-mono text-[32px] font-medium tracking-[-0.02em] text-[#F5F5F5] tabular-nums leading-none">
            {formatTimerMMSS(recordedSeconds || targetSeconds)}
          </div>
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#888888] uppercase">
            RECORDED DURATION
          </div>
        </div>
      ) : (
        /* Razor-thin 1px ring + delicate Electric Cyan progress arc */
        <div className="relative my-8 flex items-center justify-center">
          <svg width="232" height="232" viewBox="0 0 232 232" className="-rotate-90">
            <circle
              cx="116"
              cy="116"
              r={RING_RADIUS}
              fill="none"
              stroke="#1F1F1F"
              strokeWidth="1"
            />
            <circle
              cx="116"
              cy="116"
              r={RING_RADIUS}
              fill="none"
              stroke="#00E5FF"
              strokeWidth="1.5"
              strokeLinecap="butt"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-150 linear"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div
              className={`font-mono text-[46px] font-medium leading-none tracking-[-0.03em] tabular-nums transition-colors duration-150 ${
                isElapsedState ? 'text-[#00E5FF]' : 'text-[#F5F5F5]'
              }`}
            >
              {formatTimerMMSS(displayClockSeconds)}
            </div>
            <div
              className={`mt-3 font-mono text-[10px] tracking-[0.22em] uppercase transition-colors duration-150 ${
                isElapsedState || isRunning ? 'text-[#00E5FF]' : 'text-[#555555]'
              }`}
            >
              {isElapsedState
                ? 'TIME ELAPSED'
                : isUnverifiedState
                  ? 'UNVERIFIED'
                  : isRunning
                    ? 'RUNNING'
                    : phase === 'PAUSED'
                      ? 'PAUSED'
                      : isOpenMode
                        ? 'STOPWATCH'
                        : 'STANDBY'}
            </div>
          </div>
        </div>
      )}

      {/* Controls strictly partitioned by lifecycle state & anti-cheat rules */}
      <div className="w-full max-w-[280px] space-y-2.5 mb-4 pb-2 lg:mb-0 lg:pb-0">
        {isUnverifiedState && (
          <div className="border border-[#1F1F1F] bg-[#111111] px-3 py-2.5 flex items-center justify-center gap-2 font-mono text-[10px] tracking-[0.12em] text-[#F5F5F5] uppercase text-center">
            <AlertTriangle size={12} strokeWidth={1.5} className="shrink-0 text-[#888888]" />
            <span>UNVERIFIED · 5M GRACE EXPIRED</span>
          </div>
        )}

        {/* STATE 3: VERIFIED */}
        {isVerifiedState && (
          <button
            type="button"
            onClick={onBackToToday}
            className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[12px] font-semibold tracking-[0.18em] py-3.5 uppercase hover:opacity-90 transition-opacity duration-150 cursor-pointer"
          >
            BACK TO TODAY
          </button>
        )}

        {/* STATE 2: TIME ELAPSED (5-minute grace window — countdown only) */}
        {isElapsedState && (
          <>
            <button
              type="button"
              onClick={onConfirmDone}
              className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[11px] font-semibold tracking-[0.16em] py-3.5 uppercase shadow-[0_0_20px_rgba(0,229,255,0.4)] hover:opacity-95 transition-opacity duration-150 cursor-pointer"
            >
              CONFIRM COMPLETION
            </button>
            <div className="text-center font-mono text-[10px] tracking-[0.14em] text-[#888888] tabular-nums">
              GRACE WINDOW · {formatTimerMMSS(confirmRemainingSeconds)}
            </div>
            <button
              type="button"
              onClick={onRestartSession}
              className="w-full bg-transparent border border-[#1F1F1F] text-[#F5F5F5] hover:bg-[#161616] font-mono text-[10px] tracking-[0.16em] py-2.5 uppercase transition-colors duration-150 cursor-pointer"
            >
              RESTART SESSION
            </button>
          </>
        )}

        {/* STATE 1: RUNNING / PAUSED */}
        {isRunningState && (
          <>
            {canEarlyLogFree && (
              <button
                type="button"
                onClick={onFinishAndLog}
                className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[11px] font-semibold tracking-[0.14em] py-3 uppercase hover:opacity-90 transition-opacity duration-150 cursor-pointer tabular-nums"
              >
                FINISH &amp; LOG ({formatMinutesCompact(loggedMinutes)})
              </button>
            )}

            <button
              type="button"
              onClick={onToggleRunning}
              className="w-full bg-[#111111] border border-[#1F1F1F] hover:border-[#00E5FF]/50 text-[#F5F5F5] font-mono text-[11px] tracking-[0.18em] py-3 uppercase flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause size={13} strokeWidth={1.75} />
                  <span>PAUSE</span>
                </>
              ) : (
                <>
                  <Play size={13} strokeWidth={1.75} />
                  <span>RESUME</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onAbandonSession}
              className="w-full py-2 font-mono text-[10px] tracking-[0.08em] text-[#555555] hover:text-[#888888] transition-colors duration-150 cursor-pointer"
            >
              {canEarlyLogFree ? 'Abandon' : 'Abandon Session'}
            </button>
          </>
        )}

        {/* IDLE / UNVERIFIED */}
        {!isVerifiedState && !isElapsedState && !isRunningState && (
          <button
            type="button"
            onClick={onToggleRunning}
            className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[12px] font-semibold tracking-[0.18em] py-3 uppercase flex items-center justify-center gap-2 hover:opacity-90 transition-opacity duration-150 cursor-pointer"
          >
            <Play size={14} strokeWidth={2} />
            <span>{isUnverifiedState ? 'RESTART SESSION' : 'START SESSION'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
