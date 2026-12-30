import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { BottomNav } from './components/BottomNav';
import { FocusView } from './components/FocusView';
import { IdleLockScreen } from './components/IdleLockScreen';
import { OverdueModal } from './components/OverdueModal';
import { StatsView } from './components/StatsView';
import { TodayView } from './components/TodayView';
import { TopBar } from './components/TopBar';
import { UndoToast } from './components/UndoToast';
import { useFocusTimer } from './hooks/useFocusTimer';
import { useIdleLock } from './hooks/useIdleLock';
import { useStkData } from './hooks/useStkData';
import { createSupabaseRepository } from './lib/dataStore';
import { getLocalDateString } from './lib/dateUtils';
import { allowedEmail, isSupabaseConfigured, supabase } from './lib/supabase';
import type { ActiveTab, Anchor, SlateItem } from './types/stk';

interface ToastState {
  id: number;
  message: string;
  onUndo: () => void;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<ActiveTab>('TODAY');
  const [desktopPane, setDesktopPane] = useState<Exclude<ActiveTab, 'FOCUS'>>('TODAY');

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showUndoToast = useCallback(
    (message: string, onUndo: () => void) => {
      dismissToast();
      const id = Date.now();
      setToast({ id, message, onUndo });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
        toastTimerRef.current = null;
      }, 5000);
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const current = data.session;
      if (
        current?.user?.email &&
        allowedEmail &&
        current.user.email.toLowerCase() !== allowedEmail
      ) {
        void supabase?.auth.signOut();
        setAuthError('SESSION REJECTED BY SINGLE-USER LOCK.');
        setSession(null);
      } else {
        setSession(current);
      }
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (
        nextSession?.user?.email &&
        allowedEmail &&
        nextSession.user.email.toLowerCase() !== allowedEmail
      ) {
        void supabase?.auth.signOut();
        setAuthError('SESSION REJECTED BY SINGLE-USER LOCK.');
        setSession(null);
        return;
      }
      setAuthError(null);
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const isAuthenticated = Boolean(session);

  const repo = useMemo(() => {
    if (session?.user?.id && isSupabaseConfigured) {
      return createSupabaseRepository(session.user.id);
    }
    return null;
  }, [session?.user?.id]);

  const idleLock = useIdleLock(isAuthenticated);
  const data = useStkData(repo, session?.user?.id ?? null);

  const handleStartFocusSession = useCallback(
    async (
      target: { kind: 'anchor' | 'slate' | 'free'; id?: string; title: string; tag: string | null },
      targetSeconds: number
    ) => {
      const created = await data.startFocusSession({
        anchor_id: target.kind === 'anchor' ? (target.id ?? null) : null,
        slate_item_id: target.kind === 'slate' ? (target.id ?? null) : null,
        title: target.title,
        tag: target.tag,
        target_seconds: targetSeconds,
        log_date: getLocalDateString(),
      });
      if (!created) return null;
      return { id: created.id, started_at: created.started_at };
    },
    [data]
  );

  const handleConfirmFocusSession = useCallback(
    async (payload: {
      sessionId: string | null;
      target: { kind: 'anchor' | 'slate' | 'free'; id?: string; title: string; tag: string | null };
      targetSeconds: number;
      elapsedSeconds: number;
      startedAt: string;
    }) => {
      const { sessionId, target, targetSeconds, elapsedSeconds, startedAt } = payload;
      if (sessionId) {
        await data.finishFocusSession(sessionId, {
          elapsed_seconds: elapsedSeconds,
          completed: true,
        });
      } else {
        await data.logFocusSession({
          anchor_id: target.kind === 'anchor' ? (target.id ?? null) : null,
          slate_item_id: target.kind === 'slate' ? (target.id ?? null) : null,
          title: target.title,
          tag: target.tag,
          target_seconds: targetSeconds,
          elapsed_seconds: elapsedSeconds,
          started_at: startedAt,
          ended_at: new Date().toISOString(),
          completed: true,
          log_date: getLocalDateString(),
        });
      }

      if (target.kind === 'anchor' && target.id) {
        await data.markAnchorDone(target.id, elapsedSeconds);
      } else if (target.kind === 'slate' && target.id) {
        await data.toggleSlateDone(target.id);
      }
    },
    [data]
  );

  const handleExpireFocusSession = useCallback(
    async (payload: {
      sessionId: string | null;
      target: { kind: 'anchor' | 'slate' | 'free'; id?: string; title: string; tag: string | null };
      targetSeconds: number;
      elapsedSeconds: number;
      startedAt: string;
    }) => {
      const { sessionId, target, targetSeconds, elapsedSeconds, startedAt } = payload;
      if (sessionId) {
        await data.finishFocusSession(sessionId, {
          elapsed_seconds: elapsedSeconds,
          completed: false,
        });
      } else {
        await data.logFocusSession({
          anchor_id: target.kind === 'anchor' ? (target.id ?? null) : null,
          slate_item_id: target.kind === 'slate' ? (target.id ?? null) : null,
          title: target.title,
          tag: target.tag,
          target_seconds: targetSeconds,
          elapsed_seconds: elapsedSeconds,
          started_at: startedAt,
          ended_at: new Date().toISOString(),
          completed: false,
          log_date: getLocalDateString(),
        });
      }
    },
    [data]
  );

  const handlePauseFocusSession = useCallback(
    async (sessionId: string, elapsedSeconds: number) => {
      await data.updateFocusSessionProgress(sessionId, { elapsed_seconds: elapsedSeconds });
    },
    [data]
  );

  const handleResumeFocusSession = useCallback(
    async (sessionId: string, startedAtIso: string) => {
      await data.updateFocusSessionProgress(sessionId, {
        started_at: startedAtIso,
        elapsed_seconds: 0,
      });
    },
    [data]
  );

  const handleFinishAndLogFocusSession = useCallback(
    async (payload: {
      sessionId: string | null;
      target: { kind: 'anchor' | 'slate' | 'free'; id?: string; title: string; tag: string | null };
      targetSeconds: number;
      elapsedSeconds: number;
      startedAt: string;
    }) => {
      const { sessionId, target, targetSeconds, elapsedSeconds, startedAt } = payload;
      if (target.kind !== 'free') return;
      if (sessionId) {
        await data.finishFocusSession(sessionId, {
          elapsed_seconds: elapsedSeconds,
          completed: true,
        });
      } else {
        await data.logFocusSession({
          anchor_id: null,
          slate_item_id: null,
          title: target.title,
          tag: target.tag,
          target_seconds: targetSeconds,
          elapsed_seconds: elapsedSeconds,
          started_at: startedAt,
          ended_at: new Date().toISOString(),
          completed: true,
          log_date: getLocalDateString(),
        });
      }
    },
    [data]
  );

  const focusTimer = useFocusTimer(
    {
      onStartSession: handleStartFocusSession,
      onPauseSession: handlePauseFocusSession,
      onResumeSession: handleResumeFocusSession,
      onFinishAndLogSession: handleFinishAndLogFocusSession,
      onConfirmSession: handleConfirmFocusSession,
      onExpireSession: handleExpireFocusSession,
    },
    {
      serverActiveSession: data.activeFocusSession,
      hasLoadedServer: !data.initialLoading,
      anchors: data.anchors,
    }
  );

  const handleToggleBinaryAnchor = useCallback(
    (anchorId: string) => {
      const wasDone = data.todayLogsByAnchorId.get(anchorId)?.status === 'DONE';
      void data.toggleBinaryAnchor(anchorId);
      if (!wasDone) {
        showUndoToast('Anchor completed', () => {
          void data.setAnchorPending(anchorId);
        });
      }
    },
    [data, showUndoToast]
  );

  const handleDeleteTask = useCallback(
    (itemId: string) => {
      void data.deleteSlate(itemId).then((snapshot) => {
        if (snapshot) {
          showUndoToast('Task deleted', () => {
            void data.restoreSlateItem(snapshot);
          });
        }
      });
    },
    [data, showUndoToast]
  );

  const handleStartTimedAnchor = useCallback(
    (anchor: Anchor) => {
      const isAlreadyActive =
        focusTimer.activeTarget.kind === 'anchor' &&
        focusTimer.activeTarget.id === anchor.id &&
        (focusTimer.phase === 'RUNNING' ||
          focusTimer.phase === 'PAUSED' ||
          focusTimer.phase === 'AWAITING_CONFIRM');
      if (isAlreadyActive) {
        setMobileTab('FOCUS');
        return;
      }
      focusTimer.loadTarget(
        {
          kind: 'anchor',
          id: anchor.id,
          title: anchor.title,
          tag: anchor.tag,
          period: anchor.period,
          durationMinutes: anchor.duration_minutes ?? 30,
        },
        true
      );
      setMobileTab('FOCUS');
    },
    [focusTimer]
  );

  const handleStartSlateFocus = useCallback(
    (item: SlateItem) => {
      const isAlreadyActive =
        focusTimer.activeTarget.kind === 'slate' &&
        focusTimer.activeTarget.id === item.id &&
        (focusTimer.phase === 'RUNNING' ||
          focusTimer.phase === 'PAUSED' ||
          focusTimer.phase === 'AWAITING_CONFIRM');
      if (isAlreadyActive) {
        setMobileTab('FOCUS');
        return;
      }
      focusTimer.loadTarget(
        {
          kind: 'slate',
          id: item.id,
          title: item.title,
          tag: item.tag,
          durationMinutes: item.duration_minutes ?? 30,
        },
        true
      );
      setMobileTab('FOCUS');
    },
    [focusTimer]
  );

  const handleBackToToday = useCallback(() => {
    focusTimer.clearTarget();
    setMobileTab('TODAY');
    setDesktopPane('TODAY');
  }, [focusTimer]);

  const handleSignOut = useCallback(async () => {
    dismissToast();
    if (supabase && session) {
      await supabase.auth.signOut();
    }
    setSession(null);
  }, [session, dismissToast]);

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#0A0A0A] flex items-center justify-center font-mono text-[11px] tracking-[0.2em] text-[#555555]">
        INITIALIZING STK...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen externalError={authError} />;
  }

  const todayViewNode = (
    <TodayView
      todayDate={data.todayDate}
      initialLoading={data.initialLoading}
      amAnchors={data.amAnchors}
      pmAnchors={data.pmAnchors}
      anyAnchors={data.anyAnchors}
      todayLogsByAnchorId={data.todayLogsByAnchorId}
      slateItems={data.slateItems}
      activeFocusTarget={focusTimer.activeTarget}
      focusPhase={focusTimer.phase}
      focusRunning={focusTimer.isRunning}
      focusRemainingSeconds={focusTimer.remainingSeconds}
      onToggleBinaryAnchor={handleToggleBinaryAnchor}
      onStartTimedAnchor={handleStartTimedAnchor}
      onStartSlateFocus={handleStartSlateFocus}
      onToggleSlateDone={data.toggleSlateDone}
      onDeleteSlate={handleDeleteTask}
      onSubmitCommand={data.submitCommand}
    />
  );

  const statsViewNode = (
    <StatsView
      todayDate={data.todayDate}
      anchors={data.anchors}
      todayAnchors={data.todayAnchors}
      anchorLogs={data.anchorLogs}
      todayLogsByAnchorId={data.todayLogsByAnchorId}
      slateItems={data.slateItems}
      allSlateItems={data.allSlateItems}
      shiftLogs={data.shiftLogs}
      activeShift={data.activeShift}
      activeShiftElapsedSeconds={data.activeShiftElapsedSeconds}
      focusSessions={data.focusSessions}
      onEnsureMonthLoaded={data.ensureMonthLoaded}
      onCommitAnchor={data.createAnchor}
      onUpdateAnchor={data.updateAnchor}
      onDeleteAnchor={data.deleteAnchor}
    />
  );

  const focusViewNode = (
    <FocusView
      phase={focusTimer.phase}
      activeTarget={focusTimer.activeTarget}
      targetSeconds={focusTimer.targetSeconds}
      remainingSeconds={focusTimer.remainingSeconds}
      elapsedSeconds={focusTimer.elapsedSeconds}
      recordedSeconds={focusTimer.recordedSeconds}
      progress={focusTimer.progress}
      isRunning={focusTimer.isRunning}
      isOpenMode={focusTimer.isOpenMode}
      isServerSynced={focusTimer.isServerSynced}
      canConfirm={focusTimer.canConfirm}
      confirmRemainingSeconds={focusTimer.confirmRemainingSeconds}
      onToggleRunning={focusTimer.toggleRunning}
      onAbandonSession={focusTimer.abandonSession}
      onRestartSession={focusTimer.restartSession}
      onConfirmDone={() => void focusTimer.confirmDone()}
      onFinishAndLog={() => void focusTimer.finishAndLogFreeSession()}
      onBackToToday={handleBackToToday}
      onClearTarget={focusTimer.clearTarget}
      onQuickPreset={focusTimer.startQuickPreset}
      onSelectOpenMode={focusTimer.selectOpenMode}
    />
  );

  return (
    <div className="min-h-dvh bg-[#0A0A0A] text-[#F5F5F5]">
      <div className="mx-auto max-w-[430px] lg:max-w-[960px] min-h-dvh lg:border-x lg:border-[#1F1F1F] flex flex-col">
        <TopBar
          activeShift={data.activeShift}
          activeShiftElapsedSeconds={data.activeShiftElapsedSeconds}
          onToggleShift={data.toggleShift}
          desktopPane={desktopPane}
          onDesktopPaneChange={setDesktopPane}
          idleLock={idleLock}
          onSignOut={handleSignOut}
        />

        {data.error && (
          <div className="px-4 py-2 bg-[#111111] border-b border-[#1F1F1F] flex items-center justify-between gap-2 font-mono text-[10px] text-[#F5F5F5]">
            <span className="truncate">{data.error}</span>
            <button
              type="button"
              onClick={data.clearError}
              className="text-[#888888] hover:text-[#F5F5F5] shrink-0 cursor-pointer"
            >
              DISMISS
            </button>
          </div>
        )}

        {/* Mobile / Tablet Single-Pane View (<1024px) */}
        <main className="lg:hidden flex-1">
          {mobileTab === 'TODAY' && todayViewNode}
          {mobileTab === 'FOCUS' && focusViewNode}
          {mobileTab === 'STATS' && statsViewNode}
        </main>

        {/* Desktop Split-View (>=1024px): TODAY (or STATS) left, FOCUS permanently right */}
        <main className="hidden lg:grid lg:grid-cols-[1fr_400px] flex-1">
          <div className="min-w-0 border-r border-[#1F1F1F]">
            {desktopPane === 'TODAY' ? todayViewNode : statsViewNode}
          </div>
          <aside className="min-w-0 sticky top-[calc(3.25rem+env(safe-area-inset-top))] self-start h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] overflow-y-auto">
            {focusViewNode}
          </aside>
        </main>

        <BottomNav
          activeTab={mobileTab}
          onSelect={setMobileTab}
          focusRunning={focusTimer.isRunning}
          focusRemainingSeconds={
            focusTimer.isOpenMode ? focusTimer.elapsedSeconds : focusTimer.remainingSeconds
          }
        />
      </div>

      {/* 5-second Undo Toast */}
      {toast && (
        <UndoToast
          message={toast.message}
          onUndo={() => {
            const action = toast.onUndo;
            dismissToast();
            action();
          }}
          onDismiss={dismissToast}
        />
      )}

      {/* Overdue Hard-Stop Interstitial (hidden behind IdleLockScreen if locked) */}
      {!idleLock.isLocked && data.overdueAnchors.length > 0 && (
        <OverdueModal
          items={data.overdueAnchors}
          onMarkDone={(id) => {
            void data.markAnchorDone(id);
            showUndoToast('Anchor completed', () => {
              void data.setAnchorPending(id);
            });
          }}
          onSnooze1h={(id) => void data.snoozeAnchor1h(id)}
        />
      )}

      {/* 5-Minute Idle Lock Overlay */}
      {idleLock.isLocked && (
        <IdleLockScreen
          hasPin={idleLock.hasPin}
          pinError={idleLock.pinError}
          onUnlock={idleLock.unlock}
          onClearError={idleLock.clearPinError}
          onSignOut={handleSignOut}
        />
      )}
    </div>
  );
}

export default App;
