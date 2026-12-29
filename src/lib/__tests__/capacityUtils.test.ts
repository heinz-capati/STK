import { describe, expect, it } from 'vitest';
import type { Anchor } from '../../types/stk';
import {
  computeWeeklyCapacity,
  formatCapacityDuration,
  WEEKDAY_COLUMNS,
  type SimulatedHabit,
} from '../capacityUtils';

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
    tag: null,
    sort_order: 10,
    is_active: overrides.is_active ?? true,
    created_at: '2026-12-01T00:00:00Z',
  };
}

describe('capacityUtils', () => {
  it('uses Sunday-first column order S M T W T F S', () => {
    expect(WEEKDAY_COLUMNS.map((c) => c.label)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S']);
    expect(WEEKDAY_COLUMNS.map((c) => c.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('formats capacity durations cleanly', () => {
    expect(formatCapacityDuration(0)).toBe('0m');
    expect(formatCapacityDuration(30)).toBe('30m');
    expect(formatCapacityDuration(60)).toBe('1h');
    expect(formatCapacityDuration(90)).toBe('1.5h');
    expect(formatCapacityDuration(120)).toBe('2h');
    expect(formatCapacityDuration(150)).toBe('2.5h');
  });

  it('computes base and simulated weekly timed totals accurately', () => {
    const anchors: Anchor[] = [
      makeAnchor({ id: 'meds', title: 'Finasteride', is_timed: false, days_of_week: [1, 3, 5] }),
      makeAnchor({ id: 'deep', title: 'Terminal Deep Work', is_timed: true, duration_minutes: 60 }),
      makeAnchor({ id: 'read', title: 'Read book', is_timed: true, duration_minutes: 30 }),
      makeAnchor({
        id: 'inactive',
        title: 'Old habit',
        is_timed: true,
        duration_minutes: 45,
        is_active: false,
      }),
    ];

    const simulated: SimulatedHabit[] = [
      { id: 's1', title: 'PPL Gym', durationMinutes: 60, daysOfWeek: [1, 4], period: 'PM' },
      { id: 's2', title: 'Run', durationMinutes: 30, daysOfWeek: [0, 1, 3, 5], period: 'AM' },
    ];

    const cols = computeWeeklyCapacity(anchors, simulated);
    // Sun (0): 90 base + 30 = 120
    expect(cols[0]).toMatchObject({ day: 0, baseMinutes: 90, simulatedMinutes: 30, totalMinutes: 120 });
    // Mon (1): 90 base + 60 + 30 = 180
    expect(cols[1]).toMatchObject({ day: 1, baseMinutes: 90, simulatedMinutes: 90, totalMinutes: 180 });
    // Tue (2): 90 base + 0 = 90
    expect(cols[2]).toMatchObject({ day: 2, baseMinutes: 90, simulatedMinutes: 0, totalMinutes: 90 });
    // Wed (3): 90 base + 30 = 120
    expect(cols[3]).toMatchObject({ day: 3, baseMinutes: 90, simulatedMinutes: 30, totalMinutes: 120 });
    // Thu (4): 90 base + 60 = 150
    expect(cols[4]).toMatchObject({ day: 4, baseMinutes: 90, simulatedMinutes: 60, totalMinutes: 150 });
  });
});
