import { describe, expect, it } from 'vitest';
import type { Anchor, AnchorLog, FocusSession, ShiftLog, SlateItem } from '../../types/stk';
import {
  buildActivityFeed,
  compute30DayClearRate,
  computeDayDetail,
  computeDayStreak,
  computeVerifiedFocusSeconds,
  formatVerifiedHours,
} from '../statsMetrics';

function makeAnchor(overrides: Partial<Anchor>): Anchor {
  return {
    id: overrides.id ?? 'a1',
    user_id: 'u1',
    title: overrides.title ?? 'Anchor',
    period: overrides.period ?? 'AM',
    is_timed: overrides.is_timed ?? false,
    duration_minutes: overrides.duration_minutes ?? null,
    due_time: null,
    days_of_week: overrides.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
    tag: overrides.tag ?? null,
    sort_order: 10,
    is_active: overrides.is_active ?? true,
    created_at: overrides.created_at ?? '2026-12-26T00:00:00Z',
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

describe('statsMetrics', () => {
  const anchors = [
    makeAnchor({ id: 'a1', title: 'AM Skincare' }),
    makeAnchor({ id: 'a2', title: 'PM Skincare', period: 'PM' }),
  ];

  it('computes active day streak allowing today to remain in progress', () => {
    const logs = [
      makeLog('a1', '2026-12-27'),
      makeLog('a2', '2026-12-27'),
      makeLog('a1', '2026-12-28'),
      makeLog('a2', '2026-12-28'),
      makeLog('a1', '2026-12-29'), // today partial
    ];
    expect(computeDayStreak({ todayDate: '2026-12-29', anchors, anchorLogs: logs })).toBe(2);

    // Complete today -> streak increments to 3
    logs.push(makeLog('a2', '2026-12-29'));
    expect(computeDayStreak({ todayDate: '2026-12-29', anchors, anchorLogs: logs })).toBe(3);

    // Broken yesterday -> streak drops to 0 when today is incomplete
    const broken = [
      makeLog('a1', '2026-12-27'),
      makeLog('a2', '2026-12-27'),
      makeLog('a1', '2026-12-28'),
    ];
    expect(computeDayStreak({ todayDate: '2026-12-29', anchors, anchorLogs: broken })).toBe(0);
  });

  it('computes clamped 30D clear rate accurately', () => {
    // Anchors created 2026-12-26 -> 4 days (26, 27, 28, 29) * 2 anchors = 8 scheduled
    const logs = [
      makeLog('a1', '2026-12-26'),
      makeLog('a2', '2026-12-26'),
      makeLog('a1', '2026-12-27'),
      makeLog('a2', '2026-12-27'),
      makeLog('a1', '2026-12-28'),
      makeLog('a1', '2026-12-29'),
    ];
    // 6 done / 8 scheduled = 75%
    expect(compute30DayClearRate({ todayDate: '2026-12-29', anchors, anchorLogs: logs })).toBe(75);
  });

  it('counts only verified focus sessions toward Verified Hours', () => {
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
        started_at: '2026-12-29T10:00:00Z',
        ended_at: '2026-12-29T11:00:00Z',
        completed: true,
        log_date: '2026-12-29',
      },
      {
        id: 'f2',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'Unverified Run',
        tag: null,
        target_seconds: 1800,
        elapsed_seconds: 1800,
        started_at: '2026-12-29T12:00:00Z',
        ended_at: '2026-12-29T12:35:00Z',
        completed: false,
        log_date: '2026-12-29',
      },
    ];
    const secs = computeVerifiedFocusSeconds(sessions);
    expect(secs).toBe(3600);
    expect(formatVerifiedHours(secs)).toBe('1h');
    expect(formatVerifiedHours(5400)).toBe('1.5h');
    expect(formatVerifiedHours(0)).toBe('0h');
  });

  it('builds single-day detail breakdown and chronological activity feed', () => {
    const logs = [makeLog('a1', '2026-12-28'), makeLog('a2', '2026-12-28')];
    const tasks: SlateItem[] = [
      {
        id: 't1',
        user_id: 'u1',
        title: 'Ship API',
        tag: 'biz',
        duration_minutes: null,
        origin_date: '2026-12-28',
        is_done: true,
        completed_at: new Date(2026, 11, 28, 16, 0, 0).toISOString(),
        sort_order: 10,
        created_at: new Date(2026, 11, 28, 8, 0, 0).toISOString(),
      },
    ];
    const shifts: ShiftLog[] = [
      {
        id: 's1',
        user_id: 'u1',
        label: 'CAPSO',
        started_at: '2026-12-28T09:00:00Z',
        ended_at: '2026-12-28T13:00:00Z',
        duration_seconds: 14400,
        log_date: '2026-12-28',
        created_at: '2026-12-28T09:00:00Z',
      },
    ];
    const sessions: FocusSession[] = [
      {
        id: 'f1',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'Read',
        tag: 'read',
        target_seconds: 1800,
        elapsed_seconds: 1800,
        started_at: '2026-12-28T20:00:00Z',
        ended_at: '2026-12-28T20:30:00Z',
        completed: true,
        log_date: '2026-12-28',
      },
    ];

    const detail = computeDayDetail({
      ymd: '2026-12-28',
      todayDate: '2026-12-29',
      anchors,
      anchorLogs: logs,
      allSlateItems: tasks,
      focusSessions: sessions,
      shiftLogs: shifts,
    });
    expect(detail).toEqual({
      ymd: '2026-12-28',
      status: 'CLEARED',
      anchorsDone: 2,
      anchorsScheduled: 2,
      tasksDone: 1,
      tasksTotal: 1,
      verifiedFocusSeconds: 1800,
      hasShift: true,
      hasActiveShift: false,
      shiftDurationSeconds: 14400,
    });

    const feed = buildActivityFeed({
      focusSessions: sessions,
      shiftLogs: shifts,
      anchorLogs: logs,
      anchors,
    });
    expect(feed).toHaveLength(4);
    expect(feed[0].badge).toBe('FOC');
    expect(feed[1].badge).toBe('SHF');
  });

  it('reports IN PROGRESS for today (0 done) and NO DATA before first recorded day', () => {
    const todayDetail = computeDayDetail({
      ymd: '2026-12-29',
      todayDate: '2026-12-29',
      anchors,
      anchorLogs: [],
      allSlateItems: [],
      focusSessions: [],
      shiftLogs: [],
    });
    expect(todayDetail.status).toBe('IN PROGRESS');

    const preAppDetail = computeDayDetail({
      ymd: '2026-12-20',
      todayDate: '2026-12-29',
      anchors,
      anchorLogs: [],
      allSlateItems: [],
      focusSessions: [],
      shiftLogs: [],
    });
    expect(preAppDetail.status).toBe('NO DATA');
  });

  it('formats sub-minute abandoned focus sessions as <1m in ACTIVITY feed', () => {
    const feed = buildActivityFeed({
      focusSessions: [
        {
          id: 'ab1',
          user_id: 'u1',
          anchor_id: null,
          slate_item_id: null,
          title: 'Read book',
          tag: 'focus',
          target_seconds: 1800,
          elapsed_seconds: 20,
          started_at: '2026-12-30T00:35:00Z',
          ended_at: '2026-12-30T00:35:20Z',
          completed: false,
          log_date: '2026-12-30',
        },
      ],
      shiftLogs: [],
      anchorLogs: [],
      anchors: [],
    });
    expect(feed[0].badge).toBe('UNV');
    expect(feed[0].metric).toBe('<1m');
  });

  it('shows active focus sessions as LIVE and counts early-logged FREE FOCUS toward Verified Hours', () => {
    const sessions: FocusSession[] = [
      {
        id: 'live-1',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'FREE FOCUS',
        tag: null,
        target_seconds: 0,
        elapsed_seconds: 0,
        started_at: '2026-12-30T16:00:00Z',
        ended_at: null,
        completed: false,
        log_date: '2026-12-30',
      },
      {
        id: 'free-early-1',
        user_id: 'u1',
        anchor_id: null,
        slate_item_id: null,
        title: 'FREE FOCUS',
        tag: null,
        target_seconds: 3600,
        elapsed_seconds: 3420, // 57m logged early
        started_at: '2026-12-30T14:00:00Z',
        ended_at: '2026-12-30T14:57:00Z',
        completed: true,
        log_date: '2026-12-30',
      },
    ];

    const feed = buildActivityFeed({
      focusSessions: sessions,
      shiftLogs: [],
      anchorLogs: [],
      anchors: [],
    });
    expect(feed[0].badge).toBe('FOC');
    expect(feed[0].subtitle).toBe('Active Focus Session');
    expect(feed[0].metric).toBe('LIVE');
    expect(feed[0].isHighlight).toBe(true);

    expect(feed[1].badge).toBe('FOC');
    expect(feed[1].metric).toBe('57m');

    expect(computeVerifiedFocusSeconds(sessions)).toBe(3420);
  });
});
