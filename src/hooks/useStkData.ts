import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseCommandInput } from '../lib/commandParser';
import type {
  FinishFocusSessionInput,
  NewFocusSessionInput,
  StartFocusSessionInput,
  StkRepository,
  UpdateFocusProgressInput,
} from '../lib/dataStore';
import { supabase } from '../lib/supabase';
import {
  formatCountdownDuration,
  formatDateTime12h,
  getLocalDateString,
  getMonthDateRange,
  getPastDateStrings,
  msUntilNextMidnight,
  parseDueTimeOnDate,
} from '../lib/dateUtils';
import type {
  Anchor,
  AnchorLog,
  FocusSession,
  NewAnchorInput,
  NextAnchorInfo,
  OverdueAnchorItem,
  ParsedCommand,
  ShiftLog,
  SlateItem,
  UpdateAnchorInput,
} from '../types/stk';

export function useStkData(repo: StkRepository | null, userId: string | null = null) {
  const [todayDate, setTodayDate] = useState<string>(() => getLocalDateString());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [anchorLogs, setAnchorLogs] = useState<AnchorLog[]>([]);
  const [allSlateItems, setAllSlateItems] = useState<SlateItem[]>([]);
  const [shiftLogs, setShiftLogs] = useState<ShiftLog[]>([]);
  const [activeShift, setActiveShift] = useState<ShiftLog | null>(null);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [activeFocusSession, setActiveFocusSession] = useState<FocusSession | null>(null);

  const [loading, setLoading] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rangeStartRef = useRef<string | null>(null);
  const lastFocusSyncMsRef = useRef<number>(0);

  // Tick every 1 second for live CAPSO shift timer and periodic overdue/countdown evaluation
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const localToday = getLocalDateString(new Date(current));
      setTodayDate((prev) => (prev === localToday ? prev : localToday));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Proactive midnight rollover timer (hard wipe daily by log_date)
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setTodayDate(getLocalDateString());
      setNowMs(Date.now());
    }, msUntilNextMidnight());
    return () => window.clearTimeout(timeout);
  }, [todayDate]);

  const refresh = useCallback(async () => {
    if (!repo) return;
    setLoading(true);
    setError(null);
    try {
      const monthRange = getMonthDateRange();
      const recent30 = getPastDateStrings(30);
      const defaultFrom = monthRange.fromDate < recent30[0] ? monthRange.fromDate : recent30[0];
      const fromDate =
        rangeStartRef.current && rangeStartRef.current < defaultFrom
          ? rangeStartRef.current
          : defaultFrom;
      rangeStartRef.current = fromDate;
      const toDate = monthRange.toDate;

      const [fetchedAnchors, logs, slate, shifts, currentShift, sessions, currentFocus] =
        await Promise.all([
          repo.getAnchors(),
          repo.getAnchorLogsForRange(fromDate, toDate),
          repo.getSlateItems(),
          repo.getShiftLogs(fromDate),
          repo.getActiveShift(),
          repo.getFocusSessions(fromDate),
          repo.getActiveFocusSession(),
        ]);

      setAnchors(fetchedAnchors);
      setAnchorLogs(logs);
      setAllSlateItems(slate);
      setShiftLogs(shifts);
      setActiveShift(currentShift);
      setFocusSessions(sessions);
      setActiveFocusSession(currentFocus);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync STK data.';
      setError(msg);
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, [repo]);

  useEffect(() => {
    if (!repo) {
      setAnchors([]);
      setAnchorLogs([]);
      setAllSlateItems([]);
      setShiftLogs([]);
      setActiveShift(null);
      setFocusSessions([]);
      setActiveFocusSession(null);
      setHasLoadedOnce(false);
      return;
    }
    void refresh();
  }, [repo, todayDate, refresh]);

  const mergeFocusSessionRow = useCallback((row: FocusSession) => {
    setFocusSessions((prev) => {
      const idx = prev.findIndex((f) => f.id === row.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = row;
        return copy;
      }
      return [row, ...prev];
    });
  }, []);

  const syncActiveFocusSession = useCallback(async () => {
    if (!repo) return;
    const now = Date.now();
    if (now - lastFocusSyncMsRef.current < 1000) return;
    lastFocusSyncMsRef.current = now;
    try {
      const current = await repo.getActiveFocusSession();
      setActiveFocusSession(current);
      if (current) {
        mergeFocusSessionRow(current);
      }
    } catch {
      // Non-fatal fallback sync error
    }
  }, [repo, mergeFocusSessionRow]);

  // Cross-device Realtime subscription on stk_focus_sessions + visibility/focus fallback
  useEffect(() => {
    if (!repo || !userId) return;

    let fallbackPollId: number | null = null;
    const startFallbackPoll = () => {
      if (fallbackPollId !== null) return;
      fallbackPollId = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void syncActiveFocusSession();
        }
      }, 10_000);
    };
    const stopFallbackPoll = () => {
      if (fallbackPollId !== null) {
        window.clearInterval(fallbackPollId);
        fallbackPollId = null;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncActiveFocusSession();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    const channel = supabase
      ? supabase
          .channel(`stk-focus-sync-${userId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'stk_focus_sessions',
              filter: `user_id=eq.${userId}`,
            },
            (payload) => {
              if (payload.eventType === 'DELETE') {
                const deletedId = (payload.old as { id?: string } | null)?.id;
                if (!deletedId) return;
                setFocusSessions((prev) => prev.filter((f) => f.id !== deletedId));
                setActiveFocusSession((prev) => (prev?.id === deletedId ? null : prev));
                return;
              }

              const row = payload.new as FocusSession | null;
              if (!row?.id) return;
              mergeFocusSessionRow(row);
              if (row.ended_at === null) {
                setActiveFocusSession(row);
              } else {
                setActiveFocusSession((prev) => (prev?.id === row.id ? null : prev));
                if (row.completed && (row.anchor_id || row.slate_item_id)) {
                  const monthRange = getMonthDateRange();
                  const recent30 = getPastDateStrings(30);
                  const fromDate =
                    rangeStartRef.current ??
                    (monthRange.fromDate < recent30[0] ? monthRange.fromDate : recent30[0]);
                  void Promise.all([
                    repo.getAnchorLogsForRange(fromDate, monthRange.toDate),
                    repo.getSlateItems(),
                  ])
                    .then(([logs, slate]) => {
                      setAnchorLogs(logs);
                      setAllSlateItems(slate);
                    })
                    .catch(() => {
                      // Non-fatal cross-device refresh error
                    });
                }
              }
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              stopFallbackPoll();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              startFallbackPoll();
            }
          })
      : null;

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      stopFallbackPoll();
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [repo, userId, syncActiveFocusSession, mergeFocusSessionRow]);

  // Bucket minute timestamp so overdue/nextAnchor memos don't recompute wildly unnecessarily
  const evalMinuteKey = Math.floor(nowMs / 15_000);

  const todayWeekday = useMemo(() => new Date(evalMinuteKey * 15_000).getDay(), [evalMinuteKey]);

  const todayAnchors = useMemo(
    () =>
      anchors.filter(
        (a) => a.is_active && (a.days_of_week.length === 0 || a.days_of_week.includes(todayWeekday))
      ),
    [anchors, todayWeekday]
  );

  const todayLogsByAnchorId = useMemo(() => {
    const map = new Map<string, AnchorLog>();
    for (const log of anchorLogs) {
      if (log.log_date === todayDate) {
        map.set(log.anchor_id, log);
      }
    }
    return map;
  }, [anchorLogs, todayDate]);

  const amAnchors = useMemo(
    () => todayAnchors.filter((a) => a.period === 'AM'),
    [todayAnchors]
  );

  const pmAnchors = useMemo(
    () => todayAnchors.filter((a) => a.period === 'PM'),
    [todayAnchors]
  );

  const slateItems = useMemo(() => {
    return allSlateItems.filter((item) => {
      if (!item.is_done) return true;
      if (!item.completed_at) return item.origin_date === todayDate;
      return getLocalDateString(new Date(item.completed_at)) === todayDate;
    });
  }, [allSlateItems, todayDate]);

  const anyAnchors = useMemo(
    () => todayAnchors.filter((a) => a.period === 'ANY'),
    [todayAnchors]
  );

  // Overdue Hard-Stop Interstitial list
  const overdueAnchors: OverdueAnchorItem[] = useMemo(() => {
    const now = new Date(evalMinuteKey * 15_000);
    const items: OverdueAnchorItem[] = [];
    for (const anchor of todayAnchors) {
      if (!anchor.due_time) continue;
      const log = todayLogsByAnchorId.get(anchor.id);
      if (log?.status === 'DONE') continue;
      if (log?.status === 'SNOOZED' && log.snoozed_until) {
        const snoozeEnd = new Date(log.snoozed_until);
        if (snoozeEnd.getTime() > now.getTime()) {
          continue;
        }
      }
      const dueAt = parseDueTimeOnDate(anchor.due_time, now);
      if (now.getTime() >= dueAt.getTime()) {
        items.push({
          anchor,
          log,
          dueAt,
          overdueMs: now.getTime() - dueAt.getTime(),
        });
      }
    }
    return items.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  }, [todayAnchors, todayLogsByAnchorId, evalMinuteKey]);

  // Next scheduled anchor countdown badge in TopBar
  const nextAnchor: NextAnchorInfo | null = useMemo(() => {
    const now = new Date(evalMinuteKey * 15_000);
    let best: { anchor: Anchor; dueAt: Date; remainingMs: number } | null = null;

    for (const anchor of todayAnchors) {
      if (!anchor.due_time) continue;
      const log = todayLogsByAnchorId.get(anchor.id);
      if (log?.status === 'DONE') continue;

      let effectiveDue = parseDueTimeOnDate(anchor.due_time, now);
      if (log?.status === 'SNOOZED' && log.snoozed_until) {
        const snoozeEnd = new Date(log.snoozed_until);
        if (snoozeEnd.getTime() > now.getTime()) {
          effectiveDue = snoozeEnd;
        }
      }

      const remainingMs = effectiveDue.getTime() - now.getTime();
      if (remainingMs > 0) {
        if (!best || remainingMs < best.remainingMs) {
          best = { anchor, dueAt: effectiveDue, remainingMs };
        }
      }
    }

    if (!best) return null;
    return {
      anchor: best.anchor,
      dueAt: best.dueAt,
      remainingMs: best.remainingMs,
      formattedTime: formatDateTime12h(best.dueAt),
      formattedCountdown: formatCountdownDuration(best.remainingMs),
    };
  }, [todayAnchors, todayLogsByAnchorId, evalMinuteKey]);

  const activeShiftElapsedSeconds = useMemo(() => {
    if (!activeShift) return 0;
    return Math.max(0, Math.floor((nowMs - new Date(activeShift.started_at).getTime()) / 1000));
  }, [activeShift, nowMs]);

  const mergeAnchorLog = useCallback((updated: AnchorLog) => {
    setAnchorLogs((prev) => {
      const idx = prev.findIndex(
        (l) => l.anchor_id === updated.anchor_id && l.log_date === updated.log_date
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      return [...prev, updated];
    });
  }, []);

  const markAnchorDone = useCallback(
    async (anchorId: string, elapsedSeconds = 0) => {
      if (!repo) return;
      const nowIso = new Date().toISOString();
      const existing = todayLogsByAnchorId.get(anchorId);
      const optimistic: AnchorLog = {
        id: existing?.id ?? `opt-${anchorId}`,
        user_id: existing?.user_id ?? '',
        anchor_id: anchorId,
        log_date: todayDate,
        status: 'DONE',
        completed_at: nowIso,
        snoozed_until: null,
        elapsed_seconds: elapsedSeconds || existing?.elapsed_seconds || 0,
        created_at: existing?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      mergeAnchorLog(optimistic);
      try {
        const saved = await repo.upsertAnchorLog({
          anchor_id: anchorId,
          log_date: todayDate,
          status: 'DONE',
          completed_at: nowIso,
          snoozed_until: null,
          elapsed_seconds: optimistic.elapsed_seconds,
        });
        mergeAnchorLog(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to mark anchor done.');
        void refresh();
      }
    },
    [repo, todayDate, todayLogsByAnchorId, mergeAnchorLog, refresh]
  );

  const setAnchorPending = useCallback(
    async (anchorId: string) => {
      if (!repo) return;
      const existing = todayLogsByAnchorId.get(anchorId);
      const nowIso = new Date().toISOString();
      const optimistic: AnchorLog = {
        id: existing?.id ?? `opt-${anchorId}`,
        user_id: existing?.user_id ?? '',
        anchor_id: anchorId,
        log_date: todayDate,
        status: 'PENDING',
        completed_at: null,
        snoozed_until: null,
        elapsed_seconds: existing?.elapsed_seconds ?? 0,
        created_at: existing?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      mergeAnchorLog(optimistic);
      try {
        const saved = await repo.upsertAnchorLog({
          anchor_id: anchorId,
          log_date: todayDate,
          status: 'PENDING',
          completed_at: null,
          snoozed_until: null,
          elapsed_seconds: existing?.elapsed_seconds ?? 0,
        });
        mergeAnchorLog(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to undo anchor.');
        void refresh();
      }
    },
    [repo, todayDate, todayLogsByAnchorId, mergeAnchorLog, refresh]
  );

  const toggleBinaryAnchor = useCallback(
    async (anchorId: string) => {
      if (!repo) return;
      const existing = todayLogsByAnchorId.get(anchorId);
      const isDone = existing?.status === 'DONE';
      const nextStatus = isDone ? 'PENDING' : 'DONE';
      const nowIso = new Date().toISOString();

      const optimistic: AnchorLog = {
        id: existing?.id ?? `opt-${anchorId}`,
        user_id: existing?.user_id ?? '',
        anchor_id: anchorId,
        log_date: todayDate,
        status: nextStatus,
        completed_at: nextStatus === 'DONE' ? nowIso : null,
        snoozed_until: null,
        elapsed_seconds: existing?.elapsed_seconds ?? 0,
        created_at: existing?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      mergeAnchorLog(optimistic);

      try {
        const saved = await repo.upsertAnchorLog({
          anchor_id: anchorId,
          log_date: todayDate,
          status: nextStatus,
          completed_at: nextStatus === 'DONE' ? nowIso : null,
          snoozed_until: null,
          elapsed_seconds: existing?.elapsed_seconds ?? 0,
        });
        mergeAnchorLog(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update anchor.');
        void refresh();
      }
    },
    [repo, todayDate, todayLogsByAnchorId, mergeAnchorLog, refresh]
  );

  const snoozeAnchor1h = useCallback(
    async (anchorId: string) => {
      if (!repo) return;
      const existing = todayLogsByAnchorId.get(anchorId);
      const nowIso = new Date().toISOString();
      const snoozedUntilIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      const optimistic: AnchorLog = {
        id: existing?.id ?? `opt-${anchorId}`,
        user_id: existing?.user_id ?? '',
        anchor_id: anchorId,
        log_date: todayDate,
        status: 'SNOOZED',
        completed_at: null,
        snoozed_until: snoozedUntilIso,
        elapsed_seconds: existing?.elapsed_seconds ?? 0,
        created_at: existing?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      mergeAnchorLog(optimistic);

      try {
        const saved = await repo.upsertAnchorLog({
          anchor_id: anchorId,
          log_date: todayDate,
          status: 'SNOOZED',
          completed_at: null,
          snoozed_until: snoozedUntilIso,
          elapsed_seconds: existing?.elapsed_seconds ?? 0,
        });
        mergeAnchorLog(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to snooze anchor.');
        void refresh();
      }
    },
    [repo, todayDate, todayLogsByAnchorId, mergeAnchorLog, refresh]
  );

  const submitCommand = useCallback(
    async (raw: string): Promise<ParsedCommand | null> => {
      if (!repo) return null;
      const parsed = parseCommandInput(raw);
      if (!parsed.title) return null;

      try {
        if (parsed.target === 'ANCHOR') {
          const created = await repo.createAnchor({
            title: parsed.title,
            period: parsed.period ?? 'AM',
            is_timed: parsed.isTimed,
            duration_minutes: parsed.durationMinutes,
            due_time: parsed.dueTime,
            days_of_week: parsed.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
            tag: parsed.tag,
            sort_order: (anchors.length + 1) * 10,
          });
          setAnchors((prev) => [...prev, created]);
        } else {
          const created = await repo.createSlateItem({
            title: parsed.title,
            tag: parsed.tag,
            duration_minutes: parsed.durationMinutes,
            origin_date: todayDate,
            sort_order: (allSlateItems.length + 1) * 10,
          });
          setAllSlateItems((prev) => [created, ...prev]);
        }
        return parsed;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save item.');
        return null;
      }
    },
    [repo, anchors.length, allSlateItems.length, todayDate]
  );

  const toggleSlateDone = useCallback(
    async (itemId: string) => {
      if (!repo) return;
      const target = allSlateItems.find((i) => i.id === itemId);
      if (!target) return;
      const nextDone = !target.is_done;
      const nowIso = new Date().toISOString();

      setAllSlateItems((prev) =>
        prev.map((i) =>
          i.id === itemId ? { ...i, is_done: nextDone, completed_at: nextDone ? nowIso : null } : i
        )
      );

      try {
        const saved = await repo.toggleSlateItem(itemId, nextDone);
        setAllSlateItems((prev) => prev.map((i) => (i.id === itemId ? saved : i)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update task.');
        void refresh();
      }
    },
    [repo, allSlateItems, refresh]
  );

  const deleteSlate = useCallback(
    async (itemId: string): Promise<SlateItem | null> => {
      if (!repo) return null;
      const snapshot = allSlateItems.find((i) => i.id === itemId) ?? null;
      setAllSlateItems((prev) => prev.filter((i) => i.id !== itemId));
      try {
        await repo.deleteSlateItem(itemId);
        return snapshot;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete task.');
        void refresh();
        return null;
      }
    },
    [repo, allSlateItems, refresh]
  );

  const restoreSlateItem = useCallback(
    async (snapshot: SlateItem): Promise<void> => {
      if (!repo) return;
      try {
        const created = await repo.createSlateItem({
          title: snapshot.title,
          tag: snapshot.tag,
          duration_minutes: snapshot.duration_minutes,
          origin_date: snapshot.origin_date,
          sort_order: snapshot.sort_order,
        });
        const finalItem = snapshot.is_done
          ? await repo.toggleSlateItem(created.id, true)
          : created;
        setAllSlateItems((prev) => [finalItem, ...prev]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to restore task.');
        void refresh();
      }
    },
    [repo, refresh]
  );

  const createAnchor = useCallback(
    async (input: NewAnchorInput): Promise<Anchor | null> => {
      if (!repo) return null;
      try {
        const created = await repo.createAnchor({
          ...input,
          sort_order: input.sort_order ?? (anchors.length + 1) * 10,
        });
        setAnchors((prev) => [...prev, created]);
        return created;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create anchor.');
        return null;
      }
    },
    [repo, anchors.length]
  );

  const updateAnchor = useCallback(
    async (id: string, input: UpdateAnchorInput): Promise<Anchor | null> => {
      if (!repo) return null;
      const previous = anchors;
      setAnchors((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                title: input.title,
                period: input.period,
                is_timed: input.is_timed,
                duration_minutes: input.duration_minutes,
                due_time: input.due_time,
                days_of_week: input.days_of_week,
                tag: input.tag,
              }
            : a
        )
      );
      try {
        const saved = await repo.updateAnchor(id, input);
        setAnchors((prev) => prev.map((a) => (a.id === id ? saved : a)));
        return saved;
      } catch (err) {
        setAnchors(previous);
        setError(err instanceof Error ? err.message : 'Failed to update anchor.');
        void refresh();
        return null;
      }
    },
    [repo, anchors, refresh]
  );

  const deleteAnchor = useCallback(
    async (anchorId: string) => {
      if (!repo) return;
      setAnchors((prev) => prev.filter((a) => a.id !== anchorId));
      setAnchorLogs((prev) => prev.filter((l) => l.anchor_id !== anchorId));
      try {
        await repo.deleteAnchor(anchorId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete anchor.');
        void refresh();
      }
    },
    [repo, refresh]
  );

  const toggleShift = useCallback(async () => {
    if (!repo) return;
    try {
      if (activeShift) {
        const ended = await repo.endShift(activeShift.id, activeShift.started_at);
        setActiveShift(null);
        setShiftLogs((prev) => [ended, ...prev.filter((s) => s.id !== ended.id)]);
      } else {
        const started = await repo.startShift('CAPSO');
        setActiveShift(started);
        setShiftLogs((prev) => [started, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle CAPSO shift.');
    }
  }, [repo, activeShift]);

  const startFocusSession = useCallback(
    async (input: StartFocusSessionInput): Promise<FocusSession | null> => {
      if (!repo) return null;
      try {
        const saved = await repo.startFocusSession(input);
        mergeFocusSessionRow(saved);
        setActiveFocusSession(saved);
        return saved;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to start focus session.');
        return null;
      }
    },
    [repo, mergeFocusSessionRow]
  );

  const updateFocusSessionProgress = useCallback(
    async (id: string, input: UpdateFocusProgressInput): Promise<FocusSession | null> => {
      if (!repo) return null;
      try {
        const saved = await repo.updateFocusSessionProgress(id, input);
        mergeFocusSessionRow(saved);
        setActiveFocusSession((prev) =>
          saved.ended_at === null ? saved : prev?.id === saved.id ? null : prev
        );
        return saved;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to sync focus session.');
        return null;
      }
    },
    [repo, mergeFocusSessionRow]
  );

  const finishFocusSession = useCallback(
    async (id: string, input: FinishFocusSessionInput): Promise<FocusSession | null> => {
      if (!repo) return null;
      try {
        const saved = await repo.finishFocusSession(id, input);
        mergeFocusSessionRow(saved);
        setActiveFocusSession((prev) => (prev?.id === id ? null : prev));
        return saved;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to finalize focus session.');
        return null;
      }
    },
    [repo, mergeFocusSessionRow]
  );

  const logFocusSession = useCallback(
    async (input: NewFocusSessionInput) => {
      if (!repo) return;
      try {
        const saved = await repo.recordFocusSession(input);
        setFocusSessions((prev) => [saved, ...prev]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to record focus session.');
      }
    },
    [repo]
  );

  const ensureMonthLoaded = useCallback(
    (fromDate: string) => {
      if (!repo) return;
      if (rangeStartRef.current && fromDate >= rangeStartRef.current) return;
      rangeStartRef.current = fromDate;
      void refresh();
    },
    [repo, refresh]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    todayDate,
    nowMs,
    loading,
    initialLoading: !hasLoadedOnce,
    error,
    clearError,
    refresh,
    ensureMonthLoaded,
    anchors,
    todayAnchors,
    amAnchors,
    pmAnchors,
    anyAnchors,
    anchorLogs,
    todayLogsByAnchorId,
    slateItems,
    allSlateItems,
    shiftLogs,
    activeShift,
    activeShiftElapsedSeconds,
    focusSessions,
    activeFocusSession,
    overdueAnchors,
    nextAnchor,
    toggleBinaryAnchor,
    setAnchorPending,
    markAnchorDone,
    snoozeAnchor1h,
    submitCommand,
    toggleSlateDone,
    deleteSlate,
    restoreSlateItem,
    createAnchor,
    updateAnchor,
    deleteAnchor,
    toggleShift,
    startFocusSession,
    updateFocusSessionProgress,
    finishFocusSession,
    logFocusSession,
    syncActiveFocusSession,
  };
}
