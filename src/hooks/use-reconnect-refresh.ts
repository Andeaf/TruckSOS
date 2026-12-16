import { useEffect, useRef, useSyncExternalStore } from 'react';

import { createReconnectGate } from '@/lib/online-state';
import { getOnlineState, subscribeConnectivity, subscribeOnlineState } from '@/lib/retry-triggers';

const REFRESH_RETRY_MS = 2500;

export function useReconnectRefresh(
  refresh: () => unknown,
  options?: { foreground?: boolean; enabled?: boolean },
): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const foreground = options?.foreground ?? true;
  const enabled = options?.enabled ?? true;

  useEffect(() => {
    if (!enabled) return;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let afterReconnect = false;
    const attempt = (n: number) => {
      retryTimer = null;
      let result: unknown;
      try {
        result = refreshRef.current();
      } catch {
        return;
      }
      void Promise.resolve(result)
        .then((value) => {
          if (n >= 2 || getOnlineState() === false) return;
          if (value === false) {
            retryTimer = setTimeout(() => attempt(n + 1), REFRESH_RETRY_MS);
          } else if (n === 0 && afterReconnect) {
            retryTimer = setTimeout(() => attempt(2), REFRESH_RETRY_MS);
          }
        })
        .catch(() => {});
    };
    const gate = createReconnectGate({
      isOnline: getOnlineState,
      run: () => {
        if (retryTimer) clearTimeout(retryTimer);
        attempt(0);
      },
    });
    const unsubscribe = subscribeConnectivity(({ reason, awayMs }) => {
      if (reason === 'foreground' && !foreground) return;
      afterReconnect = reason !== 'foreground';
      gate.trigger(reason, awayMs);
    });
    return () => {
      unsubscribe();
      gate.cancel();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [foreground, enabled]);
}

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnlineState,
    () => getOnlineState() !== false,
    () => true,
  );
}
