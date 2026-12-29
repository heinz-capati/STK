import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import {
  computeWeeklyCapacity,
  formatCapacityDuration,
  isScheduledOnDay,
  SCHEDULE_PRESETS,
  WEEKDAY_COLUMNS,
  type SimulatedHabit,
} from '../lib/capacityUtils';
import type { Anchor, AnchorPeriod, NewAnchorInput } from '../types/stk';

interface WeeklyCapacityMatrixProps {
  anchors: Anchor[];
  onCommitAnchor: (input: NewAnchorInput) => Promise<Anchor | null>;
}

const DURATION_PRESETS = [0, 30, 45, 60];
const WINDOW_SLOTS: AnchorPeriod[] = ['AM', 'PM', 'ANY'];

export function WeeklyCapacityMatrix({ anchors, onCommitAnchor }: WeeklyCapacityMatrixProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [simulated, setSimulated] = useState<SimulatedHabit[]>([]);
  const [committing, setCommitting] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDuration, setDraftDuration] = useState<string>('60');
  const [draftDays, setDraftDays] = useState<number[]>([1, 4]); // default Mon/Thu
  const [draftPeriod, setDraftPeriod] = useState<AnchorPeriod>('AM');

  const todayWeekday = new Date().getDay();
  const activeAnchors = useMemo(() => anchors.filter((a) => a.is_active), [anchors]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const parsedDraftDuration = useMemo(() => {
    const num = Number(draftDuration);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num);
  }, [draftDuration]);

  const liveDraft: SimulatedHabit | null = useMemo(() => {
    if (!modalOpen) return null;
    const trimmed = draftTitle.trim();
    if (!trimmed || draftDays.length === 0) return null;
    return {
      id: '__draft__',
      title: trimmed,
      durationMinutes: parsedDraftDuration,
      daysOfWeek: draftDays,
      period: draftPeriod,
    };
  }, [modalOpen, draftTitle, parsedDraftDuration, draftDays, draftPeriod]);

  const allGhostRows = useMemo(
    () => (liveDraft ? [...simulated, liveDraft] : simulated),
    [simulated, liveDraft]
  );

  const capacityColumns = useMemo(
    () => computeWeeklyCapacity(activeAnchors, allGhostRows),
    [activeAnchors, allGhostRows]
  );

  const toggleDraftDay = (day: number) => {
    setDraftDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const resetDraft = () => {
    setDraftTitle('');
    setDraftDuration('60');
    setDraftDays([1, 4]);
    setDraftPeriod('AM');
  };

  const handleAddGhost = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed || draftDays.length === 0) return;
    setSimulated((prev) => [
      ...prev,
      {
        id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmed,
        durationMinutes: parsedDraftDuration,
        daysOfWeek: [...draftDays],
        period: draftPeriod,
      },
    ]);
    resetDraft();
  };

  const handleRemoveGhost = (id: string) => {
    setSimulated((prev) => prev.filter((s) => s.id !== id));
  };

  const handleClearSimulation = () => {
    setSimulated([]);
    resetDraft();
    setModalOpen(false);
  };

  const handleCommit = async () => {
    if (allGhostRows.length === 0 || committing) return;
    setCommitting(true);
    try {
      for (const ghost of allGhostRows) {
        await onCommitAnchor({
          title: ghost.title,
          period: ghost.period,
          is_timed: ghost.durationMinutes > 0,
          duration_minutes: ghost.durationMinutes > 0 ? ghost.durationMinutes : null,
          due_time: null,
          days_of_week: [...ghost.daysOfWeek],
          tag: ghost.durationMinutes > 0 ? 'focus' : 'life',
        });
      }
      setSimulated([]);
      resetDraft();
      setModalOpen(false);
    } finally {
      setCommitting(false);
    }
  };

  return (
    <section aria-labelledby="weekly-capacity-heading">
      {/* Header row with + SIMULATE modal trigger */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2
          id="weekly-capacity-heading"
          className="font-mono text-[10px] tracking-[0.2em] text-[#888888] uppercase"
        >
          WEEKLY CAPACITY
        </h2>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className={`h-6 px-2.5 rounded-full border font-mono text-[10px] tracking-[0.14em] flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
            simulated.length > 0
              ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/10'
              : 'border-[#1F1F1F] text-[#888888] bg-[#111111] hover:text-[#F5F5F5]'
          }`}
        >
          <Plus size={11} strokeWidth={1.75} />
          <span>SIMULATE</span>
        </button>
      </div>

      {/* 7-Column Schedule Matrix */}
      <div className="bg-[#111111] border border-[#1F1F1F] overflow-x-auto">
        <div className="min-w-[340px]">
          <div className="grid grid-cols-[minmax(112px,1fr)_repeat(7,30px)] items-center px-3 py-2 border-b border-[#1F1F1F]">
            <span className="font-mono text-[9px] tracking-[0.16em] text-[#555555]">
              ANCHOR
            </span>
            {WEEKDAY_COLUMNS.map((col, idx) => (
              <span
                key={`${col.day}-${idx}`}
                className={`text-center font-mono text-[9px] tracking-[0.1em] ${
                  col.day === todayWeekday ? 'text-[#00E5FF]' : 'text-[#555555]'
                }`}
              >
                {col.label}
              </span>
            ))}
          </div>

          <div className="divide-y divide-[#1F1F1F]">
            {activeAnchors.length === 0 && simulated.length === 0 ? (
              <div className="px-3 py-4 font-mono text-[11px] text-[#555555]">
                No active anchors scheduled.
              </div>
            ) : (
              activeAnchors.map((anchor) => (
                <div
                  key={anchor.id}
                  className="grid grid-cols-[minmax(112px,1fr)_repeat(7,30px)] items-center px-3 py-2.5"
                >
                  <div className="min-w-0 pr-2 flex items-center gap-1.5">
                    <span className="text-[12px] text-[#F5F5F5] truncate">{anchor.title}</span>
                    {anchor.is_timed && anchor.duration_minutes && (
                      <span className="shrink-0 font-mono text-[9px] text-[#555555] tabular-nums">
                        {formatCapacityDuration(anchor.duration_minutes)}
                      </span>
                    )}
                  </div>
                  {WEEKDAY_COLUMNS.map((col, idx) => {
                    const scheduled = isScheduledOnDay(anchor.days_of_week, col.day);
                    return (
                      <div key={`${anchor.id}-${col.day}-${idx}`} className="flex justify-center">
                        <span
                          aria-label={scheduled ? `${anchor.title} scheduled` : undefined}
                          className={`w-2 h-2 rounded-full ${
                            scheduled ? 'bg-[#00E5FF]' : 'bg-[#1F1F1F]'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              ))
            )}

            {/* Staged Ghost rows */}
            {simulated.map((ghost) => (
              <div
                key={ghost.id}
                className="grid grid-cols-[minmax(112px,1fr)_repeat(7,30px)] items-center px-3 py-2.5 bg-[#00E5FF]/[0.03]"
              >
                <div className="min-w-0 pr-2 flex items-center gap-1.5">
                  <span className="text-[12px] text-[#00E5FF] truncate">{ghost.title}</span>
                  {ghost.durationMinutes > 0 && (
                    <span className="shrink-0 font-mono text-[9px] text-[#00E5FF]/70 tabular-nums">
                      {formatCapacityDuration(ghost.durationMinutes)}
                    </span>
                  )}
                  <span className="shrink-0 font-mono text-[8px] tracking-[0.1em] text-[#888888] border border-dashed border-[#00E5FF]/40 px-1 py-0.5 leading-none">
                    SIM
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveGhost(ghost.id)}
                    aria-label={`Remove simulated habit ${ghost.title}`}
                    className="p-0.5 text-[#555555] hover:text-[#F5F5F5] cursor-pointer shrink-0 transition-colors duration-150"
                  >
                    <X size={11} strokeWidth={1.5} />
                  </button>
                </div>
                {WEEKDAY_COLUMNS.map((col, idx) => {
                  const scheduled = isScheduledOnDay(ghost.daysOfWeek, col.day);
                  return (
                    <div key={`${ghost.id}-${col.day}-${idx}`} className="flex justify-center">
                      {scheduled ? (
                        <span
                          aria-label={`${ghost.title} simulated`}
                          className="w-3 h-3 rounded-full border border-dashed border-[#00E5FF] bg-[#00E5FF]/10"
                        />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-[#191919]" />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Bottom daily timed minutes total row */}
          <div className="grid grid-cols-[minmax(112px,1fr)_repeat(7,30px)] items-start px-3 py-2.5 border-t border-[#1F1F1F] bg-[#0D0D0D]">
            <span className="font-mono text-[9px] tracking-[0.16em] text-[#888888] pt-0.5">
              TIMED
            </span>
            {capacityColumns.map((col, idx) => {
              const hasSim = col.simulatedMinutes > 0;
              return (
                <div
                  key={`tot-${col.day}-${idx}`}
                  className="flex flex-col items-center font-mono tabular-nums leading-tight"
                >
                  <span
                    className={`text-[9px] ${
                      hasSim
                        ? 'text-[#00E5FF]'
                        : col.totalMinutes > 0
                          ? 'text-[#F5F5F5]'
                          : 'text-[#555555]'
                    }`}
                  >
                    {formatCapacityDuration(col.totalMinutes)}
                  </span>
                  {hasSim && (
                    <span className="text-[8px] text-[#00E5FF]/70 mt-0.5">
                      +{formatCapacityDuration(col.simulatedMinutes)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact inline bar if staged ghosts remain while modal is closed */}
      {!modalOpen && simulated.length > 0 && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCommit()}
            disabled={committing}
            className="bg-[#00E5FF] text-[#0A0A0A] font-mono text-[10px] font-semibold tracking-[0.12em] py-2.5 uppercase hover:opacity-90 transition-opacity duration-150 disabled:opacity-50 cursor-pointer"
          >
            {committing ? 'COMMITTING...' : 'Commit to Anchors'}
          </button>
          <button
            type="button"
            onClick={handleClearSimulation}
            disabled={committing}
            className="bg-[#111111] border border-[#1F1F1F] text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] font-mono text-[10px] tracking-[0.12em] py-2.5 uppercase transition-colors duration-150 cursor-pointer"
          >
            Clear Simulation
          </button>
        </div>
      )}

      {/* Ghost Habit Simulator Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0A0A0A]/90 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ghost-simulator-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-[400px] bg-[#111111] border border-[#1F1F1F] p-5 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1F1F1F]">
              <h3
                id="ghost-simulator-title"
                className="font-mono text-[11px] font-medium tracking-[0.18em] text-[#F5F5F5] uppercase"
              >
                GHOST HABIT SIMULATOR
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close simulator"
                className="p-1 text-[#888888] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleAddGhost} className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="sim-habit-name"
                  className="block font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase"
                >
                  Ghost Habit
                </label>
                <input
                  id="sim-habit-name"
                  name="simulated_habit"
                  type="text"
                  autoFocus
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g. PPL Gym"
                  aria-label="Simulated habit name"
                  className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2 text-base lg:text-[13px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none focus:border-[#00E5FF]"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {WINDOW_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setDraftPeriod(slot)}
                    className={`py-1.5 border font-mono text-[10px] tracking-[0.14em] transition-colors duration-150 cursor-pointer ${
                      draftPeriod === slot
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                        : 'border-[#1F1F1F] bg-[#0A0A0A] text-[#888888] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>

              <div className="flex items-center flex-wrap gap-2">
                <div className="flex items-center gap-1.5 bg-[#0A0A0A] border border-[#1F1F1F] px-2.5 py-1.5 focus-within:border-[#00E5FF]">
                  <input
                    id="sim-habit-duration"
                    name="simulated_duration"
                    type="number"
                    min={0}
                    max={480}
                    step={1}
                    value={draftDuration}
                    onChange={(e) => setDraftDuration(e.target.value)}
                    aria-label="Simulated habit duration in minutes"
                    className="w-14 bg-transparent font-mono text-base lg:text-[12px] text-[#F5F5F5] focus:outline-none tabular-nums"
                  />
                  <span className="font-mono text-[9px] text-[#555555]">MIN</span>
                </div>
                <div className="flex items-center gap-1">
                  {DURATION_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraftDuration(String(m))}
                      className={`h-7 px-2 border font-mono text-[9px] tabular-nums transition-colors duration-150 cursor-pointer ${
                        parsedDraftDuration === m
                          ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/10'
                          : 'border-[#1F1F1F] text-[#888888] bg-[#0A0A0A] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAY_COLUMNS.map((col, idx) => {
                    const selected = draftDays.includes(col.day);
                    return (
                      <button
                        key={`pick-${col.day}-${idx}`}
                        type="button"
                        onClick={() => toggleDraftDay(col.day)}
                        aria-pressed={selected}
                        className={`h-8 border font-mono text-[10px] transition-colors duration-150 cursor-pointer ${
                          selected
                            ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                            : 'border-[#1F1F1F] bg-[#0A0A0A] text-[#555555] hover:text-[#F5F5F5]'
                        }`}
                      >
                        {col.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1">
                    {SCHEDULE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setDraftDays([...preset.days])}
                        className="h-6 px-2 border border-[#1F1F1F] bg-[#0A0A0A] font-mono text-[9px] tracking-[0.12em] text-[#888888] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!draftTitle.trim() || draftDays.length === 0}
                    className="h-6 px-2.5 border border-[#00E5FF] text-[#00E5FF] font-mono text-[9px] tracking-[0.14em] uppercase hover:bg-[#00E5FF]/10 disabled:opacity-35 transition-colors duration-150 cursor-pointer"
                  >
                    Add Ghost
                  </button>
                </div>
              </div>
            </form>

            {/* Live capacity preview inside modal */}
            <div className="border-t border-[#1F1F1F] pt-3">
              <div className="font-mono text-[9px] tracking-[0.16em] text-[#888888] uppercase mb-2">
                Projected Daily Timed Load
              </div>
              <div className="grid grid-cols-7 gap-1 bg-[#0A0A0A] border border-[#1F1F1F] p-2">
                {capacityColumns.map((col, idx) => {
                  const hasSim = col.simulatedMinutes > 0;
                  return (
                    <div
                      key={`prev-${col.day}-${idx}`}
                      className="flex flex-col items-center font-mono tabular-nums"
                    >
                      <span className="text-[8px] text-[#555555]">{col.label}</span>
                      <span
                        className={`text-[9px] mt-1 ${
                          hasSim ? 'text-[#00E5FF]' : 'text-[#F5F5F5]'
                        }`}
                      >
                        {formatCapacityDuration(col.totalMinutes)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {simulated.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  {simulated.map((s) => (
                    <div
                      key={`staged-${s.id}`}
                      className="flex items-center justify-between px-2 py-1.5 bg-[#0A0A0A] border border-dashed border-[#00E5FF]/40 font-mono text-[10px]"
                    >
                      <span className="text-[#00E5FF] truncate">{s.title}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[#888888]">
                          {s.durationMinutes > 0 ? formatCapacityDuration(s.durationMinutes) : 'BIN'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveGhost(s.id)}
                          aria-label={`Remove ${s.title}`}
                          className="text-[#555555] hover:text-[#F5F5F5] cursor-pointer"
                        >
                          <X size={11} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleClearSimulation}
                disabled={committing}
                className="bg-[#0A0A0A] border border-[#1F1F1F] text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] font-mono text-[10px] tracking-[0.12em] py-2.5 uppercase transition-colors duration-150 cursor-pointer"
              >
                Clear Simulation
              </button>
              <button
                type="button"
                onClick={() => void handleCommit()}
                disabled={allGhostRows.length === 0 || committing}
                className="bg-[#00E5FF] text-[#0A0A0A] font-mono text-[10px] font-semibold tracking-[0.12em] py-2.5 uppercase hover:opacity-90 transition-opacity duration-150 disabled:opacity-35 cursor-pointer"
              >
                {committing ? 'COMMITTING...' : 'Commit to Anchors'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
