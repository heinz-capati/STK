import type { FocusTarget } from '../types/stk';

export const CONFIRM_WINDOW_SECONDS = 300; // 5-minute window after 00:00

export type FocusPhase =
  | 'IDLE'
  | 'RUNNING'
  | 'PAUSED'
  | 'AWAITING_CONFIRM'
  | 'CONFIRMED'
  | 'UNVERIFIED';

export interface ActiveFocusRecord {
  sessionId: string | null;
  target: FocusTarget;
  startedAtIso: string; // Server timestamp from stk_focus_sessions.started_at
  targetSeconds: number;
  pausedTotalMs: number;
  pausedAtMs: number | null;
  pausedElapsedSeconds?: number | null;
}

export interface EvaluatedFocusState {
  phase: FocusPhase;
  remainingSeconds: number;
  elapsedSeconds: number;
  canConfirm: boolean;
  confirmRemainingSeconds: number;
  isExpired: boolean;
}

/**
 * Evaluates a focus session against its authoritative started_at timestamp.
 * Anti-cheat invariants (countdown mode):
 *   1. Countdown reaches 00:00 ONLY when NOT paused, wall elapsed >= required,
 *      and active elapsed (excluding pause time) >= required.
 *   2. Once 00:00 is reached, user has CONFIRM_WINDOW_SECONDS (5 min) to tap
 *      "CONFIRM DONE". After 5 minutes, session becomes UNVERIFIED and expires.
 *
 * Open mode (targetSeconds === 0 or target.isOpen === true):
 *   Counts up continuously with no fixed end time or expiration window.
 */
export function evaluateFocusTiming(
  record: ActiveFocusRecord,
  nowMs: number
): EvaluatedFocusState {
  const startedAtMs = Date.parse(record.startedAtIso);
  const isOpen = record.targetSeconds === 0 || Boolean(record.target.isOpen);

  if (!Number.isFinite(startedAtMs)) {
    return {
      phase: 'UNVERIFIED',
      remainingSeconds: record.targetSeconds,
      elapsedSeconds: 0,
      canConfirm: false,
      confirmRemainingSeconds: 0,
      isExpired: true,
    };
  }

  if (isOpen) {
    const activeElapsedMs =
      record.pausedAtMs !== null
        ? record.pausedElapsedSeconds != null
          ? Math.max(0, record.pausedElapsedSeconds * 1000)
          : Math.max(0, record.pausedAtMs - startedAtMs - record.pausedTotalMs)
        : Math.max(0, nowMs - startedAtMs - record.pausedTotalMs);

    return {
      phase: record.pausedAtMs !== null ? 'PAUSED' : 'RUNNING',
      remainingSeconds: 0,
      elapsedSeconds: Math.floor(activeElapsedMs / 1000),
      canConfirm: false,
      confirmRemainingSeconds: CONFIRM_WINDOW_SECONDS,
      isExpired: false,
    };
  }

  const requiredMs = Math.max(1000, record.targetSeconds * 1000);
  const wallElapsedMs = Math.max(0, nowMs - startedAtMs);
  const activeElapsedMs =
    record.pausedAtMs !== null
      ? record.pausedElapsedSeconds != null
        ? Math.min(requiredMs - 1000, Math.max(0, record.pausedElapsedSeconds * 1000))
        : Math.max(0, record.pausedAtMs - startedAtMs - record.pausedTotalMs)
      : Math.max(0, nowMs - startedAtMs - record.pausedTotalMs);

  const reachedZero =
    record.pausedAtMs === null && wallElapsedMs >= requiredMs && activeElapsedMs >= requiredMs;

  if (reachedZero) {
    const readyAtMs = startedAtMs + record.pausedTotalMs + requiredMs;
    const confirmWindowRemainingMs = readyAtMs + CONFIRM_WINDOW_SECONDS * 1000 - nowMs;

    if (confirmWindowRemainingMs <= 0) {
      return {
        phase: 'UNVERIFIED',
        remainingSeconds: 0,
        elapsedSeconds: record.targetSeconds,
        canConfirm: false,
        confirmRemainingSeconds: 0,
        isExpired: true,
      };
    }

    return {
      phase: 'AWAITING_CONFIRM',
      remainingSeconds: 0,
      elapsedSeconds: record.targetSeconds,
      canConfirm: true,
      confirmRemainingSeconds: Math.ceil(confirmWindowRemainingMs / 1000),
      isExpired: false,
    };
  }

  return {
    phase: record.pausedAtMs !== null ? 'PAUSED' : 'RUNNING',
    remainingSeconds: Math.max(1, Math.ceil((requiredMs - activeElapsedMs) / 1000)),
    elapsedSeconds: Math.min(record.targetSeconds, Math.floor(activeElapsedMs / 1000)),
    canConfirm: false,
    confirmRemainingSeconds: CONFIRM_WINDOW_SECONDS,
    isExpired: false,
  };
}
