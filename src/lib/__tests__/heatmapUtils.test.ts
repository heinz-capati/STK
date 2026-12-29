import { describe, expect, it } from 'vitest';
import type { Anchor, AnchorLog, FocusSession, ShiftLog } from '../../types/stk';
import { getMonthDateRange } from '../dateUtils';
import {
  buildMonthlyHeatmap,
  getFirstRecordedDate,
  inferAnchorCategory,
  matchesHeatmapFilter,
} from '../heatmapUtils';

function makeAnchor(overrides: Partial<Anchor>): Anchor {
  return {
    id: overrides.id ?? 'a1',
    user_id: 'u1',
    title: overrides.title ?? 'Anchor',
    period: overrides.period ?? 'AM',
    is_timed: overrides.is_timed ?? false,
    duration_minutes: overrides.duration_minutes ?? null,
    due_time: overrides.due_time ?? null,
    days_of_week: overrides.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
    tag: overrides.tag ?? null,
    sort_order: overrides.sort_order ?? 10,
    is_active: overrides.is_active ?? true,
    created_at: overrides.created_at ?? new Date(2026, 11, 7, 8, 0, 0).toISOString(),
  };
}

function makeLog(anchorId: string, logDate: string): AnchorLog {
  return {
    id: `${anchorId}-${logDate}`,
    user_id: 'u1',
    anchor_id: anchorId,
    log_date: logDate,
    status: 'DONE',
    completed_at: `${logDate}T09:00:00Z`,
    snoozed_until: null,
    elapsed_seconds: 0,
    created_at: `${logDate}T09:00:00Z`,
    updated_at: `${logDate}T09:00:00Z`,
  };
}

describe('getMonthDateRange', () => {
  it('computes December 2026 metadata accurately', () => {
    const range = getMonthDateRange(new Date(2026, 11, 29));
    expect(range.daysInMonth).toBe(31);
    expect(range.firstWeekday).toBe(2); // Tuesday
    expect(range.fromDate).toBe('2026-12-01');
    expect(range.toDate).toBe('2026-12-31');
    expect(range.monthLabel).toBe('DEC 2026');
  });
});

describe('buildMonthlyHeatmap status logic', () => {
  const meds = makeAnchor({ id: 'meds', title: 'Finasteride', days_of_week: [1, 3, 5] });
  const skinAm = makeAnchor({ id: 'skin-am', title: 'AM Skincare' });
  const skinPm = makeAnchor({ id: 'skin-pm', title: 'PM Skincare', period: 'PM' });
  const focus = makeAnchor({
    id: 'focus',
    title: 'Terminal Deep Work',
    is_timed: true,
    duration_minutes: 60,
    tag: 'biz',
  });
  const anchors = [meds, skinAm, skinPm, focus];

  const shiftLogs: ShiftLog[] = [
    {
      id: 's1',
      user_id: 'u1',
      label: 'CAPSO',
      started_at: '2026-12-07T09:00:00Z',
      ended_at: '2026-12-07T13:00:00Z',
      duration_seconds: 14400,
      log_date: '2026-12-07',
      created_at: '2026-12-07T09:00:00Z',
    },
  ];

  const focusSessions: FocusSession[] = [
    {
      id: 'f1',
      user_id: 'u1',
      anchor_id: 'focus',
      slate_item_id: null,
      title: 'Terminal Deep Work',
      tag: 'biz',
      target_seconds: 3600,
      elapsed_seconds: 3600,
      started_at: '2026-12-07T15:00:00Z',
      ended_at: '2026-12-07T16:00:00Z',
      completed: true,
      log_date: '2026-12-07',
    },
  ];

  // First recorded date = Dec 7 (Mon). Dec 10 (Thu) = today (in-progress when 0 done).
  const anchorLogs: AnchorLog[] = [
    makeLog('meds', '2026-12-07'),
    makeLog('skin-am', '2026-12-07'),
    makeLog('skin-pm', '2026-12-07'),
    makeLog('focus', '2026-12-07'),
    makeLog('skin-am', '2026-12-08'), // 1/3 -> partial-low
  ];

  it('never marks pre-app days, today, or future days as MISSED', () => {
    const first = getFirstRecordedDate({
      todayDate: '2026-12-10',
      anchors,
      anchorLogs,
    });
    expect(first).toBe('2026-12-07');

    const res = buildMonthlyHeatmap({
      todayDate: '2026-12-10',
      filter: 'ALL',
      anchors,
      anchorLogs,
      shiftLogs,
      focusSessions,
    });
    expect(res.days).toHaveLength(31);
    // Pre-app day Dec 6 -> no-data (never missed!)
    expect(res.days[5].status).toBe('no-data');
    // Dec 7 (Mon) -> cleared + shift dot
    expect(res.days[6].status).toBe('cleared');
    expect(res.days[6].hasShift).toBe(true);
    // Dec 8 (Tue) -> partial-low (1/3)
    expect(res.days[7].status).toBe('partial-low');
    // Dec 9 (Wed) -> missed (after firstRecordedDate, before today, 0 done)
    expect(res.days[8].status).toBe('missed');
    // Dec 10 (Thu, today) -> in-progress (0 done, NEVER missed!)
    expect(res.days[9].status).toBe('in-progress');
    // Dec 11 (Fri, future) -> future (UPCOMING)
    expect(res.days[10].status).toBe('future');

    // Active days = Dec 7, 8, 9, 10 (4 days); cleared = 1 -> 25%
    expect(res.activeDaysCount).toBe(4);
    expect(res.clearedCount).toBe(1);
    expect(res.completionPct).toBe(25);
  });

  it('highlights only scheduled MWF days for MEDS filter', () => {
    const res = buildMonthlyHeatmap({
      todayDate: '2026-12-10',
      filter: 'MEDS',
      anchors,
      anchorLogs,
      shiftLogs,
      focusSessions,
    });
    // Mon Dec 7 -> cleared, Tue Dec 8 -> unscheduled, Wed Dec 9 -> missed
    expect(res.days[6].status).toBe('cleared');
    expect(res.days[7].status).toBe('unscheduled');
    expect(res.days[8].status).toBe('missed');
    // Pre-app Mon Dec 1 -> unscheduled (Tue), Fri Dec 4 -> no-data
    expect(res.days[3].status).toBe('no-data');
  });

  it('evaluates SKIN, FOCUS, and SHF filters cleanly', () => {
    const skin = buildMonthlyHeatmap({
      todayDate: '2026-12-10',
      filter: 'SKIN',
      anchors,
      anchorLogs,
      shiftLogs,
      focusSessions,
    });
    expect(skin.days[6].status).toBe('cleared');
    expect(skin.days[7].status).toBe('partial-high'); // 1 of 2 = 50%

    const foc = buildMonthlyHeatmap({
      todayDate: '2026-12-10',
      filter: 'FOCUS',
      anchors,
      anchorLogs,
      shiftLogs,
      focusSessions,
    });
    expect(foc.days[6].status).toBe('cleared');
    expect(foc.days[6].focusMinutes).toBe(60);
    expect(foc.days[7].status).toBe('missed');
    expect(foc.days[9].status).toBe('in-progress');

    const shf = buildMonthlyHeatmap({
      todayDate: '2026-12-10',
      filter: 'SHF',
      anchors,
      anchorLogs,
      shiftLogs,
      focusSessions,
    });
    expect(shf.shiftDaysCount).toBe(1);
    expect(shf.days[5].status).toBe('no-data');
    expect(shf.days[6].status).toBe('cleared');
    expect(shf.days[7].status).toBe('missed');
    expect(shf.days[9].status).toBe('in-progress');
  });

  it('treats Dec 30, 2026 as Day 1 when anchors are created today with no prior logs', () => {
    const todayCreated = new Date(2026, 11, 30, 0, 15, 0).toISOString();
    const freshAnchors = [
      makeAnchor({ id: 'a1', title: 'AM Skincare', created_at: todayCreated }),
      makeAnchor({ id: 'a2', title: 'PM Skincare', period: 'PM', created_at: todayCreated }),
    ];
    const res = buildMonthlyHeatmap({
      todayDate: '2026-12-30',
      filter: 'ALL',
      anchors: freshAnchors,
      anchorLogs: [],
      shiftLogs: [],
      focusSessions: [],
    });

    // All prior days Dec 1–29 must be no-data (never missed!)
    for (let i = 0; i < 29; i++) {
      expect(res.days[i].status).toBe('no-data');
    }
    // Dec 30 (today) = in-progress with 0/2 completed
    expect(res.days[29].ymd).toBe('2026-12-30');
    expect(res.days[29].status).toBe('in-progress');
    expect(res.days[29].doneCount).toBe(0);
    expect(res.days[29].scheduledCount).toBe(2);
    // Dec 31 = future
    expect(res.days[30].status).toBe('future');
    expect(res.activeDaysCount).toBe(1);
    expect(res.clearedCount).toBe(0);
    expect(res.completionPct).toBe(0);
  });

  it('infers categories and matches explicit focus tags cleanly', () => {
    expect(inferAnchorCategory(meds)).toBe('MEDS');
    expect(inferAnchorCategory(skinAm)).toBe('SKIN');
    expect(inferAnchorCategory(focus)).toBe('FOCUS');

    const life = makeAnchor({ id: 'life', title: 'Make bed', tag: null });
    expect(inferAnchorCategory(life)).toBe('LIFE');

    const taggedFocus = makeAnchor({ id: 'tf', title: 'Journal', tag: 'focus', is_timed: false });
    expect(inferAnchorCategory(taggedFocus)).toBe('FOCUS');
    expect(matchesHeatmapFilter(taggedFocus, 'FOCUS')).toBe(true);
  });
});
