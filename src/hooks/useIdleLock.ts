import { useCallback, useEffect, useRef, useState } from 'react';

const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const LOCK_ENABLED_KEY = 'stk_idle_lock_enabled';
const LOCK_PIN_KEY = 'stk_lock_pin';

function readBool(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === null) return fallback;
    return val === 'true';
  } catch {
    return fallback;
  }
}

function readPin(): string {
  try {
    return localStorage.getItem(LOCK_PIN_KEY) ?? '';
  } catch {
    return '';
  }
}

export interface IdleLockState {
  isLocked: boolean;
  isEnabled: boolean;
  hasPin: boolean;
  pinError: string | null;
  lockNow: () => void;
  unlock: (enteredPin?: string) => boolean;
  setEnabled: (enabled: boolean) => void;
  setPin: (pin: string) => void;
  clearPinError: () => void;
}

export function useIdleLock(active: boolean): IdleLockState {
  const [isEnabled, setIsEnabledState] = useState<boolean>(() => readBool(LOCK_ENABLED_KEY, true));
  const [pin, setPinState] = useState<string>(() => readPin());
  const [isLocked, setIsLocked] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);

  const clearScheduled = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleLock = useCallback(
    (delayMs: number) => {
      clearScheduled();
      if (!active || !isEnabled || isLocked) return;
      timerRef.current = window.setTimeout(() => {
        setIsLocked(true);
        setPinError(null);
      }, Math.max(0, delayMs));
    },
    [active, isEnabled, isLocked, clearScheduled]
  );

  const registerActivity = useCallback(() => {
    if (!active || !isEnabled || isLocked) return;
    lastActivityRef.current = Date.now();
    scheduleLock(IDLE_TIMEOUT_MS);
  }, [active, isEnabled, isLocked, scheduleLock]);

  useEffect(() => {
    if (!active) {
      setIsLocked(false);
      clearScheduled();
      return;
    }
    if (!isEnabled || isLocked) {
      clearScheduled();
      return;
    }

    lastActivityRef.current = Date.now();
    scheduleLock(IDLE_TIMEOUT_MS);

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, registerActivity, { passive: true }));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastActivityRef.current;
        if (elapsed >= IDLE_TIMEOUT_MS) {
          setIsLocked(true);
          setPinError(null);
        } else {
          scheduleLock(IDLE_TIMEOUT_MS - elapsed);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearScheduled();
      events.forEach((ev) => window.removeEventListener(ev, registerActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [active, isEnabled, isLocked, registerActivity, scheduleLock, clearScheduled]);

  const lockNow = useCallback(() => {
    if (!active) return;
    clearScheduled();
    setIsLocked(true);
    setPinError(null);
  }, [active, clearScheduled]);

  const unlock = useCallback(
    (enteredPin?: string): boolean => {
      if (pin && pin.length > 0) {
        if ((enteredPin ?? '').trim() !== pin) {
          setPinError('INVALID PIN');
          return false;
        }
      }
      setPinError(null);
      setIsLocked(false);
      lastActivityRef.current = Date.now();
      return true;
    },
    [pin]
  );

  const setEnabled = useCallback((enabled: boolean) => {
    setIsEnabledState(enabled);
    try {
      localStorage.setItem(LOCK_ENABLED_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
    if (!enabled) {
      setIsLocked(false);
      setPinError(null);
    }
  }, []);

  const setPin = useCallback((nextPin: string) => {
    const sanitized = nextPin.replace(/\D/g, '').slice(0, 4);
    setPinState(sanitized);
    try {
      if (sanitized) {
        localStorage.setItem(LOCK_PIN_KEY, sanitized);
      } else {
        localStorage.removeItem(LOCK_PIN_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const clearPinError = useCallback(() => setPinError(null), []);

  return {
    isLocked,
    isEnabled,
    hasPin: pin.length > 0,
    pinError,
    lockNow,
    unlock,
    setEnabled,
    setPin,
    clearPinError,
  };
}
