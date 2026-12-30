import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONFIRM_WINDOW_SECONDS,
  evaluateFocusTiming,
  type ActiveFocusRecord,
  type FocusPhase,
} from '../lib/focusAntiCheat';
import type { Anchor, FocusSession, FocusTarget } from '../types/stk';

const DEFAULT_FREE_MINUTES = 30;
const STORAGE_KEY = 'stk_active_focus_v1';

export interface FocusSessionStartResult {
  id: string;
  started_at: string;
}

export interface FocusTimerCallbacks {
  onStartSession: (target: FocusTarget, targetSeconds: number) => Promise<FocusSessionStartResult | null>;
  onPauseSession: (sessionId: string, elapsedSeconds: number) => Promise<void>;
  onResumeSession: (sessionId: string, startedAtIso: string) => Promise<void>;
  onFinishAndLogSession: (payload: {
    sessionId: string | null;
    target: FocusTarget;
    targetSeconds: number;
    elapsedSeconds: number;
    startedAt: string;
  }) => Promise<void>;
  onConfirmSession: (payload: {
    sessionId: string | null;
    target: FocusTarget;
    targetSeconds: number;
    elapsedSeconds: number;
    startedAt: string;
  }) => Promise<void>;
  onExpireSession: (payload: {
    sessionId: string | null;
    target: FocusTarget;
    targetSeconds: number;
    elapsedSeconds: number;
    startedAt: string;
  }) => Promise<void>;
}

export interface FocusSyncOptions {
  serverActiveSession: FocusSession | null;
  hasLoadedServer: boolean;
  anchors: Anchor[];
}

function readStoredRecord(): ActiveFocusRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveFocusRecord;
    if (
      !parsed ||
      !parsed.startedAtIso ||
      !parsed.target ||
      typeof parsed.targetSeconds !== 'number' ||
      parsed.targetSeconds < 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredRecord(record: ActiveFocusRecord | null): void {
  try {
    if (record) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

const DEFAULT_TARGET: FocusTarget = {
  kind: 'free',
  title: 'FREE FOCUS',
  tag: null,
  durationMinutes: DEFAULT_FREE_MINUTES,
  isOpen: false,
};

function buildTargetFromServerSession(row: FocusSession, anchors: Anchor[]): FocusTarget {
  const isOpen = row.target_seconds === 0;
  const durationMinutes = isOpen ? 0 : Math.max(1, Math.round(row.target_seconds / 60));
  if (row.anchor_id) {
    const matched = anchors.find((a) => a.id === row.anchor_id);
    return {
      kind: 'anchor',
      id: row.anchor_id,
      title: row.title,
      tag: row.tag,
      period: matched?.period,
      durationMinutes,
      isOpen: false,
    };
  }
  if (row.slate_item_id) {
    return {
      kind: 'slate',
      id: row.slate_item_id,
      title: row.title,
      tag: row.tag,
      durationMinutes,
      isOpen: false,
    };
  }
  return {
    kind: 'free',
    title: row.title || 'FREE FOCUS',
    tag: row.tag,
    durationMinutes,
    isOpen,
  };
}

export function useFocusTimer(
  callbacks: FocusTimerCallbacks,
  syncOptions?: FocusSyncOptions
) {
  const initialRecord = readStoredRecord();

  const [activeTarget, setActiveTarget] = useState<FocusTarget>(
    initialRecord?.target ?? DEFAULT_TARGET
  );
  const [targetSeconds, setTargetSeconds] = useState<number>(
    initialRecord?.targetSeconds ?? DEFAULT_FREE_MINUTES * 60
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!initialRecord) return DEFAULT_FREE_MINUTES * 60;
    return evaluateFocusTiming(initialRecord, Date.now()).remainingSeconds;
  });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    if (!initialRecord) return 0;
    return evaluateFocusTiming(initialRecord, Date.now()).elapsedSeconds;
  });
  const [recordedSeconds, setRecordedSeconds] = useState<number>(0);
  const [phase, setPhase] = useState<FocusPhase>(() => {
    if (!initialRecord) return 'IDLE';
    return evaluateFocusTiming(initialRecord, Date.now()).phase;
  });
  const [isServerSynced, setIsServerSynced] = useState<boolean>(
    Boolean(initialRecord?.sessionId)
  );
  const [confirmRemainingSeconds, setConfirmRemainingSeconds] = useState<number>(() => {
    if (!initialRecord) return CONFIRM_WINDOW_SECONDS;
    return evaluateFocusTiming(initialRecord, Date.now()).confirmRemainingSeconds;
  });

  const recordRef = useRef<ActiveFocusRecord | null>(initialRecord);
  const expiringRef = useRef(false);
  const pendingStartRef = useRef(false);
  const phaseRef = useRef<FocusPhase>(phase);
  phaseRef.current = phase;
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const expireRecord = useCallback((rec: ActiveFocusRecord) => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    recordRef.current = null;
    writeStoredRecord(null);
    setIsServerSynced(false);
    setPhase('UNVERIFIED');
    setRemainingSeconds(rec.targetSeconds);
    setElapsedSeconds(0);
    setConfirmRemainingSeconds(0);

    void callbacksRef.current
      .onExpireSession({
        sessionId: rec.sessionId,
        target: rec.target,
        targetSeconds: rec.targetSeconds,
        elapsedSeconds: rec.targetSeconds,
        startedAt: rec.startedAtIso,
      })
      .finally(() => {
        expiringRef.current = false;
      });
  }, []);

  // Poll persisted server-timestamped record to keep countdown/stopwatch & 5-min expiry accurate
  useEffect(() => {
    const sync = () => {
      const rec = recordRef.current;
      if (!rec) return;
      const evaluated = evaluateFocusTiming(rec, Date.now());
      if (evaluated.isExpired) {
        expireRecord(rec);
        return;
      }
      setPhase(evaluated.phase);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
      setConfirmRemainingSeconds(evaluated.confirmRemainingSeconds);
      setIsServerSynced(Boolean(rec.sessionId));
    };

    sync();
    const id = window.setInterval(sync, 250);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [expireRecord]);

  // Reconcile local focus state with authoritative server active session (cross-device sync)
  const serverSession = syncOptions?.serverActiveSession ?? null;
  const hasLoadedServer = syncOptions?.hasLoadedServer ?? false;
  const anchors = syncOptions?.anchors ?? [];
  const anchorsRef = useRef(anchors);
  anchorsRef.current = anchors;

  useEffect(() => {
    if (!hasLoadedServer) return;
    if (pendingStartRef.current) return;

    if (serverSession) {
      const isPaused = serverSession.elapsed_seconds > 0;
      const local = recordRef.current;

      const localPausedSecs =
        local?.pausedAtMs !== null
          ? (local?.pausedElapsedSeconds ?? 0)
          : 0;
      const alreadyMatching =
        local &&
        local.sessionId === serverSession.id &&
        local.startedAtIso === serverSession.started_at &&
        local.targetSeconds === serverSession.target_seconds &&
        (local.pausedAtMs !== null) === isPaused &&
        (!isPaused || localPausedSecs === serverSession.elapsed_seconds);

      if (alreadyMatching) return;

      const target = buildTargetFromServerSession(serverSession, anchorsRef.current);
      const nowMs = Date.now();
      const hydrated: ActiveFocusRecord = {
        sessionId: serverSession.id,
        target,
        startedAtIso: serverSession.started_at,
        targetSeconds: serverSession.target_seconds,
        pausedTotalMs: 0,
        pausedAtMs: isPaused ? nowMs : null,
        pausedElapsedSeconds: isPaused ? serverSession.elapsed_seconds : null,
      };

      const evaluated = evaluateFocusTiming(hydrated, nowMs);
      if (evaluated.isExpired) {
        expireRecord(hydrated);
        return;
      }

      recordRef.current = hydrated;
      writeStoredRecord(hydrated);
      setActiveTarget(target);
      setTargetSeconds(serverSession.target_seconds);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
      setRecordedSeconds(0);
      setConfirmRemainingSeconds(evaluated.confirmRemainingSeconds);
      setIsServerSynced(true);
      setPhase(evaluated.phase);
      return;
    }

    // Server has no active session — if local still holds a synced session, clear it
    const local = recordRef.current;
    if (local && local.sessionId && phaseRef.current !== 'CONFIRMED') {
      recordRef.current = null;
      writeStoredRecord(null);
      setIsServerSynced(false);
      setPhase('IDLE');
      setRemainingSeconds(local.targetSeconds);
      setElapsedSeconds(0);
      setRecordedSeconds(0);
      setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
    }
  }, [hasLoadedServer, serverSession, expireRecord]);

  const startNewSession = useCallback(async (target: FocusTarget, secs: number) => {
    const isOpen = Boolean(target.isOpen) || secs === 0;
    const normalizedSecs = isOpen ? 0 : Math.max(60, secs);
    const fallbackStartIso = new Date().toISOString();
    const record: ActiveFocusRecord = {
      sessionId: null,
      target: isOpen ? { ...target, isOpen: true, durationMinutes: 0 } : { ...target, isOpen: false },
      startedAtIso: fallbackStartIso,
      targetSeconds: normalizedSecs,
      pausedTotalMs: 0,
      pausedAtMs: null,
      pausedElapsedSeconds: null,
    };

    pendingStartRef.current = true;
    recordRef.current = record;
    writeStoredRecord(record);
    setActiveTarget(record.target);
    setTargetSeconds(normalizedSecs);
    setRemainingSeconds(normalizedSecs);
    setElapsedSeconds(0);
    setRecordedSeconds(0);
    setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
    setIsServerSynced(false);
    setPhase('RUNNING');

    try {
      const created = await callbacksRef.current.onStartSession(record.target, normalizedSecs);
      // Upgrade startedAtIso to authoritative server timestamp if still on this session
      if (created && recordRef.current === record) {
        const upgraded: ActiveFocusRecord = {
          ...record,
          sessionId: created.id,
          startedAtIso: created.started_at,
        };
        recordRef.current = upgraded;
        writeStoredRecord(upgraded);
        setIsServerSynced(true);
      }
    } finally {
      pendingStartRef.current = false;
    }
  }, []);

  const loadTarget = useCallback(
    (target: FocusTarget, autoStart = true) => {
      const isOpen = Boolean(target.isOpen);
      const secs = isOpen ? 0 : Math.max(60, Math.round(target.durationMinutes * 60));
      const normalizedTarget: FocusTarget = isOpen
        ? { ...target, isOpen: true, durationMinutes: 0 }
        : { ...target, isOpen: false };
      if (autoStart) {
        void startNewSession(normalizedTarget, secs);
      } else {
        recordRef.current = null;
        writeStoredRecord(null);
        setActiveTarget(normalizedTarget);
        setTargetSeconds(secs);
        setRemainingSeconds(secs);
        setElapsedSeconds(0);
        setRecordedSeconds(0);
        setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
        setIsServerSynced(false);
        setPhase('IDLE');
      }
    },
    [startNewSession]
  );

  const startQuickPreset = useCallback(
    (minutes: number) => {
      const clamped = Math.max(1, Math.min(720, Math.round(minutes)));
      loadTarget(
        {
          kind: 'free',
          title: 'FREE FOCUS',
          tag: null,
          durationMinutes: clamped,
          isOpen: false,
        },
        false
      );
    },
    [loadTarget]
  );

  const selectOpenMode = useCallback(() => {
    loadTarget(
      {
        kind: 'free',
        title: 'FREE FOCUS',
        tag: null,
        durationMinutes: 0,
        isOpen: true,
      },
      false
    );
  }, [loadTarget]);

  const toggleRunning = useCallback(() => {
    const rec = recordRef.current;

    // Starting fresh from IDLE, CONFIRMED, or UNVERIFIED
    if (!rec || phase === 'IDLE' || phase === 'CONFIRMED' || phase === 'UNVERIFIED') {
      void startNewSession(activeTarget, targetSeconds);
      return;
    }

    // Never allow pause/restart tampering once awaiting confirmation
    if (phase === 'AWAITING_CONFIRM') {
      return;
    }

    const nowMs = Date.now();
    const evaluatedBefore = evaluateFocusTiming(rec, nowMs);

    if (rec.pausedAtMs === null) {
      // Pausing: encode exact frozen elapsed seconds in stk_focus_sessions.elapsed_seconds
      const isOpen = rec.targetSeconds === 0 || Boolean(rec.target.isOpen);
      const frozenElapsed = Math.max(
        1,
        isOpen
          ? evaluatedBefore.elapsedSeconds
          : Math.min(rec.targetSeconds - 1, evaluatedBefore.elapsedSeconds)
      );
      const paused: ActiveFocusRecord = {
        ...rec,
        pausedAtMs: nowMs,
        pausedElapsedSeconds: frozenElapsed,
      };
      recordRef.current = paused;
      writeStoredRecord(paused);
      const evaluated = evaluateFocusTiming(paused, nowMs);
      setPhase(evaluated.phase);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
      if (paused.sessionId) {
        void callbacksRef.current.onPauseSession(paused.sessionId, frozenElapsed);
      }
    } else {
      // Resuming: shift server started_at = now - frozenElapsed and clear elapsed_seconds = 0
      const frozenElapsed = rec.pausedElapsedSeconds ?? evaluatedBefore.elapsedSeconds;
      const newStartedAtIso = new Date(nowMs - frozenElapsed * 1000).toISOString();
      const resumed: ActiveFocusRecord = {
        ...rec,
        startedAtIso: newStartedAtIso,
        pausedTotalMs: 0,
        pausedAtMs: null,
        pausedElapsedSeconds: null,
      };
      recordRef.current = resumed;
      writeStoredRecord(resumed);
      const evaluated = evaluateFocusTiming(resumed, nowMs);
      setPhase(evaluated.phase);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
      if (resumed.sessionId) {
        void callbacksRef.current.onResumeSession(resumed.sessionId, newStartedAtIso);
      }
    }
  }, [phase, activeTarget, targetSeconds, startNewSession]);

  /**
   * Anti-cheat confirmation: strictly requires server-timestamped elapsed >= target
   * AND still inside the 5-minute grace window after 00:00.
   */
  const confirmDone = useCallback(async () => {
    const rec = recordRef.current;
    if (!rec) return;

    const evaluated = evaluateFocusTiming(rec, Date.now());
    if (evaluated.isExpired) {
      expireRecord(rec);
      return;
    }
    if (!evaluated.canConfirm) {
      return;
    }

    recordRef.current = null;
    writeStoredRecord(null);
    setRecordedSeconds(rec.targetSeconds);
    setPhase('CONFIRMED');
    setRemainingSeconds(0);
    setElapsedSeconds(rec.targetSeconds);
    setConfirmRemainingSeconds(0);

    await callbacksRef.current.onConfirmSession({
      sessionId: rec.sessionId,
      target: rec.target,
      targetSeconds: rec.targetSeconds,
      elapsedSeconds: rec.targetSeconds,
      startedAt: rec.startedAtIso,
    });
  }, [expireRecord]);

  /**
   * Early finish & log for FREE FOCUS ONLY (countdown preset, custom, or OPEN stopwatch).
   * Never allowed for timed anchors or slate tasks; requires at least 60 seconds elapsed.
   */
  const finishAndLogFreeSession = useCallback(async () => {
    const rec = recordRef.current;
    if (!rec || rec.target.kind !== 'free') return;

    const evaluated = evaluateFocusTiming(rec, Date.now());
    const actualElapsedSeconds =
      rec.pausedAtMs !== null && rec.pausedElapsedSeconds != null
        ? rec.pausedElapsedSeconds
        : evaluated.elapsedSeconds;

    if (actualElapsedSeconds < 60) return;

    const preservedTarget = rec.target;
    const preservedTargetSeconds = rec.targetSeconds;
    const sessionId = rec.sessionId;
    const startedAt = rec.startedAtIso;

    recordRef.current = null;
    writeStoredRecord(null);
    setIsServerSynced(false);
    setPhase('IDLE');
    setActiveTarget(preservedTarget);
    setTargetSeconds(preservedTargetSeconds);
    setRemainingSeconds(preservedTargetSeconds);
    setElapsedSeconds(0);
    setRecordedSeconds(0);
    setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);

    await callbacksRef.current.onFinishAndLogSession({
      sessionId,
      target: preservedTarget,
      targetSeconds: preservedTargetSeconds,
      elapsedSeconds: actualElapsedSeconds,
      startedAt,
    });
  }, []);

  const abandonSession = useCallback(() => {
    const rec = recordRef.current;
    const evaluatedElapsed = rec ? evaluateFocusTiming(rec, Date.now()).elapsedSeconds : elapsedSeconds;
    if (rec && rec.sessionId) {
      void callbacksRef.current.onExpireSession({
        sessionId: rec.sessionId,
        target: rec.target,
        targetSeconds: rec.targetSeconds,
        elapsedSeconds: evaluatedElapsed,
        startedAt: rec.startedAtIso,
      });
    }
    recordRef.current = null;
    writeStoredRecord(null);
    setIsServerSynced(false);
    setPhase('IDLE');
    setRemainingSeconds(targetSeconds);
    setElapsedSeconds(0);
    setRecordedSeconds(0);
    setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
  }, [targetSeconds, elapsedSeconds]);

  const restartSession = useCallback(() => {
    const rec = recordRef.current;
    const evaluatedElapsed = rec ? evaluateFocusTiming(rec, Date.now()).elapsedSeconds : elapsedSeconds;
    if (rec && rec.sessionId) {
      void callbacksRef.current.onExpireSession({
        sessionId: rec.sessionId,
        target: rec.target,
        targetSeconds: rec.targetSeconds,
        elapsedSeconds: evaluatedElapsed,
        startedAt: rec.startedAtIso,
      });
    }
    void startNewSession(activeTarget, targetSeconds);
  }, [activeTarget, targetSeconds, elapsedSeconds, startNewSession]);

  const clearTarget = useCallback(() => {
    abandonSession();
    setActiveTarget(DEFAULT_TARGET);
    setTargetSeconds(DEFAULT_FREE_MINUTES * 60);
    setRemainingSeconds(DEFAULT_FREE_MINUTES * 60);
    setElapsedSeconds(0);
    setRecordedSeconds(0);
    setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
    setIsServerSynced(false);
    setPhase('IDLE');
  }, [abandonSession]);

  const isRunning = phase === 'RUNNING';
  const isOpenMode = targetSeconds === 0 || Boolean(activeTarget.isOpen);
  const canConfirm = !isOpenMode && phase === 'AWAITING_CONFIRM' && remainingSeconds === 0;
  const progress = isOpenMode
    ? phase === 'IDLE'
      ? 0
      : elapsedSeconds > 0 && elapsedSeconds % 3600 === 0
        ? 1
        : (elapsedSeconds % 3600) / 3600
    : phase === 'CONFIRMED' || phase === 'AWAITING_CONFIRM'
      ? 1
      : targetSeconds > 0
        ? Math.min(1, Math.max(0, elapsedSeconds / targetSeconds))
        : 0;

  return {
    phase,
    activeTarget,
    targetSeconds,
    remainingSeconds,
    elapsedSeconds,
    recordedSeconds,
    progress,
    isRunning,
    isOpenMode,
    isServerSynced,
    canConfirm,
    confirmRemainingSeconds,
    loadTarget,
    startQuickPreset,
    selectOpenMode,
    toggleRunning,
    confirmDone,
    finishAndLogFreeSession,
    abandonSession,
    restartSession,
    clearTarget,
  };
}
