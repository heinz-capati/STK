import { describe, expect, it } from 'vitest';
import { parseCommandInput } from '../commandParser';
import { diffCalendarDays, formatDaysBadge, getLocalDateString } from '../dateUtils';

describe('parseCommandInput', () => {
  it('routes plain tasks to SLATE with tag and duration', () => {
    const res = parseCommandInput('Ship landing page #biz [1h]');
    expect(res).toEqual({
      target: 'SLATE',
      title: 'Ship landing page',
      tag: 'biz',
      durationMinutes: 60,
      period: null,
      daysOfWeek: null,
      dueTime: null,
      isTimed: true,
    });
  });

  it('handles #study and #read tags with minute duration', () => {
    const study = parseCommandInput('Review notes #study [30m]');
    expect(study.target).toBe('SLATE');
    expect(study.tag).toBe('study');
    expect(study.durationMinutes).toBe(30);
    expect(study.title).toBe('Review notes');

    const read = parseCommandInput('Read chapter 4 #read');
    expect(read.target).toBe('SLATE');
    expect(read.tag).toBe('read');
    expect(read.durationMinutes).toBeNull();
    expect(read.isTimed).toBe(false);
  });

  it('keeps @am and @pm without recurrence as flat SLATE tasks', () => {
    const amTask = parseCommandInput('Call dentist @am');
    expect(amTask).toEqual({
      target: 'SLATE',
      title: 'Call dentist @am',
      tag: null,
      durationMinutes: null,
      period: null,
      daysOfWeek: null,
      dueTime: null,
      isTimed: false,
    });

    const pmTask = parseCommandInput('Send invoice #biz [30m] @pm');
    expect(pmTask).toEqual({
      target: 'SLATE',
      title: 'Send invoice @pm',
      tag: 'biz',
      durationMinutes: 30,
      period: null,
      daysOfWeek: null,
      dueTime: null,
      isTimed: true,
    });
  });

  it('keeps explicit times without recurrence and email addresses in SLATE', () => {
    const timedTask = parseCommandInput('Meet Alex @3:30pm');
    expect(timedTask.target).toBe('SLATE');
    expect(timedTask.title).toBe('Meet Alex @3:30pm');
    expect(timedTask.dueTime).toBeNull();
    expect(timedTask.period).toBeNull();

    const twentyFourHour = parseCommandInput('Standup @15:00');
    expect(twentyFourHour.target).toBe('SLATE');
    expect(twentyFourHour.title).toBe('Standup @15:00');

    const emailTask = parseCommandInput('Email support@example.com');
    expect(emailTask.target).toBe('SLATE');
    expect(emailTask.title).toBe('Email support@example.com');
  });

  it('routes @mwf @am items to ANCHOR', () => {
    const res = parseCommandInput('Finasteride @mwf @am');
    expect(res).toEqual({
      target: 'ANCHOR',
      title: 'Finasteride',
      tag: null,
      durationMinutes: null,
      period: 'AM',
      daysOfWeek: [1, 3, 5],
      dueTime: null,
      isTimed: false,
    });
  });

  it('routes timed @daily @pm anchor with explicit time', () => {
    const res = parseCommandInput('Read book #read [30m] @daily @pm @9:30pm');
    expect(res).toEqual({
      target: 'ANCHOR',
      title: 'Read book',
      tag: 'read',
      durationMinutes: 30,
      period: 'PM',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      dueTime: '21:30:00',
      isTimed: true,
    });
  });

  it('parses recurrence presets, single weekdays, combined weekdays, 24h time, and fractional hours', () => {
    const res = parseCommandInput('Terminal Deep Work #biz [1.5h] @weekdays @15:00');
    expect(res.target).toBe('ANCHOR');
    expect(res.period).toBe('PM');
    expect(res.daysOfWeek).toEqual([1, 2, 3, 4, 5]);
    expect(res.dueTime).toBe('15:00:00');
    expect(res.durationMinutes).toBe(90);
    expect(res.isTimed).toBe(true);

    const tth = parseCommandInput('Mobility @tth');
    expect(tth.target).toBe('ANCHOR');
    expect(tth.period).toBe('AM');
    expect(tth.daysOfWeek).toEqual([2, 4]);

    const sun = parseCommandInput('Weekly review @sun @pm');
    expect(sun.target).toBe('ANCHOR');
    expect(sun.period).toBe('PM');
    expect(sun.daysOfWeek).toEqual([0]);

    const combined = parseCommandInput('Gym @mon @thu @am [1h]');
    expect(combined.target).toBe('ANCHOR');
    expect(combined.period).toBe('AM');
    expect(combined.daysOfWeek).toEqual([1, 4]);
    expect(combined.durationMinutes).toBe(60);
    expect(combined.isTimed).toBe(true);
  });
});

describe('dateUtils', () => {
  it('computes local calendar day differences accurately for age badges', () => {
    expect(diffCalendarDays('2026-12-29', '2026-12-29')).toBe(0);
    expect(diffCalendarDays('2026-12-29', '2026-12-28')).toBe(1);
    expect(diffCalendarDays('2026-12-29', '2026-12-27')).toBe(2);
    expect(diffCalendarDays('2027-01-01', '2026-12-30')).toBe(2);
  });

  it('formats local date string using local wall clock', () => {
    const d = new Date(2026, 11, 29, 23, 59, 0);
    expect(getLocalDateString(d)).toBe('2026-12-29');
  });

  it('formats days badge cleanly', () => {
    expect(formatDaysBadge([1, 3, 5])).toBe('MWF');
    expect(formatDaysBadge([2, 4])).toBe('TTH');
    expect(formatDaysBadge([1, 2, 3, 4, 5])).toBe('WK');
    expect(formatDaysBadge([0, 1, 2, 3, 4, 5, 6])).toBeNull();
  });
});
