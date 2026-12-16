import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';

const TICK_CHECK_MS = 20_000;

const tickListeners = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | null = null;
let tickAppState: { remove: () => void } | null = null;

function notifyTick() {
  tickListeners.forEach((listener) => listener());
}

function subscribeTick(listener: () => void) {
  tickListeners.add(listener);
  if (tickListeners.size === 1) {
    tickTimer = setInterval(notifyTick, TICK_CHECK_MS);
    tickAppState = AppState.addEventListener('change', (state) => {
      if (state === 'active') notifyTick();
    });
  }
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0) {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      tickAppState?.remove();
      tickAppState = null;
    }
  };
}

function currentMinute() {
  return Math.floor(Date.now() / 60000);
}

export function useMinuteTick(): number {
  return useSyncExternalStore(subscribeTick, currentMinute, currentMinute);
}

export function useTimeAgo() {
  const { t } = useTranslation();
  return (dateStr: string): string => {
    const diff = Date.now() - new Date(dateStr).getTime();
    if (Number.isNaN(diff)) return '';
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('common.timeNow');
    if (mins < 60) return t('common.timeMinsAgo', { count: mins });
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return t('common.timeHoursAgo', { count: hrs });
    return t('common.timeDaysAgo', { count: Math.floor(hrs / 24) });
  };
}
