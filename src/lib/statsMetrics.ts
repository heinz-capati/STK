import type { Anchor, AnchorLog, FocusSession, ShiftLog, SlateItem } from '../types/stk';
import { getLocalDateString, getPastDateStrings, parseLocalDate } from './dateUtils';
import { getFirstRecordedDate } from './heatmapUtils';

export type DayDetailStatus =
  | 'CLEARED'
  | 'PARTIAL'
  | 'IN PROGRESS'
  | 'MISSED'
  | 'NO DATA'
  | 'UPCOMING'
  | 'OFF';

export interface DayDetailBreakdown {
  ymd: string;
  status: DayDetailStatus;
  anchorsDone: number;
  anchorsScheduled: number;
  tasksDone: number;
  tasksTotal: number;
  verifiedFocusSeconds: number;
  hasShift: boolean;
  hasActiveShift: boolean;
  shiftDurationSeconds: number;
}

export interface ActivityEntry {
  kind: 'FOCUS' | 'SHIFT' | 'ANCHOR';
  id: string;
  badge: 'FOC' | 'SHF' | 'ANC' | 'UNV';
  title: string;
  subtitle: string;
  timestamp: string;
  dateLabel: string;
  metric: string;
  isHighlight: boolean;
}

function getScheduledAnchorsForDate(anchors: Anchor[], ymd: string): Anchor[] {
  const weekday = parseLocalDate(ymd).getDay();
  return anchors.filter(
    (a) => a.is_active && (a.days_of_week.length === 0 || a.days_of_week.includes(weekday))
  );
}

function getDoneAnchorIdsByDate(anchorLogs: AnchorLog[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const log of anchorLogs) {
    if (log.status !== 'DONE') continue;
    let set = map.get(log.log_date);
    if (!set) {
      set = new Set<string>();
      map.set(log.log_date, set);
    }
    set.add(log.anchor_id);
  }
  return map;
}

/**
 * Counts consecutive scheduled days (up to 30) with 100% anchors completed.
 * If today is not yet 100% cleared, begins checking from yesterday so pending
 * PM anchors do not break an active streak mid-day.
 */
export function computeDayStreak(params: {
  todayDate: string;
  anchors: Anchor[];
  anchorLogs: AnchorLog[];
}): number {
  const { todayDate, anchors, anchorLogs } = params;
  const activeAnchors = anchors.filter((a) => a.is_active);
  if (activeAnchors.length === 0) return 0;

  const doneByDate = getDoneAnchorIdsByDate(anchorLogs);
  const dates = getPastDateStrings(30, parseLocalDate(todayDate)).reverse(); // newest -> oldest

  let streak = 0;
  for (let i = 0; i < dates.length; i++) {
    const ymd = dates[i];
    const scheduled = getScheduledAnchorsForDate(activeAnchors, ymd);
    if (scheduled.length === 0) continue;

    const doneSet = doneByDate.get(ymd);
    const doneCount = scheduled.filter((a) => doneSet?.has(a.id)).length;
    const isFull = doneCount === scheduled.length;

    if (i === 0 && !isFull) {
      // Allow today to still be in progress
      continue;
    }

    if (isFull) {
      streak += 1;
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Computes percentage (0..100) of scheduled anchors completed over the last 30 days,
 * clamped to the earliest anchor created_at or anchor log date so new accounts
 * show honest rates.
 */
export function compute30DayClearRate(params: {
  todayDate: string;
  anchors: Anchor[];
  anchorLogs: AnchorLog[];
}): number {
  const { todayDate, anchors, anchorLogs } = params;
  const activeAnchors = anchors.filter((a) => a.is_active);
  if (activeAnchors.length === 0) return 0;

  const windowDates = getPastDateStrings(30, parseLocalDate(todayDate));
  const doneByDate = getDoneAnchorIdsByDate(anchorLogs);

  let earliestYmd = todayDate;
  for (const a of activeAnchors) {
    if (a.created_at) {
      const createdYmd = getLocalDateString(new Date(a.created_at));
      if (createdYmd < earliestYmd) earliestYmd = createdYmd;
    }
  }
  for (const l of anchorLogs) {
    if (l.log_date < earliestYmd) earliestYmd = l.log_date;
  }

  let totalScheduled = 0;
  let totalDone = 0;

  for (const ymd of windowDates) {
    if (ymd < earliestYmd) continue;
    const scheduled = getScheduledAnchorsForDate(activeAnchors, ymd);
    const doneSet = doneByDate.get(ymd);
    totalScheduled += scheduled.length;
    totalDone += scheduled.filter((a) => doneSet?.has(a.id)).length;
  }

  if (totalScheduled === 0) return 0;
  return Math.round((totalDone / totalScheduled) * 100);
}

/**
 * Sums elapsed_seconds strictly from verified (completed === true) focus sessions.
 */
export function computeVerifiedFocusSeconds(focusSessions: FocusSession[]): number {
  return focusSessions
    .filter((f) => f.completed)
    .reduce((sum, f) => sum + Math.max(0, f.elapsed_seconds), 0);
}

/**
 * Formats seconds as crisp hours readout: "0h", "0.5h", "1.5h", "12h".
 */
export function formatVerifiedHours(totalSeconds: number): string {
  const hours = Math.max(0, totalSeconds) / 3600;
  if (hours === 0) return '0h';
  const rounded = Math.round(hours * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}h` : `${rounded.toFixed(1)}h`;
}

/**
 * Computes detailed single-day breakdown for the interactive Monthly Heatmap card.
 */
export function computeDayDetail(params: {
  ymd: string;
  todayDate: string;
  anchors: Anchor[];
  anchorLogs: AnchorLog[];
  allSlateItems: SlateItem[];
  focusSessions: FocusSession[];
  shiftLogs: ShiftLog[];
}): DayDetailBreakdown {
  const { ymd, todayDate, anchors, anchorLogs, allSlateItems, focusSessions, shiftLogs } = params;
  const scheduled = getScheduledAnchorsForDate(anchors, ymd);
  const doneSet = getDoneAnchorIdsByDate(anchorLogs).get(ymd);
  const anchorsDone = scheduled.filter((a) => doneSet?.has(a.id)).length;
  const anchorsScheduled = scheduled.length;

  let tasksDone = 0;
  let tasksTotal = 0;
  for (const item of allSlateItems) {
    const completedYmd = item.completed_at ? getLocalDateString(new Date(item.completed_at)) : null;
    if (ymd === todayDate) {
      if (!item.is_done || completedYmd === todayDate || item.origin_date === todayDate) {
        tasksTotal += 1;
        if (item.is_done && completedYmd === todayDate) tasksDone += 1;
      }
    } else {
      const relevant = item.origin_date === ymd || completedYmd === ymd;
      if (relevant) {
        tasksTotal += 1;
        if (item.is_done && completedYmd === ymd) tasksDone += 1;
      }
    }
  }

  const verifiedFocusSeconds = focusSessions
    .filter((f) => f.log_date === ymd && f.completed)
    .reduce((sum, f) => sum + Math.max(0, f.elapsed_seconds), 0);

  const dayShifts = shiftLogs.filter((s) => s.log_date === ymd);
  const hasShift = dayShifts.length > 0;
  const hasActiveShift = dayShifts.some((s) => !s.ended_at);
  const shiftDurationSeconds = dayShifts
    .filter((s) => Boolean(s.ended_at) && (s.duration_seconds ?? 0) > 0)
    .reduce((sum, s) => sum + (s.duration_seconds ?? 0), 0);

  const firstRecordedDate = getFirstRecordedDate({
    todayDate,
    anchors,
    anchorLogs,
  });

  let status: DayDetailStatus;
  if (ymd > todayDate) {
    status = 'UPCOMING';
  } else if (anchorsScheduled === 0) {
    status = 'OFF';
  } else if (ymd < firstRecordedDate && anchorsDone === 0) {
    status = 'NO DATA';
  } else if (anchorsDone === anchorsScheduled) {
    status = 'CLEARED';
  } else if (anchorsDone > 0) {
    status = 'PARTIAL';
  } else if (ymd === todayDate) {
    status = 'IN PROGRESS';
  } else {
    status = 'MISSED';
  }

  return {
    ymd,
    status,
    anchorsDone,
    anchorsScheduled,
    tasksDone,
    tasksTotal,
    verifiedFocusSeconds,
    hasShift,
    hasActiveShift,
    shiftDurationSeconds,
  };
}

function formatHMS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Builds a unified newest-first activity stream for STATS -> ACTIVITY.
 */
export function buildActivityFeed(params: {
  focusSessions: FocusSession[];
  shiftLogs: ShiftLog[];
  anchorLogs: AnchorLog[];
  anchors: Anchor[];
}): ActivityEntry[] {
  const { focusSessions, shiftLogs, anchorLogs, anchors } = params;
  const anchorById = new Map(anchors.map((a) => [a.id, a]));
  const entries: ActivityEntry[] = [];

  for (const f of focusSessions) {
    const isLive = f.ended_at === null && !f.completed;
    const metric = isLive
      ? 'LIVE'
      : f.elapsed_seconds < 60
        ? '<1m'
        : `${Math.round(f.elapsed_seconds / 60)}m`;
    entries.push({
      kind: 'FOCUS',
      id: `foc-${f.id}`,
      badge: isLive ? 'FOC' : f.completed ? 'FOC' : 'UNV',
      title: f.title,
      subtitle: isLive
        ? 'Active Focus Session'
        : f.completed
          ? 'Verified Focus Session'
          : 'Unverified / Abandoned',
      timestamp: f.ended_at ?? f.started_at,
      dateLabel: f.log_date,
      metric,
      isHighlight: isLive || f.completed,
    });
  }

  for (const s of shiftLogs) {
    const isLive = !s.ended_at;
    entries.push({
      kind: 'SHIFT',
      id: `shf-${s.id}`,
      badge: 'SHF',
      title: s.label,
      subtitle: isLive ? 'Active Hardware Shift' : 'CAPSO Shift Logged',
      timestamp: s.ended_at ?? s.started_at,
      dateLabel: s.log_date,
      metric: isLive ? 'LIVE' : formatHMS(s.duration_seconds ?? 0),
      isHighlight: isLive,
    });
  }

  for (const log of anchorLogs) {
    if (log.status !== 'DONE' || !log.completed_at) continue;
    const anchor = anchorById.get(log.anchor_id);
    entries.push({
      kind: 'ANCHOR',
      id: `anc-${log.id}`,
      badge: 'ANC',
      title: anchor?.title ?? 'Anchor',
      subtitle: `${anchor?.period ?? 'DAY'} Anchor Completed`,
      timestamp: log.completed_at,
      dateLabel: log.log_date,
      metric: 'DONE',
      isHighlight: false,
    });
  }

  return entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}
