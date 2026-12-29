import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { inferAnchorCategory } from '../lib/heatmapUtils';
import type { Anchor, AnchorCategory, AnchorPeriod, NewAnchorInput } from '../types/stk';

interface AnchorEditorModalProps {
  open: boolean;
  anchor: Anchor | null; // null = create mode, non-null = edit mode
  onClose: () => void;
  onSave: (input: NewAnchorInput, existingId?: string) => Promise<void>;
}

const WINDOW_SLOTS: AnchorPeriod[] = ['AM', 'PM', 'ANY'];
const CATEGORIES: AnchorCategory[] = ['MEDS', 'SKIN', 'FOCUS', 'LIFE'];
const DAY_PILLS = [
  { day: 0, label: 'S' },
  { day: 1, label: 'M' },
  { day: 2, label: 'T' },
  { day: 3, label: 'W' },
  { day: 4, label: 'T' },
  { day: 5, label: 'F' },
  { day: 6, label: 'S' },
] as const;
const DURATION_PRESETS = [15, 30, 45, 60];

function timeToInputValue(dueTime: string | null): string {
  if (!dueTime) return '';
  return dueTime.slice(0, 5);
}

function inputValueToTime(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

export function AnchorEditorModal({ open, anchor, onClose, onSave }: AnchorEditorModalProps) {
  const [title, setTitle] = useState('');
  const [period, setPeriod] = useState<AnchorPeriod>('AM');
  const [category, setCategory] = useState<AnchorCategory>('LIFE');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [dueTime, setDueTime] = useState('');
  const [isTimed, setIsTimed] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (anchor) {
      setTitle(anchor.title);
      setPeriod(anchor.period);
      setCategory(inferAnchorCategory(anchor));
      setDaysOfWeek(
        anchor.days_of_week.length > 0 ? [...anchor.days_of_week] : [0, 1, 2, 3, 4, 5, 6]
      );
      setDueTime(timeToInputValue(anchor.due_time));
      setIsTimed(anchor.is_timed);
      setDurationMinutes(anchor.duration_minutes ? String(anchor.duration_minutes) : '30');
    } else {
      setTitle('');
      setPeriod('AM');
      setCategory('LIFE');
      setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
      setDueTime('');
      setIsTimed(false);
      setDurationMinutes('30');
    }
  }, [open, anchor]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }
    if (daysOfWeek.length === 0) {
      setFormError('Select at least one day.');
      return;
    }
    const parsedDuration = Math.round(Number(durationMinutes));
    if (isTimed && (!Number.isFinite(parsedDuration) || parsedDuration <= 0)) {
      setFormError('Enter a valid duration in minutes.');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      await onSave(
        {
          title: trimmedTitle,
          period,
          is_timed: isTimed,
          duration_minutes: isTimed ? parsedDuration : null,
          due_time: inputValueToTime(dueTime),
          days_of_week: [...daysOfWeek].sort((a, b) => a - b),
          tag: category.toLowerCase(),
        },
        anchor?.id
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save anchor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0A0A0A]/90 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="anchor-editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] bg-[#111111] border border-[#1F1F1F] p-5 max-h-[90dvh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-[#1F1F1F]">
          <h3
            id="anchor-editor-title"
            className="font-mono text-[11px] font-medium tracking-[0.18em] text-[#F5F5F5] uppercase"
          >
            {anchor ? 'EDIT ANCHOR' : 'NEW ANCHOR'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close anchor editor"
            className="p-1 text-[#888888] hover:text-[#F5F5F5] cursor-pointer"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="anchor-title"
              className="block font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase"
            >
              Title
            </label>
            <input
              id="anchor-title"
              name="title"
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Creatine"
              className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2 text-base lg:text-[13px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          {/* Window Slot: AM / PM / ANY */}
          <div className="space-y-1.5">
            <span className="block font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase">
              Window Slot
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {WINDOW_SLOTS.map((slot) => {
                const active = period === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setPeriod(slot)}
                    aria-pressed={active}
                    className={`py-2 border font-mono text-[10px] tracking-[0.16em] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                        : 'border-[#1F1F1F] bg-[#0A0A0A] text-[#888888] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category: MEDS / SKIN / FOCUS / LIFE */}
          <div className="space-y-1.5">
            <span className="block font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase">
              Category
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    aria-pressed={active}
                    className={`py-2 border font-mono text-[10px] tracking-[0.12em] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                        : 'border-[#1F1F1F] bg-[#0A0A0A] text-[#888888] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Days of Week toggle pills: S M T W T F S */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase">
                Days of Week
              </span>
              <div className="flex items-center gap-1.5 font-mono text-[9px]">
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([0, 1, 2, 3, 4, 5, 6])}
                  className="text-[#555555] hover:text-[#F5F5F5] cursor-pointer"
                >
                  DAILY
                </button>
                <span className="text-[#1F1F1F]">/</span>
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([1, 3, 5])}
                  className="text-[#555555] hover:text-[#F5F5F5] cursor-pointer"
                >
                  MWF
                </button>
                <span className="text-[#1F1F1F]">/</span>
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([1, 2, 3, 4, 5])}
                  className="text-[#555555] hover:text-[#F5F5F5] cursor-pointer"
                >
                  WK
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {DAY_PILLS.map(({ day, label }) => {
                const active = daysOfWeek.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    aria-pressed={active}
                    className={`h-8 border font-mono text-[10px] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                        : 'border-[#1F1F1F] bg-[#0A0A0A] text-[#555555] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Due Time (optional) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="anchor-due-time"
                className="font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase"
              >
                Due Time (Optional)
              </label>
              {dueTime && (
                <button
                  type="button"
                  onClick={() => setDueTime('')}
                  className="font-mono text-[9px] text-[#555555] hover:text-[#F5F5F5] cursor-pointer"
                >
                  CLEAR
                </button>
              )}
            </div>
            <input
              id="anchor-due-time"
              name="due_time"
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2 font-mono text-base lg:text-[12px] text-[#F5F5F5] focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          {/* Timed Toggle + Duration */}
          <div className="space-y-2 pt-1 border-t border-[#1F1F1F]">
            <button
              type="button"
              onClick={() => setIsTimed((prev) => !prev)}
              aria-pressed={isTimed}
              className="w-full flex items-center justify-between py-1.5 cursor-pointer"
            >
              <span className="font-mono text-[10px] tracking-[0.16em] text-[#888888] uppercase">
                Timed Focus Block
              </span>
              <span
                className={`font-mono text-[10px] tracking-[0.14em] px-2 py-0.5 border ${
                  isTimed
                    ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/10'
                    : 'border-[#1F1F1F] text-[#555555] bg-[#0A0A0A]'
                }`}
              >
                {isTimed ? 'ON' : 'OFF'}
              </span>
            </button>

            {isTimed && (
              <div className="flex items-center flex-wrap gap-2">
                <div className="flex items-center gap-1.5 bg-[#0A0A0A] border border-[#1F1F1F] px-2.5 py-1.5 focus-within:border-[#00E5FF]">
                  <input
                    id="anchor-duration"
                    name="duration_minutes"
                    type="number"
                    min={1}
                    max={480}
                    step={1}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    aria-label="Duration in minutes"
                    className="w-16 bg-transparent font-mono text-base lg:text-[12px] text-[#F5F5F5] tabular-nums focus:outline-none"
                  />
                  <span className="font-mono text-[9px] text-[#555555]">MIN</span>
                </div>
                <div className="flex items-center gap-1">
                  {DURATION_PRESETS.map((m) => {
                    const selected = Number(durationMinutes) === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDurationMinutes(String(m))}
                        className={`h-7 px-2 border font-mono text-[9px] tabular-nums cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/10'
                            : 'border-[#1F1F1F] text-[#888888] bg-[#0A0A0A] hover:text-[#F5F5F5]'
                        }`}
                      >
                        {m}m
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {formError && (
            <div className="border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 font-mono text-[10px] text-[#F5F5F5]">
              {formError}
            </div>
          )}

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="bg-[#0A0A0A] border border-[#1F1F1F] text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] font-mono text-[11px] tracking-[0.16em] py-2.5 uppercase transition-colors cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-[#00E5FF] text-[#0A0A0A] font-mono text-[11px] font-semibold tracking-[0.16em] py-2.5 uppercase hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'SAVING...' : 'SAVE'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
