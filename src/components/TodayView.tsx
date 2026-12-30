import { useMemo, useState, type FormEvent } from 'react';
import { CornerDownLeft, Plus, X } from 'lucide-react';
import { parseCommandInput } from '../lib/commandParser';
import {
  diffCalendarDays,
  formatDaysBadge,
  formatMinutesCompact,
  formatShortDateHeader,
  formatTime12h,
  formatTimerMMSS,
} from '../lib/dateUtils';
import type { FocusPhase } from '../lib/focusAntiCheat';
import type { Anchor, AnchorLog, FocusTarget, SlateItem } from '../types/stk';

interface TodayViewProps {
  todayDate: string;
  initialLoading?: boolean;
  amAnchors: Anchor[];
  pmAnchors: Anchor[];
  anyAnchors?: Anchor[];
  todayLogsByAnchorId: Map<string, AnchorLog>;
  slateItems: SlateItem[];
  activeFocusTarget: FocusTarget;
  focusPhase: FocusPhase;
  focusRunning: boolean;
  focusRemainingSeconds: number;
  onToggleBinaryAnchor: (anchorId: string) => void;
  onStartTimedAnchor: (anchor: Anchor) => void;
  onStartSlateFocus: (item: SlateItem) => void;
  onToggleSlateDone: (itemId: string) => void;
  onDeleteSlate: (itemId: string) => void;
  onSubmitCommand: (raw: string) => Promise<unknown>;
}

export function TodayView({
  todayDate,
  initialLoading = false,
  amAnchors,
  pmAnchors,
  anyAnchors = [],
  todayLogsByAnchorId,
  slateItems,
  activeFocusTarget,
  focusPhase,
  focusRunning,
  focusRemainingSeconds,
  onToggleBinaryAnchor,
  onStartTimedAnchor,
  onStartSlateFocus,
  onToggleSlateDone,
  onDeleteSlate,
  onSubmitCommand,
}: TodayViewProps) {
  const [command, setCommand] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    if (!command.trim()) return null;
    return parseCommandInput(command);
  }, [command]);

  const allTodayAnchors = [...amAnchors, ...pmAnchors, ...anyAnchors];
  const totalAnchors = allTodayAnchors.length;
  const doneAnchorCount = allTodayAnchors.filter(
    (a) => todayLogsByAnchorId.get(a.id)?.status === 'DONE'
  ).length;
  const remainingAnchors = Math.max(0, totalAnchors - doneAnchorCount);
  const completionPct = totalAnchors > 0 ? Math.round((doneAnchorCount / totalAnchors) * 100) : 0;

  const openTasksCount = slateItems.filter((i) => !i.is_done).length;

  const isFocusLive =
    focusPhase === 'RUNNING' || focusPhase === 'PAUSED' || focusPhase === 'AWAITING_CONFIRM';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = command.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const saved = await onSubmitCommand(trimmed);
      if (saved) {
        setCommand('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderAnchorRow = (anchor: Anchor) => {
    const log = todayLogsByAnchorId.get(anchor.id);
    const isDone = log?.status === 'DONE';
    const isSnoozed =
      log?.status === 'SNOOZED' &&
      Boolean(log.snoozed_until && new Date(log.snoozed_until).getTime() > Date.now());
    const daysBadge = formatDaysBadge(anchor.days_of_week);
    const isActiveFocus =
      activeFocusTarget.kind === 'anchor' && activeFocusTarget.id === anchor.id;
    const isHighlightedActive = isActiveFocus && isFocusLive && !isDone;

    // Timed anchors: NO checkbox/circle — outlined cyan START pill on the right
    if (anchor.is_timed) {
      return (
        <div
          key={anchor.id}
          className={`group flex items-center justify-between gap-3 py-3 -mx-3.5 px-3.5 border-b border-[#1F1F1F] last:border-b-0 transition-colors duration-150 ${
            isHighlightedActive ? 'border-l-2 border-l-[#00E5FF] bg-[#00E5FF]/5 pl-[12px]' : ''
          }`}
        >
          <div className="min-w-0 flex-1 flex items-center gap-2">
            {/* Reserve identical w-2.5 gutter so timed and binary titles align flush */}
            <span
              aria-hidden="true"
              className={`font-mono text-[13px] font-semibold leading-none shrink-0 w-2.5 text-center transition-colors duration-150 ${
                isDone ? 'text-[#00E5FF]' : 'opacity-0'
              }`}
            >
              /
            </span>
            <div className="min-w-0 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span
                className={`text-[14px] tracking-[-0.01em] break-words transition-colors duration-150 ${
                  isDone
                    ? 'text-[#666666] line-through decoration-[#00E5FF] decoration-[1.5px]'
                    : 'text-[#F5F5F5]'
                }`}
              >
                {anchor.title}
              </span>
              {Boolean(anchor.duration_minutes && anchor.duration_minutes > 0) && (
                <span className="font-mono text-[10px] text-[#888888] tabular-nums">
                  {formatMinutesCompact(anchor.duration_minutes!)}
                </span>
              )}
              {daysBadge && (
                <span className="font-mono text-[9px] tracking-[0.1em] text-[#555555]">
                  {daysBadge}
                </span>
              )}
              {anchor.due_time && !isDone && (
                <span className="font-mono text-[10px] text-[#555555] tabular-nums">
                  {formatTime12h(anchor.due_time)}
                </span>
              )}
              {isSnoozed && (
                <span className="font-mono text-[9px] tracking-[0.1em] text-[#888888]">
                  SNZ
                </span>
              )}
            </div>
          </div>

          {isDone ? (
            <span className="shrink-0 font-mono text-[10px] tracking-[0.14em] text-[#555555]">
              DONE
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onStartTimedAnchor(anchor)}
              className={`shrink-0 h-8 px-3.5 rounded-full border font-mono text-[10px] tracking-[0.14em] tabular-nums transition-colors duration-150 cursor-pointer ${
                isHighlightedActive
                  ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'border-[#00E5FF] text-[#00E5FF] bg-transparent hover:bg-[#00E5FF]/10'
              }`}
            >
              {isActiveFocus && focusPhase === 'AWAITING_CONFIRM'
                ? 'VERIFY'
                : isActiveFocus && focusRunning
                  ? formatTimerMMSS(focusRemainingSeconds)
                  : 'START'}
            </button>
          )}
        </div>
      );
    }

    // Binary anchors: clean horizontal Electric Cyan line-through on completion
    return (
      <button
        key={anchor.id}
        type="button"
        onClick={() => onToggleBinaryAnchor(anchor.id)}
        aria-pressed={isDone}
        className="w-[calc(100%+1.75rem)] -mx-3.5 px-3.5 text-left flex items-center justify-between gap-3 py-3 border-b border-[#1F1F1F] last:border-b-0 hover:bg-[#161616]/50 transition-colors duration-150 cursor-pointer"
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`font-mono text-[13px] font-semibold leading-none shrink-0 w-2.5 text-center transition-colors duration-150 ${
              isDone ? 'text-[#00E5FF]' : 'text-[#555555] opacity-35'
            }`}
          >
            /
          </span>
          <div className="min-w-0 flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <span
              className={`text-[14px] tracking-[-0.01em] break-words transition-colors duration-150 ${
                isDone
                  ? 'text-[#666666] line-through decoration-[#00E5FF] decoration-[1.5px]'
                  : 'text-[#F5F5F5]'
              }`}
            >
              {anchor.title}
            </span>
            {daysBadge && (
              <span className="font-mono text-[9px] tracking-[0.1em] text-[#555555]">
                {daysBadge}
              </span>
            )}
            {isSnoozed && (
              <span className="font-mono text-[9px] tracking-[0.1em] text-[#888888]">
                SNZ
              </span>
            )}
          </div>
        </div>

        <span className="shrink-0 font-mono text-[10px] text-[#555555] tabular-nums">
          {anchor.due_time ? formatTime12h(anchor.due_time) : ''}
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] lg:min-h-[calc(100dvh-3.25rem)]">
      {/* Date Strip */}
      <div className="px-4 py-2.5 border-b border-[#1F1F1F] flex items-center justify-between font-mono text-[10px] tracking-[0.16em]">
        <span className="text-[#888888]">{formatShortDateHeader()}</span>
        <span className="text-[#555555] tabular-nums">{openTasksCount} OPEN TASKS</span>
      </div>

      {/* Scrollable Lanes */}
      <div className="flex-1 px-4 pt-5 pb-[calc(9.5rem+env(safe-area-inset-bottom))] lg:pb-24 space-y-8">
        {/* LANE 1: TASKS (above ANCHORS) */}
        <section aria-labelledby="lane-tasks-heading">
          <div className="flex items-center justify-between mb-3">
            <h2
              id="lane-tasks-heading"
              className="font-mono text-[10px] font-medium tracking-[0.2em] text-[#888888] uppercase"
            >
              TASKS
            </h2>
            <span className="font-mono text-[9px] tracking-[0.14em] text-[#555555] tabular-nums">
              {openTasksCount} OPEN
            </span>
          </div>

          <div className="bg-[#111111] border border-[#1F1F1F] px-3.5 py-1">
            {slateItems.length === 0 ? (
              <div className="py-5 text-center font-mono text-[11px] text-[#555555]">
                No open tasks. Add one below.
              </div>
            ) : (
              slateItems.map((item) => {
                const ageDays = !item.is_done ? diffCalendarDays(todayDate, item.origin_date) : 0;
                const isActiveFocus =
                  activeFocusTarget.kind === 'slate' && activeFocusTarget.id === item.id;
                const isTaskLive = isActiveFocus && isFocusLive && !item.is_done;

                return (
                  <div
                    key={item.id}
                    className={`group flex items-center justify-between gap-2 py-3 -mx-3.5 px-3.5 border-b border-[#1F1F1F] last:border-b-0 transition-colors duration-150 ${
                      isTaskLive ? 'border-l-2 border-l-[#00E5FF] bg-[#00E5FF]/5 pl-[12px]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleSlateDone(item.id)}
                      className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className={`font-mono text-[13px] font-semibold leading-none shrink-0 w-2.5 text-center transition-colors duration-150 ${
                          item.is_done ? 'text-[#00E5FF]' : 'text-[#555555] opacity-35'
                        }`}
                      >
                        /
                      </span>
                      <div className="min-w-0 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                        <span
                          className={`text-[14px] tracking-[-0.01em] break-words transition-colors duration-150 ${
                            item.is_done
                              ? 'text-[#666666] line-through decoration-[#00E5FF] decoration-[1.5px]'
                              : 'text-[#F5F5F5]'
                          }`}
                        >
                          {item.title}
                        </span>
                        {ageDays > 0 && (
                          <span className="font-mono text-[9px] tracking-[0.08em] text-[#888888] border border-[#1F1F1F] bg-[#0A0A0A] px-1.5 py-0.5 leading-none tabular-nums">
                            {ageDays}D
                          </span>
                        )}
                        {item.tag && (
                          <span className="font-mono text-[10px] text-[#555555]">#{item.tag}</span>
                        )}
                        {item.duration_minutes && !item.is_done && (
                          <span className="font-mono text-[10px] text-[#888888] tabular-nums">
                            {formatMinutesCompact(item.duration_minutes)}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.duration_minutes && !item.is_done && (
                        <button
                          type="button"
                          onClick={() => onStartSlateFocus(item)}
                          className={`h-8 px-3 rounded-full border font-mono text-[10px] tracking-[0.14em] tabular-nums transition-colors duration-150 cursor-pointer ${
                            isTaskLive
                              ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00E5FF]'
                              : 'border-[#00E5FF] text-[#00E5FF] hover:bg-[#00E5FF]/10'
                          }`}
                        >
                          {isActiveFocus && focusPhase === 'AWAITING_CONFIRM'
                            ? 'VERIFY'
                            : isActiveFocus && focusRunning
                              ? formatTimerMMSS(focusRemainingSeconds)
                              : 'START'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSlate(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="h-10 w-10 -mr-2.5 flex items-center justify-center text-[#888888] hover:text-[#F5F5F5] opacity-55 lg:opacity-30 lg:hover:opacity-100 active:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer"
                      >
                        <X size={14} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* LANE 2: ANCHORS */}
        <section aria-labelledby="lane-anchors-heading">
          {/* Daily Anchor Progress indicator right above ANCHORS */}
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2
              id="lane-anchors-heading"
              className="font-mono text-[10px] font-medium tracking-[0.18em] text-[#F5F5F5] uppercase tabular-nums"
            >
              {initialLoading ? (
                "TODAY'S ANCHORS"
              ) : (
                <>
                  TODAY&apos;S ANCHORS ·{' '}
                  <span className={remainingAnchors === 0 && totalAnchors > 0 ? 'text-[#00E5FF]' : ''}>
                    {doneAnchorCount}/{totalAnchors}
                  </span>
                </>
              )}
            </h2>
            {!initialLoading && (
              <span className="font-mono text-[9px] tracking-[0.14em] text-[#888888] tabular-nums">
                {completionPct}% COMPLETE · {remainingAnchors} REMAINING
              </span>
            )}
          </div>

          <div className="bg-[#111111] border border-[#1F1F1F]">
            {initialLoading ? (
              <div className="px-3.5 py-6 font-mono text-[10px] tracking-[0.16em] text-[#555555] uppercase">
                Syncing anchors...
              </div>
            ) : (
              <>
            {/* AM Section */}
            <div className="px-3.5 pt-3 pb-1">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#1F1F1F]">
                <span className="font-mono text-[9px] tracking-[0.2em] text-[#555555]">AM</span>
                <span className="font-mono text-[9px] text-[#555555] tabular-nums">
                  {amAnchors.filter((a) => todayLogsByAnchorId.get(a.id)?.status === 'DONE').length}/{amAnchors.length}
                </span>
              </div>
              {amAnchors.length === 0 ? (
                <div className="py-3 font-mono text-[11px] text-[#555555]">No AM anchors</div>
              ) : (
                amAnchors.map(renderAnchorRow)
              )}
            </div>

            <div className="h-px bg-[#1F1F1F]" />

            {/* PM Section */}
            <div className="px-3.5 pt-3 pb-1">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#1F1F1F]">
                <span className="font-mono text-[9px] tracking-[0.2em] text-[#555555]">PM</span>
                <span className="font-mono text-[9px] text-[#555555] tabular-nums">
                  {pmAnchors.filter((a) => todayLogsByAnchorId.get(a.id)?.status === 'DONE').length}/{pmAnchors.length}
                </span>
              </div>
              {pmAnchors.length === 0 ? (
                <div className="py-3 font-mono text-[11px] text-[#555555]">No PM anchors</div>
              ) : (
                pmAnchors.map(renderAnchorRow)
              )}
            </div>

            {anyAnchors.length > 0 && (
              <>
                <div className="h-px bg-[#1F1F1F]" />
                <div className="px-3.5 pt-3 pb-1">
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#1F1F1F]">
                    <span className="font-mono text-[9px] tracking-[0.2em] text-[#555555]">ANY</span>
                    <span className="font-mono text-[9px] text-[#555555] tabular-nums">
                      {anyAnchors.filter((a) => todayLogsByAnchorId.get(a.id)?.status === 'DONE').length}/{anyAnchors.length}
                    </span>
                  </div>
                  {anyAnchors.map(renderAnchorRow)}
                </div>
              </>
            )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Fixed/Sticky Inline Command Notepad — sits cleanly above BottomNav on iOS */}
      <div className="fixed inset-x-0 max-w-[430px] mx-auto bottom-[calc(3.5rem+env(safe-area-inset-bottom))] lg:sticky lg:bottom-0 lg:max-w-none lg:mx-0 z-20 bg-[#0A0A0A] border-t border-[#1F1F1F] px-3.5 py-2.5">
        {preview && preview.title && (
          <div className="mb-2 flex items-center flex-wrap gap-1.5 font-mono text-[9px] tracking-[0.12em]">
            <span className="text-[#00E5FF] border border-[#00E5FF]/40 px-1.5 py-0.5 uppercase">
              {preview.target === 'SLATE' ? 'TASKS' : 'ANCHOR'}
            </span>
            {preview.period && (
              <span className="text-[#888888] border border-[#1F1F1F] px-1.5 py-0.5">
                {preview.period}
              </span>
            )}
            {preview.daysOfWeek && formatDaysBadge(preview.daysOfWeek) && (
              <span className="text-[#888888] border border-[#1F1F1F] px-1.5 py-0.5">
                {formatDaysBadge(preview.daysOfWeek)}
              </span>
            )}
            {preview.dueTime && (
              <span className="text-[#888888] border border-[#1F1F1F] px-1.5 py-0.5 tabular-nums">
                {formatTime12h(preview.dueTime)}
              </span>
            )}
            {preview.durationMinutes && (
              <span className="text-[#00E5FF] border border-[#00E5FF]/40 px-1.5 py-0.5 tabular-nums">
                {formatMinutesCompact(preview.durationMinutes)}
              </span>
            )}
            {preview.tag && (
              <span className="text-[#888888] border border-[#1F1F1F] px-1.5 py-0.5">
                #{preview.tag}
              </span>
            )}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 bg-[#111111] border border-[#1F1F1F] focus-within:border-[#00E5FF] px-3 py-2 transition-colors duration-150"
        >
          <Plus size={14} strokeWidth={1.5} className="text-[#888888] shrink-0" />
          <input
            id="stk-command-input"
            name="command"
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="type task...  #biz  [30m]"
            aria-label="Command notepad input"
            className="flex-1 min-w-0 bg-transparent text-base lg:text-[13px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!command.trim() || submitting}
            aria-label="Submit task"
            className="text-[#888888] hover:text-[#00E5FF] disabled:opacity-30 transition-colors duration-150 cursor-pointer"
          >
            <CornerDownLeft size={14} strokeWidth={1.5} />
          </button>
        </form>
      </div>
    </div>
  );
}
