import type { FocusSession, ShiftLog } from '../types/stk';
import type { MonthlyHeatmapData } from './heatmapUtils';

export interface FlexReceiptData {
  yearMonth: string; // e.g. "2026-12"
  monthLabel: string; // e.g. "DEC 2026"
  dayStreak: number;
  clearRate30d: number;
  verifiedFocusSeconds: number;
  shiftTotalSeconds: number;
  shiftCount: number;
  heatmap: MonthlyHeatmapData;
}

export interface GeneratedReceipt {
  dataUrl: string;
  blob: Blob;
  filename: string;
}

export function buildReceiptFilename(yearMonth: string): string {
  return `stk-receipt-${yearMonth}.png`;
}

/**
 * Formats verified focus seconds as e.g. "0h", "45m", "1h 00m", "42h 15m".
 * Matches STATS -> OVERVIEW "0h" readout when zero.
 */
export function formatReceiptDuration(totalSeconds: number): string {
  const minsTotal = Math.max(0, Math.floor(totalSeconds / 60));
  if (minsTotal === 0) return '0h';
  if (minsTotal < 60) return `${minsTotal}m`;
  const hours = Math.floor(minsTotal / 60);
  const mins = minsTotal % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Formats CAPSO shift summary as e.g. "40h · 4 SHF", "2.5h · 1 SHF", "0h · 0 SHF".
 */
export function formatCapsoShifts(totalSeconds: number, shiftCount: number): string {
  const hours = Math.max(0, totalSeconds) / 3600;
  const rounded = Math.round(hours * 10) / 10;
  const hoursLabel =
    hours === 0 ? '0h' : Number.isInteger(rounded) ? `${rounded}h` : `${rounded.toFixed(1)}h`;
  return `${hoursLabel} · ${shiftCount} SHF`;
}

/**
 * Sums verified (completed === true) focus session seconds for the target YYYY-MM month.
 */
export function computeMonthVerifiedFocusSeconds(
  focusSessions: FocusSession[],
  yearMonth: string
): number {
  return focusSessions
    .filter((f) => f.completed && f.log_date.startsWith(yearMonth))
    .reduce((sum, f) => sum + Math.max(0, f.elapsed_seconds), 0);
}

/**
 * Computes total logged shift seconds and session count for the target YYYY-MM month,
 * including live elapsed time if an active shift started in that month.
 */
export function computeMonthShiftStats(params: {
  shiftLogs: ShiftLog[];
  yearMonth: string;
  activeShift: ShiftLog | null;
  activeShiftElapsedSeconds: number;
}): { totalSeconds: number; count: number } {
  const { shiftLogs, yearMonth, activeShift, activeShiftElapsedSeconds } = params;
  const monthShifts = shiftLogs.filter((s) => s.log_date.startsWith(yearMonth));

  let totalSeconds = 0;
  for (const s of monthShifts) {
    if (s.ended_at && (s.duration_seconds ?? 0) > 0) {
      totalSeconds += s.duration_seconds ?? 0;
    } else if (!s.ended_at && activeShift?.id === s.id) {
      totalSeconds += Math.max(0, activeShiftElapsedSeconds);
    }
  }

  return {
    totalSeconds,
    count: monthShifts.length,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws the crisp bold geometric white "STK" + sharp Electric Cyan checkmark wordmark
 * directly on canvas (no external images or SVG taint issues).
 */
function drawStkWordmark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  const s = height / 30;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'butt';

  // S
  ctx.strokeStyle = '#F5F5F5';
  ctx.lineWidth = 5.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(34, 5.5);
  ctx.lineTo(13, 5.5);
  ctx.bezierCurveTo(8.6, 5.5, 5.8, 7.5, 5.8, 10.3);
  ctx.bezierCurveTo(5.8, 13.1, 8.4, 14.9, 12.8, 14.9);
  ctx.lineTo(25.2, 14.9);
  ctx.bezierCurveTo(29.8, 14.9, 32.8, 16.8, 32.8, 19.7);
  ctx.bezierCurveTo(32.8, 22.6, 29.8, 24.5, 25.2, 24.5);
  ctx.lineTo(5.5, 24.5);
  ctx.stroke();

  // T
  ctx.beginPath();
  ctx.moveTo(39, 5.5);
  ctx.lineTo(71, 5.5);
  ctx.moveTo(55, 5.5);
  ctx.lineTo(55, 27);
  ctx.stroke();

  // K
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(78, 3);
  ctx.lineTo(78, 27);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(99, 4.5);
  ctx.lineTo(81.5, 15);
  ctx.lineTo(100, 25.5);
  ctx.stroke();

  // Electric Cyan sharp checkmark
  ctx.strokeStyle = '#00E5FF';
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(107.5, 15.8);
  ctx.lineTo(116, 24.2);
  ctx.lineTo(133.5, 6.2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders a crisp 3x high-resolution 4:5 vertical Obsidian receipt PNG using HTML5 Canvas.
 */
export async function generateFlexReceiptPng(data: FlexReceiptData): Promise<GeneratedReceipt> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system monospace font
    }
  }

  const width = 450;
  const height = 620;
  const pixelRatio = 3;
  const canvas = document.createElement('canvas');
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }

  ctx.scale(pixelRatio, pixelRatio);

  const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const padX = 28;
  const innerW = width - padX * 2;

  // Outer Obsidian canvas background
  ctx.fillStyle = '#080A0D';
  ctx.fillRect(0, 0, width, height);

  // Inner receipt surface card with hairline border
  drawRoundedRect(ctx, 14, 14, width - 28, height - 28, 6);
  ctx.fillStyle = '#0A0A0A';
  ctx.fill();
  ctx.strokeStyle = '#1F242B';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header: STK logo + Month/Year
  drawStkWordmark(ctx, padX + 4, 42, 22);
  ctx.fillStyle = '#888888';
  ctx.font = `500 11px ${monoFont}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.monthLabel.toUpperCase(), width - padX - 4, 53);

  // Hairline divider
  ctx.strokeStyle = '#1F242B';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 86);
  ctx.lineTo(width - padX, 86);
  ctx.stroke();

  // Section micro-label
  ctx.textAlign = 'left';
  ctx.fillStyle = '#666666';
  ctx.font = `500 9px ${monoFont}`;
  ctx.fillText('DISCIPLINE RECEIPT · VERIFIED TELEMETRY', padX, 108);

  // 2x2 Primary Stats Grid (#11151A with #1F242B dividers)
  const gridX = padX;
  const gridY = 124;
  const gridW = innerW;
  const gridH = 148;
  const halfW = gridW / 2;
  const halfH = gridH / 2;

  ctx.fillStyle = '#11151A';
  ctx.fillRect(gridX, gridY, gridW, gridH);
  ctx.strokeStyle = '#1F242B';
  ctx.lineWidth = 1;
  ctx.strokeRect(gridX, gridY, gridW, gridH);
  ctx.beginPath();
  ctx.moveTo(gridX + halfW, gridY);
  ctx.lineTo(gridX + halfW, gridY + gridH);
  ctx.moveTo(gridX, gridY + halfH);
  ctx.lineTo(gridX + gridW, gridY + halfH);
  ctx.stroke();

  const stats: { label: string; value: string; cx: number; cy: number; cyan: boolean }[] = [
    {
      label: 'DAY STREAK',
      value: `${data.dayStreak} ${data.dayStreak === 1 ? 'DAY' : 'DAYS'}`,
      cx: gridX + 16,
      cy: gridY + 26,
      cyan: data.dayStreak > 0,
    },
    {
      label: '30D CLEAR RATE',
      value: `${data.clearRate30d}%`,
      cx: gridX + halfW + 16,
      cy: gridY + 26,
      cyan: false,
    },
    {
      label: 'VERIFIED HOURS',
      value: formatReceiptDuration(data.verifiedFocusSeconds),
      cx: gridX + 16,
      cy: gridY + halfH + 26,
      cyan: false,
    },
    {
      label: 'CAPSO SHIFTS',
      value: formatCapsoShifts(data.shiftTotalSeconds, data.shiftCount),
      cx: gridX + halfW + 16,
      cy: gridY + halfH + 26,
      cyan: data.shiftCount > 0,
    },
  ];

  for (const stat of stats) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#666666';
    ctx.font = `500 9px ${monoFont}`;
    ctx.fillText(stat.label, stat.cx, stat.cy);

    ctx.fillStyle = stat.cyan ? '#00E5FF' : '#F5F5F5';
    ctx.font = `600 18px ${monoFont}`;
    ctx.fillText(stat.value, stat.cx, stat.cy + 26);
  }

  // Mini Monthly Heatmap Snapshot
  const hmHeaderY = 304;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#888888';
  ctx.font = `500 9px ${monoFont}`;
  ctx.fillText(`EXECUTION MATRIX · ${data.monthLabel}`, padX, hmHeaderY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#00E5FF';
  ctx.font = `600 9px ${monoFont}`;
  ctx.fillText(
    `${data.heatmap.clearedCount}/${data.heatmap.activeDaysCount} ACTIVE · ${data.heatmap.completionPct}%`,
    width - padX,
    hmHeaderY
  );

  // 2px cyan progress bar under matrix header
  const barY = hmHeaderY + 12;
  ctx.fillStyle = '#11151A';
  ctx.fillRect(padX, barY, innerW, 2);
  ctx.fillStyle = '#00E5FF';
  ctx.fillRect(padX, barY, (innerW * Math.min(100, Math.max(0, data.heatmap.completionPct))) / 100, 2);

  // Matrix card box (centered 7-column Sunday-first grid with generous breathing room above footer)
  const boxY = barY + 14;
  const cols = 7;
  const cellGap = 8;
  const cellSize = 30;
  const matrixW = cols * cellSize + (cols - 1) * cellGap;
  const matrixStartX = Math.round((width - matrixW) / 2);

  const totalSlots = data.heatmap.firstWeekday + data.heatmap.days.length;
  const rows = Math.ceil(totalSlots / 7);
  const matrixH = rows * cellSize + (rows - 1) * cellGap;
  const weekdayHeaderH = 18;
  const boxPadTop = 14;
  const boxPadBottom = 16;
  const boxH = boxPadTop + weekdayHeaderH + matrixH + boxPadBottom;

  // Background frame for heatmap
  drawRoundedRect(ctx, padX, boxY, innerW, boxH, 4);
  ctx.fillStyle = '#11151A';
  ctx.fill();
  ctx.strokeStyle = '#1F242B';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Weekday headers (Sunday-first: S M T W T F S)
  const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#555555';
  ctx.font = `500 8px ${monoFont}`;
  for (let c = 0; c < 7; c++) {
    ctx.fillText(weekdays[c], matrixStartX + c * (cellSize + cellGap) + cellSize / 2, boxY + boxPadTop + 5);
  }

  const matrixStartY = boxY + boxPadTop + weekdayHeaderH;
  data.heatmap.days.forEach((day, idx) => {
    const slot = data.heatmap.firstWeekday + idx;
    const col = slot % 7;
    const row = Math.floor(slot / 7);
    const cx = matrixStartX + col * (cellSize + cellGap);
    const cy = matrixStartY + row * (cellSize + cellGap);

    let fill = '#161B22';
    let stroke = '#1F242B';
    if (day.status === 'cleared') {
      fill = '#00E5FF';
      stroke = '#00E5FF';
    } else if (day.status === 'partial-high') {
      fill = 'rgba(0, 229, 255, 0.55)';
      stroke = 'rgba(0, 229, 255, 0.65)';
    } else if (day.status === 'partial-low') {
      fill = 'rgba(0, 229, 255, 0.22)';
      stroke = 'rgba(0, 229, 255, 0.35)';
    } else if (day.status === 'in-progress') {
      fill = '#11151A';
      stroke = 'rgba(0, 229, 255, 0.55)';
    } else if (day.status === 'future' || day.status === 'no-data' || day.status === 'unscheduled') {
      fill = '#0D1014';
      stroke = '#191D24';
    }

    drawRoundedRect(ctx, cx, cy, cellSize, cellSize, 4);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Hardware Shift tiny centered dot
    if (day.hasShift) {
      ctx.beginPath();
      ctx.arc(cx + cellSize / 2, cy + cellSize / 2, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = day.status === 'cleared' ? '#080A0D' : '#00E5FF';
      ctx.fill();
    }
  });

  // Legend row cleanly positioned between matrix card and footer
  const legendY = boxY + boxH + 18;
  const legendItems = [
    { label: 'CLEARED', color: '#00E5FF', isDot: false },
    { label: 'HIGH', color: 'rgba(0,229,255,0.55)', isDot: false },
    { label: 'PARTIAL', color: 'rgba(0,229,255,0.22)', isDot: false },
    { label: 'SHF', color: '#00E5FF', isDot: true },
  ];
  let lx = padX;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `500 8px ${monoFont}`;
  for (const item of legendItems) {
    if (item.isDot) {
      ctx.beginPath();
      ctx.arc(lx + 4, legendY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.fill();
    } else {
      drawRoundedRect(ctx, lx, legendY - 4, 8, 8, 2);
      ctx.fillStyle = item.color;
      ctx.fill();
    }
    ctx.fillStyle = '#666666';
    ctx.fillText(item.label, lx + 13, legendY + 0.5);
    lx += item.label.length * 5.6 + 26;
  }

  // Footer divider + stamp (anchored clearly below legend)
  const footerLineY = Math.max(height - 54, legendY + 20);
  ctx.strokeStyle = '#1F242B';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(width - padX, footerLineY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#555555';
  ctx.font = `500 9px ${monoFont}`;
  ctx.fillText('VERIFIED EXECUTION · STK // HEINZ OS', width / 2, footerLineY + 22);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Failed to encode PNG blob.'));
    }, 'image/png');
  });

  return {
    dataUrl,
    blob,
    filename: buildReceiptFilename(data.yearMonth),
  };
}
