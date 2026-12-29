import { describe, expect, it } from 'vitest';
import type { FocusSession, ShiftLog } from '../../types/stk';
import {
  buildReceiptFilename,
  computeMonthShiftStats,
  computeMonthVerifiedFocusSeconds,
  formatCapsoShifts,
  formatReceiptDuration,
} from '../flexReceiptCanvas';

describe('flexReceiptCanvas helpers', () => {
  it('builds expected receipt filename', () => {
    expect(buildReceiptFilename('2026-12')).toBe('stk-receipt-2026-12.png');
  });

  it('formats verified focus durations cleanly', () => {
    expect(formatReceiptDuration(0)).toBe('0h');
    expect(formatReceiptDuration(2700)).toBe('45m');
    expect(formatReceiptDuration(3600)).toBe('1h 00m');
    expect(formatReceiptDuration(42 * 3600 + 15 * 60)).toBe('42h 15m');
  });

  it('formats CAPSO shifts summary cleanly', () => {
    expect(formatCapsoShifts(0, 0)).toBe('0h · 0 SHF');
    expect(formatCapsoShifts(40 * 3600, 4)).toBe('40h · 4 SHF');
    expect(formatCapsoShifts(9000, 1)).toBe('2.5h · 1 SHF');
  });

  it('computes month-scoped verified focus seconds and shift stats', () => {
    const sessions: FocusSession[] = [
      {
        id: 'f1',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'Deep Work',
        tag: null,
        target_seconds: 3600,
        elapsed_seconds: 3600,
        started_at: '2026-12-30T10:00:00Z',
        ended_at: '2026-12-30T11:00:00Z',
        completed: true,
        log_date: '2026-12-30',
      },
      {
        id: 'f2',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'Unverified',
        tag: null,
        target_seconds: 1800,
        elapsed_seconds: 1800,
        started_at: '2026-12-30T12:00:00Z',
        ended_at: '2026-12-30T12:35:00Z',
        completed: false,
        log_date: '2026-12-30',
      },
      {
        id: 'f3',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'Last month',
        tag: null,
        target_seconds: 3600,
        elapsed_seconds: 3600,
        started_at: '2026-11-28T10:00:00Z',
        ended_at: '2026-11-28T11:00:00Z',
        completed: true,
        log_date: '2026-11-28',
      },
    ];
    expect(computeMonthVerifiedFocusSeconds(sessions, '2026-12')).toBe(3600);

    const activeShift: ShiftLog = {
      id: 's-live',
      user_id: 'u1',
      label: 'CAPSO',
      started_at: '2026-12-30T08:00:00Z',
      ended_at: null,
      duration_seconds: null,
      log_date: '2026-12-30',
      created_at: '2026-12-30T08:00:00Z',
    };
    const shifts: ShiftLog[] = [
      activeShift,
      {
        id: 's-done',
        user_id: 'u1',
        label: 'CAPSO',
        started_at: '2026-12-29T08:00:00Z',
        ended_at: '2026-12-29T12:00:00Z',
        duration_seconds: 14400,
        log_date: '2026-12-29',
        created_at: '2026-12-29T08:00:00Z',
      },
    ];

    expect(
      computeMonthShiftStats({
        shiftLogs: shifts,
        yearMonth: '2026-12',
        activeShift,
        activeShiftElapsedSeconds: 3600,
      })
    ).toEqual({ totalSeconds: 18000, count: 2 });
  });
});
