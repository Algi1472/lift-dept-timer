import { useEffect } from 'react';

interface Sentinel {
  release(): Promise<void>;
}

/** Keeps the screen on while `active`. Re-acquires after the tab comes back (browsers drop the lock when hidden). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const nav = navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } };
    const acquire = async () => {
      if (!nav.wakeLock || cancelled || document.visibilityState !== 'visible') return;
      try {
        sentinel = await nav.wakeLock.request('screen');
        (window as unknown as { __wakeLockRequests?: number }).__wakeLockRequests =
          ((window as unknown as { __wakeLockRequests?: number }).__wakeLockRequests ?? 0) + 1;
        if (cancelled) void sentinel.release();
      } catch {
        /* denied (low battery, etc.) */
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
