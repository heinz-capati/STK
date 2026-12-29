const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Returns YYYY-MM-DD in local wall-clock time (never UTC toISOString).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD as a local midnight Date object.
 */
export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/**
 * Returns integer calendar day difference: laterYmd - earlierYmd.
 */
export function diffCalendarDays(laterYmd: string, earlierYmd: string): number {
  const a = parseLocalDate(laterYmd);
  const b = parseLocalDate(earlierYmd);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcA - utcB) / 86_400_000);
}

/**
 * Parses a TIME string ("HH:MM:SS" or "HH:MM") onto baseDate in local time.
 */
export function parseDueTimeOnDate(dueTime: string, baseDate: Date = new Date()): Date {
  const [hStr = '0', mStr = '0', sStr = '0'] = dueTime.split(':');
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    Number(hStr) || 0,
    Number(mStr) || 0,
    Number(sStr) || 0,
    0
  );
}

/**
 * Formats "15:00:00" -> "3:00 PM".
 */
export function formatTime12h(dueTime: string): string {
  const [hStr = '0', mStr = '0'] = dueTime.split(':');
  const h24 = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(m)} ${suffix}`;
}

/**
 * Formats a Date object as "3:00 PM".
 */
export function formatDateTime12h(date: Date): string {
  const h24 = date.getHours();
  const m = date.getMinutes();
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(m)} ${suffix}`;
}

/**
 * Formats milliseconds into compact countdown string: "4h 12m", "42m", "<1m".
 */
export function formatCountdownDuration(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalMinutes = Math.floor(clamped / 60_000);
  if (totalMinutes < 1) return '<1m';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/**
 * Formats minutes as compact label: 30 -> "30m", 60 -> "1h", 90 -> "1h 30m".
 */
export function formatMinutesCompact(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Formats seconds as MM:SS (or HH:MM:SS if >= 1h).
 */
export function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
  }
  return `${pad2(mins)}:${pad2(secs)}`;
}

/**
 * Formats seconds as HH:MM:SS for CAPSO shift timer.
 */
export function formatShiftHMS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
}

/**
 * Formats a Date as "TUE · 29 DEC".
 */
export function formatShortDateHeader(date: Date = new Date()): string {
  const day = DAY_NAMES[date.getDay()];
  const num = pad2(date.getDate());
  const month = MONTH_NAMES[date.getMonth()];
  return `${day} · ${num} ${month}`;
}

/**
 * Returns a compact weekday schedule badge or null when daily.
 */
export function formatDaysBadge(days: number[]): string | null {
  const unique = Array.from(new Set(days)).sort((a, b) => a - b);
  const key = unique.join(',');
  if (key === '0,1,2,3,4,5,6' || unique.length === 0) return null;
  if (key === '1,3,5') return 'MWF';
  if (key === '2,4') return 'TTH';
  if (key === '1,2,3,4,5') return 'WK';
  if (key === '0,6') return 'WKND';
  const short = ['SU', 'M', 'T', 'W', 'TH', 'F', 'SA'];
  return unique.map((d) => short[d] ?? '').join('');
}

/**
 * Returns `count` YYYY-MM-DD local date strings ending at `from` (oldest -> newest).
 */
export function getPastDateStrings(count: number, from: Date = new Date()): string[] {
  const results: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() - i);
    results.push(getLocalDateString(d));
  }
  return results;
}

/**
 * Returns single-letter day label for compact 7-day charts.
 */
export function getDayInitial(ymd: string): string {
  const d = parseLocalDate(ymd);
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()];
}

export interface MonthDateRange {
  year: number;
  month: number; // 0-indexed
  daysInMonth: number;
  firstWeekday: number; // 0=Sun..6=Sat
  fromDate: string;
  toDate: string;
  monthLabel: string; // e.g. "DEC 2026"
}

/**
 * Returns local calendar metadata and YYYY-MM-DD bounds for the month of `date`.
 */
export function getMonthDateRange(date: Date = new Date()): MonthDateRange {
  const year = date.getFullYear();
  const month = date.getMonth();
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  return {
    year,
    month,
    daysInMonth: last.getDate(),
    firstWeekday: first.getDay(),
    fromDate: getLocalDateString(first),
    toDate: getLocalDateString(last),
    monthLabel: `${MONTH_NAMES[month]} ${year}`,
  };
}

/**
 * Returns every YYYY-MM-DD local date string in the specified 0-indexed month.
 */
export function getMonthDateStrings(year: number, month: number): string[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    dates.push(getLocalDateString(new Date(year, month, day)));
  }
  return dates;
}

/**
 * Returns milliseconds until the next local midnight rollover (+250ms buffer).
 */
export function msUntilNextMidnight(from: Date = new Date()): number {
  const next = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1, 0, 0, 0, 250);
  return Math.max(1000, next.getTime() - from.getTime());
}
