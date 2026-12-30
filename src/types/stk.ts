export type AnchorPeriod = 'AM' | 'PM' | 'ANY';

export type AnchorCategory = 'MEDS' | 'SKIN' | 'FOCUS' | 'LIFE';

export type AnchorStatus = 'PENDING' | 'DONE' | 'SNOOZED';

export type ActiveTab = 'TODAY' | 'FOCUS' | 'STATS';

export interface Anchor {
  id: string;
  user_id: string;
  title: string;
  period: AnchorPeriod;
  is_timed: boolean;
  duration_minutes: number | null;
  due_time: string | null; // "HH:MM:SS"
  days_of_week: number[]; // 0=Sun..6=Sat
  tag: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface AnchorLog {
  id: string;
  user_id: string;
  anchor_id: string;
  log_date: string; // "YYYY-MM-DD"
  status: AnchorStatus;
  completed_at: string | null;
  snoozed_until: string | null;
  elapsed_seconds: number;
  created_at: string;
  updated_at: string;
}

export interface SlateItem {
  id: string;
  user_id: string;
  title: string;
  tag: string | null;
  duration_minutes: number | null;
  origin_date: string; // "YYYY-MM-DD"
  is_done: boolean;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
}

export interface ShiftLog {
  id: string;
  user_id: string;
  label: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  log_date: string;
  created_at: string;
}

export interface FocusSession {
  id: string;
  user_id: string;
  anchor_id: string | null;
  slate_item_id: string | null;
  title: string;
  tag: string | null;
  target_seconds: number;
  elapsed_seconds: number;
  started_at: string;
  ended_at: string | null;
  completed: boolean;
  log_date: string;
}

export interface FocusTarget {
  kind: 'anchor' | 'slate' | 'free';
  id?: string;
  title: string;
  tag: string | null;
  period?: AnchorPeriod;
  durationMinutes: number;
  isOpen?: boolean;
}

export interface ParsedCommand {
  target: 'SLATE' | 'ANCHOR';
  title: string;
  tag: string | null;
  durationMinutes: number | null;
  period: AnchorPeriod | null;
  daysOfWeek: number[] | null;
  dueTime: string | null; // "HH:MM:SS"
  isTimed: boolean;
}

export interface OverdueAnchorItem {
  anchor: Anchor;
  log: AnchorLog | undefined;
  dueAt: Date;
  overdueMs: number;
}

export interface NextAnchorInfo {
  anchor: Anchor;
  dueAt: Date;
  remainingMs: number;
  formattedTime: string;
  formattedCountdown: string;
}

export interface NewAnchorInput {
  title: string;
  period: AnchorPeriod;
  is_timed: boolean;
  duration_minutes: number | null;
  due_time: string | null;
  days_of_week: number[];
  tag: string | null;
  sort_order?: number;
}

export interface UpdateAnchorInput {
  title: string;
  period: AnchorPeriod;
  is_timed: boolean;
  duration_minutes: number | null;
  due_time: string | null;
  days_of_week: number[];
  tag: string | null;
}

export interface NewSlateInput {
  title: string;
  tag: string | null;
  duration_minutes: number | null;
  origin_date: string;
  sort_order?: number;
}
