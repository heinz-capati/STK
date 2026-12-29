import { describe, expect, it } from 'vitest';
import {
  CONFIRM_WINDOW_SECONDS,
  evaluateFocusTiming,
  type ActiveFocusRecord,
} from '../focusAntiCheat';

function makeRecord(startedAtMs: number, targetSeconds = 1800): ActiveFocusRecord {
  return {
    sessionId: 'sess-1',
    target: {
      kind: 'anchor',
      id: 'a1',
      title: 'Read book',
      tag: 'read',
      period: 'PM',
      durationMinutes: targetSeconds / 60,
    },
    startedAtIso: new Date(startedAtMs).toISOString(),
    targetSeconds,
    pausedTotalMs: 0,
    pausedAtMs: null,
  };
}

describe('evaluateFocusTiming anti-cheat invariants', () => {
  const t0 = Date.UTC(2026, 11, 29, 15, 0, 0);

  it('locks confirmation while now - started_at < duration_minutes * 60', () => {
    const rec = makeRecord(t0, 1800);
    const mid = evaluateFocusTiming(rec, t0 + 900_000);
    expect(mid.phase).toBe('RUNNING');
    expect(mid.remainingSeconds).toBe(900);
    expect(mid.canConfirm).toBe(false);
    expect(mid.isExpired).toBe(false);

    const almost = evaluateFocusTiming(rec, t0 + 1_799_000);
    expect(almost.phase).toBe('RUNNING');
    expect(almost.remainingSeconds).toBe(1);
    expect(almost.canConfirm).toBe(false);
  });

  it('unlocks CONFIRM DONE only at 00:00 and stays valid inside 5-minute window', () => {
    const rec = makeRecord(t0, 1800);
    const atZero = evaluateFocusTiming(rec, t0 + 1_800_000);
    expect(atZero.phase).toBe('AWAITING_CONFIRM');
    expect(atZero.remainingSeconds).toBe(0);
    expect(atZero.canConfirm).toBe(true);
    expect(atZero.confirmRemainingSeconds).toBe(CONFIRM_WINDOW_SECONDS);
    expect(atZero.isExpired).toBe(false);

    const nearEnd = evaluateFocusTiming(rec, t0 + 1_800_000 + 299_000);
    expect(nearEnd.phase).toBe('AWAITING_CONFIRM');
    expect(nearEnd.canConfirm).toBe(true);
    expect(nearEnd.confirmRemainingSeconds).toBe(1);
  });

  it('marks session UNVERIFIED and expired after 5 minutes past 00:00', () => {
    const rec = makeRecord(t0, 1800);
    const expired = evaluateFocusTiming(rec, t0 + 1_800_000 + 300_000);
    expect(expired.phase).toBe('UNVERIFIED');
    expect(expired.canConfirm).toBe(false);
    expect(expired.isExpired).toBe(true);
    expect(expired.confirmRemainingSeconds).toBe(0);
  });

  it('delays 00:00 accurately when paused and cannot be cheated via pause', () => {
    const rec: ActiveFocusRecord = {
      ...makeRecord(t0, 1800),
      pausedTotalMs: 60_000, // paused 1 minute earlier
      pausedAtMs: null,
    };
    // At wall t0 + 30m, active elapsed is only 29m -> still locked!
    const stillLocked = evaluateFocusTiming(rec, t0 + 1_800_000);
    expect(stillLocked.phase).toBe('RUNNING');
    expect(stillLocked.remainingSeconds).toBe(60);
    expect(stillLocked.canConfirm).toBe(false);

    // At wall t0 + 31m, active elapsed is 30m -> unlocked!
    const unlocked = evaluateFocusTiming(rec, t0 + 1_860_000);
    expect(unlocked.phase).toBe('AWAITING_CONFIRM');
    expect(unlocked.canConfirm).toBe(true);

    // Currently paused at 20m -> cannot confirm even past wall 30m
    const pausedRec: ActiveFocusRecord = {
      ...makeRecord(t0, 1800),
      pausedAtMs: t0 + 1_200_000,
    };
    const pausedEval = evaluateFocusTiming(pausedRec, t0 + 2_000_000);
    expect(pausedEval.phase).toBe('PAUSED');
    expect(pausedEval.canConfirm).toBe(false);
    expect(pausedEval.remainingSeconds).toBe(600);
  });
});
