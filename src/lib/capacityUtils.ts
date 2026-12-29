import type { Anchor, AnchorPeriod } from '../types/stk';

export const WEEKDAY_COLUMNS = [
  { day: 0, label: 'S' },
  { day: 1, label: 'M' },
  { day: 2, label: 'T' },
  { day: 3, label: 'W' },
  { day: 4, label: 'T' },
  { day: 5, label: 'F' },
  { day: 6, label: 'S' },
] as const;

export const SCHEDULE_PRESETS = [
  { label: 'MWF', days: [1, 3, 5] },
  { label: 'EOD', days: [0, 1, 3, 5] },
  { label: 'WK', days: [1, 2, 3, 4, 5] },
  { label: 'DAILY', days: [0, 1, 2, 3, 4, 5, 6] },
] as const;

export interface SimulatedHabit {
  id: string;
  title: string;
  durationMinutes: number;
  daysOfWeek: number[];
  period: AnchorPeriod;
}

export interface DayCapacityTotal {
  day: number;
  label: string;
  baseMinutes: number;
  simulatedMinutes: number;
  totalMinutes: number;
}

/**
 * Formats minutes as compact capacity string:
 *   0 -> "0m", 30 -> "30m", 60 -> "1h", 90 -> "1.5h", 120 -> "2h".
 */
export function formatCapacityDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0m';
  if (safe < 60) return `${safe}m`;
  const hours = safe / 60;
  const rounded = Math.round(hours * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}h` : `${rounded.toFixed(1)}h`;
}

/**
 * Returns true if the given weekday (0=Sun..6=Sat) is scheduled.
 * An empty daysOfWeek array is treated as scheduled daily (matches app semantics).
 */
export function isScheduledOnDay(daysOfWeek: number[], day: number): boolean {
  return daysOfWeek.length === 0 || daysOfWeek.includes(day);
}

/**
 * Computes Sunday-first daily timed minute totals for active anchors + simulated ghost habits.
 */
export function computeWeeklyCapacity(
  anchors: Anchor[],
  simulated: SimulatedHabit[]
): DayCapacityTotal[] {
  const activeTimed = anchors.filter(
    (a) => a.is_active && a.is_timed && typeof a.duration_minutes === 'number' && a.duration_minutes > 0
  );

  return WEEKDAY_COLUMNS.map(({ day, label }) => {
    let baseMinutes = 0;
    for (const anchor of activeTimed) {
      if (isScheduledOnDay(anchor.days_of_week, day)) {
        baseMinutes += anchor.duration_minutes ?? 0;
      }
    }

    let simulatedMinutes = 0;
    for (const sim of simulated) {
      if (sim.durationMinutes > 0 && isScheduledOnDay(sim.daysOfWeek, day)) {
        simulatedMinutes += sim.durationMinutes;
      }
    }

    return {
      day,
      label,
      baseMinutes,
      simulatedMinutes,
      totalMinutes: baseMinutes + simulatedMinutes,
    };
  });
}
