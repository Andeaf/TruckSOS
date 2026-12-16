export interface NetworkLike {
  type?: string | null;
  isConnected?: boolean;
  isInternetReachable?: boolean;
}

export type ConnectivityReason = 'reconnected' | 'network-changed' | 'foreground';

export interface ConnectivityModel {
  online: boolean | null;
  type: string | null;
  awaySince: number | null;
}

export type ConnectivityEvent =
  | { kind: 'network'; state: NetworkLike }
  | { kind: 'app-state'; state: string; now: number };

export interface ConnectivityStep {
  model: ConnectivityModel;
  reason: ConnectivityReason | null;
  awayMs: number;
}

export function readReachable(state: NetworkLike): boolean {
  return state.isInternetReachable ?? state.isConnected ?? true;
}

function isAway(appState: string): boolean {
  return appState === 'background' || appState === 'inactive';
}

export function initialConnectivity(appState: string, now: number): ConnectivityModel {
  return { online: null, type: null, awaySince: isAway(appState) ? now : null };
}

export function reduceConnectivity(
  model: ConnectivityModel,
  event: ConnectivityEvent,
): ConnectivityStep {
  if (event.kind === 'network') {
    const online = readReachable(event.state);
    const type = event.state.type ?? null;
    const next: ConnectivityModel = { ...model, online, type };
    if (model.online === null) return { model: next, reason: null, awayMs: 0 };
    if (online && !model.online) return { model: next, reason: 'reconnected', awayMs: 0 };
    if (online && model.type !== type) return { model: next, reason: 'network-changed', awayMs: 0 };
    return { model: next, reason: null, awayMs: 0 };
  }

  if (isAway(event.state)) {
    return {
      model: { ...model, awaySince: model.awaySince ?? event.now },
      reason: null,
      awayMs: 0,
    };
  }
  if (event.state === 'active') {
    const awayMs = model.awaySince === null ? 0 : Math.max(0, event.now - model.awaySince);
    const next: ConnectivityModel = { ...model, awaySince: null };
    return { model: next, reason: model.awaySince === null ? null : 'foreground', awayMs };
  }
  return { model, reason: null, awayMs: 0 };
}

export function shouldRefreshOn(reason: ConnectivityReason, online: boolean | null): boolean {
  if (reason === 'reconnected') return true;
  if (reason === 'foreground') return online !== false;
  return false;
}

export const RECONNECT_DELAY_MS = 1500;
export const FOREGROUND_DELAY_MS = 400;
export const FOREGROUND_MIN_AWAY_MS = 15000;
export const FOREGROUND_MIN_GAP_MS = 10000;
export const OFFLINE_BANNER_DELAY_MS = 2000;

export function recheckDelayMs(attempt: number): number {
  if (attempt <= 0) return 1000;
  if (attempt === 1) return 3000;
  return 5000;
}

export interface ReconnectGateOptions {
  run: () => void;
  isOnline: () => boolean | null;
  reconnectDelayMs?: number;
  foregroundDelayMs?: number;
  foregroundMinAwayMs?: number;
  foregroundMinGapMs?: number;
}

export interface ReconnectGate {
  trigger: (reason: ConnectivityReason, awayMs?: number) => void;
  cancel: () => void;
}

export function createReconnectGate(options: ReconnectGateOptions): ReconnectGate {
  const reconnectDelay = options.reconnectDelayMs ?? RECONNECT_DELAY_MS;
  const foregroundDelay = options.foregroundDelayMs ?? FOREGROUND_DELAY_MS;
  const minAway = options.foregroundMinAwayMs ?? FOREGROUND_MIN_AWAY_MS;
  const minGap = options.foregroundMinGapMs ?? FOREGROUND_MIN_GAP_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dueAt = 0;
  let lastRunAt = Number.NEGATIVE_INFINITY;

  function fire() {
    timer = null;
    if (options.isOnline() === false) return;
    lastRunAt = Date.now();
    options.run();
  }

  function trigger(reason: ConnectivityReason, awayMs = 0) {
    if (!shouldRefreshOn(reason, options.isOnline())) return;
    let delay = reconnectDelay;
    if (reason === 'foreground') {
      if (awayMs < minAway) return;
      if (Date.now() - lastRunAt < minGap) return;
      delay = foregroundDelay;
    }
    const due = Date.now() + delay;
    if (timer !== null) {
      if (due <= dueAt) return;
      clearTimeout(timer);
    }
    dueAt = due;
    timer = setTimeout(fire, delay);
  }

  function cancel() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  return { trigger, cancel };
}
