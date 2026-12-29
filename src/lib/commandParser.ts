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

/**
 * Parses inline shorthand from the Command Notepad:
 *   Tags:      #biz, #study, #read (any #[a-zA-Z0-9_-]+)
 *   Duration:  [30m], [1h], [45m], [1.5h]
 *   Schedule:  @mwf, @tth, @wk, @weekdays, @daily, @am, @pm, @9am, @3:30pm, @15:00
 *
 * When any @-schedule token is present, routes to ANCHOR; otherwise SLATE.
 */
export function parseCommandInput(raw: string): ParsedCommand {
  let working = raw;
  let tag: string | null = null;
  let durationMinutes: number | null = null;
  let period: AnchorPeriod | null = null;
  let daysOfWeek: number[] | null = null;
  let dueTime: string | null = null;
  let hasAnchorSignal = false;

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

  // 3. Schedule / anchor tokens (@mwf, @am, @pm, @3:30pm, @15:00, etc.)
  const atRegex = /(?:^|\s)(@[a-zA-Z0-9:]+)/g;
  working = working.replace(atRegex, (full, token: string) => {
    const lower = token.toLowerCase();
    if (lower === '@mwf') {
      daysOfWeek = [1, 3, 5];
      hasAnchorSignal = true;
      return ' ';
    }
    if (lower === '@tth') {
      daysOfWeek = [2, 4];
      hasAnchorSignal = true;
      return ' ';
    }
    if (lower === '@weekdays' || lower === '@wk') {
      daysOfWeek = [1, 2, 3, 4, 5];
      hasAnchorSignal = true;
      return ' ';
    }
    if (lower === '@daily') {
      daysOfWeek = [0, 1, 2, 3, 4, 5, 6];
      hasAnchorSignal = true;
      return ' ';
    }
    if (lower === '@am') {
      period = 'AM';
      hasAnchorSignal = true;
      return ' ';
    }
    if (lower === '@pm') {
      period = 'PM';
      hasAnchorSignal = true;
      return ' ';
    }
    const explicit = parseExplicitTime(token);
    if (explicit) {
      dueTime = explicit.dueTime;
      if (!period) {
        period = explicit.period;
      }
      hasAnchorSignal = true;
      return ' ';
    }
    return full;
  });

  const title = working.replace(/\s+/g, ' ').trim();

  if (hasAnchorSignal) {
    return {
      target: 'ANCHOR',
      title,
      tag,
      durationMinutes,
      period: period ?? 'AM',
      daysOfWeek: daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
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
