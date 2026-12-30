import type { Anchor, AnchorCategory, AnchorLog, FocusSession, ShiftLog } from '../types/stk';
import { getLocalDateString, getMonthDateRange, getMonthDateStrings, parseLocalDate } from './dateUtils';

export type HeatmapFilter = 'ALL' | 'MEDS' | 'SKIN' | 'FOCUS' | 'SHF';

export const HEATMAP_FILTERS: HeatmapFilter[] = ['ALL', 'MEDS', 'SKIN', 'FOCUS', 'SHF'];

export type HeatmapCellStatus =
  | 'cleared'
  | 'partial-high'
  | 'partial-low'
  | 'in-progress'
  | 'missed'
  | 'no-data'
  | 'unscheduled'
  | 'future';

export interface HeatmapDayCell {
  ymd: string;
  dayNumber: number;
  weekday: number;
  status: HeatmapCellStatus;
  hasShift: boolean;
  isToday: boolean;
  isScheduled: boolean;
  doneCount: number;
  scheduledCount: number;
  focusMinutes: number;
}

export interface MonthlyHeatmapData {
  monthLabel: string;
  firstWeekday: number;
  days: HeatmapDayCell[];
  clearedCount: number;
  activeDaysCount: number;
  scheduledDaysCount: number;
  shiftDaysCount: number;
  completionPct: number;
}

const MEDS_PATTERN =
  /\b(finasteride|med|meds|medication|pill|pills|supplement|vitamin|creatine|minoxidil)\b/i;
const SKIN_PATTERN = /\b(skincare|skin|retinol|spf|sunscreen|cleanser|moisturizer)\b/i;

export function inferAnchorCategory(
  anchor: Pick<Anchor, 'title' | 'tag' | 'is_timed'>
): AnchorCategory {
  const tag = (anchor.tag ?? '').toLowerCase();
  if (tag === 'meds' || MEDS_PATTERN.test(anchor.title)) return 'MEDS';
  if (tag === 'skin' || SKIN_PATTERN.test(anchor.title)) return 'SKIN';
  if (tag === 'focus' || anchor.is_timed) return 'FOCUS';
  return 'LIFE';
}

export function matchesHeatmapFilter(anchor: Anchor, filter: HeatmapFilter): boolean {
  const tag = (anchor.tag ?? '').toLowerCase();
  switch (filter) {
    case 'ALL':
      return true;
    case 'MEDS':
      return tag === 'meds' || MEDS_PATTERN.test(anchor.title);
    case 'SKIN':
      return tag === 'skin' || SKIN_PATTERN.test(anchor.title);
    case 'FOCUS':
      return anchor.is_timed || tag === 'focus';
    case 'SHF':
      return false;
  }
}

export function formatCellStatusLabel(status: HeatmapCellStatus): string {
  switch (status) {
    case 'cleared':
      return 'CLEARED';
    case 'partial-high':
    case 'partial-low':
      return 'PARTIAL';
    case 'in-progress':
      return 'IN PROGRESS';
    case 'missed':
      return 'MISSED';
    case 'no-data':
      return 'NO DATA';
    case 'unscheduled':
      return 'OFF';
    case 'future':
      return 'UPCOMING';
  }
}

/**
 * Determines Day 1 — the earliest local date (YYYY-MM-DD) present in
 * `stk_anchor_logs` or `stk_anchors.created_at`, clamped to <= todayDate.
 * All days strictly before this date render as "NO DATA" (never "MISSED").
 */
export function getFirstRecordedDate(params: {
  todayDate: string;
  anchors: Anchor[];
  anchorLogs: AnchorLog[];
}): string {
  const { todayDate, anchors, anchorLogs } = params;
  let earliest = todayDate;

  for (const log of anchorLogs) {
    if (log.log_date && log.log_date < earliest) earliest = log.log_date;
  }
  for (const a of anchors) {
    if (!a.is_active || !a.created_at) continue;
    const createdLocal = getLocalDateString(new Date(a.created_at));
    if (createdLocal < earliest) earliest = createdLocal;
  }

  return earliest;
}

export function buildMonthlyHeatmap(params: {
  todayDate: string;
  filter: HeatmapFilter;
  anchors: Anchor[];
  anchorLogs: AnchorLog[];
  shiftLogs: ShiftLog[];
  focusSessions: FocusSession[];
  referenceDate?: Date;
}): MonthlyHeatmapData {
  const { todayDate, filter, anchors, anchorLogs, shiftLogs, focusSessions } = params;
  const refDate = params.referenceDate ?? parseLocalDate(todayDate);
  const range = getMonthDateRange(refDate);
  const monthDates = getMonthDateStrings(range.year, range.month);

  const firstRecordedDate = getFirstRecordedDate({
    todayDate,
    anchors,
    anchorLogs,
  });

  // Pre-index done anchor IDs per date
  const doneByDate = new Map<string, Set<string>>();
  for (const log of anchorLogs) {
    if (log.status === 'DONE') {
      let set = doneByDate.get(log.log_date);
      if (!set) {
        set = new Set<string>();
        doneByDate.set(log.log_date, set);
      }
      set.add(log.anchor_id);
    }
  }

  // Pre-index shift days
  const shiftDates = new Set<string>();
  for (const s of shiftLogs) {
    shiftDates.add(s.log_date);
  }

  // Pre-index verified focus minutes per date
  const focusSecondsByDate = new Map<string, number>();
  for (const f of focusSessions) {
    if (!f.completed) continue;
    focusSecondsByDate.set(
      f.log_date,
      (focusSecondsByDate.get(f.log_date) ?? 0) + f.elapsed_seconds
    );
  }

  const categoryAnchors = anchors.filter((a) => a.is_active && matchesHeatmapFilter(a, filter));

  let clearedCount = 0;
  let activeDaysCount = 0;
  let shiftDaysCount = 0;

  const days: HeatmapDayCell[] = monthDates.map((ymd, idx) => {
    const dayNumber = idx + 1;
    const weekday = parseLocalDate(ymd).getDay();
    const isToday = ymd === todayDate;
    const isFuture = ymd > todayDate;
    const isPreApp = ymd < firstRecordedDate;
    const hasShift = shiftDates.has(ymd);
    const focusMinutes = Math.floor((focusSecondsByDate.get(ymd) ?? 0) / 60);

    if (hasShift && !isFuture) {
      shiftDaysCount += 1;
    }

    // SHF filter evaluates hardware shift presence per day
    if (filter === 'SHF') {
      let status: HeatmapCellStatus;
      if (isFuture) {
        status = 'future';
      } else if (hasShift) {
        status = 'cleared';
        activeDaysCount += 1;
        clearedCount += 1;
      } else if (isPreApp) {
        status = 'no-data';
      } else if (isToday) {
        status = 'in-progress';
        activeDaysCount += 1;
      } else {
        status = 'missed';
        activeDaysCount += 1;
      }
      return {
        ymd,
        dayNumber,
        weekday,
        status,
        hasShift,
        isToday,
        isScheduled: true,
        doneCount: hasShift ? 1 : 0,
        scheduledCount: 1,
        focusMinutes,
      };
    }

    const scheduled = categoryAnchors.filter(
      (a) => a.days_of_week.length === 0 || a.days_of_week.includes(weekday)
    );
    const doneSet = doneByDate.get(ymd);
    const doneCount = scheduled.filter((a) => doneSet?.has(a.id)).length;
    const isScheduled =
      filter === 'FOCUS' ? scheduled.length > 0 || focusMinutes > 0 : scheduled.length > 0;

    let status: HeatmapCellStatus;
    if (isFuture) {
      status = 'future';
    } else if (filter === 'FOCUS') {
      if (scheduled.length > 0) {
        if (isPreApp && doneCount === 0 && focusMinutes === 0) {
          status = 'no-data';
        } else {
          activeDaysCount += 1;
          if (doneCount === scheduled.length) {
            status = 'cleared';
            clearedCount += 1;
          } else if (doneCount > 0) {
            status = doneCount / scheduled.length >= 0.5 ? 'partial-high' : 'partial-low';
          } else if (focusMinutes > 0) {
            status = 'partial-low';
          } else if (isToday) {
            status = 'in-progress';
          } else {
            status = 'missed';
          }
        }
      } else if (focusMinutes >= 30) {
        activeDaysCount += 1;
        clearedCount += 1;
        status = 'cleared';
      } else if (focusMinutes > 0) {
        activeDaysCount += 1;
        status = 'partial-high';
      } else {
        status = isPreApp ? 'no-data' : 'unscheduled';
      }
    } else {
      if (scheduled.length === 0) {
        status = 'unscheduled';
      } else if (isPreApp && doneCount === 0) {
        status = 'no-data';
      } else {
        activeDaysCount += 1;
        if (doneCount === scheduled.length) {
          status = 'cleared';
          clearedCount += 1;
        } else if (doneCount > 0) {
          status = doneCount / scheduled.length >= 0.5 ? 'partial-high' : 'partial-low';
        } else if (isToday) {
          status = 'in-progress';
        } else {
          status = 'missed';
        }
      }
    }

    return {
      ymd,
      dayNumber,
      weekday,
      status,
      hasShift,
      isToday,
      isScheduled,
      doneCount,
      scheduledCount: scheduled.length,
      focusMinutes,
    };
  });

  const completionPct =
    activeDaysCount > 0 ? Math.round((clearedCount / activeDaysCount) * 100) : 0;

  return {
    monthLabel: range.monthLabel,
    firstWeekday: range.firstWeekday,
    days,
    clearedCount,
    activeDaysCount,
    scheduledDaysCount: activeDaysCount,
    shiftDaysCount,
    completionPct,
  };
}
