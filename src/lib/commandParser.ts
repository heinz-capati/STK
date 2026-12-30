import type { AnchorPeriod, ParsedCommand } from '../types/stk';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseExplicitTime(token: string): { dueTime: string; period: AnchorPeriod } | null {
  // Match @9am, @3:30pm, @12pm, @12am
  const match12 = token.match(/^@(\d{1,2})(?::(\d{2}))?(am|pm)$/i);
  if (match12) {
    const rawHour = Number(match12[1]);
    const minute = Number(match12[2] ?? '0');
    const meridiem = match12[3].toLowerCase();
    if (rawHour < 1 || rawHour > 12 || minute < 0 || minute > 59) return null;
    let hour24 = rawHour % 12;
    if (meridiem === 'pm') hour24 += 12;
    return {
      dueTime: `${pad2(hour24)}:${pad2(minute)}:00`,
      period: meridiem === 'pm' ? 'PM' : 'AM',
    };
  }

  // Match @15:00, @08:30
  const match24 = token.match(/^@(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hour24 = Number(match24[1]);
    const minute = Number(match24[2]);
    if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return null;
    return {
      dueTime: `${pad2(hour24)}:${pad2(minute)}:00`,
      period: hour24 >= 12 ? 'PM' : 'AM',
    };
  }

  return null;
}

const RECURRENCE_DAYS: Record<string, number[]> = {
  '@daily': [0, 1, 2, 3, 4, 5, 6],
  '@everyday': [0, 1, 2, 3, 4, 5, 6],
  '@mwf': [1, 3, 5],
  '@tth': [2, 4],
  '@wk': [1, 2, 3, 4, 5],
  '@weekdays': [1, 2, 3, 4, 5],
  '@we': [0, 6],
  '@weekends': [0, 6],
  '@sun': [0],
  '@mon': [1],
  '@tue': [2],
  '@wed': [3],
  '@thu': [4],
  '@fri': [5],
  '@sat': [6],
};

/**
 * Parses inline shorthand from the Command Notepad:
 *   Tags:       #biz, #study, #read (any #[a-zA-Z0-9_-]+)
 *   Duration:   [30m], [1h], [45m], [1.5h]
 *   Recurrence: @daily, @everyday, @mwf, @tth, @wk, @weekdays, @we, @weekends, @sun..@sat
 *   Slot/Time:  @am, @pm, @any, @9am, @3:30pm, @15:00 (only parsed for ANCHOR when a recurrence tag is present)
 *
 * Only routes to ANCHOR when an explicit recurrence token is present;
 * otherwise keeps flat tasks (including any @am/@pm/time tokens) in SLATE.
 */
export function parseCommandInput(raw: string): ParsedCommand {
  let working = raw;
  let tag: string | null = null;
  let durationMinutes: number | null = null;
  let period: AnchorPeriod | null = null;
  let dueTime: string | null = null;

  // 1. Duration token: [30m], [1h], [1.5h]
  const durationRegex = /\[(\d+(?:\.\d+)?)(m|h)\]/i;
  const durMatch = working.match(durationRegex);
  if (durMatch) {
    const val = parseFloat(durMatch[1]);
    const unit = durMatch[2].toLowerCase();
    const mins = unit === 'h' ? Math.round(val * 60) : Math.round(val);
    if (Number.isFinite(mins) && mins > 0) {
      durationMinutes = mins;
    }
    working = working.replace(durationRegex, ' ');
  }

  // 2. Tag token: #biz, #study, #read (takes first tag as primary)
  const tagRegex = /(?:^|\s)#([a-zA-Z0-9_-]+)/g;
  working = working.replace(tagRegex, (_full, captured: string) => {
    if (!tag) {
      tag = captured.toLowerCase();
    }
    return ' ';
  });

  // 3. Pass 1: check for explicit recurrence tokens before touching any @-token
  const atTokenRegex = /(?:^|\s)(@[a-zA-Z0-9:]+)/g;
  let hasRecurrence = false;
  for (const match of working.matchAll(atTokenRegex)) {
    const lower = match[1].toLowerCase();
    if (lower in RECURRENCE_DAYS) {
      hasRecurrence = true;
      break;
    }
  }

  const daySet = new Set<number>();

  // 4. Pass 2: only strip recurrence/window/time tokens when routing to ANCHOR
  if (hasRecurrence) {
    working = working.replace(atTokenRegex, (full, token: string) => {
      const lower = token.toLowerCase();
      const matchedDays = RECURRENCE_DAYS[lower];
      if (matchedDays) {
        for (const day of matchedDays) {
          daySet.add(day);
        }
        return ' ';
      }
      if (lower === '@am') {
        period = 'AM';
        return ' ';
      }
      if (lower === '@pm') {
        period = 'PM';
        return ' ';
      }
      if (lower === '@any') {
        period = 'ANY';
        return ' ';
      }
      const explicit = parseExplicitTime(token);
      if (explicit) {
        dueTime = explicit.dueTime;
        if (!period) {
          period = explicit.period;
        }
        return ' ';
      }
      return full;
    });
  }

  const title = working.replace(/\s+/g, ' ').trim();

  if (hasRecurrence) {
    const daysOfWeek = Array.from(daySet).sort((a, b) => a - b);
    return {
      target: 'ANCHOR',
      title,
      tag,
      durationMinutes,
      period: period ?? 'AM',
      daysOfWeek,
      dueTime,
      isTimed: durationMinutes !== null,
    };
  }

  return {
    target: 'SLATE',
    title,
    tag,
    durationMinutes,
    period: null,
    daysOfWeek: null,
    dueTime: null,
    isTimed: durationMinutes !== null,
  };
}
