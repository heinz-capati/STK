import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Share, Trash2 } from 'lucide-react';
import {
  formatDaysBadge,
  formatMinutesCompact,
  formatShiftHMS,
  formatTime12h,
  getLocalDateString,
  getMonthDateRange,
  parseLocalDate,
} from '../lib/dateUtils';
import {
  buildMonthlyHeatmap,
  formatCellStatusLabel,
  HEATMAP_FILTERS,
  inferAnchorCategory,
  type HeatmapCellStatus,
  type HeatmapFilter,
} from '../lib/heatmapUtils';
import {
  buildActivityFeed,
  compute30DayClearRate,
  computeDayDetail,
  computeDayStreak,
  computeVerifiedFocusSeconds,
  formatVerifiedHours,
  type DayDetailStatus,
} from '../lib/statsMetrics';
import type {
  Anchor,
  AnchorLog,
  FocusSession,
  NewAnchorInput,
  ShiftLog,
  SlateItem,
  UpdateAnchorInput,
} from '../types/stk';
import {
  computeMonthShiftStats,
  computeMonthVerifiedFocusSeconds,
  type FlexReceiptData,
} from '../lib/flexReceiptCanvas';
import { AnchorEditorModal } from './AnchorEditorModal';
import { FlexReceiptModal } from './FlexReceiptModal';
import { WeeklyCapacityMatrix } from './WeeklyCapacityMatrix';

type StatsSubTab = 'OVERVIEW' | 'ACTIVITY' | 'ANCHORS';

interface StatsViewProps {
  todayDate: string;
  anchors: Anchor[];
  todayAnchors: Anchor[];
  anchorLogs: AnchorLog[];
  todayLogsByAnchorId: Map<string, AnchorLog>;
  slateItems: SlateItem[];
  allSlateItems: SlateItem[];
  shiftLogs: ShiftLog[];
  activeShift: ShiftLog | null;
  activeShiftElapsedSeconds: number;
  focusSessions: FocusSession[];
  onEnsureMonthLoaded: (fromDate: string) => void;
  onCommitAnchor: (input: NewAnchorInput) => Promise<Anchor | null>;
  onUpdateAnchor: (id: string, input: UpdateAnchorInput) => Promise<Anchor | null>;
  onDeleteAnchor: (anchorId: string) => void;
}

const SUB_TABS: StatsSubTab[] = ['OVERVIEW', 'ACTIVITY', 'ANCHORS'];
const WEEKDAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function getCellStyle(status: HeatmapCellStatus, isToday: boolean, isScheduled: boolean): string {
  switch (status) {
    case 'cleared':
      return 'bg-[#00E5FF] border border-[#00E5FF] text-[#080A0D] font-semibold';
    case 'partial-high':
      return 'bg-[#00E5FF]/55 border border-[#00E5FF]/60 text-[#F5F5F5]';
    case 'partial-low':
      return 'bg-[#00E5FF]/20 border border-[#00E5FF]/30 text-[#F5F5F5]';
    case 'in-progress':
      return 'bg-[#11151A] border border-dashed border-[#00E5FF]/50 text-[#F5F5F5]';
    case 'missed':
      return 'bg-[#11151A] border border-[#1F242B] text-[#666666]';
    case 'no-data':
      return 'bg-[#11151A] border border-[#1F242B] text-[#4B525C]';
    case 'unscheduled':
      return 'bg-[#0E1115] border border-[#181C22] text-[#444444] opacity-55';
    case 'future':
      return isToday
        ? 'bg-[#11151A] border border-[#1F242B] text-[#888888]'
        : isScheduled
          ? 'bg-[#11151A] border border-[#1F242B] text-[#555555] opacity-40'
          : 'bg-[#0E1115] border border-[#181C22] text-[#444444] opacity-30';
  }
}

function getStatusPillStyle(status: DayDetailStatus): string {
  switch (status) {
    case 'CLEARED':
      return 'border-[#00E5FF]/60 bg-[#00E5FF]/15 text-[#00E5FF]';
    case 'IN PROGRESS':
      return 'border-[#00E5FF]/40 bg-[#00E5FF]/5 text-[#00E5FF]';
    case 'PARTIAL':
      return 'border-[#00E5FF]/35 bg-[#00E5FF]/10 text-[#F5F5F5]';
    case 'MISSED':
      return 'border-[#1F242B] bg-[#0A0A0A] text-[#888888]';
    case 'NO DATA':
    case 'UPCOMING':
    case 'OFF':
      return 'border-[#1F242B] bg-[#0A0A0A] text-[#555555]';
  }
}

export function StatsView({
  todayDate,
  anchors,
  anchorLogs,
  slateItems,
  allSlateItems,
  shiftLogs,
  activeShift,
  activeShiftElapsedSeconds,
  focusSessions,
  onEnsureMonthLoaded,
  onCommitAnchor,
  onUpdateAnchor,
  onDeleteAnchor,
}: StatsViewProps) {
  const initialDate = parseLocalDate(todayDate);
  const [subTab, setSubTab] = useState<StatsSubTab>('OVERVIEW');
  const [activeFilter, setActiveFilter] = useState<HeatmapFilter>('ALL');
  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth());
  const [selectedYmd, setSelectedYmd] = useState<string>(todayDate);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAnchor, setEditingAnchor] = useState<Anchor | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const viewRefDate = useMemo(() => new Date(viewYear, viewMonth, 1), [viewYear, viewMonth]);
  const viewYearMonth = useMemo(
    () => `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`,
    [viewYear, viewMonth]
  );

  const receiptHeatmap = useMemo(
    () =>
      buildMonthlyHeatmap({
        todayDate,
        filter: 'ALL',
        anchors,
        anchorLogs,
        shiftLogs,
        focusSessions,
        referenceDate: viewRefDate,
      }),
    [todayDate, anchors, anchorLogs, shiftLogs, focusSessions, viewRefDate]
  );

  const receiptData: FlexReceiptData = useMemo(() => {
    const monthFocusSec = computeMonthVerifiedFocusSeconds(focusSessions, viewYearMonth);
    const monthShifts = computeMonthShiftStats({
      shiftLogs,
      yearMonth: viewYearMonth,
      activeShift,
      activeShiftElapsedSeconds,
    });
    return {
      yearMonth: viewYearMonth,
      monthLabel: receiptHeatmap.monthLabel,
      dayStreak: computeDayStreak({ todayDate, anchors, anchorLogs }),
      clearRate30d: compute30DayClearRate({ todayDate, anchors, anchorLogs }),
      verifiedFocusSeconds: monthFocusSec,
      shiftTotalSeconds: monthShifts.totalSeconds,
      shiftCount: monthShifts.count,
      heatmap: receiptHeatmap,
    };
  }, [
    viewYearMonth,
    receiptHeatmap,
    todayDate,
    anchors,
    anchorLogs,
    focusSessions,
    shiftLogs,
    activeShift,
    activeShiftElapsedSeconds,
  ]);

  const heatmap = useMemo(
    () =>
      buildMonthlyHeatmap({
        todayDate,
        filter: activeFilter,
        anchors,
        anchorLogs,
        shiftLogs,
        focusSessions,
        referenceDate: viewRefDate,
      }),
    [todayDate, activeFilter, anchors, anchorLogs, shiftLogs, focusSessions, viewRefDate]
  );

  const dayStreak = useMemo(
    () => computeDayStreak({ todayDate, anchors, anchorLogs }),
    [todayDate, anchors, anchorLogs]
  );

  const clearRate30d = useMemo(
    () => compute30DayClearRate({ todayDate, anchors, anchorLogs }),
    [todayDate, anchors, anchorLogs]
  );

  const verifiedFocusSeconds = useMemo(
    () => computeVerifiedFocusSeconds(focusSessions),
    [focusSessions]
  );

  const todayTasksDone = slateItems.filter((i) => i.is_done).length;
  const todayTasksTotal = slateItems.length;

  const selectedDayDetail = useMemo(
    () =>
      computeDayDetail({
        ymd: selectedYmd,
        todayDate,
        anchors,
        anchorLogs,
        allSlateItems,
        focusSessions,
        shiftLogs,
      }),
    [selectedYmd, todayDate, anchors, anchorLogs, allSlateItems, focusSessions, shiftLogs]
  );

  const activityFeed = useMemo(
    () => buildActivityFeed({ focusSessions, shiftLogs, anchorLogs, anchors }),
    [focusSessions, shiftLogs, anchorLogs, anchors]
  );

  const handleShiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    const nextRange = getMonthDateRange(next);
    setViewYear(nextRange.year);
    setViewMonth(nextRange.month);
    if (delta < 0) {
      onEnsureMonthLoaded(nextRange.fromDate);
    }
    const todayLocal = parseLocalDate(todayDate);
    if (nextRange.year === todayLocal.getFullYear() && nextRange.month === todayLocal.getMonth()) {
      setSelectedYmd(todayDate);
    } else {
      setSelectedYmd(getLocalDateString(next));
    }
  };

  const handleOpenCreate = () => {
    setEditingAnchor(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (anchor: Anchor) => {
    setEditingAnchor(anchor);
    setEditorOpen(true);
  };

  const handleSaveAnchor = async (input: NewAnchorInput, existingId?: string) => {
    if (existingId) {
      await onUpdateAnchor(existingId, input);
    } else {
      await onCommitAnchor(input);
    }
  };

  const formatDetailDate = (ymd: string) => {
    const dt = parseLocalDate(ymd);
    return `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  };

  const hardwareShiftDisplay = useMemo(() => {
    if (selectedDayDetail.ymd === todayDate && activeShift) {
      return `Active · ${formatShiftHMS(activeShiftElapsedSeconds)}`;
    }
    if (selectedDayDetail.hasActiveShift) {
      return 'Active';
    }
    if (selectedDayDetail.shiftDurationSeconds > 0) {
      return formatShiftHMS(selectedDayDetail.shiftDurationSeconds);
    }
    return selectedDayDetail.hasShift ? 'Yes' : 'No';
  }, [selectedDayDetail, todayDate, activeShift, activeShiftElapsedSeconds]);

  const progressSummaryText =
    activeFilter === 'SHF'
      ? `${heatmap.shiftDaysCount}/${heatmap.activeDaysCount} SHF DAYS`
      : `${heatmap.clearedCount}/${heatmap.activeDaysCount} ACTIVE DAYS`;

  return (
    <div className="flex flex-col pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-10">
      {/* Horizontal Segmented Sub-Nav: OVERVIEW | ACTIVITY | ANCHORS */}
      <div
        className="sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-20 bg-[#0A0A0A] border-b border-[#1F1F1F] px-4 grid grid-cols-3"
        role="tablist"
        aria-label="Stats sections"
      >
        {SUB_TABS.map((tab) => {
          const active = subTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab)}
              className={`relative py-3 font-mono text-[10px] tracking-[0.18em] transition-colors duration-150 cursor-pointer ${
                active ? 'text-[#00E5FF]' : 'text-[#888888] hover:text-[#F5F5F5]'
              }`}
            >
              {tab}
              {active && <span className="absolute bottom-0 inset-x-3 h-[2px] bg-[#00E5FF]" />}
            </button>
          );
        })}
      </div>

      <div className="px-4 py-5 space-y-6">
        {/* ================= OVERVIEW SUB-TAB ================= */}
        {subTab === 'OVERVIEW' && (
          <>
            <section>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="font-mono text-[10px] tracking-[0.2em] text-[#888888] uppercase truncate">
                  YOUR PERFORMANCE · {heatmap.monthLabel}
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptOpen(true)}
                  className="shrink-0 h-6 px-2.5 rounded-full border border-[#1F1F1F] bg-[#111111] text-[#888888] hover:border-[#00E5FF] hover:text-[#00E5FF] font-mono text-[9px] tracking-[0.14em] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                >
                  <Share size={10} strokeWidth={1.75} />
                  <span>FLEX RECEIPT</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-px bg-[#1F1F1F] border border-[#1F1F1F]">
                <div className="bg-[#111111] p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                    Day Streak
                  </div>
                  <div className="mt-1.5 font-mono text-[22px] text-[#F5F5F5] tabular-nums">
                    <span className={dayStreak > 0 ? 'text-[#00E5FF]' : ''}>{dayStreak}</span>
                    <span className="text-[#555555] text-[12px] ml-1">d</span>
                  </div>
                </div>

                <div className="bg-[#111111] p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                    30D Clear Rate
                  </div>
                  <div className="mt-1.5 font-mono text-[22px] text-[#F5F5F5] tabular-nums">
                    {clearRate30d}
                    <span className="text-[#555555] text-[13px] ml-0.5">%</span>
                  </div>
                </div>

                <div className="bg-[#111111] p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                    Verified Hours
                  </div>
                  <div className="mt-1.5 font-mono text-[22px] text-[#F5F5F5] tabular-nums">
                    {formatVerifiedHours(verifiedFocusSeconds)}
                  </div>
                </div>

                <div className="bg-[#111111] p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                    Today&apos;s Tasks
                  </div>
                  <div className="mt-1.5 font-mono text-[22px] text-[#F5F5F5] tabular-nums">
                    <span
                      className={
                        todayTasksTotal > 0 && todayTasksDone === todayTasksTotal
                          ? 'text-[#00E5FF]'
                          : ''
                      }
                    >
                      {todayTasksDone}
                    </span>
                    <span className="text-[#555555] text-[15px]">/{todayTasksTotal}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Redesigned Interactive Monthly Heatmap */}
            <section className="space-y-3">
              {/* 5 Category Filter Pills */}
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                role="tablist"
                aria-label="Heatmap category filter"
              >
                {HEATMAP_FILTERS.map((filter) => {
                  const isActive = activeFilter === filter;
                  return (
                    <button
                      key={filter}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveFilter(filter)}
                      className={`shrink-0 h-6 px-2.5 rounded-full border font-mono text-[10px] tracking-[0.14em] transition-colors duration-150 cursor-pointer ${
                        isActive
                          ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/10'
                          : 'border-[#1F1F1F] text-[#888888] bg-[#111111] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {filter}
                    </button>
                  );
                })}
              </div>

              {/* Calendar Card */}
              <div className="bg-[#111111] border border-[#1F1F1F] p-4 space-y-3">
                {/* Redesigned Calendar Header with Month Nav & Progress Bar */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleShiftMonth(-1)}
                        aria-label="Previous month"
                        className="p-1 text-[#888888] hover:text-[#F5F5F5] border border-transparent hover:border-[#1F242B] rounded transition-colors duration-150 cursor-pointer"
                      >
                        <ChevronLeft size={14} strokeWidth={1.5} />
                      </button>
                      <span className="font-mono text-[11px] font-medium tracking-[0.16em] text-[#F5F5F5] uppercase min-w-[78px] text-center">
                        {heatmap.monthLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleShiftMonth(1)}
                        aria-label="Next month"
                        className="p-1 text-[#888888] hover:text-[#F5F5F5] border border-transparent hover:border-[#1F242B] rounded transition-colors duration-150 cursor-pointer"
                      >
                        <ChevronRight size={14} strokeWidth={1.5} />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.12em] tabular-nums">
                      <span className="text-[#888888]">{progressSummaryText}</span>
                      <span className="text-[#00E5FF] font-semibold">{heatmap.completionPct}%</span>
                    </div>
                  </div>

                  {/* Razor-thin 2px progress bar */}
                  <div className="h-[2px] w-full bg-[#11151A] overflow-hidden">
                    <div
                      style={{ width: `${heatmap.completionPct}%` }}
                      className="h-full bg-[#00E5FF] transition-all duration-150"
                    />
                  </div>
                </div>

                {/* Weekday Header Row */}
                <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[9px] tracking-[0.12em] text-[#555555] pt-1">
                  {WEEKDAY_HEADERS.map((label, idx) => (
                    <div key={`${label}-${idx}`}>{label}</div>
                  ))}
                </div>

                {/* Date Cell Grid (numbered 1–31, 4-tier intensity, SHF corner dot) */}
                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: heatmap.firstWeekday }).map((_, idx) => (
                    <div key={`pad-${idx}`} className="aspect-square" aria-hidden="true" />
                  ))}

                  {heatmap.days.map((day) => {
                    const isSelected = selectedYmd === day.ymd;
                    const statusLabel = formatCellStatusLabel(day.status);
                    const tooltipSummary = `${formatDetailDate(day.ymd)} · ${statusLabel}${
                      day.scheduledCount > 0 ? ` · ${day.doneCount}/${day.scheduledCount}` : ''
                    }${day.hasShift ? ' · SHF' : ''}`;

                    return (
                      <button
                        key={day.ymd}
                        type="button"
                        onClick={() => setSelectedYmd(day.ymd)}
                        title={tooltipSummary}
                        aria-label={tooltipSummary}
                        aria-pressed={isSelected}
                        className={`relative aspect-square rounded-md flex items-center justify-center font-mono text-[10px] tabular-nums transition-all duration-150 cursor-pointer ${getCellStyle(
                          day.status,
                          day.isToday,
                          day.isScheduled
                        )} ${
                          isSelected
                            ? 'outline outline-[1.5px] outline-[#00E5FF] outline-offset-[1.5px] z-10'
                            : 'hover:border-[#00E5FF]/60'
                        }`}
                      >
                        <span className="leading-none">{day.dayNumber}</span>

                        {/* Hardware Shift corner dot */}
                        {day.hasShift && (
                          <span
                            aria-hidden="true"
                            className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                              day.status === 'cleared' ? 'bg-[#080A0D]' : 'bg-[#00E5FF]'
                            }`}
                          />
                        )}

                        {/* Subtle TODAY bottom indicator dot */}
                        {day.isToday && (
                          <span
                            aria-hidden="true"
                            className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${
                              day.status === 'cleared' ? 'bg-[#080A0D]' : 'bg-[#00E5FF]'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Compact 4-Tier Legend */}
                <div className="pt-2.5 border-t border-[#1F1F1F] flex items-center flex-wrap gap-x-3.5 gap-y-1.5 font-mono text-[9px] text-[#888888]">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#00E5FF]" aria-hidden="true" />
                    <span>Cleared</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm bg-[#00E5FF]/55 border border-[#00E5FF]/60"
                      aria-hidden="true"
                    />
                    <span>High</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm bg-[#00E5FF]/20 border border-[#00E5FF]/30"
                      aria-hidden="true"
                    />
                    <span>Partial</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm bg-[#11151A] border border-[#1F242B]"
                      aria-hidden="true"
                    />
                    <span>Empty</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" aria-hidden="true" />
                    <span>SHF</span>
                  </div>
                </div>
              </div>

              {/* Integrated Daily Detail Panel */}
              <div
                key={selectedDayDetail.ymd}
                className="bg-[#11151A] border border-[#1F242B] transition-all duration-150"
              >
                <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[#1F242B]">
                  <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#F5F5F5] uppercase tabular-nums">
                    {formatDetailDate(selectedDayDetail.ymd)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border font-mono text-[9px] tracking-[0.14em] uppercase whitespace-nowrap ${getStatusPillStyle(
                      selectedDayDetail.status
                    )}`}
                  >
                    {selectedDayDetail.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 divide-x divide-[#1F242B] font-mono tabular-nums">
                  <div className="divide-y divide-[#1F242B]">
                    <div className="px-4 py-3">
                      <div className="text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                        Anchors
                      </div>
                      <div className="mt-1 text-[13px] text-[#F5F5F5]">
                        {selectedDayDetail.anchorsDone}/{selectedDayDetail.anchorsScheduled}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                        Verified Focus
                      </div>
                      <div className="mt-1 text-[13px] text-[#F5F5F5]">
                        {formatMinutesCompact(
                          Math.floor(selectedDayDetail.verifiedFocusSeconds / 60)
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#1F242B]">
                    <div className="px-4 py-3">
                      <div className="text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                        Tasks
                      </div>
                      <div className="mt-1 text-[13px] text-[#F5F5F5]">
                        {selectedDayDetail.tasksDone}/{selectedDayDetail.tasksTotal}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="text-[9px] tracking-[0.16em] text-[#555555] uppercase">
                        Hardware Shift
                      </div>
                      <div
                        className={`mt-1 text-[13px] truncate ${
                          selectedDayDetail.hasShift ||
                          (selectedDayDetail.ymd === todayDate && activeShift)
                            ? 'text-[#00E5FF]'
                            : 'text-[#888888]'
                        }`}
                      >
                        {hardwareShiftDisplay}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================= ACTIVITY SUB-TAB ================= */}
        {subTab === 'ACTIVITY' && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <span className="font-mono text-[10px] tracking-[0.2em] text-[#888888] uppercase">
                CHRONOLOGICAL LOG
              </span>
              <span className="font-mono text-[9px] tracking-[0.14em] text-[#555555] tabular-nums">
                {activityFeed.length} ENTRIES
              </span>
            </div>

            <div className="bg-[#111111] border border-[#1F1F1F] divide-y divide-[#1F1F1F]">
              {activityFeed.length === 0 ? (
                <div className="px-3.5 py-6 text-center font-mono text-[11px] text-[#555555]">
                  No verified sessions, shifts, or completions yet.
                </div>
              ) : (
                activityFeed.slice(0, 60).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`shrink-0 font-mono text-[9px] tracking-[0.14em] border px-1.5 py-0.5 ${
                          entry.isHighlight
                            ? 'border-[#00E5FF]/50 text-[#00E5FF]'
                            : 'border-[#1F1F1F] text-[#888888]'
                        }`}
                      >
                        {entry.badge}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] text-[#F5F5F5] truncate">{entry.title}</div>
                        <div className="mt-0.5 font-mono text-[9px] tracking-[0.08em] text-[#555555] tabular-nums">
                          {entry.subtitle} · {entry.dateLabel}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[10px] tabular-nums ${
                        entry.isHighlight ? 'text-[#00E5FF]' : 'text-[#888888]'
                      }`}
                    >
                      {entry.metric}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* ================= ANCHORS SUB-TAB ================= */}
        {subTab === 'ANCHORS' && (
          <>
            <section>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="font-mono text-[10px] tracking-[0.2em] text-[#888888] uppercase">
                  ANCHOR DEFINITIONS
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="h-6 px-2.5 rounded-full border border-[#1F1F1F] bg-[#111111] text-[#888888] hover:border-[#00E5FF] hover:text-[#00E5FF] font-mono text-[10px] tracking-[0.14em] flex items-center gap-1 transition-colors duration-150 cursor-pointer"
                  >
                    <Plus size={11} strokeWidth={1.75} />
                    <span>ADD</span>
                  </button>
                </div>
              </div>
              <div className="bg-[#111111] border border-[#1F1F1F] divide-y divide-[#1F1F1F]">
                {anchors.length === 0 ? (
                  <div className="px-3.5 py-4 font-mono text-[11px] text-[#555555]">
                    No anchors configured yet. Click + ADD to create one.
                  </div>
                ) : (
                  anchors.map((a) => {
                    const days = formatDaysBadge(a.days_of_week) ?? 'DAILY';
                    const category = inferAnchorCategory(a);
                    return (
                      <div
                        key={a.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] text-[#F5F5F5] truncate">{a.title}</div>
                          <div className="mt-0.5 flex items-center flex-wrap gap-x-2 gap-y-0.5 font-mono text-[9px] tracking-[0.12em] text-[#555555] tabular-nums">
                            <span>{a.period}</span>
                            <span>·</span>
                            <span>{category}</span>
                            <span>·</span>
                            <span>{days}</span>
                            {a.due_time && (
                              <>
                                <span>·</span>
                                <span>{formatTime12h(a.due_time)}</span>
                              </>
                            )}
                            {Boolean(a.is_timed && a.duration_minutes && a.duration_minutes > 0) && (
                              <>
                                <span>·</span>
                                <span>{formatMinutesCompact(a.duration_minutes!)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(a)}
                            aria-label={`Edit anchor ${a.title}`}
                            className="h-9 w-9 flex items-center justify-center text-[#555555] hover:text-[#00E5FF] transition-colors duration-150 cursor-pointer"
                          >
                            <Pencil size={14} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAnchor(a.id)}
                            aria-label={`Remove anchor ${a.title}`}
                            className="h-9 w-9 flex items-center justify-center text-[#555555] hover:text-[#F5F5F5] transition-colors duration-150 cursor-pointer"
                          >
                            <Trash2 size={14} strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <WeeklyCapacityMatrix anchors={anchors} onCommitAnchor={onCommitAnchor} />
          </>
        )}
      </div>

      <AnchorEditorModal
        open={editorOpen}
        anchor={editingAnchor}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveAnchor}
      />

      <FlexReceiptModal
        open={receiptOpen}
        data={receiptData}
        onClose={() => setReceiptOpen(false)}
      />
    </div>
  );
}
