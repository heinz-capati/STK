import type {
  Anchor,
  AnchorLog,
  AnchorStatus,
  FocusSession,
  NewAnchorInput,
  NewSlateInput,
  ShiftLog,
  SlateItem,
  UpdateAnchorInput,
} from '../types/stk';
import { getLocalDateString } from './dateUtils';
import { inferAnchorCategory } from './heatmapUtils';
import { supabase } from './supabase';

export interface UpsertAnchorLogInput {
  anchor_id: string;
  log_date: string;
  status: AnchorStatus;
  completed_at?: string | null;
  snoozed_until?: string | null;
  elapsed_seconds?: number;
}

export interface StartFocusSessionInput {
  anchor_id: string | null;
  slate_item_id: string | null;
  title: string;
  tag: string | null;
  target_seconds: number;
  log_date: string;
}

export interface UpdateFocusProgressInput {
  started_at?: string;
  elapsed_seconds: number;
}

export interface FinishFocusSessionInput {
  elapsed_seconds: number;
  completed: boolean;
}

export interface NewFocusSessionInput {
  anchor_id: string | null;
  slate_item_id: string | null;
  title: string;
  tag: string | null;
  target_seconds: number;
  elapsed_seconds: number;
  started_at: string;
  ended_at: string;
  completed: boolean;
  log_date: string;
}

export interface StkRepository {
  getAnchors(): Promise<Anchor[]>;
  createAnchor(input: NewAnchorInput): Promise<Anchor>;
  updateAnchor(id: string, input: UpdateAnchorInput): Promise<Anchor>;
  deleteAnchor(id: string): Promise<void>;

  getAnchorLogsForRange(fromDate: string, toDate: string): Promise<AnchorLog[]>;
  upsertAnchorLog(input: UpsertAnchorLogInput): Promise<AnchorLog>;

  getSlateItems(): Promise<SlateItem[]>;
  createSlateItem(input: NewSlateInput): Promise<SlateItem>;
  toggleSlateItem(id: string, isDone: boolean): Promise<SlateItem>;
  deleteSlateItem(id: string): Promise<void>;

  getShiftLogs(fromDate: string): Promise<ShiftLog[]>;
  getActiveShift(): Promise<ShiftLog | null>;
  startShift(label?: string): Promise<ShiftLog>;
  endShift(id: string, startedAt: string): Promise<ShiftLog>;

  getFocusSessions(fromDate: string): Promise<FocusSession[]>;
  getActiveFocusSession(): Promise<FocusSession | null>;
  startFocusSession(input: StartFocusSessionInput): Promise<FocusSession>;
  updateFocusSessionProgress(id: string, input: UpdateFocusProgressInput): Promise<FocusSession>;
  finishFocusSession(id: string, input: FinishFocusSessionInput): Promise<FocusSession>;
  recordFocusSession(input: NewFocusSessionInput): Promise<FocusSession>;
}

function ensureSupabase() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

interface PgErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

function stripMissingAnchorColumn(
  payload: Record<string, unknown>,
  error: PgErrorLike
): boolean {
  const code = error.code ?? '';
  if (code !== 'PGRST204' && code !== '42703') return false;
  const text = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  let removed = false;
  for (const col of ['window_slot', 'category'] as const) {
    if (col in payload && text.includes(col)) {
      delete payload[col];
      removed = true;
    }
  }
  return removed;
}

function applyDurationNotNullFallback(
  payload: Record<string, unknown>,
  error: PgErrorLike
): boolean {
  if (error.code !== '23502') return false;
  const text = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  if (text.includes('duration_minutes') && payload.duration_minutes === null) {
    payload.duration_minutes = 0;
    return true;
  }
  return false;
}

async function runAnchorMutation(
  execute: (payload: Record<string, unknown>) => PromiseLike<{ data: unknown; error: PgErrorLike | null }>,
  initialPayload: Record<string, unknown>
): Promise<Anchor> {
  const payload = { ...initialPayload };
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await execute(payload);
    if (!error) return data as Anchor;
    if (applyDurationNotNullFallback(payload, error)) continue;
    if (stripMissingAnchorColumn(payload, error)) continue;
    throw error;
  }
  const { data, error } = await execute(payload);
  if (error) throw error;
  return data as Anchor;
}

export function createSupabaseRepository(userId: string): StkRepository {
  return {
    async getAnchors(): Promise<Anchor[]> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_anchors')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Anchor[];
    },

    async createAnchor(input: NewAnchorInput): Promise<Anchor> {
      const client = ensureSupabase();
      const category = inferAnchorCategory(input);
      const daysOfWeek =
        input.days_of_week.length > 0 ? input.days_of_week : [0, 1, 2, 3, 4, 5, 6];
      const isTimed = Boolean(input.is_timed);
      const durationMinutes = isTimed ? (input.duration_minutes ?? 30) : null;
      const payload: Record<string, unknown> = {
        user_id: userId,
        title: input.title,
        period: input.period,
        window_slot: input.period,
        category,
        tag: input.tag ?? category.toLowerCase(),
        days_of_week: daysOfWeek,
        is_timed: isTimed,
        duration_minutes: durationMinutes,
        due_time: input.due_time,
        sort_order: input.sort_order ?? 100,
        is_active: true,
      };
      return runAnchorMutation(
        (p) => client.from('stk_anchors').insert(p).select('*').single(),
        payload
      );
    },

    async updateAnchor(id: string, input: UpdateAnchorInput): Promise<Anchor> {
      const client = ensureSupabase();
      const category = inferAnchorCategory(input);
      const daysOfWeek =
        input.days_of_week.length > 0 ? input.days_of_week : [0, 1, 2, 3, 4, 5, 6];
      const isTimed = Boolean(input.is_timed);
      const durationMinutes = isTimed ? (input.duration_minutes ?? 30) : null;
      const payload: Record<string, unknown> = {
        title: input.title,
        period: input.period,
        window_slot: input.period,
        category,
        tag: input.tag ?? category.toLowerCase(),
        days_of_week: daysOfWeek,
        is_timed: isTimed,
        duration_minutes: durationMinutes,
        due_time: input.due_time,
      };
      return runAnchorMutation(
        (p) =>
          client.from('stk_anchors').update(p).eq('id', id).eq('user_id', userId).select('*').single(),
        payload
      );
    },

    async deleteAnchor(id: string): Promise<void> {
      const client = ensureSupabase();
      const { error } = await client
        .from('stk_anchors')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw error;
    },

    async getAnchorLogsForRange(fromDate: string, toDate: string): Promise<AnchorLog[]> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_anchor_logs')
        .select('*')
        .eq('user_id', userId)
        .gte('log_date', fromDate)
        .lte('log_date', toDate);
      if (error) throw error;
      return (data ?? []) as AnchorLog[];
    },

    async upsertAnchorLog(input: UpsertAnchorLogInput): Promise<AnchorLog> {
      const client = ensureSupabase();
      const now = new Date().toISOString();
      const { data, error } = await client
        .from('stk_anchor_logs')
        .upsert(
          {
            user_id: userId,
            anchor_id: input.anchor_id,
            log_date: input.log_date,
            status: input.status,
            completed_at: input.completed_at ?? null,
            snoozed_until: input.snoozed_until ?? null,
            elapsed_seconds: input.elapsed_seconds ?? 0,
            updated_at: now,
          },
          { onConflict: 'user_id,anchor_id,log_date' }
        )
        .select('*')
        .single();
      if (error) throw error;
      return data as AnchorLog;
    },

    async getSlateItems(): Promise<SlateItem[]> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_slate_items')
        .select('*')
        .eq('user_id', userId)
        .order('is_done', { ascending: true })
        .order('origin_date', { ascending: true })
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as SlateItem[];
    },

    async createSlateItem(input: NewSlateInput): Promise<SlateItem> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_slate_items')
        .insert({
          user_id: userId,
          title: input.title,
          tag: input.tag,
          duration_minutes: input.duration_minutes,
          origin_date: input.origin_date,
          is_done: false,
          sort_order: input.sort_order ?? 100,
        })
        .select('*')
        .single();
      if (error) throw error;
      return data as SlateItem;
    },

    async toggleSlateItem(id: string, isDone: boolean): Promise<SlateItem> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_slate_items')
        .update({
          is_done: isDone,
          completed_at: isDone ? new Date().toISOString() : null,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return data as SlateItem;
    },

    async deleteSlateItem(id: string): Promise<void> {
      const client = ensureSupabase();
      const { error } = await client
        .from('stk_slate_items')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw error;
    },

    async getShiftLogs(fromDate: string): Promise<ShiftLog[]> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_shift_logs')
        .select('*')
        .eq('user_id', userId)
        .gte('log_date', fromDate)
        .order('started_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ShiftLog[];
    },

    async getActiveShift(): Promise<ShiftLog | null> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_shift_logs')
        .select('*')
        .eq('user_id', userId)
        .is('ended_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as ShiftLog | null) ?? null;
    },

    async startShift(label = 'CAPSO'): Promise<ShiftLog> {
      const client = ensureSupabase();
      const now = new Date();
      const { data, error } = await client
        .from('stk_shift_logs')
        .insert({
          user_id: userId,
          label,
          started_at: now.toISOString(),
          log_date: getLocalDateString(now),
        })
        .select('*')
        .single();
      if (error) throw error;
      return data as ShiftLog;
    },

    async endShift(id: string, startedAt: string): Promise<ShiftLog> {
      const client = ensureSupabase();
      const ended = new Date();
      const durationSeconds = Math.max(
        1,
        Math.round((ended.getTime() - new Date(startedAt).getTime()) / 1000)
      );
      const { data, error } = await client
        .from('stk_shift_logs')
        .update({
          ended_at: ended.toISOString(),
          duration_seconds: durationSeconds,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return data as ShiftLog;
    },

    async getFocusSessions(fromDate: string): Promise<FocusSession[]> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_focus_sessions')
        .select('*')
        .eq('user_id', userId)
        .gte('log_date', fromDate)
        .order('started_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as FocusSession[];
    },

    async getActiveFocusSession(): Promise<FocusSession | null> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_focus_sessions')
        .select('*')
        .eq('user_id', userId)
        .is('ended_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as FocusSession | null) ?? null;
    },

    async startFocusSession(input: StartFocusSessionInput): Promise<FocusSession> {
      const client = ensureSupabase();
      // Omit started_at so Postgres assigns authoritative server default now()
      const { data, error } = await client
        .from('stk_focus_sessions')
        .insert({
          user_id: userId,
          anchor_id: input.anchor_id,
          slate_item_id: input.slate_item_id,
          title: input.title,
          tag: input.tag,
          target_seconds: input.target_seconds,
          elapsed_seconds: 0,
          completed: false,
          log_date: input.log_date,
        })
        .select('*')
        .single();
      if (error) throw error;
      return data as FocusSession;
    },

    async updateFocusSessionProgress(
      id: string,
      input: UpdateFocusProgressInput
    ): Promise<FocusSession> {
      const client = ensureSupabase();
      const patch: Record<string, unknown> = {
        elapsed_seconds: input.elapsed_seconds,
      };
      if (input.started_at !== undefined) {
        patch.started_at = input.started_at;
      }
      const { data, error } = await client
        .from('stk_focus_sessions')
        .update(patch)
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return data as FocusSession;
    },

    async finishFocusSession(id: string, input: FinishFocusSessionInput): Promise<FocusSession> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_focus_sessions')
        .update({
          elapsed_seconds: input.elapsed_seconds,
          ended_at: new Date().toISOString(),
          completed: input.completed,
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return data as FocusSession;
    },

    async recordFocusSession(input: NewFocusSessionInput): Promise<FocusSession> {
      const client = ensureSupabase();
      const { data, error } = await client
        .from('stk_focus_sessions')
        .insert({
          user_id: userId,
          anchor_id: input.anchor_id,
          slate_item_id: input.slate_item_id,
          title: input.title,
          tag: input.tag,
          target_seconds: input.target_seconds,
          elapsed_seconds: input.elapsed_seconds,
          started_at: input.started_at,
          ended_at: input.ended_at,
          completed: input.completed,
          log_date: input.log_date,
        })
        .select('*')
        .single();
      if (error) throw error;
      return data as FocusSession;
    },
  };
}
