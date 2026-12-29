import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONFIRM_WINDOW_SECONDS,
  evaluateFocusTiming,
  type ActiveFocusRecord,
  type FocusPhase,
} from '../lib/focusAntiCheat';
import type { FocusTarget } from '../types/stk';

const DEFAULT_FREE_MINUTES = 30;
const STORAGE_KEY = 'stk_active_focus_v1';

export interface FocusSessionStartResult {
  id: string;
  started_at: string;
}

export interface FocusTimerCallbacks {
  onStartSession: (target: FocusTarget, targetSeconds: number) => Promise<FocusSessionStartResult | null>;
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

function readStoredRecord(): ActiveFocusRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveFocusRecord;
    if (!parsed || !parsed.startedAtIso || !parsed.target || !parsed.targetSeconds) {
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
};

export function useFocusTimer(callbacks: FocusTimerCallbacks) {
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

  // Poll persisted server-timestamped record to keep countdown & 5-min expiry accurate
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

  const startNewSession = useCallback(async (target: FocusTarget, secs: number) => {
    const fallbackStartIso = new Date().toISOString();
    const record: ActiveFocusRecord = {
      sessionId: null,
      target,
      startedAtIso: fallbackStartIso,
      targetSeconds: secs,
      pausedTotalMs: 0,
      pausedAtMs: null,
    };
    recordRef.current = record;
    writeStoredRecord(record);
    setActiveTarget(target);
    setTargetSeconds(secs);
    setRemainingSeconds(secs);
    setElapsedSeconds(0);
    setRecordedSeconds(0);
    setConfirmRemainingSeconds(CONFIRM_WINDOW_SECONDS);
    setIsServerSynced(false);
    setPhase('RUNNING');

    const created = await callbacksRef.current.onStartSession(target, secs);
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
  }, []);

  const loadTarget = useCallback(
    (target: FocusTarget, autoStart = true) => {
      const secs = Math.max(60, Math.round(target.durationMinutes * 60));
      if (autoStart) {
        void startNewSession(target, secs);
      } else {
        recordRef.current = null;
        writeStoredRecord(null);
        setActiveTarget(target);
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
      loadTarget(
        {
          kind: 'free',
          title: 'FREE FOCUS',
          tag: null,
          durationMinutes: minutes,
        },
        false
      );
    },
    [loadTarget]
  );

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
    if (rec.pausedAtMs === null) {
      const paused: ActiveFocusRecord = {
        ...rec,
        pausedAtMs: nowMs,
      };
      recordRef.current = paused;
      writeStoredRecord(paused);
      const evaluated = evaluateFocusTiming(paused, nowMs);
      setPhase(evaluated.phase);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
    } else {
      const pauseDeltaMs = Math.max(0, nowMs - rec.pausedAtMs);
      const resumed: ActiveFocusRecord = {
        ...rec,
        pausedTotalMs: rec.pausedTotalMs + pauseDeltaMs,
        pausedAtMs: null,
      };
      recordRef.current = resumed;
      writeStoredRecord(resumed);
      const evaluated = evaluateFocusTiming(resumed, nowMs);
      setPhase(evaluated.phase);
      setRemainingSeconds(evaluated.remainingSeconds);
      setElapsedSeconds(evaluated.elapsedSeconds);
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

  const abandonSession = useCallback(() => {
    const rec = recordRef.current;
    if (rec && rec.sessionId) {
      void callbacksRef.current.onExpireSession({
        sessionId: rec.sessionId,
        target: rec.target,
        targetSeconds: rec.targetSeconds,
        elapsedSeconds,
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
    if (rec && rec.sessionId) {
      void callbacksRef.current.onExpireSession({
        sessionId: rec.sessionId,
        target: rec.target,
        targetSeconds: rec.targetSeconds,
        elapsedSeconds,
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
  const canConfirm = phase === 'AWAITING_CONFIRM' && remainingSeconds === 0;
  const progress =
    phase === 'CONFIRMED' || phase === 'AWAITING_CONFIRM'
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
    isServerSynced,
    canConfirm,
    confirmRemainingSeconds,
    loadTarget,
    startQuickPreset,
    toggleRunning,
    confirmDone,
    abandonSession,
    restartSession,
    clearTarget,
  };
}
